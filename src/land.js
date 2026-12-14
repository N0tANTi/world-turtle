import * as T from 'three';
import {TAU,smooth,random,noise,fb,mat,mesh,geometry,batch,canvasTexture} from './core.js';

export const riverX=z=>9.2+3.6*Math.sin(z*.11)+1.35*Math.cos(z*.23);
export const radius=(x,z)=>Math.hypot(x/37,z/48);
const dome=r=>.68+8.6*Math.pow(Math.max(0,1-r*r),.78);
export const waterY=z=>dome(radius(riverX(z),z))+.30;
export const banks=z=>3.0+1.25*noise(18,z*.16)+.64*Math.sin(z*.25+1)
  +4.1*Math.exp(-((z+36)**2)/53);
export const craterCenter=[22,-13];
const cone=(x,z)=>Math.hypot((x-craterCenter[0])*.93,z-craterCenter[1]);
const desert=(x,z)=>smooth(13,24,z)*smooth(6.8,11.5,Math.abs(x-riverX(z)))*smooth(36,22,x);
// A fault crosses the shell diagonally. Two secondary ridges feed the same crest.
function alpine(x,z) {
  const y=z-(6+.40*x+2.7*Math.sin(x*.25));
  const crest=1-smooth(0,15,Math.abs(y));
  const spur=1-smooth(0,6.5,Math.abs(y-3.5*Math.sin(x*.39)-3.3));
  return Math.max(crest,.75*spur)*smooth(-36,-20,x)*smooth(37,28,x);
}
function glacier(x,z) {
  return smooth(.08,.64,alpine(x,z))*smooth(4.8,8.2,Math.abs(x-riverX(z)));
}
export function height(x,z) {
  const r=radius(x,z),h=dome(r);
  const d=Math.abs(x-riverX(z)), shore=smooth(banks(z)*.60,banks(z)+7,d);
  const n=fb(x*.13,z*.13),rock=fb(x*.5+28,z*.48);
  const edge=smooth(1,.87,r),vc=cone(x,z);
  const ridge=alpine(x,z);
  const mountain=ridge*(3.4+4.6*fb(x*.22,41+z*.22)+1.65*Math.sin(x*.60)+1.65*rock);
  const angle=Math.atan2(z-craterCenter[1],x-craterCenter[0]);
  const erosion=(Math.sin(angle*9+rock*2.2)*.53+Math.sin(angle*17+.9)*.23)*smooth(1,4,vc);
  const volcano=Math.max(0,9.9-vc*(.78+.12*rock)+erosion) - Math.max(0,2.4-vc)*1.95;
  const ridges=(1-Math.abs(n*2-1))*1.8+rock*1.9;
  const valleyWalls=smooth(3,12,d)*smooth(20,11,d)*(3.3+5*fb(x*.080+32,z*.071))*smooth(-42,-30,z);
  const shelf=desert(x,z);
  const dunes=.85+1.6*Math.pow(.5+.5*Math.sin(x*.68+z*.36+n*3),1.65);
  const dryLand=T.MathUtils.lerp(.85+(n-.35)*5+ridges,dunes,shelf);
  const hillside=h+edge*(dryLand+Math.max(mountain,volcano*1.14,valleyWalls));
  const tidal=smooth(-23,-35,z)*smooth(1.06,.95,r);
  const islet=tidal*smooth(1.7,3.2,d)*smooth(.51,.71,fb(x*.28,z*.33))*(2.0+2.1*rock);
  const channel=T.MathUtils.lerp(waterY(z)-.62-.32*n,hillside,shore)+islet;
  return channel*smooth(1.03,1,r);
}
function terrainColor(x,z,y) {
  const r=radius(x,z),n=fb(x*.29,z*.29),s=fb(x*.09+81,z*.09),v=cone(x,z),dist=Math.abs(x-riverX(z));
  const c=new T.Color('#455535'),stone=new T.Color('#99958a');
  c.lerp(new T.Color(s>.49?'#d6b17b':'#c18f68'),desert(x,z));
  if(x<0&&z<11)c.set(s>.51?'#805e38':'#717645');
  if(v<15)c.lerp(new T.Color(n>.54?'#49383a':'#282a30'),smooth(15,8,v));
  const glacierMask=glacier(x,z);
  if(glacierMask>.02){
    const face=(height(x+.24,z)-height(x-.24,z))/.48;
    const snow=smooth(-1.45,.8,face+(n-.5)*4.1);
    c.lerp(stone,glacierMask*.88);
    c.lerp(new T.Color('#dce6f7'),glacierMask*(.26+.72*snow));
  }
  if(dist<banks(z)+2)c.lerp(new T.Color('#6b7f4d'),smooth(banks(z)+2,banks(z),dist)*.85);
  if(z<-26&&dist<banks(z)+2)c.lerp(new T.Color('#d4bb85'),smooth(-26,-37,z)*.76);
  if(r>.93)c.lerp(new T.Color('#776c4d'),smooth(.93,1,r)*.75);
  return c.multiplyScalar(.64+n*.7);
}
function terrain(parent) {
  const p=[],c=[],uv=[],idx=[],biomes=[],rings=176,slices=384;
  for(let i=0;i<=rings;i++)for(let j=0;j<=slices;j++) {
    const r=i/rings,a=j/slices*TAU,x=r*37*Math.cos(a),z=r*48*Math.sin(a),y=height(x,z);
    p.push(x,y,z);uv.push(x/3,z/3);terrainColor(x,z,y).toArray(c,c.length);
    biomes.push(glacier(x,z),smooth(14.6,7.3,cone(x,z)),desert(x,z));
    if(i<rings&&j<slices){const k=i*(slices+1)+j;idx.push(k,k+1,k+slices+1,k+1,k+slices+2,k+slices+1);}
  }
  const mapCanvas=document.createElement('canvas');mapCanvas.width=mapCanvas.height=256;
  const ctx=mapCanvas.getContext('2d'),img=ctx.createImageData(256,256),rng=random(304);
  for(let y=0;y<256;y++) for(let x=0;x<256;x++) {
    const j=(y*256+x)*4, tone=195+38*noise(x*.32,y*.32)+rng()*20;
    img.data[j]=tone;img.data[j+1]=tone;img.data[j+2]=tone;img.data[j+3]=255;
  }
  ctx.putImageData(img,0,0);
  const tex=canvasTexture(mapCanvas);tex.wrapS=tex.wrapT=T.RepeatWrapping;
  const rock=mat(0xffffff,{vertexColors:true,map:tex,bumpMap:tex,bumpScale:.12});
  const geom=geometry(p,idx,uv,c);
  geom.setAttribute('biome',new T.Float32BufferAttribute(biomes,3));
  rock.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 biome;varying vec3 strataP,habitat;\n'+
      shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstrataP=position;habitat=biome;');
    shader.fragmentShader=`varying vec3 strataP,habitat;
      float stoneHash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float stoneNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(stoneHash(i),stoneHash(i+vec2(1,0)),f.x),mix(stoneHash(i+vec2(0,1)),stoneHash(i+1.),f.x),f.y);}
      `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 N=normalize(cross(dFdx(strataP),dFdy(strataP)));vec2 p=strataP.xz;
        float broad=stoneNoise(p*.68),grain=stoneNoise(p*7.8+strataP.y*.49);
        float ridge=abs(stoneNoise(p*1.32+vec2(strataP.y*.53,broad))-.50);
        float seam=smoothstep(.026,.21,ridge+.028*grain);
        float snow=smoothstep(.28,.79,abs(N.y)+.41*(broad-.5)+.18*(grain-.5)-.38*(1.-seam));
        vec3 slate=mix(vec3(.035,.043,.063),vec3(.25,.28,.34),.48*broad+.35*grain+.17*seam);
        vec3 drifts=mix(slate,vec3(.75,.81,.91)*(.82+.18*grain),snow);
        diffuseColor.rgb=mix(diffuseColor.rgb,drifts,habitat.x*.97);
        float block=abs(stoneNoise(p*2.4+vec2(grain*.35))-.48);
        vec3 basalt=mix(vec3(.019,.017,.023),vec3(.115,.083,.071),smoothstep(.018,.26,block)*(.35+.65*broad));
        basalt*=.61+.78*grain;diffuseColor.rgb=mix(diffuseColor.rgb,basalt,habitat.y*.94);
        float bedding=.91+.09*sin(strataP.y*9.+p.x*.6+2.3*broad);
        diffuseColor.rgb*=mix(1.,bedding,habitat.z);
      `);
  };
  const ground=mesh(parent,geom,rock);
  ground.receiveShadow=true;ground.castShadow=true;
}
export function leafSpray() {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
  const ctx=canvas.getContext('2d'),rng=random(792);
  function twig(x,y,angle,len,depth) {
    const ex=x+Math.cos(angle)*len,ey=y+Math.sin(angle)*len;
    ctx.lineWidth=depth*.7+.7;ctx.strokeStyle='rgba(128,128,118,.95)';
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo((x+ex)*.5+2,(y+ey)*.5,ex,ey);ctx.stroke();
    for(let side of [-1,1])for(let k=0;k<5;k++){
      const t=.15+k*.17+rng()*.04,ax=x+(ex-x)*t,ay=y+(ey-y)*t,a=angle+side*(.54+rng()*.28);
      if(depth>0&&k%2===0){twig(ax,ay,a,len*(.30+rng()*.18),depth-1);continue;}
      const l=5+rng()*5,b=1.6+rng()*2.8,shade=Math.floor(162+rng()*91);
      ctx.save();ctx.translate(ax,ay);ctx.rotate(a);ctx.fillStyle='rgb('+shade+','+shade+','+shade+')';
      ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(l*.44,-b,l,0);ctx.quadraticCurveTo(l*.53,b*.72,0,0);ctx.fill();ctx.restore();
    }
  }
  for(let k=0;k<13;k++)twig(96,145,-Math.PI*.5+(k-6)*.207,64+rng()*46,2);
  const g=new T.PlaneGeometry(2,1.85,1,1);
  const m=new T.MeshLambertMaterial({map:canvasTexture(canvas),alphaTest:.42,side:T.DoubleSide,color:0xffffff});
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight+=diffuseColor.rgb*vec3(.11,.16,.07);\n#include <opaque_fragment>');
  };
  return [g,m];
}
export function palmLeaves() {
  const p=[],colors=[],rng=random(808);
  const tri=(a,b,c,col)=>{p.push(...a,...b,...c);for(let j=0;j<3;j++)new T.Color(col).toArray(colors,colors.length);};
  for(let leaf=0;leaf<13;leaf++){
    const a=leaf*2.399+rng()*.22,len=1.3+rng()*.8,dx=Math.cos(a),dz=Math.sin(a);
    const at=t=>[dx*t*len,.04+Math.sin(Math.PI*t)*.51-t*t*.41,dz*t*len];
    for(let k=0;k<15;k++) {
      const t=k/15,tip=(k+1)/15,s=at(t),e=at(tip),w=.024*(1-t*.8);
      tri([s[0]-dz*w,s[1],s[2]+dx*w],[s[0]+dz*w,s[1],s[2]-dx*w],e,'#9caa56');
      for(const side of [-1,1]){
        const b=Math.pow(Math.sin(Math.PI*(.05+.9*t)),.6)*.39+.025;
        const end=[e[0]-side*dz*b+dx*.20,e[1]-.11-b*.35,e[2]+side*dx*b+dz*.20];
        tri(s,e,end,side>0?'#a5be60':'#759b50');
      }
    }
  }
  return geometry(p,null,null,colors);
}
// Object-space relief and shadows break up each crown or boulder right down to leaf scale.
export function mottled(kind) {
  const m=new T.MeshStandardMaterial({roughness:.91});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 patchPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npatchPos=(instanceMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader=`varying vec3 patchPos;
      float fieldHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
      float fieldNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(fieldHash(i),fieldHash(i+vec3(1,0,0)),f.x),mix(fieldHash(i+vec3(0,1,0)),fieldHash(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(fieldHash(i+vec3(0,0,1)),fieldHash(i+vec3(1,0,1)),f.x),mix(fieldHash(i+vec3(0,1,1)),fieldHash(i+vec3(1)),f.x),f.y),f.z);}
      `+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float fol=fieldNoise(patchPos*4.5)*.47+fieldNoise(patchPos*14.)*.34+fieldNoise(patchPos*35.)*.19;
        diffuseColor.rgb*=`+(kind==='leaf'?`(.37+1.18*smoothstep(.25,.74,fol));
        diffuseColor.rgb+=vec3(.065,.078,.014)*smoothstep(.54,.74,fol);`:`(.52+.77*fol);
        diffuseColor.rgb+=vec3(.039,.055,.019)*smoothstep(.39,.68,fieldNoise(patchPos*2.));`));
  };m.customProgramCacheKey=()=>kind;return m;
}
function understory(parent) {
  const rng=random(4152),p=[],c=[],idx=[],ferns=[],stones=[];
  const greens=['#698442','#4d7a3a','#83924c','#3e683d','#789455'];
  for(let i=0;i<19000;i++) {
    const z=-44+rng()*79,side=rng()>.5?1:-1;
    const x=riverX(z)+side*(banks(z)*.68+Math.pow(rng(),1.55)*10),y=height(x,z);
    if(radius(x,z)>.985||y<waterY(z)-.12)continue;
    const size=.18+rng()*.51,clr=new T.Color(greens[i%greens.length]);
    if(i%12===0){ferns.push([x,y,z,size*.79,size*.63,size*.79,rng()*TAU,'#98b276']);continue;}
    if(i%19===0)stones.push([x,y-size*.13,z,size*.9,size*.6,size,rng()*TAU,'#696957']);
    for(let j=0;j<5;j++){
      const a=rng()*TAU,dx=Math.cos(a),dz=Math.sin(a),l=size*(.55+rng()),w=l*(.06+rng()*.10);
      const k=p.length/3;
      p.push(x,y-.07,z,x+dx*l*.22+dz*w,y+l*.46,z+dz*l*.22-dx*w,x+dx*l*.22-dz*w,y+l*.46,z+dz*l*.22+dx*w,x+dx*l*.77,y+l*.68,z+dz*l*.77);
      const dark=clr.clone().multiplyScalar(.38),light=clr.clone().multiplyScalar(1.12);
      for(const col of [dark,clr,clr,light])col.toArray(c,c.length);
      idx.push(k,k+1,k+2,k+1,k+3,k+2);
    }
  }
  mesh(parent,geometry(p,idx,null,c),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  batch(parent,palmLeaves(),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),ferns);
  batch(parent,new T.IcosahedronGeometry(1,1),mottled('stone'),stones);
}
function vegetation(parent) {
  const rng=random(30283),wood=[],tops=[],sprays=[],palms=[],rocks=[],conifers=[];
  const leafColors=['#366334','#50863b','#5c8932','#70993b','#295c3c','#476e32','#809c3a'];
  for(let i=0;i<15300;i++) {
    const x=(rng()-.5)*74,z=(rng()-.5)*96,r=radius(x,z);
    if(r>.985)continue;
    const y=height(x,z),d=Math.abs(x-riverX(z)),v=cone(x,z);
    const size=(.31+Math.pow(rng(),1.7)*1.19)*(d<9.8&&z>-36?.98:.48);
    const ice=glacier(x,z),sand=desert(x,z);
    if(d<banks(z)+.9||r>.965||v<12.2+1.6*noise(x*.41,z*.41)||ice>.48||sand>.47) {
      if(rng()<.15&&y<16.3&&v>14&&ice<.12&&r<.91)rocks.push([x,y-size*.37,z,size*.93,size*.47,size*.7,rng()*TAU,'#626b53']);
      continue;
    }
    const autumn=x<-2&&z<9, elevated=ice>.17;
    if(elevated&&rng()>.23){
      conifers.push([x,y+size*1.3,z,size*.72,size*2.75,size*.72,rng()*TAU,'#455b45']);
      continue;
    }
    if(rng()>.52+fb(x*.16,z*.16)*.48)continue;
    const h=size*(1.75+rng()*1.48),a=rng()*TAU;
    const palm=!autumn&&rng()<(d<9?.13:.036), base=palm?h*1.37:h;
    wood.push([x,y+base*.39,z,size*.105,base*1.26,size*.105,a,palm?'#776c4c':'#544c36']);
    if(palm){palms.push([x,y+base,z,size*.89,size*.96,size*.89,a,'#c6dd9d']);continue;}
    const palette=autumn?['#cd8544','#af5b35','#d9a54a','#a86c40']:leafColors;
    const col=palette[Math.floor(rng()*palette.length)];
    for(let k=0;k<4;k++){
      const angle=k*2.4+a,rad=k===0?0:size*.66,cx=x+Math.cos(angle)*rad,cz=z+Math.sin(angle)*rad;
      const cy=y+h+(k===0?.38:-rng()*.28)*size,cs=size*(.63+rng()*.39);
      tops.push([cx,cy,cz,cs*.86,cs*(.53+rng()*.21),cs*.79,angle,col]);
      if(d<16||rng()<.18){
        for(let b=0;b<4;b++){
          const turn=angle+b*1.57;
          sprays.push([cx+Math.sin(turn)*cs*.43,cy+cs*.09,cz+Math.cos(turn)*cs*.43,cs*1.53,cs*1.03,cs,turn,col,-.18,.34]);
        }
      }
    }
  }
  const plain=new T.MeshLambertMaterial({color:0xffffff});
  batch(parent,new T.CylinderGeometry(.58,1,1,6),plain,wood);
  const crown=new T.IcosahedronGeometry(1,2),pos=crown.attributes.position;
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),q=.8+.37*noise(x*13+z*21,y*13);pos.setXYZ(i,x*q,y*q,z*q);}
  const canopy=batch(parent,crown,mottled('leaf'),tops);canopy.castShadow=true;canopy.receiveShadow=true;
  const [spray,leaves]=leafSpray();const twigs=batch(parent,spray,leaves,sprays);twigs.receiveShadow=true;
  batch(parent,palmLeaves(),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),palms);
  batch(parent,new T.IcosahedronGeometry(1,1),mottled('stone'),rocks);
  const needles=[],needleColors=[];
  for(let tier=0;tier<7;tier++)for(let j=0;j<11;j++){
    const u=tier/7,a=j/11*TAU+tier*1.7,r=(1-u)*(.71+.29*rng()),y=-.48+u*.86;
    const tip=[Math.cos(a)*r,y-.055+rng()*.048,Math.sin(a)*r],center=[0,y+.16,0];
    for(const side of [-1,1]){
      needles.push(...center,...tip,Math.cos(a+side*.34)*r*.55,y+.037,Math.sin(a+side*.34)*r*.55);
      for(const clr of ['#4e634a','#869078','#647d5a'])new T.Color(clr).toArray(needleColors,needleColors.length);
    }
  }
  batch(parent,geometry(needles,null,null,needleColors),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),conifers);
}
function mesas(parent) {
  const rng=random(811),p=[],c=[],idx=[];
  const layers=['#985e45','#be8761','#a4654e','#d2a476','#b7794f','#e2b880'];
  for(let i=0;i<54;i++) {
    const x=-29+rng()*44,z=19+rng()*24;
    if(radius(x,z)>.94||desert(x,z)<.4)continue;
    const base=height(x,z)-.22,rad=.45+Math.pow(rng(),1.3)*1.9,h=rad*(.75+rng()*1.1),n=14,start=p.length/3;
    for(let j=0;j<9;j++)for(let k=0;k<n;k++) {
      const a=k/n*TAU,r=rad*(1.12-j*.068+(j%2)*.08)*(.8+.32*noise(k*.6,i));
      p.push(x+Math.cos(a)*r,base+j*h/8,z+Math.sin(a)*r*.78);
      new T.Color(layers[j%6]).toArray(c,c.length);
      if(j<8){const b=start+j*n+k,l=start+j*n+(k+1)%n;idx.push(b,b+n,l,l,b+n,l+n);}
      else if(k>0&&k<n-1)idx.push(start+8*n,start+8*n+k+1,start+8*n+k);
    }
  }
  mesh(parent,geometry(p,idx,null,c),mat(0xffffff,{vertexColors:true,flatShading:true,side:T.DoubleSide}));
}
function woodland(parent) {
  const rng=random(2781),small=[];
  for(let i=0;i<52000;i++){
    const x=(rng()-.5)*74,z=(rng()-.5)*96,d=Math.abs(x-riverX(z));
    if(radius(x,z)>.98||d<banks(z)+1||cone(x,z)<11+2.3*fb(x*.35,z*.35))continue;
    const ice=glacier(x,z),sand=desert(x,z),cover=fb(x*.135,z*.135);
    if(ice>.58+cover*.14||sand>.5+cover*.16||rng()>.33+cover*.88)continue;
    const scale=.10+Math.pow(rng(),1.2)*(.42+.30*cover),y=height(x,z);
    const dry=x<-2&&z<12;
    const colors=dry?['#b86f33','#be8a39','#ce993f','#984c28']:['#3c6937','#5c8032','#719239','#41683c'];
    small.push([x,y+.37*scale,z,scale,scale*(.69+rng()*.28),scale*.91,rng()*TAU,colors[i%4]]);
  }
  const crowns=batch(parent,new T.IcosahedronGeometry(1,1),mottled('leaf'),small);
  crowns.receiveShadow=true;
}
export function continent(parent) {terrain(parent);mesas(parent);vegetation(parent);understory(parent);woodland(parent);}
