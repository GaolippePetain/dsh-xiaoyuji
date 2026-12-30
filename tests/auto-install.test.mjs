import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {setImmediate as flush} from 'node:timers/promises'

const src=readFileSync(new URL('../update-ui.js',import.meta.url),'utf8')
function setup(options={}){
  const table={},storage=new Map(),key='prefs',controller=new AbortController()
  const $=id=>table[id]??={getAttribute(name){return this[name]}}
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}
  const cfg={autoUpdate:true,autoInstall:false,updateLater:0,...options}
  const now={time:10000}
  const calls=[],version='6.17.0',token='test-approval'
  const env={cfg,$,calls,storage,abort:()=>controller.abort(),hidden:false,busy:false}
  const toggle=(id,on)=>{$(id).checked=on;$(id).onchange()}
  const ui={$,cfg,key,signal:controller.signal,mode:()=>env.mode,show:v=>env.mode=v,
    close:()=>env.mode=null,save:()=>storage.set(key,JSON.stringify(cfg)),
    align(){},busy:()=>env.busy,mayShow:()=>!env.mode}
  const reply={
    check:{ok:true,available:true,current:'6.16.3',method:'manager',version,auto:true,token},
    prepare:{ok:true,prepared:true,version},apply:{ok:true,restart:true,version}}
  const fetch=async (path,req)=>{
    const url=new URL(path,'http://localhost/')
    const op=req.method==='POST'?url.searchParams.get('auto'):'check'
    calls.push(op)
    if(op!=='check'){
      assert.equal(req.headers['X-Xiaoyu-Update'],token)
      assert.equal(url.searchParams.get('version'),version)
    }
    return Response.json(await reply[op])
  }
  const panel=runInNewContext(src+'\nupdatePanel(ui)',{ui,window:new EventTarget(),document:env,
    fetch,localStorage,Date:{now:()=>now.time},layers:{},buildVersion:'6.16.3',demo:false})
  const tick=async(ms=8000)=>{
    now.time+=ms
    panel.tick()
    await flush()
    for(const value of storage.values())assert(!value.includes(token))
  }
  return Object.assign(env,{tick,toggle,reply,panel})
}

test('old preferences only enable check and notify, never prepare on their own',async()=>{
  const f=setup()
  assert.equal(f.$('autoInstall').checked,false)
  await f.tick();await f.tick()
  assert.deepEqual(f.calls,['check'])
  assert.equal(f.mode,'upgrade')
  assert.equal(f.$('installUpdate').hidden,false)
})
test('auto install requires opt-in and waits while busy or inactive',async()=>{
  const f=setup({autoUpdate:false})
  await f.tick()
  assert.deepEqual(f.calls,[])
  f.toggle('autoInstall',true)
  assert.equal(f.cfg.autoUpdate,true)
  await f.tick();await f.tick()
  f.busy=true
  await f.tick()
  f.busy=false;f.hidden=true
  await f.tick()
  assert.deepEqual(f.calls,['check','prepare'])
  f.hidden=false
  await f.tick();await f.tick();await f.tick(90000000)
  assert.deepEqual(f.calls,['check','prepare','apply'])
  assert.match(f.$('updateInfo').textContent,/重启/)
})
test('switch off or destroy native overlay while preparing never commits',async()=>{
  for(const operation of ['autoInstall','autoUpdate','unmount']){
    const f=setup({autoInstall:true})
    let done
    const prepared=f.reply.prepare
    f.reply.prepare=new Promise(resolve=>done=resolve)
    await f.tick();await f.tick()
    assert.deepEqual(f.calls,['check','prepare'])
    if(operation==='unmount')f.abort()
    else{
      f.toggle(operation,false)
      assert.equal(f.cfg.autoInstall,false)
    }
    done(prepared)
    await flush();await f.tick();await f.tick()
    assert(!f.calls.includes('apply'))
  }
})
test('long activity obtains fresh approval after suspension, missing state asks first',async()=>{
  const f=setup({autoInstall:true})
  await f.tick();await f.tick()
  f.busy=true
  await f.tick(1800000)
  f.busy=false
  await f.tick()
  assert.deepEqual(f.calls,['check','prepare','check'])
  f.reply.prepare={ok:false,confirm:true,message:'无法确认任务状态。'}
  await f.tick();await f.tick()
  assert.equal(f.mode,'upgrade')
  assert.match(f.$('upgradeMsg').textContent,/任务状态/)
  assert(!f.calls.includes('apply'))
})
