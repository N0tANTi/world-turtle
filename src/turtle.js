import * as T from 'three';
import {TAU,random,fb,smooth,vec,mat,mesh,ellipsoid,geometry,strand} from './core.js';
import {scuteMaterial,cornea} from './integument.js';

// Sections run aft to fore. Each frame is perpendicular to the curved spine.
function loft(parent,sections,material,ripple=0) {
  const center=new T.CatmullRomCurve3(sections.map(([z,y])=>vec(0,y,z)));
  const radii=new T.CatmullRomCurve3(sections.map(([, ,a,b],i)=>vec(a,b,i)));
  const p=[],uv=[],ind=[],n=100,s=72;
  for(let i=0;i<=n;i++) {
    const u=i/n, c=center.getPoint(u), d=center.getTangent(u), r=radii.getPoint(u);
    for(let j=0;j<=s;j++) {
      const v=j/s, a=v*TAU, k=1+ripple*(Math.sin(u*101+1.6*Math.cos(a))*.7+Math.sin(u*207+Math.sin(a))*.3);
      p.push(c.x+Math.sin(a)*r.x*k,c.y-d.z*Math.cos(a)*r.y*k,c.z+d.y*Math.cos(a)*r.y*k);
      uv.push(v,u);
      if(i<n&&j<s){const b=i*(s+1)+j;ind.push(b,b+1,b+s+1,b+1,b+s+2,b+s+1);}
    }
  }
  return mesh(parent,geometry(p,ind,uv),material);
}
function eye(parent,side,scales,skull) {
  const g=new T.Group();parent.add(g);g.position.set(3.62*side,15.35,-64.0);
  g.quaternion.setFromUnitVectors(vec(0,0,1),vec(side,.15,-.38).normalize());
  const dark=mat(0x382d22);
  ellipsoid(g,dark,0,0,-.09,1.15,1.01,.53);
  const globe=mesh(g,new T.SphereGeometry(1,64,40),cornea());
  globe.position.z=.27;globe.scale.set(.95,.89,.48);
  const p=[],uv=[],idx=[],closed=[],colors=[],rimUV=[],blend=[],n=112,layers=18;
  g.updateWorldMatrix(true,false);skull.updateWorldMatrix(true,false);
  const ray=new T.Raycaster(),direction=vec(0,0,-1).transformDirection(g.matrixWorld);
  for(let i=0;i<=n;i++){
    const a=TAU*i/n,cs=Math.cos(a),sn=Math.sin(a);
    const edgeX=cs*(1.70+.15*sn),edgeY=sn*(sn>0?1.55:1.20);
    ray.set(g.localToWorld(vec(edgeX,edgeY,4)),direction);
    const hit=ray.intersectObject(skull,false)[0],edgeZ=hit?g.worldToLocal(hit.point.clone()).z:-.47;
    for(let j=0;j<=layers;j++){
      const t=j/layers,innerX=cs*.94,innerY=sn*(sn>0?.70:.72)*(.76+.24*Math.abs(sn))+.07*cs;
      const x=innerX*(1-t)+edgeX*t,y=innerY*(1-t)+edgeY*t;
      const fold=Math.sin(t*24+1.0*Math.sin(a*3))*Math.exp(-t*1.6);
      const base=.52+.040*Math.abs(sn)-.045*cs;
      const z=T.MathUtils.lerp(base,edgeZ-.105,smooth(.08,.93,t))+
        (.055+.14*Math.max(0,sn))*Math.sin(t*Math.PI)+.024*fold;
      const tint=new T.Color().setRGB(.105+.26*t+.028*fold,.049+.17*t+.014*fold,.031+.094*t+.012*fold);
      tint.toArray(colors,colors.length);
      p.push(x,y,z);closed.push(x,y-(1-t)*(innerY-.06*cs)*.97,z+.24*(1-t));
      uv.push(i/n,t*.18+.38);
      if(j%3===0)ray.set(g.localToWorld(vec(x,y,4)),direction);
      const under=j%3===0?ray.intersectObject(skull,false)[0]:null;
      const last=rimUV.length-2;
      if(under?.uv)rimUV.push(under.uv.x,under.uv.y);
      else if(j>0)rimUV.push(rimUV[last],rimUV[last+1]);
      else rimUV.push(hit?.uv.x??0,hit?.uv.y??0);
      blend.push(smooth(.16,.75,t));
      if(i<n&&j<layers){const b=i*(layers+1)+j;idx.push(b,b+1,b+layers+1,b+1,b+layers+2,b+layers+1);}
    }
  }
  const lidGeometry=geometry(p,idx,uv,colors);
  lidGeometry.setAttribute('rimUV',new T.Float32BufferAttribute(rimUV,2));
  lidGeometry.setAttribute('skinBlend',new T.Float32BufferAttribute(blend,1));
  lidGeometry.morphAttributes.position=[new T.Float32BufferAttribute(closed,3)];
  const skin=mat(0xffffff,{vertexColors:true,roughness:.56,normalMap:scales.normalMap,normalScale:new T.Vector2(.10,.10),side:T.DoubleSide});
  skin.onBeforeCompile=shader=>{
    shader.uniforms.headMap={value:scales.map};
    shader.vertexShader='attribute vec2 rimUV;attribute float skinBlend;varying vec2 sampleUV;varying float mixSkin;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsampleUV=rimUV;mixSkin=skinBlend;');
    shader.fragmentShader='uniform sampler2D headMap; varying vec2 sampleUV; varying float mixSkin;\n'+
      shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,texture2D(headMap,sampleUV).rgb,mixSkin);');
  };
  return mesh(g,lidGeometry,skin);
}
function carveSockets(skull) {
  const vertices=skull.geometry.attributes.position,point=vec(0,0,0);
  for(const side of [-1,1]){
    const axis=vec(side,.15,-.38).normalize(),origin=vec(3.62*side,15.35,-64);
    const inverse=new T.Quaternion().setFromUnitVectors(vec(0,0,1),axis).invert();
    for(let i=0;i<vertices.count;i++){
      point.fromBufferAttribute(vertices,i);
      const local=point.clone().sub(origin).applyQuaternion(inverse);
      if(Math.abs(local.z)>1.9)continue;
      const r=Math.hypot(local.x/1.20,local.y/1.04);
      const hollow=-.66*(1-smooth(.65,1.37,r));
      const brow=.18*Math.exp(-((r-1.29)**2)/.11)*smooth(-.20,.66,local.y);
      point.addScaledVector(axis,hollow+brow);vertices.setXYZ(i,point.x,point.y,point.z);
    }
  }
  skull.geometry.computeVertexNormals();skull.geometry.computeBoundingSphere();
}
function beak(head,skull,side) {
  const ray=new T.Raycaster(),across=vec(-side,0,0);
  function surface(y,z){
    ray.set(head.localToWorld(vec(9*side,y,z)),across);
    const hit=ray.intersectObject(skull,false)[0];
    return hit?head.worldToLocal(hit.point.clone()):null;
  }
  const line=[];
  for(let i=0;i<=27;i++){
    const u=i/27,p=surface(12.84-.31*Math.sin(u*Math.PI),-70.04+u*7.27);
    if(p){p.x+=side*.018;line.push(p.toArray());}
  }
  if(line.length>2)strand(head,line,.055,mat(0x493626),48,6);
  const p=surface(14.35,-68.64);
  if(p){
    const nostril=ellipsoid(head,mat(0x30251d),p.x,p.y,p.z,.065,.118,.19);
    nostril.rotation.z=side*.22;
  }
}
function flipper(parent,side,rear,material) {
  const root=new T.Group();parent.add(root);root.position.set(side*(rear?20:22),-3,rear?26:-21);
  const p=[],uv=[],idx=[],colors=[],rings=64,steps=42;
  for(let i=0;i<=rings;i++) {
    const t=i/rings,w=(rear?4.4:6.5)*Math.pow(Math.sin(Math.PI*t),.65)+.1;
    for(let j=0;j<=steps;j++) {
      const a=j/steps*TAU;
      p.push(side*(rear?20:33)*t,-3*Math.sin(Math.PI*t)-t*(rear?2:5)+Math.sin(a)*w*.23,
        (rear?19*t*t:-10*t+5*t*t)+Math.cos(a)*w);
      uv.push(j/steps,i/rings);
      const reef=fb(t*6+side*9,Math.cos(a)*4+rear*7);
      const light=.62+.36*reef+.14*Math.cos(a*7+t*4);
      new T.Color().setRGB(light*(.50+.29*reef),light*(.53+.43*reef),light*(.33+.23*reef)).toArray(colors,colors.length);
      if(i<rings&&j<steps){const b=i*(steps+1)+j;idx.push(b,b+1,b+steps+1,b+1,b+steps+2,b+steps+1);}
    }
  }
  const finMaterial=material.clone();finMaterial.vertexColors=true;
  mesh(root,geometry(p,idx,uv,colors),finMaterial);return root;
}
export function turtle(parent) {
  const scales=scuteMaterial('face'),neckSkin=scuteMaterial('neck'),shellSkin=scuteMaterial('shell');
  const shell=ellipsoid(parent,shellSkin,0,0,0,37.3,1,48.4,100);
  const vertices=shell.geometry.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const y=vertices.getY(i);vertices.setY(i,y*(y>0?.56:8.5));
  }
  shell.geometry.computeVertexNormals();
  const rim=mat(0x846c46), groove=mat(0x55432e),lines=[];
  for(let i=0;i<=128;i++){const a=i/128*TAU;lines.push([37.13*Math.cos(a),.32,48.13*Math.sin(a)]);}
  strand(parent,lines,.25,rim,256,8);
  const plates=[],indices=[],hues=[],rng=random(310);
  for(let i=0;i<64;i++){
    const start=plates.length/3,shade=.81+rng()*.26;
    for(let j=0;j<=5;j++)for(let k=0;k<=6;k++){
      const u=k/6,v=j/5,a=(i+.03+u*.94+.27*v)/64*TAU;
      const bulge=Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
      const radial=1.001+.005*bulge-.024*v*v;
      plates.push(37.25*radial*Math.cos(a),.26-2.55*v+.27*Math.sin(Math.PI*u)*v,48.32*radial*Math.sin(a));
      new T.Color(v<.4?'#b39661':v<.7?'#907349':'#6d563b').multiplyScalar(shade*(.8+.25*bulge)).toArray(hues,hues.length);
      if(j<5&&k<6){const b=start+j*7+k;indices.push(b,b+1,b+7,b+1,b+8,b+7);}
    }
  }
  mesh(parent,geometry(plates,indices,null,hues),mat(0xffffff,{vertexColors:true,side:T.DoubleSide}));
  for(let i=0;i<73;i++) {
    const a=i/73*TAU,points=[];
    for(let j=0;j<5;j++){const q=j/4,ang=a+.031*q;points.push([(37.2-.58*q*q)*Math.cos(ang),.12-2.2*q,(48.3-.74*q*q)*Math.sin(ang)]);}
    strand(parent,points,.07,groove,6,4);
  }
  loft(parent,[[-31,-2,5.7,5.3],[-40,-1.5,4.8,4.4],[-48,.9,4.1,3.7],[-54,6.6,3.49,3.65],[-56.6,14.6,3.36,3.52],[-58.5,19.5,3.61,3.46],[-60,21.1,3.75,3.33]],neckSkin,.060);
  const head=new T.Group();parent.add(head);head.position.y=8.15;
  const skull=loft(head,[[-56.7,12.65,.75,1.55],[-58.4,13.43,3.18,3.16],[-61.6,14.26,4.18,3.7],[-64.25,14.22,3.91,3.25],[-66.75,13.75,3,2.55],[-69,13.43,1.74,1.72],[-70.2,13.02,.16,.45]],scales,.007);
  carveSockets(skull);
  const eyes=[];
  for(const side of [-1,1]) {
    eyes.push(eye(head,side,scales,skull));
    beak(head,skull,side);
  }
  const fins=[];
  for(const side of [-1,1])for(const rear of [false,true])fins.push([flipper(parent,side,rear,shellSkin),side,rear]);
  const tail=ellipsoid(parent,neckSkin,0,-2.3,46,2.25,1.8,8.0);tail.rotation.x=.13;
  return t=>{
    const blink=.065+.91*Math.exp(-((t-5.99)**2)/.0068);
    for(const eye of eyes)eye.morphTargetInfluences[0]=blink;
    for(const [fin,side,rear] of fins) {
    fin.rotation.z=side*(.06+(rear?.085:.20)*Math.sin(t*.88+(rear?1.5:0)+side*.14));
    fin.rotation.y=side*.08*Math.cos(t*.88+(rear?1:0));
  }};
}
