import * as T from 'three';
import {geometry, mat, mesh, smooth, vec} from './core.js';

// Horizontal sections in the standing character's coordinates: height, width,
// depth, and forward offset. The last part of the spine curls up from the belly.
const sections=[
  [-51,0,0,-4],[-49,14,9,-4],[-43,27,18,-3],[-31,40,28,-2],[-14,48,34,-.6],
  [4,49,35,0],[20,46,32,1],[34,39,27,2],[47,29,22,4],[57,23,19,8],
  [68,20,17,13],[79,19.2,17,18],[86,17.6,15.6,20],[92,14,12.6,20.5],
  [96,9.1,8.2,20.5],[98.2,4.6,4.3,20.5],[99,0,0,20.5]
];
function profile(y) {
  let i=0;while(i<sections.length-2&&sections[i+1][0]<y)i++;
  const a=sections[i],b=sections[i+1],p=sections[Math.max(0,i-1)],n=sections[Math.min(sections.length-1,i+2)];
  const dt=b[0]-a[0],t=T.MathUtils.clamp((y-a[0])/dt,0,1);
  if(i===0||i===sections.length-2){
    const fromBottom=i===0,cap=fromBottom?b:a,s=Math.sqrt(fromBottom?t:1-t);
    return [cap[1]*s,cap[2]*s,cap[3]];
  }
  return [1,2,3].map(k=>(2*t**3-3*t*t+1)*a[k]+(t**3-2*t*t+t)*(b[k]-p[k])*dt/(b[0]-p[0])
    +(-2*t**3+3*t*t)*b[k]+(t**3-t*t)*(n[k]-a[k])*dt/(n[0]-a[0]));
}
function faceZ(x,y) {
  const [w,d,c]=profile(y);
  return c+d*Math.sqrt(Math.max(0,1-(x/w)**2));
}
export const bellyHeight=(x,z)=>faceZ(x,-z)-29;

