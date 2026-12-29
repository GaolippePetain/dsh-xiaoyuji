// One shared check per day. Keep the install permission in memory only.
// Notifications wait for an idle pet and never replace a balance or task.
function updatePanel({$,cfg,signal,mode,show,close,save,align,busy,mayShow}){
  const empty={tick(){},yieldToTask(){}}
  if(demo){$('updatePrefs').hidden=true;return empty}
  const day=86400000,key='xyj-update-check-v1',route='/dsh-xiaoyu/update'
  const toggle=$('autoUpdate'),check=$('checkUpdate'),info=$('updateInfo')
  const install=$('installUpdate'),later=$('laterUpdate'),get=$('getUpdate')
  let pending=false,checking=false,installing=false,done=false,release=null,autoPrompt=false
  let next=0,readyAt=Date.now()+6000,serial=0
  const version=v=>/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(v)
  const visible=()=>mode()==='upgrade'
  function remember(at){
    next=at
    try{localStorage.setItem(key,String(at))}catch{}
  }
  try{next=Number(localStorage.getItem(key))}catch{}
  if(!Number.isFinite(next)||next>Date.now()+day)next=0
  if(cfg.updateLater>Date.now()+day)cfg.updateLater=0
  function hint(){
    toggle.checked=cfg.autoUpdate
    info.textContent=cfg.autoUpdate?'每天向 GitHub 查询一次版本，点确认后才会安装。':'已关闭自动检查，仍可手动检查。'
  }
  hint()
  toggle.onchange=()=>{
    cfg.autoUpdate=toggle.checked
    if(!cfg.autoUpdate){pending=false;serial++;checking=false;check.disabled=installing}
    else{readyAt=Date.now()+1000;remember(0)}
    hint();save()
  }
  const art=$('upgradeArt')
  function paint(title,status,action){
    $('upgradeTitle').textContent=title
    $('upgradeMsg').textContent=status
    $('upgradeVersion').textContent=buildVersion+' → '+release.version
    const picture=action==='done'?'yay':action==='busy'?'ponder-face':action==='failed'?'what':'nod'
    if(art.getAttribute('src')!==layers[picture])art.src=layers[picture]
    later.textContent=action==='busy'?'收起':action==='done'||action==='failed'?'知道了':'稍后'
    install.hidden=action!=='install'&&action!=='busy'
    install.disabled=action==='busy'
    install.textContent=install.disabled?'更新中…':'立即更新'
    get.hidden=action!=='download'
    if(visible())align()
  }
  function offer(automatic){
    pending=false;autoPrompt=automatic
    const manual=release.method==='manual'||!release.token
    get.href='https://raw.githubusercontent.com/GaolippePetain/dsh-xiaoyuji/v'+release.version+'/downloads/dsh-xiaoyuji-'+release.version+'.tgz'
    const detail=release.fromGit?'将从 Git 切换到本地安装包，保留设置。以后在小鱼机内更新。':'会保留现有设置。更新后可能需要重启 Harness。'
    paint('发现新版小鱼机',manual?'当前安装方式需要手动导入新版安装包。':detail,manual?'download':'install')
    show('upgrade')
  }
  async function query(manual){
    if(checking||installing||signal.aborted)return
    const id=++serial
    checking=check.disabled=true
    if(manual)info.textContent='正在查询 GitHub…'
    try{
      const res=await fetch(route+(manual?'?manual=1':''),{cache:'no-store',signal})
      if(!res.ok)throw Error()
      const result=await res.json()
      if(signal.aborted||id!==serial)return
      if(!result.ok||!version(result.current))throw Error()
      remember(Date.now()+day)
      pending=false
      if(result.current!==buildVersion||result.restart){
        info.textContent='新版已安装，重启 Harness 后生效。'
      }else if(result.available&&version(result.version)){
        release=result
        info.textContent='可更新到 '+result.version
        if(manual&&mode()==='prefs')offer(false)
        else if(!manual&&cfg.autoUpdate)pending=true
      }else info.textContent='当前已是最新版本。'
    }catch{
      if(signal.aborted||id!==serial)return
      remember(Date.now()+3600000)
      info.textContent='暂时无法检查更新，请稍后重试。'
    }finally{
      if(id===serial)checking=check.disabled=false
    }
  }
  check.onclick=()=>query(true)
  later.onclick=()=>{
    if(!installing&&!done&&later.textContent==='稍后'){cfg.updateLater=Date.now()+day;save()}
    close()
  }
  install.onclick=async()=>{
    if(installing||done||!release?.token||!visible())return
    if(busy()){$('upgradeMsg').textContent='请等当前任务结束后再更新。';align();return}
    autoPrompt=false
    installing=check.disabled=true
    info.textContent='正在下载并校验新版…'
    paint('正在更新小鱼机','可以收起这个窗口，更新会继续。','busy')
    let message='更新状态待确认，请重新检查版本。'
    try{
      const res=await fetch(route+'?version='+encodeURIComponent(release.version),{
        method:'POST',cache:'no-store',headers:{'X-Xiaoyu-Update':release.token},signal})
      const result=await res.json()
      if(signal.aborted)return
      if(res.ok&&result.ok&&result.version===release.version){
        done=true
        message=result.restart?'更新已安装，请在任务结束后重启 Harness。':'更新已安装，重新打开聊天页即可加载。'
        if(visible())paint('小鱼机更新好了',message,'done')
      }else{
        message=result.message||'没有完成更新，请重新检查版本。'
        if(visible())paint('需要确认更新',message,result.manual?'download':'failed')
      }
    }catch{
      if(!signal.aborted&&visible())paint('请检查安装结果',message,'failed')
    }finally{
      installing=check.disabled=false
      info.textContent=message
    }
  }
  return {
    tick(){
      if(signal.aborted||document.hidden||installing||!cfg.autoUpdate||done||busy())return
      const now=Date.now()
      if(now<Math.max(readyAt,cfg.updateLater))return
      if(pending&&mayShow())offer(true)
      else if(!checking&&now>=next)query(false)
    },
    yieldToTask(){
      if(visible()&&autoPrompt&&!installing){pending=true;close()}
    }
  }
}
