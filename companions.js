function springArt(el,percent,cropped,pressed=false){
  const k=percent/100
  const pose=(x,y,r=0)=>'scale('+(1+k*x)+','+(1+k*y)+') rotate('+(cropped?0:r*k)+'deg)'
  const frames=pressed?['none',pose(.055,-.075)]:[pose(.12,-.18),pose(-.075,.10,-2),pose(.04,-.035),pose(-.007,.02),'none']
  return el.animate(frames.map(transform=>({transform})),{duration:pressed?92:430,easing:'ease-out',fill:pressed?'forwards':'none'})
}

// Still art uses a single cached canvas. Only the sign needs live lettering.
function createBoard(canvas,src,options){
  const img=new Image(),ctx=canvas.getContext('2d')
  const still=matchMedia('(prefers-reduced-motion: reduce)')
  const sign=options.skin==='board'
  const cloud=options.skin==='ponder-pet'&&options.cloud?new Image():null
  let cloudFrame=0,progress=0
  // Anchor flat cut edges during the spring animation, independently of mirroring.
  const cropped=sign||options.skin==='expert'||options.skin==='what'
  const fallback='"Segoe UI","Microsoft YaHei UI",sans-serif'
  let left=false,family=fallback
  let dead=false,bounce=null,stats=[],thinking=false
  canvas.width=460;canvas.height=600
  canvas.toggleAttribute('data-cropped',cropped)
  function paint(){
    if(dead||!img.naturalWidth)return
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.save()
    if(left){ctx.translate(canvas.width,0);ctx.scale(-1,1)}
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    // Composite the original thought balloon independently. The body stays
    // anchored and the artist's text reads left to right on either side.
    if(cloud&&progress&&cloud.naturalWidth){
      ctx.save()
      const k=1-Math.pow(1-progress,3),scale=.84+.16*k+.055*Math.sin(Math.PI*k)
      ctx.globalAlpha=k
      ctx.translate(365,295);ctx.scale(scale,scale);ctx.translate(-365,-295)
      ctx.drawImage(cloud,0,0)
      if(left)readable(cloud)
      ctx.restore()
    }
    // Reflect the existing UNROT lettering back along the axis of the
    // sleeve / hat brim. Source PNGs and the artist's strokes stay intact.
    if(left&&(options.skin==='tag'||options.skin==='xmas')){
      const [x,y,angle,w,h]=options.skin==='tag'?[471.4,468.8,-.96,50,14]:[509,296.5,-.07,58,21]
      ctx.translate(x,y)
      ctx.rotate(angle)
      ctx.beginPath();ctx.roundRect(-w/2,-h/2,w,h,options.skin==='tag'?2:[7,3,5,6]);ctx.clip()
      ctx.scale(-1,1);ctx.rotate(-angle)
      ctx.drawImage(img,-x,-y)
    }else if(left&&options.skin==='ponder'){
      readable(img)
    }
    ctx.restore()
    if(!sign)return
    const [total,spent,band,warn]=stats
    ctx.save()
    ctx.translate(left?canvas.width-167:167,376)
    ctx.rotate(left ? .213 : -.213)
    ctx.direction='ltr'
    ctx.textAlign='center';ctx.textBaseline='middle'
    const line=(text,y,size,color,width=204)=>{
      ctx.fillStyle=color
      ctx.font='700 '+size+'px '+family
      const natural=ctx.measureText(text).width
      if(natural>width)ctx.font='700 '+Math.max(24,size*width/natural)+'px '+family
      ctx.fillText(text,0,y,width)
    }
    line(thinking?'思考中…':warn?'余额偏低':'当前余额',-112,38,warn?'#aa4818':'#37528a')
    line(total||'···',-35,75,'#143f9f')
    line(spent||'查询中',49,39,'#304975')
    if(band){
      const peak=band.includes('峰'),width=band.length>2?178:126
      ctx.fillStyle=peak?'#ffebd8':'#ddf5ee'
      ctx.beginPath();ctx.roundRect(-width/2,91,width,57,28);ctx.fill()
      line(band,119,36,peak?'#93410d':'#00654f',width-16)
    }
    ctx.restore()
  }
  function readable(layer){
    const x=92,y=100,w=264,h=56
    ctx.translate(2*x+w,0);ctx.scale(-1,1)
    ctx.drawImage(layer,x,y,w,h,x,y,w,h)
  }
  function setThinking(v){
    if(dead||v===thinking)return
    thinking=v
    if(sign)paint()
    if(!cloud)return
    cancelAnimationFrame(cloudFrame)
    if(!v||still.matches){progress=Number(v);paint();return}
    const start=performance.now()
    function step(now){
      if(dead||!thinking)return
      progress=Math.max(0,Math.min(1,(now-start)/230))
      paint()
      if(progress<1)cloudFrame=requestAnimationFrame(step)
    }
    cloudFrame=requestAnimationFrame(step)
  }
  const ready=new Promise((resolve,reject)=>{
    if(cloud){cloud.onload=paint;cloud.src=options.cloud}
    img.onload=()=>{
      if(!sign){canvas.width=img.naturalWidth;canvas.height=img.naturalHeight}
      paint();resolve()
    }
    img.onerror=reject;img.src=src
  })
  function react(key){
    if(key==='idle')bounce?.cancel()
    if(dead||['type','wake','sleep','idle'].includes(key))return
    bounce?.cancel()
    if(still.matches||!options.spring)return
    bounce=springArt(canvas,options.spring,cropped,key==='press')
  }
  return {ready,react,look(){},petPose(){},drag(){bounce?.cancel()},
    setSide(isLeft){
      if(dead||left===!!isLeft)return
      left=!!isLeft;paint()
    },
    setFont(stack){
      if(dead||!sign)return
      family=typeof stack==='string'&&stack.trim()||fallback
      paint()
      if(document.fonts?.status==='loading')document.fonts.ready.then(paint)
    },
    updateSign(...values){
      if(sign&&values.some((v,i)=>v!==stats[i])){stats=values;paint()}
    },
    setThinking,
    destroy(){dead=true;cancelAnimationFrame(cloudFrame);bounce?.cancel()}}
}

