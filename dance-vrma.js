// Read the first animation of a self-contained VRM Animation 1.0 GLB.
// Only copy body rotations out of the file. No resource loader is involved.
function parseDanceVRMA(buffer) {
  const fail=message=>{throw new Error(message)}
  const invalid=()=>fail('VRMA 文件结构不完整或数据越界。')
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
  const index=(i,n)=>Number.isSafeInteger(i)&&i>=0&&i<n
  function item(list,i){
    if(!Array.isArray(list)||!index(i,list.length)||!object(list[i]))invalid()
    return list[i]
  }
  if(Object.prototype.toString.call(buffer)!=='[object ArrayBuffer]')invalid()
  const size=buffer.byteLength
  if(size>12*1024*1024)fail('VRMA 文件不能超过 12 MiB。')
  if(size<32||size%4)invalid()
  const data=new DataView(buffer)
  const u32=offset=>data.getUint32(offset,true)
  if(u32(0)!==0x46546c67||u32(4)!==2||u32(8)!==size||u32(16)!==0x4e4f534a)invalid()
  const jsonSize=u32(12),start=28+jsonSize
  if(jsonSize%4||start>=size||u32(start-4)!==0x004e4942||u32(start-8)!==size-start)invalid()

  // Bound metadata independently of the binary data before parsing nested JSON.
  if(jsonSize>1024*1024)fail('VRMA 文件的描述信息过大。')
  let doc,external=false
  try{
    const text=new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,jsonSize))
    doc=JSON.parse(text,(key,value)=>{
      if(key==='uri')external=true
      return value
    })
  }catch{fail('VRMA 文件的描述信息损坏。')}
  if(external)fail('VRMA 不支持外部资源引用。')
  if(!object(doc)||doc.asset?.version!=='2.0')invalid()
  const ext=doc.extensions?.VRMC_vrm_animation
  if(ext?.specVersion!=='1.0')fail('请选择 VRM Animation 1.0 格式的 .vrma 文件。')
  const bones=ext.humanoid?.humanBones
  if(!object(bones))fail('VRMA 没有人形骨骼映射。')
  if(doc.buffers?.length!==1||doc.images!==undefined)fail('只支持不含外部资源和图片的单文件 VRMA。')
  const bin=item(doc.buffers,0)
  const bytes=bin.byteLength
  if(!index(bytes,size-start+1)||size-start-bytes>3)invalid()

  // Quaternion components use glTF xyzw and right-handed coordinates.
  function mul(a,b){
    const [x,y,z,w]=a,[i,j,k,r]=b
    return [w*i+x*r+y*k-z*j,w*j+y*r+z*i-x*k,w*k+z*r+x*j-y*i,w*r-x*i-y*j-z*k]
  }
  function unit(q){
    if(!Array.isArray(q)||q.length!==4||!q.every(Number.isFinite))fail('VRMA 含无效的骨骼旋转。')
    const length=Math.hypot(q[0],q[1],q[2],q[3])
    // Accommodate rounding in normalized 8-bit accessors.
    if(Math.abs(length-1)>.02)fail('VRMA 的旋转四元数长度异常。')
    return [q[0]/length,q[1]/length,q[2]/length,q[3]/length]
  }
  const nodes=doc.nodes,identity=[0,0,0,1]
  if(!Array.isArray(nodes)||!nodes.length||nodes.length>4096)invalid()
  const parents=new Int32Array(nodes.length).fill(-1)
  const world=[],order=[]
  for(let i=0;i<nodes.length;i++){
    const node=item(nodes,i)
    if(node.children===undefined)continue
    if(!Array.isArray(node.children))invalid()
    for(const child of node.children){
      if(!index(child,nodes.length)||parents[child]!==-1)invalid()
      parents[child]=i
    }
  }
  // Traverse iteratively so deep hierarchies and cycles cannot exhaust the stack.
  for(let i=0;i<nodes.length;i++)if(parents[i]===-1)order.push(i)
  for(let j=0;j<order.length;j++){
    const i=order[j],node=nodes[i],s=node.scale
    if(node.matrix!==undefined)fail('请用独立的旋转、位移和缩放属性导出 VRMA 骨架。')
    if(s!==undefined&&(!Array.isArray(s)||s.length!==3||!Number.isFinite(s[0])||
       s[0]<=0||s[1]!==s[0]||s[2]!==s[0]))fail('VRMA 骨架包含不支持的缩放。')
    const local=node.rotation===undefined?identity:unit(node.rotation)
    world[i]=mul(world[parents[i]]||identity,local)
    if(node.children)for(const child of node.children)order.push(child)
  }
  if(order.length!==nodes.length)fail('VRMA 骨架含循环引用。')
  const names=new Map()
  for(const bone of Object.keys(bones)){
    if(!/^(hips|spine|chest|upperChest|neck|head|(left|right)(Shoulder|UpperArm|LowerArm|Hand|UpperLeg|LowerLeg|Foot|Toes))$/.test(bone))continue
    const id=bones[bone]?.node
    if(!index(id,nodes.length)||names.has(id))fail('VRMA 骨骼映射无效或重复。')
    names.set(id,bone)
  }

  // Only tightly packed, dense animation accessors are supported. Verify both
  // the buffer view and the accessor range before creating any output arrays.
  function accessor(id,rotation){
    const a=item(doc.accessors,id),type=a.componentType
    if(!index(a.count,300001)||!a.count)fail('VRMA 骨骼关键帧数量无效或超过 30 万。')
    if(a.type!==(rotation?'VEC4':'SCALAR')||a.sparse!==undefined)fail('不支持这种 VRMA 关键帧格式。')
    const view=item(doc.bufferViews,a.bufferView)
    if(view.buffer!==0||view.byteStride!==undefined||view.target!==undefined)invalid()
    const base=view.byteOffset===undefined?0:view.byteOffset
    const offset=a.byteOffset===undefined?0:a.byteOffset
    const length=view.byteLength
    if(!index(base,bytes)||!index(length,bytes-base+1)||!index(offset,length))invalid()
    let width=4,read=p=>data.getFloat32(p,true)
    if(type===5126){
      if(a.normalized!==undefined&&a.normalized!==false)invalid()
    }else{
      if(!rotation||a.normalized!==true)invalid()
      if(type===5120){width=1;read=p=>Math.max(-1,data.getInt8(p)/127)}
      else if(type===5121){width=1;read=p=>data.getUint8(p)/255}
      else if(type===5122){width=2;read=p=>Math.max(-1,data.getInt16(p,true)/32767)}
      else if(type===5123){width=2;read=p=>data.getUint16(p,true)/65535}
      else invalid()
    }
    if(base%width||offset%width||offset+a.count*width*(rotation?4:1)>length)invalid()
    return {count:a.count,get:i=>read(start+base+offset+i*width)}
  }
  const animation=item(doc.animations,0),channels=animation.channels
  if(!Array.isArray(channels)||channels.length>4096)invalid()
  let frames=0,duration=0,moving=false
  const pending=[],seen=new Set()
  for(const channel of channels){
    const target=channel?.target
    if(!object(target))invalid()
    if(target.path!=='rotation'||target.node===undefined)continue
    const id=target.node
    if(!index(id,nodes.length))invalid()
    if(!names.has(id))continue
    if(seen.has(id))fail('VRMA 包含重复的骨骼旋转轨道。')
    seen.add(id)
    const sampler=item(animation.samplers,channel.sampler)
    const mode=sampler.interpolation===undefined?'LINEAR':sampler.interpolation
    if(mode!=='LINEAR'&&mode!=='STEP')fail('VRMA 骨骼只支持 LINEAR 或 STEP 插值。')
    const input=accessor(sampler.input,false),output=accessor(sampler.output,true)
    if(input.count!==output.count)invalid()
    frames+=input.count
    if(frames>300000)fail('VRMA 的骨骼关键帧合计不能超过 30 万。')
    pending.push({id,input,output,step:mode==='STEP'})
  }
  if(!pending.length)fail('VRMA 没有可用的身体旋转轨道。')
  const tracks=[]
  for(const {id,input,output,step} of pending){
    const times=new Float32Array(input.count),values=new Float32Array(input.count*4)
    const parent=world[parents[id]]||identity,[x,y,z,w]=world[id],inverse=[-x,-y,-z,w]
    for(let i=0,k=0;i<input.count;i++,k+=4){
      const t=input.get(i)
      if(!Number.isFinite(t)||t<0||(i&&t<=times[i-1]))fail('VRMA 关键帧时间无效或没有严格递增。')
      if(t>600)fail('VRMA 单支动作不能超过 10 分钟。')
      times[i]=t
      const q=unit([output.get(k),output.get(k+1),output.get(k+2),output.get(k+3)])
      // VRMC_vrm_animation NormalizedLocalRotation:
      // worldRest * inverse(localRest) = parentWorldRest, including helper nodes.
      const r=mul(mul(parent,q),inverse)
      const dot=i?r[0]*values[k-4]+r[1]*values[k-3]+r[2]*values[k-2]+r[3]*values[k-1]:r[3]
      for(let j=0;j<4;j++)values[k+j]=dot<0?-r[j]:r[j]
      // q and -q encode one orientation. Ignore round-off at constant poses.
      if(i&&!moving){
        const firstDot=r[0]*values[0]+r[1]*values[1]+r[2]*values[2]+r[3]*values[3]
        for(let j=0;j<4;j++)if(Math.abs(r[j]-(firstDot<0?-values[j]:values[j]))>1e-5)moving=true
      }
    }
    duration=Math.max(duration,times[times.length-1])
    tracks.push({bone:names.get(id),times,values,step})
  }
  if(!duration)fail('VRMA 没有可播放的动作时长。')
  if(!moving)fail('VRMA 只有静止姿势，没有变化的身体旋转。')
  return {format:'VRMA',duration,tracks}
}
