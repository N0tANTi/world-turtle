import * as T from 'three';
import {geometry,random,vec} from './core.js';

// One unit bough grows along +X. The caller places it at a real fork in
// the trunk. The buds, blades and woody shoot share their attachment points.
export function leafBranch(seed,autumn){
  const rng=random(seed),wood=[],woodIdx=[],p=[],idx=[],colour=[],veins=[],hinges=[],variation=[];
  const phase=rng()*6.28;
  function stem(points,r0,r1){
    const first=wood.length/3,sides=5;
    for(let i=0;i<points.length;i++){
      const tangent=points[Math.min(i+1,points.length-1)].clone().sub(points[Math.max(0,i-1)]).normalize();
      const across=vec(0,1,0).cross(tangent).normalize(),up=tangent.clone().cross(across);
      const r=T.MathUtils.lerp(r0,r1,i/(points.length-1));
      for(let j=0;j<sides;j++){
        const theta=j*2*Math.PI/sides;
        points[i].clone().addScaledVector(across,r*Math.cos(theta)).addScaledVector(up,r*.64*Math.sin(theta)).toArray(wood,wood.length);
        if(i){const a=first+i*sides+j,b=first+i*sides+(j+1)%sides;
          woodIdx.push(a-sides,b-sides,a,a,b-sides,b);}
      }
    }
  }
  function blade(root,yaw,length,roll){
    const direction=vec(Math.cos(yaw),0,Math.sin(yaw)),side=vec(-direction.z,0,direction.x);
    const first=p.length/3,pitch=(rng()-.42)*.70,curve=(rng()-.5)*.19;
    const shade=(.50+.38*rng())*(.68+.32*Math.min(1,root.x)),width=length*(autumn?.26+.11*rng():.18+.06*rng());
    const tint=rng(),curl=(rng()-.53)*.41;
    // Fold each blade along its midrib. An irregular shoulder on the autumn
    // leaves separates their outline from the longer, pointed river leaves.
    const sections=[[0,0],[.20,-1],[.20,0],[.20,1],[.43,-1],[.43,0],[.43,1],
      [.67,-1],[.67,0],[.67,1],[.87,-1],[.87,0],[.87,1],[1,0]];
    for(const [u,v] of sections){
      const outline=autumn?(.4+.62*Math.sin(Math.PI*u)**.7):Math.sin(Math.PI*u)**.72;
      const r=width*outline*(1+.14*v*Math.sin(u*4.+tint*6.28));
      const tip=root.clone().addScaledVector(direction,length*u).addScaledVector(side,r*v+curve*length*u*u);
      tip.y+=length*(pitch*u+.19*Math.sin(Math.PI*u)-.29*u*u)-Math.abs(v)*r*.33+v*r*(roll+u*curl);
      tip.toArray(p,p.length);veins.push(v,u);
      hinges.push(root.x,root.y,root.z,yaw);variation.push(tint);
      const pigment=shade*(1+.12*v+.09*u);
      colour.push(pigment*(.80+.36*tint+.055*u),pigment,pigment*(1.10-.19*tint));
    }
    idx.push(first,first+1,first+2,first,first+2,first+3);
    for(let row=0;row<3;row++)for(let col=0;col<2;col++){
      const a=first+1+3*row+col;idx.push(a,a+3,a+1,a+1,a+3,a+4);
    }
    idx.push(first+10,first+13,first+11,first+11,first+13,first+12);
  }
  const axis=t=>vec(1.15*t,.43*t+.105*Math.sin(t*2.7),.11*t*Math.sin(phase+3.9*t));
  stem(Array.from({length:7},(_,i)=>axis(i/6)),.032,.004);
  for(let j=0;j<8;j++){
    const hand=j%2?1:-1,u=.19+j*.097+.015*rng(),root=axis(u);
    const reach=(.25+.23*Math.sin(u*3.0))*(.83+.31*rng()),yaw=hand*(.82+.40*rng());
    const shoot=t=>root.clone().add(vec(reach*t*Math.cos(yaw),(.035+.088*(1-u))*t+.036*Math.sin(2.9*t),
      reach*t*Math.sin(yaw)+hand*.055*t*t));
    stem([root,shoot(.5),shoot(1)],.011,.002);
    for(let k=0;k<5;k++)for(const sign of [-1,1]){
      const t=.15+k*.17+.045*rng(),leafYaw=yaw+sign*(.64+.51*rng());
      const length=(autumn?.135:.18)*(.65+.7*rng())*(1.12-.29*t);
      blade(shoot(t),leafYaw,length,(rng()-.5)*.91);
    }
    blade(shoot(.97),yaw,.16+.06*rng(),.23);
  }
  const leaves=geometry(p,idx,veins,colour);
  leaves.setAttribute('hinge',new T.Float32BufferAttribute(hinges,4));
  leaves.setAttribute('pigment',new T.Float32BufferAttribute(variation,1));
  return {leaves,wood:geometry(wood,woodIdx)};
}

