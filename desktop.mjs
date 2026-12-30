// Windows only. A running pet owns its local files and browser profile.
// Never forward the host session, API credentials, origin or network port.
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,lstatSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {browserCode} from './browser.mjs'

export const desktopAvailable=process.platform==='win32'&&process.arch==='x64'
const asset=name=>readFileSync(new URL('assets/'+name,import.meta.url))
const sha=data=>createHash('sha256').update(data).digest('hex')
const verified={
  'Microsoft.Web.WebView2.Core.dll':'e6c517412c245c0f0d65fc494d4f7bf883eba3cfd7023c3f66cc1fe774ec0a22',
  'Microsoft.Web.WebView2.Wpf.dll':'832a517556d57d6106b6752b7568088ff2b6df434365d74a923af24d9e69cb1e',
  'WebView2Loader.dll':'2f965e10aed3b356a408978a0e6d74eb86e3e722dd008fa9ad39f68884479e85',
  'XiaoYuJi.exe':'1deb209dd35ee74b35b56045ee895ee750c422eb6c31aab68bbca58b71cd8ede'
}
const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' blob: data:; base-uri 'none'; form-action 'none'">
<title>小鱼机 · 桌宠</title>
<style>html,body{margin:0;overflow:hidden;width:100%;height:100%;background:transparent}</style>
<script src="initial.js" defer></script><script src="pet.js" defer></script></head><body></body></html>`

export function desktopDefaults(query){
  const view=query.get('view'),fps=query.get('fps')
  return {
    three:view==='3d',board:view==='static',
    size:Math.max(65,Math.min(155,Number(query.get('size'))||100)),
    frameRate:fps==='screen'?fps:['30','60','120'].includes(fps)?Number(fps):60,
    autowalk:query.get('walk')!=='0',idleChat:query.get('talk')!=='0',
    single:'talk',snap:false,snap3D:false,rail:false,skin:'nod'
  }
}
function directory(path){
  mkdirSync(path,{recursive:true})
  if(!lstatSync(path).isDirectory())throw Error('Invalid local pet directory')
}
function put(path,data){
  const file=lstatSync(path,{throwIfNoEntry:false})
  if(!file)writeFileSync(path,data,{flag:'wx'})
  else if(!file.isFile()||sha(readFileSync(path))!==sha(data))throw Error('Changed local pet files')
}
export function preparePage(web,query){
  directory(web)
  directory(join(web,'assets'))
  const seed=JSON.stringify(desktopDefaults(query))
  const first='try{if(!localStorage.getItem("xyj-settings-1"))localStorage.setItem("xyj-settings-1",JSON.stringify('+seed+'))}catch{}'
  put(join(web,'index.html'),html)
  if(!lstatSync(join(web,'initial.js'),{throwIfNoEntry:false}))put(join(web,'initial.js'),first)
  put(join(web,'pet.js'),browserCode(false,{standalone:true}))
  for(const file of ['solid-icon.png','character.vrm'])put(join(web,'assets',file),asset(file))
}
function prepare(state,query){
  const files=Object.entries(verified).map(([file,digest])=>{
    const data=asset(file)
    if(sha(data)!==digest)throw Error('Invalid desktop package')
    return [file,data]
  })
  const revision=sha(verified['XiaoYuJi.exe']+html+browserCode(false,{standalone:true})).slice(0,16)
  const dir=join(state,'app-'+revision)
  directory(dir)
  for(const [file,bytes] of files)put(join(dir,file),bytes)
  for(const file of ['WebView2-LICENSE.txt','WebView2-NOTICE.txt'])put(join(dir,file),asset(file))
  preparePage(join(dir,'web'),query)
  return dir
}

function running(state,marker){
  try{
    const pid=Number(readFileSync(join(state,marker),'utf8').replace(/^\uFEFF/,'').trim())
    if(!Number.isSafeInteger(pid)||pid<=0)return false
    process.kill(pid,0)
    return pid
  }catch{return false}
}
function clear(state,name){
  try{unlinkSync(join(state,name))}catch(e){if(e.code!=='ENOENT')throw e}
}
function requestStop(state){
  const file=join(state,'pet.stop')
  if(!lstatSync(file,{throwIfNoEntry:false}))writeFileSync(file,'stop',{flag:'wx'})
}
async function change(state,enable,query){
  if(!enable){
    if(!running(state,'pet.lock'))return
    requestStop(state)
    for(let i=0;i<55&&running(state,'pet.lock');i++)await delay(100)
    return
  }
  if(running(state,'pet.ready'))return
  directory(state)
  if(running(state,'pet.lock'))throw Error('Desktop pet already starting')
  const dir=prepare(state,query)
  for(const name of ['pet.stop','pet.error','pet.ready'])clear(state,name)
  const env={}
  for(const name of ['SystemRoot','WINDIR','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP','ProgramData','ProgramFiles','ProgramFiles(x86)','ProgramW6432','SystemDrive','USERDOMAIN','USERNAME'])
    if(process.env[name])env[name]=process.env[name]
  env.PATH=join(process.env.SystemRoot,'System32')
  const child=spawn(join(dir,'XiaoYuJi.exe'),[],{cwd:dir,env,detached:true,stdio:'ignore',windowsHide:true,shell:false})
  let exited=false
  child.once('error',()=>{exited=true})
  child.once('exit',()=>{exited=true})
  child.unref()
  for(let i=0;i<150;i++){
    await delay(100)
    if(running(state,'pet.ready'))return
    if(exited)break
  }
  if(!exited)requestStop(state)
  throw Error('Desktop pet did not start')
}

// Both the loopback owner check in index.mjs and the in-memory token are
// required to change state. Queries can select presentation only.
export function desktopController(state){
  const token=randomBytes(24).toString('hex')
  let busy=false
  const status=()=>({running:!!running(state,'pet.ready'),busy,token})
  return async req=>{
    if(req.method==='GET')return status()
    if(req.method!=='POST'||req.headers['x-xiaoyu-desktop']!==token)return null
    const params=new URL(req.url,'http://localhost').searchParams
    const action=params.get('action')
    if(!['start','stop'].includes(action)||!desktopAvailable)return null
    if(busy)return {...status(),ok:false}
    busy=true
    let ok=true
    try{await change(state,action==='start',params)}catch{ok=false}
    finally{busy=false}
    const result=status()
    return {...result,ok:ok&&result.running===(action==='start')}
  }
}
