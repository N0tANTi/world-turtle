import * as T from 'three';
import {TAU,random,smooth,fb,vec,mesh,mat,ellipsoid,geometry,canvasTexture,clamp} from './core.js';
import {riverX,waterY,height,craterCenter} from './land.js';

function plume(parent,root,end,width,color) {
  const a=vec(...root),b=vec(...end),across=vec(b.z-a.z,0,a.x-b.x).normalize().multiplyScalar(width);
  const p=[];
  const indices=[];
  for(let i=0;i<=6;i++){
    const k=i/6,w=Math.pow(Math.sin(Math.PI*k),.64);
    const mid=a.clone().lerp(b,k);mid.y+=w*width*.32;
    for(let j=-1;j<=1;j++){
      const q=mid.clone().addScaledVector(across,j*w);q.y-=Math.abs(j)*width*w*.25;p.push(q.x,q.y,q.z);
    }
    if(i<6){const n=i*3;indices.push(n,n+3,n+1,n+1,n+3,n+4,n+1,n+4,n+2,n+2,n+4,n+5);}
  }
  return mesh(parent,geometry(p,indices),mat(color,{side:T.DoubleSide}));
}
export function macaw() {
  const bird=new T.Group(),wings=[];
  const crimson=mat(0xcb3b24),dark=mat(0x362d2a),bone=mat(0xf0dfaf),gold=mat(0xeaab39);
  const body=ellipsoid(bird,crimson,0,.02,0,.13,.13,.37);body.rotation.x=.08;
  ellipsoid(bird,gold,0,-.055,.014,.113,.083,.27);
  ellipsoid(bird,crimson,0,.096,-.263,.12,.135,.141);
  for(const s of [-1,1]){
    ellipsoid(bird,bone,s*.092,.082,-.30,.034,.070,.075);
    ellipsoid(bird,dark,s*.119,.112,-.326,.018,.019,.016);
  }
  ellipsoid(bird,dark,0,.06,-.411,.063,.064,.087);
  for(let k=-2;k<=2;k++)plume(bird,[k*.022,.02,.17],[k*.061,-.02,.79-Math.abs(k)*.09],.05,k===0?'#234c82':'#b54a31');
  for(const side of [-1,1]){
    const wing=new T.Group();bird.add(wing);wing.position.set(side*.065,.06,-.09);wings.push([wing,side]);
    for(let k=0;k<9;k++) {
      const t=k/8;
      plume(wing,[side*.04,.014,k*.014],[side*(.32+.56*t),.045+.05*t,.42-.33*t],.085,k<3?'#267d9b':k<7?'#205a8e':'#284678');
    }
    for(let k=0;k<6;k++){
      const t=k/5;plume(wing,[0,.021,0],[side*(.25+.32*t),.085,.32-.26*t],.078,'#e8ac37');
      plume(wing,[0,.035,0],[side*(.17+.27*t),.105,.205-.18*t],.073,k<3?'#d44928':'#ce562a');
    }
  }
  return [bird,wings];
}
export function flock(parent) {
  const rng=random(338),birds=[];
  for(let i=0;i<20;i++){
    const [bird,wings]=macaw();parent.add(bird);
    const s=i===0?1.02:.65+rng()*.37;bird.scale.setScalar(s);
    birds.push({bird,wings,lane:i===0?-1.25:(i%2?1:-1)*(.70+rng()*3.25),lead:i===0?1.8:rng()*20-2.9,phase:rng()*TAU,lift:i===0?1.4:rng()*2.75});
  }
  return (t,beat=t)=>{
    for(const {bird,wings,lane,lead,phase,lift} of birds){
      const z=16.45-t*17.2-lead,peel=smooth(-37,-55,z),x=riverX(Math.max(z,-45))+lane+Math.sin(t*2.3+phase)*.46+peel*(lane*2.4+4);
      const y=waterY(Math.max(z,-45))+2.14+lift+Math.sin(t*2.8+phase)*.24+peel*(4.5+lift);
      bird.position.set(x,y,z);bird.visible=z>-100;
      bird.rotation.y=-Math.atan2((riverX(Math.max(z-.35,-45))-riverX(Math.max(z+.35,-45)))/.70,1);
      bird.rotation.z=.18*Math.sin(t*2.9+phase)+peel*.24;
      for(const [wing,s] of wings)wing.rotation.z=s*(.12+Math.sin(beat*9.2+phase)*.53);
    }
  };
}
export function vapor(seed) {
  const rng=random(seed),c=document.createElement('canvas');c.width=c.height=160;
  const ctx=c.getContext('2d'),pixels=ctx.createImageData(160,160),lobes=[];
  for(let j=0;j<20;j++){
    const a=rng()*TAU,r=Math.sqrt(rng())*.52;
    lobes.push([Math.cos(a)*r,Math.sin(a)*r*.73,.14+rng()*.29,.80+rng()*.45]);
  }
  for(let y=0;y<160;y++)for(let x=0;x<160;x++){
    const u=x/80-1,v=y/80-1,q=fb(u*7+seed,v*7),f=fb(u*20+q*4,v*20-q*3);
    let depth=0,light=0;
    for(const [a,b,r,k] of lobes){
      const dx=(u-a)/r,dy=(v-b)*k/r,inside=1-dx*dx-dy*dy+(q-.5)*.86+(f-.5)*.39;
      if(inside<=0)continue;
      const z=Math.sqrt(inside)*r;
      if(z>depth){depth=z;light=clamp(.54-.31*dx-.41*dy+.27*Math.sqrt(inside));}
    }
    const i=(y*160+x)*4,l=light*(.78+f*.24);
    pixels.data[i]=112+l*133;pixels.data[i+1]=126+l*116;pixels.data[i+2]=149+l*87;
    pixels.data[i+3]=255*(1-Math.exp(-depth*3.65))*(.65+.35*f);
  }
  ctx.putImageData(pixels,0,0);return canvasTexture(c);
}
export function mist(parent) {
  const rng=random(631),maps=[vapor(17),vapor(31),vapor(59)],mists=[];
  function add(x,y,z,size,alpha,color,mode){
    const m=new T.SpriteMaterial({map:maps[mists.length%3],color,opacity:alpha,transparent:true,depthWrite:false,rotation:rng()*.5-.25});
    const obj=new T.Sprite(m);parent.add(obj);obj.scale.set(size,size*(mode===2?1:mode===0?.53:.76),1);
    mists.push({obj,x,y,z,phase:rng(),mode,size,alpha});
  }
  for(let i=0;i<32;i++){
    const z=rng()*75-40,x=riverX(z)+(rng()>.5?1:-1)*(4.6+rng()*5.5);
    add(x,waterY(z)+2.2+rng()*2.8,z,6+rng()*7,.065+rng()*.07,0xc1d4df,0);
  }
  for(let i=0;i<82;i++){
    const cluster=i%6,a=rng()*TAU,r=Math.sqrt(rng())*6.2;
    const x=[-12,-16,18,25,-8,5][cluster]+r*Math.cos(a),z=[-9,21,23,-8,-27,29][cluster]+r*Math.sin(a);
    const top=Math.max(height(x,z),height(x+1.4,z),height(x-1.4,z+.8));
    add(x,top+2.0+rng()*1.8,z,4.0+rng()*6.3,.43+rng()*.32,0xf4f0e7,0);
  }
  // A bank at the estuary lets the flock lead the camera out of the valley air.
  if(__NURSERY__)for(let i=0;i<25;i++){
    const x=-18+i*2.3,z=-54+(rng()-.5)*10;
    add(x,5.2+rng()*5,z,16+rng()*9,.67+rng()*.21,0xc2d4da,3);
  }
  for(let i=0;i<20;i++)add(riverX(-45)+(rng()-.5)*7,-rng()*12,-47-rng()*2,2+rng()*3,.16+rng()*.18,0xcae4df,1);
  for(let i=0;i<45;i++)add(craterCenter[0],height(...craterCenter)+2.1,craterCenter[1],1.8+rng()*2.1,.61,0xab9790,2);
  return t=>{for(const {obj,x,y,z,phase,mode,size,alpha} of mists){
    if(mode===2){
      const u=(t*.20+phase)%1;obj.position.set(x+u*u*3.8+Math.cos(phase*50)*u*.49,y+u*7.8,z+u*1.5);
      obj.scale.setScalar(size*(.65+1.45*u));obj.material.opacity=alpha*Math.sin(u*Math.PI);
      obj.material.color.setRGB(1.75,.43,.10).lerp(new T.Color(.39,.32,.36),smooth(.04,.55,u));
    }else{
      obj.position.set(x+Math.sin(t*.27+phase*TAU)*.45,y+Math.sin(t*(mode?.8:.23)+phase*TAU)*.21,z);
      if(mode===3)obj.material.opacity=alpha*(1-smooth(3.52,4.55,t));
    }
  }};
}

