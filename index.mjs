import {homedir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createUpdater} from './updates.mjs'
import {readFile,open} from 'node:fs/promises'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {browserCode,gallery} from './browser.mjs'
import {observe,dayOf} from './ledger.mjs'
import {queryBalance} from './balance.mjs'
import {desktopAvailable,desktopController} from './desktop.mjs'

const entry='/dsh-xiaoyu/pet.js'
const start="(()=>{if(window.__xiaoyuBoot)return;window.__xiaoyuBoot=1;let n=0;function boot(){const s=document.createElement('script');s.src='"+entry+"';s.onerror=()=>{s.remove();if(++n<5)setTimeout(boot,1000*n)};(document.head||document.documentElement).appendChild(s)}boot()})();"
const dir = join(process.env.DSH_HOME||join(homedir(),'.dsh'),'xiaoyu')
const modelHash='fa7e7aca48f6aa63f40ae116395581a01839a10cc29260422fa1b8d32ce2f695'

// Use the packaged original, with an optional per-profile repair copy.
async function localModel(){
  const paths=[new URL('assets/character.vrm',import.meta.url),join(dir,'character.vrm')]
  for(const path of paths){
    if(!path)continue
    let file
    try{
      file=await open(path,'r')
      const info=await file.stat()
      if(!info.isFile()||info.size!==3064684)continue
      const bytes=await file.readFile()
      if(createHash('sha256').update(bytes).digest('hex')===modelHash)return bytes
    }catch{}finally{await file?.close().catch(()=>{})}
  }
  return null
}

// Coalesce refreshes across windows. No tokens or account identifiers reach the UI.
export function createReader(ctx, storage=dir, query=queryBalance) {
  let inflight=null, cache=null, last=0
  return function read(manual=false) {
    if (inflight) return inflight
    const now=Date.now()
    if(cache && dayOf(now)===dayOf(last) && now-last<(manual?1800:45000)) return Promise.resolve(cache)
    inflight=(async()=>{
      try {
        const info=await query(ctx)
        const total=Number(info.totalBalance)
        if (info.totalBalance==null || !Number.isFinite(total)) throw Error('No balance')
        const at=Date.now()
        const result={ok:true, total, currency:info.currency, at, date:dayOf(at), todayUsage:null}
        if(info.bookId)result.walletId=createHash('sha256').update('xiaoyu-alert/'+info.source+'/'+info.bookId).digest('hex').slice(0,20)
        try { Object.assign(result, observe(storage,info,at)) } catch { result.ledgerError=true }
        cache=result
      } catch (e) {
        cache={ok:false,message:e?.safeMessage || '暂时没查到余额，请稍后重试'}
      }
      last=Date.now()
      return cache
    })().finally(()=>{inflight=null})
    return inflight
  }
}

function allowed(req,method='GET') {
  const h=req.headers || {}
  if (req.method!==method || h['sec-fetch-site']==='cross-site') return false
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(h.host||'')) return false
  return !h.origin || ['dsh-app://app','http://'+h.host,'https://'+h.host].includes(h.origin)
}

// The desktop shell checks dsh-app://app, then forwardWebRequest removes
// Origin before forwarding to its own loopback server. It supplies the
// authenticated desktop session instead. Keep the route-specific, in-memory
// token check in the controller and the usual owner/loopback checks here.
function localControl(req,peer,tokenHeader){
  const post=req.method==='POST',h=req.headers||{}
  if(peer?.signal?.aborted!==false||peer?.principal?.kind!=='owner'||
    !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)||
    !allowed(req,post?'POST':'GET'))return false
  if(!post||h.origin)return true
  return h.origin===undefined&&process.env.ELECTRON_RUN_AS_NODE==='1'&&!!process.versions.electron&&
    /(?:^|;\s*)dsh-desktop-session=[^;\s]+/.test(h.cookie||'')&&
    /^[0-9a-f]{48}$/.test(h[tokenHeader]||'')
}

// DSH Go's native chat overlay cannot see the web composer's task state.
// Read only status and queue lengths across the current engine, including
// other chats, subagents, pending approvals and detached background jobs.
export function hostIdle(ctx){
  try{
    const live=ctx.get('agents').list()
    const jobs=ctx.get('jobs')
    if(!Array.isArray(live)||typeof jobs?.list!=='function')return null
    for(const agent of live){
      if(agent.status==='running'||agent.phase?.kind==='maintenance')return false
      if(agent.status!=='idle'||typeof agent.id!=='string'||!agent.id||
        !Array.isArray(agent.inbox?.nextTurn)||!Array.isArray(agent.inbox?.nextStep))return null
      if(agent.inbox.nextTurn.length||agent.inbox.nextStep.length)return false
    }
    for(const owner of [undefined,...live.map(a=>a.id)]){
      const rows=jobs.list(owner)
      if(!Array.isArray(rows))return null
      if(rows.some(row=>row.status==='running'||row.status==='stopping'))return false
      if(rows.some(row=>!['completed','killed','failed'].includes(row.status)))return null
    }
    return true
  }catch{return null}
}

