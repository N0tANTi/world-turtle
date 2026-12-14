import * as T from 'three';
import {TAU,batch,fb,geometry,mesh,random,smooth} from './core.js';
import {riverAxis,riverWidth,waterLevel} from './voyage-camera.js';
import {springs,springBed,surfaceHeight} from './voyage-surface.js';

// The bed and the separate boulders sample the same exposed formation.
export function cliffExposure(x,s){
  for(const f of springs){
    const ds=Math.abs(s-f.s),width=f.width;
    if(ds>width*3.55)continue;
    const bank=(x-riverAxis(s))*f.side-riverWidth(s);
    const mask=smooth(-6,-2.6,bank)*(1-smooth(5.3,14,bank))*(1-smooth(width*1.72,width*3.55,ds));
    return [mask,mask*(1-smooth(width*.64,width*2.7,ds))];
  }
  return [0,0];
}

export function fracturedShoulders(f,cobble){
  const rng=random(f.side===1?5841:9528),blocks=[];
  function block(u,lane,rx,rz,h,yaw){
    // Leave the established feeder channels clear at the lip. The rock
    // follows the edge of the watercourse even when its long axis is tilted.
    const ext=1.32*Math.hypot(rx*Math.sin(yaw),rz*Math.cos(yaw));
    const offset=springBed(f,u,lane).s-f.s-.70;
    const outside=Math.max(0,.92*f.width+.32+ext-Math.abs(offset));
    return cobble(f,u,lane+Math.sign(lane)*outside/f.width,rx,rz,h,yaw);
  }
  for(const hand of [-1,1]){
    // Broad buttresses bury their uphill backs in the bank. A second,
    // staggered line below forms a broken toe, outside the falling jets.
    let lane=1.14;
    for(let j=0;j<7;j++){
      const taper=1-smooth(1.6,3.15,lane),u=.42+.085*Math.sin(.8*j+f.side)+.065*rng();
      const ledge=(.55+.45*taper)*(.73+.49*rng());
      blocks.push(block(u,hand*lane,(2.15+1.09*rng())*ledge,(1.37+1.23*rng())*ledge,
        (2.05+2.15*rng())*ledge,hand*(.20+.55*rng())));
      blocks.push(block(u+.18+.08*rng(),hand*(lane+.07),(1.21+.86*rng())*ledge,
        (1.01+.88*rng())*ledge,(1.25+1.52*rng())*ledge,hand*(.31+.61*rng())));
      lane+=.22+.18*rng();
    }
  }
  return blocks;
}

const surfaceGLSL=`
float cliffHash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cliffNoise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
  return mix(mix(cliffHash(i),cliffHash(i+vec2(1,0)),u.x),mix(cliffHash(i+vec2(0,1)),cliffHash(i+1.),u.x),u.y);}
// x = moss, y = exposed damp stone, z = relief for the shading normal.
vec3 humidRock(vec3 p,vec3 n,float plume,float runoff,inout vec3 colour){
  vec2 face=vec2(.43*p.x+p.z,p.y+.18*p.x-.19*p.z);
  float warp=cliffNoise(face*.48),facet=cliffNoise(face*1.45+vec2(warp,-warp));
  float grain=cliffNoise(face*10.7+vec2(facet,warp)),topgrain=cliffNoise(p.xz*4.15+.63*facet);
  float joint=abs(cliffNoise(vec2(1.12*face.x+.38*face.y,.34*face.y)+.67*warp)-.46);
  float bed=abs(fract(.82*face.y-.19*face.x+.71*warp+.24*facet)-.5);
  float seam=(1.-smoothstep(.013,.062,bed))*smoothstep(.28,.71,warp+.15*grain);
  float crack=1.-max(seam,(1.-smoothstep(.014,.075,joint))*.78);
  float seep=cliffNoise(vec2(2.24*face.x+.60*warp,.16*p.y+.29*facet));
  float wet=max(runoff,.90*plume*(.30+.70*smoothstep(.24,.73,seep))*(1.-.40*max(n.y,0.)));
  wet=max(wet,.83*(1.-smoothstep(2.12,3.36,p.y)));
  float habitat=.60*max(n.y,0.)+.33*warp+.25*topgrain+.12*plume-.31*runoff-.12*(1.-crack);
  float moss=smoothstep(.40,.63,habitat)*smoothstep(2.12,2.70,p.y);
  vec3 slate=mix(vec3(.061,.074,.087),vec3(.28,.249,.178),.58*warp+.42*facet);
  float mineral=cliffNoise(face*3.58+vec2(1.7*facet,2.1*warp));
  slate*=mix(.71,1.,crack)*(.69+.33*grain+.30*mineral);
  slate+=vec3(.10,.091,.076)*smoothstep(.59,.86,mineral)*(1.-seam);
  slate*=mix(vec3(1.),vec3(.43,.54,.58),wet);
  float tuft=cliffNoise(p.xz*11.2+vec2(p.y*.83,topgrain));
  vec3 velvet=mix(vec3(.032,.065,.021),vec3(.229,.274,.061),smoothstep(.22,.78,.47*topgrain+.35*warp+.18*tuft));
  colour=mix(slate,velvet*(.74+.42*tuft),moss);
  return vec3(moss,wet,.006*facet+.0023*crack+.0024*grain+.0034*mineral+.0037*moss*tuft);
}
`;