// This decoration lives in the pet's Shadow DOM. Only measure the host card,
// never reparent it or write to the editor, its controls or their styles.
function composerPeek({img,toggle,src,cfg,save,signal,strip,$,layers,chirp,syncBounceRow}){
  let anchor=null,frame=0,listeners=null,drag=null,track=null,spring=null
  const still=matchMedia('(prefers-reduced-motion: reduce)')
  const trim=winterTrim({$,layers,cfg})
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
  cfg.christmasX=Number.isFinite(cfg.christmasX)?clamp(cfg.christmasX,0,1):.76
  const movable=()=>cfg.christmasPeek&&cfg.christmasDrag
  function bounce(){
    spring?.cancel()
    if(!img.hidden&&!still.matches&&cfg.spring)spring=springArt(img,cfg.spring,true)
  }
  function tap(){
    bounce()
    chirp()
  }
  function finish(commit){
    const state=drag
    if(!state)return
    drag=null
    if(img.hasPointerCapture(state.id))img.releasePointerCapture(state.id)
    if(movable())img.dataset.move='ready'
    if(commit&&!state.moved)tap()
    else if(commit&&state.allow){cfg.christmasX=state.ratio;save()}
    schedule()
  }
  function hideAvatar(){
    finish(false)
    spring?.cancel()
    img.hidden=true
    track=null
  }
  function hide(){
    hideAvatar()
    trim.hide()
  }
  function move(e){
    if(!drag||e.pointerId!==drag.id||!track)return
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return
    drag.moved=true
    if(!drag.allow)return
    const {left,width,lo,hi}=track
    drag.ratio=(clamp(e.clientX-drag.offset,lo,hi)-left)/width
    schedule()
  }
  img.addEventListener('pointerdown',e=>{
    if(!cfg.christmasPeek||drag||!track||e.button!==0||!e.isPrimary)return
    e.preventDefault()
    spring?.cancel()
    const r=img.getBoundingClientRect()
    img.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,allow:movable(),offset:e.clientX-r.left-r.width/2,ratio:track.actual}
    if(drag.allow)img.dataset.move='active'
  },{signal})
  img.addEventListener('pointermove',move,{signal})
  img.addEventListener('pointerup',e=>{
    if(drag?.id!==e.pointerId)return
    move(e)
    finish(true)
  },{signal})
  for(const type of ['pointercancel','lostpointercapture'])img.addEventListener(type,e=>{
    if(drag?.id===e.pointerId)finish(false)
  },{signal})
  img.addEventListener('keydown',e=>{
    if(!track||!cfg.christmasPeek)return
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();e.stopPropagation()
      if(!e.repeat)tap()
      return
    }
    if(!movable())return
    const {lo,hi,actual,left,width}=track
    const here=left+actual*width
    const x={ArrowLeft:here-8,ArrowRight:here+8,Home:lo,End:hi}[e.key]
    if(typeof x!=='number')return
    e.preventDefault();e.stopPropagation()
    cfg.christmasX=(clamp(x,lo,hi)-left)/width
    save();schedule()
  },{signal})
  const excluded='[hidden],[inert],[aria-hidden="true"],[data-conversation-variant="embedded"],[data-content-phase="settling"],[role="dialog"],aside'
  const schedule=()=>{if(listeners&&!frame)frame=requestAnimationFrame(place)}
  const changes=new MutationObserver(schedule)
  const sizes=new ResizeObserver(schedule)
  function observe(card){
    if(anchor!==card)finish(false)
    changes.disconnect();sizes.disconnect()
    anchor=card
    if(!card)return
    sizes.observe(card)
    if(card.parentElement)sizes.observe(card.parentElement)
    // Watch only the route to the card. Streaming chat text is not observed.
    for(let el=card;el&&el!==document.body;el=el.parentElement)
      changes.observe(el,{childList:true,attributeFilter:['style','class','hidden','inert','aria-hidden','data-content-phase','data-composer-card']})
  }
  function visible(card){
    if(!card?.isConnected||!card.hasAttribute('data-composer-card')||card.closest(excluded))return false
    const r=card.getBoundingClientRect()
    return r.width>=140&&r.height>=25&&r.right>0&&r.left<innerWidth&&r.top<innerHeight&&r.bottom>0&&
      (card.checkVisibility?card.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}):getComputedStyle(card).visibility==='visible')
  }
  function place(){
    frame=0
    if(!listeners||document.hidden||img.getRootNode().host?.hidden){hide();return}
    if(!visible(anchor)){
      const cards=document.getElementById('root')?.querySelectorAll('[data-composer-card]')||[]
      const card=Array.from(cards).find(visible)
      if(!card){
        if(anchor&&!anchor.isConnected)observe(null)
        hide()
        return
      }
      observe(card)
    }
    const r=anchor.getBoundingClientRect(),v=window.visualViewport
    const top=v?.offsetTop||0,left=v?.offsetLeft||0,right=left+(v?.width||innerWidth)
    const size=Math.min(56,Math.max(36,Math.round(r.width*.068)),Math.floor(r.top-top-4))
    // Keep the whole image outside the native border, including at fractional zoom.
    const y=Math.floor(r.top)-size
    if(r.top<=top||r.top>top+(v?.height||innerHeight)){hide();return}
    // Leave action menus and the task status line readable. The home-page
    // composer can be standalone, without a data-composer-seat ancestor.
    const seat=anchor.closest('[data-composer-seat]')||anchor
    const obstacles=[strip,...seat.querySelectorAll('[data-chat-running],[role="status"],[role="menu"],[role="listbox"],[data-composer-overlay] > *')]
      .filter(el=>!el.hidden).map(el=>el.getBoundingClientRect())
      .filter(b=>b.width>1&&b.height>1&&b.bottom>r.top-96&&b.top<r.top&&b.right>r.left&&b.left<r.right)
    trim.place(anchor,r,r.top-top,obstacles.length>0)
    if(!cfg.christmasPeek||!img.naturalWidth||size<28){hideAvatar();return}
    const inset=Math.min(24,r.width*.08)
    const lo=Math.max(r.left+inset,left)+size/2,hi=Math.min(r.right-inset,right)-size/2
    if(hi<lo){hideAvatar();return}
    for(const ratio of [drag?.ratio??cfg.christmasX,.24,.76,.5]){
      const x=Math.round(clamp(r.left+r.width*ratio,lo,hi)-size/2)
      if(obstacles.some(b=>b.bottom>y&&b.right>x-4&&b.left<x+size+4))continue
      track={lo,hi,left:r.left,width:r.width,actual:(x+size/2-r.left)/r.width}
      if(movable())img.setAttribute('aria-valuenow',String(Math.round(track.actual*100)))
      if(img.width!==size)img.width=img.height=size
      img.style.left=x+'px'
      img.style.top=y+'px'
      img.toggleAttribute('data-flip',cfg.christmasFlip&&track.actual<.5)
      img.hidden=false
      return
    }
    hideAvatar()
  }
  function stop(){
    listeners?.abort();listeners=null
    cancelAnimationFrame(frame);frame=0
    observe(null);hide()
  }
  function sync(){
    if(signal.aborted||(!cfg.christmasPeek&&!trim.enabled()))return
    if(!listeners){
      listeners=new AbortController()
      const options={passive:true,signal:listeners.signal}
      img.addEventListener('load',schedule,options)
      window.addEventListener('blur',()=>finish(false),options)
      for(const type of ['focusin','focusout','input'])document.addEventListener(type,e=>{
        if(cfg.winterScene&&anchor?.contains(e.target))schedule()
      },options)
      document.addEventListener('scroll',schedule,{...options,capture:true})
      document.addEventListener('transitionend',e=>{
        if(anchor&&e.target.contains(anchor))schedule()
      },options)
      document.addEventListener('visibilitychange',schedule,options)
      window.addEventListener('resize',schedule,options)
      window.visualViewport?.addEventListener('resize',schedule,options)
      window.visualViewport?.addEventListener('scroll',schedule,options)
    }
    if(cfg.christmasPeek&&!img.hasAttribute('src'))img.src=src
    schedule()
  }
  function controls(){
    syncBounceRow()
    $('christmasDrag').disabled=!cfg.christmasPeek
    $('christmasFlip').disabled=!cfg.christmasPeek
    $('dragPeekRow').toggleAttribute('data-disabled',!cfg.christmasPeek)
    $('flipPeekRow').toggleAttribute('data-disabled',!cfg.christmasPeek)
    finish(false)
    if(!movable()){
      img.removeAttribute('data-move')
      img.removeAttribute('aria-valuenow')
    }
    if(cfg.christmasPeek){
      if(movable())img.dataset.move='ready'
      img.removeAttribute('aria-hidden')
      img.tabIndex=0
      img.setAttribute('role',movable()?'slider':'button')
      img.setAttribute('aria-label',movable()?'圣诞头像水平位置':'点按圣诞头像')
    }else{
      for(const attr of ['tabindex','role','aria-label'])img.removeAttribute(attr)
      img.setAttribute('aria-hidden','true')
    }
  }
  for(const control of [toggle,$('christmasDrag'),$('christmasFlip'),$('winterScene')]){
    control.checked=cfg[control.id]
    control.onchange=()=>{
      cfg[control.id]=control.checked;save()
      controls()
      if(cfg.christmasPeek||trim.enabled())sync()
      else stop()
    }
  }
  controls()
  signal.addEventListener('abort',stop,{once:true})
  return {sync,bounce}
}

