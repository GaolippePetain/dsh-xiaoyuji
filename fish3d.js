// Local-only VRM 1.0 viewer for 小鱼机deepseek v0.3 by 未腐化UNROT.
// Original model bytes are supplied by the user. No assets are embedded here.
(function(){
'use strict'
const {sin,cos,min,max,abs,exp,PI}=Math
const bound=(x,l=0,h=1)=>max(l,min(h,x))
const ease=x=>(x=bound(x),x*x*(3-2*x))
const pulse=(x,rise,fall)=>ease(x/rise)*ease((fall-x)/(fall-rise))
const now=()=>performance.now()*.001
const fail=()=>{throw Error('请选择未腐化UNROT 的小鱼机 VRM v0.3 原文件')}
function parse(buffer){
  const v=new DataView(buffer)
  if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==buffer.byteLength)fail()
  const len=v.getUint32(12,true),offset=28+len
  if(len>1000000||v.getUint32(offset-4,true)!==0x004e4942)fail()
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,len)))
  const meta=doc.extensions?.VRMC_vrm?.meta
  if(!meta||meta.name!=='小鱼机deepseek'||meta.version!=='0.3'||doc.nodes.length!==42||doc.skins.length!==1||doc.meshes.length!==2)fail()
  const bytes=doc.bufferViews
  function read(i){
    const a=doc.accessors[i],b=bytes[a.bufferView]
    const T=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType]
    const size=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16})[a.type]
    if(!T||!size||b.byteStride||a.sparse||a.count>100000)fail()
    return new T(buffer,offset+(b.byteOffset||0)+(a.byteOffset||0),size*a.count)
  }
  const skin=doc.skins[0],ib=read(skin.inverseBindMatrices)
  const parents=[]
  doc.nodes.forEach((n,i)=>n.children?.forEach(c=>parents[c]=i))
  const rig=skin.joints.map((n,i)=>{
    const a=ib.subarray(i*16,i*16+16)
    // Invert the rigid rest transform to recover each authored joint pivot.
    const pivot=[0,4,8].map(k=>-(a[k]*a[12]+a[k+1]*a[13]+a[k+2]*a[14]))
    const parent=skin.joints.indexOf(parents[n])
    if(parent>=i)fail()
    return {n,parent,pivot}
  })
  if(rig.length!==39)fail()
  const pieces=[]
  doc.meshes.forEach((m,meshIndex)=>{
    for(const p of m.primitives){
      const a=p.attributes
      const xyz=read(a.POSITION),normals=read(a.NORMAL)
      const morphs=[]
      p.targets?.forEach((t,i)=>{
        if(doc.accessors[t.POSITION].max?.some(x=>x>1e-5)||doc.accessors[t.POSITION].min?.some(x=>x< -1e-5))
          morphs.push({i,last:0,dp:read(t.POSITION),dn:t.NORMAL==null?new Float32Array(xyz.length):read(t.NORMAL)})
      })
      pieces.push({meshIndex,mat:p.material,xyz,normals,uv:read(a.TEXCOORD_0),idx:read(p.indices),
        joints:read(a.JOINTS_0),weights:read(a.WEIGHTS_0),morphs,dp:xyz.slice(),dn:normals.slice()})
    }
  })
  const b=bytes[doc.images[0].bufferView]
  const image=new Blob([new Uint8Array(buffer,offset+b.byteOffset,b.byteLength)],{type:'image/png'})
  return {rig,pieces,image}
}
function multiply(dst,a,b){
  for(let k=0;k<16;k+=4){
    const x=b[k],y=b[k+1],z=b[k+2],w=b[k+3]
    for(let r=0;r<4;r++)dst[k+r]=a[r]*x+a[4+r]*y+a[8+r]*z+a[12+r]*w
  }
}
function rotateAt(m,p,a,q){
  if(q){
    const [x,y,z,w]=q
    m[0]=1-2*(y*y+z*z);m[1]=2*(x*y+z*w);m[2]=2*(x*z-y*w);m[3]=0
    m[4]=2*(x*y-z*w);m[5]=1-2*(x*x+z*z);m[6]=2*(y*z+x*w);m[7]=0
    m[8]=2*(x*z+y*w);m[9]=2*(y*z-x*w);m[10]=1-2*(x*x+y*y);m[11]=0
  }else{
    const x=a[0],y=a[1],z=a[2],u=sin(x),v=sin(y),w=sin(z),U=cos(x),V=cos(y),W=cos(z)
    // Y*X*Z in rest coordinates. The order lets the elbows and knees flex in their own plane.
    m[0]=V*W+v*u*w;m[1]=U*w;m[2]=V*u*w-v*W;m[3]=0
    m[4]=v*u*W-V*w;m[5]=U*W;m[6]=v*w+V*u*W;m[7]=0
    m[8]=v*U;m[9]=-u;m[10]=V*U;m[11]=0
  }
  for(let j=0;j<3;j++)m[12+j]=p[j]-m[j]*p[0]-m[4+j]*p[1]-m[8+j]*p[2]+(a[3+j]||0)
  m[15]=1
}
function makePose(rig,pieces){
  const palette=new Float32Array((rig.length+2)*16),temp=new Float32Array(16)
  const fins=pieces.filter(piece=>piece.mat===3||piece.mat===4)
  const blocks=rig.map((j,i)=>palette.subarray(i*16,i*16+16))
  // The ! and spinner can extend above the frame at the pet's normal size.
  // Give each symbol its own transform. Clone the joint stream so a later
  // viewer can reuse the same VRM bytes without inheriting these bindings.
  const head=blocks[rig.findIndex(j=>j.n===14)]
  const mark=palette.subarray(-32,-16),spinner=palette.subarray(-16)
  for(const p of pieces){
    if(p.meshIndex!==1)continue
    const ring=p.mat===9
    const target=p.morphs.find(m=>m.i===(ring?4:8))
    if(!target)continue
    // The extra neutral plane in the spinner mesh belongs to another
    // morph. Do not expand it across the floor during simultaneous tears.
    if(ring)p.morphs=[target]
    p.joints=p.joints.slice()
    for(let i=0,j=0;i<target.dp.length;i+=3,j+=4){
      if(target.dp[i]||target.dp[i+1]||target.dp[i+2])p.joints[j]=rig.length+(ring?1:0)
    }
  }
  const channels=Array.from({length:42},()=>new Float32Array(6))
  const weights=[new Float32Array(22),new Float32Array(9)]
  return {channels,weights,palette,solve(rotations){
    rig.forEach(({pivot,parent,n},i)=>{
      rotateAt(temp,pivot,channels[n],rotations?.[n])
      if(parent<0)blocks[i].set(temp)
      else multiply(blocks[i],blocks[parent],temp)
    })
    // The forked fin can arc farther than the hands during a dance. Keep
    // both tips inside the transparent frame even with a rapid gaze change.
    let left=0,right=0,bottom=0,top=0
    for(const p of fins){
      for(let i=0,j=0;i<p.xyz.length;i+=3,j+=4){
        const x=p.xyz[i],y=p.xyz[i+1],z=p.xyz[i+2]
        let X=0,Y=0
        for(let u=0;u<4;u++){
          const w=p.weights[j+u]
          if(w<.00001)continue
          const b=blocks[p.joints[j+u]]
          X+=(b[0]*x+b[4]*y+b[8]*z+b[12])*w
          Y+=((b[1]-.061*b[2])*x+(b[5]-.061*b[6])*y+(b[9]-.061*b[10])*z+b[13]-.061*b[14])*w
        }
        left=min(left,X);right=max(right,X);bottom=min(bottom,Y);top=max(top,Y)
      }
    }
    const side=.921
    const sx=max(0,-side-left)-max(0,right-side)
    const sy=max(0,-.018-bottom)-max(0,top-2.31)
    if(sx||sy)for(const b of blocks){b[12]+=sx;b[13]+=sy}
    if(weights[1][8]){
      // Follow the crown, with a slight outward tilt. Keep the symbol
      // legible in profile and above the hair when the head turns.
      const x=bound(head[4]*1.96+head[12]+.67,.39,.785)
      const y=min(2.05,head[5]*2.06+head[13]-.061*(head[6]*2.06+head[14]))
      const angle=-.18+head[1]*.4,c=cos(angle),s=sin(angle)
      mark.set([c,s,0,0,-s,c,0,0,0,0,1,0,x+s*2.445,y-c*2.445+.061*.8,.8,1])
    }else mark.set(head)
    if(weights[1][4]){
      // The v0.3 ring has a radius of .292 in the head's XY plane.
      // Limit its projected centre during a stretch or an upward glance.
      spinner.set(head)
      const x=head[4]*1.943+head[8]*.547+head[12]
      const y=head[5]*1.943+head[9]*.547+head[13]-.061*(head[6]*1.943+head[10]*.547+head[14])
      spinner[12]+=bound(x,-.64,.64)-x
      spinner[13]+=min(0,2.02-y)
    }
  }}
}
function vertexMorph(p,weights){
  // The VAO already holds the last deformation. A bone-only pose does not
  // invalidate it. Ignore sub-pixel spring tails but always restore exact zero.
  let dirty=false
  for(const m of p.morphs){
    const k=weights[m.i]
    if(k!==m.last&&(!k||abs(k-m.last)>1e-5)){dirty=true;break}
  }
  if(!dirty)return false
  p.dp.set(p.xyz);p.dn.set(p.normals)
  for(const m of p.morphs){
    const k=m.last=weights[m.i]
    if(!k)continue
    for(let i=0;i<p.dp.length;i++){
      p.dp[i]+=m.dp[i]*k
      p.dn[i]+=m.dn[i]*k
    }
  }
  return true
}
function graphics(canvas,model,bitmap){
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,powerPreference:'low-power',depth:true,stencil:false})
  if(!gl)return software(canvas,model,bitmap)
  const vs=`#version 300 es
  precision highp float;
  layout(location=0) in vec3 pos;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec2 uv;
  layout(location=3) in vec4 joint;
  layout(location=4) in vec4 weight;
  uniform mat4 bone[41];
  uniform vec2 view;
  uniform float edge;
  uniform int material;
  out vec2 texcoord;
  out vec3 n;
  out vec3 world;
  void main(){
    if(material==-1) {
      vec2 xy=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);
      gl_Position=vec4(xy,0.97,1.0);
      texcoord=xy;
      n=vec3(0.0);world=vec3(0.0);
      return;
    }
    mat4 skin=bone[int(joint.x)]*weight.x+bone[int(joint.y)]*weight.y+bone[int(joint.z)]*weight.z+bone[int(joint.w)]*weight.w;
    n=normalize(mat3(skin)*normal);
    world=(skin*vec4(pos,1.0)).xyz;
    vec3 p=world+n*edge;
    gl_Position=vec4(p.x*view.x,(p.y-p.z*.061-1.145)*view.y,-(p.z+p.y*.061)*.31 + edge*.42,1.0);
    texcoord=uv;
  }`
  const fs=`#version 300 es
  precision highp float;
  precision highp int;
  uniform sampler2D atlas;
  uniform int material;
  uniform float edge;
  uniform float shade;
  uniform float turn;
  in vec2 texcoord;
  in vec3 n;
  in vec3 world;
  out vec4 color;
  void main(){
    if(material==-1){
      vec2 uv=(texcoord-vec2(0.,-.935))*vec2(2.3,20.);
      float alpha=(1.-smoothstep(.05,1.,dot(uv,uv)))*.27*shade;
      color=vec4(vec3(.12,.18,.40)*alpha,alpha);
      return;
    }
    if(edge>0.){color=material==0?vec4(.49,.34,.40,1.):vec4(.16,.23,.47,1.);return;}
    vec2 uv=texcoord;
    if(material==9)uv=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*(uv-.5)+.5;
    vec4 sampleColor=texture(atlas,uv);
    vec3 c=sampleColor.rgb;
    float alpha=material==9?sampleColor.a:1.;
    if(alpha<.05)discard;
    vec3 normal=normalize(n);
    float light=dot(normal,normalize(vec3(-.42,.72,.68)));
    float lit=smoothstep(-.18,.28,light);
    float rim=pow(1.-abs(normal.z),3.);
    bool hair=material==3||material==4;
    if(material==0||hair||(material>=5&&material<=7)){
      float f=material==0?.28:1.;
      vec3 diffuse=mix(vec3(.76,.81,.94),vec3(1.04,1.035,1.025),lit);
      vec3 fill=vec3(.07,.11,.14)*rim*smoothstep(-.2,.6,normal.y);
      if(hair)fill+=vec3(.034,.053,.115)*pow(max(dot(normal,normalize(vec3(-.4,.6,.75))),0.),16.);
      c=mix(c,c*diffuse+fill,f);
    }
    color=vec4(c*alpha,alpha);
  }`
  const disposers=[]
  function keep(obj,name){disposers.push(()=>gl['delete'+name](obj));return obj}
  function shader(kind,src){
    const s=keep(gl.createShader(kind),'Shader')
    gl.shaderSource(s,src);gl.compileShader(s)
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('3D 着色器编译失败 '+gl.getShaderInfoLog(s))
    return s
  }
  const program=keep(gl.createProgram(),'Program')
  gl.attachShader(program,shader(gl.VERTEX_SHADER,vs));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fs))
  gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('3D 程序链接失败 '+gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const uni=s=>gl.getUniformLocation(program,s)
  const bones=uni('bone[0]'),material=uni('material'),edge=uni('edge'),view=uni('view'),shade=uni('shade'),turn=uni('turn')
  const tex=keep(gl.createTexture(),'Texture')
  gl.bindTexture(gl.TEXTURE_2D,tex)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.generateMipmap(gl.TEXTURE_2D)
  for(const p of model.pieces){
    p.vao=keep(gl.createVertexArray(),'VertexArray')
    gl.bindVertexArray(p.vao)
    const buffer=(arr,target=gl.ARRAY_BUFFER,usage=gl.STATIC_DRAW)=>{
      const id=keep(gl.createBuffer(),'Buffer')
      gl.bindBuffer(target,id);gl.bufferData(target,arr,usage);return id
    }
    buffer(p.idx,gl.ELEMENT_ARRAY_BUFFER)
    p.bufs=[p.dp,p.dn,p.uv,p.joints,p.weights].map((arr,i)=>{
      const id=buffer(arr,gl.ARRAY_BUFFER,i<2&&p.morphs.length?gl.DYNAMIC_DRAW:gl.STATIC_DRAW)
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,[3,3,2,4,4][i],i===3?gl.UNSIGNED_BYTE:gl.FLOAT,false,0,0)
      return id
    })
  }
  gl.bindVertexArray(null)
  gl.clearColor(0,0,0,0)
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL)
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  const order=model.pieces.slice().sort((a,b)=>a.mat-b.mat)
  function draw(p){
    gl.bindVertexArray(p.vao)
    gl.uniform1i(material,p.mat)
    gl.drawElements(gl.TRIANGLES,p.idx.length,gl.UNSIGNED_SHORT,0)
  }
  function render(pose,t){
    gl.viewport(0,0,canvas.width,canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniform2f(view,canvas.height/canvas.width/1.195,1/1.195)
    gl.uniformMatrix4fv(bones,false,pose.palette)
    gl.uniform1f(shade,pose.shadow)
    gl.uniform1f(turn,-t*4.5)
    gl.uniform1i(material,-1);gl.drawArrays(gl.TRIANGLES,0,3)
    for(const p of order){
      if(!p.morphs.length||(p.mat===9&&pose.weights[1][4]===0))continue
      if(!vertexMorph(p,pose.weights[p.meshIndex]))continue
      gl.bindBuffer(gl.ARRAY_BUFFER,p.bufs[0]);gl.bufferSubData(gl.ARRAY_BUFFER,0,p.dp)
      gl.bindBuffer(gl.ARRAY_BUFFER,p.bufs[1]);gl.bufferSubData(gl.ARRAY_BUFFER,0,p.dn)
    }
    gl.enable(gl.CULL_FACE);gl.cullFace(gl.FRONT)
    gl.uniform1f(edge,.006)
    for(const p of order)if(p.mat===0||p.mat>=3&&p.mat<=7)draw(p)
    gl.disable(gl.CULL_FACE);gl.uniform1f(edge,0)
    for(const p of order)if(p.mat!==9||pose.weights[1][4]>0)draw(p)
    gl.bindVertexArray(null)
  }
  return {render,destroy(){
    for(const dispose of disposers.reverse())dispose()
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }}
}

