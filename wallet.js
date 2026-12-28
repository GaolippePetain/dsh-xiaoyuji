// The emotion belongs to the amount, independently of notification permissions.
function walletExpressions({$,cfg,save,show,skins,layers,demo}) {
  const levels={full:'充足',low:'偏低',empty:'耗尽'}
  const fallback={full:'yay',low:'limit',empty:'what'}
  const palette=['yay','like','nod','limit','what','catch','doll','solid','head1','xmas','tag','stand','expert']
  const photos={},stores={},keys=Object.keys(levels)
  const choices=cfg.faces=Object.fromEntries(keys.map(id=>{
    const entry=cfg.faces?.[id]
    return [id,[...palette,'none','local'].includes(entry)?entry:fallback[id]]
  }))
  const grid=$('faceGrid'),tabs=$('faceTabs'),link=$('faceSettings'),file=$('faceFile')
  let group='full',pending=false,lastSrc=''
  const image=(level,id=choices[level])=>id==='none'?'':id==='local'?photos[level]||layers[fallback[level]]:layers[id]
  function summary(){
    for(const key of keys){
      const icon=link.querySelector('[data-level='+key+']')
      const src=image(key)
      icon.hidden=!src
      if(src)icon.src=src
    }
  }
  function render(){
    for(const b of tabs.children)b.setAttribute('aria-pressed',String(group===b.dataset.level))
    $('faceInfo').textContent=group==='empty'?'余额为零或已欠费。':group==='low'?'余额大于零、不超过 '+cfg.threshold+' 元。':'余额高于 '+cfg.threshold+' 元。'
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
      b.append(({local:'我的图',head1:'头像',limit:'趴趴',none:'不显示'})[id]||skins[id])
      b.onclick=()=>{
        if(pending)return
        choices[group]=id
        save();summary()
        for(const child of grid.children)child.setAttribute('aria-pressed',String(child===b))
      }
      grid.append(b)
    }
  }
  for(const key of keys){
    stores[key]=localArtwork(demo,'wallet-'+key)
    const icon=document.createElement('img'),tab=document.createElement('button')
    icon.dataset.level=key;icon.alt='';icon.draggable=false;icon.title=levels[key]
    link.querySelector('span').append(icon)
    tab.dataset.level=key;tab.textContent=levels[key]
    tab.onclick=()=>{if(!pending){group=key;render()}}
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
    }catch(e){$('faceInfo').textContent=e.message||'图片未保存。'}
    finally{pending=false;$('facePick').disabled=$('faceRemove').disabled=false}
  }
  link.onclick=()=>{render();show('faces')}
  $('faceBack').onclick=$('faceDone').onclick=()=>show('position')
  $('faceReset').onclick=()=>{if(!pending){choices[group]=fallback[group];save();summary();render()}}
  $('facePick').onclick=()=>file.click()
  $('faceRemove').onclick=()=>choose(null)
  file.onchange=()=>{const f=file.files[0];file.value='';if(f)choose(f)}
  summary()
  return function update(data) {
    const sum=$('sum')
    const level=!data?.ok||!Number.isFinite(data.total)?'':data.total<=0?'empty':
      data.currency==='CNY'&&data.total<=cfg.threshold?'low':'full'
    const src=level?image(level):''
    if(lastSrc!==src){
      sum.style.setProperty('--face',src?'url("'+src+'")':'none')
      lastSrc=src
    }
    sum.dataset.mood=level
    return !!src
  }
}

