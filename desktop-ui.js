// Included only in the local Windows WebView. No Harness services are present.
function desktopDefaults(cfg,defaults){
  // Only the first run copies the appearance. Do not inherit actions that
  // would open a wallet, capture the pointer or hide a desktop-only pet.
  for(const key of Object.keys(defaults))if(cfg[key]==='balance')cfg[key]=defaults[key]
  if(cfg.walkMode==='tunnel')cfg.walkMode='cross'
  if(cfg.syncChat)cfg.chatSize=cfg.cardSize||100
  Object.assign(cfg,{walletPinned:false,syncChat:false,alertOn:false,priceAlert:false,
    typing:false,replyMood:false,mouseAvoid:false,autoUpdate:false,autoInstall:false})
}

function bindDesktopUI({$,dom,signal,home,sounds}){
  const root=$('prefs'),panel=$('panel'),pet=$('pet'),dock=$('dock')
  for(const id of ['wallet','tapRow','syncRow','pinHelp','viewWallet','pickThinking','taskPrompt',
    'alertPrefs','pricePrefs','thoughtHeading','thoughtHelp','thinkStickerRow','thoughtScale',
    'matchOptions','phraseDone','avoidHelp','soundTabs'])$(id).hidden=true
  for(const id of ['cardSize','walletPinned','placement','styleThink','thinkPet','alertOn','priceAlert','mouseAvoid','donePopup'])
    $(id).parentElement.hidden=true
  $('topUp').removeAttribute('href')
  $('artTabs').querySelector('[data-kind=thinkArt]').hidden=true
  $('walkMode').querySelector('[value=tunnel]').remove()
  $('symbolPrefs').querySelector('.caption').textContent='提起小鱼机时，她会冒出汗滴。'
  $('strokeWidth').parentElement.title='调节对话气泡的边线'
  root.lastElementChild.textContent='按住小鱼机可以拖动，点 ✦ 选动作。也可以从系统托盘找回小鱼机。'
  $('prefNav').querySelector('[aria-controls=alerts]').textContent='声音'
  $('alerts').querySelector(':scope > h3').textContent='互动音效'
  $('typeDemo').textContent='小鱼机 · 我在这里。'
  $('phrases').querySelector('header span').textContent='编辑台词'
  $('phraseTabs').querySelector('[data-group=think]').hidden=true
  $('phraseTabs').querySelector('[data-group=lines]').click()
  for(const id of ['doneSound','lowSound'])$(id).closest('.soundLevel').hidden=true
  sounds.ready.then(()=>{
    if(!signal.aborted)$('soundTabs').querySelector('[data-sound=squeeze]').click()
  })

  const bridge=window.chrome?.webview
  const send=text=>bridge?.postMessage(text)
  $('desktopQuit').onclick=()=>send('quit')
  const controls=[$('hit'),...dock.children,panel]
  let active=false,returning=false,frame=0,timer=0,previous='',pointer=null
  function zones(){
    frame=0
    if(!active)return
    const bounds=[]
    for(const el of controls){
      if(el.hidden||!el.isConnected)continue
      const style=getComputedStyle(el)
      if(style.visibility!=='visible'||style.pointerEvents==='none')continue
      const r=el.getBoundingClientRect()
      const x=Math.max(0,Math.floor(r.left)),y=Math.max(0,Math.floor(r.top))
      const w=Math.min(innerWidth,Math.ceil(r.right))-x,h=Math.min(innerHeight,Math.ceil(r.bottom))-y
      if(w>0&&h>0)bounds.push([x,y,w,h])
    }
    const next=JSON.stringify(bounds)
    if(next!==previous){send('zones:'+next);previous=next}
  }
  const schedule=()=>{if(active&&!frame)frame=requestAnimationFrame(zones)}
  const observe=new MutationObserver(schedule),sizes=new ResizeObserver(schedule)
  function flush(){
    cancelAnimationFrame(frame)
    zones()
  }
  function receive(e){
    if(e.data!=='home')return
    if(!active){returning=true;return}
    home();flush()
  }
  bridge?.addEventListener('message',receive)
  const on=(el,key,fn)=>el.addEventListener(key,fn,{capture:true,signal})
  // Hold native hit testing through both body drags and slider/panel drags.
  // This matters when the OS cursor moves faster than the last hit rectangles.
  on(dom,'pointerdown',e=>{
    if(!active||!e.isPrimary||e.button!==0||pointer!==null)return
    pointer=e.pointerId;send('drag-start')
  })
  function release(e){
    if(pointer===null||(e.pointerId!=null&&pointer!==e.pointerId))return
    pointer=null
    flush()
    send('drag-end')
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])on(window,event,release)
  on(window,'blur',release)
  on(window,'resize',schedule)
  for(const event of ['animationend','transitionend','pointerover','pointerout'])on(dom,event,schedule)
  signal.addEventListener('abort',()=>{
    active=false
    release({})
    clearInterval(timer)
    cancelAnimationFrame(frame)
    observe.disconnect();sizes.disconnect()
    bridge?.removeEventListener('message',receive)
    if(previous&&previous!=='[]')send('zones:[]')
  },{once:true})
  return {ready(){
    if(signal.aborted||active)return
    active=true
    for(const el of [pet,dock,...controls]){
      observe.observe(el,{attributes:true,attributeFilter:['hidden','class','style','data-behavior']})
      sizes.observe(el)
    }
    if(returning)home()
    flush()
    send('ready')
    // Web Animations can move the hit area without mutating inline style.
    timer=setInterval(schedule,200)
  }}
}