// For hosts with GPU acceleration disabled, deform the same meshes and
// rasterize their triangles into a small z-buffer. No pre-rendered poses.
function software(canvas,model,bitmap){
  const dst=canvas.getContext('2d',{alpha:true})
  if(!dst)throw Error('此窗口未提供可用的图形上下文')
  const source=document.createElement('canvas')
  const aw=source.width=bitmap.width,ah=source.height=bitmap.height
  const s=source.getContext('2d',{willReadFrequently:true})
  s.drawImage(bitmap,0,0)
  const atlas=s.getImageData(0,0,aw,ah).data
  const surface=document.createElement('canvas')
  const ctx=surface.getContext('2d')
  let W,H,image,rgba,zbuf
  function resize(){
    H=surface.height=min(420,canvas.height)
    W=surface.width=Math.round(H*canvas.width/canvas.height)
    image=ctx.createImageData(W,H)
    rgba=image.data
    zbuf=new Float32Array(W*H)
  }
  const order=model.pieces.slice().sort((a,b)=>a.mat-b.mat)
  for(const p of order)p.screen=new Float32Array(p.xyz.length/3*6)
  function project(p,pose,t){
    const b=pose.palette,q=p.screen,uv=p.uv
    const xyz=p.dp,n=p.dn,rot=-t*4.5,C=cos(rot),S=sin(rot)
    const scale=H/2.39
    const shade=(p.mat===0?.3:p.mat===3||p.mat===4||p.mat===5||p.mat===6||p.mat===7?1:0)
    for(let i=0,j=0,k=0;i<xyz.length;i+=3,j+=4,k+=6){
      const x=xyz[i],y=xyz[i+1],z=xyz[i+2],nx=n[i],ny=n[i+1],nz=n[i+2]
      let X=0,Y=0,Z=0,d=0
      for(let u=0;u<4;u++){
        const f=p.weights[j+u]
        if(f<.00001)continue
        const a=p.joints[j+u]*16
        X+=f*(b[a]*x+b[a+4]*y+b[a+8]*z+b[a+12])
        Y+=f*(b[a+1]*x+b[a+5]*y+b[a+9]*z+b[a+13])
        Z+=f*(b[a+2]*x+b[a+6]*y+b[a+10]*z+b[a+14])
        d+=f*(-.39*(b[a]*nx+b[a+4]*ny+b[a+8]*nz)+.67*(b[a+1]*nx+b[a+5]*ny+b[a+9]*nz)+.63*(b[a+2]*nx+b[a+6]*ny+b[a+10]*nz))
      }
      q[k]=W*.5+X*scale
      q[k+1]=H*(1.195+1.145)/2.39-(Y-.061*Z)*scale
      q[k+2]=Z+Y*.061
      const u=uv[k/3],v=uv[k/3+1]
      q[k+3]=(p.mat===9?.5+(u-.5)*C-(v-.5)*S:u)*aw
      q[k+4]=(p.mat===9?.5+(u-.5)*S+(v-.5)*C:v)*ah
      q[k+5]=shade*ease((.28-d)/.46)
    }
  }
  function draw(p){
    const q=p.screen,idx=p.idx
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i]*6,b=idx[i+1]*6,c=idx[i+2]*6
      const ax=q[a],ay=q[a+1],bx=q[b],by=q[b+1],cx=q[c],cy=q[c+1]
      const v1x=bx-ax,v1y=by-ay,v2x=cx-ax,v2y=cy-ay
      const det=v1x*v2y-v2x*v1y
      if(abs(det)<.001)continue
      const left=max(0,Math.ceil(min(ax,bx,cx))),right=min(W-1,Math.floor(max(ax,bx,cx)))
      const top=max(0,Math.ceil(min(ay,by,cy))),bottom=min(H-1,Math.floor(max(ay,by,cy)))
      const du=v2y/det,dv=-v1y/det
      for(let y=top;y<=bottom;y++){
        let u=du*(left-ax)-v2x*(y-ay)/det,v=dv*(left-ax)+v1x*(y-ay)/det
        for(let x=left,j=left+y*W;x<=right;x++,j++,u+=du,v+=dv){
          const w=1-u-v
          if(w<-.00001||u<-.00001||v<-.00001)continue
          const z=q[a+2]*w+q[b+2]*u+q[c+2]*v
          if(z<zbuf[j])continue
          const sx=Math.floor(q[a+3]*w+q[b+3]*u+q[c+3]*v)&(aw-1)
          const sy=Math.floor(q[a+4]*w+q[b+4]*u+q[c+4]*v)&(ah-1)
          const index=(sy*aw+sx)*4
          if(p.mat===9){
            // The authored spinner fades from opaque to translucent along
            // its circumference. Keep that ramp even on the tiny CPU view.
            const alpha=atlas[index+3]/255
            if(alpha<.05)continue
            const dst=j*4,under=rgba[dst+3]/255*(1-alpha),out=alpha+under
            for(let c=0;c<3;c++)rgba[dst+c]=(atlas[index+c]*alpha+rgba[dst+c]*under)/out
            rgba[dst+3]=out*255
            zbuf[j]=z
            continue
          }
          const g=q[a+5]*w+q[b+5]*u+q[c+5]*v
          zbuf[j]=z
          rgba[j*4]=atlas[index]*(1.035-.265*g)
          rgba[j*4+1]=atlas[index+1]*(1.035-.23*g)
          rgba[j*4+2]=atlas[index+2]*(1.025-.12*g)
          rgba[j*4+3]=255
        }
      }
    }
  }
  function render(pose,t){
    if(H!==min(420,canvas.height))resize()
    zbuf.fill(-10);rgba.fill(0)
    for(const p of order){
      if(p.mat===9&&pose.weights[1][4]===0)continue
      if(p.morphs.length)vertexMorph(p,pose.weights[p.meshIndex])
      project(p,pose,t);draw(p)
    }
    ctx.putImageData(image,0,0)
    dst.clearRect(0,0,canvas.width,canvas.height)
    dst.beginPath();dst.ellipse(canvas.width*.5,canvas.height*.973,canvas.width*.17,canvas.height*.018,0,0,2*PI)
    dst.fillStyle='rgba(31,52,97,'+.17*pose.shadow+')';dst.fill()
    dst.drawImage(surface,0,0,canvas.width,canvas.height)
  }
  return {software:true,render,destroy(){dst.clearRect(0,0,canvas.width,canvas.height)}}
}

