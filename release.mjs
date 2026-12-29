// The only release authority is this project's main branch on GitHub.
// No caller-controlled URLs, filenames, install commands or redirect targets.
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'

export const id='dsh-xiaoyuji'
export const repo='GaolippePetain/'+id
export const current=JSON.parse(readFileSync(new URL('package.json',import.meta.url),'utf8')).version
const base='https://raw.githubusercontent.com/'+repo+'/'
const sha256=b=>createHash('sha256').update(b).digest('hex')
const stable=/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/
const fail=()=>{throw Error('Invalid Xiaoyuji release')}
export function newer(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!stable.test(a)||!stable.test(b))return false
  const n=b.split('.').map(Number)
  for(const [i,v] of a.split('.').entries())if(+v!==n[i])return +v>n[i]
  return false
}
export function releaseInfo(raw){
  if(raw?.name!==id||typeof raw.version!=='string'||!stable.test(raw.version)||
    typeof raw.commit!=='string'||!/^[a-f0-9]{40}$/.test(raw.commit)||
    typeof raw.sha256!=='string'||!/^[a-f0-9]{64}$/.test(raw.sha256))fail()
  const {version,commit,sha256}=raw
  return {name:id,version,commit,sha256}
}
async function download(fetcher,url,max,ms,headers={}){
  const control=new AbortController()
  const connect=setTimeout(()=>control.abort(),15000)
  const limit=setTimeout(()=>control.abort(),ms)
  try{
    const response=await fetcher(url,{redirect:'error',cache:'no-store',credentials:'omit',signal:control.signal,headers})
    clearTimeout(connect)
    return await readBody(response,max)
  }finally{clearTimeout(connect);clearTimeout(limit)}
}
async function readBody(response,max){
  if(!response.ok||Number(response.headers.get('content-length'))>max){
    await response.body?.cancel().catch(()=>{})
    throw Object.assign(Error('Release unavailable'),{status:response.status})
  }
  let total=0
  const chunks=[]
  for await(const chunk of response.body){
    total+=chunk.byteLength
    if(total>max)fail()
    chunks.push(chunk)
  }
  if(!total)fail()
  return Buffer.concat(chunks,total)
}
async function fromGitHub(fetcher,ref,path,max,ms){
  try{
    return await download(fetcher,base+ref+'/'+path,max,ms)
  }catch(error){
    // Same owner, repository, revision and path via GitHub's Contents API.
    // A missing resource is not a connectivity problem. Never follow redirects.
    if(error.status===404||error.message==='Invalid Xiaoyuji release')throw error
    const api='https://api.github.com/repos/'+repo+'/contents/'+path+'?ref='+ref
    return download(fetcher,api,max,ms,{Accept:'application/vnd.github.raw+json','User-Agent':'dsh-xiaoyuji'})
  }
}
export async function getRelease(fetcher=fetch){
  try{
    const bytes=await fromGitHub(fetcher,'main','updates/stable.json',4096,12000)
    return releaseInfo(JSON.parse(bytes.toString('utf8')))
  }catch(error){
    // The public branch may predate the first release with an update feed.
    // Its package manifest can only establish that there is nothing to install.
    if(error.status!==404)throw error
    const pkg=JSON.parse((await fromGitHub(fetcher,'main','package.json',8192,12000)).toString('utf8'))
    if(pkg.name!==id||!(pkg.version===current||newer(current,pkg.version)))fail()
    return {name:id,version:pkg.version}
  }
}
export function getArchive(release,fetcher=fetch){
  const {version}=releaseInfo(release)
  return fromGitHub(fetcher,'v'+version,'downloads/'+id+'-'+version+'.tgz',24*1024*1024,240000)
}

// Only the simple file-only npm archives produced by our release build.
// Reject links, tar extensions, aliases, case collisions and install hooks.
export function archiveFiles(archive,release){
  const info=releaseInfo(release)
  if(sha256(archive)!==info.sha256)fail()
  const tar=gunzipSync(archive,{maxOutputLength:48*1024*1024})
  const files=new Map(),seen=new Set()
  const field=b=>b.toString('latin1').replace(/\0+$/,'')
  const octal=b=>{
    const s=field(b).replace(/[\0 ]+$/,'')
    return /^[0-7]+$/.test(s)?parseInt(s,8):fail()
  }
  let at=0
  while(at+512<=tar.length&&tar[at]){
    const head=tar.subarray(at,at+512)
    let sum=0
    for(let i=0;i<512;i++)sum+=i>=148&&i<156?32:head[i]
    if(octal(head.subarray(148,156))!==sum||![0,48].includes(head[156])||
      head.subarray(345,500).some(Boolean)||files.size>=240)fail()
    const name=field(head.subarray(0,100))
    if(!/^package\/(?:assets\/)?[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name)||
      name.endsWith('.')||/\/(?:con|prn|nul|aux|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name)||seen.has(name.toLowerCase()))fail()
    seen.add(name.toLowerCase())
    const n=octal(head.subarray(124,136))
    at+=512
    if(n>12*1024*1024||at+n>tar.length)fail()
    files.set(name.slice(8),tar.subarray(at,at+n))
    at+=Math.ceil(n/512)*512
  }
  if(at+1024>tar.length||tar.subarray(at).some(Boolean))fail()
  for(const name of ['package.json','index.mjs','browser.mjs','client.js','cordis.patch.yml','widget.js','assets/character.vrm','assets/body1.png','assets/board.png']){
    if(!files.get(name)?.length)fail()
  }
  const pkg=JSON.parse(files.get('package.json').toString('utf8'))
  if(pkg.name!==id||pkg.version!==info.version||pkg.main!=='index.mjs'||pkg.type!=='module'||
     pkg.dsh?.bundle?.patch!=='./cordis.patch.yml'||pkg.exports?.['./client']!=='./client.js'||
     ['scripts','dependencies','devDependencies','peerDependencies','optionalDependencies','bundledDependencies','bin','workspaces'].some(k=>pkg[k]))fail()
  return files
}
