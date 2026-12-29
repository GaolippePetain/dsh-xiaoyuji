import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join, dirname, relative} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {localUpgrade} from '../local-update.mjs'

const id = 'dsh-xiaoyuji', current = '6.16.0', version = '6.17.0'
const read = file => fs.readFileSync(file,'utf8')
const write = (file, data) => fs.writeFileSync(file,data)
const pkg = v => JSON.stringify({name:id,version:v,main:'index.mjs',exports:{'./client':'./client.js'},
  dsh:{bundle:{patch:'./cordis.patch.yml'}}})
function archive() {
  return new Map(Object.entries({'package.json':pkg(version), 'index.mjs':'throw Error("never execute")',
    'client.js':'new client','cordis.patch.yml':'patch','assets/tail.png':'image'})
    .map(([key,value]) => [key, Buffer.from(value)]))
}

// Recreate the original installer's hash independently, without running the installer.
function tree(dir) {
  const hash = createHash('sha256')
  function visit(folder) {
    for (const leaf of fs.readdirSync(folder).sort()) {
      const file = join(folder,leaf)
      const rel = relative(dir,file)
      if (fs.lstatSync(file).isDirectory()) {
        hash.update(JSON.stringify([rel,'dir']))
        visit(file)
      } else {
        const bytes = fs.readFileSync(file)
        hash.update(JSON.stringify([rel,bytes.length]))
        hash.update(bytes)
      }
    }
  }
  visit(dir)
  return hash.digest('hex')
}

function sandbox(t, copy = true) {
  const temp = fs.realpathSync(tmpdir())
  const root = fs.mkdtempSync(join(temp,'xiaoyu-local-'))
  t.after(() => {
    assert.equal(dirname(fs.realpathSync(root)),temp)
    fs.rmSync(root,{recursive:true,force:true})
  })
  const profile = join(root,'profiles','desktop')
  const config = join(profile,'package.json')
  const local = join(profile,'local-plugins',id), active = join(profile,'node_modules',id)
  const record = join(dirname(local),'.'+id+'-install.json')
  const backups = join(dirname(local),'.'+id+'-backups')
  fs.mkdirSync(join(local,'assets','empty'),{recursive:true})
  fs.mkdirSync(dirname(active))
  write(config,'\uFEFF'+JSON.stringify({dependencies:{[id]:'link:./local-plugins/'+id},
    dsh:{profile:{bundles:[id,'another']}}})+'\r\n')
  write(join(local,'package.json'),pkg(current))
  write(join(local,'index.mjs'),'old')
  write(join(local,'assets','old.png'),'old asset')
  if (copy) fs.cpSync(local,active,{recursive:true})
  else {
    try { fs.symlinkSync(local,active,'junction') }
    catch (error) {
      if (!['EPERM','EACCES','ENOTSUP','ENOSYS'].includes(error.code)) throw error
      t.skip('Cannot create directory junctions on this filesystem: '+error.code)
      return null
    }
  }
  const hash = tree(local)
  write(record,JSON.stringify({name:id,version:current,format:2,hash,hadDependencies:false}))
  const detect = {root,here:fs.realpathSync(active),current}
  const update = {...detect,version,files:archive()}
  return {root,local,active,config,record,backups,hash,detect,update}
}

for (const copy of [true,false]) {
  test('upgrades a managed '+(copy?'copy':'junction')+' without rewriting the profile', async t => {
    const fixture = sandbox(t,copy)
    if (!fixture) return
    const {local,active,config,record,backups,hash,detect,update} = fixture
    const prior = read(record), raw = read(config)
    assert.equal(await localUpgrade(detect),true)
    assert.equal(fs.existsSync(backups),false)
    assert.equal(await localUpgrade(update),true)
    assert.equal(read(config),raw)
    assert.equal(fs.lstatSync(active).isSymbolicLink(),!copy)
    assert.equal(read(join(active,'assets','tail.png')),'image')
    assert.equal(tree(active),tree(local))
    assert.deepEqual(JSON.parse(read(record)),{name:id,version,format:2,hash:tree(local),hadDependencies:false})
    const saved = join(backups,fs.readdirSync(backups)[0])
    assert.equal(read(join(saved,'install.json')),prior)
    assert.equal(read(join(saved,'package.json')),raw)
    assert.equal(tree(join(saved,'src-old')),hash)
    if (copy) assert.equal(tree(join(saved,'module-old')),hash)
    assert.equal(await localUpgrade({...detect,current:version}),true)
    await assert.rejects(localUpgrade(update),/重启/)
  })
}

test('does not take ownership of an ordinary npm install or .pnpm realpath', async t => {
  const {root,config,record,update,active,backups} = sandbox(t)
  const other = join(root,'.pnpm',id)
  fs.mkdirSync(other,{recursive:true})
  fs.unlinkSync(record)
  write(config,JSON.stringify({dependencies:{[id]:'^6.16.0'}}))
  for (const here of [other,active,join(root,'profiles','web','node_modules',id)]) {
    assert.equal(await localUpgrade({...update,here}),false)
  }
  assert.deepEqual(fs.readdirSync(other),[])
  assert.equal(fs.existsSync(backups),false)
})

test('refuses a modified source, modified copy, wrong origin or missing record', async t => {
  const {local,active,config,record,backups,update} = sandbox(t)
  for (const dir of [local,active]) {
    const extra = join(dir,'edited')
    write(extra,'keep this')
    await assert.rejects(localUpgrade(update),/额外改动/)
    assert.equal(read(extra),'keep this')
    fs.unlinkSync(extra)
  }
  const raw = read(config)
  write(config,raw.replace('link:','file:'))
  await assert.rejects(localUpgrade(update),/来源/)
  write(config,raw)
  fs.unlinkSync(record)
  await assert.rejects(localUpgrade(update),/安装记录/)
  assert.equal(fs.existsSync(backups),false)
})

test('rejects unsafe archive names and package mismatches before creating a backup', async t => {
  const {update,backups} = sandbox(t)
  for (const name of ['../escape','a/../escape','/escape','C:/escape','a\\b','a//b','a:stream','nul.txt',
      'dir./file','dir /file','ASSETS/file.png','assets']) {
    const files = archive().set(name,Buffer.from('x'))
    await assert.rejects(localUpgrade({...update,files}),/更新包/)
  }
  await assert.rejects(localUpgrade({...update,version:'6.18.0'}),/名称或版本/)
  assert.equal(fs.existsSync(backups),false)
})

test('refuses unexpected junctions in source, backup and active mount', async t => {
  const fixture = sandbox(t,false)
  if (!fixture) return
  const {local,active,backups,root,update} = fixture
  const other = join(root,'other')
  fs.mkdirSync(other)
  for (const link of [join(local,'nested-link'),backups,active]) {
    if (link === active) fs.unlinkSync(active)
    fs.symlinkSync(other,link,'junction')
    await assert.rejects(localUpgrade(update),/链接/)
    fs.unlinkSync(link)
  }
  assert.deepEqual(fs.readdirSync(other),[])
})

test('rolls back both trees and install record when the last rename fails', async t => {
  const {local,active,config,record,hash,update} = sandbox(t)
  const prior = read(record), raw = read(config)
  const rename = fs.renameSync
  t.mock.method(fs,'renameSync',(from,to) => {
    if (from.endsWith('manifest.new')) throw new Error('test lock')
    return rename(from,to)
  })
  await assert.rejects(localUpgrade(update),/test lock/)
  assert.equal(tree(local),hash)
  assert.equal(tree(active),hash)
  assert.equal(read(record),prior)
  assert.equal(read(config),raw)
})
