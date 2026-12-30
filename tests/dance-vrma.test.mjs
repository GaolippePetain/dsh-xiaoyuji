import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../dance-vrma.js',import.meta.url),'utf8')
const parse=runInNewContext(source+'\nparseDanceVRMA',{TextDecoder,Float32Array})
const h=Math.SQRT1_2

// Two mathematical samples, no animation files, media or browser APIs.
function fixture(edit=()=>{},data=new Float32Array([0,1,0,0,0,1,h,0,0,h])){
  const doc={
    asset:{version:'2.0'},nodes:[{}],
    extensionsUsed:['VRMC_vrm_animation'],
    extensions:{VRMC_vrm_animation:{specVersion:'1.0',humanoid:{humanBones:{leftUpperArm:{node:0}}}}},
    buffers:[{byteLength:data.byteLength}],
    bufferViews:[{buffer:0,byteLength:8},{buffer:0,byteOffset:8,byteLength:data.byteLength-8}],
    accessors:[{bufferView:0,type:'SCALAR',componentType:5126,count:2,min:[0],max:[1]},
      {bufferView:1,type:'VEC4',componentType:5126,count:2}],
    animations:[{samplers:[{input:0,output:1}],channels:[{sampler:0,target:{node:0,path:'rotation'}}]}]
  }
  edit(doc,data,doc.animations[0],doc.extensions.VRMC_vrm_animation.humanoid.humanBones)
  const json=Buffer.from(JSON.stringify(doc))
  const length=(json.length+3)&~3,bin=28+length
  const buffer=new ArrayBuffer(bin+data.byteLength)
  const view=new DataView(buffer)
  const word=(offset,value)=>view.setUint32(offset,value,true)
  word(0,0x46546c67);word(4,2);word(8,buffer.byteLength)
  word(12,length);word(16,0x4e4f534a)
  new Uint8Array(buffer,20,length).fill(32).set(json)
  word(bin-8,data.byteLength);word(bin-4,0x004e4942)
  new Uint8Array(buffer,bin).set(new Uint8Array(data.buffer,data.byteOffset,data.byteLength))
  return buffer
}

function near(actual,expected){
  assert.equal(actual.length,expected.length)
  for(let i=0;i<actual.length;i++)assert.ok(Math.abs(actual[i]-expected[i])<1e-6,'component '+i)
}

test('VRMA reads the first clip only, omits non-body tracks and copies its samples',()=>{
  const buffer=fixture((doc,data,animation,bones)=>{
    doc.nodes.push({},{},{},{})
    bones.hips={node:1};bones.leftIndexDistal={node:2};bones.rightEye={node:3}
    for(const node of [1,2,3,4])animation.channels.push({sampler:0,target:{node,path:node===1?'translation':'rotation'}})
    doc.animations.push({})
  })
  const clip=parse(buffer)
  new Uint8Array(buffer).fill(0)
  assert.equal(clip.format,'VRMA')
  assert.equal(clip.duration,1)
  assert.equal(clip.tracks.length,1)
  const [track]=clip.tracks
  assert.equal(track.bone,'leftUpperArm')
  assert.equal(track.step,false)
  assert.ok(track.times instanceof Float32Array&&track.values instanceof Float32Array)
  near(track.times,[0,1])
  near(track.values,[0,0,0,1,h,0,0,h])
})

test('VRMA removes local rest and conjugates through a rotated, unmapped parent',()=>{
  const clip=parse(fixture((doc,data,animation)=>{
    doc.nodes=[{rotation:[h,0,0,h]},{rotation:[0,0,h,h],children:[0]}]
    data.set([h,0,0,h,-1,0,0,0],2)
    animation.samplers[0].interpolation='STEP'
  }))
  assert.equal(clip.tracks[0].step,true)
  // Local +X with a parent rotated +90 degrees about Z becomes world +Y.
  near(clip.tracks[0].values,[0,0,0,1,0,h,0,h])
})

test('VRMA supports packed normalized rotations, accessor offsets and the 600 s limit',()=>{
  const bytes=new Uint8Array(28)
  new Float32Array(bytes.buffer,0,2).set([0,600])
  new Int16Array(bytes.buffer,12).set([0,0,0,32767,-23170,0,0,-23170])
  const clip=parse(fixture((doc,data,animation,bones)=>{
    Object.assign(doc.accessors[1],{componentType:5122,normalized:true,byteOffset:4})
    animation.samplers[0].interpolation='LINEAR'
    bones.upperChest={node:1};doc.nodes.push({})
    animation.channels.push({sampler:0,target:{node:1,path:'rotation'}})
  },bytes))
  assert.equal(clip.duration,600)
  assert.equal(clip.tracks[1].bone,'upperChest')
  near(clip.tracks[1].values,[0,0,0,1,h,0,0,h])
})

test('VRMA refuses external references, malformed GLB chunks and invalid node graphs',()=>{
  assert.throws(()=>parse(new ArrayBuffer(12*1024*1024+1)),/12 MiB/)
  assert.throws(()=>parse(fixture().slice(0,30)),/结构/)
  for(const offset of [0,4,8,12,16]){
    const buffer=fixture()
    new DataView(buffer).setUint32(offset,0xffffffff,true)
    assert.throws(()=>parse(buffer),/结构/)
  }
  for(const edit of [
    d=>{d.buffers[0].uri='https://example.invalid/bin'},
    d=>{d.images=[{uri:'data:image/png,'}]},
    d=>{d.extensions.VRMC_vrm_animation.specVersion='0.1'},
    d=>{d.nodes[0].children=[0]},
    d=>{d.nodes.push({children:[0]},{children:[0]})},
    d=>{d.nodes[0].rotation=[0,0,0,0]},
    d=>{d.extensions.VRMC_vrm_animation.humanoid.humanBones.head={node:0}},
    d=>{d.bufferViews[1].byteLength--},
    d=>{d.accessors[1].byteOffset=-1},
    d=>{d.accessors[1].count=Number.MAX_SAFE_INTEGER},
    d=>{d.accessors[0].sparse={}},
    d=>{d.animations[0].samplers[0].interpolation='CUBICSPLINE'},
    d=>{d.animations[0].channels.push(d.animations[0].channels[0])}
  ])assert.throws(()=>parse(fixture(edit)),/[\u4e00-\u9fff]/)
})

test('VRMA rejects invalid times, corrupt quaternions and static or missing body motion',()=>{
  for(const [index,value] of [[0,-1],[1,0],[1,601],[1,NaN],[6,Infinity],[6,0]]){
    assert.throws(()=>parse(fixture((doc,data)=>{data[index]=value})),/时间|分钟|旋转/)
  }
  for(const sign of [-1,1]){
    assert.throws(()=>parse(fixture((doc,data)=>data.set([0,0,0,sign],6))),/静止/)
  }
  assert.throws(()=>parse(fixture(d=>{d.animations[0].channels[0].target.path='translation'})),/身体/)
})

test('VRMA counts shared samplers per bone before decoding their samples',()=>{
  const n=150001
  const buffer=fixture((doc,data,animation,bones)=>{
    doc.bufferViews[0].byteLength=4*n
    doc.bufferViews[1].byteOffset=4*n
    doc.bufferViews[1].byteLength=16*n
    doc.accessors[0].count=doc.accessors[1].count=n
    doc.nodes.push({});bones.rightUpperArm={node:1}
    animation.channels.push({sampler:0,target:{node:1,path:'rotation'}})
  },new Uint8Array(20*n))
  assert.throws(()=>parse(buffer),/合计不能超过 30 万/)
})
