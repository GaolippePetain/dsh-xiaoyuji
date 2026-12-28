import {readFileSync, writeFileSync, mkdirSync, renameSync, existsSync} from 'node:fs'
import {join} from 'node:path'

export const dayOf = ms => new Date(ms + 28800000).toISOString().slice(0, 10)
const unit = 100000000
function units(value) {
  if (!Number.isFinite(value) && (typeof value!=='string' || !/^-?\d+(?:\.\d+)?$/.test(value))) throw Error('Invalid amount')
  const n = Math.round(Number(value) * unit)
  if (!Number.isSafeInteger(n)) throw Error('Invalid precision')
  return n
}
function read(file) {
  return JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/, ''))
}

// All arithmetic uses integer 10^-8 units. Rises never erase prior spending.
export function observe(dir, info, now=Date.now()) {
  const {currency, bookId, source} = info
  const date = dayOf(now)
  const value = units(info.totalBalance)
  const key = [source, bookId || 'default', currency].join('-')
  const file = join(dir, 'ledger.json')
  const ledger = existsSync(file) ? read(file) : {v:1, books:{}}
  if (ledger.v !== 1 || !ledger.books || typeof ledger.books !== 'object') throw Error('Invalid ledger')
  const books = ledger.books
  const prev = books[key]
  const same = prev?.date === date
  if (same && (!Number.isSafeInteger(prev.spent) || !Number.isSafeInteger(prev.balance))) throw Error('Invalid daily record')
  const spent = same ? prev.spent + Math.max(0,prev.balance-value) : 0
  if (!Number.isSafeInteger(spent)) throw Error('Overflow')
  if (!same || prev.balance!==value || !prev.updated) {
    books[key] = {date, balance:value, spent, updated:now}
    mkdirSync(dir,{recursive:true})
    const stage = join(dir, 'ledger.'+process.pid+'.tmp')
    writeFileSync(stage,JSON.stringify(ledger),{mode:0o600})
    renameSync(stage,file)
  }
  return {date, todayUsage:spent/unit}
}
