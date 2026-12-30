// Independent DSH renderer. Optional answer reactions are handled in task-state.js.
const mountId = 'dsh-xiaoyu-pet'
const field = '[data-composer-input],[data-composer-card],[data-composer-seat],textarea,[role="textbox"][aria-multiline="true"],[contenteditable="true"]'
const standalonePet = typeof standalone!=='undefined' && standalone===true
const ready = () => standalonePet || demo || !!document.getElementById('root')?.querySelector(field)
// Chromium can suppress the first compatibility click after a fast swipe.
// Only claim an actual one-finger tap that began on the bound button.
function bindBalanceClose(button,accept=()=>true){
  let tap=null
  function track(e){
    const finger=e.changedTouches[0]
    if(!tap||!finger||finger.identifier!==tap.id||
       Math.hypot(finger.clientX-tap.x,finger.clientY-tap.y)>8)tap=null
  }
  button.addEventListener('touchstart',e=>{
    const finger=e.changedTouches[0]
    tap=e.touches.length===1&&accept(e.target)?{id:finger.identifier,x:finger.clientX,y:finger.clientY}:null
  },{passive:true})
  button.addEventListener('touchmove',e=>{
    if(e.touches.length!==1)tap=null
    else track(e)
  },{passive:true})
  button.addEventListener('touchcancel',()=>{tap=null},{passive:true})
  button.addEventListener('touchend',e=>{
    track(e)
    const ok=tap&&e.touches.length===0
    tap=null
    if(!ok||!e.cancelable)return
    // Suppress the delayed native click before hiding the overlay. Mouse,
    // keyboard and non-cancelable events keep the ordinary click handler.
    e.preventDefault()
    button.click()
  },{passive:false})
}
// A native range can jump to the touched position before a scroll starts.
// Preview relative motion and only commit a completed horizontal touch drag.
function bindOffsetRange(range,display,commit){
  let gesture=null
  range.style.touchAction='pan-y'
  range.onpointerdown=e=>{
    if(e.pointerType!=='touch'||!e.isPrimary)return
    e.preventDefault()
    const span=Number(range.max)-Number(range.min)
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,initial:range.valueAsNumber,
      value:range.valueAsNumber,unit:span/Math.max(1,range.getBoundingClientRect().width-16)}
    range.setPointerCapture(e.pointerId)
  }
  range.onpointermove=e=>{
    const a=gesture
    if(!a||a.id!==e.pointerId||a.vertical)return
    const dx=e.clientX-a.x,dy=e.clientY-a.y
    if(!a.horizontal){
      if(Math.max(Math.abs(dx),Math.abs(dy))<8)return
      if(Math.abs(dx)<=Math.abs(dy)){a.vertical=true;return}
      a.horizontal=true
    }
    range.value=Math.round(a.initial+dx*a.unit)
    a.value=range.valueAsNumber
    display(a.value)
  }
  range.onpointerup=range.onpointercancel=range.onlostpointercapture=e=>{
    const a=gesture
    if(!a||a.id!==e.pointerId)return
    gesture=null
    const ok=e.type==='pointerup'&&a.horizontal
    range.value=ok?a.value:a.initial
    display(range.valueAsNumber)
    if(ok)commit(a.value)
  }
  range.oninput=()=>{
    if(gesture)range.value=gesture.value
    display(range.valueAsNumber)
  }
  range.onchange=()=>{if(!gesture)commit(range.valueAsNumber)}
}
function actionSet(view){
  const common=['pat','happy','tilt','dance','poke','play','stretch','combo']
  if(view==='3d')return common.concat('walk','sit','glasses','loading','surprise','sweat','cry')
  return view==='2d'?common.concat('loading'):common
}
function quickList(view,saved){
  const all=actionSet(view)
  const initial=['pat','happy','tilt','dance',...(view==='3d'?['sit','walk']:view==='static'?['stretch','play']:['stretch','loading'])]
  const requested=Array.isArray(saved?.[view])?saved[view]:[]
  return [...new Set([...requested.filter(act=>all.includes(act)),...initial])].slice(0,6)
}
function assignQuick(slots,index,act){
  const existing=slots.indexOf(act)
  if(existing>=0)slots[existing]=slots[index]
  slots[index]=act
}
// Keep the settings key reachable even with malformed or older preferences.
function sideButtons(saved,desktop=false){
  const defaults=desktop?['magic','collapse','more']:['wallet','magic','collapse','more']
  const valid=items=>Array.isArray(items)?items.filter(id=>defaults.includes(id)):[]
  return {
    order:[...new Set([...valid(saved?.order),...defaults])],
    hidden:[...new Set(valid(saved?.hidden))].filter(id=>id!=='more')
  }
}
// Prefer the requested size above the pet. Try below and then alongside
// before reducing it, leaving the input, thought dot and action keys clear.
function fitChat(ratio,width,height,dot,above,below,side,availableHeight){
  const up=above/(height+dot),down=below/(height+dot)
  const across=Math.min(side/(width+dot),availableHeight/height)
  const scale=Math.min(ratio,Math.max(.01,up,down,across))
  return {scale,side:scale>up&&scale>down,below:scale>up&&scale<=down}
}
function startFish(host,island){
  if(document.getElementById(mountId)) return
  const touch=!standalonePet&&(island || (!demo && matchMedia('(pointer: coarse)').matches))
  const container=document.createElement('div')
  container.id=mountId
  if(standalonePet)container.setAttribute('data-desktop','')
  if(touch)container.setAttribute('data-touch','')
  const dom=container.attachShadow({mode:'open'})
  const $=id=>dom.getElementById(id)
  const strokeSlider=(id,label)=>'<label class="strokeSlider" title="调节原画余额框、对话和思考气泡的边线">'+
    '<span>'+label+'</span><input id="'+id+'" aria-label="'+label+'" type="range" min="1" max="8" step="0.5">'+
    '<output id="'+id+'Out" for="'+id+'"></output></label>'
  const initialStroke='#272e46'
  const colorRow=id=>'<div class="strokePalette"><label for="'+id+'">气泡边框颜色</label>'+
    '<input type="color" id="'+id+'" title="选择边框和小圆圈的颜色">'+
    '<input class="colorHex" type="text" id="'+id+'Hex" aria-label="十六进制边框颜色" title="输入 6 位颜色值" maxlength="7" spellcheck="false" autocomplete="off">'+
    '<button id="'+id+'Reset" title="恢复原画边框颜色">原色</button></div>'
  const closeBtn='<button class="icon close" aria-label="关闭">×</button>'
  const skins={board:'举牌','ponder-pet':'托腮·无泡',ponder:'托腮·有泡',doll:'鱼娃娃',solid:'纯色',nod:'点头',like:'点赞',yay:'耶',what:'纳尼',catch:'接住你',limit:'限额了',tag:'介绍',stand:'立绘',expert:'专业',xmas:'圣诞'}
  if(standalonePet)delete skins.board
  // Coordinates follow the 1500 × 1000 cutout. Each baseline starts on
  // the rolled left edge and straightens out near the character's sleeve.
  // Paired paths reserve an extra row when the reminder is visible.
  const paths={
    caption:['M485 375 C589 335 671 349 807 309','M335 603 Q412 550 535 536'],
    total:['M348 529 C456 459 583 459 972 382','M359 517 C463 440 568 420 970 371'],
    spent:['M545 516 C673 480 806 484 948 478','M541 490 C671 461 758 450 948 445'],
    rate:['M536 567 C664 531 797 538 948 533','M530 545 C659 515 788 501 948 497'],
    rule:['M550 461 C672 445 786 438 948 430','M550 449 C679 419 815 409 948 403']
  }
  paths.used=paths.spent
  paths.time=paths.rate
  function lettering(box,rows){
    return '<svg class="ink" viewBox="'+box+'" aria-hidden="false">'+rows.map(([id,text,end])=>
      '<defs><path id="'+id+'Arc" d="'+paths[id][0]+'"/></defs>'+
      '<text class="flow"'+(end?' text-anchor="end"':'')+'><textPath startOffset="'+(end?'100%':'0%')+'" href="#'+id+'Arc">'+text+'</textPath></text>'
    ).join('')+'</svg>'
  }
  const sumInk=lettering('300 250 700 280',[
    ['caption','<tspan class="brand">DeepSeek </tspan><tspan id="caption">余额</tspan>'],
    ['total','<tspan id="total">···</tspan>']
  ])
  const usedInk=lettering('400 390 570 165',[
    ['spent','<tspan id="usedLabel"></tspan><tspan class="brief" aria-hidden="true">今日</tspan>'],['used','<tspan id="usedValue"></tspan>',true]
  ])
  const timeInk=lettering('490 480 495 100',[
    ['rate','<tspan id="band"></tspan><tspan id="remain">剩余</tspan>'],
    ['time','<tspan id="clock"></tspan>&#8201;›',true]
  ])
  // WebViews before Chromium 105 can size the card but lack container units.
  // Measure its untransformed width before fitting text, including in previews.
  const needUnit=!CSS.supports('width','1cqw')
  const needMotion=!CSS.supports('translate','1px')
  const needParent=!CSS.supports('selector(:has(*))')
  function paperUnit(){
    if(!needUnit)return
    const frame=$('think'),unit=parseFloat(getComputedStyle(frame).width)/100
    if(unit>0&&frame.style.getPropertyValue('--xy-cqw')!==unit+'px')
      frame.style.setProperty('--xy-cqw',unit+'px')
  }
  let sheet=styles
  if(needUnit)sheet=sheet.replace(/(\d*\.?\d+)cqw\b/g,'calc(var(--xy-cqw,2.5px) * $1)')
  if(!CSS.supports('mask','url(#m) center/100% 100% no-repeat'))
    sheet=sheet.replace(/(^|[;{\s])mask:/g,'$1-webkit-mask:')
  if(needParent)sheet=sheet.replaceAll(':has(#emote:not([hidden]))','.withArt')
    .replaceAll(':has(#emote)','').replaceAll('.nested:has(>#think[data-shape=tide])','.nested')
  if(needMotion)sheet+='.immersed:not(.mini) canvas{transform:scale(.68)}'+
    '#pet.immersed.mirror:not(.mini) canvas{transform:scaleX(-1) scale(.68)}'+
    '#pet.immersed #hit{transform:scale(.68)}#sizer #think{transform:scale(var(--preview-scale,1))}'+
    '#think[data-paper=clear]>.balloon::after{transform:translateX(-50%)}'+
    '#panel.below #think[data-paper=clear]>.balloon::after{transform:translateX(-50%) scaleY(-1)}'+
    '#panel.tailRight #think:not([data-paper=clear],[data-paper=thought-frame])>.balloon{transform:scaleX(-1)}'+
    '#panel.tailRight.below #think:not([data-paper=clear],[data-paper=thought-frame])>.balloon{transform:scale(-1)}'
  dom.innerHTML='<style>'+sheet+'</style>'+
    '<div id="sea">'+
      '<div id="winter" hidden aria-hidden="true"><canvas id="winterSnow" hidden></canvas><div id="winterCap" hidden></div><div id="winterFrost" hidden><i></i><i></i></div></div>'+
      '<img id="composerPeek" hidden alt="" aria-hidden="true" draggable="false">'+
      '<div id="dive" hidden><div class="portrait"><canvas width="96" height="120"></canvas><img alt="" hidden src="'+layers.head1+'"></div><span></span><img id="diveEmoji" hidden alt=""><small></small></div>'+
      '<div id="pet"><canvas width="480" height="600"></canvas>'+
        '<button id="hit" aria-label="小鱼机，轻点互动，按住拖动"></button>'+
        '<div id="dock"><button id="wallet" title="查看余额和今日用量" aria-label="查看余额">¥</button>'+
        '<button id="magic" title="快捷动作" aria-label="快捷动作">✦</button>'+
        '<button id="collapse" title="收起为头像" aria-label="收起为头像"><img id="dockAvatar" alt="" draggable="false"></button>'+
        '<button id="more" aria-label="小鱼机设置" title="小鱼机设置"><i></i><i></i><i></i></button></div></div>'+
      '<div id="panel" hidden>'+
        '<section id="think" aria-label="DeepSeek 账户余额">'+
          '<i class="balloon" aria-hidden="true"><i class="rim"></i><i class="dot"></i></i><img class="outline" alt="" draggable="false" src="'+layers.tide+'">'+
          '<div id="reading">'+
            '<div id="sum" role="button" tabindex="0" aria-live="polite">'+sumInk+
              '<svg class="ink fold" viewBox="300 250 700 280" aria-hidden="true"><path id="ruleArc" d="'+paths.rule[0]+'"/></svg></div>'+
            '<div id="spent">'+usedInk+'</div>'+
            '<button id="rate" title="展开峰谷单价">'+timeInk+'</button>'+
            '<div id="low" hidden><span id="notice" role="status"></span><button id="later" title="30 分钟后提醒" aria-label="30 分钟后提醒">稍后提醒</button>'+
              '<a id="topUp" href="https://platform.deepseek.com/top_up" target="_blank" rel="noopener noreferrer">去充值 ↗</a></div>'+
          '</div></section>'+
        '<section id="quick" class="sheet" aria-label="快捷动作" hidden><header><span id="quickTitle">来玩吧</span>'+
          '<button id="editQuick" class="link" aria-label="编辑快捷动作">编辑</button>'+closeBtn+'</header>'+
          '<div id="favorites" role="group" aria-label="快捷动作栏"></div>'+
          '<div id="quickEditor" hidden><div id="quickHint" class="caption" aria-live="polite"></div>'+
            '<div id="quickChoices" role="group" aria-label="可选动作"></div>'+
            '<div class="actions"><button id="resetQuick" class="link">恢复默认</button><button id="cancelQuick" class="action">取消</button><button id="finishQuick" class="action primary">完成</button></div></div>'+
          '<div id="shortcuts"><button id="pin"></button><button id="allActs">全部动作 ›</button></div></section>'+
        '<section id="price" class="sheet" hidden><header><button id="back" class="icon" aria-label="返回余额">‹</button>'+
          '<span>峰谷单价</span>'+closeBtn+'</header><div id="next"></div>'+
          '<div class="caption">人民币 / 百万 tokens</div>'+
          '<table><thead><tr><th>模型</th><th>时段</th><th>命中</th><th>未命中</th><th>输出</th></tr></thead><tbody></tbody></table>'+
          '<div class="caption">命中与未命中均指输入缓存。北京时间工作日 09–12 时、14–18 时为峰价，周末和法定节假日全天谷价。</div></section>'+
        '<section id="prefs" class="sheet" hidden><div id="prefBar"><header><span>小鱼机</span><div class="credit">设定来源 <strong>未腐化 UNROT</strong></div>'+closeBtn+'</header>'+
          '<nav id="prefNav" aria-label="设置分组"><button aria-controls="sizes">大小</button><button aria-controls="looks">外观</button><button aria-controls="behaviors">互动</button><button aria-controls="alerts">提醒与更新</button></nav></div>'+
          '<div id="sizes" class="prefGroup">'+
          '<div class="switch" role="group" aria-label="切换形象"><button id="twoD" aria-pressed="true">2D 原画</button><button id="threeD" aria-pressed="false">3D 模型</button><button id="staticD" aria-pressed="false">静图</button></div>'+
          '<div id="desktopPrefs" hidden><label><span>独立桌宠</span><input type="checkbox" id="desktopToggle"></label><div id="desktopInfo" class="caption" role="status"></div></div>'+
          '<div id="loadHint" role="status" hidden></div>'+
          '<label><span>桌宠大小</span><input id="size" type="range" min="65" max="155" step="5"><output id="zoom"></output></label>'+
          '<label><span>余额框大小</span><input id="cardSize" type="range" min="0" title="0% 隐藏余额框，可用方向键微调" max="160" step="1"><output id="cardZoom"></output></label>'+
          '<label id="pinRow"><span>余额框常驻</span><input id="walletPinned" type="checkbox" aria-describedby="pinHelp"></label>'+
          '<div class="caption" id="pinHelp" hidden>关闭设置后一直显示。点金额或侧边 ¥ 可取消常驻。</div>'+
          '<label><span>对话气泡大小</span><input id="chatSize" type="range" min="0" max="160" step="1"><output id="chatZoom"></output></label>'+
          '<label id="syncRow"><span>对话气泡与余额框同步缩放</span><input id="syncChat" type="checkbox"></label>'+
          '<label id="thoughtScale"><span>思考气泡大小</span><input id="thoughtSize" type="range" min="70" max="150" step="5"><output id="thoughtZoom" for="thoughtSize"></output></label>'+
          '<label id="bounceRow"><span>静图回弹幅度</span><input id="spring" type="range" min="0" max="200" step="5"><output id="springValue"></output></label>'+
          '<div class="actions"><button class="action" id="testChat">预览对话</button><button class="action" id="viewWallet">预览余额框</button>'+
            (standalonePet?'<button class="action" id="desktopQuit">退出桌宠</button>':'')+'</div></div>'+
          '<div id="looks" class="prefGroup"><h3>桌宠与头像</h3>'+
          '<div class="actions"><button id="wardrobe" class="action">更换静图</button><button id="avatarPicker" class="action">更换头像</button></div>'+
          '<div class="actions"><button class="action" id="mini"><img id="miniPreview" width="21" height="21" alt="" draggable="false">收起为头像</button><button class="action" id="home">回到右下角</button></div>'+
          '<div id="winterPrefs"><h3 class="part">输入框装饰</h3>'+
          '<label id="peekRow"><img width="26" height="26" alt="" draggable="false"><span>圣诞小鱼机趴在输入框上</span><input type="checkbox" id="christmasPeek"></label>'+
          '<label id="dragPeekRow"><span>沿框左右拖动头像</span><input type="checkbox" id="christmasDrag"></label>'+
          '<label id="flipPeekRow"><span>头像左右自动翻转</span><input type="checkbox" id="christmasFlip"></label>'+
          '<label><span>冬日雪景（飘雪、积雪、冰霜）</span><input type="checkbox" id="winterScene"></label></div>'+
          '<h3 class="part">气泡与文字</h3>'+
          '<div class="actions"><button class="action" id="placement" aria-label="余额框样式与位置" aria-describedby="frameName">余额框样式与位置<span id="frameName"></span></button></div>'+
          '<div class="actions"><button id="pickThinking" class="action">思考栏配图</button><button id="editFont" class="action">自定义字体</button></div>'+
          strokeSlider('strokeWidth','气泡边框粗细')+colorRow('strokeColor')+
          '<div id="framePrefs"><h3 class="part">动画与性能</h3><label><span>桌宠帧率</span><select id="frameRate" aria-describedby="frameStats frameHint">'+
            '<option value="30">30 帧/秒</option><option value="60" selected>60 帧/秒（默认）</option>'+
            '<option value="120">120 帧/秒</option><option value="screen">跟随屏幕刷新率</option></select></label>'+
            '<div id="frameStats" class="caption"></div><div id="frameHint" class="caption" hidden>系统已减少动态效果，帧率仍按所选档位。</div></div>'+
          '<input type="file" accept=".vrm" id="modelFile" hidden>'+
          '<button class="action" id="chooseModel" hidden>选择小鱼机的 .vrm 文件</button>'+
          '<button class="action" id="forgetModel" hidden>移除本机保存的 3D 副本</button>'+
          '<div id="perfOpts"><label><span>3D 流畅优先</span><input id="fast" type="checkbox"></label><div class="caption">显示 3D 时减轻壁纸和玻璃模糊，关闭即可恢复。</div></div>'+
          '</div>'+
          '<div id="behaviors" class="prefGroup"><h3>按钮与互动</h3>'+
          '<div class="actions"><button id="editDock" class="action">侧边快捷按钮<span>显示与排序 ›</span></button></div>'+
          '<div class="actions"><button class="action" id="customQuick">编辑快捷动作</button><button id="playroom" class="action">动作与台词预览</button></div>'+
          '<div class="actions"><button id="gestures" class="action">点击与手势</button><button id="editPhrases" class="action">编辑台词</button></div>'+
          '<button class="action danceLink" id="dancePrefs" hidden>3D 舞蹈 · 导入与管理</button>'+
          '<label id="tapRow"><span>左键单击直接看余额</span><input id="tapBalance" type="checkbox"></label>'+
          '<h3 class="part">移动与停靠</h3>'+
          '<label id="railRow" hidden><span>静图松手后贴边</span><input id="rail" type="checkbox"></label>'+
          '<label id="flipRow" hidden><span>静图换边自动翻转</span><input id="flip" type="checkbox"></label>'+
          '<label><span>靠近边缘时吸附</span><input id="snap" type="checkbox"></label>'+
          '<label><span>自主活动</span><input id="autowalk" type="checkbox"></label>'+
          '<div id="walkHelp" class="caption"></div>'+
          '<div id="walkPrefs" hidden>'+
            '<div class="walkRow"><label for="walkMode">散步路线</label>'+
              '<select id="walkMode" aria-describedby="routeHelp">'+
                '<option value="free">自由散步</option><option value="zone">限定区域</option>'+
                '<option value="cross">直达对面</option><option value="pause">中途小停</option>'+
                '<option value="tunnel">穿隧道</option></select>'+
              '<button id="tryWalk" class="link">试走</button></div>'+
            '<div id="routeHelp" class="caption"></div>'+
            '<div id="walkZone" hidden>'+
              '<div id="walkTrack" aria-hidden="true"><i></i></div>'+
              '<label><span>左边界</span><input type="range" min="0" max="99" id="walkStart"><output for="walkStart" id="walkStartOut"></output></label>'+
              '<label><span>右边界</span><input type="range" min="1" max="100" id="walkEnd"><output for="walkEnd" id="walkEndOut"></output></label>'+
              '<div id="zoneHint" class="caption"></div></div>'+
            '<label hidden><span>中途停留</span><select id="pauseTime"><option value="1">1 秒</option><option value="2">2 秒</option><option value="3">3 秒</option><option value="5">5 秒</option></select></label>'+
            '<label><span>仅空闲时散步</span><input type="checkbox" id="idleWalk" aria-describedby="idleHelp"></label>'+
            '<div id="idlePrefs" hidden><label><span>空闲多久再走</span><select id="idleDelay"><option value="10">10 秒</option><option value="30">30 秒</option><option value="60">1 分钟</option></select></label>'+
            '<div id="idleHelp" class="caption"></div></div>'+
          '</div>'+
          '<label><span>沉浸模式</span><input id="immersion" type="checkbox" aria-describedby="immersionHelp"></label>'+
          '<div id="immersionHelp" class="caption">空闲 1 分钟后缩小、变淡。鼠标靠近时恢复。</div>'+
          '<label><span>鼠标避让</span><input id="mouseAvoid" type="checkbox" aria-describedby="avoidHelp"></label>'+
          '<div id="avoidHelp" class="caption">靠近时桌宠变淡，可直接点选下方内容。移到侧边「···」或按住 Alt 就能唤回。</div>'+
          '<h3 class="part">对话与表情</h3>'+
          '<label id="typeRow"><span>连续输入时轻轻回应</span><input id="typing" type="checkbox"></label>'+
          '<label><span>互动时说话</span><input id="chatty" type="checkbox"></label>'+
          '<label><span>偶尔主动说话</span><input id="idleChat" type="checkbox"></label>'+
          '<label><span>台词末尾配图</span><input id="stickers" type="checkbox"></label>'+
          '<div class="part" id="symbolPrefs"><label><span>3D 自动表情</span><input id="symbols" type="checkbox"></label>'+
          '<div class="caption">思考时转圈，余额提醒时冒出感叹号，完成时戴眼镜。</div>'+
          '<div id="matchOptions"><label><span>按回答内容换表情</span><input id="replyMood" type="checkbox"></label>'+
          '<div class="caption">仅在 3D 模式下，本地匹配本轮最终回答的关键词。不保存、不上传。</div></div></div></div>'+
          '<div id="alerts" class="prefGroup">'+
          '<div id="updatePrefs"><div class="versionRow"><h3>小鱼机 '+buildVersion+'</h3><button class="action" id="checkUpdate">检查更新</button></div>'+
          '<label><span>自动检查更新</span><input id="autoUpdate" type="checkbox" aria-describedby="updateInfo"></label>'+
          '<label><span>全自动更新</span><input id="autoInstall" type="checkbox" aria-describedby="autoInstallHelp"></label>'+
          '<div class="caption" id="autoInstallHelp">全自动模式会等任务结束再下载安装。保留设置，Git 安装会转为本地包。</div>'+
          '<div class="caption" id="updateInfo" role="status"></div>'+
          '<div class="versionRow" id="newsRow"><label for="showNews">更新消息推送</label>'+
          '<button class="link" id="readNews">查看本次更新</button><input id="showNews" type="checkbox" aria-describedby="newsHelp"></div>'+
          '<div class="caption" id="newsHelp">关闭后不再弹出新版提醒和更新说明。自动检查和安装设置不变。</div></div><h3>提醒与声音</h3>'+
          '<div class="actions"><button id="soundSettings" class="action">音效与铃声</button><button id="taskPrompt" class="action">任务完成提示</button></div>'+
          '<label><span>低余额提醒</span><input id="alertOn" type="checkbox"></label>'+
          '<div id="alertPrefs"><label><span>余额不高于</span><input id="threshold" type="number" min="0" max="99999" step=".01" aria-label="低余额提醒金额">元</label>'+
          '<div class="caption">每 30 分钟提醒一次，降到 1 元和耗尽时会提前提醒。</div></div>'+
          '<label><span>峰谷价切换提醒</span><input id="priceAlert" type="checkbox" aria-controls="pricePrefs"></label>'+
          '<div id="pricePrefs" hidden><div class="versionRow"><label for="priceSticker">提醒配表情</label>'+
            '<button class="link" id="tryPrice">预览提醒</button><input id="priceSticker" type="checkbox"></div>'+
            '<button class="action" id="rateFaceSettings">更换提醒表情<span></span>›</button>'+
            '<div class="caption">按北京时间在挂件内提醒，休眠后不补发。</div></div>'+
          '<h3 id="thoughtHeading" class="part">思考状态</h3>'+
          '<label><span>桌宠播放思考动作</span><input id="thinkPet" type="checkbox"></label>'+
          '<label><span>在思考栏显示小鱼机</span><input id="styleThink" type="checkbox"></label>'+
          '<label id="thinkStickerRow"><span>思考时冒出表情气泡</span><input id="thinkSticker" type="checkbox" aria-describedby="thoughtHelp"></label>'+
          '<div class="caption" id="thoughtHelp">2D、3D 的托腮气泡会陪到回复结束。托腮静图自带的字泡随人物缩放。</div></div>'+
          '<div class="caption">靠近我，点 ¥ 看余额，点 ✦ 选动作。按住可以把我提起来。</div></section>'+
        '<section id="whatsNew" class="sheet" hidden aria-labelledby="newsTitle">'+
          '<header><img alt="" width="42" height="38" id="newsArt">'+
            '<span id="newsTitle">本次更新<small>小鱼机 '+buildVersion+'</small></span>'+
            '<button id="jumpRecap" aria-controls="newsBody" hidden>近两天回顾 ↓</button>'+closeBtn+'</header>'+
          '<div id="newsBody" tabindex="0" role="region" aria-label="更新内容"><ul id="newsItems"></ul></div>'+
          '<div class="actions"><button id="muteNews" class="action">以后不再推送</button>'+
          '<button id="dismissNews" class="action primary">知道了</button></div></section>'+
        '<section id="upgrade" class="sheet" hidden aria-labelledby="upgradeTitle">'+
          '<header><span id="upgradeTitle">小鱼机更新</span>'+closeBtn+'</header>'+
          '<div id="releaseLine"><img alt="" id="upgradeArt"><div><strong id="upgradeVersion"></strong>'+
          '<div id="upgradeMsg" role="status"></div></div></div>'+
          '<div class="actions"><button id="laterUpdate" class="action">稍后</button>'+
          '<button id="installUpdate" class="action primary">立即更新</button>'+
          '<a id="getUpdate" class="action primary" target="_blank" rel="noopener noreferrer" hidden>下载新版</a></div></section>'+
        '<section id="dockPrefs" class="sheet" hidden aria-labelledby="dockTitle"><header><button class="icon" id="dockBack" aria-label="返回设置">‹</button><span id="dockTitle">侧边快捷按钮</span>'+closeBtn+'</header>'+
          '<div class="caption" id="dockHint"></div><div id="dockRows"></div>'+
          '<div class="actions"><button id="resetDock" class="action">恢复默认</button><button id="dockDone" class="action primary">完成</button></div></section>'+
        '<section id="art" class="sheet" hidden><header><button class="icon" id="artBack" aria-label="返回设置">‹</button><span>小鱼机图册</span>'+closeBtn+'</header>'+
          '<div class="switch" id="artTabs"><button data-kind="skin">静图</button><button data-kind="miniIcon">收起时头像</button><button data-kind="thinkArt">思考栏</button></div>'+
          '<div id="artGrid"></div><div class="caption" id="artTip"></div>'+
          '<div id="fileTools" hidden><input hidden type="file" id="artFile" accept="image/png,image/jpeg,image/webp,image/gif">'+
          '<div class="actions"><button class="action" id="uploadPic">选择本机图片</button><button class="action" id="clearPic">移除自选图</button></div></div>'+
          '<button class="action wide" id="applyArt">完成</button></section>'+
        '<section id="position" class="sheet" hidden><header><button class="icon" id="posBack" aria-label="返回设置">‹</button><span>余额框样式与位置</span>'+closeBtn+'</header>'+
          '<div class="switch" id="frames"><button data-shape="bubble">气泡</button><button data-shape="tide">鱼尾环抱</button></div>'+
          '<div id="papers" role="group" aria-label="气泡样式" hidden></div>'+
          '<button id="faceSettings" class="action" hidden>余额表情<span></span>›</button>'+
          '<label id="boardHint" hidden><span>举牌时点 ¥ 放大原牌</span><input type="checkbox" id="zoomSign"></label>'+
          '<label><span>余额框大小</span><input type="range" id="scaleCard" min="0" title="0% 隐藏余额框，可用方向键微调" max="160" step="1"><output id="scaleOut"></output></label>'+
          strokeSlider('strokeAdjust','边框粗细')+colorRow('strokeTint')+
          '<label><span>左右位置</span><input type="range" id="cardX"><output id="outX"></output></label>'+
          '<label><span>上下位置</span><input type="range" id="cardY"><output id="outY"></output></label>'+
          '<div class="caption">'+(touch?'长按余额框可拖动。调到 0% 可隐藏，重置位置后会跟随小鱼机。':'拖动余额框可换位置。用方向键或滚轮微调大小，调到 0% 可隐藏。')+'</div>'+
          '<div class="actions"><button class="action" id="zero">重置余额框位置</button><button class="action primary" id="peek">预览余额框</button></div></section>'+
        '<section id="faces" class="sheet" hidden><header><button class="icon" id="faceBack" aria-label="返回余额框">‹</button><span id="faceTitle">余额表情</span>'+closeBtn+'</header>'+
          '<div class="switch" id="faceTabs" role="group" aria-label="余额状态"></div><div class="caption" id="faceInfo" role="status"></div>'+
          '<div id="faceGrid"></div><input type="file" id="faceFile" hidden accept="image/png,image/jpeg,image/webp,image/gif">'+
          '<div class="actions"><button class="action" id="facePick">本机图片</button><button class="action" id="faceRemove">移除自选图</button><button class="action" id="faceReset">用默认图</button></div>'+
          '<div class="caption" id="faceHelp"></div>'+
          '<button class="action primary wide" id="faceDone">完成</button></section>'+
        '<section id="sound" class="sheet" hidden><header><button class="icon" id="soundBack" aria-label="返回设置">‹</button><span>音效与铃声</span>'+closeBtn+'</header></section>'+
        '<section id="bind" class="sheet" hidden><header><button class="icon" id="settingsBack" aria-label="返回设置">‹</button><span>点击与手势</span>'+closeBtn+'</header>'+
          '<div class="caption">轻点可按部位回应。摸头时无需按键，只要在头顶来回移动鼠标。</div>'+
          '<div id="mapping"></div><button id="resetBinds" class="action">恢复默认手势</button></section>'+
        '<section id="dances" class="sheet" hidden aria-labelledby="danceTitle">'+
          '<header><button id="danceBack" class="icon" aria-label="返回">‹</button><span id="danceTitle">3D 舞蹈</span>'+closeBtn+'</header>'+
          '<label for="danceChoice">「跳个舞」播放的动作</label>'+
          '<select id="danceChoice"></select>'+
          '<div class="caption" id="danceInfo" role="status"></div>'+
          '<input id="danceFile" type="file" hidden accept=".vrma,.vmd,application/octet-stream,model/gltf-binary">'+
          '<div class="actions"><button class="action" id="danceImport">导入舞蹈</button>'+
            '<button class="action primary" id="danceTry">试跳一次</button><button class="action" id="danceRemove" hidden>移除</button></div>'+
          '<div class="caption">选择本机 .vrma 或 .vmd 文件，单个不超过 12 MB、10 分钟。只播放身体旋转，原地跳舞，不含音乐。</div>'+
          '<div class="caption">可保存多支舞。要循环播放，在「动作与台词预览」开启「保持选中的动作」，再点「跳个舞」。</div></section>'+
        '<section id="play" class="sheet" hidden><header><button class="icon" id="toPrefs" aria-label="返回设置">‹</button><span>动作与台词预览</span>'+closeBtn+'</header>'+
          '<button class="action danceLink" id="danceManage" hidden>3D 舞蹈 · 导入与管理</button>'+
          '<label id="lockRow"><span>保持选中的动作</span><input type="checkbox" id="keep"></label><div class="caption" id="lockInfo"></div>'+
          '<div id="tryActs"></div><div class="switch" id="tabs"><button data-cat="lines">点击 10</button><button data-cat="idleLines">闲聊 9</button><button data-cat="patLines">摸头 6</button></div>'+
          '<div id="quotes"></div><div class="caption">点一句就能预览 · 原台词由 DeepSeek 创作</div></section>'+
      '</div><div id="note" aria-live="polite" hidden><div class="puff"><i class="rim" aria-hidden="true"></i><i class="dot" aria-hidden="true"></i><img id="emote" hidden alt=""><span id="measure"></span><span id="spoken"></span></div></div>'+
      '<div id="priceNotice" role="status" aria-atomic="true" hidden><img id="priceFace" hidden alt=""><span></span></div></div>'
  const pet=$('pet'), hit=$('hit'), panel=$('panel'), note=$('note'),strip=$('dive')
  setupSettingsIcons($)
  const initialPose=new Image()
  initialPose.src=layers['mini-frame']
  const sizer=document.createElement('div')
  sizer.id='sizer';sizer.inert=true;sizer.hidden=true
  const positionPet=document.createElement('canvas')
  positionPet.hidden=true;sizer.append(positionPet)
  $('sea').append(sizer)
  let sizeTimer=0
  const limit=(v,l,r)=>Math.max(l,Math.min(r,v))
  const key=demo?'xyj-sample-1':'xyj-settings-1'
  const defaults={single:standalonePet?'talk':'balance',double:'dance',hold:'stretch',right:'quick',rub:'pat'}
  const cfg={x:1,y:1,size:100,cardSize:82,typing:false,typingV2:true,chatty:true,snap:true,mini:false,three:false,board:false,beep:true,volume:46,doneSound:true,lowSound:false,styleThink:true,thinkPet:true,fast:true,autowalk:true,alertOn:true,threshold:5,...defaults}
  Object.assign(cfg,{paper:'thought-frame',rail:true,flip:true,previousTap:'zone',symbols:true,replyMood:false,fontChoice:'',phraseEdits:{},donePopup:'both',skin:'board',miniIcon:'head1',thinkArt:'model',spring:100,shape:'bubble',keep:false,idleChat:true,stickers:true,
    walkMode:'free',walkStart:0,walkEnd:0,pauseTime:2,idleWalk:false,idleDelay:30,snap3D:false,mouseAvoid:false,
    walletPinned:false,priceAlert:false,priceSticker:true,walletArtV2:false,christmasPeek:false,
    christmasDrag:false,christmasX:.76,christmasFlip:false,winterScene:false,
    frameRate:60,faces:{},quickSlots:{},syncChat:true,chatSize:100,autoUpdate:true,autoInstall:false,updateLater:0,tideX:0,tideY:0,bubbleX:0,bubbleY:0,boardX:0,boardY:0,
    bubble67:true,strokeWidth:3,strokeColor:initialStroke,zoomSign:false,immersion:false,thinkSticker:true,thoughtSize:100,signTap:'talk',previousSignTap:'talk',squeezeVolume:-1,finishVolume:-1,lowVolume:-1})
  if(demo) Object.assign(cfg,{x:innerWidth>650 ? .88 : .63,y:.81,size:120,shape:'bubble',cardSize:82})
  if(touch) Object.assign(cfg,{size:75,cardSize:70})
  cfg.sideButtons={}
  try {
    const saved=demo ? null : JSON.parse(localStorage.getItem(key))
    for(const k of Object.keys(cfg)) if(typeof cfg[k]===typeof saved?.[k]) cfg[k]=saved[k]
    if(typeof saved?.winterScene!=='boolean')
      cfg.winterScene=['composerSnow','composerCap','composerFrost'].some(k=>saved?.[k]===true)
    cfg.frameRate=normalizeFrameRate(saved?.frameRate)
    if(saved&&!saved.bubble67){
      if(saved.skin==='ponder')cfg.skin='ponder-pet'
      if(!saved.paper||saved.paper==='clear'){cfg.shape='bubble';cfg.paper='thought-frame'}
      cfg.bubble67=true
    }
    // Earlier installs wrote the old default true on every settings change.
    if(saved?.typingV2!==true){cfg.typing=false;cfg.typingV2=true}
    if(saved?.idleChat===undefined&&saved?.chatty===false)cfg.idleChat=false
    // Hiding the wallet in an older version never muted speech.
    if(saved?.syncChat===undefined&&saved?.cardSize===0)cfg.syncChat=false
  }catch{}
  if(standalonePet)desktopDefaults(cfg,defaults)
  let canvas=pet.querySelector('canvas'),fish=createFish(canvas,layers,{frameRate:cfg.frameRate,touch})
  if(touch)$('perfOpts').querySelector('.caption').textContent='降低 3D 绘制分辨率，减轻手机负担。关闭可恢复原画质。'
  cfg.size=limit(cfg.size,65,155)
  cfg.sideButtons=Object.fromEntries(['2d','3d','static'].map(view=>[view,sideButtons(cfg.sideButtons?.[view],standalonePet)]))
  if(!['free','zone','cross','pause','tunnel'].includes(cfg.walkMode))cfg.walkMode='free'
  cfg.walkStart=limit(Math.round(cfg.walkStart),0,99)
  if(cfg.walkStart||cfg.walkEnd)cfg.walkEnd=limit(Math.round(cfg.walkEnd),cfg.walkStart+1,100)
  if(![1,2,3,5].includes(cfg.pauseTime))cfg.pauseTime=2
  if(![10,30,60].includes(cfg.idleDelay))cfg.idleDelay=30
  cfg.cardSize=limit(Math.round(cfg.cardSize),0,160)
  if(!cfg.cardSize)cfg.walletPinned=false
  cfg.chatSize=limit(Math.round(cfg.chatSize),0,160)
  const chatPercent=()=>cfg.syncChat?cfg.cardSize:cfg.chatSize
  // Keep small type, artwork and the connector in the same coordinate
  // system. Below the reference size, scale the finished card as a unit.
  const referenceSize=55
  const cardScale=()=>Math.min(1,cfg.cardSize/referenceSize)
  if(!Object.hasOwn(skins,cfg.skin))cfg.skin=standalonePet?'nod':'board'
  if(!['head1','solid-icon','doll'].includes(cfg.miniIcon))cfg.miniIcon='head1'
  if(!['model','live2d','local','head1',...Object.keys(skins)].includes(cfg.thinkArt))cfg.thinkArt='model'
  if(cfg.shape!=='tide')cfg.shape='bubble'
  const papers={'thought-frame':'原画',clear:'晴空',night:'夜航',ink:'手绘',cloud:'云朵'}
  if(!Object.hasOwn(papers,cfg.paper))cfg.paper='thought-frame'
  $('sea').style.setProperty('--art-dot','url("'+layers['thought-dot']+'")')
  for(const [key,name] of Object.entries(papers)){
    $('sea').style.setProperty('--art-'+key,'url("'+layers[key]+'")')
    const btn=document.createElement('button'),frame=document.createElement('i')
    frame.className='balloon';frame.setAttribute('aria-hidden','true')
    btn.dataset.paper=key;btn.append(frame,name)
    btn.onclick=()=>{cfg.paper=key;if(signView())cfg.zoomSign=false;save();offsetControls(btn)}
    $('papers').append(btn)
  }
  cfg.spring=limit(cfg.spring,0,200)
  const library=localArtwork(demo)
  let personal='',artTab='skin'
  const taskImage=()=>['model','live2d'].includes(cfg.thinkArt)?'':cfg.thinkArt==='local'?personal:layers[cfg.thinkArt==='ponder-pet'?'ponder-face':cfg.thinkArt]
  cfg.volume=limit(cfg.volume,0,100)
  const sounds=createPetSounds({demo,volume:cfg.volume,recordings})
  cfg.threshold=limit(cfg.threshold,0,99999)
  let reminderStore=null
  try{if(!demo)reminderStore=localStorage}catch{}
  const reminders=createReminders(reminderStore)
  const save=()=>{if(!demo) try{ localStorage.setItem(key,JSON.stringify(cfg)) } catch{}}
  const {update:face,price:priceArt}=walletExpressions({$,cfg,save,show,skins,layers,demo,preview(anchor,mood){
    if(mode!=='faces')return
    if(mood==='peak'||mood==='valley')announcePrice({peak:mood==='peak',known:true},true)
    else sizePreview(anchor,false,'face',mood)
  }})
  let w,h,x,y,mode='',popupTimeout=0,noteTimeout=0,fadeOver=0
  // A persistent balance shares the existing panel and Go's touch rectangle,
  // but doesn't count as an open menu for the pet's other activities.
  const pinned=()=>mode==='think'&&cfg.walletPinned&&!cfg.mini
  const inMenu=()=>!!mode&&!pinned()
  let dragCard=null,skipClick=false
  let pos,awake=performance.now(),sleep=false,prevTap=0,taps=0,holdTimer,patAt=0
  let data=null,fetching=null,lastCheck=0,frame=0,snapMotion=null
  let inputStart=0,lastTyped=-Infinity,lastSignal=-Infinity,editsInRow=0
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let top=standalonePet?0:demo?6:44,bottom=window.innerHeight,park=bottom
  // Keep a transient wallet above the mobile composer, even in landscape.
  // The settings sheet can still use the full keyboard-safe viewport.
  const walletBottom=()=>touch&&park-top>=144?park:bottom
  let composer=null,resizeWatch,dockCount=4,dockHeight=124
  function sizeDock(){
    const gaps=(dockCount-1)*4
    const target=touch?limit(Math.floor((park-top-gaps)/dockCount),24,36):28
    dockHeight=target*dockCount+gaps
    if(touch)container.style.setProperty('--xy-key',target+'px')
  }
  function positionDock(cardTop){
    if(cfg.mini||!Number.isFinite(y))return
    // On a short screen the bottom button can extend past the pet's feet.
    // Reserve it before placing the wallet underneath a small pet.
    const floor=cardTop==null?park:Math.min(park,cardTop-5)
    const maxY=Math.max(top-y,floor-y-dockHeight)
    if(touch)pet.style.setProperty('--dock-y',Math.min(h*.04,maxY)+'px')
    else pet.style.setProperty('--dock-limit',Math.min(h,maxY)+'px')
  }
  const inputCard=()=>document.getElementById('root')?.querySelector('[data-composer-card],[data-composer-seat],[data-composer-input]')||null
  function viewport(){
    bottom=park=window.innerHeight
    if(!touch)return
    const view=window.visualViewport
    const bounds=island?host.getBoundingClientRect():null
    top=Math.max(bounds?bounds.top+4:44,view?.offsetTop||0)
    bottom=Math.min(bottom,bounds?.bottom??bottom,view?view.height+view.offsetTop:bottom)
    if(!island){
      const input=inputCard()
      if(input!==composer){
        if(composer)resizeWatch?.unobserve(composer)
        if(input)resizeWatch?.observe(input)
        composer=input
      }
    }
    const edge=composer?.getBoundingClientRect().top
    park=edge>top+68?Math.min(edge-5,bottom-4):bottom-4
    container.style.setProperty('--xy-room',Math.max(60,bottom-top-10)+'px')
    container.style.setProperty('--xy-wallet-room',Math.max(60,walletBottom()-top-10)+'px')
    sizeDock()
  }
  let using3D=false,board=false, modelData=null,switching=false, disposed=false,thinking=false,tasks=null
  let taskRunning=false,pendingThought=false
  const models=createPetModel({demo})
  const modelButtons=()=>{$('forgetModel').hidden=!models.saved;$('forgetModel').disabled=switching}
  models.ready.then(modelButtons).catch(()=>{})
  const signView=()=>board&&cfg.skin==='board'&&!cfg.mini
  const singleAction=()=>signView()?cfg.signTap:cfg.single
  // Stroke previews temporarily use the original bubble without changing
  // the saved paper, sign mode or the user's regular balance layout.
  const previewingStroke=()=>!sizer.hidden&&sizer.dataset.preview==='stroke'
  // The enlarged sign replaces the pet (including its settings button).
  // Keep the separate wallet usable when the pet is pinned on screen.
  const savedFrame=()=>signView()&&cfg.zoomSign&&!cfg.walletPinned?'board':cfg.shape
  const exampleBubble=()=>previewingStroke()||(!sizer.hidden&&sizer.dataset.preview==='face'&&
    (savedFrame()==='board'||(savedFrame()==='bubble'&&!['thought-frame','clear'].includes(cfg.paper))))
  const frameKind=()=>exampleBubble()?'bubble':savedFrame()
  const activePaper=()=>exampleBubble()?'thought-frame':cfg.paper
  let mx=-1e4,my=-1e4,nearUntil=0,seatY=null,immersed=false
  // Decide from pointer and pet coordinates. Hit testing the faded surface
  // itself would alternate between the pet and the document on every move.
  let avoiding=false,recalled=false,altHeld=false,selecting=false
  function syncAvoidance(){
    if(touch||(!cfg.mouseAvoid&&!avoiding))return
    const dx=mx-x,dy=my-y
    // On small pets the last shortcut may be above or below the canvas.
    // Keep its whole path reachable while moving from the body to the dock.
    const pad=avoiding||recalled?34:12
    const extra=avoiding||recalled?Math.max(0,dockHeight-h):0
    const inside=dx>=-pad&&dx<=w+pad&&dy>=-pad-extra&&dy<=h+pad+extra
    if(inMenu()||cfg.mini||!inside)recalled=false
    const fade=cfg.mouseAvoid&&!cfg.mini&&!inMenu()&&!pos&&!recalled&&!altHeld&&inside
    if(!avoiding&&!fade)return
    if(avoiding!==fade){
      avoiding=fade
      pet.classList.toggle('avoiding',fade)
    }
    pet.classList.toggle('selectThrough',fade&&selecting)
  }
  function recallPet(){
    if(!avoiding||selecting)return
    recalled=true
    syncAvoidance()
    wake();over()
  }
  let lastActivity=performance.now(),stageKey=''
  const walkImmersed=()=>using3D&&cfg.idleWalk&&cfg.autowalk&&!reduced.matches
  // Inspect painted line geometry, without reading, retaining or sending text.
  // Convert each line into the interval where a full pet would overlap it.
  function proseSpans(scope,stage){
    const flow=visibleChat(scope,'[data-chat-flow]')||scope
    const scroll=flow.closest('[data-conversation-scroll]')?.getBoundingClientRect()
    const row=Math.min(y,stage.floor-h)
    const upper=Math.max(top,row,scroll?.height?scroll.top:0)
    const lower=Math.min(row+h,stage.floor,scroll?.height?scroll.bottom:bottom)
    const spans=[]
    const ignored='[hidden],[inert],[aria-hidden="true"],[data-conversation-variant="embedded"],[data-composer-seat],[data-composer-card],[data-composer-input],[data-chat-running],[data-turn-tail],[role="status"],.sr-only,script,style'
    const selector='[data-markdown],[data-message-bubble],[data-text-interaction-source],[data-chat-flow-kind="user"],[data-chat-flow-kind="assistant-step"]'
    const range=document.createRange()
    function add(rect){
      if(rect.top>=lower||rect.bottom<=upper||rect.width<1||rect.height<1)return
      const left=Math.max(stage.left,rect.left),right=Math.min(stage.right,rect.right)
      if(left<right)spans.push([Math.floor(left)-w,Math.ceil(right)])
    }
    function measure(el){
      if(el.matches(ignored))return
      const bounds=el.getBoundingClientRect()
      if(bounds.height&&(bounds.top>=lower||bounds.bottom<=upper))return
      const style=getComputedStyle(el)
      if(style.display==='none'||style.visibility!=='visible'||style.opacity==='0')return
      if(el.matches('img,video,canvas,svg,table,iframe')){add(bounds);return}
      for(const child of el.childNodes){
        if(child.nodeType===1)measure(child)
        else if(child.nodeType===3){
          range.selectNodeContents(child)
          for(const rect of range.getClientRects())add(rect)
        }
      }
    }
    for(const item of flow.querySelectorAll(selector)){
      if(item.closest(ignored)||item.parentElement?.closest(selector))continue
      measure(item)
    }
    spans.sort((a,b)=>a[0]-b[0])
    const merged=[]
    for(const pair of spans){
      const last=merged[merged.length-1]
      if(last&&last[1]>=pair[0])last[1]=Math.max(last[1],pair[1])
      else merged.push(pair)
    }
    return merged
  }
  function visibleChat(parent,selector){
    for(const el of parent.querySelectorAll(selector)){
      if(el.closest('[hidden],[inert],[aria-hidden=true],[data-conversation-variant="embedded"]'))continue
      const r=el.getBoundingClientRect()
      if(r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<bottom&&
         getComputedStyle(el).visibility==='visible')return el
    }
  }
  function walkStage(){
    const stage={left:0,right:innerWidth,floor:park}
    const root=!island&&document.getElementById('root')
    if(!root){
      // A native Go island has no DOM for the chat below it. Reserve a
      // quarter of the available travel on each side for visible walking.
      const travel=innerWidth-w
      if(island&&cfg.walkMode==='tunnel')stage.spans=[[travel*.25,travel*.75]]
      return stage
    }
    const main=visibleChat(root,'[data-conversation-content]')||visibleChat(root,'[data-conversation-session]')
    const bounds=main?.getBoundingClientRect()
    if(bounds&&bounds.width>=w){
      stage.left=Math.max(0,bounds.left);stage.right=Math.min(innerWidth,bounds.right)
    }
    const scope=main||root
    const card=(visibleChat(scope,'[data-composer-card]')||visibleChat(root,'[data-composer-card]')||
      visibleChat(root,'[data-composer-input]'))?.getBoundingClientRect()
    if(card&&card.top>top+h+5)stage.floor=Math.min(park,card.top-5)
    if(cfg.walkMode==='tunnel')stage.spans=proseSpans(scope,stage)
    return stage
  }
  function walkBox(){
    const stage=cfg.walkMode==='free'?null:walkStage()
    if(stage)stageKey=JSON.stringify(stage)
    return {x,y,w,h,limitX:innerWidth-w,stage}
  }
  function passage(route,hidden,opacity){
    pet.classList.toggle('passing',route==='tunnel')
    pet.classList.toggle('inTunnel',hidden)
    if(pet.hasAttribute('inert')!==hidden)pet.toggleAttribute('inert',hidden)
    const value=opacity<1?String(opacity):''
    if(pet.style.opacity!==value)pet.style.opacity=value
    if(route&&!note.hidden&&!note.classList.contains('thought'))quiet()
  }
  const near=()=>performance.now()<nearUntil||(mx>x-w*.13&&mx<x+w*1.13&&my>y-11&&my<y+h+10)
  const life=companion(cfg,{
    three:()=>using3D,hidden:()=>cfg.mini||container.hidden||switching,
    blocked:()=>!!(inMenu()||pos||dragCard||sleep||thinking||board||fish.isDancing?.()||(immersed&&!walkImmersed())),near,
    box:walkBox,passage,idle:()=>performance.now()-lastActivity>=cfg.idleDelay*1000,
    face:left=>pet.classList.toggle('mirror',left),
    pose:(state,phase,pace)=>{
      if(pet.dataset.behavior!==state)pet.dataset.behavior=state
      fish.petPose(state,phase,pace)
    },
    lane:(dest,py,height,width)=>{
      if(cfg.walkMode==='zone')return py
      // Keep a manually chosen height. Step up near the composer on a low route.
      if(seatY==null)seatY=py
      const rect=island?null:inputCard()?.getBoundingClientRect()
      if(rect&&rect.width>150&&rect.top>height+top&&dest+width>rect.left&&dest<rect.right&&seatY+height>rect.top)
        return limit(rect.top-height+1,top,bottom-height)
      return limit(seatY,top,bottom-height)
    },
    move:(nx,ny)=>place(nx,ny,true)
  })
  const hint=(message='',choose=false)=>{
    $('loadHint').textContent=message
    $('loadHint').hidden=!message
    $('chooseModel').hidden=!choose
    if(mode==='prefs')align(panel)
  }
  $('frameRate').value=String(cfg.frameRate)
  $('frameRate').onchange=e=>{
    cfg.frameRate=normalizeFrameRate(e.target.value==='screen'?'screen':Number(e.target.value))
    fish.setFrameRate?.(cfg.frameRate)
    save()
    frameStats()
  }
  function frameStats(){
    $('framePrefs').hidden=board
    $('frameRate').disabled=switching
    if(board)return
    const el=$('frameStats'),hint=$('frameHint')
    const {backend,fps,walk,windowFps,history:h}=fish.stats
    const showWindow=windowFps && (cfg.frameRate==='screen'||windowFps<cfg.frameRate*.95)
    const extra=showWindow?' · 窗口约 '+windowFps+' 帧/秒':walk?' · 行走 '+walk+' 帧/秒':''
    const trailing=touch&&fish.stats.average?' · 近 10 秒 '+fish.stats.average.toFixed(1):extra
    const desc=backend+' · 当前 '+(fps||'…')+' 帧/秒'+trailing
    if(el.textContent!==desc)el.textContent=desc
    const explain=showWindow?'窗口每秒提供约 '+windowFps+' 次绘制机会。':'按最近一秒的实际绘制次数估算。'
    el.title=explain+(h.length?'最近 '+h.length+' 秒行走绘制平均 '+Math.round(h.reduce((a,b)=>a+b,0)/h.length)+' 帧/秒，范围 '+Math.min(...h)+'–'+Math.max(...h):'')
    hint.hidden=!reduced.matches
  }
  // Short-lived stylesheet only. The wallpaper manager's preferences are never edited.
  const light=document.createElement('style')
  light.textContent='.we-layer .we-media{filter:none!important}'+
    'body[data-we-glass-page] :is([data-we-surface-plate],[data-we-shell-backdrop]),body[data-we-glass-page] #root#root,body[data-we-glass-page] #root#root *,body[data-we-glass-page] #root#root *::before,body[data-we-glass-page] #root#root *::after{backdrop-filter:none!important}'
  function tune(){
    const run=cfg.fast&&using3D&&!demo&&!disposed&&!cfg.mini&&!container.hidden&&!document.hidden&&
      !!document.querySelector('.we-layer .we-media,body[data-we-glass-page]')
    if(run&&!light.isConnected)document.head.append(light)
    else if(!run&&light.isConnected)light.remove()
  }
  function refreshAppearance(){
    const avatar=$('miniPreview')
    const sample=$('peekRow').querySelector('img')
    if(mode==='prefs'&&!island&&!sample.hasAttribute('src'))sample.src=layers.xmas
    if(avatar.dataset.icon!==cfg.miniIcon){
      avatar.dataset.icon=cfg.miniIcon
      $('dockAvatar').src=avatar.src=layers[cfg.miniIcon]
    }
    // Show the saved choice even while a border preview is active.
    $('frameName').textContent=({bubble:papers[cfg.paper]+'气泡',tide:'鱼尾环抱',board:'举牌'})[savedFrame()]
  }
  function updateDock(){
    const {order,hidden}=cfg.sideButtons[pet.dataset.view]
    const dock=$('dock')
    order.forEach((key,index)=>{
      const button=$(key)
      button.hidden=hidden.includes(key)
      // The tab order must match the visible layout after sorting.
      if(dock.children[index]!==button)dock.insertBefore(button,dock.children[index])
    })
    dockCount=order.length-hidden.length
    sizeDock()
    positionDock()
  }
  function editDock(){
    const view=pet.dataset.view
    const {order,hidden}=cfg.sideButtons[view]
    const labels={wallet:'查看余额',magic:'快捷动作',collapse:'收起为头像',more:'小鱼机设置'}
    const name=({'2d':'2D 原画','3d':'3D 模型',static:'静图'})[view]
    $('dockHint').textContent=name+' · 勾选显示，箭头排序。各形态单独保存，设置按钮始终保留。'
    const rows=$('dockRows')
    rows.replaceChildren()
    order.forEach((key,index)=>{
      const row=document.createElement('div'),label=document.createElement('label')
      row.dataset.key=key
      const check=document.createElement('input')
      check.type='checkbox';check.checked=!hidden.includes(key);check.disabled=key==='more'
      check.onchange=()=>{
        if(key==='more')return
        const at=hidden.indexOf(key)
        if(check.checked&&at>=0)hidden.splice(at,1)
        if(!check.checked&&at<0)hidden.push(key)
        updateDock();save()
      }
      label.append(check,labels[key]);row.append(label)
      for(const step of [-1,1]){
        const next=index+step,b=document.createElement('button')
        b.disabled=next<0||next>=order.length
        b.textContent=step<0?'↑':'↓'
        b.setAttribute('aria-label',(step<0?'上移':'下移')+labels[key])
        b.onclick=()=>{
          order.splice(index,1);order.splice(next,0,key)
          updateDock();save();editDock()
          const target=rows.children[next].children
          const preferred=target[step<0?1:2]
          const focus=preferred.disabled?target[step<0?2:1]:preferred
          focus.focus({preventScroll:true})
        }
        row.append(b)
      }
      rows.append(row)
    })
  }
  $('editDock').onclick=()=>show('dockPrefs')
  $('dockBack').onclick=$('dockDone').onclick=()=>show('prefs')
  $('resetDock').onclick=()=>{
    cfg.sideButtons[pet.dataset.view]=sideButtons(null,standalonePet)
    updateDock();save();editDock()
  }
  const reflect=()=>{
    frameStats()
    modelButtons()
    tune()
    pet.classList.toggle('vrm',using3D)
    pet.classList.toggle('board',board)
    pet.classList.toggle('sticker',board&&!signView())
    syncBounceRow()
    $('railRow').hidden=!board
    $('flipRow').hidden=!board
    $('typeRow').hidden=board||island||standalonePet
    $('snap').parentElement.hidden=board
    $('snap').checked=using3D?cfg.snap3D:cfg.snap
    $('snap').parentElement.firstElementChild.textContent=using3D?'3D 靠近边缘时吸附':'靠近边缘时吸附'
    $('tapRow').firstElementChild.textContent=(touch?'轻点':'左键单击')+(signView()?'刷新牌面':'直接看余额')
    $('wardrobe').title=board?'当前静图 · '+skins[cfg.skin]:'选择后切换到静图模式'
    refreshAppearance()
    pet.dataset.view=using3D?'3d':board?'static':'2d'
    updateDock()
    if(mode==='dockPrefs')editDock()
    $('editDock').disabled=switching
    $('perfOpts').hidden=!using3D||standalonePet
    $('dancePrefs').hidden=$('danceManage').hidden=!using3D
    $('dancePrefs').disabled=$('danceManage').disabled=switching
    $('symbolPrefs').hidden=!using3D
    $('autowalk').parentElement.hidden=board
    $('walkHelp').textContent=board?((cfg.rail?'按住自由拖动，松手贴到较近的一侧。':'松手后停在原地。')+(signView()?'举牌单击可单独设置，点 ¥ 查看详情。':'')):reduced.matches?'系统已减少动态效果，自主活动暂时停用。':using3D?'会自己散步、坐下休息和歪头。关掉后仍可手动试走。':'会自己歪头和伸懒腰。思考时头顶有泡泡转圈。'
    $('walkPrefs').hidden=!using3D
    if(using3D)walkControls()
    $('twoD').setAttribute('aria-pressed',String(!using3D&&!board))
    $('staticD').setAttribute('aria-pressed',String(board))
    $('threeD').setAttribute('aria-pressed',String(using3D))
    $('staticD').disabled=$('twoD').disabled=$('threeD').disabled=switching
    $('editQuick').disabled=$('customQuick').disabled=switching
    if(demo)document.querySelectorAll('[data-set-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.setView===pet.dataset.view)))
  }
  async function getModel(file){
    return modelData=await models.get(file)
  }
  async function changeView(use3d,file=null,useBoard=false,skin=cfg.skin){
    if(switching||disposed)return
    if(!file&&use3d===using3D&&useBoard===board&&skin===cfg.skin){
      if(!use3d){hint();cfg.three=false;cfg.board=board;save()}
      return
    }
    switching=true;reflect();hint(use3d?'正在加载小鱼机的 3D 模型…':'正在切换原画…')
    let engine
    try{
      if(use3d)await getModel(file)
      const fresh=canvas.cloneNode(false)
      fresh.width=480;fresh.height=600
      const timing={frameRate:cfg.frameRate,touch,fast:cfg.fast}
      engine=use3d?viewer.create(fresh,modelData,timing):useBoard?createBoard(fresh,layers[skin],{get spring(){return cfg.spring},skin,cloud:layers['ponder-cloud']}):createFish(fresh,layers,timing)
      engine.setSymbols?.(cfg.symbols)
      await engine.ready
      if(disposed){engine.destroy();return}
      if(pos)finish({pointerId:pos.id},true)
      const prior=fish
      if(useBoard)life.hold('')
      if(mode==='think')close()
      canvas.replaceWith(fresh)
      canvas=fresh;fish=engine;using3D=use3d;board=useBoard
      life.connect(fish,using3D)
      if(using3D)dances.connect()
      prior.destroy()
      cfg.three=use3d;cfg.board=useBoard;cfg.skin=skin;save()
      fish.setFont?.(typeface.family)
      layout();tick()
      life.reset();pet.classList.toggle('mirror',x+w/2<innerWidth/2)
      wake();if(!thinking)fish.react('happy');hint(use3d&&models.notice||'')
      tasks?.refresh()
      if(demo&&file)close()
    }catch(err){
      engine?.destroy()
      const rendererFailed=!!engine
      if(use3d)modelData=null
      hint(use3d?(rendererFailed?'3D 渲染未启动，请检查 WebGL 2 或硬件加速。':file?'文件不匹配，请选择小鱼机 v0.3 原版 VRM。':'未读到内置模型，请重新安装或选择原版 VRM。'):'原画加载失败，请重试。',use3d&&!rendererFailed)
      if(mode==='art')$('artTip').textContent='图片读取失败，请重试。'
      else if(mode!=='prefs')say([use3d?'3D 暂时不可用，请到设置选择原模型。':'静图读取失败，请重试。'],4000)
    }finally{
      switching=false;reflect();tasks?.sync()
      // A user can open the shortcuts while the previous view is still
      // rendering. Rebuild them only once the new engine is actually ready.
      if(mode==='quick')quick()
      if(mode==='play')actions()
      if(['prefs','art','quick','play'].includes(mode))align(panel)
      restoreWallet()
      offerThought()
    }
  }
  $('twoD').onclick=()=>changeView(false)
  $('staticD').onclick=()=>changeView(false,null,true)
  const pickArt=kind=>{
    artTab=kind
    const grid=$('artGrid'),tip=$('artTip')
    for(const b of $('artTabs').children)b.setAttribute('aria-pressed',String(kind===b.dataset.kind))
    const names=kind==='miniIcon'?{head1:'原头像','solid-icon':'纯色小鱼',doll:'鱼娃娃'}:
      kind==='thinkArt'?{live2d:'2D 思考',model:'3D 联动',head1:'原头像',...(personal?{local:'自选图'}:{}),...skins}:skins
    grid.replaceChildren()
    $('fileTools').hidden=kind!=='thinkArt'
    $('clearPic').disabled=!personal
    tip.textContent=kind==='miniIcon'?'收起后显示选中的头像，点头像就能展开桌宠。':kind==='skin'?(standalonePet?'选图会切换到静图模式。':'选图会切换到静图模式。「托腮·无泡」只在思考时冒字，「托腮·有泡」始终保留原画气泡。'):
      '2D 思考和 3D 联动会随任务播放，不改变主桌宠。也可选静图或 3 MB 内的本机图片。'
    for(const [id,name] of Object.entries(names)){
      const b=document.createElement('button'),img=document.createElement('img')
      b.dataset.art=id;img.draggable=false;img.alt=''
      img.src=id==='local'?personal:layers[id==='model'?'head1':id==='live2d'?'head2':id]
      b.setAttribute('aria-pressed',String(id===cfg[kind]&&(kind!=='skin'||board)))
      b.append(img,name)
      b.onclick=async()=>{
        if(switching)return
        if(kind==='skin')await changeView(false,null,true,id)
        else{
          cfg[kind]=id
          if(kind==='thinkArt'){
            reflectPreviewArt()
            $('styleThink').checked=cfg.styleThink=true;tasks?.refresh()
          }
          save()
        }
        if(artTab===kind)for(const btn of grid.children)btn.setAttribute('aria-pressed',String(btn.dataset.art===cfg[kind]))
      }
      grid.append(b)
    }
    if(mode!=='art')show('art')
    else align(panel)
    $('art').scrollTop=0
  }
  for(const b of $('artTabs').children)b.onclick=()=>pickArt(b.dataset.kind)
  $('artBack').onclick=$('applyArt').onclick=()=>show('prefs')
  $('wardrobe').onclick=()=>pickArt('skin')
  $('avatarPicker').onclick=()=>pickArt('miniIcon')
  $('pickThinking').onclick=()=>pickArt('thinkArt')
  $('uploadPic').onclick=()=>$('artFile').click()
  function reflectPreviewArt(){
    if(!demo)return
    const menu=document.getElementById('demoThink')
    if(!menu)return
    menu.querySelector('[data-extra]')?.remove()
    if(!Array.from(menu.options).some(o=>o.value===cfg.thinkArt)){
      const option=new Option(skins[cfg.thinkArt]||(cfg.thinkArt==='local'?'自选图':'原头像'),cfg.thinkArt)
      option.dataset.extra='';menu.add(option)
    }
    menu.value=cfg.thinkArt
  }
  let edits=0
  library.read().then(value=>{
    if(disposed||edits)return
    personal=value
    if(cfg.thinkArt==='local')tasks?.refresh()
    if(mode==='art'&&artTab==='thinkArt')pickArt(artTab)
  })
  async function selectPic(file){
    edits++
    $('clearPic').disabled=$('uploadPic').disabled=true
    try{
      personal=await library.select(file)
      if(personal){cfg.thinkArt='local';$('styleThink').checked=cfg.styleThink=true}
      else if(cfg.thinkArt==='local')cfg.thinkArt='model'
      reflectPreviewArt()
      save();tasks?.refresh()
      if(mode==='art'&&artTab==='thinkArt')pickArt(artTab)
    }catch(e){$('artTip').textContent=e.message||'无法保存到本机，请重试。'}
    finally{$('clearPic').disabled=!personal;$('uploadPic').disabled=false}
  }
  $('artFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)selectPic(f)}
  $('clearPic').onclick=()=>selectPic(null)
  $('threeD').onclick=()=>changeView(true)
  $('chooseModel').onclick=()=>$('modelFile').click()
  $('forgetModel').onclick=async()=>{
    if(switching)return
    try{
      if(using3D)await changeView(false)
      await models.clear();modelData=null;tasks?.refresh()
      hint('已清除保存的副本，原文件保持不变。')
    }catch{hint('未能移除本机副本，请重试。')}
    modelButtons()
  }
  $('modelFile').onchange=e=>{
    const first=e.target.files[0]
    if(first)changeView(true,first)
    e.target.value=''
  }
  if(demo){
    const funds=document.getElementById('demoAmount')
    if(funds)funds.onchange=async()=>{
      if(switching)return
      await refresh(true);show('think',false)
    }
    document.querySelectorAll('[data-sample]').forEach(b=>b.onclick=async()=>{
      if(switching)return
      const sample=b.dataset.sample
      cfg.shape=sample==='tide'?'tide':'bubble'
      if(Object.hasOwn(papers,sample))cfg.paper=sample
      cfg.zoomSign=false
      show('think')
    })
    document.querySelectorAll('[data-set-view]').forEach(b=>b.onclick=()=>{
      close()
      const view=b.dataset.setView
      changeView(view==='3d',null,view==='static'||!!b.dataset.skin,b.dataset.skin||cfg.skin)
    })
  }
  reflect()
  function setXY(el,l,t){
    el.style.setProperty('--x',Math.round(l)+'px')
    el.style.setProperty('--y',Math.round(t)+'px')
  }
  // Leave room for the connector, including its white centre at 8 px.
  const dotGap=()=>Math.max(18,12+2*cfg.strokeWidth)
  // Fit a second bubble beside a pinned balance. Use the actual rectangles
  // (including a dragged wallet and its dock), not the nominal zoom settings.
  function freeSlot(width,height,notice=false){
    const gap=notice?8:dotGap(),margin=6,edge=walletBottom()-margin
    const boxes=[pet,$('dock'),panel,strip,notice?note:$('priceNotice')]
      .filter(el=>!el.hidden).map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height)
    const anchor=notice&&mode==='think'?panel.getBoundingClientRect():boxes[0]
    if(!anchor)return
    const cx=(anchor.left+anchor.right)/2,cy=(anchor.top+anchor.bottom)/2
    const middle=limit(cx-width/2,margin,innerWidth-width-margin)
    const center=limit(cy-height/2,top,edge-height)
    const spots=[]
    for(const box of [anchor,...boxes]){
      spots.push([middle,box.top-height-gap],[middle,box.bottom+gap],
        [box.right+gap,center],[box.left-width-gap,center])
    }
    for(const [l,t] of spots){
      if(l<margin||l+width>innerWidth-margin||t<top||t+height>edge)continue
      if(boxes.some(r=>l+width>r.left-4&&l<r.right+4&&t+height>r.top-4&&t<r.bottom+4))continue
      return {l,t,side:l>=anchor.right||l+width<=anchor.left,below:t>=anchor.bottom}
    }
  }
  function placePinnedNote(width,height,thought){
    for(const scale of [1,.8,.62]){
      const slot=freeSlot(width*scale,height*scale)
      if(!slot)continue
      const {l,t,side,below}=slot
      note.classList.toggle('side',side)
      note.classList.toggle('below',below&&!side)
      note.classList.toggle('towardLeft',l>x+inset)
      note.style.setProperty('--tail','50%')
      if(thought)note.style.setProperty('--thought-size',width*scale+'px')
      else note.style.setProperty('--say-scale',scale*width/Math.max(1,noteSize[0]))
      setXY(note,l,t)
      return true
    }
    return false
  }
  function alignThought(rowBounds){
    // Fit the whole illustration into one free strip around the pet. On
    // small windows use the side with most room instead of hiding her feet.
    const ratio=1.29,margin=6,gap=dotGap()
    const head=y+(board ? 0 : using3D ? life.state==='sit' ? .185 : .045 : .08)*h
    const maxWidth=Math.round(Math.min(1.22*cfg.thoughtSize,innerWidth*.78,bottom*.39))
    if(pinned()&&placePinnedNote(maxWidth,maxWidth/ratio,true))return
    if(mode==='prefs'){
      // Keep the slider fixed and the preview away from the pointer.
      const box=panel.getBoundingClientRect(),track=$('thoughtSize').getBoundingClientRect()
      const right=innerWidth-box.right>box.left
      const width=Math.min(maxWidth,Math.max(innerWidth-box.right,box.left)-16)
      const beside=width>78
      const size=beside?width:Math.min(maxWidth,Math.max(track.top-top,bottom-track.bottom)*ratio-28)
      note.style.setProperty('--thought-size',size+'px')
      const l=beside?(right?box.right+8:box.left-size-8):track.left+(track.width-size)*.5
      const t=beside?track.top-size/ratio*.5:track.top-top>bottom-track.bottom?track.top-size/ratio-20:track.bottom+18
      note.classList.remove('side','below','towardLeft')
      setXY(note,limit(l,6,innerWidth-size-6),limit(t,top,bottom-size/ratio-6))
      return
    }
    const above=(head-top-gap)*ratio,below=(bottom-margin-y-h-gap)*ratio
    const west=x-margin-gap,east=innerWidth-margin-x-w-gap
    const row=strip.hidden?null:rowBounds||strip.getBoundingClientRect()
    const end=bottom-margin
    // The inline thinking strip can land directly above the pet in a
    // short chat. Keep both visible without moving the pet or chat row.
    const overlaps=(l,t,b)=>row&&l<row.right&&l+maxWidth>row.left&&t<row.bottom+4&&b>row.top-4
    const center=limit(x+(w-maxWidth)/2,margin,innerWidth-maxWidth-margin)
    const ceiling=overlaps(center,head-gap-maxWidth/ratio,head-gap)?row.bottom+4:top
    const floor=overlaps(center,y+h+gap,y+h+gap+maxWidth/ratio)?row.top-4:end
    const aboveClear=Math.min(above,(head-gap-ceiling)*ratio)
    const belowClear=Math.min(below,(floor-y-h-gap)*ratio)
    const desired=Math.min(maxWidth,Math.max(above,below,west,east))
    const clear=Math.max(aboveClear,belowClear,west,east)
    const avoid=clear>=desired*.62
    const width=Math.max(1,Math.floor(avoid?Math.min(desired,clear):desired))
    const height=width/ratio
    let left=limit(x+(w-width)/2,margin,innerWidth-width-margin)
    let upper=head-gap-height
    const toSide=width>(avoid?aboveClear:above)
    const under=toSide&&width<=(avoid?belowClear:below)
    if(under)upper=y+h+gap
    else if(toSide){
      left=west>=east?x-gap-width:x+w+gap
      upper=limit(y+(h-height)*.32,top,end-height)
      if(overlaps(left,upper,upper+height)){
        if(row.bottom+4+height<=end)upper=row.bottom+4
        else if(row.top-4-height>=top)upper=row.top-4-height
      }
    }
    note.classList.toggle('side',toSide&&!under)
    note.classList.toggle('towardLeft',left>x)
    note.classList.toggle('below',under)
    note.style.setProperty('--thought-size',width+'px')
    setXY(note,left,upper)
  }
  function align(el,moving=false){
    if(el.hidden)return
    if(el===note&&note.classList.contains('thought')&&(panel.hidden||mode==='prefs'||pinned()))return alignThought()
    // Keep the input track under the pointer for the entire settings visit.
    // Neither a growing pet nor a side/below breakpoint may relocate it.
    if(el===panel&&['prefs','position','faces'].includes(mode)&&prefsOrigin){
      const {left,upper}=prefsOrigin
      setXY(el,limit(left,6,innerWidth-el.offsetWidth-6),limit(upper,top,bottom-el.offsetHeight-6))
      return
    }
    const kind=mode==='think'?frameKind():''
    if(kind&&el===panel&&!moving)paperUnit()
    const crown=y+h*(board?0:using3D?life.state==='sit'?.17:.038:.09)
    if(mode==='think'&&el===panel&&kind!=='tide'&&!moving){
      flatText()
      fitPaper()
    }
    const factor=kind&&el===panel?cardScale():1
    let pw=el===note&&noteSize?noteSize[0]:el.offsetWidth*factor
    let ph=el===note&&noteSize?noteSize[1]:el.offsetHeight*factor
    const cx=x+w/2
    const sign=cx>innerWidth/2?1:-1
    if(el===note){
      noteSize=[pw,ph]
      // Measure once in layout pixels. Both the connector and the portrait
      // scale with the text; use the visible bounds for edge placement.
      const chat=!note.classList.contains('imageOnly')
      const percent=note.classList.contains('noticeText')?100:chatPercent()
      let ratio=chat?Math.min(percent/100,(innerWidth-12)/Math.max(pw,1),
        Math.max(1,bottom-top-12)/(ph+dotGap())):1
      if(chat&&pinned()&&placePinnedNote(pw*ratio,ph*ratio,false))return
      if(chat&&chatPreview&&mode==='prefs'){
        const box=panel.getBoundingClientRect(),track=chatPreview.getBoundingClientRect()
        const left=box.left>innerWidth-box.right,above=track.top-top>bottom-track.bottom
        const sideRoom=(left?box.left:innerWidth-box.right)-18
        const room=(above?track.top-top:bottom-track.bottom)-20
        const side=sideRoom>=pw*ratio||sideRoom/pw>room/(ph+dotGap())
        ratio=Math.min(ratio,Math.max(.05,side?sideRoom/pw:room/(ph+dotGap())))
        const w=pw*ratio,h=ph*ratio
        const l=side?(left?box.left-w-10:box.right+10):(innerWidth-w)/2
        const t=side?track.top-h*.5:above?track.top-h-dotGap()*ratio-10:track.bottom+10
        note.classList.remove('side','below','towardLeft')
        note.style.setProperty('--say-scale',ratio)
        note.style.setProperty('--tail','50%')
        setXY(note,limit(l,6,innerWidth-w-6),limit(t,top,bottom-h-dotGap()*ratio))
        return
      }
      const edge=y+(board ? 0 : using3D ? life.state==='sit' ? .185 : .045 : .08)*h
      const end=park-6
      const space=sign>0?x:innerWidth-x-w
      const fit=chat&&panel.hidden&&fitChat(ratio,Math.max(pw,1),Math.max(ph,1),dotGap(),
        edge-top,end-y-h,space-46,end-top)
      if(fit)ratio=fit.scale
      if(chat)note.style.setProperty('--say-scale',ratio)
      pw*=ratio;ph*=ratio
      const gap=dotGap()*ratio
      let left=limit(cx-pw/2,6,innerWidth-pw-6),up=edge-ph-gap,side=false,under=false
      if(fit){
        if(fit.side){
          side=true
          left=sign>0?x-40-gap-pw:x+w+40+gap
          up=y+(h-ph)*.36
        }else if(fit.below){up=y+h+gap;under=true}
      }else if(!panel.hidden&&panel.classList.contains('below')&&up>=top){
        // Above the head when the balance is displayed underneath.
      }else if(!panel.hidden&&!panel.classList.contains('side')){
        const c=sign>0?x-pw+2:x+w-2
        if(c>6&&c+pw<=innerWidth-6){left=c;up=y+h*.29;side=true}
        else if(panel.offsetHeight*(kind?cardScale():1)+ph+top+20<y){
          up=y-panel.offsetHeight*(kind?cardScale():1)-ph-36
        }else if(y+h+ph+gap+4<bottom){up=y+h+gap;under=true}
        else {up=y+.61*h;side=true}
      }
      if(!fit&&up<top){up=y+h+gap;under=true}
      if(!panel.hidden&&panel.classList.contains('side')&&innerWidth<pw+w+26){
        up=top+6
      }
      el.classList.toggle('side',side)
      el.classList.toggle('below',under)
      el.classList.toggle('towardLeft',sign<0)
      el.style.setProperty('--tail',limit((cx-left)/Math.max(.01,ratio),17,noteSize[0]-17)+'px')
      setXY(el,left,limit(up,top,(fit?end:bottom-6)-ph))
      return
    }
    const preview=dragCard?.kind===kind?dragCard.offset:null
    let {l,t,below,side,left,upper,shift}=frameBox(kind,pw,ph,factor,preview)
    if(pinned())positionDock(!side&&t>=y+h*.65?t:undefined)
    if(kind){
      baseLeft=left;baseTop=upper
      nest(shift)
    }
    if(mode==='dockPrefs'){
      // Reserve the full stack so toggling a row never moves the editor.
      const stack=touch?156:124
      const above=Math.min(y,park-stack)-ph-8
      const under=Math.min(park,Math.max(y+h,y+h*.2+stack))+8
      if(above>=top)t=above
      else if(under+ph<=bottom-6)t=under
      else if(side)l=limit(l-sign*36,6,innerWidth-pw-6)
    }
    if(mode==='position')t=Math.min(t,Math.max(top,bottom-600))
    if(['prefs','position','faces'].includes(mode))prefsOrigin={left:l,upper:t}
    el.classList.toggle('boardLeft',kind==='board'&&cfg.flip&&(cfg.boardX?l+pw/2:cx)<innerWidth/2)
    el.classList.toggle('tailRight',kind==='bubble'&&cx>l+pw*.5)
    el.classList.toggle('below',below)
    el.classList.toggle('side',side)
    el.classList.toggle('nested',kind==='tide'&&!side&&!below&&!cfg.mini&&t+ph*.615<=crown+3)
    el.style.setProperty('--sign',sign)
    el.style.setProperty('--below',below?-1:1)
    el.style.setProperty('--tail',kind==='bubble'?limit((cx-l)/factor,22,el.offsetWidth-22)+'px':limit(cx-l-sign*21,pw*.31,pw*.69)+'px')
    setXY(el,l,t)
    if(mode==='think'&&!moving)fitReading()
    if(!note.hidden)align(note)
  }
  // The position miniature and the live card share all constraints and anchors.
  // Calculating a preview must never move the pet or overwrite its drag origin.
  function frameBox(kind,pw,ph,factor,offset){
    const crown=y+h*(board?0:using3D?life.state==='sit'?.17:.038:.09)
    const cx=x+w/2,sign=cx>innerWidth/2?1:-1
    let l=cx-pw/2-sign*w*.16,t=crown-ph-12
    if(kind==='tide'){
      l=cx-pw*.46
      t=crown-ph*.61
    }
    if(kind==='bubble'){
      // Aim the off-centre tail toward the head. Only the artwork flips.
      l=cx-pw/2-sign*pw*(cfg.paper==='cloud' ? .28 : cfg.paper==='night' ? .22 : 0)
      t=crown-ph-(cfg.paper==='clear'?pw*.05+5*factor:cfg.paper==='thought-frame'?Math.max(22,dotGap())*factor:3*factor)
    }
    const gap=kind==='board'?0:6
    if(kind==='board'){
      l=cx<innerWidth/2?x:x+w-pw
      t=y+h-ph
    }
    const floor=kind?walletBottom():bottom
    const below=kind!=='board'&&t<top && floor-(y+h)>=ph+24
    let side=kind!=='board'&&t<top&&!below
    const sideGap=kind&&cfg.walletPinned?(touch?44:36):10
    if(side&&kind==='bubble'&&Math.max(x,innerWidth-x-w)<pw+sideGap+6){
      // Preserve the actual zoom. In a narrow window prefer the larger
      // vertical gap and put the controls in front of the pet.
      side=false
      t=crown-top>=floor-y-h?top:floor-ph-gap
    }
    if(below)t=y+h+(kind==='bubble'&&cfg.paper==='thought-frame'?Math.max(22,dotGap())*factor:10)
    if(side){
      l=sign>0?x-pw-sideGap:x+w+sideGap
      t=y+(h-ph)*.5
    }
    const left=limit(l,gap,innerWidth-pw-gap),upper=limit(t,top,floor-ph-gap)
    const shift=kind==='tide'&&!below&&!side&&!cfg.mini?Math.round(left+pw*.46-cx):0
    l=kind?limit(left+(offset?.x??cfg[kind+'X']),gap,innerWidth-pw-gap):left
    t=kind?limit(upper+(offset?.y??cfg[kind+'Y']),top,floor-ph-gap):upper
    return {l,t,left,upper,below,side,shift}
  }
  let inset=0,baseLeft=0,baseTop=0,prefsOrigin=null
  function nest(shift){
    if(inset===shift)return
    inset=shift
    if(needMotion)pet.style.left=shift+'px'
    else pet.style.translate=shift?shift+'px 0':''
  }
  function place(nx,ny,auto=false){
    x=limit(nx,0,innerWidth-w);y=limit(ny,top,park-h)
    positionDock()
    const flipped=board&&cfg.flip&&x+w/2<innerWidth/2
    pet.classList.toggle('left',flipped)
    fish.setSide?.(flipped)
    if(!auto){seatY=null;pet.classList.toggle('mirror',x+w/2<innerWidth/2)}
    pet.style.transform='translate3d('+x.toFixed(3)+'px,'+y.toFixed(3)+'px,0)'
    pet.classList.toggle('dockLeft',x>innerWidth*.5-w*.5)
    syncAvoidance()
    // Keep the pinned paper attached without refitting fonts on every frame.
    align(panel,auto||!!pos?.dragging)
    if(panel.hidden)align(note)
  }
  function layout(){
    viewport()
    endSizePreview()
    snapMotion?.cancel();snapMotion=null
    noteSize=null
    life.reset()
    const fullHeight=Math.round(Math.min(184*cfg.size/100,bottom*.45,innerWidth*.77,Math.max(48,park-top)))
    if(!cfg.walkEnd)cfg.walkEnd=limit(Math.ceil((Math.round(fullHeight*.8)+48)*100/innerWidth),25,100)
    h=cfg.mini?48:fullHeight
    w=cfg.mini?48:Math.round(h*.8)
    if(board&&!cfg.mini){
      const ratio=canvas.width/canvas.height
      w=Math.round(Math.min(innerWidth*.82,h*ratio,184*cfg.size/100*1.16))
      h=Math.round(w/ratio)
    }
    pet.style.width=w+'px';pet.style.height=h+'px'
    if(touch&&!board&&!using3D&&!cfg.mini){
      const units=limit(Math.ceil(h*Math.min(2.5,devicePixelRatio||1)/5),40,120)
      if(canvas.height!==units*5){canvas.width=units*4;canvas.height=units*5}
    }
    pet.classList.toggle('mini',cfg.mini)
    hit.style.backgroundImage=cfg.mini?'url("'+layers[cfg.miniIcon]+'")':''
    pet.dataset.icon=cfg.miniIcon
    reflectTap()
    const horizontal=board&&!cfg.mini&&cfg.rail?(cfg.x<.5?0:1):cfg.x
    place(horizontal*(innerWidth-w),top+cfg.y*(park-top-h))
    if(!$('priceNotice').hidden)placePriceNotice()
    if(using3D&&!cfg.mini)zonePreview()
    if(touch&&mode)revealEditor()
    tune();tasks?.sync()
  }
  // A soft keyboard can shrink the sheet without moving the web page.
  // Scroll just this sheet, never the chat history behind it.
  function revealEditor(){
    const field=dom.activeElement
    if(!field?.matches('input[type=number], input[type=text], textarea'))return
    const sheet=field.closest('.sheet')
    if(!sheet||sheet.hidden)return
    const box=field.getBoundingClientRect(),frame=sheet.getBoundingClientRect()
    const min=(sheet===$('prefs')?$('prefBar').getBoundingClientRect().bottom:frame.top)+6
    const max=frame.bottom-8
    if(box.bottom>max)sheet.scrollTop+=Math.ceil(box.bottom-max)
    else if(box.top<min)sheet.scrollTop-=Math.ceil(min-box.top)
  }
  function restoreWallet(){
    if(!cfg.walletPinned||!cfg.cardSize||mode||cfg.mini||switching||disposed||document.hidden||container.hidden)return
    show('think',false,true)
  }
  function dismissWallet(){
    if(cfg.walletPinned){
      cfg.walletPinned=false
      pinControls()
      save()
    }
    close()
  }
  function close(){
    if($('priceNotice').classList.contains('sample'))hidePriceNotice()
    if(pinned()&&!switching){quiet();return}
    if(mode)wake()
    endSizePreview()
    clearTimeout(popupTimeout)
    prefsOrigin=null
    nest(0)
    panel.hidden=true;mode=''
    positionDock()
    syncAvoidance()
    pet.classList.remove('signOpen','dockPreview')
    quiet()
    // Let the caller finish opening another sheet or collapsing the pet first.
    if(cfg.walletPinned)queueMicrotask(restoreWallet)
  }
  function timer(){
    clearTimeout(popupTimeout)
    if(mode==='think'&&!demo&&!pinned())popupTimeout=setTimeout(close,$('low').hidden?9000:22000)
    if(mode==='price')popupTimeout=setTimeout(close,25000)
  }
  const bags=new Map()
  let noteSize=null,chatPreview=null,speech=0,patSpoke=-Infinity, nextChat=performance.now()+scriptLines.idleMs
  const editor={cfg,save,back:()=>show('prefs'),close}
  const dances=danceLibrary({$,demo,
    apply(player){if(using3D)fish.setDance(player)},
    align(){if(mode==='dances')align(panel)},
    preview(){
      if(!using3D||switching)return
      life.hold('')
      trigger('dance')
    }})
  $('dancePrefs').onclick=$('danceManage').onclick=()=>show('dances')
  $('danceBack').onclick=()=>show($('danceBack').dataset.back)
  const typeface=createTypeface({...editor,demo,change(family){
    $('sea').style.setProperty('--xy-family',family)
    fish.setFont?.(family);noteSize=null;align(panel);align(note);tasks?.sync()
  }})
  const phrases=createPhrases({...editor,lines:scriptLines,layers,pop,change(){
    tasks?.sync();align(panel)
  }})
  panel.append(typeface.section,phrases.section)
  $('editPhrases').onclick=()=>{
    show('phrases')
    $('phrases').scrollTop=0
  }
  $('taskPrompt').onclick=()=>{
    show('phrases')
    $('phrases').scrollTop=$('phrases').scrollHeight
    $('donePopup').focus({preventScroll:true})
  }
  $('editFont').onclick=()=>show('typeface')
  // Fit real glyphs after applying the selected font. Paginate very long
  // lines at punctuation, keeping the smaller curved corners clear.
  function nextPage(parts){
    const sample=$('measure')
    $('spoken').textContent=''
    note.hidden=false
    const str=parts.shift()||''
    sample.textContent=str
    const rows=bottom<500?2:3
    const room=rows*parseFloat(getComputedStyle(sample).lineHeight)+1
    if(!str||sample.offsetHeight<=room)return str
    const chars=Array.from(new Intl.Segmenter('zh').segment(str),v=>v.segment)
    let lo=1,hi=chars.length
    while(hi-lo>1){
      const n=(lo+hi)>>1
      sample.textContent=chars.slice(0,n).join('')
      if(sample.offsetHeight>room)hi=n
      else lo=n
    }
    for(let n=lo;n>=Math.ceil(lo*.55);n--){
      if(/[。？！，、…,.!?\s]/u.test(chars[n-1])){lo=n;break}
    }
    if(lo<chars.length)parts.unshift(chars.slice(lo).join(''))
    return sample.textContent=chars.slice(0,lo).join('')
  }
  function pop(text,pic,thought=false,rowBounds){
    if(disposed||(!text&&!pic))return
    wake()
    quiet()
    note.classList.toggle('noticeText',!!text&&!thought)
    note.classList.toggle('imageOnly',!text&&!!pic)
    note.classList.toggle('thought',thought)
    const emote=$('emote')
    emote.alt=thought?'小鱼机正在思考…':''
    emote.hidden=!pic
    if(needParent)emote.parentElement.classList.toggle('withArt',!!pic)
    if(pic)emote.src=pic
    const parts=[String(text||'').replaceAll('//',' ')]
    function page(){
      if(thought&&!text){
        $('spoken').textContent=''
        note.hidden=false
        parts.length=0
        alignThought(rowBounds)
      }else{
        $('spoken').textContent=nextPage(parts)
        noteSize=null;align(note)
      }
      noteTimeout=setTimeout(parts.length?page:quiet,thought?4200:3200)
    }
    page()
    if(!matchMedia('(prefers-reduced-motion:reduce)').matches)
      note.querySelector('.puff').animate([{opacity:0,transform:'translateY(8px) scale(.82)'},{opacity:1,transform:'scale(1.05)'},{transform:'none'}],{duration:315,easing:'ease-out'})
  }
  function offerThought(rowBounds){
    // A low-balance card may already be open when a question is sent.
    // Yield that spot once, but leave settings and later manual clicks alone.
    if(!pendingThought||switching||pos||dragCard||document.hidden||container.hidden)return
    if(!cfg.thinkPet||!cfg.thinkSticker||cfg.mini){pendingThought=false;return}
    if(mode&&mode!=='think')return
    pendingThought=false
    if(mode==='think'&&!pinned())close()
    showThought(rowBounds)
    if(!board&&note.classList.contains('thought'))clearTimeout(noteTimeout)
  }
  function showThought(rowBounds){
    if(!cfg.thinkSticker||cfg.mini||pos||inMenu()||switching||document.hidden||container.hidden)return
    if((board||cfg.board)&&['ponder','ponder-pet'].includes(cfg.skin))return
    pop('',layers['ponder-face'],true,rowBounds)
  }
  function chirp(){
    if(cfg.beep)sounds.squeeze()
  }
  function quiet(){
    speech++
    chatPreview=null
    note.classList.remove('noticeText')
    clearTimeout(noteTimeout)
    if(note.classList.contains('thought')){
      note.classList.remove('thought')
      $('emote').alt=''
    }
    note.hidden=true
  }
  function drawLine(which){
    const lines=scriptLines[which]
    let bag=bags.get(which)
    if(!bag?.list.length){
      const copy=[...lines]
      for(let i=copy.length-1;i>0;i--){
        const k=Math.floor(Math.random()*(i+1))
        ;[copy[i],copy[k]]=[copy[k],copy[i]]
      }
      if(copy[copy.length-1]===bag?.last)copy.push(copy.shift())
      bag={list:copy};bags.set(which,bag)
    }
    return bag.last=bag.list.pop()
  }
  let emotion=0
  function say(text,ms=scriptLines.bubbleMs,manual=false){
    if(!chatPercent()||(!manual&&(!cfg.chatty||inMenu()))||cfg.mini)return
    if(Array.isArray(text))text=text[Math.floor(Math.random()*text.length)]
    const line=phrases.speech(text,manual)
    text=line.text
    quiet()
    note.classList.remove('imageOnly')
    const emote=$('emote')
    const pick=/好耶|灵感|奖励/.test(text)?'yay':/喝水|长|晕|摸鱼/.test(text)?'limit':
      /别|咦|慢一点/.test(text)?'what':/收到|陪你/.test(text)?'catch':['nod','like','yay','doll'][Math.floor(Math.random()*4)]
    const pic=line.pic??(cfg.stickers&&++emotion%3===1?layers[pick]:'')
    emote.hidden=!pic
    if(needParent)emote.parentElement.classList.toggle('withArt',!!pic)
    if(pic)emote.src=pic
    const token=speech,parts=text.split('//').map(s=>s.trim()).filter(Boolean)
    function page(){
      if(token!==speech||disposed)return
      if(!parts.length){quiet();return}
      const str=nextPage(parts)
      const chars=Array.from(str),dest=$('spoken')
      noteSize=null;align(note)
      note.querySelector('.puff').animate([{opacity:0,transform:'translateY(5px) scale(.94)'},{opacity:1,transform:'none'}],{duration:155,easing:'ease-out'})
      const reveal=()=>{
        if(token!==speech||disposed)return
        dest.textContent+=chars.shift()
        noteTimeout=chars.length?setTimeout(reveal,45):setTimeout(page,ms)
      }
      if(matchMedia('(prefers-reduced-motion:reduce)').matches){dest.textContent=str;noteTimeout=setTimeout(page,ms)}
      else reveal()
    }
    page()
  }
  function original(group){
    if(!cfg.chatty||cfg.mini||inMenu())return
    say(drawLine(group))
  }
  function sample(group,line){
    wake();close();life.rest(4,true)
    fish.react(group==='patLines'?'pat':group==='lines'?'tap':'idle')
    if(group==='lines')chirp()
    say(line,scriptLines.bubbleMs,true)
  }
  function category(group){
    for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.dataset.cat===group))
    $('quotes').replaceChildren()
    for(const line of scriptLines[group]){
      const b=document.createElement('button')
      b.textContent=phrases.speech(line,true).text.replaceAll('//','  /  ')
      b.onclick=()=>sample(group,line)
      $('quotes').append(b)
    }
    $('quotes').scrollTop=0
    align(panel)
  }
  const titles={zone:'按部位回应',talk:'小对话',balance:'查看余额',quick:'快捷动作',pat:'摸摸头',happy:'打招呼',tilt:'歪歪头',dance:'跳个舞',combo:'晕乎乎',stretch:'伸懒腰',poke:'戳戳脸',play:'摇尾巴',walk:'走一走',sit:'坐下来',glasses:'戴眼镜',loading:'思考中',surprise:'感叹号',sweat:'冒汗',cry:'掉眼泪',prefs:'打开设置',off:'不触发'}
  function trigger(act,zone='tap'){
    wake();close()
    if(!using3D&&!board)fish.react('idle')
    if(act==='zone')act=zone
    if(act==='off')return
    if(act==='talk'){life.rest(3,true);fish.react('happy');say(drawLine('lines'),scriptLines.bubbleMs,true);return}
    if(['quick','balance','prefs'].includes(act)){show(act==='balance'?'think':act);return}
    fish.stopDance?.()
    if(!board&&!thinking&&['walk','sit','tilt','stretch'].includes(act)){
      fish.react('idle')
      life.invoke(act);return
    }
    life.rest(act==='dance'?5.4:3.6,!['dance','combo','play'].includes(act))
    if(using3D||act==='loading')fish.react(act,true)
    else fish.react(act)
    if(act==='loading')showThought()
    if(act==='pat'){
      const now=performance.now()
      if(now-patSpoke>=scriptLines.patLineGap*1000){patSpoke=now;original('patLines')}
    }else if(['tap','poke','play','happy','combo'].includes(act))original('lines')
  }
  function actButtons(id,acts){
    $(id).replaceChildren()
    for(const act of acts){
      const b=document.createElement('button')
      b.className='action';b.textContent=act==='sit'&&life.state==='sit'&&!cfg.keep?'站起来':titles[act];b.dataset.act=act
      b.setAttribute('aria-pressed',String(life.held===act))
      b.onclick=()=>{
        if(!cfg.keep||board)return trigger(act)
        wake();close()
        fish.stopDance?.()
        life.hold(life.held===act?'':act)
        if(act==='loading'&&life.held===act)showThought()
      }
      $(id).append(b)
    }
  }
  function actions(){
    $('lockRow').hidden=board
    $('keep').checked=cfg.keep
    $('lockInfo').textContent=board?'静图支持回弹。切换到 2D 或 3D 可保持动作。':life.held?'保持中 · '+titles[life.held]+'，再点一次取消。':cfg.keep?'点选后持续保持，短动作会间隔重播。':'开启后，对这里和快捷动作都生效。'
    actButtons('tryActs',actionSet(pet.dataset.view))
    category('lines')
  }
  $('keep').onchange=e=>{
    cfg.keep=e.target.checked
    if(!cfg.keep)life.hold('')
    save();actions()
  }
  function quick(){
    const view=pet.dataset.view
    $('quickTitle').textContent='来玩吧'
    $('quickEditor').hidden=true
    $('quick').classList.remove('editing')
    $('editQuick').hidden=$('shortcuts').hidden=false
    $('favorites').setAttribute('aria-label','快捷动作栏')
    actButtons('favorites',quickList(view,cfg.quickSlots))
    $('pin').hidden=board
    $('pin').textContent=life.held?'取消保持 · '+titles[life.held]:cfg.autowalk?'暂停自主活动':'恢复自主活动'
  }
  function editQuick(fromPrefs=false){
    if(switching)return
    if(fromPrefs)show('quick')
    const view=pet.dataset.view
    const choices=actionSet(view)
    let slots=quickList(view,cfg.quickSlots),active=0
    $('quickTitle').textContent=({static:'静图','2d':'2D','3d':'3D'})[view]+' 快捷动作'
    $('quickEditor').hidden=false
    $('quick').classList.add('editing')
    $('editQuick').hidden=$('shortcuts').hidden=true
    $('favorites').setAttribute('aria-label','选择要更换的位置')
    function option(fn){
      const b=document.createElement('button')
      b.className='action';b.onclick=fn
      return b
    }
    const keys=slots.map((_,i)=>option(()=>{active=i;paint()}))
    const list=choices.map(act=>{
      const b=option(()=>{assignQuick(slots,active,act);paint()})
      b.textContent=titles[act];b.dataset.act=act
      return b
    })
    function paint(){
      keys.forEach((b,i)=>{
        b.textContent=titles[slots[i]]
        b.dataset.act=slots[i]
        b.setAttribute('aria-label','位置 '+(i+1)+'，'+b.textContent)
        b.setAttribute('aria-pressed',String(i===active))
      })
      list.forEach((b,i)=>{
        const n=slots.indexOf(choices[i])
        b.setAttribute('aria-pressed',String(n===active))
        b.title=n<0?'放到第 '+(active+1)+' 格':n===active?'当前动作':'与第 '+(n+1)+' 格交换'
      })
      $('quickHint').textContent='选上方位置，再点下方动作。已在栏内的动作会交换位置。'
    }
    $('favorites').replaceChildren(...keys)
    $('quickChoices').replaceChildren(...list)
    $('resetQuick').onclick=()=>{slots=quickList(view);active=0;paint()}
    const back=()=>{show(fromPrefs?'prefs':'quick');$(fromPrefs?'customQuick':'editQuick').focus({preventScroll:true})}
    $('cancelQuick').onclick=back
    $('finishQuick').onclick=()=>{
      cfg.quickSlots={...cfg.quickSlots,[view]:slots}
      save();back()
    }
    paint();$('quick').scrollTop=0;align(panel)
    keys[0].focus({preventScroll:true})
  }
  $('editQuick').onclick=()=>editQuick()
  $('customQuick').onclick=()=>editQuick(true)
  const mapping=[['single','单击'],['double','双击'],['hold','长按'],['right','右键'],['rub','来回抚摸']]
  function reflectTap(){
    const single=singleAction(),direct=single==='balance'
    $('tapBalance').checked=direct
    const sel=$('bind-single')
    sel.value=single
    sel.parentElement.firstChild.textContent=signView()?'举牌单击':'单击'
    if(!standalonePet)sel.querySelector('[value=balance]').textContent=signView()?'刷新牌面':'查看余额'
    const hint=direct?signView()?'单击刷新牌面':'单击看余额':single==='talk'?'单击说话':'轻点互动'
    hit.setAttribute('aria-label',cfg.mini?'展开小鱼机':'小鱼机，'+hint+'，按住拖动')
  }
  function setTap(action){
    const options=$('bind-single').options
    const sign=signView(),old=singleAction()
    if(action==='balance'&&old!=='balance')cfg[sign?'previousSignTap':'previousTap']=old
    cfg[sign?'signTap':'single']=Array.from(options).some(o=>o.value===action)?action:sign?'talk':'zone'
    reflectTap();save()
  }
  $('tapBalance').onchange=e=>setTap(e.target.checked?'balance':signView()?cfg.previousSignTap:cfg.previousTap)
  function binds(){
    $('mapping').replaceChildren()
    if(touch)$('bind').querySelector('.caption').textContent='轻点或长按互动，拖动可以换位置。点 ✦ 选摸摸头、歪歪头等动作。'
    for(const [key,title] of mapping){
      if(touch&&(key==='right'||key==='rub'))continue
      const label=document.createElement('label'),sel=document.createElement('select')
      label.append(title,sel);sel.id='bind-'+key
      for(const [act,name] of Object.entries(titles)){
        if(standalonePet&&act==='balance')continue
        if(['walk','sit','glasses','loading','surprise','sweat','cry'].includes(act))continue
        sel.add(new Option(name,act))
      }
      sel.value=cfg[key]
      if(sel.selectedIndex<0)sel.value=cfg[key]=defaults[key]
      if(key==='single'){
        for(const [name,fallback] of [['signTap','talk'],['previousSignTap','talk'],['previousTap','zone']]){
          if(![...sel.options].some(o=>o.value===cfg[name])||(name!=='signTap'&&cfg[name]==='balance'))cfg[name]=fallback
        }
      }
      sel.onchange=()=>{if(key==='single')return setTap(sel.value);cfg[key]=sel.value;save()}
      $('mapping').append(label)
    }
    reflectTap()
  }
  binds()
  // Keep tariff changes independent from the dialogue/response queue. A
  // transition must not cancel a thought bubble or force a balance request.
  const watchPrice=createPriceWatch()
  let priceTimer=0,lastPricePreview=null
  function placePriceNotice(){
    const tip=$('priceNotice'),pw=tip.offsetWidth,ph=tip.offsetHeight
    const slot=freeSlot(pw,ph,true)
    setXY(tip,slot?.l??(innerWidth-pw)/2,slot?.t??limit(top+8,top,bottom-ph))
  }
  function hidePriceNotice(){
    clearTimeout(priceTimer)
    $('priceNotice').hidden=true
    $('priceNotice').classList.remove('sample')
  }
  function announcePrice({peak,known},preview=false){
    const tip=$('priceNotice'),face=$('priceFace')
    hidePriceNotice()
    const src=cfg.priceSticker&&priceArt(peak)
    face.hidden=!src
    if(src)face.src=src
    else face.removeAttribute('src')
    tip.classList.toggle('sample',preview)
    tip.classList.toggle('peak',peak)
    tip.querySelector('span').textContent=(preview?'预览 · ':'')+(known?'已切换到':'预计已转为')+(peak?'峰价':'谷价')
    tip.hidden=false
    placePriceNotice()
    priceTimer=setTimeout(hidePriceNotice,preview?2800:5000)
  }
  function syncPricePrefs(){
    $('priceAlert').checked=cfg.priceAlert
    $('priceSticker').checked=cfg.priceSticker
    $('pricePrefs').hidden=!cfg.priceAlert
    $('rateFaceSettings').hidden=!cfg.priceSticker
    watchPrice(Date.now(),cfg.priceAlert)
  }
  syncPricePrefs()
  $('priceAlert').onchange=e=>{
    cfg.priceAlert=e.target.checked
    hidePriceNotice();syncPricePrefs();save();align(panel)
    if(cfg.priceAlert)$('pricePrefs').scrollIntoView({block:'nearest'})
  }
  $('priceSticker').onchange=e=>{
    cfg.priceSticker=e.target.checked
    $('rateFaceSettings').hidden=!cfg.priceSticker
    hidePriceNotice();save()
  }
  $('tryPrice').onclick=()=>{
    const {peak,known}=timeBand()
    lastPricePreview=!(lastPricePreview??peak)
    announcePrice({peak:lastPricePreview,known},true)
  }
  const two=n=>String(n).padStart(2,'0')
  function tick(){
    if(mode==='prefs')frameStats()
    if(signView())paintSign()
    if(mode!=='think'&&mode!=='price'&&sizer.hidden)return
    const now=Date.now(), {peak,next,known}=timeBand(now)
    const s=Math.max(0,Math.ceil((next-now)/1000))
    const text=[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(two).join(':')
    const name=(known?'':'预计')+(peak?'峰价':'谷价')
    $('rate').classList.toggle('peak',peak)
    const changedBand=$('band').textContent!==name
    if(changedBand)$('band').textContent=name
    $('clock').textContent=text
    $('rate').setAttribute('aria-label',name+' '+text+'，展开峰谷单价')
    if(changedBand&&frameKind()==='tide'&&(mode==='think'||!sizer.hidden))fitReading()
    $('next').textContent=name+' · '+text+' 后转'+(peak?'谷价':'峰价')
    flatText()
    dom.querySelectorAll('tbody tr').forEach(tr=>tr.classList.toggle('now',tr.classList.contains('high')===peak))
  }
  for(const [model,low,high] of tariffs){
    for(const values of [low,high]){
      const row=dom.querySelector('tbody').insertRow()
      if(values===high)row.className='high'
      for(const str of [model,values===low?'谷':'峰',...values])row.insertCell().textContent=str
    }
  }
  function money(num){
    return (data.currency==='USD'?'$ ':'¥ ')+Number(num).toFixed(2)
  }
  function paintSign(){
    if(!signView())return
    const band=timeBand(Date.now())
    const used=$('usedValue').textContent
    fish.updateSign?.($('total').textContent.replace(' ',''),used?'今日 '+used.replace(' ',''):data?.ok?'今日 —':'点 ¥ 详查',
      (band.known?'':'预计')+(band.peak?'峰价':'谷价'),!$('low').hidden)
  }
  // Flat layouts reuse the same live fields, controls and accessibility labels.
  for(const id of ['sum','spent','rate']){
    const flat=document.createElement('span')
    flat.className='flat';flat.setAttribute('aria-hidden','true')
    flat.append(document.createElement('span'),document.createElement('strong'))
    $(id).append(flat)
  }
  function flatText(){
    if((mode!=='think'&&sizer.hidden)||frameKind()==='tide')return
    for(const [id,key,val] of [['sum','caption','total'],['spent','usedLabel','usedValue'],['rate','band','clock']]){
      const flat=$(id).lastElementChild
      const title=$(key).textContent,value=$(val).textContent
      const label=title==='余额'?(frameKind()==='board'?'当前余额':'DeepSeek 余额'):frameKind()!=='board'&&id==='rate'&&title.length===2?title+'剩余':title
      const amount=id!=='rate'?value.replace(/^([¥$]) /,'$1\u2009'):value
      if(flat.firstElementChild.textContent!==label)flat.firstElementChild.textContent=label
      if(flat.lastElementChild.textContent!==amount)flat.lastElementChild.textContent=amount
      flat.classList.toggle('long',value.length>8)
      if(id==='sum')flat.lastElementChild.classList.toggle('currency',/^[¥$]/.test(amount))
    }
  }
  // Measure in paper coordinates, before rotation. Fit each row independently so
  // a long amount or a wide custom font never squeezes the other rows.
  let fittedPaper=''
  function fitPaper(){
    const paper=$('reading'),width=paper.clientWidth
    const rows=[$('sum').lastElementChild.lastElementChild,$('spent').lastElementChild,$('rate').lastElementChild,$('low')]
    const onBoard=frameKind()==='board',bubble=frameKind()==='bubble',style=activePaper()
    const art=bubble&&face(data,sizer.dataset.mood)
    const signature=onBoard||bubble?JSON.stringify([onBoard,style,art,width,style==='thought-frame'&&cfg.strokeWidth,$('think').className,rows[0].textContent,rows[1].textContent,$('band').textContent,typeface.family]):''
    if(signature===fittedPaper||!width)return
    fittedPaper=signature
    const heading=rows[0].previousElementSibling
    for(const el of [heading,...rows])el.style.removeProperty('font-size')
    if(bubble){
      const sum=$('sum'),available=sum.clientWidth
      sum.classList.toggle('noArt',!art||rows[0].textContent.length>8||$('spent').classList.contains('problem'))
      const maxWidth=available*(sum.classList.contains('noArt') ? .992 :
        style==='clear' ? .635 : style==='thought-frame' ? .64 : .992)
      // Keep wide display fonts within the sloping shoulders of the oval.
      const fitLine=(el,max)=>{
        const actual=el.scrollWidth
        if(actual>max)el.style.fontSize=parseFloat(getComputedStyle(el).fontSize)*max/actual+'px'
      }
      if(style==='thought-frame')fitLine(heading,width*.49)
      fitLine(rows[0],maxWidth)
      for(const el of rows.slice(1)){
        if(el.hidden)continue
        // The last rows sit closer to the narrow end of the hand-drawn oval.
        const room=style==='thought-frame'?el.clientWidth:available
        if(room&&el.scrollWidth>room+1)fitLine(el,room-3)
      }
      return
    }
    if(!onBoard)return
    const sizes=rows.map((el,i)=>{
      if(el.hidden||i===1&&$('spent').classList.contains('problem'))return
      const limit=width*(i===2 ? .85 : .985)
      if(el.scrollWidth>limit)return parseFloat(getComputedStyle(el).fontSize)*limit/el.scrollWidth
    })
    sizes.forEach((size,i)=>{if(size)rows[i].style.fontSize=size+'px'})
  }
  let tideKey=''
  function fitReading(){
    if(frameKind()!=='tide'){flatText();fitPaper();return}
    const sum=$('sum'),hasImage=face(data,sizer.dataset.mood),short=$('low').hidden?0:1
    const amount=$('total').textContent,problem=$('spent').classList.contains('problem')
    const art=hasImage&&!problem&&amount.length<=8
    sum.classList.toggle('noArt',!art)
    const key=JSON.stringify([short,art,amount,$('usedLabel').textContent,$('usedValue').textContent,$('band').textContent,$('caption').textContent,typeface.family])
    if(key===tideKey)return
    tideKey=key
    $('remain').textContent=$('band').textContent.length===2?'剩余':''
    const compact=$('usedValue').textContent.length>9
    $('spent').classList.toggle('compact',compact)
    const caps={caption:short?173:art?240:302,total:art?371:584,spent:problem?396:179,used:compact?282:205,rate:180,time:219}
    for(const [id,variants] of Object.entries(paths)){
      const arc=$(id+'Arc'),d=id==='total'&&$('total').classList.contains('issue')?
        'M364 505 C472 424 594 431 963 375':variants[short]
      if(arc.getAttribute('d')!==d)arc.setAttribute('d',d)
    }
    // Fit labels and amounts separately, preserving the right-hand edge
    // and avoiding any per-frame reads during dragging or the countdown.
    const fields=Object.entries(caps).map(([id,max])=>[$(id+'Arc').parentElement.nextElementSibling,max])
    for(const [line] of fields)line.removeAttribute('textLength')
    const long=fields.filter(([line,max])=>line.getComputedTextLength()>max)
    for(const [line,max] of long){
      line.setAttribute('lengthAdjust','spacingAndGlyphs')
      line.setAttribute('textLength',String(max))
    }
  }
  function considerWarning(){
    const mayShow=!taskRunning&&(!mode||mode==='think')&&!pos&&!demo&&!document.hidden&&!container.hidden&&!switching&&note.hidden
    const {show:due,low,level}=reminders.update(data,cfg,Date.now(),mayShow)
    const changed=$('low').hidden===low
    $('low').hidden=!low
    pet.classList.toggle('low',low)
    $('think').classList.toggle('short',low)
    const label=low?(level===3?'余额耗尽':'余额偏低'):'余额'
    if($('caption').textContent!==label)$('caption').textContent=label
    if(changed){paintSign();flatText()}
    if(low){
      const notice=level===3?'余额已用完，记得充值哦。':level===2?'余额不多了，记得及时充值。':'余额 ≤ '+cfg.threshold+' 元，记得充值哦。'
      if($('notice').textContent!==notice)$('notice').textContent=notice
      if($('sum').title!==notice)$('sum').title=notice
    }else{
      if(!$('sum').title||changed)$('sum').title='DeepSeek 余额'
    }
    if(changed&&mode==='think')align(panel)
    if(due&&pinned()&&cfg.lowSound)sounds.low()
    if(due&&mode!=='think'){
      if(cfg.lowSound)sounds.low()
      wake();life.rest(4,true)
      if(!cfg.mini&&(!using3D||cfg.symbols))fish.react(using3D?'surprise':'happy')
      if(!cfg.cardSize)pop(level===3?'余额已用完，记得充值。':'余额偏低，记得及时充值。','')
      else if(frameKind()==='board')pop((level===3?'余额已用完':'余额偏低')+'，点 ¥ 查看充值入口。','')
      else show('think',false)
    }
  }
  function display(){
    const total=$('total'), spent=$('spent')
    const ok=data?.ok
    const fresh=ok&&data.date===new Date(Date.now()+28800000).toISOString().slice(0,10)
    const value=ok?money(data.total):(fetching||!data?'···':'点击重试')
    $('sum').setAttribute('aria-label',ok?'余额 '+value+'，收起余额框':fetching||!data?'正在查询，收起余额框':'查询失败，点击重试')
    if(value!==total.textContent){
      if(ok){
        const symbol=document.createElementNS('http://www.w3.org/2000/svg','tspan')
        symbol.textContent=value[0]
        total.replaceChildren(symbol,value.slice(1))
      }else total.textContent=value
    }
    total.classList.toggle('small',total.textContent.length>7)
    total.classList.toggle('issue',!!data&&!ok)
    spent.classList.toggle('problem',!!data&&(!ok||!!data.ledgerError))
    $('usedLabel').textContent=!ok?(fetching||!data?'正在查询…':data.message):data.ledgerError?'今日记账暂不可用':'今日已用'
    $('usedValue').textContent=ok&&!data.ledgerError?(fresh&&data.todayUsage!=null?money(data.todayUsage):'—'):''
    spent.title=demo?'示例数据，不读取账号':'按北京时间累计观测到的余额下降，充值不抵扣。跨日以首次查询为起点。'
    paintSign()
    if(mode==='think')align(panel)
  }
  function refresh(force=false){
    if(standalonePet)return
    if(fetching || (!force&&Date.now()-lastCheck<45000))return
    const load=async()=>{
      if(demo)return {ok:true,total:Number(document.getElementById('demoAmount')?.value??4.88),todayUsage:1.32,walletId:'00000000000000000000',at:Date.now(),currency:'CNY',date:new Date(Date.now()+28800000).toISOString().slice(0,10)}
      const response=await fetch('/dsh-xiaoyu/balance'+(force?'?tap=1':''),{cache:'no-store',signal:AbortSignal.timeout(15000)})
      if(!response.ok)throw Error()
      return response.json()
    }
    fetching=load().then(result=>{data=result}).catch(()=>{data={ok:false,message:'暂时连不上，点我重试'}}).finally(()=>{
      if(disposed)return
      lastCheck=Date.now();fetching=null;display();considerWarning()
      if(mode==='think')timer()
    })
    display()
    return fetching
  }
  function setFrame(){
    const kind=frameKind(),img=$('think').querySelector('.outline')
    $('think').dataset.shape=kind
    if(kind==='tide'&&!$('reading').style.getPropertyValue('--tide-cut'))$('reading').style.setProperty('--tide-cut','url("'+layers.tide+'")')
    $('think').dataset.paper=kind==='bubble'?activePaper():''
    if(img.getAttribute('src')!==layers[kind==='board'?'board':'tide'])img.src=layers[kind==='board'?'board':'tide']
  }
  let prefsReturn=null
  function show(id,recheck=true,restoring=false){
    if(standalonePet&&['think','price','position','faces','upgrade','whatsNew'].includes(id))return
    if($('priceNotice').classList.contains('sample'))hidePriceNotice()
    if(id==='think'&&!cfg.cardSize){
      show('prefs')
      $('cardSize').focus({preventScroll:true})
      $('cardSize').scrollIntoView({block:'nearest'})
      return
    }
    if(!restoring)wake()
    endSizePreview()
    if(!restoring)quiet()
    if(id==='dances')$('danceBack').dataset.back=mode==='play'?'play':'prefs'
    if(id==='play'&&mode!=='dances'){
      $('toPrefs').dataset.back=mode==='quick'?'quick':'prefs'
      $('toPrefs').setAttribute('aria-label',mode==='quick'?'返回快捷动作':'返回设置')
    }
    const resetPrefs=id==='prefs'&&!inMenu()
    if(mode==='prefs'&&id!=='prefs'){
      const focus=dom.activeElement
      prefsReturn=$('prefs').contains(focus)?focus:null
    }
    if(mode!==id)prefsOrigin=null
    if(id!=='think')nest(0)
    if(!restoring&&life.state==='walk')life.rest(2.2)
    for(const k of ['think','price','prefs','play','quick','bind','sound','art','position','phrases','typeface','faces','upgrade','whatsNew','dances','dockPrefs'])$(k).hidden=k!==id
    pet.classList.toggle('dockPreview',id==='dockPrefs')
    if(id==='dockPrefs')editDock()
    mode=id;panel.hidden=false;panel.classList.toggle('silhouette',id==='think')
    if(id!=='think')positionDock()
    syncAvoidance()
    pet.classList.toggle('signOpen',id==='think'&&frameKind()==='board')
    if(id==='position')offsetControls()
    if(id==='prefs'){
      refreshAppearance()
      if(resetPrefs){navTarget=null;$('prefs').scrollTop=0}
      else prefsReturn?.focus({preventScroll:true})
      prefsReturn=null
      markPrefs()
    }
    if(id==='phrases')phrases.refresh()
    if(id==='typeface')typeface.refresh()
    if(id==='dances')dances.open()
    if(id==='quick')quick()
    if(id==='whatsNew'){
      if(!$('newsArt').hasAttribute('src'))$('newsArt').src=layers.yay
      $('whatsNew').scrollTop=0
      $('newsBody').scrollTop=0
    }
    if(id==='think'){
      setFrame()
      display();if(recheck)refresh(true)
    }
    if(id==='play')actions()
    tick();align(panel);timer()
  }
  function wake(){
    awake=performance.now()
    if(immersed){
      immersed=false;pet.classList.remove('immersed')
      nextChat=awake+scriptLines.idleMs
    }
    if(sleep){sleep=false;fish.react('wake')}
  }
  function tap(zone='tap'){
    wake()
    if(cfg.mini){cfg.mini=false;layout();save();restoreWallet();return}
    const now=performance.now()
    taps=prevTap&&now-prevTap<380?taps+1:1;prevTap=now
    const act=taps>=3?'combo':taps===2?cfg.double:singleAction()
    if(act==='balance'&&signView()){
      // The small sign already exposes the balance. Only the ¥ button or an
      // explicitly assigned alternate gesture opens an enlarged paper view.
      close();refresh(true)
    }else trigger(act,zone)
    if(act!=='off')chirp()
    nextChat=now+scriptLines.idleMs
  }
  function over(){
    clearTimeout(fadeOver);pet.classList.add('over')
    nearUntil=performance.now()+550
    fadeOver=setTimeout(()=>pet.classList.remove('over'),1350)
  }
  let patX=0,patTime=0,direction=0,distance=0
  function stroke(e){
    const now=performance.now()
    if(pos||cfg.mini||e.buttons||now-patAt<700)return
    const fy=(e.clientY-y)/h
    const seated=life.state==='sit'
    if(fy<(seated ? .18 : .05)||fy>(seated ? .54 : .40)||now-patTime>440){
      direction=0;distance=0
    }else{
      const d=e.clientX-patX
      if(Math.abs(d)>.6){
        const sign=Math.sign(d)
        if(sign!==direction&&distance>w*.17){
          if(inMenu())return
          patAt=now;trigger(cfg.rub,'pat')
          nextChat=now+scriptLines.idleMs
          distance=0
        }
        if(sign!==direction)distance=0
        distance+=Math.abs(d);direction=sign
      }
    }
    patX=e.clientX;patTime=now
  }
  function down(e){
    if(pos||e.button!==0||!e.isPrimary)return
    e.preventDefault();wake()
    // If grabbed during the short glide, resume at the visible position.
    const settling=snapMotion?.playState==='running'
    if(settling)snapMotion.pause()
    const origin=settling?pet.getBoundingClientRect().left:x+inset
    const now=performance.now()
    const fy=(e.clientY-y)/h, seated=life.state==='sit'
    const zone=fy<(seated ? .47 : .29)?'pat':fy<(seated ? .66 : .54)?'poke':fy>.78?'play':'tap'
    life.rest(3.7,true)
    fish.stopDance?.()
    pos={id:e.pointerId,px:e.clientX,py:e.clientY,ox:origin,oy:y,mx:e.clientX,my:e.clientY,at:now,zone}
    hit.setPointerCapture(e.pointerId)
    if(!cfg.mini&&!using3D)fish.react('press')
    holdTimer=setTimeout(()=>{
      if(!pos||pos.dragging||cfg.mini)return
      pos.held=true;trigger(cfg.hold,zone)
    },510)
  }
  function move(e){
    if(!pos){if(!avoiding){over();stroke(e)}return}
    if(e.pointerId!==pos.id)return
    const dx=e.clientX-pos.px,dy=e.clientY-pos.py
    if(!pos.dragging){
      if(dx*dx+dy*dy<(e.pointerType==='touch'?64:25))return
      snapMotion?.cancel();snapMotion=null
      clearTimeout(holdTimer);pos.dragging=true;note.hidden=true;close()
      life.rest(6)
      pet.classList.add('moving');pet.classList.remove('over')
      if(!cfg.mini)say(['起飞啦！','慢一点～','往哪儿游？'],1000)
    }
    const now=performance.now(),ms=Math.max(8,now-pos.at)
    const vx=1000*(e.clientX-pos.mx)/ms,vy=1000*(e.clientY-pos.my)/ms
    place(pos.ox+dx,pos.oy+dy)
    if(!cfg.mini)fish.drag(pet.classList.contains('mirror')?-vx:vx,vy)
    pos.at=now;pos.mx=e.clientX;pos.my=e.clientY
  }
  function finish(e,cancel=false){
    if(!pos||e.pointerId!==pos.id)return
    const p=pos;pos=null
    if(!p.dragging&&snapMotion?.playState==='paused')snapMotion.play()
    clearTimeout(holdTimer);pet.classList.remove('moving')
    wake()
    if(p.dragging){
      quiet();fish.react('drop');life.reset(7)
      if(cancel){layout();return}
      if(board&&!cfg.mini&&cfg.rail){
        const from=x
        place(x+w/2<innerWidth/2?0:innerWidth-w,y)
        const distance=from-x
        if(Math.abs(distance)>2&&!reduced.matches){
          const end=pet.style.transform
          const keyframes=needMotion
            ? [{transform:'translateX('+distance+'px) '+end},{transform:end}]
            : [{translate:distance+'px 0'},{translate:'0px 0'}]
          snapMotion=pet.animate(keyframes,
            {duration:Math.min(260,135+Math.abs(distance)*.23),easing:'cubic-bezier(.19,.74,.22,1)'})
          snapMotion.onfinish=()=>{snapMotion=null}
        }
      }else if((using3D?cfg.snap3D:cfg.snap)&&(!board||cfg.mini)){
        const edge=(v,l,r)=>v-l<26?l:r-v<26?r:v
        place(edge(x,0,innerWidth-w),edge(y,top,park-h))
      }
      cfg.x=x/Math.max(1,innerWidth-w);cfg.y=(y-top)/Math.max(1,park-h-top)
      save()
    }else if(cancel){fish.react(board?'drop':'idle')}
    else if(!p.held){if(board)fish.react('tap');tap(p.zone)}
    syncAvoidance()
  }
  hit.onpointerdown=down;hit.onpointermove=move
  hit.onpointerup=e=>finish(e)
  hit.onlostpointercapture=hit.onpointercancel=e=>finish(e,true)
  hit.onclick=e=>{if(e.detail===0)tap()}
  hit.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();if(!pos&&!cfg.mini)trigger(cfg.right)}
  // A fast pet drag can suppress the first dock click just like a card swipe.
  if(touch)for(const button of $('dock').children)bindBalanceClose(button)
  $('more').onclick=()=>mode==='prefs'?close():show('prefs')
  $('dock').onpointerenter=over
  $('wallet').onclick=()=>mode==='think'?dismissWallet():show('think')
  function pinControls(){
    const pinned=cfg.walletPinned,hidden=!cfg.cardSize
    $('walletPinned').checked=pinned
    $('pinHelp').hidden=!pinned
    panel.classList.toggle('pinned',pinned)
    $('wallet').title=pinned?'收起余额框并取消常驻':hidden?'余额框已隐藏，点此调整大小':'查看余额和今日用量'
    $('wallet').setAttribute('aria-label',pinned?'取消余额框常驻':hidden?'调整余额框大小':'查看余额')
  }
  $('walletPinned').onchange=e=>{
    cfg.walletPinned=e.target.checked
    if(cfg.walletPinned&&!cfg.cardSize)resizeBalance(touch?70:82)
    pinControls();save();align(panel)
  }
  $('later').onclick=()=>{reminders.snooze();close()}
  $('alertOn').checked=cfg.alertOn
  $('alertPrefs').hidden=!cfg.alertOn
  $('alertOn').onchange=e=>{
    cfg.alertOn=e.target.checked;save()
    $('alertPrefs').hidden=!cfg.alertOn;considerWarning();align(panel)
  }
  $('threshold').value=cfg.threshold
  $('threshold').onchange=e=>{
    if(e.target.value!==''&&Number.isFinite(e.target.valueAsNumber))cfg.threshold=limit(Math.round(e.target.valueAsNumber*100)/100,0,99999)
    e.target.value=cfg.threshold;save();considerWarning()
  }
  if(demo){$('topUp').removeAttribute('href');$('topUp').textContent='充值示例';$('topUp').title='预览不跳转'}
  $('magic').onclick=()=>mode==='quick'?close():show('quick')
  $('allActs').onclick=()=>show('play')
  $('gestures').onclick=()=>show('bind')
  $('settingsBack').onclick=()=>show('prefs')
  function zonePreview(){
    const a=Number($('walkStart').value),b=Number($('walkEnd').value)
    $('walkStartOut').textContent=a+'%'
    $('walkEndOut').textContent=b+'%'
    $('walkTrack').style.setProperty('--left',a+'%')
    $('walkTrack').style.setProperty('--right',(100-b)+'%')
    const room=innerWidth*(b-a)/100-w
    $('zoneHint').textContent=room<32?'范围太窄时会原地休息。试试扩大范围或调小桌宠。':''
    $('zoneHint').hidden=room>=32
    $('tryWalk').disabled=thinking||switching||(cfg.walkMode==='zone'&&room<32)
  }
  function walkControls(){
    const hints={
      free:touch?'随意走走，轻触时停下。':'随意走走，鼠标靠近时停下。',
      zone:'蓝色是散步范围。可以拖到任意位置，散步时会自己走进范围。',
      cross:standalonePet?'一路走到桌面另一侧才休息。':'一路走到对面才休息，经过正文时仍然看得见。',
      pause:'走到中间歇一会儿，再继续走到另一侧。',
      tunnel:island?'原生浮层看不到正文，按路程中间一半估算隧道。网页模式可按正文位置隐身。':
        '走到正文时隐去，走出正文就出现。路上没有正文时全程可见。'
    }
    $('walkMode').value=cfg.walkMode
    $('routeHelp').textContent=hints[cfg.walkMode]
    $('walkZone').hidden=cfg.walkMode!=='zone'
    $('walkStart').value=cfg.walkStart
    $('walkEnd').value=cfg.walkEnd
    $('pauseTime').parentElement.hidden=cfg.walkMode!=='pause'
    $('pauseTime').value=cfg.pauseTime
    $('idleWalk').checked=cfg.idleWalk
    $('idlePrefs').hidden=!cfg.idleWalk
    $('idleDelay').value=cfg.idleDelay
    $('idleHelp').textContent=(standalonePet?'只计算与小鱼机互动的时间。手动动作不受影响。':island?'原生浮层只能感知对小鱼机的操作。网页模式还能感知聊天页的操作。':
      '在当前窗口打字、滚动或移动指针时暂停散步。手动动作不受影响。')+
      (cfg.immersion?'沉浸时会缩小散步。':'')
    zonePreview()
  }
  function applyRoute(){
    life.reset(1)
    lastActivity=performance.now()
    walkControls();save()
    align(panel)
  }
  $('walkMode').onchange=e=>{cfg.walkMode=e.target.value;applyRoute()}
  for(const side of ['walkStart','walkEnd']){
    const range=$(side)
    const constrain=v=>{
      range.value=side==='walkStart'?Math.min(v,cfg.walkEnd-1):Math.max(v,cfg.walkStart+1)
      zonePreview()
    }
    bindOffsetRange(range,constrain,v=>{constrain(v);cfg[side]=range.valueAsNumber;applyRoute()})
  }
  $('tryWalk').onclick=()=>{
    if(thinking||!using3D||switching)return
    trigger('walk')
  }
  $('idleWalk').onchange=e=>{
    cfg.idleWalk=e.target.checked;lastActivity=performance.now()
    walkControls();save();align(panel)
  }
  for(const id of ['idleDelay','pauseTime'])$(id).onchange=e=>{
    cfg[id]=Number(e.target.value);lastActivity=performance.now();save()
  }
  $('resetBinds').onclick=()=>{
    const other=signView()?{single:cfg.single}:{}
    Object.assign(cfg,defaults,other,signView()?{signTap:'talk',previousSignTap:'talk'}:{previousTap:'zone'})
    save();binds()
  }
  $('pin').onclick=()=>{
    if(life.held){life.hold('');close();return}
    cfg.autowalk=!cfg.autowalk
    $('autowalk').checked=cfg.autowalk;life.reset();save();close()
  }
  // The index only scrolls the settings sheet, never the underlying chat.
  const navButtons=Array.from($('prefNav').children)
  const sections=navButtons.map(b=>$(b.getAttribute('aria-controls')))
  let navTarget=null
  function markPrefs(){
    if(mode!=='prefs')return
    const sheet=$('prefs'),edge=sheet.scrollTop+$('prefBar').offsetHeight+20
    let current=0
    sections.forEach((s,i)=>{if(s.offsetTop<=edge)current=i})
    if(sheet.scrollTop>0&&sheet.scrollHeight-sheet.clientHeight-sheet.scrollTop<2)current=sections.length-1
    if(navTarget&&Math.abs(navTarget.at-sheet.scrollTop)<1)current=navTarget.index
    else navTarget=null
    const editor=dom.activeElement
    if(editor?.matches('input[type=number], input[type=text]')&&sheet.contains(editor)){
      const rect=editor.getBoundingClientRect(),group=sections.indexOf(editor.closest('.prefGroup'))
      if(group>=0&&rect.top>=$('prefBar').getBoundingClientRect().bottom&&rect.bottom<=sheet.getBoundingClientRect().bottom)current=group
    }
    navButtons.forEach((b,i)=>{
      if(i===current)b.setAttribute('aria-current','location')
      else b.removeAttribute('aria-current')
    })
  }
  navButtons.forEach((button,i)=>button.onclick=()=>{
    quiet();endSizePreview()
    const sheet=$('prefs')
    sheet.scrollTop=i?sections[i].offsetTop-$('prefBar').offsetHeight:0
    navTarget={index:i,at:sheet.scrollTop}
    markPrefs()
  })
  $('prefs').onscroll=()=>{
    if(chatPreview)quiet()
    if(!sizer.hidden)endSizePreview()
    markPrefs()
  }
  $('rate').onclick=e=>{e.stopPropagation();show('price')}
  // Go's native overlay only forwards touches within the panel. Keep the
  // whole card tappable, including after a flick, without swallowing its links.
  let retryAmount=false
  function walletTap(amount){
    if(!data?.ok&&data&&!fetching&&amount)refresh(true)
    else dismissWallet()
  }
  $('think').onclick=e=>{
    if(!skipClick&&!e.target.closest('button,a'))walletTap(retryAmount||e.target.closest('#sum'))
  }
  $('sum').onkeydown=e=>{
    if(e.key!=='Enter'&&e.key!==' ')return
    e.preventDefault();walletTap(true)
  }
  $('back').onclick=()=>show('think')
  $('playroom').onclick=()=>show('play')
  $('toPrefs').onclick=()=>show($('toPrefs').dataset.back||'prefs')
  for(const b of $('tabs').children)b.onclick=()=>category(b.dataset.cat)
  dom.querySelectorAll('.close').forEach(b=>b.onclick=close)
  if(touch)bindBalanceClose($('think'),target=>{
    if(target.closest('button,a'))return false
    skipClick=false;retryAmount=!!target.closest('#sum')
    return true
  })
  panel.onpointerenter=()=>clearTimeout(popupTimeout);panel.onpointerleave=timer
  $('size').value=cfg.size;$('zoom').textContent=cfg.size+'%'
  $('size').oninput=e=>{
    cfg.size=Number(e.target.value);$('zoom').textContent=cfg.size+'%';layout()
  }
  $('size').onchange=save
  $('spring').value=cfg.spring;$('springValue').textContent=cfg.spring+'%'
  let springTimer=0,springPreview=-1
  function syncBounceRow(){
    const avatar=cfg.christmasPeek&&!island&&!standalonePet
    $('bounceRow').hidden=!board&&!avatar
    $('bounceRow').firstElementChild.textContent=avatar?(board?'点按回弹幅度':'头像回弹幅度'):'静图回弹幅度'
    $('spring').title=avatar?'静图和圣诞头像共用，0% 关闭回弹':'0% 关闭回弹'
  }
  function previewBounce(){
    clearTimeout(springTimer)
    if(mode==='prefs'&&springPreview!==cfg.spring){
      springPreview=cfg.spring
      if(board)fish.react('tap')
      if(cfg.christmasPeek)peek?.bounce()
    }
  }
  $('spring').oninput=e=>{
    cfg.spring=e.target.valueAsNumber;$('springValue').textContent=cfg.spring+'%'
    clearTimeout(springTimer)
    springTimer=setTimeout(previewBounce,95)
  }
  $('spring').onchange=()=>{previewBounce();springPreview=-1;save()}
  $('viewWallet').onclick=$('peek').onclick=e=>{
    if(cfg.cardSize)return show('think')
    resizeBalance(82);save()
    sizePreview(e.currentTarget===$('peek')?$('scaleCard'):$('cardSize'))
  }
  $('placement').onclick=()=>show('position')
  $('posBack').onclick=()=>show('prefs')
  function offsetControls(anchor){
    endSizePreview()
    const kind=frameKind()
    $('boardHint').hidden=!signView()
    $('strokeTint').parentElement.hidden=$('strokeAdjust').parentElement.hidden=kind!=='bubble'||cfg.paper!=='thought-frame'
    $('zoomSign').checked=cfg.zoomSign
    $('papers').hidden=cfg.shape!=='bubble'
    $('faceSettings').hidden=false
    for(const b of $('papers').children)b.setAttribute('aria-pressed',String(b.dataset.paper===cfg.paper))
    for(const b of $('frames').children)b.setAttribute('aria-pressed',String(cfg.shape===b.dataset.shape))
    for(const axis of ['X','Y']){
      const range=$('card'+axis),v=cfg[kind+axis]
      range.max=Math.max(axis==='X'?innerWidth:bottom,Math.abs(v))
      range.min=-range.max
      range.value=v;$('out'+axis).textContent=(v>0?'+':'')+v
    }
    if(anchor){
      align(panel)
      sizePreview(anchor,false,anchor.id==='zero'?'position':'style')
    }
  }
  $('zoomSign').onchange=e=>{cfg.zoomSign=e.target.checked;save();offsetControls(e.target)}
  for(const b of $('frames').children)b.onclick=()=>{
    cfg.shape=b.dataset.shape
    if(signView())cfg.zoomSign=false
    save();offsetControls(b)
  }
  for(const axis of ['X','Y']){
    const range=$('card'+axis)
    bindOffsetRange(range,v=>{
      $('out'+axis).textContent=(v>0?'+':'')+v
      sizePreview(range,false,'position')
    },
      v=>{cfg[frameKind()+axis]=v;save()})
  }
  $('zero').onclick=()=>{const k=savedFrame();cfg[k+'X']=cfg[k+'Y']=0;offsetControls($('zero'));save()}
  $('think').onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||mode!=='think'||e.target.closest('button,a'))return
    skipClick=false
    retryAmount=!!e.target.closest('#sum')
    const kind=frameKind()
    dragCard={id:e.pointerId,x:e.clientX,y:e.clientY,kind,
      holdUntil:e.pointerType==='touch'?e.timeStamp+250:0,
      ox:parseFloat(panel.style.getPropertyValue('--x')),oy:parseFloat(panel.style.getPropertyValue('--y'))}
    $('think').setPointerCapture(e.pointerId)
    clearTimeout(popupTimeout)
  }
  $('think').onpointermove=e=>{
    const a=dragCard
    if(!a||a.id!==e.pointerId||mode!=='think'||a.swipe)return
    const dx=e.clientX-a.x,dy=e.clientY-a.y
    if(!skipClick&&Math.hypot(dx,dy)<(a.holdUntil?8:4))return
    skipClick=true
    // A swipe stays a swipe even when the finger pauses before lifting.
    if(e.timeStamp<a.holdUntil){a.swipe=true;return}
    const gap=a.kind==='board'?0:6
    const edge=innerWidth-panel.offsetWidth*cardScale()-gap
    let left=limit(a.ox+dx,gap,edge)
    if(a.kind==='board'&&cfg.snap)left=left<12?0:edge-left<12?edge:left
    a.offset={x:Math.round(left-baseLeft),
      y:Math.round(limit(a.oy+dy,top,walletBottom()-panel.offsetHeight*cardScale()-gap)-baseTop)}
    align(panel)
  }
  $('think').onpointercancel=$('think').onlostpointercapture=$('think').onpointerup=e=>{
    const a=dragCard
    if(!a||a.id!==e.pointerId)return
    dragCard=null
    if(a.offset&&mode==='think'&&a.kind===frameKind()){
      if(e.type==='pointerup'){
        cfg[a.kind+'X']=a.offset.x;cfg[a.kind+'Y']=a.offset.y;save()
      }
      align(panel)
    }
    if(!panel.matches(':hover'))timer()
  }
  function endSizePreview(){
    clearTimeout(sizeTimer)
    if(sizer.hidden)return
    sizer.hidden=true
    delete sizer.dataset.preview
    delete sizer.dataset.mood
    $('think').hidden=true
    panel.prepend($('think'))
  }
  // Borrow the real display rather than maintaining a second set of prices,
  // account labels and CSS rules. The preview never moves the settings panel.
  function sizePreview(slider,stroke=false,preview=stroke?'stroke':'size',mood=''){
    if(standalonePet){if(stroke)previewChat(slider);return}
    if(!['position','prefs','faces'].includes(mode))return
    if(chatPreview||note.classList.contains('thought'))quiet()
    if(!stroke&&!cfg.cardSize){endSizePreview();return}
    const frame=$('think')
    const changed=sizer.hidden||sizer.dataset.preview!==preview
    if(sizer.hidden)sizer.append(frame)
    sizer.dataset.preview=preview
    sizer.dataset.mood=mood
    sizer.hidden=frame.hidden=false
    const kind=frameKind()
    if(changed){
      setFrame()
      sizer.classList.remove('tailRight','side','below')
      sizer.style.setProperty('--tail','50%')
      sizer.classList.toggle('boardLeft',kind==='board'&&cfg.flip&&x+w/2<innerWidth/2)
    }
    paperUnit();tick();fitReading()
    const r=panel.getBoundingClientRect()
    // Keep the miniature stationary when moving between the two axes.
    const a=positionTrack(preview,slider)
    const scale=cardScale()||1
    let pw=frame.offsetWidth*scale,ph=frame.offsetHeight*scale
    const position=preview==='position'
    if(position){
      const offset={x:$('cardX').valueAsNumber,y:$('cardY').valueAsNumber}
      const {l,t,below,side,shift}=frameBox(kind,pw,ph,scale,offset)
      const cx=x+w/2
      sizer.classList.toggle('boardLeft',kind==='board'&&cfg.flip&&(offset.x?l+pw/2:cx)<innerWidth/2)
      sizer.classList.toggle('tailRight',kind==='bubble'&&cx>l+pw*.5)
      sizer.classList.toggle('side',side)
      sizer.classList.toggle('below',below)
      sizer.style.setProperty('--tail',limit((cx-l)/scale,22,frame.offsetWidth-22)+'px')
      sizer.style.setProperty('--map-x',Math.round(l)+'px')
      sizer.style.setProperty('--map-y',Math.round(t-top)+'px')
      sizer.style.setProperty('--pet-x',Math.round(x+shift)+'px')
      sizer.style.setProperty('--pet-y',Math.round(y-top)+'px')
      sizer.style.setProperty('--pet-w',w+'px')
      sizer.style.setProperty('--pet-h',h+'px')
      if(changed){
        // Take a small snapshot only once per edit. WebGL can drop its last
        // frame, so use the shipped 3D pose without forcing a GPU readback.
        const source=using3D?initialPose:canvas
        positionPet.hidden=kind==='board'||!source.width
        if(!positionPet.hidden){
          positionPet.width=160;positionPet.height=Math.round(160*h/w)
          positionPet.getContext('2d').drawImage(source,0,0,160,positionPet.height)
          positionPet.style.transform=getComputedStyle(canvas).transform
        }
      }
      pw=innerWidth;ph=bottom-top
    }
    sizer.style.width=pw+'px'
    sizer.style.height=ph+'px'
    sizer.style.setProperty('--preview-scale',scale)
    const sideLeft=r.left>innerWidth-r.right
    const above=a.top-top>bottom-a.bottom
    const sideW=(sideLeft?r.left:innerWidth-r.right)-26
    const vertH=(above?a.top-top:bottom-a.bottom)-30
    // Use a stable preview ratio, even if the largest size needs a miniature.
    const maxW=stroke||position||mood||preview==='style'?pw:Math.min(innerWidth-12,kind==='bubble'?520*parseFloat(getComputedStyle(frame).getPropertyValue('--zoom')):701)
    const extra=kind==='bubble'&&activePaper()==='thought-frame'?56:44
    const maxH=position?ph:Math.min(bottom-top,ph*maxW/pw)+extra
    const atSide=sideW>=pw||sideW/maxW>vertH/maxH
    const fit=limit(Math.min((atSide?sideW:innerWidth-16)/maxW,(atSide?bottom-top-8:vertH)/maxH),.06,position?(touch ? .5 : .42):1)
    const pad=Math.max(0,((stroke?172:132)-pw)*fit/2)
    const left=atSide?(sideLeft?r.left-pw*fit-16-pad:r.right+16+pad):(innerWidth-pw*fit)/2
    const upper=atSide?a.top-ph*fit*.46:above?a.top-(ph+extra)*fit-16:a.bottom+16
    setXY(sizer,limit(left,5+pad,innerWidth-pw*fit-5-pad),limit(upper,top,bottom-(ph+extra)*fit-5))
    sizer.style.setProperty('--fit',fit)
    const label=mood?({full:'充足',low:'偏低',empty:'耗尽'})[mood]+'表情预览':
      stroke?'原画气泡 · '+cfg.strokeWidth+' px':Math.round(pw)+' × '+Math.round(ph)+' px'
    sizer.dataset.size=label+(fit<.99?' · 缩略预览':'')
    clearTimeout(sizeTimer)
    if(!stroke||slider.type!=='range'||!slider.matches(':active'))sizeTimer=setTimeout(endSizePreview,1800)
  }
  function positionTrack(preview,anchor){
    const row=anchor.getBoundingClientRect()
    if(preview!=='position')return row
    const first=$('cardX').getBoundingClientRect(),last=$('cardY').getBoundingClientRect()
    return {top:Math.min(first.top,row.top),bottom:Math.max(last.bottom,row.bottom)}
  }
  const strokeInputs=[$('strokeWidth'),$('strokeAdjust')]
  function setStroke(value){
    const width=Number.isFinite(value)?limit(Math.round(value*2)/2,1,8):3
    cfg.strokeWidth=width
    $('sea').style.setProperty('--line-width',width+'px')
    for(const slider of strokeInputs){
      slider.value=width
      slider.setAttribute('aria-valuetext',width+' 像素')
      $(slider.id+'Out').textContent=width+' px'
    }
  }
  const colors=[$('strokeColor'),$('strokeTint')]
  function setStrokeColor(value,editing){
    cfg.strokeColor=/^#[\da-f]{6}$/i.test(value)?value.toLowerCase():initialStroke
    $('sea').style.setProperty('--stroke-color',cfg.strokeColor)
    for(const swatch of colors){
      if(swatch.value!==cfg.strokeColor)swatch.value=cfg.strokeColor
      const hex=$(swatch.id+'Hex')
      if(hex!==editing)hex.value=cfg.strokeColor.toUpperCase()
    }
  }
  setStrokeColor(cfg.strokeColor)
  for(const swatch of colors){
    const hex=$(swatch.id+'Hex'),reset=$(swatch.id+'Reset')
    function paint(value,field){
      setStrokeColor(value,field)
      sizePreview(field,true)
    }
    swatch.oninput=()=>paint(swatch.value,swatch)
    swatch.onchange=()=>{paint(swatch.value,swatch);save()}
    hex.oninput=()=>{
      const code=hex.value.replace(/^#/,'')
      if(/^[\da-f]{6}$/i.test(code))paint('#'+code,hex)
    }
    hex.onchange=()=>{setStrokeColor(cfg.strokeColor);save()}
    hex.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();hex.blur()}
    }
    reset.onclick=()=>{paint(initialStroke,reset);save()}
  }
  setStroke(cfg.strokeWidth)
  for(const slider of strokeInputs){
    slider.oninput=()=>{
      setStroke(slider.valueAsNumber)
      sizePreview(slider,true)
    }
    slider.onchange=save
    slider.onpointerdown=()=>sizePreview(slider,true)
    slider.onpointerup=slider.onpointercancel=slider.onlostpointercapture=()=>{
      if(!previewingStroke())return
      clearTimeout(sizeTimer)
      sizeTimer=setTimeout(endSizePreview,1800)
    }
  }
  function chatControls(){
    const value=chatPercent()
    $('syncChat').checked=cfg.syncChat
    $('chatSize').value=value
    $('chatZoom').textContent=value+'%'
    $('chatSize').setAttribute('aria-valuetext',value?value+'%':'0%，隐藏对话气泡')
    $('testChat').textContent=value?'预览对话':'恢复对话'
    if(!note.hidden&&!note.classList.contains('imageOnly')){
      if(!value&&!note.classList.contains('noticeText'))quiet()
      else align(note)
    }
  }
  function previewChat(anchor){
    endSizePreview()
    if(!chatPercent())return quiet()
    if(!chatPreview){
      quiet()
      note.classList.remove('imageOnly')
      const emote=$('emote')
      emote.hidden=!cfg.stickers
      emote.alt=''
      if(needParent)emote.parentElement.classList.toggle('withArt',cfg.stickers)
      if(cfg.stickers)emote.src=layers.nod
      $('measure').textContent=$('spoken').textContent='有什么问题？我刚好在待机。'
      noteSize=null;note.hidden=false
    }
    chatPreview=anchor;align(note)
    clearTimeout(noteTimeout);noteTimeout=setTimeout(quiet,2200)
  }
  function resizeChat(value){
    if(cfg.syncChat)resizeBalance(value)
    else{cfg.chatSize=value;chatControls()}
  }
  $('chatSize').oninput=e=>{resizeChat(e.target.valueAsNumber);previewChat(e.target)}
  $('chatSize').onchange=save
  $('syncChat').onchange=e=>{
    if(!e.target.checked)cfg.chatSize=cfg.cardSize
    cfg.syncChat=e.target.checked
    chatControls();save();previewChat(e.target)
  }
  $('testChat').onclick=()=>{
    if(!chatPercent()){resizeChat(cfg.syncChat?82:100);save()}
    previewChat($('testChat'))
  }
  function resizeBalance(value){
    cfg.cardSize=limit(Math.round(value),0,160)
    const size=Math.max(referenceSize,cfg.cardSize)
    $('think').style.setProperty('--card',Math.round(438*size/100)+'px')
    $('think').style.setProperty('--bubble',Math.round(3.25*size)+'px')
    panel.style.setProperty('--wallet-scale',cardScale())
    const hidden=cfg.cardSize===0,percent=cfg.cardSize+'%'
    for(const slider of [$('cardSize'),$('scaleCard')]){
      slider.value=cfg.cardSize
      slider.setAttribute('aria-valuetext',hidden?'0%，余额框已隐藏':percent)
    }
    $('scaleOut').textContent=$('cardZoom').textContent=percent
    chatControls()
    $('viewWallet').textContent=$('peek').textContent=hidden?'恢复余额框':'预览余额框'
    if(hidden)cfg.walletPinned=false
    pinControls()
    if(mode==='think'){
      if(hidden){dragCard=null;close()}
      else align(panel)
    }
  }
  resizeBalance(cfg.cardSize)
  $('scaleCard').oninput=$('cardSize').oninput=e=>{
    resizeBalance(e.target.valueAsNumber)
    sizePreview(e.target)
  }
  $('scaleCard').onchange=$('cardSize').onchange=save
  $('think').title=touch?'轻点收起，长按拖动调整位置':'单击收起，拖动调整位置，滚轮调整大小'
  $('think').addEventListener('wheel',e=>{
    if(e.ctrlKey||!e.deltaY||e.shiftKey||e.metaKey)return
    e.stopPropagation();e.preventDefault()
    resizeBalance(cfg.cardSize-Math.sign(e.deltaY));save()
  },{passive:false})
  sounds.mount({section:$('sound'),cfg,save,change:()=>{if(mode==='sound')align(panel)}})
  $('soundSettings').onclick=()=>show('sound')
  $('soundBack').onclick=()=>show('prefs')
  $('rail').checked=cfg.rail
  $('flip').checked=cfg.flip
  $('flip').onchange=e=>{
    cfg.flip=e.target.checked
    place(x,y);save()
  }
  $('rail').onchange=e=>{
    cfg.x=x/Math.max(1,innerWidth-w)
    cfg.rail=e.target.checked
    layout();reflect();save()
  }
  $('symbols').checked=cfg.symbols
  $('matchOptions').hidden=island||standalonePet||!cfg.symbols
  $('symbols').onchange=e=>{
    cfg.symbols=e.target.checked
    $('matchOptions').hidden=island||standalonePet||!cfg.symbols
    fish.setSymbols?.(cfg.symbols);tasks?.sync();save();align(panel)
  }
  $('immersion').checked=cfg.immersion
  $('mouseAvoid').parentElement.hidden=$('avoidHelp').hidden=touch
  $('mouseAvoid').checked=cfg.mouseAvoid
  pet.classList.toggle('avoidEnabled',!touch&&cfg.mouseAvoid)
  $('mouseAvoid').onchange=e=>{
    cfg.mouseAvoid=e.target.checked
    pet.classList.toggle('avoidEnabled',!touch&&cfg.mouseAvoid)
    recalled=altHeld=selecting=false
    syncAvoidance();save()
  }
  $('immersion').onchange=e=>{cfg.immersion=e.target.checked;wake();save();if(using3D)walkControls()}
  function sizeThought(value){
    cfg.thoughtSize=limit(Math.round(value/5)*5,70,150)
    $('thoughtSize').value=cfg.thoughtSize
    $('thoughtZoom').textContent=cfg.thoughtSize+'%'
  }
  sizeThought(cfg.thoughtSize)
  $('thoughtSize').oninput=e=>{
    endSizePreview()
    sizeThought(e.target.valueAsNumber)
    if(!note.classList.contains('thought'))pop('',layers['ponder-face'],true)
    else alignThought()
    clearTimeout(noteTimeout);noteTimeout=setTimeout(quiet,1400)
  }
  $('thoughtSize').onchange=save
  $('thoughtScale').hidden=!cfg.thinkSticker
  $('thinkSticker').checked=cfg.thinkSticker
  $('thinkSticker').onchange=e=>{
    cfg.thinkSticker=e.target.checked
    $('thoughtScale').hidden=!cfg.thinkSticker
    if(!cfg.thinkSticker&&note.classList.contains('thought'))quiet()
    save()
  }
  $('snap').onchange=()=>{cfg[using3D?'snap3D':'snap']=$('snap').checked;save()}
  for(const k of ['typing','chatty','idleChat','stickers','autowalk','styleThink','thinkPet','fast','replyMood']){
    $(k).checked=cfg[k]
    $(k).onchange=()=>{cfg[k]=$(k).checked;save();if(k==='autowalk')life.reset(2);if(k==='fast')fish.setFast?.(cfg.fast);tune();tasks?.sync()}
  }
  function returnHome(){
    if(standalonePet){
      if(pos)finish({pointerId:pos.id},true)
      fish.stopDance?.()
      life.hold('')
      wake()
    }
    close();cfg.x=cfg.y=1;cfg.mini=false;layout();save();fish.react('happy')
  }
  $('home').onclick=returnHome
  $('mini').onclick=$('collapse').onclick=()=>{cfg.mini=true;close();layout();save()}
  function watch(){
    if(document.hidden){hidePriceNotice();watchPrice(Date.now(),false);tune();return}
    if(!island&&!container.isConnected&&ready())host.append(container)
    if(!demo&&!island) {
      const hide=!ready()
      if(container.hidden!==hide)container.hidden=hide
    }
    tune()
    if(container.hidden){watchPrice(Date.now(),false);return}
    peek?.sync()
    if(touch&&!island&&composer!==inputCard())layout()
    restoreWallet()
    if(using3D&&!cfg.mini&&!island&&!pos&&!switching&&cfg.walkMode!=='free'&&
       life.state==='walk'&&JSON.stringify(walkStage())!==stageKey)life.rest(1)
    offerThought()
    tick()
    if(!standalonePet){
      const changedPrice=watchPrice(Date.now(),cfg.priceAlert)
      if(changedPrice)announcePrice(changedPrice)
      if(Date.now()-lastCheck>=(data?.ok?60000:17000))refresh(!data?.ok)
      if(!fetching&&data)considerWarning()
      updates.tick()
    }
    if(fish.isDancing?.())return
    if(cfg.immersion&&!cfg.mini&&!thinking&&!inMenu()&&!pos&&!switching&&note.hidden&&!life.held){
      if(!immersed&&performance.now()-awake>=60000&&!pet.classList.contains('over')){
        if(!walkImmersed())life.rest(2,true)
        immersed=true;pet.classList.add('immersed')
      }
      if(immersed)return
    }
    if(!thinking&&!cfg.mini&&!pos&&!inMenu()&&!life.crossing&&performance.now()>=nextChat){
      nextChat=performance.now()+scriptLines.idleMs
      if(cfg.idleChat&&note.hidden){wake();say(drawLine('idleLines'),scriptLines.bubbleMs,true)}
    }
    if(!thinking&&!sleep&&!pos&&!inMenu()&&!life.held&&!cfg.autowalk&&performance.now()-awake>62000){
      sleep=true;fish.react('sleep')
    }
  }
  const lifetime=new AbortController(),signal=lifetime.signal
  if(typeof desktopHost!=='undefined'&&desktopHost&&!island&&!demo&&!standalonePet)bindDesktopSwitch({$,cfg,signal})
  const desktopUI=standalonePet?bindDesktopUI({$,dom,signal,home:returnHome,sounds}):null
  $('winterPrefs').hidden=island||standalonePet
  const peek=island||standalonePet?null:composerPeek({img:$('composerPeek'),toggle:$('christmasPeek'),src:layers.xmas,
    cfg,save,signal,strip,$,layers,chirp,syncBounceRow})
  function newsList(list,items){
    for(const text of items){
      const line=document.createElement('li')
      line.textContent=text
      list.append(line)
    }
  }
  newsList($('newsItems'),releaseHighlights[buildVersion]||[])
  const recap=releaseRecap[buildVersion]
  if(recap?.length){
    const body=$('newsBody'),jump=$('jumpRecap')
    for(const {title,items} of recap){
      const heading=document.createElement('h3'),list=document.createElement('ul')
      heading.textContent=title
      newsList(list,items)
      body.append(heading,list)
    }
    const first=body.querySelector('h3')
    jump.hidden=false
    jump.onclick=()=>{
      body.scrollTop=body.scrollTop>=first.offsetTop-1?0:first.offsetTop
      body.focus({preventScroll:true})
    }
    body.onscroll=()=>{jump.textContent=body.scrollTop>=first.offsetTop-1?'返回本次 ↑':'近两天回顾 ↓'}
  }
  const updates=updatePanel({$,cfg,key,signal,show,close,save,
    mode:()=>mode,align:()=>align(panel),busy:()=>thinking||taskRunning||switching||!!pos||!!dragCard,
    mayShow:kind=>!inMenu()&&!cfg.mini&&!immersed&&note.hidden&&!container.hidden&&
      (kind==='news'?!life.crossing:!!data&&!fetching)})
  const on=(el,name,fn,capture=false)=>el.addEventListener(name,fn,{signal,capture,passive:true})
  // Use only events delivered to this view. No system hooks or input values.
  const activity=()=>{if(using3D&&cfg.idleWalk)lastActivity=performance.now()}
  for(const event of ['keydown','input','pointerdown','pointermove','wheel','touchmove'])
    on(document,event,activity,true)
  on(document,'visibilitychange',activity)
  on(window,'resize',layout)
  if(touch){
    if(window.visualViewport){
      on(window.visualViewport,'resize',layout)
      on(window.visualViewport,'scroll',layout)
    }
    resizeWatch=new ResizeObserver(()=>{if(container.isConnected)layout()})
    if(island)resizeWatch.observe(host)
    $('immersionHelp').textContent='空闲 1 分钟后缩小、变淡，轻点恢复。'
    $('prefs').lastElementChild.textContent='点 ¥ 看余额，点 ✦ 选动作。按住拖动换位置。'
  }
  if(island){
    // The isolated WebView has no reliable view of the native conversation.
    // Leave all web settings intact but don't watch the invisible web session.
    $('artTabs').querySelector('[data-kind="thinkArt"]').hidden=true
    $('phraseDone').hidden=$('donePopup').parentElement.hidden=true
    for(const id of ['pickThinking','taskPrompt','thinkStickerRow','thoughtScale','thoughtHelp','thoughtHeading','matchOptions'])
      $(id).hidden=true
    for(const id of ['styleThink','thinkPet'])$(id).parentElement.hidden=true
    $('symbolPrefs').querySelector('.caption').textContent='被提起时冒汗，余额偏低时冒出感叹号。'
    $('prefs').lastElementChild.textContent='点 ¥ 看余额，点 ✦ 选动作。思考和任务联动请切到网页模式。'
  }
  on(reduced,'change',reflect)
  on(pet,'focusin',wake)
  on(pet,'pointerenter',wake)
  on(window,'blur',()=>{if(pos)finish({pointerId:pos.id},true)})
  on(document,'visibilitychange',watch)
  on(document,'pointerdown',e=>{if(inMenu()&&!e.composedPath().includes(container))close()},true)
  on(document,'keydown',e=>{if(mode&&e.key==='Escape')pinned()?dismissWallet():close()})
  const leaveWindow=()=>{
    mx=my=-1e4
    altHeld=selecting=recalled=false
    syncAvoidance()
  }
  on(document.documentElement,'pointerleave',leaveWindow)
  if(!touch){
    on(window,'blur',leaveWindow)
    on($('more'),'pointerenter',recallPet)
    on(pet,'focusin',recallPet)
    for(const type of ['keydown','keyup'])on(document,type,e=>{
      if(!cfg.mouseAvoid||e.key!=='Alt'||e.repeat)return
      altHeld=e.type==='keydown'
      syncAvoidance()
      if(altHeld&&near()){wake();over()}
    },true)
    for(const type of ['pointerdown','pointerup','pointercancel'])on(document,type,e=>{
      if(!cfg.mouseAvoid||e.pointerType!=='mouse')return
      selecting=!!e.buttons&&!e.composedPath().includes(pet)
      syncAvoidance()
    },true)
  }
  on(document,'pointermove',e=>{
    if(e.pointerType==='touch')return
    mx=e.clientX;my=e.clientY
    if(cfg.mouseAvoid&&!touch){
      altHeld=e.altKey
      selecting=!!e.buttons&&!pos
      syncAvoidance()
    }
    if(pos||cfg.mini||frame||life.crossing==='tunnel')return
    const a=e.clientX,b=e.clientY
    frame=requestAnimationFrame(()=>{
      frame=0
      if(avoiding)return
      const dx=(a-x-w*.5)/w,dy=(b-y-h*.43)/h
      if(Math.abs(dx)<.62&&Math.abs(dy)<.55)over()
      if(Math.abs(dx)<1.8&&Math.abs(dy)<1.45)wake()
      fish.look((pet.classList.contains('mirror')?-dx:dx)/1.5,dy/1.3)
    })
  },true)
  on(document,'input',e=>{
    if(cfg.mini||board||!cfg.typing||pos||inMenu()||thinking||switching||life.held||reduced.matches||
       document.hidden||container.hidden||!e.target.closest?.(field)||!e.target.closest('#root'))return
    // Observe cadence only. Do not read typed characters or the composer value.
    const now=performance.now()
    if(now-lastTyped>840){inputStart=now;editsInRow=0}
    lastTyped=now
    if(++editsInRow<3||now-inputStart<290||now-lastSignal<340)return
    lastSignal=now
    wake()
    fish.react('type')
  },true)
  let interval
  function answerFace(kind){
    if(!using3D||!cfg.symbols||cfg.mini||disposed||thinking||pos||switching||document.hidden||container.hidden)return
    wake()
    if(kind==='tilt'){life.invoke('tilt');return}
    life.rest(2.2,true)
    fish.react(kind||'glasses')
  }
  fish.ready.then(()=>{
    if(disposed)return
    host.append(container)
    layout()
    peek?.sync()
    if(island)registerPetTouches(host,dom,signal)
    life.connect(fish,using3D);refresh();interval=setInterval(watch,1000)
    if(!island&&!standalonePet)tasks=taskCompanion({root:dom,options:cfg,layers,model:getModel,getPet:()=>({fish,using3D,switching}),lines:scriptLines,picture:taskImage,font:()=>typeface.family,initialPose,
      phrase:n=>phrases.thinking(n),completion:kind=>{phrases.finish();answerFace(kind)},
      wantReaction:()=>!!(cfg.symbols&&cfg.replyMood&&using3D&&!cfg.mini&&!document.hidden&&!container.hidden&&!switching),
      failure:answerFace,
      onRunning(v,rowBounds){
        taskRunning=v
        if(v)updates.yieldToTask()
        pendingThought=v
        if(v)offerThought(rowBounds)
        else if(note.classList.contains('thought'))quiet()
      },
      onMood(v){
        thinking=v;pet.classList.toggle('thinking',v);wake()
        if(using3D)zonePreview()
        const keepThought=taskRunning&&!board&&cfg.thinkPet&&note.classList.contains('thought')
        if(v){fish.stopDance?.();life.rest(1);if(!keepThought)quiet()}
        else{
          if(!keepThought&&note.classList.contains('thought'))quiet()
          life.rest(1.5)
        }
      },
      done(){sounds.finish()}})
    const startup=cfg.three?changeView(true):cfg.board?changeView(false,null,true):null
    if(desktopUI)Promise.resolve(startup).then(desktopUI.ready)
    restoreWallet()
    if(demo&&document.getElementById('tryThink')){
      const selector=document.getElementById('demoThink')
      if(selector){
        cfg.thinkArt=selector.value
        selector.onchange=()=>{
          cfg.thinkArt=selector.value
          $('styleThink').checked=cfg.styleThink=true
          tasks.refresh()
        }
      }
      document.getElementById('tryThink').onclick=()=>{close();tasks.preview(document.getElementById('mockRow'))}
    }
    if(demo&&(innerWidth>650||bottom>=810)){show('think');clearTimeout(popupTimeout)}
  }).catch(dispose)
  function dispose(){
    hidePriceNotice()
    clearTimeout(springTimer)
    if(disposed)return
    resizeWatch?.disconnect()
    if(pos&&hit.hasPointerCapture(pos.id))hit.releasePointerCapture(pos.id)
    pos=null
    clearTimeout(fadeOver);cancelAnimationFrame(frame);snapMotion?.cancel()
    disposed=true;quiet();clearTimeout(sizeTimer);clearTimeout(popupTimeout);clearTimeout(holdTimer);clearInterval(interval)
    lifetime.abort();life.stop();tasks?.destroy();dances.destroy();models.destroy();typeface.destroy();phrases.destroy();sounds.destroy();light.remove();fish.destroy();container.remove()
  }
  return dispose
}
attachPet(startFish,ready)
