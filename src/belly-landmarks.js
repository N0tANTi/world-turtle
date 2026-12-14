import * as T from 'three';
import {TAU,geometry,mesh,noise,smooth} from './core.js';
import {bellyHeight} from './nursery.js';
import {ORIGIN,SCALE} from './voyage-camera.js';
import {springs} from './voyage-surface.js';
import {vapor} from './flight.js';

const vertex=`varying vec2 tex;void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const noiseGL=`
  float hash2(vec2 p){vec3 h=fract(p.xyx*.1031);h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);}
  float value2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+1.),f.x),f.y);}
`;

// Layers lie inside the relief and share its depth test. Each wind bank has
// its own elevation, shape and drift, which also drive its shadow on the ground.
export function summitWeather(parent,time,height,land){
  const banks=[[-17,-11,8.3,2.9,.38],[-7,-1.6,9.7,2.5,.61],[3,5.6,7.5,2.1,.78],[17,6.6,6.2,1.9,.43]];
  const params=banks.map(([x,z,rx,rz])=>new T.Vector4(x,z,rx,rz));
  const field=`uniform vec4 banks[4];uniform float cloudTime;
    vec2 cloudCoord(vec2 world,int i){
      vec4 bank=banks[i];float k=float(i);
      vec2 wind=(cloudTime-32.)*vec2(.53+.057*k,-.14);
      vec2 q=world-bank.xy-wind;
      return vec2(dot(q,vec2(.8,-.6)),dot(q,vec2(.6,.8)))/bank.zw;
    }`;
  land.onBeforeCompile=s=>{
    s.uniforms.banks={value:params};s.uniforms.cloudTime=time;
    s.vertexShader='attribute vec2 reliefZone;varying vec2 zone;varying vec3 mapPoint,mapNormal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmapPoint=position;mapNormal=normal;zone=reliefZone;');
    s.fragmentShader='varying vec2 zone;varying vec3 mapPoint,mapNormal;\n'+noiseGL+field+'\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 N=normalize(mapNormal),P=mapPoint;
      float grain=value2(P.xz*1.43+vec2(P.y*.66,.0)),blocks=value2(P.xz*.62+P.y*.22);
      float seam=fract(.85*P.y+.41*P.x+.17*P.z+.63*blocks);
      float cliff=(1.-smoothstep(.048,.078,zone.y))*smoothstep(-.028,-.008,zone.y);
      diffuseColor.rgb*=1.-.33*cliff*(1.-smoothstep(.02,.23,seam));
      float alpine=smoothstep(3.,6.,zone.x)*smoothstep(.032,.10,zone.y);
      float rockFace=1.-smoothstep(.39,.86,N.y+.18*(blocks-.5)-.22*N.x);
      vec3 granite=mix(vec3(.067,.096,.14),vec3(.27,.26,.24),.55*grain+.45*blocks)*(.78+.27*smoothstep(.04,.36,seam));
      diffuseColor.rgb=mix(diffuseColor.rgb,granite,alpine*rockFace*.92);
      float shade=0.;for(int i=0;i<4;i++){vec2 q=cloudCoord(mapPoint.xz-vec2(1.15,1.57),i);
        shade=max(shade,.26*(1.-smoothstep(.12,1.,dot(q,q))));}
      diffuseColor.rgb*=vec3(1.)-shade*vec3(.98,.83,.61);`);
  };
  const p=[],uv=[],ix=[],seeds=[],levels=[];
  for(const [i,[x,z,rx,rz,lift]] of banks.entries()){
    // Sample a saddle beside the divide, leaving the peaks above the bank.
    const floor=bellyHeight(x,z)+9.1;
    const y=Math.min(Math.max(height(x,z)+.65,floor),floor+1.35)+lift;
    for(let layer=0;layer<7;layer++){
      const v=layer/6,k=p.length/3;
      for(const [a,b] of [[-1,-1],[-1,1],[1,1],[1,-1]]){
        p.push(x+1.5*(a*rx*.8+b*rz*.6),y+2.37*v,z+1.5*(-a*rx*.6+b*rz*.8));uv.push(a,b);seeds.push(i);levels.push(v);
      }
      ix.push(k,k+1,k+2,k,k+2,k+3);
    }
  }
  const g=geometry(p,ix,uv);
  g.setAttribute('bankId',new T.Float32BufferAttribute(seeds,1));g.setAttribute('level',new T.Float32BufferAttribute(levels,1));
  const cloud=mesh(parent,g,new T.ShaderMaterial({uniforms:{cloudTime:time,banks:{value:params}},
    vertexShader:`uniform float cloudTime;attribute float bankId,level;varying float k,h;varying vec2 plane;
      void main(){k=bankId;h=level;vec3 p=position;p.xz+=(cloudTime-32.)*vec2(.53+.057*k,-.14);
        plane=p.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:noiseGL+field+`varying float k,h;varying vec2 plane;
      void main(){vec2 q=cloudCoord(plane,int(k+.5));vec2 p=q*2.8+vec2(8.9*k,3.*k)+vec2(-cloudTime*.042,h*.47);
        float billow=.62*value2(p)+.28*value2(2.64*p+12.)+.10*value2(p*6.3);
        float curl=value2(vec2(3.5*q.x-.08*cloudTime,k+18.))-.5;
        vec2 body=vec2(q.x,(q.y+.48*curl)*(.82+.40*value2(vec2(7.*q.x+k,4.))));
        float density=.74-dot(body,body)-pow(abs(h-.46)*1.59,2.)+2.7*(billow-.50);
        float alpha=.245*smoothstep(-.10,1.09,density);
        float sunward=clamp(.21+.45*h+.24*(1.-billow)+.27*(value2(p+vec2(-.58,.39))-billow)-.15*q.y,0.,1.);
        vec3 tint=mix(vec3(.22,.34,.46),vec3(1.12,1.10,.99),sunward);
        gl_FragColor=vec4(tint,alpha);}`,transparent:true,side:T.DoubleSide,depthWrite:false}));
  cloud.renderOrder=4;
}

export function coastalFalls(parent,time,geography,height,river){
  const p=[],uv=[],ix=[],phases=[];
  const sprayMap=vapor(81),sprayMaterial=new T.SpriteMaterial({map:sprayMap,color:0xc8eced,opacity:.32,depthWrite:false});
  for(const [i,spring] of springs.entries()){
    const direction=i===0?1:-1,anchor=ORIGIN.z-SCALE*spring.s;
    const center=z=>river(z)+.23*Math.sin((z-anchor)*.81);
    // Walk the same drainage to its coastal shelf. The two outlets face
    // opposite shores, so at least one lip is in profile during the pullback.
    let lip=anchor-8*direction;
    for(let n=0;n<210&&geography(center(lip),lip).shore>.065;n++)lip+=direction*.14;
    for(let strand=0;strand<5;strand++){
      const width=[.72,.52,.24,.16,.09][strand]*(i===0?1.24:1);
      const offset=[-.53,.40,1.12,-1.35,1.58][strand],phase=i*5+strand;
      const lipX=center(lip)+offset,top=height(lipX,lip)+.17,first=p.length/3;
      const reach=5.1+.55*Math.sin(phase+1),drop=top-bellyHeight(lipX,lip+direction*reach)-.13;
      for(let j=0;j<=44;j++)for(let side=0;side<=4;side++){
        const t=j/44,fall=Math.max(0,(t-.27)/.73),u=side/4;
        const z=lip+direction*(t<.27?(t/.27-1)*4.4:reach*fall);
        const w=width*(.35+.65*smooth(0,.28,t))*(1+.24*Math.sin(fall*2.4)-.19*fall+.13*noise(t*6.4,phase))*(1-.57*smooth(.80,1,fall));
        const x=(t<.27?center(z):center(lip))+offset+(2*u-1)*w+.43*fall*fall+.16*Math.sin(phase+fall*5)*fall;
        const surface=height(x,z);
        const y=t<.27?surface+.16:Math.max(surface+.09,top-drop*fall**1.7+.09*Math.sin(u*8+phase));
        p.push(x,y,z);uv.push(u,t);phases.push(phase);
        if(j<44&&side<4){const k=first+j*5+side;ix.push(k,k+5,k+1,k+1,k+5,k+6);}
      }
    }
    const foot=lip+direction*4.95;
    for(let j=0;j<4;j++){
      const x=center(lip)+(j-1.5)*.62+.38,z=foot+direction*.37*Math.sin(j*2.);
      const spray=new T.Sprite(sprayMaterial);spray.position.set(x,height(x,z)+.38+.17*j,z);
      spray.scale.set(2.0+.25*j,.84+.12*j,1);parent.add(spray);
    }
  }
  const g=geometry(p,ix,uv);g.setAttribute('phase',new T.Float32BufferAttribute(phases,1));
  mesh(parent,g,new T.ShaderMaterial({uniforms:{time},side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:vertex.replace('void main(){','attribute float phase;varying float seed;void main(){seed=phase;'),
    fragmentShader:noiseGL+`uniform float time;varying vec2 tex;varying float seed;void main(){
      float fall=smoothstep(.16,.50,tex.y),fibre=value2(vec2(tex.x*8.+seed*9.,tex.y*4.-time*1.5));
      float ripple=value2(vec2(tex.x*21.+fibre*2.,tex.y*9.-time*3.7+seed));
      float soft=smoothstep(0.,.16,min(tex.x,1.-tex.x))*(1.-smoothstep(.83,1.,tex.y))*smoothstep(.01,.26,tex.y);
      vec3 c=mix(vec3(.065,.30,.33),vec3(.97,1.24,1.3),.17+.65*fall+.20*fibre);
      gl_FragColor=vec4(c*(.75+.32*ripple),soft*(.47+.39*fibre+.12*fall));}`}));
}

export function summitFire(parent,time,height,x,z){
  const p=[],uv=[],ix=[];
  function ribbon(a,length,width){
    const start=p.length/3;
    for(let j=0;j<=64;j++)for(const side of [-1,1]){
      const t=j/64,r=1.55+t*length,turn=a+.10*Math.sin(t*8+a)+.18*t*Math.sin(a*2+t*5.4);
      const w=side*width*(1-.78*t)*(.72+.31*noise(17*a,t*14));
      const xx=x+Math.cos(turn)*r-Math.sin(turn)*w,zz=z-Math.sin(turn)*r-Math.cos(turn)*w;
      p.push(xx,height(xx,zz)+.15,zz);uv.push(side,t);
      if(j<64&&side<0){const k=start+2*j;ix.push(k,k+2,k+1,k+1,k+2,k+3);}
    }
  }
  for(const [a,l,w] of [[-2.65,3.1,.21],[-2,6.4,.35],[-1.23,4.3,.23],[-.37,6.7,.32],[.65,2.8,.19],[1.63,4.0,.27],[2.83,2.7,.17]])ribbon(a,l,w);
  // Sample the caldera surface so the molten floor never covers its near wall.
  const start=p.length/3;
  for(let j=0;j<=8;j++)for(let i=0;i<=64;i++){
    const r=j/8*1.70,a=TAU*i/64,xx=x+r*Math.cos(a),zz=z+r*Math.sin(a);
    p.push(xx,height(xx,zz)+.22,zz);uv.push(r/1.70,-1);
    if(j<8&&i<64){const k=start+j*65+i;ix.push(k,k+1,k+65,k+1,k+66,k+65);}
  }
  mesh(parent,geometry(p,ix,uv),new T.ShaderMaterial({uniforms:{time},side:T.DoubleSide,
    vertexShader:vertex.replace('void main(){','varying vec2 ground;void main(){ground=position.xz;'),
    fragmentShader:noiseGL+`uniform float time;varying vec2 tex,ground;void main(){
      float inside=1.-smoothstep(.53,1.,abs(tex.x));
      float cracks=smoothstep(.28,.68,value2(ground*1.35)+.16*value2(ground*4.3));
      float heat=tex.y<0.?1.-.27*abs(tex.x):inside*mix(.09,1.,cracks)*(.65+.35*value2(vec2(tex.x*2.,tex.y*17.-time*.27)))*(1.-.68*tex.y);
      gl_FragColor=vec4(mix(vec3(.090,.039,.026),vec3(4.7,1.16,.073),heat*heat),1.);}`}));
}