function createFish3D(canvas,buffer,{mini=false,frameRate,touch=false,fast=true}={}){
  const pacer=createFramePacer(frameRate)
  const {stats}=pacer
  // The small inline viewer uses the same rig, morphs and texture. If the
  // main model is already visible, mirrorTo reuses its rendered frame instead.
  let thinking=mini,interruptUntil=-10,mirror=null,mirrorAt=-10
  let retained='',walkSign=1
  let symbols=true,preview=false
  function setSymbols(enabled){
    if(!dead)symbols=!!enabled
  }
  function setHeldAction(action='',direction=1){
    if(dead)return
    retained=action
    walkSign=direction<0?-1:1
    // Clear only the previous manual action. A genuine task keeps its own
    // state even if the user changes or cancels a thought pose mid-turn.
    interruptUntil=eyesAt=-10;expression='';preview=false
    kind='idle';last=now()-10;sleeping=false;keyAt=-10
    if(['glasses','surprise','cry','sweat'].includes(action)){
      expression=action;eyesAt=now()
    }
  }
  function setThinking(enabled){
    if(dead)return
    if(enabled&&!thinking&&!preview&&expression&&!retained){
      // A new task takes priority over the previous answer's transient face.
      eyesAt=-10;expression='';interruptUntil=-10
    }
    thinking=!!enabled
    if(thinking){sleeping=false;keyAt=-10}
  }
  function mirrorTo(target){
    if(dead||target===canvas||target===mirror?.canvas)return
    mirror=target?.getContext('2d')||null
    mirrorAt=-10
  }
  // phase is supplied by the host so the shoes advance with the widget.
  let gait='stand',phase=0,pace=0,tiltSide=1
  function petPose(state,angle=0,speed=1){
    if(state!==gait){
      if(state==='tilt')tiltSide=gx<-.08?-1:gx>.08?1:-tiltSide
      gait=state
    }
    if(state==='walk'){
      phase=Number.isFinite(angle)?angle:0
      pace=bound(Number(speed)||0)
    }
  }
  // Two-link IK in the authored leg's sagittal plane. The model's femur and
  // tibia have different lengths, so half-angle splitting would slide the foot.
  function leg(forward,down,pitch){
    const a=.262,b=.165
    const knee=Math.acos(bound((forward*forward+down*down-a*a-b*b)/(2*a*b),-1,1))
    const hip=-Math.atan2(forward,down)-Math.atan2(b*sin(knee),a+b*cos(knee))
    return [hip,knee,pitch-hip-knee]
  }
  let dead=false,engine=null,pose,request=0,born=now(),prev=0
  let resizeObserver,visible=true,cssHeight=0,scale=0
  let last=born-10,lastDrag=-10,kind='idle',held=false,sleeping=false,blinkAt=born+4.2
  let custom=null
  function isDancing(){
    return !!custom&&kind==='dance'&&(retained==='dance'||now()-last<custom.end)
  }
  function stopDance(){
    if(custom&&kind==='dance'){kind='idle';interruptUntil=-10}
  }
  function setDance(player){
    if(custom===player||mini||dead)return
    if(kind==='dance'){
      if(retained==='dance')last=now()
      else{kind='idle';interruptUntil=-10}
    }
    custom=player
  }
  let gx=0,gy=0,dx=0,dy=0,keyAt=-10,side=1,eyesAt=-10,expression=''
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const springs=Object.create(null)
  let dt=1/60
  function spring(name,target,f=16,z=.82){
    const q=springs[name]||(springs[name]={x:0,v:0})
    const steps=Math.ceil(dt*100)
    for(let i=0;i<steps;i++){
      q.v+=((target-q.x)*f*f-q.v*2*f*z)*dt/steps
      q.x+=q.v*dt/steps
    }
    return q.x
  }
  function look(x,y){
    gx=bound(Number(x)||0,-1,1);gy=bound(Number(y)||0,-1,1)
  }
  function drag(vx,vy){
    held=true;sleeping=false;lastDrag=now()
    dx=bound(vx/930,-1,1);dy=bound(vy/930,-1,1)
  }
  function react(action,manual=false){
    const t=now()
    if(!symbols&&!manual&&['loading','sweat','surprise'].includes(action))return
    if(action==='type'){
      if(thinking||retained||held||t-eyesAt<2)return
      keyAt=t
      sleeping=false;return
    }
    if(action!=='idle'&&action!=='loading'){
      const duration={dance:5,combo:1.72,pat:1.53,poke:1.16,play:1.68,pout:1.85,happy:1.95,
        glasses:2,cry:2,sweat:2,surprise:2,dazed:2}[action]
      interruptUntil=max(interruptUntil,t+(duration||.78))
    }
    if(action==='drop'||action==='idle')held=false
    if(['tap','pat','happy','combo','poke','play'].includes(action))side=-side
    if(['glasses','cry','sweat','loading','surprise','dazed'].includes(action)){
      eyesAt=t;expression=action;preview=manual===true;return
    }
    kind=action;last=t;sleeping=kind==='sleep'
  }
  function update(time){
    const m=reduced?.matches?0:1
    const age=(time-born)*m,t=max(0,time-last)
    // Keep a short release on the previous gesture if the user interrupts it.
    const act=(key,a,b)=>{
      const id='act:'+key+':'+a
      const v=kind===key?pulse(t,a,b):0
      return springs[id]=max(v,(springs[id]||0)*exp(-dt*14))
    }
    const tap=act('tap',.11,.36),up=act('tap',.31,.70),o=act('tap',.12,.82)
    const hello=act('happy',.35,1.95),sleep=spring('sleep',sleeping?1:0,6,.88),wake=act('wake',.18,.8)
    const pat=act('pat',.24,1.53),combo=act('combo',.18,1.72),pout=act('pout',.2,1.85)
    const poke=act('poke',.14,1.16),play=act('play',.22,1.68)
    const wag=play*sin(11*t)*m
    const dance=kind==='dance'&&!custom?ease(t/.34)*(retained==='dance'?1:ease((5-t)/.52)):0,rhythm=sin(t*6.2)*dance*m
    const hold=kind==='hold'?ease(t/.15):0,land=act('drop',.15,.47),lift=act('drop',.39,.72)
    const carry=spring('carry',held?1:0,22,.89)
    const fast=held?exp(-max(0,time-lastDrag-.04)*10)*m:0
    const vx=spring('vx',dx*fast,13,.65),vy=spring('vy',dy*fast,13,.67)
    const free=1-bound(carry+.80*dance+hold*.45)
    const walk=bound(spring('walk',gait==='walk'?free:0,20,.96))
    const seat=bound(spring('seat',gait==='sit'?free:0,held?20:8,.98))
    const tilt=bound(spring('tilt',gait==='tilt'?free:0,10,.84))
    const stretch=bound(spring('reachUp',gait==='stretch'?free:0,9,.93))
    const pondering=(thinking||retained==='loading')&&!held&&!sleeping&&kind!=='hold'&&time>=interruptUntil
    const reflect=bound(spring('reflect',pondering?1:0,pondering?10:24,.91))*(1-bound(walk+tilt+stretch))
    // Input extends one reading gesture. Its motion follows the clock, not
    // key repeat, IME updates or the host's throttled input callback.
    const reading=!thinking&&!retained&&!held&&!sleeping&&kind!=='hold'&&time>=interruptUntil&&time-eyesAt>=2
    const activeKey=bound(spring('reading',reading?m*ease((.92-time+keyAt)/.42):0,reading?12:21,.94))*(1-bound(walk+tilt+stretch))
    const scan=sin(age*2.5)*activeKey
    const effort=spring('effort',pace,14,.92)
    const stride=walk*(.52+.48*effort)
    const pass=cos(phase),load=sin(phase),weight=load*stride
    const contact=pass*pass
    const leanOver=tilt*tiltSide*(.92+.08*sin(age*3.2))
    const aim=(1-sleep)*(1-bound(pat+carry+combo+poke))*.95*(1-.83*walk-.35*stretch)
    const lx=spring('lx',gx*aim*m*(1-.64*activeKey)+.35*scan,12)
    const ly=spring('ly',gy*aim*m*(1-.74*activeKey)+.56*activeKey,12)
    const breathe=sin(2*PI*age/3.4),sway=sin(2*PI*age/3.6),spin=sin(t*12)*combo*m
    const shiver=sin(age*39)*hold*m
    const lean=spring('lean',-.047*lx+.104*vx+.044*rhythm+.075*spin+.01*sway-.019*scan,13,.8)
    const headTilt=spring('headTilt',.013*sin(age*1.32)-.18*side*pat+.15*sleep+.037*scan+.108*rhythm+.09*side*up+.15*spin-.095*vx,15,.76)
    const nod=spring('nod',.104*ly+.23*sleep+.19*tap-.12*up+.17*land-.12*lift-.19*pat+.13*hold-.16*wake+.06*pout+.02*sin(age*2.1),20,.74)
    const gazeYaw=spring('headYaw',.29*lx+.048*sin(age*.92)+.117*pat*sin(t*6)+.14*rhythm-.12*spin+.28*side*poke,12)
    const facing=-.19+.13*lx+.055*sway+.28*rhythm+.18*spin+.13*vx
    const rootYaw=spring('rootYaw',facing*(1-walk)+1.13*walk*walkSign,17,.97)
    const crouch=bound(.045+.045*(1-breathe)+.71*tap+.70*land+.5*sleep+.18*hold+.08*pat+.28*abs(rhythm),0,.84)*m
    const bend=crouch*.84
    const bounce=(.044*up+.042*lift+.102*hello+.014*wake+.036*(1-abs(rhythm))*dance)*m*(1-seat)
    const altitude=.122*carry-.038*vy+bounce
    const sitDrop=.401*seat
    const walkingDrop=.014+.046*contact
    const sink=.45*(1-cos(bend))*(1-seat)*(1-walk)+sitDrop+walkingDrop*walk*(1-seat)
    const b=pose.channels
    pose.shadow=bound(1-altitude*5,.1,1)
    b[37].set([0,rootYaw,0,.047*rhythm+.016*shiver+.013*sin(age*1.72),altitude-sink+.012,0])
    b[36].set([0,0,0,.025*weight,0,-.056*sin(bend)*(1-walk)*(1-seat)-.08*seat])
    b[27].set([.02*breathe+.049*land+.061*walk+.075*seat+.094*tilt-.082*stretch,.028*sway+.10*pass*stride,lean-.048*weight-.093*leanOver])
    b[26].set([.045*sleep+.028*activeKey,.1*rhythm-.07*walk,-.041*leanOver+.05*stretch*sway,0,.008*breathe+.027*stretch,0])
    b[14].set([nod-.04*walk+.033*(contact-.5)*stride-.081*seat-.075*tilt-.099*stretch,gazeYaw-.30*walk*walkSign-.062*pass*stride+.13*leanOver,headTilt-.21*leanOver+.033*weight-.073*stretch*sway-.115*side*poke+.066*wag])
    // Rest one hand at the chin, shift the gaze and tilt the head as the
    // original loading mesh rotates. Arm angles are in the authored T-pose.
    b[14][0]+=reflect*(.028+.052*sin(age*2.36))
    b[14][1]+=reflect*(.15+.053*sway)
    b[14][2]-=reflect*(.107+.064*sin(age*1.48))
    // Counterbalance the large head so hair and fins swing behind the motion.
    const lag=spring('lag',-lean-.68*headTilt+.115*vx-.048*sin(age*1.5),8,.64)
    const fin=spring('fin',lag-.11*vx,6.4,.62)
    const sweep=spring('sweep',-.7*gazeYaw-.17*rhythm+.18*vx,8,.74)
    const hairPitch=spring('hairPitch',-nod*.93+.041*sin(age*1.9)-.055*vy+.07*pat+.045*dance,8,.72)
    const tailRest=.39*seat+.20*stretch+.11*tilt+.045*walk+.095*play
    b[10].set([hairPitch+tailRest,sweep+.091*weight+.21*wag,lag+.17*leanOver]);b[9].set([.023*sin(age*1.9-.6)+.22*seat,.24*sweep+.096*weight+.14*wag,.29*fin+.09*leanOver])
    b[8].set([.027*sin(age*1.9-1.3),.31*sweep,.34*fin])
    b[13].set([hairPitch*.7,.47*sweep,lag*.83])
    b[12].set([-.059*sin(age*1.43),.35*sweep,.47*fin])
    b[11].set([hairPitch,.25*sweep,.34*fin])
    b[16].set([.017*breathe,.1*sweep,lag-.14*rhythm]);b[15].set([.042*sway,.1*sweep,.32*fin])
    for(const s of [1,-1]){
      const l=s===1
      const finAngle=s*(.08+.09*sin(age*2*PI/3.6+.39*s)+.13*carry+.23*combo+.065*pat)+.21*wag
      b[l?4:7].set([.055*sin(age*1.8),sweep*.52,finAngle])
      b[l?3:6].set([.067*sin(age*1.8-.6),.15*fin,finAngle*.65])
      b[l?2:5].set([.073*sin(age*1.8-1.2),.1*fin,finAngle*.27])
      // Hips bend forward and knees fold back. Keep the shoes level while grounded.
      const step=bound(s*rhythm,0,1)
      const kick=carry*(.20+.24*sin(age*6*s)+.15*vy)+step*.50+.32*hello*(s>0?1:0)
      b[l?31:35].set([-bend-kick,.05*s,.035*s+carry*(.21*s-.24*vx)])
      b[l?30:34].set([bend*2.45+kick*.55+.3*carry,0,0])
      b[l?29:33].set([-1.45*bend+.23*carry,0,0])
      // Each stance lasts half a cycle. Its constant rearward speed cancels
      // the host translation. During the swing the toes roll then lift.
      const u=((phase/(2*PI)+(l?0:.5))%1+1)%1
      const swing=max(0,2*u-1),swingArc=sin(PI*swing)
      const foot=.182*(u<.5?1-4*u:2*ease(swing)-1)
      const walkLeg=leg(foot,.426-walkingDrop-.090*swingArc*swingArc,
        .29*swingArc*(1-1.7*swing)-.075*pass*s)
      const seatLeg=leg(.400*ease(seat),.426-sitDrop-.04*seat,-1.09*seat)
      const upper=b[l?31:35],lower=b[l?30:34],shoe=b[l?29:33]
      for(const [k,joint] of [upper,lower,shoe].entries()){
        const normal=joint[0]+walk*(walkLeg[k]-joint[0])
        joint[0]=normal+ease(seat*2.75)*(seatLeg[k]-normal)
      }
      upper[1]+=.232*s*seat
      shoe[2]=-.075*s*seat
      const flick=play*(1-walk)*(.53+.47*cos(10*t+s*PI/2))
      upper[0]-=.62*flick
      lower[0]+=.28*flick
      shoe[0]+=.14*flick
      const wave=s===side?hello:0
      const patArm=s!==side?pat:0
      const danceUp=dance*(.55+.40*sin(t*6.2+s*PI/2))
      // Hands settle forward and alternate at the wrists. Sitting already
      // brings the sleeves forward, so only a smaller nudge is needed.
      const fingers=activeKey*s*sin(age*9.6+.27*sin(age*3.1))
      const reachKey=activeKey*(1-.66*seat)
      const armUp=carry*.79+tap*.32+up*.28+hold*.14+combo*.51+wave*1.2+patArm*.33+reachKey*.135+danceUp*1.14+pout*.23
      const reach=stretch*(1-.70*wave-.45*patArm)
      const z=s*(-1.29+armUp+.029*sin(age*1.6+s)+.017*shiver-.1*sleep+.064*walk+.13*seat+reach*(1.70+.059*s*sway))
      const front=-.03-.09*pat-.46*reachKey-.035*fingers-.23*pout+.04*sin(age*1.53+s*.7)+.46*s*stride*cos(phase-.13)-.50*seat*(1-wave)+.07*tilt
      b[l?20:24].set([front,-.05*s,z])
      b[l?19:23].set([0,-s*(.32+.24*pat+.98*patArm+.63*reachKey+.067*fingers+.86*pout+.21*o+.36*sleep+.32*wave),s*(-.09+wave*(1.03+.36*sin(t*14))-.56*pout-.17*patArm+.2*danceUp)])
      b[l?18:22].set([.08*activeKey+.12*fingers,.08*wave,s*(wave*.35*sin(t*14)+.13*carry+.12*activeKey+.10*fingers)])
      const arm=b[l?20:24],elbow=b[l?19:23],wrist=b[l?18:22]
      arm[1]-=s*.37*reach
      elbow[1]+=s*(.12*stride*pass*s-.59*seat*(1-wave)+.28*reach)
      elbow[2]+=s*(-.54*seat*(1-wave)+.84*reach+.14*tilt)
      wrist[2]+=s*.29*reach
      if(reflect>0){
        arm[0]+=reflect*((l?-.96:-.46)-arm[0])
        arm[1]+=reflect*((l?-.30:.33)-arm[1])
        arm[2]+=reflect*((l?-1.25:1.17)-arm[2])
        elbow[1]+=reflect*((l?-1.48:1.16)-elbow[1])
        elbow[2]+=reflect*((l?-.15+.08*breathe:.86)-elbow[2])
        wrist[2]+=reflect*(l?-.18:.06)
      }
    }
    const [f,e]=pose.weights
    f.fill(0);e.fill(0)
    if(time>blinkAt+.20)blinkAt=time+4.0
    const blink=max(sleep,land,pulse(time-blinkAt,.077,.17),.41*tap,stretch)
    const smile=bound(pat+.84*hello+.50*dance+play)
    const surprise=bound(carry*.77+.72*hold+.74*wake+.57*up)
    const dizzy=bound(combo+carry*.25)
    const eyeFree=bound(1-dizzy)
    f[0]=blink*eyeFree*(1-smile)
    f[4]=smile*eyeFree;f[10]=smile
    f[9]=bound(.70*o+.55*carry+.44*hold+.42*wake+.62*stretch+.27*tilt)*(1-smile)
    f[11]=f[12]=pout
    f[side>0?2:3]=poke*(1-blink)*(1-smile)
    f[7]=.88*poke
    f[12]=max(pout,.25*poke)
    f[18]=surprise*eyeFree*(1-blink)
    f[19]=.09*hold*(1-blink)
    f[21]=dizzy
    const glance=(1-bound(blink+smile+surprise+dizzy+poke))*m
    f[13]=max(0,lx)*.74*glance;f[14]=max(0,-lx)*.74*glance
    f[15]=max(0,-ly)*.74*glance;f[16]=max(0,ly)*.74*glance
    f[15]=max(f[15],.31*reflect*glance*(1-abs(ly)))
    // Only the automatic crown symbols are optional. Facial expressions,
    // the thinking pose and explicit previews are independent of the switch.
    e[0]=f[0];e[3]=f[4]
    if(symbols)e[7]=ease(bound(hold+carry)*5)
    if(pondering&&(symbols||retained==='loading'))e[4]=1
    const recent=time-eyesAt<2
    const effect=recent?expression:retained
    const k=({glasses:5,cry:6,sweat:7,loading:4,surprise:8})[effect]
    if(effect==='dazed')f[21]=1
    if(k&&(recent||effect!=='loading')&&(symbols||preview||effect===retained||k===5||k===6))e[k]=1
    // Use the authored clip instead of the built-in dance. Untracked joints
    // retain their idle pose. No motion data changes the camera or pet size.
    pose.solve(kind==='dance'&&custom?custom.frame(b,t,retained==='dance'):null)
    engine.render(pose,age)
    // The default WebGL drawing buffer is discarded after presentation.
    // Copy synchronously here, before this animation frame is submitted.
    if(mirror&&time-mirrorAt>=.049){
      mirrorAt=time
      const {width,height}=mirror.canvas
      mirror.clearRect(0,0,width,height)
      mirror.drawImage(canvas,0,0,width,height)
    }
  }
  let paused=false
  function setPaused(value){
    if(!mini||paused===value)return
    paused=value
    if(engine)visibility()
  }
  const api={ready:null,react,look,drag,petPose,setThinking,setSymbols,setHeldAction,setDance,isDancing,stopDance,mirrorTo,setPaused,destroy,onBeforeFrame:null,setFrameRate:pacer.set,stats}
  if(touch)api.setFast=value=>{fast=value;scale=0;pacer.reset()}
  function visibility(){
    if(dead)return
    if(paused||!visible||document.hidden){
      cancelAnimationFrame(request)
      request=0
      pacer.reset()
    }else if(!request)request=requestAnimationFrame(frame)
  }
  function size(){
    scale=window.devicePixelRatio||1
    // Supersample at the displayed size. Keep a 4:5 drawing buffer, so
    // changing the size never changes model projection or the framing guard.
    const density=touch&&fast?Math.min(2,scale):engine.software?max(1.5,scale):max(2,scale)
    const units=bound(Math.ceil(cssHeight*density/5),40,engine.software?84:120)
    if(canvas.height!==units*5){
      canvas.width=units*4
      canvas.height=units*5
    }
  }
  function frame(ms,first=false){
    if(dead)return
    request=0
    visibility()
    if(!first&&!request)return
    if(!pacer.due(ms,mini?20:Infinity))return
    const time=ms*.001
    if(!first){
      if(!resizeObserver&&!canvas.offsetWidth)return
      if(!mini&&cssHeight&&scale!==(window.devicePixelRatio||1))size()
      api.onBeforeFrame?.(ms)
      if(dead)return
    }
    dt=first ? .016 : bound(time-prev,.001,.083)
    prev=time
    update(time)
    if(request)pacer.sample(ms,gait==='walk')
  }
  const ready=(async()=>{
    const model=parse(buffer);buffer=null
    const decode={colorSpaceConversion:'none',premultiplyAlpha:'none'}
    // A small power-of-two mip keeps the mini texture at 1 MiB instead of
    // keeping a second full 2048² atlas for a 96×120 inline character.
    if(mini||touch) {
      const edge=mini?512:1024
      Object.assign(decode,{resizeWidth:edge,resizeHeight:edge,resizeQuality:'high'})
    }
    const bitmap=await createImageBitmap(model.image,decode)
    try {
      if(dead)return
      pose=makePose(model.rig,model.pieces)
      if(mini){
        canvas.width=96;canvas.height=120
        engine=software(canvas,model,bitmap)
      }else engine=graphics(canvas,model,bitmap)
      stats.backend=engine.software?'软件绘制':'WebGL 2'
      if(window.ResizeObserver){
        resizeObserver=new ResizeObserver(entries=>{
          if(dead)return
          const box=entries[0].contentRect
          visible=box.width>0&&box.height>0
          // Resizing clears a canvas. Apply the new extent immediately
          // before drawing, never between painting and composition.
          cssHeight=box.height
          scale=0
          visibility()
        })
        resizeObserver.observe(canvas)
      }
      document.addEventListener('visibilitychange',visibility)
      born=now();blinkAt=born+4.2
      frame(born*1000,true)
    }finally{bitmap.close()}
  })()
  function destroy(){
    if(dead)return
    resizeObserver?.disconnect()
    document.removeEventListener('visibilitychange',visibility)
    api.onBeforeFrame=null
    mirror=null;thinking=false;interruptUntil=mirrorAt=-10
    stats.fps=stats.walk=0
    dead=true;cancelAnimationFrame(request);engine?.destroy();engine=null;pose=null;custom=null
  }
  api.ready=ready
  return api
}
window.XiaoYu3D=createFish3D
})();
