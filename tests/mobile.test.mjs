import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const source = name => readFileSync(new URL('../'+name,import.meta.url),'utf8')

function balanceButton(accept){
  const src=source('widget.js')
  const bind=vm.runInNewContext(src.slice(src.indexOf('function bindBalanceClose('),
    src.indexOf('function bindOffsetRange('))+';bindBalanceClose')
  const button=new EventTarget(),events=[]
  button.click=()=>events.push('click')
  bind(button,accept)
  const send=(action,x=0,{id=1,n=action==='end'?0:1,cancelable=true}={})=>{
    const event=new Event('touch'+action,{cancelable})
    event.changedTouches=[{identifier:id,clientX:x,clientY:10}]
    event.touches=Array(n)
    button.dispatchEvent(event)
    return event.defaultPrevented
  }
  return {send,events}
}

test('close on a single tap without needing a compatibility click after a fling',()=>{
  const {send,events}=balanceButton()
  send('start');send('move',2)
  assert.equal(send('end',3),true)
  assert.equal(send('end',3),false)
  assert.deepEqual(events,['click'])
})

test('a tap owned by a price, recharge or snooze control is not captured as a card dismissal',()=>{
  let action=true
  const {send,events}=balanceButton(target=>target instanceof EventTarget&&!action)
  send('start')
  action=false
  assert.equal(send('end'),false)
  assert.deepEqual(events,[])
  send('start')
  assert.equal(send('end'),true)
  assert.deepEqual(events,['click'])
})

test('do not synthesize a close on swipes, cancellation, multiple fingers or native-only events',()=>{
  const {send,events}=balanceButton()
  send('end')
  send('start');send('move',14);send('move',2);send('end')
  send('start');send('end',12)
  send('start');send('cancel');send('end')
  send('start');send('start',0,{n:2,id:2});send('end')
  send('start');send('end',0,{id:2})
  send('start');send('end',0,{cancelable:false})
  assert.deepEqual(events,[])
})

function offsetSlider(){
  const script=source('widget.js')
  const bind=vm.runInNewContext(script.slice(script.indexOf('function bindOffsetRange('),
    script.indexOf('function startFish('))+';bindOffsetRange')
  const commits=[],values=[]
  const range={min:-582,max:582,value:0,get valueAsNumber(){return Number(this.value)},
    style:{},setPointerCapture(){},getBoundingClientRect:()=>({width:132})}
  bind(range,v=>values.push(v),v=>commits.push(v))
  const send=(type,x=0,y=0)=>range['onpointer'+type]({type:'pointer'+type,pointerType:'touch',
    pointerId:1,isPrimary:true,clientX:x,clientY:y,preventDefault(){}})
  return {range,values,commits,send}
}

test('touching the end of a position slider or scrolling cannot pin the bubble to the top',()=>{
  for(const motion of [[],[[2,40],[50,41]]]){
    const {range,commits,send}=offsetSlider()
    send('down')
    range.value=-582
    range.oninput()
    range.onchange()
    for(const [x,y] of motion)send('move',x,y)
    send('up')
    assert.equal(range.valueAsNumber,0)
    assert.deepEqual(commits,[])
  }
})

test('touch offsets are previewed, rolled back on cancel and committed only on release',()=>{
  const {range,values,commits,send}=offsetSlider()
  send('down');send('move',10,1)
  assert.equal(values.at(-1),100)
  send('cancel')
  assert.equal(values.at(-1),0)
  assert.deepEqual(commits,[])
  send('down');send('move',-10,1);send('up')
  assert.deepEqual(commits,[-100])
  range.value=-99;range.oninput();range.onchange()
  assert.deepEqual(commits,[-100,-99])
})

