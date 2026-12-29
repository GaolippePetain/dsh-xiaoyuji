import fs from 'node:fs'
import path from 'node:path'
import {createHash, randomUUID} from 'node:crypto'

const id = 'dsh-xiaoyuji'
const ref = 'link:./local-plugins/' + id
const stat = file => fs.lstatSync(file, {throwIfNoEntry:false})
const same = (a,b) => path.relative(a,b) === ''
const read = file => fs.readFileSync(file,'utf8')
const parse = raw => JSON.parse(raw.replace(/^\uFEFF/, ''))
const check = (ok, message) => { if (!ok) throw new Error(message) }
const directory = dir => check(stat(dir)?.isDirectory(), '安装路径包含链接或不是普通目录。')
const regular = file => check(stat(file)?.isFile(), '安装记录或文件缺失，或存在异常链接。')
const create = (file, data) => fs.writeFileSync(file, data, {flag:'wx'})

// Match the desktop installer's digest byte for byte, including empty directories.
function digest(dir) {
  const hash = createHash('sha256')
  function walk(folder) {
    directory(folder)
    for (const name of fs.readdirSync(folder).sort()) {
      const file = path.join(folder, name), item = stat(file)
      check(item && (item.isFile() || item.isDirectory()), '插件内有链接或特殊文件，已停止。')
      hash.update(JSON.stringify([path.relative(dir, file), item.isDirectory() ? 'dir' : item.size]))
      if (item.isFile()) hash.update(fs.readFileSync(file))
      else walk(file)
    }
  }
  walk(dir)
  return hash.digest('hex')
}

