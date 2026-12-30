// The balance and tariff pickers share the library but own separate choices.
function walletExpressions({$,cfg,save,show,skins,layers,demo,preview}) {
  const levels={full:'充足',low:'偏低',empty:'耗尽',peak:'转为峰价',valley:'转为谷价'}
  const fallback={full:'nod',low:'limit',empty:'what',peak:'limit',valley:'yay'}
  const tariff=key=>key==='peak'||key==='valley'
  // Older clients saved the default trio even when the user never opened
  // this picker. Only migrate the complete old preset, never a customised set.
  const previous=cfg.faces
  if(!cfg.walletArtV2&&previous?.full==='yay'&&previous.low==='limit'&&previous.empty==='what')
    cfg.faces={...previous,full:fallback.full}
  cfg.walletArtV2=true
  const palette=['yay','like','nod','limit','what','catch','doll','ponder-face','solid','head1','xmas','tag','stand','expert']
  const photos={},stores={},keys=Object.keys(levels)
  const choices=cfg.faces=Object.fromEntries(keys.map(id=>{
    const entry=cfg.faces?.[id]
    return [id,[...palette,'none','local'].includes(entry)?entry:fallback[id]]
  }))
  const grid=$('faceGrid'),tabs=$('faceTabs'),file=$('faceFile')
  const link=key=>$(tariff(key)?'rateFaceSettings':'faceSettings')
  let group='full',pending=false,lastSrc=''
  const image=(level,id=choices[level])=>id==='none'?'':id==='local'?photos[level]||layers[fallback[level]]:layers[id]
  function summary(){
    for(const key of keys){
      const icon=link(key).querySelector('[data-level='+key+']')
      const src=image(key)
      icon.hidden=!src
      if(src)icon.src=src
    }
  }
  function render(){
    const rate=tariff(group)
    $('faceTitle').textContent=rate?'峰谷价提醒表情':'余额表情'
    $('faceBack').setAttribute('aria-label',rate?'返回提醒设置':'返回余额框')
    tabs.setAttribute('aria-label',rate?'价格时段':'余额状态')
    for(const b of tabs.children){
      b.hidden=tariff(b.dataset.level)!==rate
      b.setAttribute('aria-pressed',String(group===b.dataset.level))
    }
    $('faceHelp').textContent=rate?'峰价和谷价可分别选图。「不显示」只保留文字。本机图片最大 3 MB。':'原画、晴空和鱼尾环抱支持表情。每档可单独选图或隐藏，最大 3 MB。'
    $('faceInfo').textContent=rate?levels[group]+'时使用，选图可预览。':
      group==='empty'?'余额为零或已欠费。':group==='low'?'余额大于零、不超过 '+cfg.threshold+' 元。':'余额高于 '+cfg.threshold+' 元。'
    $('faceRemove').hidden=!photos[group]
    grid.replaceChildren()
    const list=[...(photos[group]?['local']:[]),...palette,'none']
    for(const id of list){
      const b=document.createElement('button'),src=image(group,id)
      b.dataset.face=id
      b.setAttribute('aria-pressed',String(choices[group]===id))
      if(src){
        const img=document.createElement('img')
        img.alt='';img.src=src;img.draggable=false
        b.append(img)
      }
      b.append(({local:'我的图',head1:'头像',limit:'趴趴','ponder-face':'托腮',none:'不显示'})[id]||skins[id])
      b.onclick=()=>{
        if(pending)return
        choices[group]=id
        save();summary()
        for(const child of grid.children)child.setAttribute('aria-pressed',String(child===b))
        preview(b,group)
      }
      grid.append(b)
    }
  }
  for(const key of keys){
    stores[key]=localArtwork(demo,'wallet-'+key)
    const icon=document.createElement('img'),tab=document.createElement('button')
    icon.dataset.level=key;icon.alt='';icon.draggable=false;icon.title=levels[key]
    link(key).querySelector('span').append(icon)
    tab.dataset.level=key;tab.textContent=levels[key]
    tab.onclick=()=>{if(!pending){group=key;render();preview(tab,group)}}
    tabs.append(tab)
  }
  const ready=Promise.all(keys.map(async k=>{photos[k]=await stores[k].read()})).then(()=>{
    summary()
    if(!$('faces').hidden)render()
  })
  async function choose(f){
    if(pending)return
    pending=true
    const level=group
    $('facePick').disabled=$('faceRemove').disabled=true
    try{
      await ready
      photos[level]=await stores[level].select(f)
      if(f)choices[level]='local'
      else if(choices[level]==='local')choices[level]=fallback[level]
      save();summary();render()
      preview($('facePick'),group)
    }catch(e){$('faceInfo').textContent=e.message||'图片未保存。'}
    finally{pending=false;$('facePick').disabled=$('faceRemove').disabled=false}
  }
  for(const id of ['full','peak'])link(id).onclick=()=>{
    if(pending)return
    if(tariff(group)!==tariff(id))group=id
    render();show('faces');$('faces').scrollTop=0
  }
  $('faceBack').onclick=$('faceDone').onclick=()=>show(tariff(group)?'prefs':'position')
  $('faceReset').onclick=()=>{if(!pending){choices[group]=fallback[group];save();summary();render();preview($('faceReset'),group)}}
  $('facePick').onclick=()=>file.click()
  $('faceRemove').onclick=()=>choose(null)
  file.onchange=()=>{const f=file.files[0];file.value='';if(f)choose(f)}
  summary()
  function update(data,previewLevel) {
    const sum=$('sum')
    const level=previewLevel||(!data?.ok||!Number.isFinite(data.total)?'':data.total<=0?'empty':
      data.currency==='CNY'&&data.total<=cfg.threshold?'low':'full')
    const src=level?image(level):''
    if(lastSrc!==src){
      sum.style.setProperty('--face',src?'url("'+src+'")':'none')
      lastSrc=src
    }
    sum.dataset.mood=level
    return !!src
  }
  return {update,price:peak=>image(peak?'peak':'valley')}
}

