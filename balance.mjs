// Host-only balance adapter for DeepSeek Harness. Never ship this module to the page.
// https://api-docs.deepseek.com/zh-cn/api/get-user-balance/
import { createHash } from 'node:crypto'

const ENDPOINT = 'https://api.deepseek.com/user/balance'
const REF = 'DEEPSEEK_API_KEY'
const LIMIT_MS = 12_000

class BalanceError extends Error {
  constructor(message) {
    super(message)
    this.safeMessage = message
  }
}
const badWallet = () => new BalanceError('余额数据不完整，请稍后重试')
const book = value => createHash('sha256').update(value).digest('hex').slice(0, 20)

function amount(value) {
  if (typeof value !== 'number' && typeof value !== 'string') throw badWallet()
  const text = String(value).trim()
  if (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) throw badWallet()
  const n = Number(text)
  if (!Number.isFinite(n)) throw badWallet()
  return n
}

function currencyOf(...groups) {
  for (const code of ['CNY', 'USD']) {
    if (groups.some(rows => rows.some(row => row?.currency === code))) return code
  }
  throw badWallet()
}

function subtotal(rows, currency) {
  let total = 0
  for (const row of rows) {
    if (row?.currency !== currency) continue
    total += amount(row.balance)
    if (!Number.isFinite(total)) throw badWallet()
  }
  return total
}

async function viaApi(key, signal) {
  const res = await fetch(ENDPOINT, {
    headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
    signal, redirect: 'error', cache: 'no-store', credentials: 'omit',
  })
  if (!res.ok) {
    await res.body?.cancel().catch(() => {})
    if (res.status === 401 || res.status === 403) throw new BalanceError('请检查 Harness 的 DeepSeek API 密钥')
    if (res.status === 429) throw new BalanceError('查询过于频繁，请稍后再试')
    throw new BalanceError('余额服务暂不可用')
  }
  const info = (await res.json())?.balance_infos
  if (!Array.isArray(info)) throw badWallet()
  const currency = currencyOf(info)
  const row = info.find(x => x?.currency === currency)
  const result = { source: 'api', bookId: book(key), currency, totalBalance: amount(row.total_balance) }
  if (row.granted_balance != null) result.bonusBalance = amount(row.granted_balance)
  if (row.topped_up_balance != null) result.rechargeBalance = amount(row.topped_up_balance)
  return result
}

// No profile request. Only use the account ID already known to the host, never
// the device ID, so switching machines does not look like switching accounts.
async function accountBook(account) {
  try {
    const id = (await account.getDeviceIdentity?.())?.userId
    if (typeof id === 'string' && id) return book('account:' + id)
  } catch {}
  return 'account'
}

async function viaAccount(account, signal) {
  if (!account?.getBalance) throw new BalanceError('请在 Harness 登录或配置 API 密钥')
  const before = await accountBook(account)
  signal.throwIfAborted()
  const wallet = await account.getBalance({
    version: '0.3.0-rc.5', locale: 'zh-CN',
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  })
  if (wallet == null) throw new BalanceError('请在 Harness 登录或配置 API 密钥')
  if (wallet.status !== 'ready') throw new BalanceError('账号余额暂不可用')
  const { value: regular, bonusWallets: bonus } = wallet
  if (!Array.isArray(regular) || !Array.isArray(bonus)) throw badWallet()
  const currency = currencyOf(regular, bonus)
  const rechargeBalance = subtotal(regular, currency)
  const bonusBalance = subtotal(bonus, currency)
  const totalBalance = Number(amount(rechargeBalance + bonusBalance).toFixed(8))
  signal.throwIfAborted()
  const bookId = await accountBook(account)
  if (bookId !== before) throw new BalanceError('账号状态变化，请重新查询')
  return { source: 'account', bookId, currency, totalBalance, rechargeBalance, bonusBalance }
}

async function readBalance(ctx, signal) {
  const service = name => typeof ctx.get === 'function' ? ctx.get(name) : ctx[name]
  const credentials = service('credentials')
  let key
  try {
    key = credentials ? (await credentials.resolve(REF))?.value : process.env[REF]
    if (key != null) key = key.trim()
  } catch {
    throw new BalanceError('暂时无法读取 Harness 凭据')
  }
  signal.throwIfAborted()
  // A failing API key must never cause a silent switch to a different account.
  if (key) return viaApi(key, signal)
  return viaAccount(service('deepseekAccount'), signal)
}

export async function queryBalance(ctx) {
  const controller = new AbortController()
  let timer
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new BalanceError('查询超时，请稍后重试'))
        controller.abort()
      }, LIMIT_MS)
    })
    return await Promise.race([readBalance(ctx, controller.signal), deadline])
  } catch (error) {
    if (error instanceof BalanceError) throw error
    throw new BalanceError('暂时无法查询余额，请检查网络')
  } finally {
    clearTimeout(timer)
  }
}