function validate(files, version) {
  check(files instanceof Map && Buffer.isBuffer(files.get('package.json')), '更新包缺少插件清单。')
  const paths = new Map()
  for (const [name, bytes] of files) {
    check(typeof name === 'string' && Buffer.isBuffer(bytes), '更新包文件格式无效。')
    let rel = ''
    for (const part of name.split('/')) {
      check(part && !/[<>:"\\|?*\x00-\x1f]|[. ]$/.test(part) &&
        !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(part), '更新包包含不安全路径。')
      rel = rel ? rel + '/' + part : part
      const key = rel.toLowerCase()
      check(!paths.has(key) || paths.get(key) === rel, '更新包内路径大小写冲突。')
      check(rel === name || !files.has(rel), '更新包内文件与文件夹重名。')
      paths.set(key, rel)
    }
  }
  const pkg = parse(files.get('package.json').toString('utf8'))
  check(typeof version === 'string' && version && pkg.name === id && pkg.version === version, '更新包的名称或版本不符。')
  for (const entry of [pkg.main, pkg.dsh?.bundle?.patch, pkg.exports?.['./client']]) {
    check(typeof entry === 'string' && files.get(entry.replace(/^\.\//,''))?.length, '更新包缺少插件入口。')
  }
}

function stage(folder, files) {
  fs.mkdirSync(folder)
  for (const [name, bytes] of files) {
    const parts = name.split('/'), leaf = parts.pop()
    let dir = folder
    for (const part of parts) {
      dir = path.join(dir, part)
      if (!stat(dir)) fs.mkdirSync(dir)
      directory(dir)
    }
    const file = path.join(dir, leaf)
    create(file, bytes)
    check(fs.readFileSync(file).equals(bytes), '新文件写入校验失败。')
  }
  return digest(folder)
}

// Only the Windows installer's exact profile layout is ours. Never write the
// profile manifest or follow an unrelated package-manager link.
export async function localUpgrade({current, version, files, root, here}) {
  if (!root || !here || !path.isAbsolute(root) || !path.isAbsolute(here)) return false
  const profiles = path.join(root,'profiles'), desktop = path.join(profiles,'desktop')
  const plugins = path.join(desktop, 'local-plugins'), modules = path.join(desktop, 'node_modules')
  const local = path.join(plugins, id), active = path.join(modules, id)
  if (!same(here, local) && !same(here, active)) return false
  const config = path.join(desktop, 'package.json')
  const record = path.join(plugins, '.' + id + '-install.json')
  const backups = path.join(plugins, '.' + id + '-backups')
  const parents = [root, profiles, desktop, plugins, modules]
  for (const dir of parents) if (stat(dir)) directory(dir)
  if (!stat(config) && !stat(record)) return false
  regular(config)
  const raw = read(config), profile = parse(raw)
  const dep = profile.dependencies?.[id]
  if (!stat(record) && dep !== ref) return false
  check(dep === ref, '本地安装来源已变更，已保留现状。')
  const bundles = profile.dsh?.profile?.bundles
  check(Array.isArray(bundles) && bundles.filter(name => name === id).length <= 1, '桌面版插件清单异常。')
  const legacy = 'dsh-xiaoyu'
  check(!bundles.includes(legacy) && profile.dependencies?.[legacy] === undefined &&
    !stat(path.join(plugins, legacy)) && !stat(path.join(modules, legacy)) &&
    !stat(path.join(plugins, '.' + legacy + '-install.json')), '检测到重复安装的小鱼机，已保留现状。')
  regular(record)
  const prior = read(record), state = parse(prior)
  check(state?.name === id && [1,2].includes(state.format) && typeof state.hadDependencies === 'boolean' &&
    /^[0-9a-f]{64}$/.test(state.hash) && (state.version === undefined || state.version === current),
    '安装记录与运行中的小鱼机不一致，请先重启桌面端。')
  const copy = stat(active)?.isDirectory()
  function verifyMount(hash) {
    if (copy) {
      check(digest(active) === hash, '插件副本出现额外改动，已停止。')
    } else {
      check(stat(active)?.isSymbolicLink() && same(path.resolve(modules, fs.readlinkSync(active)), local) &&
        same(fs.realpathSync.native(active), fs.realpathSync.native(local)), '插件链接已改变，已停止。')
    }
  }
  function verifyOriginal() {
    for (const dir of parents) directory(dir)
    if (stat(backups)) directory(backups)
    regular(config)
    regular(record)
    check(read(config) === raw && read(record) === prior, '安装记录或插件清单已变化，请稍后重试。')
    check(digest(local) === state.hash, '本地插件目录出现额外改动，已停止。')
    const pkg = parse(read(path.join(local,'package.json')))
    check(pkg.name === id && pkg.version === current, '本地插件版本已变化，请先重启桌面端。')
    verifyMount(state.hash)
  }
  verifyOriginal()
  if (files === undefined) return true
  validate(files, version)
  check(version !== current, '已是该版本。')
  if (!stat(backups)) fs.mkdirSync(backups)
  directory(backups)
  const backup = path.join(backups, new Date().toISOString().replace(/[:.]/g,'-') + '-' + randomUUID().slice(0,8))
  fs.mkdirSync(backup)
  const save = file => path.join(backup, file)
  create(save('package.json'), raw)
  const hash = stage(save('stage'), files)
  if (copy) check(stage(save('module-new'), files) === hash, '新插件副本校验失败。')
  const next = {format:2, name:id, hash, version, hadDependencies:state.hadDependencies}
  create(save('manifest.new'), JSON.stringify(next,null,2) + '\n')

  // Stage everything on the same volume. Each rename has a reverse move.
  const undo = []
  function move(from,to) {
    check(!stat(to), '更新期间目标位置已被占用。')
    fs.renameSync(from,to)
    undo.push(() => {
      check(!stat(from), '还原位置已被占用。')
      fs.renameSync(to,from)
    })
  }
  verifyOriginal()
  try {
    if (copy) move(active,save('module-old'))
    move(local,save('src-old'))
    move(save('stage'),local)
    if (copy) move(save('module-new'),active)
    check(digest(local) === hash && digest(save('src-old')) === state.hash &&
      (!copy || digest(save('module-old')) === state.hash), '更新期间插件文件已变化。')
    verifyMount(hash)
    regular(record)
    check(read(record) === prior, '安装记录已变更，请稍后重试。')
    move(record,save('install.json'))
    move(save('manifest.new'),record)
    regular(config)
    check(read(config) === raw, '桌面端刚刚更改了插件清单，请稍后重试。')
  } catch (error) {
    let complete = true
    for (const restore of undo.reverse()) try { restore() } catch { complete = false }
    if (!complete) throw new Error('无法完全回滚，原文件备份在 ' + backup, {cause:error})
    throw error
  }
  return true
}