test('exposes one web slot without needing a desktop-only dependency',()=>{
  const pkg=JSON.parse(source('package.json'))
  assert.equal(pkg.dsh.client.platform,'web')
  let descriptor
  const window={__ModuleLoader__:{load(mod){descriptor=mod}}}
  vm.runInNewContext(source(pkg.exports['./client']),{window})
  assert.equal(descriptor.id,pkg.name)
  const plugin=descriptor.factory(name=>{assert.equal(name,'react');return {}})
  const seats=[]
  plugin.apply({slots:{
    inject(name,register){assert.equal(name,'shell.overlay');register()},
    register(options,component){seats.push({options,component})}
  }})
  assert.equal(seats.length,1)
  assert.equal(seats[0].options.id,pkg.name+':pet')
  assert.equal(seats[0].options.name,'shell.overlay')
  assert.equal(typeof seats[0].component,'function')
})

function page(hash='',chat=true){
  const window=new EventTarget(),body={}
  let selected=false,mode=null,mounted=true
  const listeners=new Map(),starts=[]
  const slot={matches:()=>selected}
  const seat={closest:()=>slot,hidden:true}
  const html={getAttribute:()=>mode,hasAttribute:()=>mode!==null}
  const document={documentElement:html,body,querySelector:()=>mounted?seat:null}
  class Observer {
    constructor(cb){this.cb=cb}
    observe(el){listeners.set(el,this.cb);this.el=el}
    disconnect(){listeners.delete(this.el)}
  }
  const attach=vm.runInNewContext(source('mobile.js')+';attachPet',{
    location:{hash},document,window,MutationObserver:Observer,clearTimeout,
    setTimeout(){throw Error('unexpected polling')}
  })
  attach((parent,island)=>{
    assert.equal(parent,island?seat:body)
    starts.push(island?'go':'web')
    return ()=>starts.push('stop')
  },()=>chat)
  return {starts,
    mode(value){mode=value;seat.hidden=value!=='overlay';listeners.get(html)?.()},
    select(value){selected=value;listeners.get(slot)?.()},
    mount(value){mounted=value;window.dispatchEvent(new Event('xiaoyuji-seat'))},
    leave(){window.dispatchEvent(new Event('pagehide'));assert.equal(listeners.size,0)}
  }
}

test('React seat does not duplicate a desktop pet',()=>{
  const p=page()
  p.mount(true);p.mount(false);p.mount(true)
  p.leave()
  assert.deepEqual(p.starts,['web','stop'])
})
test('unrelated Go views never boot a pet, even with a hidden chat composer',()=>{
  const p=page('#dsh-go-island=shell.overlay')
  p.mode('probe');p.mode('panel');p.mode('page');p.leave()
  assert.deepEqual(p.starts,[])
})
test('on Go wait for slot selection, dispose and remount without a composer',()=>{
  const p=page('#dsh-go-island=shell.overlay',false)
  p.mode('overlay')
  assert.deepEqual(p.starts,[])
  p.select(true);p.select(true);p.mount(false);p.mount(true);p.select(false)
  p.leave()
  assert.deepEqual(p.starts,['go','stop','go','stop'])
})

test('Go publishes touch bounds synchronously, before a delayed first frame',()=>{
  const regions=new Set(),controller=new AbortController()
  const seat={prepend(box){regions.add(box)}}
  const dom={
    getElementById:id=>({hidden:id!=='hit',getBoundingClientRect:()=>({left:20,top:46,width:72,height:90})}),
    addEventListener(){}
  }
  class Observer{observe(){} disconnect(){}}
  const register=vm.runInNewContext(source('mobile.js')+';registerPetTouches',{
    performance,innerWidth:360,innerHeight:700,getComputedStyle:()=>({visibility:'visible'}),
    MutationObserver:Observer,ResizeObserver:Observer,
    requestAnimationFrame:()=>1,cancelAnimationFrame(){},clearTimeout,
    document:{createElement:()=>({dataset:{},style:{},setAttribute(){},remove(){regions.delete(this)}})}
  })
  register(seat,dom,controller.signal)
  assert.equal(regions.size,1)
  assert.match([...regions][0].style.cssText,/left:20px;top:46px;width:72px;height:90px/)
  controller.abort()
  assert.equal(regions.size,0)
})
