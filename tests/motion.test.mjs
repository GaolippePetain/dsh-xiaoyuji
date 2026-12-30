import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
const vrm=readFileSync(new URL('../assets/character.vrm',import.meta.url))
const bytes=vrm.buffer.slice(vrm.byteOffset,vrm.byteOffset+vrm.byteLength)

// Sample the real model and pose clock immediately before projection.
// No browser, GPU or substitute animation data is required.
async function viewer({cancelLoad=false}={}){
  let ms=0,frame,current,closed=0,destroyed=0,draws=0
  const context={
    window:{},document:new EventTarget(),Blob,TextDecoder,
    performance:{now:()=>ms},cancelAnimationFrame(){frame=null},
    requestAnimationFrame(fn){assert.ok(!frame,'duplicate animation loop');frame=fn;return 1},
    createImageBitmap:async()=>({close(){closed++}}),
    capture(model,pose,morph){current={model,pose,morph};draws++},
    release(){destroyed++}
  }
  const script=source('fish3d.js').replace('engine=graphics(canvas,model,bitmap)',
    'engine={render(pose){capture(model,pose,vertexMorph)},destroy:release}')
  runInNewContext(source('frame-rate.js')+'\n'+script,context)
  const fish=context.window.XiaoYu3D({offsetWidth:200},bytes,{frameRate:'screen'})
  if(cancelLoad)fish.destroy()
  await fish.ready
  assert.equal(closed,1)
  return {fish,
    step(delta=50){ms+=delta;const cb=frame;frame=null;cb?.(ms);return current},
    visibility(hidden){context.document.hidden=hidden;context.document.dispatchEvent(new Event('visibilitychange'))},
    counts(){return {running:!!frame,draws,destroyed}}
  }
}

test('switching views during decode, pausing and changing rate keep at most one 3D loop',async()=>{
  const cancelled=await viewer({cancelLoad:true})
  assert.deepEqual(cancelled.counts(),{running:false,draws:0,destroyed:0})
  const {fish,step,visibility,counts}=await viewer()
  for(const rate of [30,60,120,'screen']){
    fish.setFrameRate(rate)
    const before=counts().draws
    for(let i=0;i<288;i++){
      if(i%36===0)fish.react(i%72?'surprise':'loading',true)
      step(1000/144)
    }
    const target=rate==='screen'?144:rate
    assert.equal(counts().draws-before,2*target)
    visibility(true)
    const paused=counts()
    step(5000)
    assert.equal(paused.running,false)
    assert.deepEqual(counts(),paused)
    visibility(false);visibility(false)
    step()
    assert.equal(counts().draws,paused.draws+1)
  }
  const draws=counts().draws
  fish.destroy();fish.destroy()
  visibility(false);step()
  assert.deepEqual(counts(),{running:false,draws,destroyed:1})
})

test('an imported track reaches the real model, loops while held, and releases on interruption',async()=>{
  const {fish,step}=await viewer()
  const create=runInNewContext(source('dance-player.js')+'\ncreateDancePlayer')
  const player=create({duration:1,tracks:[{bone:'head',times:[0,1],values:[0,0,0,1,0,0,Math.SQRT1_2,Math.SQRT1_2]}]})
  const angle=({pose,model})=>{
    const i=model.rig.findIndex(j=>j.n===14),p=model.rig[i].parent,m=pose.palette
    const dot=(r,c)=>m[r]*m[c]+m[r+1]*m[c+1]+m[r+2]*m[c+2]
    // Cancel the parent transform. The midpoint must be 45 degrees about Z.
    return Math.atan2(dot(16*p+4,16*i),dot(16*p,16*i))
  }
  fish.setDance(player)
  fish.react('dance',true)
  assert.ok(Math.abs(angle(step(500))-Math.PI/4)<1e-5)
  step(710)
  assert.equal(fish.isDancing(),false)
  fish.setHeldAction('dance')
  fish.react('dance')
  assert.ok(Math.abs(angle(step(2500))-Math.PI/4)<1e-5)
  assert.equal(fish.isDancing(),true)
  fish.setHeldAction('')
  assert.equal(fish.isDancing(),false)
  fish.react('dance',true)
  fish.stopDance()
  assert.equal(fish.isDancing(),false)
  fish.setDance(null)
  fish.react('dance',true)
  assert.ok(Math.abs(angle(step(500)))<.5)
  fish.destroy()
})

test('all fifteen actions and their held poses preserve the standing projection',async()=>{
  const {fish,step}=await viewer()
  for(const held of [false,true]){
    for(const key of ['pat','happy','tilt','dance','poke','play','stretch','combo',
      'walk','sit','glasses','loading','surprise','sweat','cry']){
      fish.setHeldAction(held?key:'')
      fish.petPose('stand')
      if(['sit','stretch','tilt'].includes(key))fish.petPose(key)
      else if(key!=='walk')fish.react(key,true)
      for(let i=0;i<(key==='dance'?114:54);i++){
        if(key==='walk')fish.petPose('walk',i*.36,1)
        fish.look(i<24?-1:1,i<24?1:-1)
        const {pose,model}=step()
        assert.equal(pose.zoom??1,1,key)
        for(let j=0;j<model.rig.length*16;j+=16){
          for(const axis of [j,j+4,j+8]){
            const m=pose.palette
            assert.ok(Math.abs(Math.hypot(m[axis],m[axis+1],m[axis+2])-1)<1e-5,key)
          }
        }
      }
    }
  }
  fish.destroy()
})

test('automatic !, expiry and manual override leave every body bone at its idle pose',async()=>{
  const control=await viewer(),subject=await viewer()
  subject.fish.react('surprise')
  for(let i=0;i<54;i++){
    if(i===44)subject.fish.setSymbols(false)
    if(i===46)subject.fish.react('surprise',true)
    const {model,pose}=subject.step(),baseline=control.step().pose
    const end=model.rig.length*16
    assert.equal(pose.weights[1][8],Number(i<39||i>=46))
    assert.deepEqual([...pose.palette.subarray(0,end)],[...baseline.palette.subarray(0,end)])
  }
  control.fish.destroy();subject.fish.destroy()
})

test('crown effects remain inside the viewport during turns and overlapping motions',async()=>{
  const {fish,step}=await viewer()
  for(const [key,slot] of [['surprise',8],['loading',4],['sweat',7]]){
    fish.setHeldAction(key)
    for(const state of ['stand','sit','stretch','tilt','walk']){
      for(let i=0;i<35;i++){
        fish.petPose(state,i*.47,1)
        fish.look(i<12?1:-1,i<12?-1:1)
        const {pose,model,morph}=step()
        assert.equal(pose.weights[1][slot],1)
        const p=model.pieces.find(p=>p.meshIndex===1&&p.morphs.some(m=>m.i===slot))
        morph(p,pose.weights[1])
        const target=p.morphs.find(m=>m.i===slot)
        for(let k=0,j=0;k<p.dp.length;k+=3,j+=4){
          if(!target.dp[k]&&!target.dp[k+1]&&!target.dp[k+2])continue
          assert.equal(p.weights[j],1)
          const m=pose.palette,b=p.joints[j]*16
          const axis=a=>m[b+a]*p.dp[k]+m[b+4+a]*p.dp[k+1]+m[b+8+a]*p.dp[k+2]+m[b+12+a]
          assert.ok(Math.abs(axis(0))<.956&&Math.abs(axis(1)-.061*axis(2)-1.145)<1.195,key+' '+state)
        }
      }
    }
  }
  fish.destroy()
})
