// Only included in a local Windows host build. The checkbox reports
// the actual helper process, including an exit through its tray menu.
function bindDesktopSwitch({$,cfg,signal}){
  const box=$('desktopPrefs'),control=$('desktopToggle'),info=$('desktopInfo')
  const path='/dsh-xiaoyu/desktop'
  let loading=false,token='',timer=0,visible=false,requestId=0,rechecking=false
  const line=on=>on?'独立窗口已打开。退出 Harness 后仍会运行，可从系统托盘退出。':
    '另开一个桌宠窗口，退出 Harness 后仍能互动和散步。独立窗口不查余额，不随系统启动。'
  const poll=()=>{
    clearTimeout(timer)
    if(visible&&!signal.aborted)timer=setTimeout(()=>refresh(),5000)
  }
  async function refresh(action){
    if((loading&&!action)||signal.aborted||document.hidden){poll();return}
    // A click wins over a five-second status poll that is still in flight.
    // The control is disabled synchronously while a command is outstanding.
    const id=++requestId
    loading=true
    const changing=!!action
    if(changing){
      control.disabled=true
      info.textContent=action==='start'?'正在打开独立桌宠…':'正在退出独立桌宠…'
    }
    try{
      const opts={cache:'no-store',signal:AbortSignal.timeout(22000)}
      let url=path
      if(changing){
        const query=new URLSearchParams({action,view:cfg.three?'3d':cfg.board?'static':'2d',
          size:String(cfg.size),fps:String(cfg.frameRate),walk:cfg.autowalk?'1':'0',talk:cfg.idleChat?'1':'0'})
        opts.method='POST'
        opts.headers={'X-Xiaoyu-Desktop':token}
        url+='?'+query
      }
      let res=await fetch(url,opts)
      // A hot reload can replace the local controller between opening the
      // settings and clicking. Only retry a rejected, unexecuted command.
      if(changing&&res.status===403&&!signal.aborted){
        const current=await fetch(path,{cache:'no-store',signal:opts.signal})
        const fresh=current.ok?await current.json():null
        if(fresh?.token&&fresh.token!==token&&!signal.aborted){
          token=fresh.token
          opts.headers['X-Xiaoyu-Desktop']=token
          res=await fetch(url,opts)
        }
      }
      if(!res.ok)throw Object.assign(Error(),{status:res.status})
      const result=await res.json()
      if(signal.aborted||id!==requestId)return
      if(typeof result.running!=='boolean'||!result.token)throw Error()
      token=result.token
      box.hidden=false
      const changed=control.checked!==result.running
      control.checked=result.running
      control.disabled=!!result.busy
      if(result.ok===false)info.textContent=result.running?'还没退出，请从系统托盘退出。':'未能打开。请检查 Windows 的 WebView2 运行时，或退出旧窗口后重试。'
      else if(result.busy)info.textContent='正在切换，请稍候…'
      else if(changing||changed||rechecking||!info.textContent)info.textContent=line(result.running)
      rechecking=!!result.busy
    }catch(error){
      if(changing&&!signal.aborted&&id===requestId){
        control.checked=action==='stop'
        control.disabled=false
        rechecking=!error.status
        info.textContent=error.status===403?'桌面会话验证未通过，请完全退出并重开 Harness。':
          error.status?'桌宠服务返回 '+error.status+'，请重试。':'连接桌宠服务超时或中断，正在重新检查状态。'
      }
    }finally{
      if(id===requestId){
        loading=false
        poll()
      }
    }
  }
  control.onchange=()=>{
    if(control.disabled)return
    refresh(control.checked?'start':'stop')
  }
  const observer=new IntersectionObserver(entries=>{
    visible=entries.some(entry=>entry.isIntersecting)
    if(visible)refresh()
    else clearTimeout(timer)
  })
  observer.observe($('sizes'))
  signal.addEventListener('abort',()=>{clearTimeout(timer);observer.disconnect()},{once:true})
}