export function route(keys,t,col) {
  const last=keys.length-1;
  let i=0;while(i<last-1&&keys[i+1][0]<t)i++;
  const a=keys[i],b=keys[i+1],prev=keys[Math.max(0,i-1)],next=keys[Math.min(last,i+2)];
  const dt=b[0]-a[0],u=clamp((t-a[0])/dt),u2=u*u,u3=u2*u;
  return a[col].map((x,k)=>{
    const v0=(b[col][k]-prev[col][k])*dt/(b[0]-prev[0]),v1=(next[col][k]-x)*dt/(next[0]-a[0]);
    return (2*u3-3*u2+1)*x+(u3-2*u2+u)*v0+(-2*u3+3*u2)*b[col][k]+(u3-u2)*v1;
  });
}
const keys=[];
for(const [t,z,lift,bank] of [[0,24,8.0,-.065],[.66,12.4,6.3,.085],[1.32,.8,5.5,.055],[2,-11.4,5.1,-.072],[2.65,-23.1,5.6,-.052],[3.16,-32.6,5.0,.035]]) {
  keys.push([t,[riverX(z)+.8*Math.cos(z*.15),waterY(z)+lift,z],[riverX(z-10),waterY(z-10)+2.9,z-10],[73,bank]]);
}
keys.push(
  [3.56,[13.9,waterY(-40)+3.7,-40.5],[11.5,2,-48.5],[70,-.06]],
  [4.02,[17.4,4.4,-47.1],[6.8,2.3,-51.6],[71,-.10]],
  [4.44,[18.1,3.8,-52.1],[7.5,2.4,-51.1],[68,-.06]],
  [4.85,[14.1,10.6,-55.2],[3.5,17,-58.8],[62,.05]],
  [5.32,[9.8,20.1,-60],[3.3,22.9,-63.9],[54,.05]],
  [5.78,[8.7,23.95,-64.2],[3.65,23.58,-64.05],[43,.017]],
  [6.15,[9.6,24.3,-68.2],[3.0,23.0,-63.8],[48,-.01]],
  [6.74,[15.9,25.8,-73.3],[1.7,20.0,-59.8],[53,-.025]],
  [7.44,[32,34.4,-74],[.6,12,-40.5],[55,-.03]],
  [8.36,[72,51,-46],[.0,7.7,-19.5],[54,-.015]],
  [9.25,[87,58.5,-2],[.0,7.0,-10],[53,.012]],
  [9.76,[88,60,14],[.0,7.1,-8],[52,.006]],
  [10,[88,61,19],[0,7.2,-8],[52,0]]
);
export function frameCamera(camera,t) {
  camera.position.fromArray(route(keys,t,1));camera.up.set(0,1,0);
  camera.lookAt(...route(keys,t,2));
  const [fov,roll]=route(keys,t,3);camera.rotateZ(roll);camera.fov=fov;camera.updateProjectionMatrix();
}
