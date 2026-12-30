// Separate from plugin settings and package updates. Store only files chosen
// on this device. Opening the menu reads keys, not every clip's keyframes.
function danceLibrary({$,demo,apply,align,preview}){
  const list=$('danceChoice'),pick=$('danceImport'),file=$('danceFile')
  const remove=$('danceRemove'),play=$('danceTry'),info=$('danceInfo')
  const preference='xyj-dance-choice-v1',temporary=new Map()
  let player=null,selected='',names=[],busy=false,dead=false,confirming=false,notice='',cancel
  function store(op,key,bytes){
    return new Promise((resolve,reject)=>{
      let db,tx,finished=false
      function end(ok,value){
        if(finished)return
        finished=true;clearTimeout(timer);db?.close();cancel=null
        if(ok)resolve(value)
        else reject(Error('无法访问本机舞蹈库，请检查存储权限或剩余空间。'))
      }
      cancel=()=>{try{tx?.abort()}catch{}end(false)}
      const timer=setTimeout(cancel,4000)
      try{
        const req=indexedDB.open('dsh-xiaoyu-dances-v1',1)
        req.onerror=req.onblocked=cancel
        req.onupgradeneeded=()=>{
          if(finished)req.transaction.abort()
          else req.result.createObjectStore('motions')
        }
        req.onsuccess=()=>{
          db=req.result
          if(finished){db.close();return}
          try{
            tx=db.transaction('motions',op==='get'||op==='keys'?'readonly':'readwrite')
            const box=tx.objectStore('motions')
            const result=op==='keys'?box.getAllKeys():op==='add'?box.add(bytes,key):box[op](key)
            tx.oncomplete=()=>end(true,result.result)
            tx.onerror=tx.onabort=cancel
          }catch{end(false)}
        }
      }catch{end(false)}
    })
  }
  function render(){
    if(dead)return
    list.replaceChildren()
    for(const name of new Set(['',...names,...temporary.keys(),selected])){
      const option=document.createElement('option')
      option.value=name;option.textContent=name||'内置舞蹈'
      list.append(option)
    }
    list.value=selected
    list.disabled=pick.disabled=remove.disabled=busy
    const broken=!!selected&&!player
    play.disabled=busy||broken
    remove.hidden=!selected
    remove.textContent=confirming?'确认移除':'移除'
    const label=player?selected+' · '+Number(player.duration.toFixed(2))+' 秒':'内置舞蹈 · 5 秒'
    info.textContent=busy?'正在读取动作…':notice||(broken?'这份副本无法读取。已使用内置舞蹈，可以移除后重新导入。':label+(temporary.has(selected)?' · 仅本次使用':''))
    align()
  }
  async function run(fn){
    if(busy||dead)return
    busy=true;notice='';confirming=false;render()
    try{await fn()}catch(e){notice=e?.message||'动作文件读取失败，请重新选择。'}
    finally{busy=false;render()}
  }
  function choose(name,motion){
    if(dead)return
    selected=name;player=motion
    apply(motion)
    if(!demo){
      try{
        if(!motion||temporary.has(name))localStorage.removeItem(preference)
        else localStorage.setItem(preference,name)
      }catch{notice='当前选择仅在此窗口生效。'}
    }
  }
  function parse(name,raw){
    if(!(raw instanceof ArrayBuffer)||!raw.byteLength||raw.byteLength>12*1024*1024)throw Error('请选择有效的动作文件，最大 12 MB。')
    return createDancePlayer(/\.vrma$/i.test(name)?parseDanceVRMA(raw):parseDanceVMD(raw))
  }
  async function load(name){
    if(!name)return choose('',null)
    const raw=temporary.get(name)||await store('get',name)
    if(dead)return
    let motion
    try{motion=parse(name,raw)}catch{
      // Keep the invalid record selectable for removal, but don't try to
      // decode it on every restart. Failed new imports never reach here.
      choose(name,null)
      return
    }
    choose(name,motion)
  }
  async function refresh(){
    if(!demo)names=(await store('keys')).filter(name=>typeof name==='string'&&/\.(vrma|vmd)$/i.test(name))
  }
  async function add(f){
    if(!f.size||f.size>12*1024*1024||!/\.(vrma|vmd)$/i.test(f.name))throw Error('请选择 .vrma 或 .vmd 文件，最大 12 MB。')
    const raw=await f.arrayBuffer()
    if(dead)return
    const clean=f.name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').slice(-100)
    const motion=parse(clean,raw)
    let name=clean
    for(let n=2;names.includes(name)||temporary.has(name)||selected===name;n++)
      name=clean.replace(/(\.[^.]+)$/,' ('+n+')$1')
    if(!demo){
      try{
        await store('add',name,raw)
        names.push(name)
      }catch{
        if(dead)return
        notice='舞蹈可试跳，但本机存储不可用，仅本次有效。'
      }
    }
    if(demo||notice)temporary.set(name,raw)
    choose(name,motion)
  }
  pick.onclick=()=>file.click()
  file.onchange=()=>{
    const chosen=file.files?.[0]
    file.value=''
    if(chosen)run(()=>add(chosen))
  }
  list.onchange=()=>{const name=list.value;run(()=>load(name))}
  play.onclick=()=>{confirming=false;preview()}
  remove.onclick=()=>{
    if(!selected||busy)return
    if(!confirming){
      confirming=true;notice='只移除舞蹈库里的副本，原文件会保留。'
      render();return
    }
    run(async()=>{
      if(!temporary.delete(selected))await store('delete',selected)
      names=names.filter(name=>name!==selected)
      choose('',null)
    })
  }
  let started=false
  function connect(){
    if(started){apply(player);return}
    started=true
    if(!demo)try{
      const name=localStorage.getItem(preference)
      if(name)run(async()=>{
        await refresh()
        if(names.includes(name))await load(name)
        else choose('',null)
      })
    }catch{}
  }
  return {
    connect,
    open(){run(refresh)},
    destroy(){dead=true;cancel?.();temporary.clear();player=null}
  }
}
