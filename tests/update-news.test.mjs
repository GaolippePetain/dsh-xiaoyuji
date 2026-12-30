import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {setImmediate as flush} from 'node:timers/promises'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const src=read('update-ui.js')
const buildVersion=JSON.parse(read('package.json')).version
const future=buildVersion.replace(/\d+$/,n=>Number(n)+100)
const last='xyj-last-version-v1',enabled='xyj-news-enabled-v1',check='xyj-update-check-v1'
const key='prefs',old='6.9.9'

function mount(storage=new Map(),options={}){
  const cfg={autoUpdate:false,autoInstall:false,updateLater:0,...options}
  const table={},element=()=>({getAttribute(k){return this[k]},replaceChildren(){},append(){}})
  const $=id=>table[id]??=element()
  const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}
  const window=new EventTarget(),document={hidden:false,createElement:element}
  const f={$,window,document,storage,mode:'',busy:false,shown:[],calls:[]}
  const ui={$,cfg,key,signal:new AbortController().signal,mode:()=>f.mode,
    show(name){f.shown.push(name);f.mode=name},close(){f.mode=''},
    save(){storage.set(key,JSON.stringify(cfg))},align(){},busy:()=>f.busy,mayShow:()=>!f.mode}
  const fetch=async(path,req)=>{
    const params=new URL(path,'http://localhost').searchParams
    const op=req.method==='POST'?params.get('auto')||'install':params.has('manual')?'manual':'check'
    f.calls.push(op)
    return Response.json({ok:true,current:buildVersion,available:true,version:future,auto:true,
      method:'manager',token:'approval',prepared:op==='prepare',restart:req.method==='POST'})
  }
  let now=10000
  const panel=runInNewContext(src+'\nupdatePanel(ui)',{ui,window,document,localStorage,
    fetch,Date:{now:()=>now},layers:{},buildVersion,demo:false},{filename:'update-ui.js'})
  f.tick=async(ms=4000)=>{now+=ms;panel.tick();await flush()}
  f.toggle=value=>{
    const box=$('showNews')
    box.checked=value
    box.onchange({target:box})
  }
  return f
}

test('6.16.4 groups the current changes and the previous two days by shipped version',()=>{
  const {releaseHighlights,releaseRecap}=runInNewContext(src+'\n({releaseHighlights,releaseRecap})',{})
  const current=releaseHighlights['6.16.4'].join(' ')
  for(const word of ['.vrma','.vmd','自由拖放','穿隧道','手动散步','快速拖动','推送'])assert.ok(current.includes(word))
  const groups=releaseRecap['6.16.4']
  assert.equal(groups.length,3)
  for(const [i,version,features] of [[0,'6.16.3',['全自动更新','默认关闭','旧版本号']],
    [1,'6.16.2',['立即更新','备用通道','快捷动作','气泡','感叹号']],
    [2,'6.15.3',['帧','DSH Go','快划']]]){
    const {title,items}=groups[i]
    assert.ok(title.includes(version)&&title.includes('12 月 '+(30-i)+' 日'))
    for(const word of features)assert.ok(items.join(' ').includes(word))
  }
  assert.equal(releaseRecap[future],undefined)
})

test('the packaged version has local release notes and a clean install starts quietly',async()=>{
  const highlights=runInNewContext(src+'\nreleaseHighlights',{})[buildVersion]
  assert.ok(Array.isArray(highlights)&&highlights.length)
  assert.ok(highlights.every(row=>typeof row==='string'&&row.trim()))
  const broken=new Map([[key,'{'],[check,'invalid']])
  for(const storage of [new Map(),new Map([[key,'{}']]),broken]){
    const f=mount(storage)
    assert.equal(f.$('showNews').checked,true)
    await f.tick()
    assert.deepEqual(f.shown,[])
    assert.equal(f.storage.get(last),buildVersion)
  }
})

test('pre-marker installations get notes once, independently of network checks',async()=>{
  for(const entry of [[key,'{"size":100,"autowalk":false}'],[check,'0'],[check,'123456']]){
    const f=mount(new Map([entry]))
    await f.tick(2999)
    assert.deepEqual(f.shown,[])
    await f.tick(1)
    assert.equal(f.mode,'whatsNew')
    f.$('dismissNews').onclick()
    assert.notEqual(f.mode,'whatsNew')
    await f.tick()
    assert.deepEqual(f.shown,['whatsNew'])
    assert.equal(f.$('showNews').checked,true)
    assert.equal(f.storage.get(last),buildVersion)
    assert.deepEqual(f.calls,[])
  }
})

test('an upgrade waits for a visible idle view and skips an open settings panel',async()=>{
  const f=mount(new Map([[last,old]]))
  f.document.hidden=true
  await f.tick()
  f.document.hidden=false
  f.busy=true
  await f.tick()
  f.busy=false
  f.mode='prefs'
  await f.tick()
  assert.deepEqual(f.shown,[])
  f.mode=''
  await f.tick()
  assert.deepEqual(f.shown,['whatsNew'])
})

test('another window, a remounted overlay and a downgrade do not repeat notes',async()=>{
  const storage=new Map([[last,old]])
  const first=mount(storage),second=mount(storage),delayed=mount(storage)
  await first.tick()
  assert.equal(first.mode,'whatsNew')
  second.window.dispatchEvent(Object.assign(new Event('storage'),{key:last,newValue:storage.get(last)}))
  await second.tick()
  assert.deepEqual(second.shown,[])
  // A timer can fire before the other window's storage event is delivered.
  await delayed.tick()
  assert.deepEqual(delayed.shown,[])
  for(const version of [buildVersion,future]){
    const f=mount(storage.set(last,version))
    await f.tick()
    assert.deepEqual(f.shown,[])
    assert.equal(storage.get(last),version)
  }
})

test('muting persists across upgrades but permits manual reading, checking and installing',async()=>{
  const first=mount(new Map([[last,old]]))
  await first.tick()
  first.$('muteNews').onclick()
  assert.notEqual(first.mode,'whatsNew')
  assert.equal(first.$('showNews').checked,false)
  assert.equal(first.storage.get(enabled),'0')
  const f=mount(first.storage.set(last,old),{autoUpdate:true})
  await f.tick(8000)
  await f.tick()
  assert.deepEqual(f.shown,[])
  assert.deepEqual(f.calls,['check'])
  f.mode='prefs'
  f.$('readNews').onclick()
  assert.equal(f.mode,'whatsNew')
  f.$('dismissNews').onclick()
  assert.equal(f.$('showNews').checked,false)
  f.mode='prefs'
  await f.$('checkUpdate').onclick()
  assert.equal(f.mode,'upgrade')
  await f.$('installUpdate').onclick()
  assert.deepEqual(f.calls,['check','manual','install'])
  f.toggle(true)
  assert.equal(f.storage.get(enabled),'1')
})

test('turning off news leaves opted-in automatic installation running',async()=>{
  const f=mount(new Map([[last,old]]),{autoUpdate:true,autoInstall:true})
  f.toggle(false)
  await f.tick(8000)
  await f.tick()
  await f.tick()
  await f.tick()
  assert.deepEqual(f.calls,['check','prepare','apply'])
  assert.deepEqual(f.shown,[])
})
