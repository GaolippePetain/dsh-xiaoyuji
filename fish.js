/* 小鱼机_deepseek拟人 · 原作者 未腐化。仅供非商业 DeepSeek 拟人二创，须保留原作者署名，禁止敏感内容。
   Original 11 layers from 桌宠图层文件.psd, animated using the user's BUG Clicker motion settings.
   Use a 4:5 canvas. look is [-1,1], hit uses [0,1], and drag uses CSS pixels/s. */
function createFish(canvas, assets, options) {
  'use strict';
  const mini=options?.mini===true;
  const ctx = canvas.getContext('2d');
  const parts = Object.create(null);
  // The task portrait only needs the seated body, open eyes and blink.
  const ids = mini ? ['head1','head3','body1','back','tail','zip','blush']
    : ['head1','head2','head3','head4','head5','body1','body2','back','tail','zip','blush'];
  const {sin, cos, PI, exp, abs, max, min} = Math;
  // Original rig uses an 800-unit canvas. Sprite positions here use the PSD's 2000 units.
  const deg = PI/180, unit = 2.5;
  const rig={
    breath:3.4, amplitude:12, blink:4.2, depth:5, hold:.11, squash:.04,
    patTilt:3*deg, patSway:3, patDuration:1.1, patSize:26, patCount:4,
    beatY:4.5, beatRot:3.6*deg, shadowDepth:6,
    tailPeriod:3.6, tailAmp:25/100*60*deg, tailBones:[.579791,.210050,.210159],
    backBones:[.2,.2,.2,.2,.2], mesh:mini?12:24, lag:.21
  };
  const clamp = (x, lo=0, hi=1) => max(lo, min(hi, x));
  const smooth = x => (x = clamp(x), x*x*(3-2*x));
  const pulse = (t, peak, end) => t < peak ? smooth(t/peak) : smooth((end-t)/(end-peak));
  const time = () => performance.now()/1000;
  const motion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
  let stopped = false, request = 0, prev = 0, born = time(), lastAction = -100;
  let paused=false;
  function setPaused(value){
    if(!mini||stopped||value===paused)return;
    paused=value;
    if(paused){cancelAnimationFrame(request);request=0;}
    else if(prev&&!request)request=requestAnimationFrame(frame);
  }
  let action = 'idle', asleep = false, held = false, lastDrag = -100;
  let gazeX=0, gazeY=0, vx=0, vy=0, side=1, blinkAt=born+rig.blink;
  let lastKey=-100, typingAt=-100, fastUntil=-100, pressedAt=-100;
  let pose='stand', poseSide=-1, posePhase=0, posePace=1, poseAt=born;
  let thinking=false, taskThinking=false, retained='', thoughtAt=born, thoughtSide=1, previewUntil=-100;
  let atoms=[];
  const springs = {};
  function spring(key, target, speed, damping, dt) {
    const k = springs[key] || (springs[key] = {x:0, v:0});
    const steps = Math.ceil(dt*120);
    for (let i=0; i<steps; i++) {
      const h=dt/steps;
      k.v += (speed*speed*(target-k.x) - 2*speed*damping*k.v)*h;
      k.x += k.v*h;
    }
    return k.x;
  }
  function look(x,y) {
    gazeX = clamp(+x || 0,-1,1);
    gazeY = clamp(+y || 0,-1,1);
  }
  function setThinking(enabled) {
    taskThinking=!!enabled;
    updateThinking();
  }
  function updateThinking() {
    const next=taskThinking || retained==='loading' || time()<previewUntil;
    if (stopped || thinking===next) return;
    thinking=next;
    if (thinking) {
      lastKey=-100;
      thoughtAt=time();
      thoughtSide=abs(gazeX)>.2 ? Math.sign(gazeX) : -thoughtSide;
      if (asleep) react('idle');
    }
  }
  function setHeldAction(kind='') {
    if (stopped) return;
    retained=kind;
    action='idle'; asleep=false; lastAction=pressedAt=previewUntil=lastKey=-100;
    updateThinking();
  }
  // The shared controller calls the neutral, seated pose "stand". Only a
  // change of pose starts a new gesture; per-frame updates keep its direction.
  function petPose(state='stand',phase=0,pace=1) {
    const next=state==='tilt' || state==='stretch' ? state : 'stand';
    if (next!==pose) {
      pose=next;
      poseAt=time();
      if (pose==='tilt') poseSide=abs(gazeX)>.13 ? Math.sign(gazeX) : -poseSide;
    }
    posePhase=clamp(+phase || 0);
    posePace=clamp(+pace || 1,.25,2.5);
  }
  function drag(x,y) {
    lastDrag=time();
    if (!held) {action='idle';lastAction=lastDrag;pressedAt=-100;}
    held=true;
    asleep=false;
    vx=clamp((+x || 0)/1050,-1,1);
    vy=clamp((+y || 0)/1050,-1,1);
    if (abs(vx)+abs(vy)>1.1) fastUntil=lastDrag+.48;
  }
  function react(kind) {
    const now=time();
    if (kind==='type') {
      if (thinking || held || retained) return;
      if (now-lastKey>.92) typingAt=now;
      lastKey=now;
      if (asleep) action='idle';
      asleep=false;
      return;
    }
    if (kind==='loading') {
      previewUntil=now+2;
      action='idle'; asleep=false;
      updateThinking();
      return;
    }
    if (previewUntil>0) {previewUntil=-100;updateThinking();}
    if (kind==='drop') {held=false;pressedAt=-100;}
    if (kind==='press' || (kind==='tap' || kind==='hold') && action!=='press') pressedAt=now;
    if (kind==='tap' || kind==='pat' || kind==='happy' || kind==='combo') side *= -1;
    if (kind==='poke') side=abs(gazeX)>.055 ? Math.sign(gazeX) : -side;
    if (kind==='play') side*=-1;
    if (kind==='pat') {
      atoms=Array.from({length:rig.patCount},(_,i)=>({
        dir:side*(i%2?-1:1), size:.63+Math.random()*.47, phase:Math.random()*2*PI,
        delay:i*.079, high:i<2
      }));
    }
    asleep=kind==='sleep';
    action=kind;
    lastAction=now;
  }
  function hit(x,y) {
    if (!(x>=0 && y>=0 && x<1 && y<1) || stopped || !canvas.width || !canvas.height) return false;
    return ctx.getImageData(Math.floor(x*canvas.width), Math.floor(y*canvas.height), 1, 1).data[3] > 54;
  }
  function destroy() {
    if (stopped) return;
    stopped=true;
    thinking=false;
    cancelAnimationFrame(request);
    for (const id of ids) delete parts[id];
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }
  // All sprite offsets use the collar, (1000,1050) in the PSD, as origin.
  function draw(id,x,y) { ctx.drawImage(parts[id],x,y); }
  function star(x,y,r,rotation,color='#ffda63') {
    ctx.save(); ctx.translate(x,y); ctx.rotate(rotation);
    ctx.beginPath();
    for (let i=0;i<8;i++) {
      const a=i*PI/4, radius=r*(i%2?.43:1);
      ctx.lineTo(radius*cos(a),radius*sin(a));
    }
    ctx.closePath(); ctx.lineWidth=14; ctx.lineJoin='round';
    ctx.strokeStyle='#fff'; ctx.stroke(); ctx.fillStyle=color; ctx.fill(); ctx.restore();
  }
  function atom(x,y,r,a) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(a);
    ctx.strokeStyle=ctx.fillStyle='#fff'; ctx.lineWidth=.169*r;
    const transform=ctx.getTransform();
    ctx.shadowBlur=.38*r*Math.hypot(transform.a,transform.b);
    ctx.shadowColor='#478dff';
    for (const sign of [-1,1]) {
      ctx.beginPath();ctx.ellipse(0,0,r,.4*r,sign*PI/4,0,2*PI);ctx.stroke();
    }
    ctx.shadowColor='#fff';ctx.beginPath();ctx.arc(0,0,.18*r,0,PI*2);ctx.fill();
    ctx.restore();
  }
  function bubble(x,y,r,color='rgba(101,201,255,.6)') {
    ctx.save(); ctx.translate(x,y);
    ctx.beginPath(); ctx.arc(0,0,r,0,2*PI);
    ctx.fillStyle=color; ctx.fill();
    ctx.lineWidth=9; ctx.strokeStyle='#efffff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(0,0,r*.62,-2.85,-1.65);
    ctx.lineCap='round'; ctx.stroke(); ctx.restore();
  }
  // Reuse the tap bubbles as a small loading loop in the clear space
  // beside the crown. Reduced motion keeps a stationary status mark.
  function loading(seconds,opacity) {
    ctx.save();
    ctx.translate(572,-794);
    if (mini) ctx.scale(1.32,1.32);
    for (let i=0;i<8;i++) {
      const a=seconds*2*PI/1.2-i*PI/4;
      ctx.globalAlpha=opacity*(1-i*.098);
      bubble(111*cos(a),111*sin(a),35-2.7*i,'#4376ed');
    }
    ctx.restore();
  }
  function eyes(id, x, y) {
    if (id!=='head1' && id!=='head4') return;
    // Reuse the actual irises of the drawing on both sides.
    for (const px of [330.5,715.5]) {
      const py=id==='head4' ? 584 : 637.5;
      const left=px-523, top=py-799;
      ctx.beginPath(); ctx.ellipse(left,top,31,34,0,0,PI*2);
      ctx.fillStyle='#fff'; ctx.fill();
      ctx.drawImage(parts[id],px-31,py-34,62,68,left-31+x*24,top-34+y*11,62,68);
    }
  }
  function effects(kind, t, age, amount) {
    ctx.save();
    if (kind==='pat' && t<1.45) {
      for (const {dir,size,phase,delay,high} of atoms) {
        const u=clamp((t-delay)/rig.patDuration);
        if (!u || u===1) continue;
        const p=1-(1-u)**1.55;
        const x=dir*((high?386:468)+(high?138:173)*p+31*sin(phase+p*4.2));
        const y=(high?-496:-195)-(high?407:475)*p;
        const r=rig.patSize*5*size*(.44+.56*smooth(u/.22));
        ctx.globalAlpha=amount*smooth(u/.12)*smooth((1-u)/.4);
        atom(x,y,r,.14*sin(phase+u*5.2));
      }
    } else if (kind==='poke' && t<.68) {
      const u=clamp(t/.64);
      ctx.globalAlpha=amount*pulse(u,.16,1);
      star(side*(453+120*u),-117-201*u,46,side*u*1.7,'#81e6ff');
      bubble(side*(498+159*u),-47-85*u,32);
    } else if (kind==='combo' && t<1.55) {
      ctx.globalAlpha=amount*pulse(t,.13,1.55);
      for (let i=0;i<3;i++) {
        const a=t*5.5+PI*2*i/3;
        star(cos(a)*493,-795+sin(a)*93,61+sin(a)*14,a+.2);
      }
    } else if ((kind==='tap' || kind==='happy' || kind==='wake') && t<1) {
      for (let i=0;i<3;i++) {
        const u=clamp((t-i*.085)/.75), sign=(i===1?-1:1)*side;
        if (!u || u===1) continue;
        ctx.globalAlpha=amount*pulse(u,.19,1);
        const x=sign*(520+110*u), y=-420-260*u+115*(i-1);
        if (!i || kind==='happy') star(x,y,64-6*i,sign*u*1.8,i===2?'#86f9ff':'#ffdc66');
        else bubble(x,y,i===1?45:27);
      }
    } else if (kind==='sleep') {
      const u=(age*.44)%1;
      ctx.globalAlpha=.9*amount*pulse(u,.28,1);
      ctx.translate(505+90*u,-373-389*u); ctx.rotate(.12);
      ctx.lineCap='round'; ctx.lineJoin='round';
      ctx.beginPath(); ctx.moveTo(-42,-45); ctx.lineTo(44,-45); ctx.lineTo(-42,45); ctx.lineTo(44,45);
      ctx.strokeStyle='#fff'; ctx.lineWidth=39;ctx.stroke();
      ctx.strokeStyle='#526dd6'; ctx.lineWidth=19;ctx.stroke();
    }
    ctx.restore();
  }
  // Bend only the lengths below the pin. Integration along each bone keeps the
  // fins and hair attached. Adjacent texture bands overlap by one device pixel.
  function flex(id,x,y,pin,base,angles,bones,scale) {
    const source=parts[id], w=source.width, h=source.height;
    const start=pin-y, length=h-start, segments=rig.mesh, size=length/segments;
    const over=min(8,1.16/scale);
    ctx.save();ctx.translate(0,pin);ctx.rotate(base);
    ctx.drawImage(source,0,0,w,start+over,x,-start,w,start+over);
    let xx=0, yy=0, b=0, u0=0;
    for (let i=0;i<segments;i++) {
      const u=(i+.5)/segments;
      while (b<bones.length-1 && u>u0+bones[b]) u0+=bones[b++];
      const angle=angles[b]+(angles[b+1]-angles[b])*smooth((u-u0)/bones[b])-base;
      const dx=-sin(angle), dy=cos(angle), sh=size+(i===segments-1?0:over);
      ctx.save(); ctx.transform(1,0,dx,dy,xx,yy);
      ctx.drawImage(source,0,start+i*size,w,sh,x,0,w,sh);
      ctx.restore();
      xx+=size*dx; yy+=size*dy;
    }
    ctx.restore();
  }
  function frame(ms,first) {
    if (stopped || (paused&&!first)) return;
    const now=ms/1000, t=max(0,now-lastAction), keyTime=max(0,now-lastKey);
    const dancing=retained==='dance' || action==='dance' && t<3.6;
    const active=held || dancing || action==='hold' || t<1.75 || now-typingAt<.35;
    const reduced=!!motion.matches, rate=reduced?10:mini?20:active?60:asleep?12:thinking||keyTime<1.15?30:24;
    if (!first && now-prev < 1/rate-.001) {request=requestAnimationFrame(frame);return;}
    const dt=first?.016:clamp(now-prev,0,.08);
    prev=now;
    request=paused?0:requestAnimationFrame(frame);
    if (!canvas.width || !canvas.height || (!first && !canvas.offsetWidth)) return;
    const age=now-born, m=reduced?0:1, a=age*m;
    if (previewUntil>0 && now>=previewUntil) {previewUntil=-100;updateThinking();}
    const impulse=(name,peak,end) => m*(action===name ? pulse(t,peak,end) : 0);
    const down=action==='press' || action==='hold';
    const pressTime=max(0,now-pressedAt);
    const press=m*(down || action==='tap' ? smooth(pressTime/.052)*(down?1:smooth((.255-pressTime)/(.255-rig.hold))) : 0);
    const pop=impulse('tap',.275,.47);
    const shake=action==='hold' ? m*smooth(t/.14)*sin(t*49) : 0;
    const pat=impulse('pat',.2,1.19), combo=impulse('combo',.105,1.45);
    const poke=impulse('poke',.105,.34)-.33*impulse('poke',.325,.57);
    const play=impulse('play',.21,1.72);
    const flick=play*side*sin(t*10.7-.28);
    const land=impulse('drop',.136,.345), rebound=impulse('drop',.33,.59);
    const wake=impulse('wake',.22,.72), happy=impulse('happy',.32,1);
    const beat=t/.45, beatNum=Math.floor(beat), phase=beat-beatNum;
    const nod=dancing ? m*pulse(phase,.24,1) : 0;
    const alt=nod*(beatNum%2?1:-1);
    const snooze=spring('sleep',asleep?1:0,8,.86,dt);
    const carried=spring('carry',held?1:0,20,.83,dt);
    const lift=clamp(carried+happy);
    const v=held ? exp(-max(0,now-lastDrag-.05)*10)*m : 0;
    const dx=spring('dx',vx*v,10,.54,dt), dy=spring('dy',vy*v,10,.6,dt);
    // Relax the idle pose before an interaction, then ease back to it.
    const resting=!held && !asleep && !down && !dancing &&
      (action==='idle' || t>(action==='play'?1.72:action==='wake'?.72:1.42));
    // A run of input is one gentle reading gesture. More keystrokes extend
    // its duration without restarting the scan or forcing the eyes shut.
    const reading=resting && !thinking && !retained && pose==='stand';
    const key=clamp(spring('reading',reading?m*smooth((.92-keyTime)/.42):0,reading?12:21,.94,dt));
    const scan=key*sin(a*2.5);
    // Gaze leads the head. Direct gestures interrupt the pose, then release it.
    const pondering=thinking && resting && pose==='stand';
    const focus=clamp(spring('focus',pondering?m:0,pondering?9:22,.89,dt));
    const phaseOfThought=2*PI*max(0,now-thoughtAt)/6.8;
    const glance=thoughtSide*(2*smooth(.5+.85*cos(phaseOfThought+.24))-1);
    const thoughtLean=focus*thoughtSide*(2*smooth(.5+.66*cos(phaseOfThought))-1);
    const gx=spring('x',asleep ? 0 : m*(gazeX*(1-.81*focus-.64*key)+.78*focus*glance+.38*scan),16,.92,dt);
    const gy=spring('y',asleep ? 0 : m*(gazeY*(1-.84*focus-.74*key)-focus*(.79+.1*sin(a*2.3))+.56*key),16,.92,dt);
    const poseAge=max(0,now-poseAt)*posePace;
    const drift=sin(2*PI*posePhase+poseAge*1.65);
    const wonder=spring('wonder',resting && pose==='tilt' ? m*poseSide*(.9+.1*drift) : 0,
      resting?9*posePace:21,.82,dt);
    const stretch=spring('stretch',resting && pose==='stretch' ? m*(.91+.09*drift) : 0,
      resting?7*posePace:22,.9,dt);
    const duck=side*poke;
    const breath=m*sin(2*PI*a/rig.breath);
    const sway=m*(.4*sin(a*1.72)+.55*sin(a*1.18+.8));
    const wobble=combo*sin(t*15)*side+land*.5*sin(t*23);
    const compression=.086*land-.025*rebound+.017*nod-.079*stretch+.014*poke;
    const zoom=.975;
    const leg=706+218*lift;
    // Keep the crown inside the frame even at the top of a hop while inhaling.
    const floor=1734+lift*(113+dy*44)-happy*54-21*rebound;
    const neck=floor-zoom*leg*(1-compression)-breath*rig.amplitude*1.16;
    const tilt=(.007*sway+.036*gx+rig.patTilt*pat*(.82*gx+.56*side*sin(t*8))+
      .095*wobble-.032*side*pop-.074*dx+.116*snooze+alt*rig.beatRot+
      .2*wonder-.145*duck+.044*flick-.039*stretch+.176*thoughtLean+.035*scan)*m;
    const headAngle=spring('tilt',tilt,19,.8,dt);
    const trailing=spring('trail',headAngle-dx*.047,10,.61,dt);
    const headY=9*gy-breath*rig.amplitude*.82+rig.depth*14*press-16*pop+31*land+
      10*pat+(15+4*sin(a*4.4))*key+44*snooze-19*wake+rig.beatY*9*nod+
      10*abs(wonder)-15*stretch+15*poke-10*play-18*focus;
    const jitter=held && now<fastUntil ? m*sin(a*24) : 0;
    const headX=17*gx+4*sway+21*wobble-15*dx+6*shake+9*jitter+pat*rig.patSway*unit*sin(9*t)+
      32*wonder-47*duck+8*flick+16*thoughtLean;
    const bodyAngle=(.004*sway+.024*wobble+.008*gx+alt*.021+.028*wonder-.025*duck-.017*flick+.019*thoughtLean)*(1-lift)+dx*.238*lift;
    const bodyX=shake*2.5*unit;
    if (now>blinkAt+.121) blinkAt=now+rig.blink-.121;
    const blinking=!reduced && (now>blinkAt || (dancing && beatNum%2 && phase<.22));
    let face='head1';
    if (held) face='head5';
    else if (asleep || action==='drop' && t<.215) face='head3';
    else if (action==='combo' && t<1.24) face='head5';
    else if (action==='poke' && t<.185) face='head3';
    else if (action==='poke' && t<.41) face='head2';
    else if (action==='poke' && t<.75 || action==='play' && t<.94) face='head4';
    else if (down || action==='tap' && pressTime<.256 || action==='wake' && t<.35 || action==='drop' && t<.46) face='head2';
    else if (action==='pat' && t<.99 || action==='happy' && t<.9) face='head4';
    else if (blinking) face='head3';
    else if (resting && abs(wonder)>.53) face='head4';
    else if (resting && stretch>.57) face=poseAge<1.32?'head3':'head4';

    const scale=min(canvas.width/1600,canvas.height/2000);
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.setTransform(scale,0,0,scale,canvas.width*.5,canvas.height-2000*scale);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='medium';
    ctx.translate(0,neck);ctx.scale(zoom,zoom);

    // r2 / back. Five softly coupled lengths hang from the crown.
    ctx.save();
    ctx.translate(headX*.81,headY*.86);
    ctx.rotate(headAngle*.78);
    const hair=[0];
    let drive=.55*(trailing-headAngle)+.06*dx+.006*sway+.016*alt-.021*side*pat;
    for (let i=0;i<5;i++) {
      drive=spring('hair'+i,drive,18-i,.78,dt);
      hair.push(drive*(i+1)*.23);
    }
    flex('back',-578,-863,-375,0,hair,rig.backBones,scale);
    ctx.restore();

    // r3 / white tail, pivot near (397,437). Preserve its full 1250-pixel
    // length when seated so both pale fins extend beneath the shoes.
    const wag=(delay)=>m*sin(2*PI*(a-delay)/rig.tailPeriod)*rig.tailAmp*(1-.45*snooze)*(1-.72*play);
    const kick=.107*side*(press-pop)+.115*pat*sin(t*10)+.082*wobble+.052*alt+.051*scan+
      .414*flick-.098*duck+.046*wonder+.057*focus*sin(a*3.5-.6)-.032*thoughtLean;
    const lean=dx*.255;
    const root=spring('tailRoot',.26*wag(0)+lean+.31*kick,13,.78,dt);
    const mid=spring('tailMid',.68*wag(.08)+lean+.83*kick,12,.71,dt);
    const tip=spring('tailTip',1.07*wag(rig.lag)+lean+kick,11,.65,dt);
    const fin=spring('tailFin',1.25*wag(2*rig.lag)+lean+1.3*kick,10,.62,dt);
    const base=clamp(.32*tip,-.118,.118);
    ctx.save();
    ctx.translate(headX*.36,0);
    const room=(1985-neck)/zoom-42.5-418*abs(sin(base));
    ctx.translate(0,42.5);
    ctx.scale(1,min(1,room/873.5));ctx.translate(0,-42.5);
    flex('tail',-503,-334,42.5,base,[root,mid,tip,fin],rig.tailBones,scale);
    ctx.restore();

    // Body and r1 / fish-shaped zipper.
    ctx.save();
    if (lift<.99) {
      ctx.save();ctx.globalAlpha=.34*(1-lift);
      ctx.fillStyle='#000';ctx.beginPath();
      ctx.ellipse(0,(floor-neck)/zoom-13,439,rig.shadowDepth*unit*1.5,0,0,2*PI);ctx.fill();
      ctx.restore();
    }
    ctx.translate(bodyX,0);
    ctx.rotate(bodyAngle);
    const standing=held || happy>.195 || carried>.38;
    ctx.scale(1+compression*.51,leg/(standing?924:706)*(1-compression));
    if (standing) draw('body2',-609,0);
    else draw('body1',-449,0);
    const zip=spring('zip',.53*dx+.23*side*(press-pop)+.29*pat*sin(t*9)+.28*wobble+.23*alt+.068*scan+
      .14*flick-.21*duck+.052*wonder,14,.41,dt);
    ctx.translate(0,49);
    ctx.rotate(clamp(zip,-55*deg,55*deg)-bodyAngle*.38);
    draw('zip',-45,0);
    ctx.restore();

    // Front hair, expression and r4 / floating cheek tint, in local head space.
    ctx.save();
    ctx.translate(headX,headY);
    ctx.rotate(headAngle);
    const squash=rig.squash*press+compression*.28+.032*poke;
    ctx.scale(1+squash*.48,1-squash);
    ctx.save();
    ctx.shadowColor='rgba(0,0,0,.30)';
    ctx.shadowOffsetY=rig.shadowDepth*unit*scale;
    draw(face,-523,-799);
    ctx.restore();
    eyes(face,gx,gy);
    const huePhase=2*PI*a/7;
    ctx.globalAlpha=.88+.12*pat;
    draw('blush',-399+unit*(3+5*sin(huePhase)),-76+unit*(3+5*cos(huePhase)));
    ctx.restore();
    if (!held && !reduced) effects(action,t,age,1);
    if (pondering) loading(m*max(0,now-thoughtAt),reduced?1:smooth((now-thoughtAt)/.15));
    ctx.setTransform(1,0,0,1,0,0);
  }
  const ready=Promise.all(ids.map(id=>new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>{ if (!stopped) parts[id]=image; resolve(); };
    image.onerror=()=>reject(new Error('无法加载小鱼机图层 '+id));
    image.src=assets[id];
  }))).then(()=>{
    if (stopped) return;
    born=time();blinkAt=born+rig.blink;
    frame(born*1000,true);
  });
  return {ready,react,look,petPose,setThinking,setHeldAction,drag,hit,setPaused,destroy};
}

