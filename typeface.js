// Keep layout controls in the system font. Apply the chosen face to the pet only.
function createTypeface({cfg,demo,save,back,close,change}){
  const section=document.createElement('section')
  section.id='typeface';section.className='sheet';section.hidden=true
  section.innerHTML='<header><button class="icon" aria-label="返回设置">‹</button><span>自定义字体</span><button class="icon close" aria-label="关闭">×</button></header>'+
    '<div id="typeDemo">小鱼机 · 在呢<strong>¥ 12.34</strong><span>今日已用 ¥ 1.23</span></div>'+
    '<label>本机字体<select id="fontChoice" aria-label="本机字体"></select></label>'+
    '<div class="actions"><input id="fontName" type="text" placeholder="输入已安装的字体名称" maxlength="80" aria-label="字体名称"><button class="action" id="applyFamily">应用</button></div>'+
    '<input id="fontFile" hidden type="file" accept=".ttf,.otf,.woff,.woff2">'+
    '<div class="actions"><button class="action" id="loadType">选择字体文件</button><button class="action" id="clearType">还原默认</button></div>'+
    '<div class="caption" id="typeInfo" role="status"></div>'
  const q=id=>section.querySelector('#'+id)
  const sel=q('fontChoice'),info=q('typeInfo')
  section.querySelector('button').onclick=back
  section.querySelector('.close').onclick=close
  const presets={'':'系统默认','Microsoft YaHei':'微软雅黑',SimHei:'黑体',SimSun:'宋体',KaiTi:'楷体',FangSong:'仿宋','PingFang SC':'苹方','Noto Sans CJK SC':'思源黑体'}
  const fallback='"Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif'
  const ok=name=>typeof name==='string'&&/^[\p{L}\p{M}\p{N} ._\-()]{1,80}$/u.test(name)
  const tip='用于举牌、余额、对话与思考栏。可选本机 TTF、OTF、WOFF、WOFF2 文件，最大 32 MB。'
  let current=null,family=fallback,fileLabel='',dead=false,revision=0
  function refresh(){
    sel.replaceChildren()
    for(const [name,label] of Object.entries(presets))sel.add(new Option(label,name))
    if(cfg.fontChoice&&!Object.hasOwn(presets,cfg.fontChoice))sel.add(new Option(fileLabel||cfg.fontChoice,cfg.fontChoice))
    sel.value=cfg.fontChoice
    if(!info.textContent)info.textContent=tip
  }
  function store(op,data){
    if(demo)return Promise.resolve()
    return new Promise((resolve,reject)=>{
      let open=indexedDB.open('xiaoyu-lettering-v1',1)
      open.onupgradeneeded=()=>open.result.createObjectStore('type')
      open.onblocked=open.onerror=()=>reject(Error('存储不可用'))
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('type',op==='read'?'readonly':'readwrite'),os=tx.objectStore('type')
        const req=op==='read'?os.get('face'):op==='clear'?os.delete('face'):os.put(data,'face')
        tx.oncomplete=()=>{db.close();resolve(req.result)}
        tx.onabort=()=>{db.close();reject(tx.error)}
      }
    })
  }
  function apply(name,face,label,message,keep=true){
    if(dead)return
    if(current)document.fonts.delete(current)
    current=face
    if(face)document.fonts.add(face)
    family=name?'"'+(face?face.family:name)+'",'+fallback:fallback
    fileLabel=label
    cfg.fontChoice=name
    q('fontName').value=face||Object.hasOwn(presets,name)?'':name
    info.textContent=message||tip
    refresh();change(family)
    if(keep)save()
  }
  async function select(name,init=false){
    const ticket=++revision
    if(!name){
      apply('',null,'',tip,!init)
      if(!init)await store('clear').catch(()=>{info.textContent='已恢复默认字体。本机缓存未能清空。'})
      return
    }
    if(!ok(name))return void(info.textContent='请输入字体名称，如 微软雅黑。')
    try{
      await new FontFace('XyjCheck','local("'+name+'")').load()
      if(dead||ticket!==revision)return
      apply(name,null,'','已应用 '+name+'，缺失的字形使用系统字体。',!init)
      if(!init)await store('clear').catch(()=>{})
    }catch{
      if(dead||ticket!==revision)return
      if(init)apply('',null,'',tip,false)
      refresh();info.textContent='本机找不到这个字体，可直接选择字体文件。'
    }
  }
  async function load(file,init=false){
    const ticket=++revision
    try{
      if(!init&&(!/\.(ttf|otf|woff2?)$/i.test(file.name)||file.size>33554432))throw Error()
      const record=init?await store('read'):{bytes:await file.arrayBuffer(),name:file.name}
      if(!(record?.bytes instanceof ArrayBuffer)||record.bytes.byteLength>33554432)throw Error()
      const face=new FontFace('XyjPrivateFace'+ticket,record.bytes)
      await face.load()
      if(dead||ticket!==revision)return
      let persist=!demo
      if(!init&&persist)try{await store('save',record)}catch{persist=false}
      if(dead||ticket!==revision)return
      apply('@file',face,String(record.name).slice(0,90),persist?'已保存至本机。还原默认时会移除字体副本。':'仅供本次使用，没有保存字体文件。',!init&&persist)
    }catch{
      if(dead||ticket!==revision)return
      if(init)apply('',null,'',tip,false)
      info.textContent='无法读取字体。请选择 32 MB 内的 TTF、OTF、WOFF 或 WOFF2。'
    }
  }
  q('applyFamily').onclick=()=>select(q('fontName').value.trim())
  q('fontName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();q('applyFamily').click()}}
  q('loadType').onclick=()=>q('fontFile').click()
  q('fontFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)load(f)}
  q('clearType').onclick=()=>{q('fontName').value='';select('')}
  sel.onchange=()=>{if(sel.value!=='@file')select(sel.value)}
  if(cfg.fontChoice==='@file')load(null,true)
  else if(cfg.fontChoice)select(cfg.fontChoice,true)
  return {section,refresh,get family(){return family},destroy(){dead=true;revision++;if(current)document.fonts.delete(current)}}
}

