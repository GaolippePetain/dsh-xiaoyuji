import {randomBytes} from 'node:crypto'
import {mkdir,lstat,writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {id,repo,current,newer,getRelease,getArchive,archiveFiles} from './release.mjs'
import {localUpgrade} from './local-update.mjs'

const fail=(message,manual=false)=>({ok:false,message,manual})
const retry='版本信息已变化，请重新检查更新。'
const gitSource=new RegExp('^(?:github:|(?:git\\+)?https://github\\.com/|(?:git\\+)?ssh://git@github\\.com/|git@github\\.com:)'+repo+'(?:\\.git)?(?:#[a-f0-9]{40})?$','i')
function archiveSource(source){
  return /^(?:file:|[a-z]:[\\/]|\/).+\.tgz$/i.test(source)||
    (source.startsWith('https://raw.githubusercontent.com/'+repo+'/')&&source.endsWith('.tgz'))
}

// A profile's file: dependency has to keep pointing at a real file after
// restart. Keep the exact verified package, never a caller-supplied path.
async function cachePackage(root,release,bytes){
  const dir=join(root,'xiaoyu','updates')
  for(const path of [join(root,'xiaoyu'),dir]){
    try{await mkdir(path,{mode:0o700})}catch(error){if(error.code!=='EEXIST')throw error}
    if(!(await lstat(path)).isDirectory())throw Error('Invalid cache')
  }
  const file=join(dir,id+'-'+release.version+'-'+release.sha256.slice(0,16)+'.tgz')
  try{await writeFile(file,bytes,{flag:'wx',mode:0o600})}
  catch(error){if(error.code!=='EEXIST')throw error}
  const stat=await lstat(file)
  if(!stat.isFile()||stat.size!==bytes.length||!(await readFile(file)).equals(bytes))throw Error('Invalid cached package')
  return file
}

export function createUpdater({manager,root,here,fetcher=fetch,running=current,now=Date.now,idle=()=>null}){
  const approvals=new Map()
  let pending,cache,expires=0,changing=false,installed,staged,expiry
  function forgetStage(){
    clearTimeout(expiry)
    staged=undefined
  }
  // An overlay can disappear or the user can switch the preference off
  // during a download. A prepared package alone never starts installation.
  function canProceed(){
    try{
      const state=idle()
      if(state===true)return null
      if(state===false)return {ok:false,deferred:true}
    }catch{}
    return {ok:false,confirm:true,message:'当前宿主无法确认任务状态，请在空闲时手动确认更新。'}
  }
  async function inspect(pm){
    const rows=await pm.listBundles({names:[id]})
    return rows.find(row=>row.name===id&&row.installed)
  }
  async function target(){
    const local={root,here,current:running}
    try{
      if(await localUpgrade(local))return {method:'local',local}
      const pm=manager()
      if(pm?.listBundles){
        const row=await inspect(pm)
        if(row&&newer(row.version,running))return {restart:row.version}
        if(row?.availability==='profile'&&row.enabled===true&&row.version===running&&!row.official&&!row.readOnlyReason&&!row.error){
          const source=String(row.source||'')
          // HMR's Git updater can unload the old bundle before its second
          // network request. Use the verified local archive for both sources.
          const fromGit=gitSource.test(source)&&(row.update==='git'||source==='github:'+repo)
          if((fromGit||archiveSource(source))&&typeof pm.installBundle==='function')
            return {method:'manager',source,pm,fromGit}
        }
      }
    }catch{/* Unknown or locally edited installations are never overwritten. */}
    return {method:'manual'}
  }
  async function check(manual=false){
    if(installed)return {ok:true,current:running,version:installed,available:false,restart:true}
    if(changing)return fail('更新进行中，请稍候。')
    try{
      if(!cache||manual||now()>=expires){
        pending??=getRelease(fetcher).then(info=>{
          cache=info;expires=now()+86400000
          return info
        }).finally(()=>{pending=null})
        await pending
      }
      const release=cache
      const result={ok:true,current:running,version:release.version,available:newer(release.version,running)}
      if(!result.available)return result
      const {method,source,restart,fromGit}=await target()
      if(restart)return {...result,available:false,restart:true,version:restart}
      if(method==='manual')return {...result,method}
      const token=randomBytes(24).toString('hex')
      if(approvals.size>=12)approvals.delete(approvals.keys().next().value)
      approvals.set(token,{release,method,source,until:now()+30*60000})
      return {...result,method,token,fromGit,auto:true}
    }catch{return fail('暂时无法检查更新，请稍后重试。')}
  }
  async function install(version,token,phase=null){
    if(phase!==null&&phase!=='prepare'&&phase!=='apply')return fail(retry)
    if(changing)return phase?{ok:false,deferred:true}:fail('更新进行中，请稍候。')
    const approval=approvals.get(token)
    if(!approval||installed||now()>=approval.until||version!==approval.release.version||!newer(version,running))
      return fail(retry)
    if(phase){
      const wait=canProceed()
      if(wait)return wait
      if(phase==='apply'&&staged?.approval!==approval)return fail(retry)
    }else{
      approvals.clear()
      forgetStage()
    }
    changing=true
    let message='暂时无法确认新版本，请稍后重试。'
    try{
      let release=approval.release,bytes
      if(phase==='apply'){
        bytes=staged.bytes
        if(cache?.commit!==release.commit||cache?.sha256!==release.sha256)return fail(retry)
      }else{
        cache=await getRelease(fetcher)
        expires=now()+86400000
        if(version!==cache.version||cache.sha256!==release.sha256||cache.commit!==release.commit)
          return fail(retry)
        if(phase){
          const wait=canProceed()
          if(wait)return wait
        }
        message='下载或校验失败，未安装新版本。请检查网络后重试。'
        bytes=phase&&staged?.approval.release.sha256===release.sha256
          ?staged.bytes:await getArchive(release,fetcher)
      }
      message='下载或校验失败，未安装新版本。请检查网络后重试。'
      const files=archiveFiles(bytes,release)
      if(phase==='prepare'){
        if(now()>=approval.until)return fail(retry)
        forgetStage()
        staged={approval,bytes}
        expiry=setTimeout(forgetStage,approval.until-now())
        expiry.unref?.()
        return {ok:true,prepared:true,version}
      }
      const {method,pm,local,source}=await target()
      if(approval.method!==method||source!==approval.source)return fail('安装来源已变化，请重新检查版本。',true)
      const file=method==='manager'?await cachePackage(root,release,bytes):null
      if(phase==='apply'){
        if(now()>=approval.until||staged?.approval!==approval)return fail(retry)
        const wait=canProceed()
        if(wait)return wait
        approvals.clear()
        forgetStage()
      }
      if(method==='local'){
        message='替换失败，请检查本地安装记录与备份。'
        if(!await localUpgrade({...local,version,files}))return fail(retry)
        installed=version
        return {ok:true,version,restart:true}
      }
      message='更新未确认完成，请在插件管理器里检查小鱼机的版本。'
      if(method!=='manager')return fail(retry)
      const result=await pm.installBundle(file,{enabled:true,expected:{name:id,version},requestId:randomBytes(12).toString('hex')})
      if(!['applied','restart-required'].includes(result?.application))return fail(message,true)
      const row=await inspect(pm)
      if(row?.version!==version||!row.enabled)return fail(message,true)
      installed=version
      return {ok:true,version,restart:result.application==='restart-required'}
    }catch{return fail(message)}
    finally{changing=false}
  }
  return {check,install}
}
