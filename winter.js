// Snow movement adapted from Peter Wetherall's javascript-snow (MIT).
// https://github.com/pweth/javascript-snow — see assets/snow.LICENSE.
// Only animate the narrow strip above the composer. Use elapsed time so
// the falling speed doesn't depend on the refresh rate of the monitor.
function composerSnowfall(canvas) {
  let ctx,flakes=[],width=0,height=0,scale=1,light=false,frame=0,last=0
  function flake(){
    return {
      size:Math.random()*1.05+.6,
      baseX:Math.random()*width,
      distance:Math.random()*10+2,
      opacity:Math.random()*.58+.24,
      radians:Math.random()*Math.PI*2,
      fallSpeed:Math.random()*16+13,
      y:Math.random()*height
    }
  }
  function draw(dt){
    ctx.clearRect(0,0,width,height)
    ctx.fillStyle=light?'#76a8da':'#fff'
    for(const s of flakes){
      s.y+=s.fallSpeed*dt
      if(s.y>height+s.size)s.y=-s.size
      s.radians+=dt*1.2
      const x=s.baseX+s.distance*Math.sin(s.radians)
      ctx.globalAlpha=s.opacity
      ctx.beginPath()
      ctx.arc(x,s.y,s.size,0,2*Math.PI)
      ctx.fill()
    }
  }
  function animate(now){
    frame=0
    if(document.hidden||canvas.hidden||!canvas.isConnected||canvas.getRootNode().host?.hidden)return
    if(!last||now-last>=32){
      draw(last?Math.min(.08,(now-last)/1000):0)
      last=now
    }
    frame=requestAnimationFrame(animate)
  }
  function stop(){
    cancelAnimationFrame(frame)
    frame=last=0
    canvas.hidden=true
  }
  function show(w,h,pale,still){
    if(!ctx)ctx=canvas.getContext('2d')
    if(!ctx)return
    const dpr=Math.min(2,window.devicePixelRatio||1)
    const dirty=canvas.hidden||light!==pale
    light=pale
    canvas.hidden=false
    if(w!==width||h!==height||dpr!==scale){
      width=w;height=h;scale=dpr
      canvas.width=Math.round(width*scale)
      canvas.height=Math.round(height*scale)
      canvas.style.width=width+'px'
      canvas.style.height=height+'px'
      canvas.style.top=-height+'px'
      ctx.setTransform(scale,0,0,scale,0,0)
      flakes=Array.from({length:Math.min(76,Math.ceil(width*height/1630))},flake)
      draw(0)
    }else if(dirty)draw(0)
    if(still){
      cancelAnimationFrame(frame)
      frame=last=0
    }else if(!frame)frame=requestAnimationFrame(animate)
  }
  return {show,stop}
}

// The effects live in the plugin shadow tree. Neither images nor inline
// styles are inserted into the host. Only read layout and focus state.
function winterTrim({$,layers,cfg}){
  const root=$('winter'),frost=$('winterFrost'),cap=$('winterCap')
  const snow=composerSnowfall($('winterSnow'))
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const enabled=()=>cfg.winterScene
  function hide(){
    root.hidden=cap.hidden=frost.hidden=true
    snow.stop()
  }
  function place(card,r,space,busy){
    if(!enabled()){hide();return}
    const style=getComputedStyle(card)
    const rgb=style.color.match(/[0-9.]+/g)
    const light=rgb&&rgb.length>=3?rgb[0]*.213+rgb[1]*.715+rgb[2]*.072<145:!matchMedia('(prefers-color-scheme:dark)').matches
    root.classList.toggle('light',light)
    root.hidden=false
    root.style.transform='translate3d('+r.left+'px,'+r.top+'px,0)'
    root.style.width=r.width+'px'
    root.style.height=r.height+'px'
    if(!frost.style.getPropertyValue('--frost'))frost.style.setProperty('--frost','url("'+layers.frost+'")')
    frost.style.borderRadius=style.borderRadius
    frost.classList.toggle('faint',card.matches(':focus-within')||!!card.querySelector('textarea[placeholder]:not(:placeholder-shown),[contenteditable="true"][data-empty="false"]'))
    frost.hidden=false
    cap.hidden=space<7||busy
    if(!cap.hidden){
      if(!cap.style.getPropertyValue('--cap'))cap.style.setProperty('--cap','url("'+layers.snowcap+'")')
      const px=Math.min(36,Math.max(9,parseFloat(style.borderTopLeftRadius)||12,parseFloat(style.borderTopRightRadius)||12))
      // Downsample the source crop in CSS to smooth the few-pixel ridge.
      const h=(r.width<460?4:5)*4
      cap.style.left=px+'px'
      cap.style.width=(r.width-2*px)+'px'
      cap.style.top=-(h+r.top-Math.floor(r.top))+'px'
      cap.style.height=h+'px'
    }
    if(space>12&&!busy)snow.show(Math.floor(r.width),Math.min(96,Math.floor(space)),light,reduced.matches)
    else snow.stop()
  }
  return {place,hide,enabled}
}