const windField=`
uniform float windTime;
mat3 turnY(float a){float s=sin(a),c=cos(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
mat3 turnZ(float a){float s=sin(a),c=cos(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);}
mat3 turnX(float a){float s=sin(a),c=cos(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
// A gust advances across the bank. Branches on the same tree share the
// arriving pressure but differ in orientation, stiffness and response time.
vec2 windAt(vec2 foot,float reach){
  float along=dot(foot,vec2(.91,-.42)),across=dot(foot,vec2(.42,.91));
  float t=windTime-.14*reach;
  float front=1.79*t-.165*along+.71*sin(.067*across-.43*t);
  float swell=smoothstep(-.59,.89,sin(front)+.36*sin(.52*front+.38*t));
  float recoil=sin(front-.89)+.37*sin(front*1.82-.1*across);
  return vec2(.23+.83*swell+.17*recoil,swell);
}
`;
function windyShader(s,time,kind){
  const leaf=kind==='leaf',palm=kind==='palm';
  s.uniforms.windTime=time;
  s.vertexShader=windField+(leaf?'attribute vec4 hinge;attribute float pigment;\n':'')+s.vertexShader;
  const motion=`
    vec3 anchor=${leaf?'hinge.xyz':'position'};
    float reach=${palm?'length(anchor.xz)*.72':'length(anchor.xz)'};
    vec2 foot=instanceMatrix[3].xz,pressure=windAt(foot,reach);
    vec3 wx=normalize(instanceMatrix[0].xyz),wz=normalize(instanceMatrix[2].xyz);
    vec3 breeze=vec3(.91,0.,-.42);
    float flex=smoothstep(.0,1.44,reach);
    float sideForce=dot(breeze,wz),alongForce=dot(breeze,wx);
    float response=pressure.x*flex;
    mat3 limb=turnY(-.29*sideForce*response)*turnZ((.13+.14*alongForce)*response);
    ${palm?`limb=turnY(.07*response)*turnX(-.18*dot(wz,breeze)*response)*turnZ(.18*dot(wx,breeze)*response);`:''}
    mat3 tipTurn=mat3(1.);
    ${leaf?`float wave=sin(6.1*windTime+anchor.x*1.8+anchor.z*3.1-.17*dot(foot,vec2(.91,-.42))+2.1*pigment);
    float tremor=sin(10.9*windTime+12.*pigment+2.3*anchor.z);
    float flap=(.13+.29*pressure.y)*wave+.071*pressure.y*tremor;
    float twist=(.09+.22*pressure.y)*sin(4.8*windTime+9.2*pigment+anchor.x);
    mat3 bearing=turnY(-hinge.w);
    tipTurn=bearing*turnX(twist)*turnZ(flap)*turnY(hinge.w);`:''}
    vec3 windPosition=limb*(anchor+tipTurn*(position-anchor));
  `;
  s.vertexShader=s.vertexShader.replace('void main() {','void main() {\n'+motion)
    .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal=limb*tipTurn*objectNormal;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=windPosition;');
}
export function windMaterial(time,kind){
  const m=new T.MeshLambertMaterial(kind==='wood'?{color:'#655040'}:{vertexColors:true,side:T.DoubleSide});
  m.onBeforeCompile=s=>{
    windyShader(s,time,kind);
    if(kind!=='leaf')return;
    s.vertexShader='varying vec2 bladeUV;varying float leafHue,bladeLight;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      bladeUV=uv;leafHue=pigment;bladeLight=smoothstep(.20,1.14,length(hinge.xz));`);
    s.fragmentShader='varying vec2 bladeUV;varying float leafHue,bladeLight;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float lateral=abs(bladeUV.x),tip=bladeUV.y;
      float teeth=sin(80.*tip+leafHue*8.)*.027;
      float aa=max(fwidth(tip)*8.,.016);
      if(lateral>.976+teeth)discard;
      float f=abs(fract(7.3*tip-.77*lateral-.15*lateral*lateral+.1*leafHue)-.5);
      float veins=(1.-smoothstep(.022,.025+aa,f))*(1.-smoothstep(.08,.18,aa));
      diffuseColor.rgb*=.90+.13*tip+.11*veins;
      diffuseColor.rgb+=vec3(.012,.018,.004)*veins;
      `).replace('#include <opaque_fragment>',`
      vec3 sun=normalize((viewMatrix*vec4(-.64,.65,-.42,0.)).xyz);
      float through=pow(max(0.,dot(-normalize(vViewPosition),sun)),1.45);
      float thickness=smoothstep(.025,.14,abs(bladeUV.x));
      float edge=smoothstep(.68,1.,abs(bladeUV.x));
      float incidence=abs(dot(normal,sun));
      outgoingLight*=mix(vec3(.59,.69,.78),vec3(1.07,1.02,.95),bladeLight);
      outgoingLight+=diffuseColor.rgb*vec3(1.29,1.06,.49)*(.045+.58*through)*(.16+.84*incidence)*(.34+.53*thickness+.40*edge);
      vec3 halfLight=normalize(sun+normalize(vViewPosition));
      float wax=pow(max(0.,dot(normal,halfLight)),17.);
      outgoingLight+=vec3(.095,.093,.060)*wax*(.23+.77*bladeLight)*(.66+.34*leafHue);
      outgoingLight+=vec3(.026,.026,.009)*(1.-thickness)*sin(3.14159*bladeUV.y);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey=()=>'river-wind-'+kind;
  return m;
}
export function windDepth(time,kind){
  const m=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
  m.onBeforeCompile=s=>windyShader(s,time,kind);
  m.customProgramCacheKey=()=>'river-depth-'+kind;
  return m;
}
