// Motion tracks use VRM 1.0 bone names and normalized rest-space rotations.
// The 0.3 rig's skinning matrices already operate in these T-pose axes.
function createDancePlayer(clip){
  const ids={hips:36,spine:27,chest:26,upperChest:26,neck:17,head:14,
    leftShoulder:21,leftUpperArm:20,leftLowerArm:19,leftHand:18,
    rightShoulder:25,rightUpperArm:24,rightLowerArm:23,rightHand:22,
    leftUpperLeg:31,leftLowerLeg:30,leftFoot:29,leftToes:28,
    rightUpperLeg:35,rightLowerLeg:34,rightFoot:33,rightToes:32}
  const groups=new Map()
  for(const track of clip.tracks){
    if(!Object.prototype.hasOwnProperty.call(ids,track.bone))continue
    const id=ids[track.bone]
    if(!groups.has(id))groups.set(id,[])
    const group=groups.get(id)
    if(track.bone==='chest')group.unshift(track)
    else group.push(track)
  }
  if(!groups.size||!Number.isFinite(clip.duration)||clip.duration<=0)throw Error('没有可播放的身体动作。')
  const {sin,cos,acos,min,max}=Math
  const unit=()=>new Float64Array([0,0,0,1])
  const pose=[],a=unit(),b=unit(),rest=unit()
  for(const id of groups.keys())pose[id]=unit()
  // Spherical interpolation, taking the short arc even when signs alternate.
  function mix(out,x,ix,y,iy,u){
    let dot=0
    for(let i=0;i<4;i++)dot+=x[ix+i]*y[iy+i]
    const sign=dot<0?-1:1
    dot*=sign
    let l=1-u,r=u
    if(dot<.9995){
      const angle=acos(dot),den=sin(angle)
      l=sin(l*angle)/den;r=sin(r*angle)/den
    }
    let norm=0
    for(let i=0;i<4;i++){
      out[i]=l*x[ix+i]+sign*r*y[iy+i]
      norm+=out[i]*out[i]
    }
    norm=Math.sqrt(norm)
    for(let i=0;i<4;i++)out[i]/=norm
  }
  const cubic=(a,b,t)=>t*(3*(1-t)*((1-t)*a+t*b)+t*t)
  function curve(c,k,t){
    if(c[k]===c[k+1]&&c[k+2]===c[k+3])return t
    let lo=0,hi=1
    for(let i=0;i<13;i++){
      const mid=(lo+hi)/2
      if(cubic(c[k],c[k+2],mid)<t)lo=mid
      else hi=mid
    }
    return cubic(c[k+1],c[k+3],(lo+hi)/2)
  }
  function sample(out,{times,values,step,curves},t){
    let lo=0,hi=times.length
    while(lo+1<hi){
      const mid=(lo+hi)>>>1
      if(times[mid]<=t)lo=mid
      else hi=mid
    }
    if(step||hi===times.length||t<=times[lo]){
      for(let i=0;i<4;i++)out[i]=values[4*lo+i]
      return
    }
    const u=(t-times[lo])/(times[hi]-times[lo])
    mix(out,values,lo*4,values,hi*4,curves?curve(curves,hi*4,u):u)
  }
  function compose(q,r){
    const [x,y,z,w]=q
    q[0]=w*r[0]+x*r[3]+y*r[2]-z*r[1]
    q[1]=w*r[1]-x*r[2]+y*r[3]+z*r[0]
    q[2]=w*r[2]+x*r[1]-y*r[0]+z*r[3]
    q[3]=w*r[3]-x*r[0]-y*r[1]-z*r[2]
  }
  function read(out,tracks,t){
    sample(out,tracks[0],t)
    // The model has one chest joint, whereas VRMA may supply two.
    for(let i=1;i<tracks.length;i++){sample(b,tracks[i],t);compose(out,b)}
  }
  function base(q,xyz){
    const x=xyz[0]/2,y=xyz[1]/2,z=xyz[2]/2
    const u=sin(x),v=sin(y),w=sin(z),U=cos(x),V=cos(y),W=cos(z)
    q[0]=u*V*W+U*v*w;q[1]=U*v*W-u*V*w
    q[2]=U*V*w-u*v*W;q[3]=U*V*W+u*v*w
  }
  const duration=clip.duration,fade=min(.18,duration*.2)
  const ease=t=>t*t*(3-2*t)
  function frame(channels,time,loop){
    if(!loop&&time>=duration+fade)return null
    const t=loop?time%duration:min(time,duration)
    const weight=ease(max(0,min(1,time/fade,loop?1:(duration+fade-time)/fade)))
    for(const [id,tracks] of groups){
      const out=pose[id]
      read(out,tracks,t)
      if(loop&&time>=duration&&t<fade){
        read(a,tracks,duration)
        mix(out,a,0,out,0,ease(t/fade))
      }
      if(weight<1){
        base(rest,channels[id])
        mix(out,rest,0,out,0,weight)
      }
    }
    return pose
  }
  return {duration,end:duration+fade,frame}
}
