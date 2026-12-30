// DSH Go loads the entire client for each isolated slot. Only the chosen
// overlay may start the pet. In a normal chat, retain the existing web mount.
function attachPet(start, ready) {
  const html=document.documentElement
  let owner=null,stop,waiting=0,outlet
  const changes=new MutationObserver(sync)
  const marks=new MutationObserver(sync)
  function sync(){
    clearTimeout(waiting)
    const form=html.getAttribute('data-dsh-go-island-form')
    const island=form!==null || html.hasAttribute('data-dsh-go-island') ||
      /^#dsh-go-(?:island|tab)=/.test(location.hash)
    const seat=form==='overlay'?document.querySelector('[data-xyj-seat="chat"]'):null
    const slot=seat?.closest('[data-slot="shell.overlay"]')
    if(outlet!==slot){
      marks.disconnect()
      outlet=slot
      if(slot)marks.observe(slot,{attributes:true,attributeFilter:['data-dsh-go-island']})
    }
    const selected=slot?.matches('[data-dsh-go-island~="shown"]') && !seat.hidden
    const target=island?(selected?seat:null):document.body
    if(owner!==target){
      stop?.()
      stop=null
      owner=null
      if(target && (island || ready())){
        owner=target
        stop=start(target,island)
      }
    }
    if(!island&&!owner)waiting=setTimeout(sync,500)
  }
  changes.observe(html,{attributes:true,attributeFilter:['data-dsh-go-island-form','data-dsh-go-island']})
  window.addEventListener('xiaoyuji-seat',sync)
  window.addEventListener('pagehide',e=>{
    if(e.persisted)return
    window.removeEventListener('xiaoyuji-seat',sync)
    clearTimeout(waiting)
    changes.disconnect()
    marks.disconnect()
    stop?.()
  })
  sync()
}

// Go's touch scanner traverses light DOM only. Give the real Shadow DOM
// controls backing rectangles under their visible bounds, never a screen
// blocker. Passive speech/animation, gutters and blank chat pass through.
function registerPetTouches(seat,dom,signal){
  const controls=['hit','wallet','magic','collapse','more','panel'].map(id=>dom.getElementById(id))
  const areas=[]
  const pet=dom.getElementById('pet')
  let inTunnel=false
  let frame=0,timer=0,last=-Infinity
  function paint(){
    frame=timer=0
    last=performance.now()
    let index=0
    const bounds=[]
    for(const control of controls){
      const style=getComputedStyle(control)
      if(style.visibility!=='visible'||control.hidden)continue
      const r=control.getBoundingClientRect()
      if(!r.width||!r.height)continue
      // The scanner skips boxes covering over 80% of its viewport.
      const parts=r.width*r.height>innerWidth*innerHeight*.78?2:1
      for(let i=0;i<parts;i++)
        bounds.push([r.left,r.top+i*r.height/parts,r.width,r.height/parts])
    }
    for(const [left,top,w,h] of bounds){
      let box=areas[index]
      if(!box){
        box=document.createElement('div')
        box.setAttribute('aria-hidden','true')
        seat.prepend(box)
        areas.push(box)
      }
      const css='position:fixed;pointer-events:auto;left:'+left+'px;top:'+top+'px;width:'+w+'px;height:'+h+'px'
      if(box.dataset.box!==css){
        box.dataset.box=css
        box.style.cssText=css
      }
      index++
    }
    while(areas.length>index)areas.pop().remove()
  }
  function schedule(){
    // Flush the native hit rectangles immediately on both tunnel boundaries.
    // A delayed hit box over the conversation would swallow the next tap.
    if(!signal.aborted&&inTunnel!==pet.classList.contains('inTunnel')){
      inTunnel=!inTunnel
      cancelAnimationFrame(frame);clearTimeout(timer)
      paint()
      return
    }
    if(frame||timer||signal.aborted)return
    const delay=90-(performance.now()-last)
    if(delay>0)timer=setTimeout(paint,delay)
    else frame=requestAnimationFrame(paint)
  }
  const changes=new MutationObserver(schedule),sizes=new ResizeObserver(schedule)
  for(const el of [...controls,pet,dom.getElementById('dock')]){
    changes.observe(el,{attributes:true,attributeFilter:['hidden','class','style','data-behavior']})
    sizes.observe(el)
  }
  for(const event of ['transitionend','animationend','pointerup'])
    dom.addEventListener(event,schedule,{signal})
  signal.addEventListener('abort',()=>{
    sizes.disconnect()
    changes.disconnect()
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    areas.forEach(el=>el.remove())
  },{once:true})
  // The native scanner may sample the overlay before the first animation
  // frame. The initial layout is ready, so expose its touch regions now.
  paint()
}
