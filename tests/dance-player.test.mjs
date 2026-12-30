import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const src=readFileSync(new URL('../dance-player.js',import.meta.url),'utf8')
const create=runInNewContext(src+'\ncreateDancePlayer')
const channels=Array.from({length:42},()=>[0,0,0])
const turn=angle=>[0,0,Math.sin(angle/2),Math.cos(angle/2)]
const track=(bone,end)=>({bone,times:[0,1],values:[...turn(0),...turn(end)]})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)
// q and -q represent the same orientation. Compare the actual matrix angle.
const angle=([,,z,w])=>Math.atan2(2*z*w,1-2*z*z)

test('slerp takes the short arc and a non-looping sample releases into the original pose',()=>{
  const q=track('head',.8)
  for(let j=4;j<8;j++)q.values[j]*=-1
  const player=create({duration:1,tracks:[q]})
  for(const [at,expected] of [[0,0],[.5,.4],[1,.8],[1.09,.4]])near(angle(player.frame(channels,at,false)[14]),expected)
  assert.equal(player.frame(channels,player.end,false),null)
  near(angle(player.frame(channels,1,true)[14]),.8)
  near(angle(player.frame(channels,2.5,true)[14]),.4)
})

test('step and VMD destination-frame cubic easing are independent of the frame rate',()=>{
  const a={...track('leftUpperArm',.8),step:true}
  const b={...track('rightUpperArm',.8),curves:[0,0,0,0,1/3,0,2/3,0]}
  const player=create({duration:1,tracks:[a,b]})
  const sample=player.frame(channels,.5,false)
  near(angle(sample[20]),0)
  assert.ok(Math.abs(angle(sample[24])-.1)<.001)
  assert.equal(sample[14],undefined)
  near(angle(player.frame(channels,1,false)[20]),.8)
})

test('upper chest maps to the existing chest and a pelvis track can cancel inherited spine motion',()=>{
  const player=create({duration:1,tracks:[track('upperChest',.35),track('chest',.1),
    track('hips',.4),track('spine',-.4),track('spine',.15)]})
  const frame=player.frame(channels,1,false)
  near(angle(frame[26]),.45)
  near(angle(frame[36])+angle(frame[27]),.15)
  assert.throws(()=>create({duration:1,tracks:[track('__proto__',.9)]}),/没有可播放/)
  assert.throws(()=>create({duration:NaN,tracks:[track('hips',.9)]}))
})
