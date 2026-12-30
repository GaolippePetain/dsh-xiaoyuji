// VMD 0002, model motion only. No model, script or path is loaded from the file.
function parseDanceVMD(buffer){
  const bad=()=>{throw Error('VMD 文件不完整或数据已损坏')}
  const empty=()=>{throw Error('没有可播放的 VMD 骨骼旋转，请选择含身体动作的文件。仅有静止姿势、位移、脚部 IK 或表情的文件无法播放')}
  let v
  try{v=new DataView(buffer)}catch{bad()}
  const size=v.byteLength
  if(size>12*1024*1024)throw Error('VMD 文件不能超过 12 MiB')
  if(size<54)bad()
  const bytes=new Uint8Array(buffer),header='Vocaloid Motion Data 0002\0'
  for(let i=0;i<header.length;i++)if(bytes[i]!==header.charCodeAt(i))
    throw Error('请选择 VMD 0002 格式的动作文件')
  const u32=i=>v.getUint32(i,true),f32=i=>v.getFloat32(i,true)
  const count=u32(50),stride=111
  if(count>300000)throw Error('VMD 骨骼关键帧不能超过 30 万个')
  if(54+count*stride>size)bad()
  if(!count)empty()
  // Older writers may stop at any section boundary. Skip the optional
  // morph, camera, light, shadow and IK sections without decoding payloads.
  let end=54+count*stride
  function take(n){
    const at=end
    end+=n
    if(end>size)bad()
    return at
  }
  for(const width of [23,61,28,9]){
    if(end===size)break
    take(u32(take(4))*width)
  }
  if(end<size){
    const events=u32(take(4))
    if(events*9>size-end)bad()
    for(let i=0;i<events;i++)take(u32(take(9)+5)*21)
    if(end!==size)bad()
  }

  let decoder
  try{decoder=new TextDecoder('shift_jis')}catch{
    throw Error('当前浏览器不支持 VMD 的日文骨骼名编码，请升级浏览器或系统 WebView')
  }
  const names=new Map(Object.entries({
    全ての親:'root',センター:'center',グルーブ:'groove',腰:'waist',下半身:'pelvis',
    上半身:'spine',上半身2:'chest',上半身3:'upperChest',首:'neck',頭:'head'
  }))
  for(const [side,prefix] of [['左','left'],['右','right']]){
    for(const [name,suffix] of Object.entries({
      肩:'Shoulder',腕:'UpperArm',ひじ:'LowerArm',肘:'LowerArm',手首:'Hand',
      足:'UpperLeg',ひざ:'LowerLeg',膝:'LowerLeg',足首:'Foot',つま先:'Toes'
    }))names.set(side+name,prefix+suffix)
  }
  // Only known names can allocate tracks. Keep offsets until after sorting
  // and use the last record when exporters repeat a bone/frame pair.
  const keys=new Map()
  let last=0
  for(let at=54;at<54+count*stride;at+=stride){
    const frame=u32(at+15)
    if(frame>18000)throw Error('单个 VMD 动作不能超过 10 分钟')
    let stop=at
    while(stop<at+15&&bytes[stop])stop++
    const bone=names.get(decoder.decode(bytes.subarray(at,stop)).normalize('NFKC').trim())
    if(!bone)continue
    if(!keys.has(bone))keys.set(bone,new Map())
    keys.get(bone).set(frame,at)
    last=Math.max(last,frame)
  }
  if(!last)empty()

  const mul=([x,y,z,w],[a,b,c,d])=>[
    w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c
  ]
  const inverse=([x,y,z,w])=>[-x,-y,-z,w]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]
  const source=new Map()
  for(const [bone,rows] of keys){
    const frames=[...rows.keys()].sort((a,b)=>a-b),n=frames.length
    const times=new Float32Array(n),values=new Float32Array(n*4),curves=new Float32Array(n*4)
    // VMD has no bind pose. Approximate the standard MMD A-stance with
    // a 40° drop about Z; cancel that frame again below the upper arm.
    const angle=(bone.startsWith('left')?-1:1)*Math.PI/9
    const arm=[0,0,Math.sin(angle),Math.cos(angle)]
    let prev
    for(let i=0;i<n;i++){
      const at=rows.get(frames[i])
      times[i]=frames[i]/30
      // Reflect Z from MMD's left-handed axes to VRM 1.0 (+Z forward).
      let q=[-f32(at+31),-f32(at+35),f32(at+39),f32(at+43)]
      const length=Math.hypot(...q)
      if(!Number.isFinite(length)||length<1e-8)bad()
      q=q.map(x=>x/length)
      if(bone.endsWith('UpperArm'))q=mul(q,arm)
      else if(bone.endsWith('LowerArm')||bone.endsWith('Hand'))q=mul(inverse(arm),mul(q,arm))
      if(prev&&dot(prev,q)<0)q=q.map(x=>-x)
      values.set(q,4*i)
      prev=q
      // The destination key carries the cubic controls [x1,y1,x2,y2].
      // Some writers populate only the fourth copy of the rotation curve.
      const c=at+47,r=(bytes[c+3]|bytes[c+7]|bytes[c+11]|bytes[c+15])?c+3:c+48
      for(let j=0;j<4;j++){
        const point=bytes[r+4*j]
        if(point>127)bad()
        curves[4*i+j]=point/127
      }
    }
    source.set(bone,{bone,times,values,curves})
  }

  // MMD upper/lower body are siblings. The player multiplies tracks for
  // the same VRM joint in order, preserving each original clock and curve.
  // hips = root · center · groove · waist · pelvis
  // spine = inverse(pelvis) · upper body, cancelling the inherited tilt.
  const tracks=[],hips=['root','center','groove','waist','pelvis']
  for(const bone of hips){
    if(source.has(bone))tracks.push({...source.get(bone),bone:'hips'})
  }
  const pelvis=source.get('pelvis')
  if(pelvis)tracks.push({...pelvis,bone:'spine',
    values:pelvis.values.map((v,i)=>i%4===3?v:-v)})
  for(const [bone,track] of source)if(!hips.includes(bone))tracks.push(track)
  for(const {values} of tracks){
    for(let i=4;i<values.length;i+=4){
      const sign=dot(values,values.subarray(i,i+4))<0?-1:1
      for(let j=0;j<4;j++)if(Math.abs(values[i+j]-sign*values[j])>1e-5)
        return {format:'VMD',duration:last/30,tracks}
    }
  }
  empty()
}
