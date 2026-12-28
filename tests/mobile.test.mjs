import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const source = name => readFileSync(new URL('../'+name,import.meta.url),'utf8')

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
