import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source=readFileSync(new URL('../routine.js',import.meta.url),'utf8')

// Drive the same clock as the 3D renderer. Leave move() unclamped so even
// a single out-of-bounds frame is observable.
function scene(walkMode,{x=0,w=100,stage,...options}={}){
  let ms=0
  const cfg={autowalk:true,walkMode,walkStart:20,walkEnd:60,...options}
  const box={x,y:220,w,h:125,limitX:1000-w,stage}
  const flags={idle:true,near:false,blocked:false,mode:'',hidden:false,opacity:1}
  const moves=[],poses=[],renderer={setHeldAction(){}}
  const context={document:{hidden:false},performance:{now:()=>ms},
    matchMedia:()=>({matches:false}),clearInterval(){}}
  runInNewContext('Math.random=()=>.5\n'+source,context,{filename:'routine.js'})
  const life=context.companion(cfg,{
    three:()=>true,box:()=>({...box}),hidden:()=>false,
    near:()=>flags.near,blocked:()=>flags.blocked,idle:()=>flags.idle,
    face(){},lane:()=>160,
    pose(key){if(poses.at(-1)!==key)poses.push(key)},
    move(x,y){box.x=x;box.y=y;moves.push({x,y,hidden:flags.hidden,opacity:flags.opacity})},
    passage(mode,hidden,opacity){Object.assign(flags,{mode,hidden,opacity})}
  })
  life.connect(renderer,true)
  function step(count=1){
    for(let i=0;i<count;i++)renderer.onBeforeFrame(ms+=50)
  }
  function until(done){
    for(let i=0;i<1200&&!done();i++)step()
    assert.ok(done(),'timed out at x='+box.x+' in '+life.state)
  }
  return {life,box,flags,moves,poses,step,until}
}

test('free walks still use a short route and yield to the pointer',()=>{
  const {life,box,flags,until,step}=scene('free')
  flags.idle=false
  until(()=>box.x>0)
  until(()=>life.state!=='walk')
  assert.ok(box.x<box.limitX/2)
  assert.ok(Math.abs(box.y-160)<1)
  until(()=>life.state==='walk')
  flags.near=true
  step()
  assert.equal(life.state,'stand')
})

test('idle-only walking waits, yields to activity and resumes without blocking explicit walks',()=>{
  const {life,flags,moves,poses,until,step}=scene('free',{idleWalk:true})
  flags.idle=false
  step(600)
  assert.equal(moves.length,0)
  assert.ok(poses.includes('tilt')||poses.includes('stretch'))
  flags.idle=true
  until(()=>moves.length>0)
  flags.idle=false
  const paused=moves.length
  step(100)
  assert.equal(moves.length,paused)
  flags.idle=true
  until(()=>moves.length>paused)
  flags.idle=false
  step()
  const before=moves.length
  flags.near=true
  life.invoke('walk')
  step(10)
  assert.ok(moves.length>before)
})

test('zone uses screen percentages and contains the entire pet on repeated turns',()=>{
  const {life,flags,moves,box,step}=scene('zone',{x:900,idleWalk:true,autowalk:false})
  flags.idle=false
  assert.equal(life.hold('walk'),true)
  assert.equal(box.x,900)
  step(600)
  const entered=moves.findIndex(p=>p.x<=500)
  assert.ok(entered>1)
  assert.ok(moves.every((p,i)=>Math.abs(p.x-(moves[i-1]?.x??900))<2))
  assert.ok(moves.slice(entered).every(({x})=>x>=200&&x+box.w<=600))
  const turn=moves.findIndex(({x})=>x<=203)
  assert.ok(turn>=0)
  assert.ok(moves.slice(turn+1).some(({x})=>x>=497))
  life.hold('')
  const x=box.x
  step(300)
  assert.equal(box.x,x)
})

test('narrow zones center the pet as far as the viewport allows',()=>{
  const {walkingLimits}=runInNewContext(source+'\n;({walkingLimits})',{})
  for(const [walkStart,x] of [[0,0],[30,275],[75,700]]){
    const cfg={walkMode:'zone',walkStart,walkEnd:walkStart+25}
    const {left,right}=walkingLimits(cfg,{w:300,limitX:700})
    assert.deepEqual([left,right],[x,x])
  }
})