// Only local image files. Independent keys for the task row and each balance state.
function localArtwork(demo,slot='thinking'){
  const valid=s=>typeof s==='string'&&/^data:image\/(png|jpeg|webp|gif);base64,/i.test(s)
  function access(data){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('xiaoyu-illustration',1)
      open.onupgradeneeded=()=>open.result.createObjectStore('image')
      open.onerror=()=>reject(open.error)
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('image',data===undefined?'readonly':'readwrite')
        const store=tx.objectStore('image')
        const op=data===undefined?store.get(slot):data?store.put(data,slot):store.delete(slot)
        tx.oncomplete=()=>{db.close();resolve(op.result)}
        tx.onabort=()=>{db.close();reject(tx.error)}
      }
    })
  }
  return {
    async read(){
      if(demo)return ''
      const s=await access().catch(()=>'')
      return valid(s)?s:''
    },
    async select(file){
      if(!file){if(!demo)await access(null);return ''}
      if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type)||file.size>3*1024*1024)throw Error('请选择 3 MB 以内的 PNG、JPG、WebP 或 GIF。')
      const data=await new Promise((resolve,reject)=>{
        const r=new FileReader()
        r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)
      })
      if(!valid(data))throw Error('无法读取这张图片。')
      const img=new Image();img.src=data
      await img.decode().catch(()=>{throw Error('图片无法打开，请换一张。')})
      if(img.naturalWidth*img.naturalHeight>12000000)throw Error('图片过大，请选择 1200 万像素以内的图片。')
      if(!demo)await access(data)
      return data
    }
  }
}


