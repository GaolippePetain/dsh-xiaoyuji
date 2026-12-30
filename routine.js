// Positions refer to the left edge of the full pet, not its centre.
function walkingLimits(cfg,{w,limitX,stage}){
  const width=limitX+w
  let left=0,right=width
  if(cfg.walkMode==='zone'){
    left=width*cfg.walkStart/100
    right=width*cfg.walkEnd/100
  }else if(stage&&cfg.walkMode!=='free'){
    left=stage.left;right=stage.right
  }
  if(right-left<w){
    const home=Math.max(0,Math.min(limitX,(left+right-w)/2))
    return {left:home,right:home}
  }
  return {left,right:right-w}
}
function crossingMode(mode){
  return mode==='cross'||mode==='pause'||mode==='tunnel'
}
// Map only the distance that overlaps prose to a brief passage. Keep normal
// walking speed over *all* empty space, even in an unusually wide window.
function tunnelPath(box,sign,distance,speed){
  const {x,stage}=box
  if(!stage)return null
  const segments=[]
  // Each interval in stage.spans describes possible pet LEFT positions.
  // Touching a boundary is safe. Clamp each interval to this leg, including
  // when a user starts from the middle or has already passed the text.
  for(const [left,right] of stage.spans||[]){
    const a=sign>0?left-x:x-right,b=sign>0?right-x:x-left
    const start=Math.max(0,a),end=Math.min(distance,b)
    if(end>start)segments.push({start,end})
  }
  if(!segments.length)return null
  segments.sort((a,b)=>a.start-b.start)
  const fade=.24*speed,inside=.65*speed
  let len=distance
  for(const span of segments){
    span.cost=2*fade+inside-(span.end-span.start)
    len+=span.cost
  }
  return {len,at(d){
    for(const {start,end,cost} of segments){
      const t=d-start
      if(t<=0)break
      if(t<fade)return [start,1-t/fade]
      if(t<fade+inside)return [start+(end-start)*(t-fade)/inside,0]
      if(t<2*fade+inside)return [end,(t-fade-inside)/fade]
      d-=cost
    }
    return [Math.min(d,distance),1]
  },restore(px){
    const d=sign*(px-x)
    const span=segments.find(s=>d>s.start&&d<s.end)
    if(!span)return px
    return x+sign*(d-span.start<span.end-d?span.start:span.end)
  }}
}
// Idle decisions run on the plugin's own clock. Only deliberate placements are persisted.
function companion(cfg, host) {
  const rand=(lo,hi)=>lo+Math.random()*(hi-lo)
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let state='stand', eta=3.6, lock=0, from=0, remaining=0, direction=-1
  let phase=0, speed=0, stride=0, explicit=false, journeys=0, pace=0, prev=0
  let stepTime=0,deferred=0
  let handle=0, stopped=false, next='walk', lane=0, targetY=0, total=0
  let crossing='',tunnel=null,midpoint=0,pauseUntil=0,waiting=false
  function leaveRoute(interrupted){
    if(!crossing)return
    if(interrupted&&tunnel){
      const box=host.box()
      const safe=tunnel.restore(box.x)
      if(Math.abs(safe-box.x)>.001)host.move(safe,box.y)
    }
    crossing='';tunnel=null;midpoint=pauseUntil=0
    host.passage('',false,1)
  }
  // Only short reactions need a new impulse. Dance, postures and facial
  // accessories can stay live without restarting their animation clocks.
  const lengths={pat:[1.45,1.53],happy:[1,1.95],poke:[.75,1.16],play:[1.72,1.68],combo:[1.55,1.72]}
  const shared=[...Object.keys(lengths),'tilt','stretch','dance','loading']
  const spatial=['walk','sit','glasses','surprise','sweat','cry']
  let engine=null,held='',playing=false,replay=0,initialDirection=1
  function supports(key,three){
    return !!engine?.setHeldAction&&(shared.includes(key)||(three&&spatial.includes(key)))
  }
  function suspend(){
    if(playing){
      engine.setHeldAction('')
      explicit=false
    }
    playing=false;replay=0
  }
  function pose(key, duration, force=false){
    state=key;eta=duration;explicit=force
    host.pose(key,phase,0)
  }
  function rest(delay=3,keepSeat=false){
    leaveRoute(true)
    waiting=false
    suspend()
    if(state!=='sit'||!keepSeat)pose('stand',.25)
    lock=delay
  }
  function reset(delay=3){
    journeys=0;next='walk';rest(delay)
  }
  function walk(manual,turning=false){
    const box=host.box()
    const {w,h,x,y}=box
    const {left:lo,right:hi}=walkingLimits(cfg,box)
    const left=x-lo,right=hi-x
    const minimum=Math.min((hi-lo)*.38,h*1.5)
    if(Math.max(left,right)<16||(cfg.walkMode==='zone'&&hi-lo<32)){pose(playing?'stand':'tilt',2);return}
    if(playing||crossingMode(cfg.walkMode)||left<=minimum||right<=minimum||!journeys)direction=right>left?1:-1
    else if(Math.random()<.33)direction*=-1
    const space=direction>0?right:left
    stride=h*.27
    // A deliberate drop outside a zone is valid. Walk into the range before
    // starting the first short leg, then keep all turns inside the range.
    const approach=Math.max(0,-left,-right)
    total=remaining=playing?space-2:Math.min(space,approach+Math.round(rand(4.5,8.8))*stride)
    speed=stride*rand(.95,1.15);phase=0;pace=0;from=x;lane=y
    stepTime=deferred=0
    targetY=Math.min(y,(box.stage?.floor??Infinity)-h)
    if(crossingMode(cfg.walkMode)){
      crossing=cfg.walkMode
      if(crossing==='tunnel')tunnel=tunnelPath(box,direction,space,speed)
      total=remaining=tunnel?tunnel.len:space
      if(crossing==='pause')midpoint=total/2
      host.passage(crossing,false,1)
    }else targetY=host.lane(x+direction*total,targetY,h,w)
    journeys++
    // Keep the same canvas orientation on return journeys. The rig turns
    // through the front instead of flipping an entire frame at the edge.
    if(!turning){initialDirection=direction;host.face(direction<0)}
    if(playing)engine.setHeldAction('walk',direction*initialDirection)
    pose('walk',0,manual)
  }
  function repeat(){
    engine.react(held)
    replay=lengths[held][host.three()?1:0]+rand(.34,.68)
  }
  function startHeld(){
    playing=true
    if(held==='walk'){walk(true);return}
    engine.setHeldAction(held)
    pose(['sit','tilt','stretch'].includes(held)?held:'stand',Infinity,true)
    if(lengths[held])repeat()
    else if(held==='dance')engine.react('dance')
  }
  function hold(key=''){
    if(stopped||(key&&!supports(key,host.three())))return false
    if(key===held&&(playing||!key))return true
    held=key||''
    if(!held){reset(.5);return true}
    rest(0)
    if(!document.hidden&&!host.hidden()&&!host.blocked())startHeld()
    return true
  }
  function invoke(key){
    leaveRoute(true)
    waiting=false
    suspend()
    lock=0
    if(key==='walk'&&host.three())walk(true)
    else if(key==='sit'&&host.three()){
      if(state==='sit')rest(3)
      else pose('sit',rand(10,15),true)
    }else if(key==='stretch'||key==='tilt')pose(key,key==='tilt'?2.3:3.1,true)
  }
  function choose(){
    if(state==='walk'){
      // Complete the turn to face the user before settling into a seated pose.
      next=journeys%3===1?'sit':journeys%3===2?'tilt':Math.random()<.5?'stretch':'sit'
      pose('stand',rand(.6,1.15));return
    }
    if(state!=='stand'){
      next=state==='sit'?'tilt':'walk'
      pose('stand',rand(1.7,3.5));return
    }
    if(!host.three()){
      pose(Math.random()<.7?'tilt':'stretch',2.6)
      lock=0;return
    }
    if(next==='walk')walk(false)
    else pose(next,next==='sit'?rand(6.5,11):next==='tilt'?2.3:3.1)
  }
  // Use the renderer's timestamp for both the feet and the position in the window.
  // The seated 2D character only needs occasional idle decisions.
  function frame(ms){
    if(stopped)return
    if(state!=='walk'&&ms-prev<66)return
    let dt=Math.min(state==='walk' ? .06 : .15,Math.max(0,(ms-prev)/1000));prev=ms
    if(document.hidden||host.hidden()){stepTime=deferred=0;return}
    if(lock>0){lock-=dt;return}
    if(host.blocked()){
      if(crossing)rest(1)
      return
    }
    if(held&&!playing&&!explicit)startHeld()
    if(playing&&state!=='walk'){
      if(held==='walk'){
        eta-=dt
        if(eta<=0)walk(true,true)
      }else if(replay>0){
        replay-=dt
        if(replay<=0)repeat()
      }
      return
    }
    if(!explicit&&(!cfg.autowalk||reduced.matches)){
      leaveRoute(true)
      if(state!=='stand')pose('stand',3.5)
      return
    }
    // Only delay autonomous travel. While the user works the character can
    // still react in place, and a manual walk always takes precedence.
    if(!explicit&&host.three()&&cfg.idleWalk){
      if(!host.idle()){
        if(state==='walk'){next='walk';rest(.25);return}
        if(waiting||(state==='stand'&&next==='walk')){
          if(!waiting){waiting=true;eta=rand(6,10)}
          eta-=dt
          if(eta<=0){
            if(state==='stand')pose(Math.random()<.7?'tilt':'stretch',2.6)
            else pose('stand',rand(10,18))
          }
          return
        }
      }else if(waiting){
        waiting=false;pose('stand',.2)
      }
    }
    if(state==='walk'){
      if(!explicit&&!crossing&&host.near()){
        next='walk';rest(2.6);return
      }
      if(ms<pauseUntil)return
      // Spread an isolated missed frame over the next few steps. Do not
      // catch up a hidden tab or move the body independently of the feet.
      if(!stepTime)stepTime=dt
      stepTime+=(dt-stepTime)*.22
      const due=dt+deferred
      dt=Math.min(due,dt+deferred*.38,stepTime*1.30,.055)
      deferred=Math.min(.03,Math.max(0,due-dt))
      const untilStop=remaining-midpoint
      pace=Math.min(1,pace+dt*4.3,Math.sqrt(untilStop/Math.max(1,speed*.22)))
      const step=speed*pace*dt
      const distance=untilStop-step<.12?untilStop:step
      remaining-=distance
      phase=(phase+distance/stride*Math.PI*2)%(Math.PI*2)
      const t=1-remaining/total,k=t*t*(3-2*t)
      let offset=total-remaining
      if(tunnel){
        const [position,opacity]=tunnel.at(offset)
        host.passage(crossing,opacity===0,opacity)
        offset=position
      }
      host.move(from+direction*offset,lane+(targetY-lane)*k)
      if(midpoint&&remaining<=midpoint){
        midpoint=pace=0;pauseUntil=ms+1000*(cfg.pauseTime??2)
        host.pose('stand',phase,0)
        return
      }
      host.pose('walk',phase,pace)
      if(remaining<.12){
        leaveRoute(false)
        if(playing)pose('stand',.34,true)
        else choose()
      }
      return
    }
    if(state==='stand'&&host.near())return
    eta-=dt
    if(eta<=0){
      if(explicit&&state!=='walk'){rest(3);return}
      if(!host.three()&&state!=='stand'){pose('stand',rand(7,15));return}
      choose()
    }
  }
  function connect(renderer,three){
    clearInterval(handle);handle=0
    leaveRoute(true)
    suspend()
    if(engine?.onBeforeFrame===frame)engine.onBeforeFrame=null
    engine=renderer
    if(!supports(held,three))held=''
    prev=performance.now()
    if(three)engine.onBeforeFrame=frame
    else handle=setInterval(()=>frame(performance.now()),85)
  }
  function stop(){
    leaveRoute(false)
    stopped=true;clearInterval(handle)
    if(engine?.onBeforeFrame===frame)engine.onBeforeFrame=null
    engine=null;held='';playing=false
  }
  return {reset,rest,invoke,hold,get held(){return held},get state(){return state},get crossing(){return crossing},connect,stop}
}