for(const mode of ['cross','tunnel']){
  test(mode+' walks straight to the far side in both directions despite pointer proximity',()=>{
    for(const x of [80,820]){
      const {life,box,flags,moves,poses,until}=scene(mode,{x,stage:{left:0,right:1000,spans:[[300,600]]}})
      until(()=>life.state==='walk')
      assert.equal(box.x,x)
      flags.near=true
      until(()=>Math.abs(box.x-x)>=350)
      assert.equal(life.state,'walk')
      assert.equal(flags.mode,mode)
      assert.equal(flags.hidden,mode==='tunnel')
      until(()=>life.state!=='walk')
      assert.deepEqual(poses,['walk','stand'])
      assert.ok(Math.abs(box.x-(x===80?900:0))<=2)
      assert.ok(moves.every(p=>p.y===220))
      const sign=x===80?1:-1
      assert.ok(moves.every((p,i)=>!i||sign*(p.x-moves[i-1].x)>=0))
      assert.equal(flags.mode,'')
      assert.equal(flags.hidden,false)
    }
  })
}

test('tunnel stays inside the stage and hides the full pet anywhere over the message body',()=>{
  const stage={left:200,right:800,bodyLeft:345,bodyRight:620,spans:[[245,620]]}
  for(const x of [200,700]){
    const {life,box,moves,until}=scene('tunnel',{stage,x})
    life.invoke('walk')
    until(()=>life.state!=='walk')
    assert.equal(box.x,x===200?700:200)
    assert.ok(moves.every(p=>p.x>=stage.left&&p.x+box.w<=stage.right))
    const overlap=moves.filter(p=>p.x+box.w>stage.bodyLeft&&p.x<stage.bodyRight)
    assert.ok(overlap.length>0)
    assert.ok(overlap.every(p=>p.hidden&&p.opacity===0))
    assert.ok(moves.every(p=>!p.hidden||p.x>=245&&p.x<=620))
    assert.ok(moves.some(p=>p.opacity>0&&p.opacity<1))
  }
})

for(const walkMode of ['cross','pause','zone','tunnel']){
  test(walkMode+' starts and stops at the current location without snapping',()=>{
    for(const automatic of [false,true]){
      const {life,box,moves,until,step}=scene(walkMode,{x:125,stage:{left:200,right:800,spans:[[400,550]],floor:310}})
      if(automatic)until(()=>life.state==='walk')
      else life.invoke('walk')
      assert.equal(moves.length,0)
      step(15)
      assert.ok(box.x>125&&box.x<153)
      assert.ok(box.y>215)
      const at={...box}
      life.rest(4)
      step(30)
      assert.deepEqual(box,at)
    }
  })
}
test('an empty route remains visible and two separate messages leave the intervening blank space visible',()=>{
  for(const spans of [[],[[270,395],[575,640]]]){
    for(const x of [0,900]){
      const {life,moves,until}=scene('tunnel',{x,stage:{left:0,right:1000,spans}})
      life.invoke('walk')
      until(()=>life.state!=='walk')
      for(const p of moves){
        const occupied=spans.some(([lo,hi])=>lo<p.x&&p.x<hi)
        if(occupied)assert.ok(p.hidden&&p.opacity===0)
        else if(!spans.flat().includes(p.x))assert.ok(!p.hidden&&p.opacity===1)
      }
      assert.ok(moves.some(p=>p.x>400&&p.x<560&&!p.hidden))
    }
  }
})

test('pause waits once at the midpoint for the configured seconds, defaulting to two',()=>{
  for(const pauseTime of [undefined,1,2,3,5]){
    const {life,box,flags,poses,until,step}=scene('pause',{pauseTime})
    until(()=>life.state==='walk')
    flags.near=true
    until(()=>poses.at(-1)==='stand')
    step((pauseTime??2)*20-3)
    assert.ok(Math.abs(box.x-450)<.5)
    assert.equal(flags.hidden,false)
    step(8)
    assert.ok(box.x>450)
    until(()=>life.state!=='walk')
    assert.deepEqual(poses,['walk','stand','walk','stand'])
    assert.equal(box.x,900)
    assert.equal(box.y,220)
  }
})

for(const cause of ['rest','blocked','activity']){
  test('tunnel restores visibility at a text boundary on '+cause,()=>{
    const {life,box,flags,until,step}=scene('tunnel',{idleWalk:true,stage:{left:0,right:1000,spans:[[300,600]]}})
    until(()=>flags.hidden)
    if(cause==='rest')life.rest(2)
    if(cause==='blocked')flags.blocked=true
    if(cause==='activity')flags.idle=false
    step()
    assert.notEqual(life.state,'walk')
    assert.equal(flags.hidden,false)
    assert.equal(flags.mode,'')
    assert.equal(box.x,300)
  })
}
