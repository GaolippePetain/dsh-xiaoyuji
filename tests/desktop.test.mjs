import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runInNewContext} from 'node:vm'
import {setImmediate as tick} from 'node:timers/promises'
import {desktopController,desktopDefaults,desktopAvailable,preparePage} from '../desktop.mjs'
import plugin from '../index.mjs'

test('desktop request only seeds a limited set of presentation preferences',()=>{
  const input=new URLSearchParams('view=3d&walk=0&talk=0&size=400&fps=120&url=bad&token=bad')
  const saved=desktopDefaults(input)
  assert.equal(saved.size,155)
  assert.equal(saved.three,true)
  assert.equal(saved.frameRate,120)
  assert.equal(saved.autowalk,false)
  assert.equal(saved.idleChat,false)
  assert(!('url' in saved||'token' in saved))
  assert.equal(desktopDefaults(new URLSearchParams()).size,100)
})

test('checking status and unauthorised commands never create files or start anything',async t=>{
  const state=mkdtempSync(join(tmpdir(),'xyj-status-'))
  t.after(()=>rmSync(state,{recursive:true,force:true}))
  const handle=desktopController(state)
  const res=await handle({method:'GET'})
  assert(!res.running&&!res.busy&&res.token)
  const request={method:'POST',url:'/?action=start',headers:{}}
  assert.equal(await handle(request),null)
  assert.equal(await handle({...request,method:'OPTIONS'}),null)
  assert.equal(await handle({...request,url:'/?action=other',headers:{'x-xiaoyu-desktop':res.token}}),null)
  assert.deepEqual(readdirSync(state),[])
})

test('only loopback owners can reach the desktop switch',{skip:!desktopAvailable},async()=>{
  const routes=[]
  plugin.apply({on(){},inject(_,fn){fn({effect(){},webServer:{register(route){routes.push(route)}}})}})
  const route=routes.find(r=>r.path==='/dsh-xiaoyu/desktop')
  assert.equal(route.auth,'required')
  const probe=async(overrides={},kind='owner')=>{
    const response={writeHead(status){this.status=status},end(){}}
    await route.handler({method:'GET',url:route.path,headers:{host:'127.0.0.1'},socket:{remoteAddress:'127.0.0.1'},...overrides},response,{principal:{kind},signal:{aborted:false}})
    return response.status
  }
  assert.equal(await probe({},'guest'),403)
  assert.equal(await probe({socket:{remoteAddress:'192.168.1.10'}}),403)
  assert.equal(await probe({headers:{host:'localhost',origin:'https://elsewhere.test'}}),403)
  assert.equal(await probe({method:'POST'}),403)
  assert.equal(await probe({method:'POST',headers:{host:'localhost',origin:'http://localhost'}}),403)
  assert.equal(await probe(),200)
})

test('a desktop relay without Origin still requires the local owner, host session and route header',()=>{
  const source=readFileSync(new URL('../index.mjs',import.meta.url),'utf8')
  const functions=source.slice(source.indexOf('function allowed('),source.indexOf('export function hostIdle'))
  const shell={versions:{electron:'fixture'},env:{ELECTRON_RUN_AS_NODE:'1'}}
  const guard=runInNewContext(functions+';localControl',{process:shell})
  const peer={principal:{kind:'owner'},signal:{aborted:false}}
  for(const name of ['x-xiaoyu-desktop','x-xiaoyu-update']){
    const headers={host:'127.0.0.1:1234',cookie:'dsh-desktop-session=fixture',[name]:'e'.repeat(48)}
    const check=(extra={},who=peer)=>guard({method:'POST',headers:{...headers,...extra},socket:{remoteAddress:'127.0.0.1'}},who,name)
    assert(check())
    for(const bad of [{[name]:undefined},{cookie:''},{cookie:'x-dsh-desktop-session=fake'},
      {origin:'null'},{origin:'https://elsewhere.test'},{'sec-fetch-site':'cross-site'},{host:'elsewhere.test'}])
      assert.equal(check(bad),false)
    assert.equal(check({},{...peer,principal:{kind:'guest'}}),false)
    assert.equal(check({},{...peer,signal:{aborted:true}}),false)
    shell.env.ELECTRON_RUN_AS_NODE='0'
    assert.equal(check(),false)
    assert(check({origin:'http://127.0.0.1:1234',cookie:''}))
    shell.env.ELECTRON_RUN_AS_NODE='1'
  }
})

test('a click during polling survives a controller reload and a stale status reply',async t=>{
  const script=readFileSync(new URL('../desktop-switch.js',import.meta.url),'utf8')
  const elements={desktopToggle:{checked:false},desktopPrefs:{},desktopInfo:{},sizes:{}}
  const abort=new AbortController()
  t.after(()=>abort.abort())
  const calls=[]
  let open,late
  const reply=async (token,running)=>({ok:true,status:200,json:async()=>({running,token})})
  const bind=runInNewContext(script+';bindDesktopSwitch',{
    IntersectionObserver:class{constructor(fn){open=()=>fn([{isIntersecting:true}])}observe(){}disconnect(){}},
    document:{hidden:false},setTimeout(){},clearTimeout(){},AbortSignal,URLSearchParams,
    fetch:async (url,opts)=>{
      calls.push(opts.headers?.['X-Xiaoyu-Desktop']||'status')
      switch(calls.length){
        case 1:return reply('old',false)
        case 2:return new Promise(resolve=>{late=resolve})
        case 3:return {ok:false,status:403}
        case 4:return reply('new',false)
        case 5:return reply('new',true)
        default:throw Error('unexpected request')
      }
    }
  })
  bind({$:key=>elements[key],signal:abort.signal,cfg:{}})
  open();await tick()
  open()
  const box=elements.desktopToggle
  box.checked=true
  box.onchange()
  assert(box.disabled)
  await tick()
  late(reply('old',false))
  await tick()
  assert.deepEqual(calls,['status','status','old','status','new'])
  assert(box.checked&&!box.disabled)
  assert.match(elements.desktopInfo.textContent,/已打开/)
})

test('independent renderer has a local model and a separate, offline page',t=>{
  const temp=mkdtempSync(join(tmpdir(),'xyj-offline-'))
  t.after(()=>rmSync(temp,{recursive:true,force:true}))
  preparePage(temp,new URLSearchParams('view=3d'))
  const read=file=>readFileSync(join(temp,file),'utf8')
  assert.match(read('index.html'),/default-src 'none'/)
  assert.match(read('initial.js'),/"three":true/)
  assert.match(read('pet.js'),/const standalone=true,desktopHost=false/)
  assert.equal(readFileSync(join(temp,'assets','character.vrm')).length,3064684)
  assert.doesNotThrow(()=>new Function(read('pet.js')))
})
