import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const script=readFileSync(new URL('../dance-vmd.js',import.meta.url),'utf8')
const context={TextDecoder}
runInNewContext(script,context,{filename:'dance-vmd.js'})
const parse=context.parseDanceVMD
const unit=[0,0,0,1],s=Math.SQRT1_2,z90=[0,0,s,s]
// Literal CP932 bytes so fixtures need no Japanese encoder or external assets.
const names={head:'93aa',neck:'8ef1',leftArm:'8db69872',rightArm:'89459872',
  leftElbow:'8db682d082b6',leftWrist:'8db68ee88ef1',center:'835a8393835e815b',
  pelvis:'89ba94bc9067',spine:'8fe394bc9067',chest:'8fe394bc90678251',
  ik:'894591ab8268826a',finger:'8945906c8e778250',knee:'8db69547'}
function stub(rows,tail=0){
  const buffer=new ArrayBuffer(54+111*rows.length+tail),b=new Uint8Array(buffer),v=new DataView(buffer)
  b.set(Buffer.from('Vocaloid Motion Data 0002'))
  v.setUint32(50,rows.length,true)
  rows.forEach(([name,frame,q=unit,curve=[20,20,107,107]],i)=>{
    const start=54+111*i
    b.set(Buffer.from(names[name],'hex'),start)
    v.setUint32(start+15,frame,true)
    q.forEach((x,k)=>v.setFloat32(start+31+4*k,x,true))
    curve.forEach((x,k)=>b[start+47+3+4*k]=x)
  })
  return buffer
}
const sample=()=>stub([['head',0],['head',30,z90]])
const track=(clip,bone)=>clip.tracks.find(t=>t.bone===bone)
function close(actual,expected){
  assert.equal(actual.length,expected.length)
  expected.forEach((v,i)=>assert.ok(Math.abs(actual[i]-v)<1e-6,actual+' vs '+expected))
}

test('VMD sorts by frame, resolves duplicates and keeps the incoming Bezier curve',()=>{
  assert.deepEqual(Object.keys(context),['TextDecoder','parseDanceVMD'])
  const curve=[19,24,81,112]
  const clip=parse(stub([['head',45,z90],['head',0],['head',45,[1,2,3,4],curve],
    ['head',90,[-1,-2,-3,-4]],['ik',500],['finger',550]],20))
  assert.equal(clip.format,'VMD')
  assert.equal(clip.duration,3)
  assert.equal(clip.tracks.length,1)
  const {times,values,curves}=track(clip,'head')
  for(const a of [times,values,curves])assert.equal(Object.prototype.toString.call(a),'[object Float32Array]')
  close(times,[0,1.5,3])
  const reflected=[-1,-2,3,4].map(x=>x/Math.sqrt(30))
  close(values,[...unit,...reflected,...reflected])
  close(curves.subarray(4,8),curve.map(x=>x/127))
})

test('VMD arm bind correction is mirrored and rotates the elbow and wrist axes',()=>{
  const clip=parse(stub([['leftArm',0],['rightArm',0],['leftArm',30,[s,0,0,s]],
    ['leftElbow',0,[s,0,0,s]],['leftWrist',0,[0,s,0,s]],['knee',0],['chest',0]]))
  const a=Math.PI/9,c=Math.cos(a),d=Math.sin(a)
  close(track(clip,'leftUpperArm').values,[0,0,-d,c,-s*c,-s*d,-s*d,s*c])
  close(track(clip,'rightUpperArm').values,[0,0,d,c])
  close(track(clip,'leftLowerArm').values,[-s*Math.cos(2*a),-s*Math.sin(2*a),0,s])
  close(track(clip,'leftHand').values,[s*Math.sin(2*a),-s*Math.cos(2*a),0,s])
  close(track(clip,'leftLowerLeg').values,unit)
  close(track(clip,'chest').values,unit)
})

test('hip and spine retain independent clocks in the intended multiplication order',()=>{
  const clip=parse(stub([['spine',0,[0,s,0,s]],['pelvis',0],['pelvis',30,z90],
    ['center',0],['center',15,[s,0,0,s]]]))
  const tracks=clip.tracks
  assert.deepEqual(Array.from(tracks,t=>t.bone),['hips','hips','spine','spine'])
  close(tracks[0].times,[0,.5])
  close(tracks[1].times,[0,1])
  close(tracks[0].values.subarray(4),[-s,0,0,s])
  close(tracks[1].values.subarray(4),z90)
  close(tracks[2].values.subarray(4),[0,0,-s,s])
  close(tracks[3].values,[0,-s,0,s])
})

test('VMD handles omitted or alternate copies of the rotation curve',()=>{
  const buffer=stub([['head',0],['head',30,z90,[0,0,0,0]]])
  const b=new Uint8Array(buffer),c=54+111+47
  const points=[11,33,66,77]
  points.forEach((x,i)=>b[c+48+4*i]=x)
  close(track(parse(buffer),'head').curves.subarray(4),points.map(x=>x/127))
  b.fill(0,c)
  close(track(parse(buffer),'head').curves.subarray(4),[0,0,0,0])
})

test('VMD rejects non-motion files and sign-only quaternion changes',()=>{
  for(const rows of [[],[['head',0]], [['ik',0],['ik',30,z90]],
    [['head',0],['head',30,[0,0,0,-1]]]]){
    assert.throws(()=>parse(stub(rows)),/没有可播放/)
  }
  const translation=stub([['center',0],['center',30]])
  new DataView(translation).setFloat32(54+111+19,5,true)
  assert.throws(()=>parse(translation),/没有可播放/)
})

test('VMD limits apply before allocation including ignored bone frames',()=>{
  assert.throws(()=>parse(null),/损坏/)
  assert.throws(()=>parse(new ArrayBuffer(12*1024*1024+1)),/12 MiB/)
  assert.throws(()=>parse(new ArrayBuffer(54)),/0002/)
  const large=sample()
  new DataView(large).setUint32(50,0xffffffff,true)
  assert.throws(()=>parse(large),/30 万/)
  assert.equal(parse(stub([['head',0],['head',18000,z90]])).duration,600)
  assert.throws(()=>parse(stub([['ik',18001],['head',0],['head',1,z90]])),/10 分钟/)
})

test('VMD checks truncated sections, unsafe counts, quaternions and curves',()=>{
  for(const length of [0,53,54,165,275]){
    assert.throws(()=>parse(sample().slice(0,length)),/损坏/)
  }
  for(const length of [1,5,10,15,17,21,29]){
    assert.throws(()=>parse(stub([['head',0],['head',30,z90]],length)),/损坏/)
  }
  const tail=stub([['head',0],['head',30,z90]],29),v=new DataView(tail)
  v.setUint32(276+16,1,true)
  assert.equal(parse(tail).duration,1)
  v.setUint32(276+25,0xffffffff,true)
  assert.throws(()=>parse(tail),/损坏/)
  for(const x of [NaN,Infinity,0]){
    assert.throws(()=>parse(stub([['head',0],['head',30,[0,0,x,0]]])),/损坏/)
  }
  assert.throws(()=>parse(stub([['head',0],['head',30,z90,[128,1,2,3]]])),/损坏/)
})
