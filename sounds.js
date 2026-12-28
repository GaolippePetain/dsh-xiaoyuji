// Event-specific local recordings. The original database, store and "finish"
// key are unchanged. Demo pages keep all edits in memory.
function createPetSounds({demo=false,volume=50,recordings}){
  const maxBytes=3*1024*1024
  const invalid='无法读取这段音频，请换一个可播放的音频文件。'
  const storageError='无法保存铃声，请检查本地存储权限和可用空间。'
  const closed='挂件已关闭。'
  const cleanName=s=>typeof s==='string'?s.split(/[\\/]/).pop().replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,180):''
  const defaults={squeeze:'squeeze',finish:'finish',low:'finish'}
  const names={squeeze:'捏捏声',finish:'玻璃轻响'}
  const toggles={squeeze:'beep',finish:'doneSound',low:'lowSound'}
  const keys=Object.keys(defaults)
  const voices=new Map(),custom=new Map(),presets=new Map(),broken=new Set()
  const clips={},levels={},gains={}
  let ctx,decoder,abortStore,dead=false,busy=false
  let unmount,settings,previewKey=''
  const source=key=>presets.get(key)||(custom.has(key)?'custom':defaults[key])
  const audio=key=>source(key)==='custom'?custom.get(key)?.audio:clips[source(key)]
  const getName=(key='finish')=>custom.get(key)?.name||''

  // Keep the chosen built-in separate from the user's uploaded clip. Changing
  // the selection never destroys a file. Replace/reset commit both atomically.
  function store(action,key,record){
    if(demo)return Promise.resolve()
    return new Promise((resolve,reject)=>{
      let db,tx,done=false
      function end(ok,value){
        if(done)return
        done=true
        clearTimeout(timer)
        abortStore=null
        db?.close()
        if(ok)resolve(value)
        else reject(Error(dead?closed:storageError))
      }
      const cancel=()=>{
        try{tx?.abort()}catch{}
        end(false)
      }
      abortStore=cancel
      const timer=setTimeout(cancel,4000)
      try{
        const req=indexedDB.open('dsh-xiaoyu-sounds-v1',1)
        req.onerror=req.onblocked=cancel
        req.onupgradeneeded=()=>{
          if(done)req.transaction.abort()
          else req.result.createObjectStore('clips')
        }
        req.onsuccess=()=>{
          db=req.result
          if(done){db.close();return}
          try{
            tx=db.transaction('clips',action==='load'?'readonly':'readwrite')
            const bank=tx.objectStore('clips')
            if(action==='load'){
              const ops=keys.map(k=>[k,bank.get(k),bank.get('preset:'+k)])
              tx.oncomplete=()=>end(true,ops.map(([k,file,preset])=>[k,file.result,preset.result]))
            }else{
              if(action==='put')bank.put(record,key)
              if(action==='delete')bank.delete(key)
              if(action==='preset'&&record)bank.put(record,'preset:'+key)
              else bank.delete('preset:'+key)
              tx.oncomplete=()=>end(true)
            }
            tx.onabort=tx.onerror=cancel
          }catch{cancel()}
        }
      }catch{cancel()}
    })
  }
  async function decode(bytes){
    if(!(bytes instanceof ArrayBuffer)||!bytes.byteLength||bytes.byteLength>maxBytes)throw Error(invalid)
    let audio
    try{
      decoder??=new OfflineAudioContext(1,1,44100)
      audio=await decoder.decodeAudioData(bytes.slice(0))
    }catch{throw Error(invalid)}
    if(dead)throw Error(closed)
    if(!Number.isFinite(audio.duration)||audio.duration<=0)throw Error(invalid)
    if(audio.duration>15)throw Error('请选择不超过 15 秒的短音频。')
    return audio
  }
  async function builtin(data){
    try{
      if(!data?.startsWith('data:audio/mpeg;base64,'))return null
      const bytes=Uint8Array.from(atob(data.slice(data.indexOf(',')+1)),s=>s.charCodeAt(0))
      return await decode(bytes.buffer)
    }catch{return null}
  }
  async function restore(){
    if(demo)return
    let saved
    try{saved=await store('load')}catch{return}
    for(const [key,file,preset] of saved){
      if(dead)return
      if(typeof preset==='string'&&Object.hasOwn(names,preset))presets.set(key,preset)
      if(file===undefined)continue
      try{
        const name=cleanName(file?.name)
        if(!name)throw Error(invalid)
        const audio=await decode(file.bytes)
        if(!dead)custom.set(key,{name,audio})
      }catch{if(!dead)broken.add(key)}
    }
  }
  const ready=Promise.all([builtin(recordings?.squeeze),builtin(recordings?.finish),restore()])
    .then(([a,b])=>{if(!dead){clips.squeeze=a;clips.finish=b}})

  // A preview shares the selected event's gain, even when that event's
  // automatic playback is disabled. Other playing clips keep their own gain.
  function setVolume(n,key){
    if(key===undefined){
      for(const event of keys)setVolume(n,event)
      return
    }
    if(!keys.includes(key))return
    const level=Number.isFinite(n)?Math.max(0,Math.min(100,n))/100:0
    levels[key]=level
    if(gains[key])gains[key].gain.value=level
    if(!level){
      stop(key)
      if(previewKey===key)stop('preview')
    }
  }
  setVolume(volume)
  async function unlock(){
    if(dead)return false
    if(ctx?.state==='running')return true
    const activation=navigator.userActivation
    if(activation&&!activation.hasBeenActive&&!activation.isActive)return false
    try{
      if(!ctx||ctx.state==='closed'){
        ctx=new AudioContext()
        for(const key of keys){
          const gain=gains[key]=ctx.createGain()
          gain.gain.value=levels[key]
          gain.connect(ctx.destination)
        }
      }
      if(ctx.state!=='running'){
        // A browser may indefinitely defer resume(). Never queue a notification
        // on that promise for playback at the next user gesture.
        let timer
        try{
          await Promise.race([ctx.resume(),new Promise(r=>{timer=setTimeout(r,180)})])
        }finally{clearTimeout(timer)}
      }
      return !dead&&ctx.state==='running'
    }catch{return false}
  }
  function gesture(event){
    if(event.isTrusted&&ctx?.state!=='running')void unlock()
  }
  const events=['pointerdown','keydown','touchend']
  for(const type of events)window.addEventListener(type,gesture,{passive:true,capture:true})
  if(navigator.userActivation?.hasBeenActive)void unlock()

  function stop(key){
    const voice=voices.get(key)
    if(!voice)return
    voices.delete(key)
    voice.onended=null
    try{voice.stop()}catch{}
    voice.disconnect()
  }
  async function play(key,audio,event=key){
    if(dead||!audio||!levels[event])return false
    if(ctx?.state!=='running'&&navigator.userActivation&&!navigator.userActivation.isActive)return false
    if(!await unlock()||dead||!levels[event])return false
    let voice
    try{
      voice=ctx.createBufferSource()
      voice.buffer=audio
      voice.connect(gains[event])
      voice.onended=()=>{
        if(voices.get(key)===voice)voices.delete(key)
        voice.disconnect()
      }
      voice.start()
      stop(key)
      voices.set(key,voice)
      if(key==='preview')previewKey=event
      return true
    }catch{voice?.disconnect();return false}
  }
  const playEvent=key=>{
    const enabled=settings?.[toggles[key]]??(key!=='low')
    return enabled?play(key,audio(key)):Promise.resolve(false)
  }
  const preview=(key='finish')=>keys.includes(key)?play('preview',audio(key),key):Promise.resolve(false)

  async function update(key,action,value){
    if(dead)throw Error(closed)
    if(!keys.includes(key))throw Error('请选择音效类型。')
    if(busy)throw Error('上一项铃声设置还没完成，请稍后再试。')
    busy=true
    try{
      await ready
      if(dead)throw Error(closed)
      let next=null
      if(action==='put'){
        const file=value
        const name=cleanName(file?.name)
        if(!name||!file.size||typeof file.arrayBuffer!=='function')throw Error(invalid)
        if(file.size>maxBytes)throw Error('请选择不超过 3 MB 的音频文件。')
        if(!/^audio\//i.test(file.type)&&!/\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus)$/i.test(name))throw Error(invalid)
        let bytes
        try{bytes=await file.arrayBuffer()}catch{throw Error(invalid)}
        if(dead)throw Error(closed)
        if(bytes?.byteLength!==file.size)throw Error(invalid)
        next={name,audio:await decode(bytes)}
        if(dead)throw Error(closed)
        await store('put',key,{name,bytes})
      }else if(action==='preset'){
        if(value==='custom'){
          if(!custom.has(key))throw Error(invalid)
        }else if(typeof value!=='string'||!Object.hasOwn(names,value)||!clips[value])throw Error(invalid)
        if(value==='custom'||(value===defaults[key]&&!custom.has(key)))value=null
        await store('preset',key,value)
      }else await store('delete',key)
      if(dead)throw Error(closed)
      stop(key);stop('preview')
      if(action==='preset'&&value)presets.set(key,value)
      else presets.delete(key)
      if(action!=='preset'){
        broken.delete(key)
        if(next)custom.set(key,next)
        else custom.delete(key)
      }
    }finally{busy=false}
  }
  const choose=(file,key='finish')=>update(key,'put',file)
  const reset=(key='finish')=>update(key,'delete')
  const select=(key,id)=>update(key,'preset',id)

  function mount({section,cfg,save,change=()=>{}}){
    if(dead)return
    unmount?.()
    const field=document.createElement('div')
    field.id='soundEditor'
    const titles={squeeze:'点按捏捏声',finish:'任务完成铃声',low:'低余额提醒音'}
    field.innerHTML=keys.map(key=>
      '<div class="soundLevel"><label><input type="checkbox" id="'+toggles[key]+'"><span>'+titles[key]+'</span></label>'+
      '<input type="range" id="'+key+'Volume" aria-label="'+titles[key]+'音量" min="0" max="100" step="1">'+
      '<output id="'+key+'Level" for="'+key+'Volume"></output></div>').join('')+
      '<div class="switch" id="soundTabs" role="group" aria-label="选择要更换声音的事件">'+
      '<button data-sound="squeeze">捏捏声</button><button data-sound="finish">任务完成</button><button data-sound="low">低余额</button></div>'+
      '<div id="track"><label><span>声音</span><select id="soundChoice"></select></label><div id="filename"></div></div>'+
      '<input type="file" hidden id="soundFile" accept="audio/*,.mp3,.wav,.ogg,.oga,.m4a,.aac,.flac,.webm,.opus">'+
      '<div class="actions"><button class="action primary" id="pickSound">选择文件</button><button class="action" id="audition">试听</button><button class="action" id="resetSound" title="移除此项的本地音频并恢复默认">还原</button></div>'+
      '<div class="caption" id="soundStatus" role="status"></div>'
    section.append(field)
    settings=cfg
    const events=new AbortController()
    unmount=()=>{events.abort();field.remove();settings=null}
    const $=id=>field.querySelector('#'+id)
    const on=(id,event,fn)=>(typeof id==='string'?$(id):id).addEventListener(event,fn,{signal:events.signal})
    const tabs=Array.from($('soundTabs').children)
    const choice=$('soundChoice'),file=$('soundFile')
    let current='finish',locked=true,serial=0
    const hint=()=>broken.has(current)?'本地音频无法读取，已使用内置声音。可重新选择或还原。':
      current==='low'?'只在低余额提醒自动弹出时播放。最长 15 秒，最大 3 MB。':
        '可选本地 MP3、WAV 等音频，最长 15 秒，最大 3 MB。'
    function status(message){
      if(events.signal.aborted)return
      $('soundStatus').textContent=message
      change()
    }
    function refresh(message){
      if(events.signal.aborted)return
      for(const tab of tabs){
        tab.setAttribute('aria-pressed',String(tab.dataset.sound===current))
        tab.disabled=locked
      }
      const initial=defaults[current],id=source(current),name=getName(current)
      choice.replaceChildren(new Option('点按原声'+(initial==='squeeze'?' · 默认':''),'squeeze'),
        new Option('完成原声'+(initial==='finish'?' · 默认':''),'finish'))
      if(name)choice.append(new Option('我的文件','custom'))
      choice.value=id
      const clip=audio(current)
      const duration=clip?' · '+clip.duration.toFixed(2)+' 秒':''
      $('filename').textContent=name?(id==='custom'?name:'已保留文件 · '+name):names[id]+duration
      $('filename').title=activeName()+duration
      $('audition').title='试听'+titles[current]
      choice.disabled=file.disabled=$('pickSound').disabled=$('audition').disabled=locked
      $('resetSound').disabled=locked||(!name&&!broken.has(current)&&id===initial)
      status(message||hint())
    }
    function activeName(){return source(current)==='custom'?getName(current):names[source(current)]}
    async function commit(fn,success){
      if(locked)return
      locked=true;serial++
      refresh('正在更新声音…')
      let message
      try{
        await fn()
        message=demo?'仅本次预览有效，不会更改 Harness。':success
        if(!$(toggles[current]).checked)message+='此项声音仍处于关闭状态。'
      }catch(e){message=e.message||invalid}
      locked=false;refresh(message)
    }
    for(const [event,id] of Object.entries(toggles)){
      $(id).checked=cfg[id]??(event!=='low')
      on(id,'change',()=>{
        cfg[id]=$(id).checked;save()
        if(!cfg[id])stop(event)
        else if(event==='squeeze')void playEvent(event)
        if(current===event&&!locked)status(cfg[id]?hint():'此项声音已关闭，仍可试听。')
      })
      // Earlier versions only saved volume. Preserve an explicit 0 (mute)
      // independently for each channel; missing fields and -1 inherit once.
      const volumeKey=event+'Volume',slider=$(volumeKey),output=$(event+'Level')
      const stored=cfg[volumeKey]
      slider.value=Number.isFinite(stored)&&stored>=0?stored:(Number.isFinite(cfg.volume)?cfg.volume:volume)
      function syncLevel(){
        cfg[volumeKey]=slider.valueAsNumber
        setVolume(cfg[volumeKey],event)
        output.textContent=slider.value+'%'
        slider.setAttribute('aria-valuetext',output.textContent)
      }
      syncLevel()
      on(slider,'input',syncLevel)
      on(slider,'change',save)
    }
    for(const tab of tabs)on(tab,'click',()=>{
      serial++;stop('preview')
      current=tab.dataset.sound
      refresh()
    })
    on('soundChoice','change',()=>{
      const id=choice.value
      commit(()=>select(current,id),'已更换声音，可以试听。')
    })
    on('pickSound','click',()=>file.click())
    on('soundFile','change',()=>{
      const clip=file.files[0];file.value=''
      if(clip)commit(()=>choose(clip,current),'已保存到本机，可以试听。')
    })
    on('resetSound','click',()=>commit(()=>reset(current),'已还原此项的默认声音。'))
    on('audition','click',async()=>{
      const ticket=++serial
      const playing=await preview(current)
      if(ticket===serial)status(playing?'正在试听 '+activeName():!levels[current]?titles[current]+'音量为 0%，调高后可试听。':'没有播放，请稍后重试。')
    })
    refresh('正在读取本机音效…')
    ready.then(()=>{locked=false;refresh()})
  }
  function destroy(){
    if(dead)return
    dead=true
    unmount?.();unmount=null
    for(const type of events)window.removeEventListener(type,gesture,true)
    abortStore?.()
    for(const key of voices.keys())stop(key)
    for(const key of keys){gains[key]?.disconnect();delete gains[key]}
    ctx?.close().catch(()=>{})
    custom.clear();presets.clear();broken.clear()
    ctx=decoder=clips.finish=clips.squeeze=null
  }
  return {unlock,squeeze:()=>playEvent('squeeze'),finish:()=>playEvent('finish'),low:()=>playEvent('low'),
    preview,setVolume,mount,choose,reset,select,getName,get name(){return getName()},ready,destroy}
}
