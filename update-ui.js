// Ship the highlights with the running client. Never show a downloaded
// version's changes until that version actually boots.
const releaseHighlights={
  '6.16.4':[
    'Windows 独立桌宠。在「大小」里开启后，退出 Harness 也能和 2D、3D 或静图小鱼机互动。余额和任务提醒仍留在聊天窗口。',
    '余额框可常驻。点金额或侧边 ¥ 收起。调整样式、位置和表情时能直接预览。',
    '可开启峰谷价切换提醒。转峰价时趴下，转谷价时欢呼。两种提醒和三档余额的表情都能自选、导入或隐藏。',
    '3D 支持自由拖放，默认不吸边。散步可选自由、限定区域、直达对面、中途小停或穿隧道，也可只在空闲时走。',
    '在「互动 → 3D 舞蹈」导入本机的 .vrma 或 .vmd 动作，试跳后随时换舞。',
    '点侧边头像即可收起。三种形态能分别调整快捷按钮。在电脑上开启鼠标避让，桌宠会变淡，方便选字。',
    '「外观 → 输入框装饰」可开启冬日雪景和圣诞头像。点头像有回弹和捏捏声，还可沿框拖动、自动翻转。支持电脑和手机网页。',
    '在「提醒与更新」里可回看公告或关闭推送。关闭推送不影响自动更新设置。',
    '修复手动散步被鼠标打断、手机快速拖动后点菜单偶尔失灵，以及部分桌面版更新请求被拒的问题。'
  ]
}
// Group catch-up notes by the version that actually shipped the changes.
// Bind the selection to this build so a later release won't inherit stale dates.
const releaseRecap={
  '6.16.4':[
    {title:'12 月 30 日 · 6.16.3',items:[
      '电脑和安卓本机可开启「全自动更新」，默认关闭。等任务和待处理消息结束再安装，有新任务就继续等，不会强制重启。',
      '修复了电脑更新后有时仍显示旧版本号的问题。'
    ]},
    {title:'12 月 29 日 · 6.16.2',items:[
      '每天自动检查新版。在「提醒」里点「立即更新」，无需先卸载，同一配置下保留原设置。下载不通时会尝试 GitHub 备用通道。',
      '点「✦ → 编辑」可换掉六个快捷动作，2D、3D 和静图各记一套。',
      '设置分成大小、外观、互动和提醒。对话气泡默认跟随余额框缩放，也能单独调。',
      '3D 动作保持镜头稳定，出现感叹号和思考符号时，小鱼机不会突然变小。'
    ]},
    {title:'12 月 28 日 · 6.14.0 至 6.15.3',items:[
      '默认 60 帧，可选 30、60、120 帧或跟随屏幕。系统减少动效时不再强制降到 10 帧。',
      '电脑与安卓 DSH Go 共用安装包，支持免 Git 安装。手机适配了聊天页浮层、触摸操作和软键盘。',
      '修复旧版安卓气泡显示、滑动时余额框跑偏和快划后轻点余额框关闭按钮没反应的问题。按实际尺寸绘制，显示近 10 秒帧率。'
    ]}
  ]
}
// One shared check per day. Keep the install permission in memory only.
// Notifications wait for an idle pet and never replace a balance or task.
function updatePanel({$,cfg,key:settingsKey,signal,mode,show,close,save,align,busy,mayShow}){
  const empty={tick(){},yieldToTask(){}}
  if(demo||(typeof standalone!=='undefined'&&standalone)){$('updatePrefs').hidden=true;return empty}
  const day=86400000,key='xyj-update-check-v1',route='/dsh-xiaoyu/update'
  const toggle=$('autoUpdate'),automatic=$('autoInstall'),check=$('checkUpdate'),info=$('updateInfo')
  const install=$('installUpdate'),later=$('laterUpdate'),get=$('getUpdate')
  let pending=false,checking=false,installing=false,done=false,release=null,autoPrompt=false
  let next=0,readyAt=Date.now()+6000,serial=0
  let queued=null,inFlight=false,notice=null,quietUntil=0
  const version=v=>/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/.test(v)
  const visible=()=>mode()==='upgrade'
  const lastKey='xyj-last-version-v1',newsKey='xyj-news-enabled-v1'
  const notesAt=Date.now()+3000
  let enabled=true,unread=false,autoNews=false
  const hasNews=!!releaseHighlights[buildVersion]?.length
  function reached(current){
    if(!version(current))return false
    const seen=current.split('.').map(Number),running=buildVersion.split('.').map(Number)
    const i=seen.findIndex((part,i)=>part!==running[i])
    return i<0||seen[i]>running[i]
  }
  function markSeen(){
    unread=false
    try{
      if(!reached(localStorage.getItem(lastKey)))localStorage.setItem(lastKey,buildVersion)
    }catch{}
  }
  // Older clients had settings and a check timestamp but no version marker.
  // A new profile starts quietly. Never move the marker backwards on rollback.
  try{
    enabled=localStorage.getItem(newsKey)!=='0'
    const last=localStorage.getItem(lastKey)
    let prior=version(last)
    if(!last){
      const checked=localStorage.getItem(key)
      prior=checked!==null&&/^\d+$/.test(checked)
      if(!prior){
        const old=JSON.parse(localStorage.getItem(settingsKey)||'null')
        prior=Number.isFinite(old?.size)&&typeof old?.autowalk==='boolean'
      }
    }
    unread=enabled&&hasNews&&prior&&!reached(last)
    if(!unread)markSeen()
  }catch{markSeen()}
  function syncNews(){
    $('showNews').checked=enabled
    $('muteNews').hidden=!enabled
    if(!enabled){
      pending=false;notice=null;markSeen()
      if((autoNews&&mode()==='whatsNew')||(visible()&&autoPrompt&&!installing))close()
    }
  }
  function setNews(value){
    enabled=value
    try{localStorage.setItem(newsKey,enabled?'1':'0')}catch{
      $('newsHelp').textContent='本机无法保存设置，推送选择仅在当前页面生效。'
    }
    syncNews()
  }
  function readNews(auto){
    autoNews=auto
    show('whatsNew')
    markSeen()
  }
  $('readNews').hidden=!hasNews
  $('readNews').onclick=()=>readNews(false)
  $('showNews').onchange=()=>setNews($('showNews').checked)
  $('dismissNews').onclick=close
  $('muteNews').onclick=()=>{setNews(false);if(mode()==='whatsNew')close()}
  syncNews()
  function remember(at){
    next=at
    try{localStorage.setItem(key,String(at))}catch{}
  }
  try{next=Number(localStorage.getItem(key))}catch{}
  if(!Number.isFinite(next)||next>Date.now()+day)next=0
  if(cfg.updateLater>Date.now()+day)cfg.updateLater=0
  if(!cfg.autoUpdate)cfg.autoInstall=false
  function hint(){
    toggle.checked=cfg.autoUpdate
    automatic.checked=cfg.autoInstall
    info.textContent=!cfg.autoUpdate?'已关闭自动检查，仍可手动检查。':cfg.autoInstall
      ?'每天检查一次，不会强制重启。':'每天检查一次，点「立即更新」才会安装。'
  }
  hint()
  function change(checks,full){
    cfg.autoUpdate=checks
    cfg.autoInstall=checks&&full
    pending=false;queued=null;notice=null;serial++;checking=false
    check.disabled=installing||inFlight
    if(checks){readyAt=Date.now()+1000;remember(0)}
    if(cfg.autoInstall)cfg.updateLater=0
    hint()
  }
  toggle.onchange=()=>{change(toggle.checked,cfg.autoInstall);save()}
  automatic.onchange=()=>{
    change(cfg.autoUpdate||automatic.checked,automatic.checked)
    save()
  }
  window.addEventListener('storage',event=>{
    if(event.key===newsKey||event.key===lastKey){
      if(event.key===newsKey){enabled=event.newValue!=='0';syncNews()}
      else if(reached(event.newValue))unread=false
      return
    }
    if(event.key!==settingsKey&&event.key!==null)return
    try{
      const saved=JSON.parse(localStorage.getItem(settingsKey))
      const checks=saved?.autoUpdate!==false,full=checks&&saved?.autoInstall===true
      if(checks!==cfg.autoUpdate||full!==cfg.autoInstall)change(checks,full)
    }catch{}
  },{signal})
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
  function offer(fromTimer){
    pending=false;autoPrompt=fromTimer
    const manual=release.method==='manual'||!release.token
    get.href='https://raw.githubusercontent.com/GaolippePetain/dsh-xiaoyuji/v'+release.version+'/downloads/dsh-xiaoyuji-'+release.version+'.tgz'
    const detail=release.fromGit?'将从 Git 切换到本地安装包，保留设置。以后在小鱼机内更新。':'会保留现有设置。更新后可能需要重启 Harness。'
    paint('发现新版小鱼机',manual?'当前安装方式需要手动导入新版安装包。':(release.reason||'')+detail,manual?'download':'install')
    show('upgrade')
  }
  async function query(manual){
    if(checking||installing||inFlight||signal.aborted)return
    queued=null;notice=null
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
        if(cfg.autoInstall&&result.auto===true&&result.token&&result.method!=='manual'){
          queued={release,stage:'prepare',created:Date.now(),due:Date.now()+1500}
          info.textContent='发现 '+result.version+'，将在任务结束后自动更新。'
          // Recheck on remount if the overlay is torn down before applying.
          remember(0)
        }else if(manual&&mode()==='prefs')offer(false)
        else if(!manual&&cfg.autoUpdate&&enabled)pending=true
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
  async function send(item,stage=''){
    const url=route+'?version='+encodeURIComponent(item.version)+(stage?'&auto='+stage:'')
    const res=await fetch(url,{method:'POST',cache:'no-store',headers:{'X-Xiaoyu-Update':item.token},signal})
    const result=await res.json()
    if(!res.ok)throw Error()
    return result
  }
  function automaticResult(message,action){
    queued=null
    info.textContent=message
    notice=enabled?{message,action}:null
    remember(Date.now()+(action==='failed'?3600000:day))
  }
  async function advance(){
    const item=queued
    if(!item||inFlight||checking||!cfg.autoInstall||busy()||document.hidden)return
    const now=Date.now()
    if(now<Math.max(item.due,quietUntil))return
    // Refresh the short-lived permission after long tasks. No token or
    // downloaded content is restored from browser storage.
    if(now-item.created>=25*60000)return query(false)
    const apply=item.stage==='apply'
    inFlight=check.disabled=true
    automatic.disabled=toggle.disabled=apply
    info.textContent=apply?'正在安装新版…':'正在确认空闲状态并校验更新…'
    try{
      const result=await send(item.release,item.stage)
      if(signal.aborted||item!==queued)return
      if(result.deferred){
        item.due=Date.now()+5000
        info.textContent='还有任务在运行，结束后会继续更新。'
      }else if(result.confirm){
        queued=null;release.reason=result.message;pending=enabled
        info.textContent=result.message
        remember(Date.now()+day)
      }else if(!result.ok||result.version!==item.release.version){
        automaticResult(result.message||'版本未确认，请重新检查。',result.manual?'download':'failed')
      }else if(!apply&&result.prepared){
        item.stage='apply'
        info.textContent='校验通过，空闲时自动安装。'
      }else if(apply&&!result.prepared){
        done=true
        automaticResult(result.restart?'新版已安装，请在方便时重启 Harness 或 DSH Go。':'新版已安装，重新打开聊天页即可加载。','done')
      }else throw Error()
    }catch{
      if(!signal.aborted&&item===queued)automaticResult('更新状态待确认，稍后会重新检查。','failed')
    }finally{
      inFlight=check.disabled=automatic.disabled=toggle.disabled=false
    }
  }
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
      const result=await send(release)
      if(signal.aborted)return
      if(result.ok&&result.version===release.version){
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
      if(signal.aborted||document.hidden||installing||busy())return
      const now=Date.now()
      if(unread&&enabled&&now>=Math.max(notesAt,quietUntil)&&mayShow('news')){
        // A second tab may already have shown this update.
        try{
          if(reached(localStorage.getItem(lastKey))||localStorage.getItem(newsKey)==='0')unread=false
          else readNews(true)
        }catch{unread=false}
      }
      if(!cfg.autoUpdate)return
      if(notice&&mayShow()){
        const {message,action}=notice
        notice=null;autoPrompt=false
        if(action==='download'){
          release={...release,method:'manual'}
          offer(true)
        }else{
          paint(action==='done'?'小鱼机更新好了':'自动更新未完成',message,action)
          show('upgrade')
        }
        return
      }
      if(done||inFlight)return
      if(now<Math.max(readyAt,cfg.updateLater))return
      if(queued){advance();return}
      if(pending&&mayShow())offer(true)
      else if(!checking&&now>=next)query(false)
    },
    yieldToTask(){
      quietUntil=Date.now()+3000
      if(autoNews&&mode()==='whatsNew')close()
      if(visible()&&autoPrompt&&!installing){pending=true;close()}
    }
  }
}