export function dressCliff(shader,terrain){
  const varying='varying vec3 cliffP,cliffN;varying vec2 exposure;\n';
  shader.vertexShader=(terrain?'attribute vec2 cliffHabitat;':'attribute float wetness;')+varying+shader.vertexShader
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      cliffP=position;cliffN=normal;exposure=${terrain?'cliffHabitat':'vec2(1.,wetness)'};`);
  shader.fragmentShader=varying+surfaceGLSL+shader.fragmentShader.replace('#include <alphamap_fragment>',`#include <alphamap_fragment>
    vec3 cliffSurface=vec3(0.);
    if(exposure.x>.001){
      vec3 stone=diffuseColor.rgb;
      cliffSurface=humidRock(cliffP,normalize(cliffN),${terrain?'exposure.y':'max(.40,exposure.y)'},${terrain?'0.':'exposure.y'},stone);
      diffuseColor.rgb=mix(diffuseColor.rgb,stone,exposure.x);
    }`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,mix(.84-.58*cliffSurface.y,.96,cliffSurface.x),exposure.x);`)
    .replace('#include <clearcoat_normal_fragment_begin>',`
      vec3 dxCliff=dFdx(-vViewPosition),dyCliff=dFdy(-vViewPosition);
      vec3 edgeX=cross(dyCliff,normal),edgeY=cross(normal,dxCliff);
      float detCliff=dot(dxCliff,edgeX),reliefCliff=cliffSurface.z*exposure.x;
      vec3 bevel=abs(detCliff)*normal-sign(detCliff)*(dFdx(reliefCliff)*edgeX+dFdy(reliefCliff)*edgeY);
      if(exposure.x>.001&&dot(bevel,bevel)>1e-22)normal=normalize(bevel);
      #include <clearcoat_normal_fragment_begin>`);
}

// Small plants break the skyline where a ledge can actually hold soil.
export function ledgeFerns(parent,f,rocks){
  const rng=random(f.side===1?6703:3521),p=[],idx=[],colors=[],plants=[];
  for(let j=0;j<9;j++){
    const a=j*2.399+.48*rng(),len=.38+.61*rng(),dx=Math.cos(a),dz=Math.sin(a);
    for(let k=0;k<9;k++){
      const u=(k+.6)/10,r=len*u,y=len*(.16+Math.sin(u*2.27)*.50);
      const span=len*(.047+.135*Math.sin(Math.PI*u));
      for(const hand of [-1,1]){
        const offset=p.length/3,along=len*.13,xx=r*dx,zz=r*dz;
        p.push(xx,y,zz,xx+dx*along,y+.022,zz+dz*along,xx+dx*along-hand*dz*span,y-.047,zz+dz*along+hand*dx*span);
        idx.push(offset,offset+1,offset+2);
        const light=.54+.38*u+.13*rng();colors.push(light*.65,light,.52*light,light*.76,light,.55*light,light*.95,light,.54*light);
      }
    }
  }
  function stoneTop(x,z){
    let h=surfaceHeight(x,-z);
    for(const r of rocks)h=Math.max(h,r.top(x,z));
    return h;
  }
  for(let i=0;i<370;i++){
    const b=rocks[i%rocks.length],x=b.p.x+(rng()-.5)*1.7*b.rx,z=b.p.z+(rng()-.5)*1.7*b.rz,y=b.top(x,z);
    if(!Number.isFinite(y)||y<waterLevel+.60||Math.abs(z+f.s)<f.width*.75||Math.abs(stoneTop(x,z)-y)>.1)continue;
    if(Math.abs(stoneTop(x+.19,z)-stoneTop(x-.19,z))>.61)continue;
    const size=.28+.68*rng()**1.5;
    plants.push([x,y-.06,z,size,size*(.65+.62*rng()),size,rng()*TAU,rng()<.64?'#96ac72':'#b8bc67']);
  }
  const fronds=batch(parent,geometry(p,idx,null,colors),new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}),plants);
  if(fronds){fronds.castShadow=true;fronds.receiveShadow=true;}
  hangingGrowth(parent,f,stoneTop,rng);
}

