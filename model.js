// Original VRM 1.0 by 未腐化UNROT. This loader never sends a chosen file
// to the host and never saves the model path or file name.
function createPetModel({demo=false}={}){
  const size=3064684
  const digest='fa7e7aca48f6aa63f40ae116395581a01839a10cc29260422fa1b8d32ce2f695'
  const invalid='请选择未修改的小鱼机deepseek桌宠 v0.3 原始 VRM 文件。'
  const closed='模型加载已取消。'
  let memory=null,saved=false,notice='',dead=false,cancelStore=null,request=null
  let revision=0,queue=Promise.resolve(),hostFailure=null
  function check(){
    if(dead)throw Error(closed)
  }
  function run(fn){
    const result=queue.then(()=>{check();return fn()})
    queue=result.then(()=>{},()=>{})
    return result
  }
  async function verify(bytes){
    if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==size)throw Error(invalid)
    const header=new DataView(bytes)
    if(header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||
       header.getUint32(8,true)!==size)throw Error(invalid)
    if(!window.crypto?.subtle)throw Error('此窗口无法校验模型，请在本机安全窗口打开。')
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
    check()
    if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==digest)throw Error(invalid)
    return bytes
  }
  function storage(op,bytes){
    return new Promise((resolve,reject)=>{
      let db,tx,finished=false
      function end(ok,value){
        if(finished)return
        finished=true
        clearTimeout(timer)
        cancelStore=null
        db?.close()
        if(ok)resolve(value)
        else reject(Error(dead?closed:'无法访问本机模型缓存，请检查存储权限。'))
      }
      const cancel=()=>{
        try{tx?.abort()}catch{}
        end(false)
      }
      cancelStore=cancel
      const timer=setTimeout(cancel,3500)
      try{
        const open=indexedDB.open('dsh-xiaoyu-model-v1',1)
        open.onerror=open.onblocked=cancel
        open.onupgradeneeded=()=>{
          if(finished)open.transaction.abort()
          else open.result.createObjectStore('models')
        }
        open.onsuccess=()=>{
          db=open.result
          if(finished){db.close();return}
          try{
            tx=db.transaction('models',op==='get'||op==='count'?'readonly':'readwrite')
            const models=tx.objectStore('models')
            const result=op==='put'?models.put(bytes,'v0.3'):models[op]('v0.3')
            tx.oncomplete=()=>end(true,result.result)
            tx.onerror=tx.onabort=cancel
          }catch{cancel()}
        }
      }catch{cancel()}
    })
  }
  // No full 3 MB read just to show the settings of a 2D pet.
  const ready=demo?Promise.resolve():run(async()=>{
    saved=!!await storage('count')
  }).catch(()=>{})
  async function choose(file){
    if(file.size!==size||typeof file.arrayBuffer!=='function')throw Error(invalid)
    let raw
    try{raw=await file.arrayBuffer()}catch{throw Error('无法读取模型，请重新选择文件。')}
    check()
    const bytes=await verify(raw)
    notice=''
    if(!demo){
      try{await storage('put',bytes);saved=true}
      catch{check();notice='本机缓存不可用，所选模型仅供当前窗口使用。'}
    }
    check()
    return memory=bytes
  }
  async function load(version){
    if(version!==revision)throw Error(closed)
    if(memory)return memory
    if(demo){
      const raw=document.getElementById('xyModel')?.textContent
      if(!raw)return null
      return memory=await verify(Uint8Array.from(atob(raw),c=>c.charCodeAt(0)).buffer)
    }
    if(saved){
      try{
        const bytes=await storage('get')
        if(bytes)return memory=await verify(bytes)
        saved=false
      }catch{check();notice='未能读取已保存的模型，请重新选择原文件。'}
    }
    if(version!==revision)throw Error(closed)
    // An optional model may not be installed at all. Repeated thought lines
    // must not keep requesting it; explicit local selection still works.
    if(hostFailure)throw hostFailure
    request=new AbortController()
    const timeout=setTimeout(()=>request?.abort(),10000)
    try{
      const bundled=typeof standalone!=='undefined'&&standalone
      const response=await fetch(bundled?'/assets/character.vrm':'/dsh-xiaoyu/character.vrm',{
        signal:request.signal,cache:'no-store',redirect:'error'
      })
      if(!response.ok||response.status===204)throw Error('未找到模型，请选择小鱼机 v0.3 的 VRM 原文件。')
      const bytes=await verify(await response.arrayBuffer())
      if(version!==revision)throw Error(closed)
      return memory=bytes
    }catch(error){
      if(!dead&&version===revision)hostFailure=error
      throw error
    }finally{clearTimeout(timeout);request=null}
  }
  function get(file){
    if(file){
      revision++
      request?.abort()
      return run(()=>choose(file))
    }
    const version=revision
    return run(()=>load(version))
  }
  function clear(){
    revision++
    request?.abort()
    return run(async()=>{
      if(!demo&&saved)await storage('delete')
      check()
      memory=null;saved=false;notice=''
    })
  }
  function destroy(){
    dead=true
    revision++
    request?.abort()
    cancelStore?.()
    memory=null;hostFailure=null;saved=false;notice=''
  }
  return {get,clear,ready,destroy,get saved(){return saved},get notice(){return notice}}
}
