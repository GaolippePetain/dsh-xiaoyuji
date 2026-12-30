// Independent slots keep edits to the thinking strip separate from spoken lines.
function createPhrases({cfg,lines,layers,save,pop,back,close,change=()=>{}}){
  const source={
    think:[lines.lines[2].split('//')[0],lines.idleLines[0],lines.patLines[1],lines.idleLines[7],
      lines.lines[6],lines.idleLines[6],lines.idleLines[3],lines.idleLines[8]],
    lines:lines.lines,patLines:lines.patLines,idleLines:lines.idleLines
  }
  const matches={
    think:['ponder-face','what','what','nod','catch','yay','like','limit'],
    lines:['nod','yay','what','catch','nod','like','catch','nod','what','what'],
    patLines:['what','what','yay','nod','like','catch'],
    idleLines:['what','limit','like','nod','what','nod','yay','nod','limit']
  }
  const chibi={'ponder-face':'托腮·无泡',ponder:'托腮·有泡',nod:'点头',like:'点赞',yay:'耶',what:'纳尼',catch:'接住你',limit:'限额了'}
  const other={doll:'鱼娃娃',solid:'纯色小鱼',board:'举牌',stand:'立绘',tag:'介绍',expert:'专业',
    xmas:'圣诞',tide:'鱼尾',head1:'小鱼机头像','solid-icon':'纯色头像'}
  const available=id=>Object.hasOwn(layers,id)&&!!layers[id]
  const allowed=new Set(['none',...Object.keys({...chibi,...other}).filter(available)])
  const finishArt=['nod','like','yay'].filter(available)
  const book=new Map(),groups=Object.keys(source),original=cfg.phraseEdits
  const edits=cfg.phraseEdits={}
  const key=(g,i)=>g+'.'+i
  const validMode=v=>['both','image','off'].includes(v)?v:'both'
  cfg.donePopup=validMode(cfg.donePopup)
  function write(g,i,text,art){
    const slot=key(g,i),entry={}
    if(typeof text==='string'){
      text=Array.from(text.trim()).slice(0,80).join('').replace(/[\r\n]+/g,' ')
      if(g==='think')text=text.replaceAll('//',' ')
      if(text.replaceAll('//','').trim()&&text!==source[g][i])entry.text=text
    }
    if(allowed.has(art))entry.art=art
    if(entry.art||entry.text)edits[slot]=entry
    else delete edits[slot]
  }
  for(const g of groups){
    source[g].forEach((raw,i)=>{
      const entry=original?.[key(g,i)]
      if(entry)write(g,i,entry.text,entry.art)
      if(g!=='think')book.set(raw,[g,i])
    })
  }
  let turn=0
  function get(g,i,preview=false){
    if(!Object.hasOwn(source,g)||!Number.isInteger(i)||i<0||i>=source[g].length)return {text:'',pic:''}
    const entry=edits[key(g,i)],raw=source[g][i]
    const text=entry?.text??raw,art=entry?.art??'auto'
    if(!cfg.stickers||art==='none')return {text,pic:''}
    if(art!=='auto')return {text,pic:layers[art]||''}
    // Only ordinary automatic reactions are occasional. Rendering a timer tick
    // or previewing an edit must not consume a reaction.
    const show=g==='think'||preview||/好耶|专业/.test(raw)||turn++%3===0
    return {text,pic:show?layers[matches[g][i]]||'':''}
  }
  function thinking(step){
    return get('think',Math.max(0,Math.floor(step)||0)%source.think.length)
  }
  function speech(text,preview=false){
    const slot=book.get(text)
    return slot?get(...slot,preview):{text,pic:undefined}
  }
  function finish(){
    const mode=cfg.donePopup
    if(mode==='off')return
    const pic=layers[finishArt[Math.floor(Math.random()*finishArt.length)]]||''
    const text=mode==='both'||!pic?'任务已完成':''
    pop(text,pic)
    return {text,pic}
  }

  const events=new AbortController()
  const section=document.createElement('section')
  section.id='phrases';section.className='sheet';section.hidden=true
  section.innerHTML=
    '<header><button class="icon" id="phraseBack" aria-label="返回设置">‹</button><span>台词与任务提示</span><button class="icon" id="phraseClose" aria-label="关闭">×</button></header>'+
    '<div id="phraseTabs" class="switch" role="group" aria-label="台词类别">'+
    '<button data-group="think">思考</button><button data-group="lines">点击</button>'+
    '<button data-group="patLines">摸头</button><button data-group="idleLines">闲聊</button></div>'+
    '<div class="phraseRow"><button id="phrasePrev" class="icon" aria-label="上一句">‹</button>'+
    '<select id="phraseLine" aria-label="选择台词"></select><button id="phraseNext" class="icon" aria-label="下一句">›</button></div>'+
    '<textarea id="phraseText" rows="2" maxlength="80" aria-label="编辑台词" aria-describedby="phraseHelp" spellcheck="false"></textarea>'+
    '<small id="phraseHelp"></small>'+
    '<div class="phraseRow"><label for="phrasePic">配图</label><select id="phrasePic">'+
    '<option value="auto">默认匹配</option><option value="none">不带图</option></select>'+
    '<div id="phraseThumb"><img alt="" draggable="false" hidden><span>无</span></div></div>'+
    '<small id="phraseMuted" hidden>已在设置中关闭台词表情</small>'+
    '<div class="actions"><button class="action" id="phraseReset">恢复这句</button>'+
    '<button class="action primary" id="phrasePreview">预览台词</button></div>'+
    '<div id="phraseDone"><label for="donePopup">任务完成提示</label><small>随机点头、点赞或耶</small></div>'+
    '<div class="phraseRow"><select id="donePopup"><option value="both">任务已完成 + 图片</option>'+
    '<option value="image">只显示图</option><option value="off">关闭</option></select>'+
    '<button class="action" id="donePreview">预览</button></div>'
  const $=id=>section.querySelector('#'+id)
  const on=(el,event,fn)=>el.addEventListener(event,fn,{signal:events.signal})
  const line=$('phraseLine'),input=$('phraseText'),pic=$('phrasePic'),done=$('donePopup')
  const thumb=$('phraseThumb').querySelector('img')
  for(const [label,images] of [['Q 版表情',chibi],['其他图片',other]]){
    const list=document.createElement('optgroup')
    list.label=label
    for(const [id,name] of Object.entries(images)){
      if(available(id))list.append(new Option(name,id))
    }
    if(list.children.length)pic.append(list)
  }
  let group='think'
  const indexes={think:0,lines:0,patLines:0,idleLines:0}
  function renderItem(){
    const i=indexes[group],entry=edits[key(group,i)]
    const {text,pic:url}=get(group,i,true)
    line.options[i].textContent=(i+1)+' / '+source[group].length+'　'+text.replaceAll('//',' ')
    $('phraseReset').disabled=!entry
    $('phraseMuted').hidden=!!cfg.stickers
    $('phraseThumb').querySelector('span').hidden=!!url
    thumb.hidden=!url
    if(url)thumb.src=url
    else thumb.removeAttribute('src')
  }
  function refresh(){
    const i=indexes[group],entry=edits[key(group,i)]
    for(const tab of $('phraseTabs').children)tab.setAttribute('aria-pressed',String(tab.dataset.group===group))
    line.replaceChildren(...source[group].map((raw,n)=>
      new Option((n+1)+' / '+source[group].length+'　'+(edits[key(group,n)]?.text||raw).replaceAll('//',' '),n)))
    line.selectedIndex=i
    input.placeholder=source[group][i];input.value=entry?.text??source[group][i]
    $('phraseHelp').textContent=group==='think'?'思考栏每 6 秒轮换一句，单独保存':'用 // 分段显示，清空可恢复原文'
    pic.options[0].textContent='默认匹配 · '+chibi[matches[group][i]]
    pic.value=entry?.art??'auto'
    done.value=cfg.donePopup
    $('donePreview').disabled=done.value==='off'
    renderItem()
  }
  function edit(){
    const i=indexes[group]
    write(group,i,input.value,pic.value)
    renderItem()
    save()
  }
  function step(amount){
    const length=source[group].length
    indexes[group]=(indexes[group]+amount+length)%length
    refresh()
  }
  on($('phraseBack'),'click',back)
  on($('phraseClose'),'click',close)
  for(const tab of $('phraseTabs').children)on(tab,'click',()=>{group=tab.dataset.group;refresh()})
  on($('phrasePrev'),'click',()=>step(-1))
  on($('phraseNext'),'click',()=>step(1))
  on(line,'change',()=>{indexes[group]=line.selectedIndex;refresh()})
  on(input,'input',e=>{if(!e.isComposing)edit()})
  on(input,'change',()=>{edit();input.value=get(group,indexes[group],true).text;change()})
  on(pic,'change',()=>{edit();change()})
  on($('phraseReset'),'click',()=>{
    delete edits[key(group,indexes[group])]
    refresh();save();change()
  })
  on($('phrasePreview'),'click',()=>{
    const {text,pic}=get(group,indexes[group],true)
    pop(text,pic)
  })
  on(done,'change',()=>{
    cfg.donePopup=validMode(done.value)
    $('donePreview').disabled=cfg.donePopup==='off'
    save()
  })
  on($('donePreview'),'click',finish)
  refresh()
  return {section,refresh,thinking,speech,get,finish,destroy(){events.abort();section.remove()}}
}