// Sample the outermost face at each height so trailing growth follows block
// corners and stays in contact with overlapping ledges.
function hangingGrowth(parent,f,stoneTop,rng){
  const step=.16,span=f.width*3.35,profiles=[],along0=f.s-span;
  for(let i=0;i<2+Math.ceil(2*span/step);i++){
    const s=along0+i*step,bank=riverAxis(s)+f.side*riverWidth(s),heights=[];
    for(let d=-6;d<=8.5;d+=.13)heights.push(stoneTop(bank+f.side*d,-s));
    profiles.push({bank,heights});
  }
  function edge(row,y){
    const {bank,heights}=profiles[row],i=heights.findIndex(h=>h>=y);
    if(i<1)return NaN;
    const part=(y-heights[i-1])/Math.max(.0001,heights[i]-heights[i-1]);
    return bank+f.side*(-6+(i-1+part)*.13);
  }
  function face(s,y){
    const v=(s-along0)/step,i=Math.floor(v);
    if(i<0||i+1>=profiles.length)return NaN;
    const a=edge(i,y),b=edge(i+1,y);
    return a+(b-a)*(v-i)-f.side*.048;
  }
  const p=[],ix=[],col=[],pigment=new T.Color();
  const swatches=['#567345','#719242','#92a552','#536f57','#83944e'];
  for(let clump=0;clump<185;clump++){
    const s=f.s+(rng()<.5?-1:1)*f.width*(.85+2.34*rng());
    const y=waterLevel+1.0+7.8*rng(),patch=fb(s*.56,y*.38);
    if(patch<.40||!Number.isFinite(face(s,y)))continue;
    const n=4+Math.floor(8*rng()),length=.52+1.97*rng()**1.4;
    for(let j=0;j<n;j++){
      const ss=s+(rng()-.5)*.88,yy=y+(rng()-.5)*.43,fall=length*(.57+.58*rng());
      const arc=(rng()-.45)*.67,phase=rng()*TAU;
      pigment.set(swatches[Math.floor(rng()*swatches.length)]);
      for(let k=0;k<11;k++){
        const t=k/11,zs=ss+arc*t+.09*Math.sin(t*4.+phase),h=yy-fall*t;
        const x=face(zs,h);
        if(!Number.isFinite(x)||h<waterLevel+.29)break;
        const w=(.052+.088*rng())*(1.1-.67*t),drop=.09+.094*rng();
        for(const hand of [-1,1]){
          const b=p.length/3,mid=x-f.side*w*(.63+.82*rng());
          p.push(x,h,-zs,mid,h-drop*.49,-zs+hand*w*.43,x-f.side*w*.33,h-drop,-zs+hand*w*1.72,x,h-.056,-zs);
          ix.push(b,b+1,b+3,b+1,b+2,b+3);
          for(const shade of [.66,.99,.85,.69])col.push(pigment.r*shade,pigment.g*shade,pigment.b*shade);
        }
      }
    }
  }
  const growth=mesh(parent,geometry(p,ix,null,col),new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}));
  growth.receiveShadow=true;growth.castShadow=true;
}