// The task row owns at most one animated portrait. Restore the original
// status in place on completion or opt-out. Scrolling only pauses playback.
function taskCompanion({root,options,layers,model,getPet,onMood,onRunning=()=>{},done,lines,picture=()=>'',font=()=>'',initialPose,phrase,completion=()=>{},wantReaction=()=>false,failure=()=>{}}){
  const emoji=root.getElementById('diveEmoji')
  const dive=root.getElementById('dive'),target=dive.querySelector('canvas')
  const fallback=dive.querySelector('img'),msg=dive.querySelector('span'),time=dive.querySelector('small')
  const original=fallback.src
  const quotes=[lines.lines[2].split('//')[0],lines.idleLines[0],lines.patLines[1],lines.idleLines[7],lines.lines[6],lines.idleLines[6]]
  // The host owns scrolling, clipping, zoom and sticky elements. Only the
  // visible label is muted. Its siblings, including the live region, stay put.
  const host=document.createElement('div'),sheet=document.createElement('style')
  host.dataset.xyInline=''
  host.setAttribute('aria-hidden','true')
  sheet.textContent=inlineStyles
  host.attachShadow({mode:'open'}).append(sheet,dive)
  let active=false,reasoning=false,anchor=null,saved=null,since=0,listen=0,dead=false
  let lastPet,prevMood=false,previewEnd=0,width=0,inView=true
  let mini=null,owner=null,source=null,generation=0,idle=0,warmFont=''
  const sizeWatch=new ResizeObserver(layout)
  const visible=new IntersectionObserver(entries=>{
    const last=entries.at(-1)
    if(last?.target!==anchor||!saved)return
    inView=last.isIntersecting
    playback()
  })
  function restoreStyle(el,key,value,priority){
    if(value)el.style.setProperty(key,value,priority)
    else el.style.removeProperty(key)
  }
  function release(){
    if(!saved)return
    sizeWatch.disconnect();visible.disconnect()
    const {el,value,priority,parent,placed,pos,weight}=saved
    saved=null
    dive.hidden=true
    host.remove()
    if(el.style.getPropertyValue('opacity')==='0')restoreStyle(el,'opacity',value,priority)
    if(placed&&parent.style.position==='relative')restoreStyle(parent,'position',pos,weight)
    playback()
  }
  function mount(){
    const parent=anchor.parentElement
    // If a future host no longer exposes a separate label, leave its entire
    // running row readable rather than hiding the container of our own UI.
    if(!parent||anchor.matches('[data-chat-running]'))return
    const placed=getComputedStyle(parent).position==='static'
    saved={el:anchor,parent,value:anchor.style.opacity,priority:anchor.style.getPropertyPriority('opacity'),
      placed,pos:parent.style.position,weight:parent.style.getPropertyPriority('position')}
    if(placed)parent.style.setProperty('position','relative')
    parent.append(host)
    inView=true
    sizeWatch.observe(anchor);sizeWatch.observe(parent)
    visible.observe(anchor)
  }
  function art(){
    const {fish,using3D}=getPet()
    if(options.thinkArt==='live2d')return 'live2d'
    return picture()||(using3D&&options.thinkPet&&!options.mini?fish:'mini')
  }
  function playback(){
    const play=!!saved&&!dive.hidden&&inView&&!document.hidden
    mini?.setPaused?.(!play)
    const mirror=play&&typeof source==='object'?source:null
    if(mirror!==owner){
      owner?.mirrorTo(null);owner=mirror
      owner?.mirrorTo(target)
    }
  }
  function discard(){
    generation++
    owner?.mirrorTo(null);owner=null
    mini?.destroy();mini=null;source=null
    fallback.onerror=null
    fallback.hidden=target.hidden=true
    target.getContext('2d')?.clearRect(0,0,target.width,target.height)
  }
  async function draw(next){
    if(dead||source===next)return
    if(source)discard()
    source=next
    const ticket=++generation
    const live2d=next==='live2d',image=typeof next==='string'&&!live2d&&next!=='mini'
    dive.classList.toggle('illustrated',image)
    dive.classList.toggle('ponderArt',image&&next===layers?.ponder)
    dive.classList.toggle('live2d',live2d)
    // Always reserve exactly one portrait cell, even on a cold start.
    fallback.hidden=true;target.hidden=true
    if(image){
      fallback.onerror=()=>{fallback.onerror=null;fallback.src=original}
      fallback.src=next;fallback.hidden=false
      return
    }
    // A question can arrive before the idle callback. Start on the exact
    // cached VRM frame so the live canvas never displaces another portrait.
    if(!live2d&&initialPose?.naturalWidth){
      target.getContext('2d').drawImage(initialPose,0,0,target.width,target.height)
      target.hidden=false
    }
    if(typeof next==='object'){
      target.hidden=false
      playback()
      return
    }
    try{
      if(live2d){
        mini=createFish(target,layers,{mini:true})
        mini.setThinking(true)
      }else{
        const buffer=await model()
        if(ticket!==generation||dead)return
        if(!buffer)throw Error('model unavailable')
        mini=viewer.create(target,buffer,{mini:true})
        mini.setSymbols?.(options.symbols!==false)
      }
      // Render the first frame while parked, without running a hidden loop.
      mini.setPaused?.(true)
      await mini.ready
      if(ticket!==generation||dead)return
      target.hidden=false
      playback()
    }catch{
      if(ticket!==generation||dead)return
      mini?.destroy();mini=null
      target.hidden=true;fallback.src=original;fallback.hidden=false
    }
  }
  function warm(){
    if(dead||idle||active||!options.styleThink||document.hidden||getPet().switching)return
    if(warmFont&&warmFont===font()&&source)return
    const prepare=()=>{
      idle=0
      if(dead||active||!options.styleThink||document.hidden||getPet().switching)return
      if(!warmFont||warmFont!==font()){
        warmFont=font()
        const probe=document.createElement('div')
        probe.setAttribute('aria-hidden','true')
        probe.style.cssText='position:absolute;visibility:hidden;width:max-content;white-space:nowrap;font:500 14px/1.45 sans-serif;font-variant-numeric:tabular-nums'
        probe.style.fontFamily=warmFont
        probe.innerHTML='小鱼机 · 深度求索中……<small style="font-size:12px">0 秒</small>'
        root.append(probe)
        void probe.offsetWidth
        probe.remove()
      }
      const next=art()
      if(typeof next==='string')draw(next)
    }
    idle=window.requestIdleCallback?requestIdleCallback(prepare,{timeout:1200}):setTimeout(prepare,250)
  }
  function paintText(){
    if(!saved||dive.hidden)return
    const seconds=Math.max(0,Math.floor((performance.now()-since)/1000))
    const n=Math.floor(seconds/6),line=phrase?.(n)
    const title=width<208?'小鱼机思考中…':'小鱼机 · '+(line?.text??quotes[n%quotes.length])
    if(emoji){
      const isPonder=!!line?.pic&&line.pic===layers?.ponder
      const samePose=['ponder','ponder-pet'].includes(options.thinkArt)&&(isPonder||line?.pic===layers?.['ponder-face'])
      emoji.hidden=!line?.pic||width<255||samePose
      emoji.classList.toggle('ponderEmoji',isPonder)
      if(!emoji.hidden&&emoji.getAttribute('src')!==line.pic)emoji.src=line.pic
    }
    if(msg.textContent!==title)msg.textContent=title
    const elapsed=width>210?seconds+' 秒':''
    if(time.textContent!==elapsed)time.textContent=elapsed
  }
  function layout(){
    if(dead||!saved||!anchor?.isConnected)return
    // Compute local offsets on size changes only. There is no scroll listener
    // and no viewport hit-test that could unmask the whale behind the editor.
    const r=anchor.getBoundingClientRect(),box=host.getBoundingClientRect()
    const sx=box.width/host.offsetWidth||1,sy=box.height/host.offsetHeight||1
    width=(box.right-r.left)/sx
    if(!r.width||!r.height||width<115){
      dive.hidden=true
      restoreStyle(anchor,'opacity',saved.value,saved.priority)
      playback()
      return
    }
    const left=(r.left-box.left)/sx,h=Math.min(46,Math.max(30,r.height/sy+10))
    const top=(r.top+r.height/2-box.top)/sy-h/2
    Object.assign(dive.style,{left:left+'px',top:top+'px',width:width+'px',height:h+'px',fontFamily:font()})
    const color=getComputedStyle(anchor).color
    dive.style.setProperty('--xy-copy',color.endsWith(', 0)')?(document.body.hasAttribute('data-ds-dark-theme')?'#accfff':'#2857b5'):color)
    anchor.style.setProperty('opacity','0','important')
    dive.hidden=false
    paintText()
    draw(art())
    playback()
    const mid=r.top+r.height/2
    return {left:r.left,right:box.right,top:mid-h*sy/2,bottom:mid+h*sy/2}
  }
  function tick(){
    if(!saved)return
    if(!host.isConnected||host.parentElement!==anchor?.parentElement)sync()
    else paintText()
  }
  function sync(){
    if(dead)return
    const {fish}=getPet()
    const mood=reasoning&&options.thinkPet
    if(lastPet!==fish||prevMood!==mood){
      lastPet=fish;prevMood=mood
      onMood(mood)
      fish.setThinking?.(mood)
    }
    if(source&&(!options.styleThink||source!==art()))discard()
    mini?.setSymbols?.(options.symbols!==false)
    const show=active&&options.styleThink&&!document.hidden&&anchor?.isConnected
    if(saved&&(!show||saved.el!==anchor||host.parentElement!==anchor.parentElement))release()
    if(show){
      if(!saved)mount()
      return layout()
    }else warm()
  }
  function update({thinking,anchor:node,busy=thinking}){
    if(dead)return
    const wasActive=active
    active=busy&&!!node
    reasoning=thinking
    anchor=node
    if(active!==wasActive){
      clearInterval(listen)
      if(active){since=performance.now();listen=setInterval(tick,500)}
    }
    const bounds=sync()
    if(active!==wasActive)onRunning(active,bounds)
  }
  const end=kind=>{completion(kind);if(options.doneSound)done()}
  const detach=observeTasks({onState:update,onDone:end,wantReaction,onFailure:failure})
  document.addEventListener('visibilitychange',sync)
  return {sync,refresh(){discard();sync()},
    preview(node){
      clearTimeout(previewEnd)
      if(active)update({thinking:false,anchor:null})
      node.hidden=false
      update({thinking:true,anchor:node})
      previewEnd=setTimeout(()=>{
        update({thinking:false,busy:true,anchor:node})
        previewEnd=setTimeout(()=>{
          update({thinking:false,anchor:null});node.hidden=true
          end()
        },2200)
      },5800)
    },
    destroy(){
      dead=true;clearTimeout(previewEnd);clearInterval(listen)
      if(idle){if(window.cancelIdleCallback)cancelIdleCallback(idle);else clearTimeout(idle)}
      document.removeEventListener('visibilitychange',sync)
      detach();release();discard()
    }}
}