// One scalar field joins the shoulders, arms, fingers, hips and feet to the torso.
// Surface nets place one vertex in each cut cell, including the finger webs.
function bodyGeometry(){
  const step=1,ox=-77,oy=-112,oz=-44,nx=155,ny=215,nz=99,stride=nx*ny;
  const field=new Float32Array(stride*nz).fill(100);
  for(let j=0;j<ny;j++){
    const y=oy+j*step;if(y< -51||y>99)continue;
    const [w,d,c]=profile(y);
    if(w<.01)continue;
    for(let k=0;k<nz;k++)for(let i=0;i<nx;i++){
      const x=ox+i*step,z=oz+k*step;
      field[i+j*nx+k*stride]=(Math.hypot(x/w,(z-c)/d)-1)*Math.min(w,d);
    }
  }
  function limb(points,join){
    const line=new T.CatmullRomCurve3(points.map(p=>vec(...p.slice(0,3))),false,'catmullrom',.40);
    const count=(points.length-1)*5;
    const part=new Map();let last=line.getPoint(0),r0=points[0][3];
    for(let m=1;m<=count;m++){
      const t=m/count,b=line.getPoint(t),u=t*(points.length-1),s=Math.min(points.length-2,Math.floor(u));
      const r=points[s][3]+(points[s+1][3]-points[s][3])*(u-s);
      const d=b.clone().sub(last),l=d.lengthSq(),pad=Math.max(r0,r)+join+2;
      for(let k=Math.max(0,Math.floor(Math.min(last.z,b.z)-pad-oz));k<=Math.min(nz-1,Math.ceil(Math.max(last.z,b.z)+pad-oz));k++)
      for(let j=Math.max(0,Math.floor(Math.min(last.y,b.y)-pad-oy));j<=Math.min(ny-1,Math.ceil(Math.max(last.y,b.y)+pad-oy));j++)
      for(let i=Math.max(0,Math.floor(Math.min(last.x,b.x)-pad-ox));i<=Math.min(nx-1,Math.ceil(Math.max(last.x,b.x)+pad-ox));i++){
        const x=ox+i-last.x,y=oy+j-last.y,z=oz+k-last.z,h=T.MathUtils.clamp((x*d.x+y*d.y+z*d.z)/l,0,1);
        const v=Math.hypot(x-h*d.x,y-h*d.y,z-h*d.z)-(r0+(r-r0)*h),id=i+j*nx+k*stride;
        if(v<pad&&(part.get(id)??Infinity)>v)part.set(id,v);
      }
      last=b;r0=r;
    }
    for(const [id,b] of part){const a=field[id],h=Math.max(0,join-Math.abs(a-b))/join;field[id]=Math.min(a,b)-h*h*join*.25;}
  }
  for(const s of [-1,1]){
    const side=(pts,k)=>limb(pts.map(([x,y,z,r])=>{
      const hand=smooth(32,50,x)*smooth(33,0,y);
      const foot=smooth(-46,-87,y);
      return [s*(x+hand*(s>0?1.5:6)+foot*(s>0?2:0)),y+hand*(s>0?3:-1)+foot*(s>0?5:0),
        z+hand*(s>0?12:3)+foot*(s>0?8:0),r];
    }),k);
    side([[22,44,0,9],[36,35,0,9.3],[50,20,-1,9],[58,0,0,8.1],[60,-16,2,6],[57,-26,5,4.5]],8);
    for(const [dx,dy,dz,r] of [[3,-8,1.6,1.8],[-1.0,-10.8,4.5,1.9],[-5.6,-7,7.6,1.75]]){
      side([[57+dx*.45,-25,5,3],[57+dx,-29,5+dz*.28,r+1],[57+dx-.7,-25+dy,5+dz,r]],2.2);
    }
    side([[21,-35,-1,13],[23,-47,-2,11],[25,-62,-3,8.5],[28,-77,-2,5.7],[31,-89,1,3.6]],8);
    side([[31,-89,1,3.8],[33,-92,4,4.3],[35,-92.8,8.3,4.1]],3);
    for(const [dx,dz] of [[-4.0,13],[2.6,13.2],[9.5,8.3]])
      side([[34,-92,7,3],[35+dx*.45,-93,9+dz*.42,2.9],[35+dx,-93.7,8+dz,1.6]],2.3);
  }
  const ids=new Int32Array(field.length).fill(-1),p=[],idx=[];
  const ds=[0,1,nx,nx+1,stride,stride+1,stride+nx,stride+nx+1];
  for(let k=1;k<nz-1;k++)for(let j=1;j<ny-1;j++)for(let i=1;i<nx-1;i++){
    const id=i+j*nx+k*stride,inside=field[id]<0;
    if(ds.every(d=>(field[id+d]<0)===inside))continue;
    let x=0,y=0,z=0,num=0;
    for(let c=0;c<8;c++)for(let axis=0;axis<3;axis++){
      const bit=1<<axis;if(c&bit)continue;
      const a=field[id+ds[c]],b=field[id+ds[c|bit]];
      if((a<0)===(b<0))continue;
      const t=a/(a-b);x+=(c&1)+(axis===0?t:0);y+=((c>>1)&1)+(axis===1?t:0);z+=((c>>2)&1)+(axis===2?t:0);num++;
    }
    ids[id]=p.length/3;p.push(ox+i+x/num,oy+j+y/num,oz+k+z/num);
    for(const [edge,u,v] of [[1,nx,stride],[nx,stride,1],[stride,1,nx]]){
      if((field[id+edge]<0)===inside)continue;
      const a=ids[id],b=ids[id-u],c=ids[id-u-v],d=ids[id-v];
      if(Math.min(b,c,d)<0)continue;
      if(inside)idx.push(a,b,c,a,c,d);else idx.push(a,d,c,a,c,b);
    }
  }
  return geometry(p,idx);
}
function skin(time){
  const material=mat(0xffffff,{roughness:.73});
  material.onBeforeCompile=s=>{
    s.uniforms.nurseryTime=time;
    s.vertexShader='uniform float nurseryTime;varying vec3 bodyP;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      bodyP=position;
      float hand=smoothstep(40.,54.,abs(position.x))*(1.-smoothstep(-23.,31.,position.y));
      float foot=1.-smoothstep(-97.,-42.,position.y);
      transformed.z+=hand*1.9*sin(nurseryTime*.85+sign(position.x))+foot*2.35*sin(nurseryTime*.61+sign(position.x));
      transformed.x+=sign(position.x)*hand*.8*cos(nurseryTime*.85);`);
    s.fragmentShader=`varying vec3 bodyP;
      float skinHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
      float skinNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(skinHash(i),skinHash(i+vec3(1,0,0)),f.x),mix(skinHash(i+vec3(0,1,0)),skinHash(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(skinHash(i+vec3(0,0,1)),skinHash(i+vec3(1,0,1)),f.x),mix(skinHash(i+vec3(0,1,1)),skinHash(i+1.),f.x),f.y),f.z);}
    `+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 p=bodyP;float up=smoothstep(-56.,76.,p.y);
      vec3 skin=mix(vec3(.69,.255,.029),vec3(.94,.62,.066),up);
      float oval=pow(abs(p.x/44.),2.4)+pow(abs((p.y-1.)/51.),2.15);
      float bib=(1.-smoothstep(.965,1.02,oval))*smoothstep(8.,14.,p.z);
      skin=mix(skin,vec3(.94,.79,.53),bib);
      float hands=smoothstep(48.,53.,abs(p.x))*(1.-smoothstep(-28.,-18.,p.y));
      float feet=(1.-smoothstep(-92.,-85.,p.y))*smoothstep(2.,13.,p.z);
      skin=mix(skin,vec3(.16,.116,.059),max(hands,feet*.83));
      float cheek=exp(-pow((abs(p.x)-11.5)/5.0,2.)-pow((p.y-73.8)/3.1,2.))*smoothstep(25.,30.,p.z);
      skin=mix(skin,vec3(.97,.40,.126),cheek*.40);
      ${__VOYAGE__?`float smileX=clamp(p.x/7.6,-1.,1.);
      float smileY=72.7+1.40*smileX*smileX+.17*smileX;
      float below=(p.y-smileY+.47)/.58;
      float lipShade=exp(-below*below)*(1.-smoothstep(6.9,8.35,abs(p.x)))*smoothstep(25.,32.,p.z);
      float corner=exp(-pow((abs(p.x)-7.24)/1.27,2.)-pow((p.y-73.8)/.72,2.))*smoothstep(25.,32.,p.z);
      skin*=vec3(1.)-vec3(.11,.23,.28)*(lipShade+.60*corner);
      skin=mix(skin,vec3(1.02,.51,.125),cheek*.19);`:''}
      float fine=skinNoise(p*8.6),velvet=skinNoise(p*2.3);
      diffuseColor.rgb=skin*(.93+.06*velvet+.09*fine);`);
    if(__VOYAGE__)s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+.10*(skinNoise(bodyP*4.)-.5),.44,.96);');
  };
  return material;
}
export function nursery(parent){
  const figure=new T.Group();figure.rotation.x=-Math.PI/2;figure.position.y=-29;parent.add(figure);
  const time={value:0},body=mesh(figure,bodyGeometry(),skin(time));body.receiveShadow=true;body.castShadow=true;
  // A single convex surface per eye follows the skull at its perimeter.
  // The closed target collapses onto a curved slit without displacing the rim.
  const eyes=[];
  for(const side of [-1,1]){
    const verts=[],closed=[],uv=[],ids=[],rings=26,steps=96;
    for(let j=0;j<=rings;j++)for(let i=0;i<=steps;i++){
      const r=j/rings,a=i/steps*2*Math.PI,u=r*Math.cos(a),v=r*Math.sin(a);
      const x=side*9.6+u*3.63,y=82.2+v*4.12;
      const dome=1.28*(1-r*r)**1.25;
      verts.push(x,y,faceZ(x,y)+.07+dome);
      const lidY=82.2+.27*(1-u*u)+v*.13;
      closed.push(x,lidY,faceZ(x,lidY)+.085+.09*(1-r*r));
      uv.push(.5+.5*u,.5+.5*v);
      if(i<steps&&j<rings){const k=j*(steps+1)+i;ids.push(k,k+steps+1,k+1,k+1,k+steps+1,k+steps+2);}
    }
    const g=geometry(verts,ids,uv);
    g.morphAttributes.position=[new T.Float32BufferAttribute(closed,3)];
    const m=mat(0xffffff,{roughness:.30,side:T.DoubleSide});
    m.onBeforeCompile=s=>{
      s.vertexShader='varying vec2 eyeUV;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\neyeUV=uv*2.-1.;');
      s.fragmentShader='varying vec2 eyeUV;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec2 q=eyeUV;float rr=length(q);float ir=length((q-vec2(.0,-.035))*vec2(1.,.985));
        vec3 olive=mix(vec3(.19,.26,.061),vec3(.48,.63,.23),smoothstep(.71,.85,rr));
        vec3 iris=mix(vec3(.022,.044,.023),vec3(.10,.15,.067),smoothstep(.53,.75,ir));
        vec3 col=mix(iris,olive,smoothstep(.70,.79,ir));
        ${__VOYAGE__?`float angle=atan(q.y+.035,q.x);
        float fibre=sin(59.*angle+.9*sin(17.*angle)+3.4*ir)+.52*sin(113.*angle+9.*ir);
        float annulus=smoothstep(.47,.59,ir)*(1.-smoothstep(.80,.93,ir));
        col+=vec3(.136,.13,.035)*annulus*(.35+.47*fibre);
        col*=1.-.29*smoothstep(.76,.85,ir)*(1.-smoothstep(.84,.92,ir));`:''}
        col=mix(col,vec3(.0035,.0045,.005),1.-smoothstep(.49,.57,ir));
        col=mix(col,vec3(.85,.58,.08),smoothstep(.89,1.,rr));
        float light=1.-smoothstep(.078,.115,length((q-vec2(-.17,.24))*vec2(1.,1.23)));
        light+=.48*(1.-smoothstep(.025,.053,length(q-vec2(.17,-.17))));
        ${__VOYAGE__?`vec3 viewWorld=(vec4(normalize(vViewPosition),0.)*viewMatrix).xyz;
        vec2 glint=q-vec2(-.24+.32*viewWorld.x,.11+.34*viewWorld.y-.16*viewWorld.z);
        float skylight=exp(-dot(glint*vec2(3.9,9.0),glint*vec2(3.9,9.0)));
        float lid=smoothstep(.25,.93,q.y+.14*q.x*q.x);
        col*=1.-.34*lid;
        col+=vec3(.57,.79,.91)*skylight*.76;
        light=.82*(1.-smoothstep(.047,.105,length((glint-vec2(-.07,.022))*vec2(1.,1.29))));
        light+=.18*(1.-smoothstep(.029,.071,length(q-vec2(.21,-.28))));`:''}
        diffuseColor.rgb=mix(col,vec3(1.,.94,.78),light);`);
    };
    eyes.push(mesh(figure,g,m));
  }
  const p=[],idx=[],lip=mat('#865b2e',{roughness:.8,side:T.DoubleSide});
  for(let i=0;i<=72;i++){
    const t=i/72*2-1,x=t*7.6,y=72.7+1.40*t*t+.17*t,half=.055+.23*(1-t*t);
    for(const y1 of [y-half,y+half])p.push(x,y1,faceZ(x,y1)+.095);
    if(i<72){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}
  }
  mesh(figure,geometry(p,idx),lip);
  // Lift the chin about the base of the neck. Apply the very same bend to
  // the skin, both eyes and the smile, including during the eyelid morph.
  const necks=[];
  if(__VOYAGE__)for(const part of figure.children){
    const g=part.geometry,base=g.attributes.position,raised=base.clone();
    for(let i=0;i<base.count;i++){
      const y=base.getY(i),z=base.getZ(i),angle=.238*smooth(42,73,y);
      const dy=y-43,dz=z-12;
      raised.setY(i,43+dy*Math.cos(angle)-dz*Math.sin(angle));
      raised.setZ(i,12+dy*Math.sin(angle)+dz*Math.cos(angle));
    }
    g.morphAttributes.position??=[];g.morphAttributes.position.push(raised);
    // Transform the normals for the curved surface too, especially near
    // grazing light on the forehead viewed from the estuary.
    if(part===body){
      const curved=new T.BufferGeometry();curved.setIndex(g.index);curved.setAttribute('position',raised);
      curved.computeVertexNormals();g.morphAttributes.normal=[curved.getAttribute('normal')];
    }
    part.updateMorphTargets();necks.push(part);
  }
  return (t,expression=t)=>{
    const blink=Math.exp(-((expression-5.95)**2)/.008);
    time.value=t;eyes.forEach(eye=>eye.morphTargetInfluences[0]=blink);
    const lift=.07+.93*smooth(21.9,24.8,t)*(1-smooth(25.2,29.1,t));
    for(const part of necks)part.morphTargetInfluences[part.morphTargetInfluences.length-1]=lift;
  };
}
