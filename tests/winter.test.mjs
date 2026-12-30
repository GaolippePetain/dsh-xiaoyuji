import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../winter.js',import.meta.url),'utf8')
test('composer snow keeps one animation loop and stops for hidden or reduced-motion surfaces',()=>{
  let seq=0,draws=0
  const queue=new Map(),document={hidden:false}
  const make=runInNewContext(source+';composerSnowfall',{
    window:{devicePixelRatio:3},document,
    requestAnimationFrame(fn){queue.set(++seq,fn);return seq},
    cancelAnimationFrame(n){queue.delete(n)}
  })
  const ctx={setTransform(){},clearRect(){draws++},beginPath(){},arc(){},fill(){}}
  const canvas={style:{},isConnected:true,getContext:()=>ctx,getRootNode:()=>({})}
  const snow=make(canvas)
  snow.show(700,96,false,false)
  snow.show(700,96,false,false)
  assert.equal(canvas.width,1400)
  assert.equal(queue.size,1)
  snow.show(700,96,true,true)
  assert.equal(queue.size,0)
  assert.equal(canvas.hidden,false)
  snow.show(390,90,true,false)
  assert.equal(canvas.height,180)
  const [id,frame]=queue.entries().next().value
  queue.delete(id)
  document.hidden=true
  const old=draws
  frame(40)
  assert.equal(draws,old)
  assert.equal(queue.size,0)
  snow.stop()
  assert.equal(canvas.hidden,true)
})