export default {
  name:'dsh-xiaoyuji',
  apply(root) {
    root.on('webserver/index-inject', rows=>{
      if (Array.isArray(rows) && !rows.some(r=>r.text===start))
        rows.push({kind:'script',placement:'body',text:start})
    })
    root.inject(['webServer'], ctx=>{
      const read=createReader(ctx)
      let script
      const server=ctx.webServer
      if(typeof server?.register!=='function')return
      const handlers=[]
      ctx.effect(()=>()=>{for(const off of handlers) {try { off?.() } catch {}}})
      function respond(res,status,body,mime) {
        if (res.writableEnded || res.destroyed) return
        if (!res.headersSent) {
          const headers={
            'Cache-Control':'no-store',
            'X-Content-Type-Options':'nosniff',
            'Cross-Origin-Resource-Policy':'same-origin'
          }
          if (mime) headers['Content-Type']=Buffer.isBuffer(body)?mime:mime+'; charset=utf-8'
          res.writeHead(status,headers)
        }
        res.end(body)
      }
      function serve(path,mime,produce) {
        handlers.push(server.register({kind:'exact',path,auth:'required',async handler(req,res,peer) {
          try {
            // Older builds ignore auth and call handlers with no peer. Fail closed.
            if(peer?.signal?.aborted!==false||!allowed(req)) return respond(res,403)
            const body=await produce(req)
            if(body===null)return respond(res,204)
            respond(res,200,body,mime)
          } catch {respond(res,500)}
        }}))
      }
      serve(entry,'application/javascript',()=>script??=browserCode(false,{desktopHost:desktopAvailable}))
      // The authenticated loopback session may read only the original v0.3 model.
      serve('/dsh-xiaoyu/character.vrm','model/gltf-binary',async req=>{
        if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress))throw Error('Local session required')
        return localModel()
      })
      serve('/dsh-xiaoyu/balance','application/json',async req=>JSON.stringify(await read(new URL(req.url,'http://localhost').searchParams.has('tap'))))
      serve('/dsh-xiaoyu/art.png','image/png',req=>{
        const id=new URL(req.url,'http://localhost').searchParams.get('id')
        if(!gallery.includes(id))throw Error('Unknown illustration')
        return readFile(new URL('assets/'+id+'.png',import.meta.url))
      })
      // A hot reload may reuse an unchanged dependency from the previous bundle.
      const running=JSON.parse(readFileSync(new URL('package.json',import.meta.url),'utf8')).version
      const updater=createUpdater({manager:()=>ctx.get?.('pluginManager'),root:dirname(dir),here:dirname(fileURLToPath(import.meta.url)),
        running,idle:()=>hostIdle(ctx)})
      handlers.push(server.register({kind:'exact',path:'/dsh-xiaoyu/update',auth:'required',async handler(req,res,peer){
        try{
          const post=req.method==='POST'
          if(!localControl(req,peer,'x-xiaoyu-update'))return respond(res,403)
          const params=new URL(req.url,'http://localhost').searchParams
          const result=post
            ?await updater.install(params.get('version'),req.headers['x-xiaoyu-update'],params.get('auto'))
            :await updater.check(params.get('manual')==='1')
          respond(res,200,JSON.stringify(result),'application/json')
        }catch{respond(res,500)}
      }}))
      if(desktopAvailable){
        const control=desktopController(join(dir,'desktop'))
        handlers.push(server.register({kind:'exact',path:'/dsh-xiaoyu/desktop',auth:'required',async handler(req,res,peer){
          try{
            if(!localControl(req,peer,'x-xiaoyu-desktop'))return respond(res,403)
            const result=await control(req)
            if(!result)return respond(res,403)
            respond(res,200,JSON.stringify(result),'application/json')
          }catch{respond(res,500)}
        }}))
      }
      if (typeof server.tapIndex==='function') handlers.push(server.tapIndex(html=>{
        if (html.includes(entry)) return html
        const tag='<script defer src="'+entry+'"></script>'
        return html.includes('</body>')?html.replace('</body>',tag+'</body>'):html+tag
      }))
    })
  }
}
