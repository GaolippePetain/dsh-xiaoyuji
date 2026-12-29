import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import {archiveFiles,newer,releaseInfo,id,repo,getRelease,getArchive} from '../release.mjs'
import {createUpdater} from '../updates.mjs'
import plugin from '../index.mjs'

const version='6.15.3',running='6.15.2'
const read=p=>readFileSync(new URL(p,import.meta.url))
const archive=read('../downloads/dsh-xiaoyuji-6.15.3.tgz')
const digest=b=>createHash('sha256').update(b).digest('hex')
const release={name:id,version,commit:'d2e7c96a466f741ff364d898b180cd32ca149d26',sha256:digest(archive)}
const url='https://raw.githubusercontent.com/'+repo+'/'
function fixture(overrides={}){
  const root=mkdtempSync(join(tmpdir(),'xyj-upgrade-'))
  const row={name:id,enabled:true,version:running,installed:true,availability:'profile',source:'file:/storage/emulated/0/小鱼机.tgz',...overrides}
  const state={release,archive,time:1,reads:0,downloads:0,installs:0,row,root}
  const pm={
    async listBundles(query){assert.deepEqual(query,{names:[id]}); return [row]},
    async installBundle(file,opts){
      state.installs++
      assert.equal(opts.enabled,true)
      assert.deepEqual(opts.expected,{name:id,version})
      assert.equal(digest(readFileSync(file)),release.sha256)
      state.file=file
      row.version=version
      return {application:'restart-required'}
    },
    async updateBundle(){throw Error('Git must not be fetched a second time during replacement')}
  }
  const fetcher=async (target,options)=>{
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    if(target===url+'main/updates/stable.json'){
      state.reads++
      if(state.offline)throw Error('offline')
      return Response.json(state.release)
    }
    assert.equal(target,url+'v'+version+'/downloads/'+id+'-'+version+'.tgz')
    state.downloads++
    return new Response(state.archive)
  }
  return Object.assign(state,{pm,fetcher,...createUpdater({running,root,manager:()=>pm,fetcher,now:()=>state.time})})
}
test('only newer stable versions and the exact project identity',()=>{
  assert(newer('6.10.1','6.9.99'))
  for(const v of ['6.15.3','6.14.99','06.20.1','7.0.0-alpha','7.0.0/..','a','',null])assert(!newer(v,version))
  for(const bad of [{name:'dsh-xiaoyu'},{commit:'main'},{sha256:'abc'},{version:'6.17.0\n../'}])
    assert.throws(()=>releaseInfo({...release,...bad}))
  assert(archiveFiles(archive,release).size>50)
  assert.throws(()=>archiveFiles(archive,{...release,version:'6.16.0'}))
})
test('tar links, traversal, corruption and oversized metadata fail closed',async()=>{
  for(const mutate of [buf=>buf.write('../',0),buf=>buf.write('2',156)]){
    const tar=gunzipSync(archive)
    mutate(tar);tar.fill(32,148,156)
    tar.write(tar.subarray(0,512).reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148)
    const bytes=gzipSync(tar)
    assert.throws(()=>archiveFiles(bytes,{...release,sha256:digest(bytes)}))
  }
  await assert.rejects(getRelease(async()=>new Response(' '.repeat(5000)+JSON.stringify(release))))
})
test('one daily query across windows, no download until confirmation, manual refresh',async()=>{
  const f=fixture()
  const offers=await Promise.all([f.check(),f.check(),f.check()])
  assert.equal(new Set(offers.map(x=>x.token)).size,3)
  await f.check()
  assert.equal(f.reads,1)
  await f.check(true)
  assert.equal(f.reads,2)
  f.time+=86400001
  await f.check()
  assert.equal(f.reads,3)
  assert.equal(f.downloads,0)
  f.release={...release,version:running}
  assert.equal((await f.check(true)).available,false)
})
test('blocked raw hostname falls back to GitHub for both manifest and exact version tag',async()=>{
  const api='https://api.github.com/repos/'+repo+'/contents/'
  const fetcher=async (target,opts)=>{
    if(target.startsWith(url))throw Error('ECONNREFUSED')
    assert.equal(opts.headers.Accept,'application/vnd.github.raw+json')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.credentials,'omit')
    if(target===api+'updates/stable.json?ref=main')return Response.json(release)
    assert.equal(target,api+'downloads/'+id+'-'+version+'.tgz?ref=v'+version)
    return new Response(archive)
  }
  const meta=await getRelease(fetcher)
  assert.equal(digest(await getArchive(meta,fetcher)),release.sha256)
})
test('legacy GitHub branch can report no update but cannot authorize an install',async()=>{
  const read=v=>getRelease(async target=>target.endsWith('/package.json')
    ?Response.json({name:id,version:v}):new Response(null,{status:404}))
  assert.deepEqual(await read(version),{name:id,version})
  await assert.rejects(read('999.0.0'))
})
test('Android archive is persistent and installed once under concurrent confirmation',async()=>{
  const f=fixture()
  const offer=await f.check()
  assert.equal(offer.method,'manager')
  const args=[version,offer.token]
  const outcomes=await Promise.all([f.install(...args),f.install(...args)])
  assert.deepEqual(outcomes[0],{ok:true,version,restart:true})
  assert.equal(outcomes[1].ok,false)
  assert.equal((await f.install(...args)).ok,false)
  assert.equal((await f.check()).restart,true)
  assert.equal(f.installs,1)
  assert.equal(f.downloads,1)
  assert.equal(digest(readFileSync(f.file)),release.sha256)
})
test('fixed github installation switches to a verified archive with advance notice',async()=>{
  const f=fixture({update:'git',source:'github:'+repo+'#'+'a'.repeat(40)})
  const {token,method,fromGit}=await f.check()
  assert.equal(method,'manager')
  assert.equal(fromGit,true)
  assert.deepEqual(await f.install(version,token),{ok:true,version,restart:true})
  assert.equal(digest(readFileSync(f.file)),release.sha256)
  assert.equal(f.installs,1)
})
test('no install after changed pin, bad hash, offline, source switch, expired or missing consent',async()=>{
  for(const mode of ['pin','hash','offline','source','expired','no-consent','wrong-version']){
    const f=fixture()
    const {token}=await f.check()
    if(mode==='pin')f.release={...release,commit:'a'.repeat(40)}
    if(mode==='hash')f.archive=Buffer.of(1,2,3)
    if(mode==='offline')f.offline=true
    if(mode==='source')f.row.source='link:dev'
    if(mode==='expired')f.time+=1800001
    assert.equal((await f.install(mode==='wrong-version'?'9.9.9':version,mode==='no-consent'?'':token)).ok,false,mode)
    assert.equal(f.row.version,running)
    assert.equal(f.installs,0)
  }
})
test('unmanaged, disabled, forked and already upgraded profiles are not overwritten',async()=>{
  for(const setup of [{enabled:false},{source:'link:/other'},{availability:'other'},{source:'github:someone/fork',update:'git'},{installed:false}]){
    const r=await fixture(setup).check()
    assert.equal(r.method,'manual');assert.equal(r.token,undefined)
  }
  const r=await fixture({version}).check()
  assert.equal(r.restart,true)
  assert.equal(r.available,false)
})
test('failed and incorrectly reported upgrades do not claim success',async()=>{
  for(const application of ['failed','cancelled','restart-required','applied']){
    const f=fixture()
    f.pm.installBundle=async()=>({application})
    assert.equal((await f.install(version,(await f.check()).token)).ok,false)
    assert.equal((await f.check(true)).available,true)
  }
})
test('update endpoint requires loopback owner and same-origin POST; arbitrary POST cannot install',async()=>{
  const routes=[]
  plugin.apply({on(){},inject(_,fn){fn({effect(){},webServer:{register(r){routes.push(r)}}})}})
  const route=routes.find(r=>r.path.endsWith('/update'))
  assert.equal(route.auth,'required')
  async function code(method,origin,kind='owner',ip='127.0.0.1'){
    let status,body
    await route.handler({method,url:route.path,headers:{host:'localhost',origin},socket:{remoteAddress:ip}},
      {writeHead(n){status=n},end(value){body=value}},
      {signal:{aborted:false},principal:{kind}})
    if(status===200)assert.equal(JSON.parse(body).ok,false)
    return status
  }
  assert.equal(await code('GET',null,'guest'),403)
  assert.equal(await code('GET',null,'owner','192.168.1.2'),403)
  assert.equal(await code('GET','https://untrusted.example'),403)
  assert.equal(await code('POST'),403)
  assert.equal(await code('POST','http://localhost'),200)
  assert.equal(await code('POST','dsh-app://app'),200)
  assert.equal(await code('DELETE','http://localhost'),403)
})
