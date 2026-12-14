import * as T from 'three';
import {geometry,random} from './core.js';

// The same surge passes the lip, reaches the shelf and feeds the drifting
// cloud. Particles sample it at birth so a burst travels with the water.
export const surgeGLSL=`
float discharge(float t,float seed){
  float swell=sin(t*3.9+seed*.71)+.46*sin(t*6.3-seed*.37)+.22*sin(t*9.2+seed);
  return .32+.68*smoothstep(-.7,1.07,swell);
}`;

function instanced(base,attributes){
  const g=new T.InstancedBufferGeometry().copy(base);
  for(const [name,data,n] of attributes)g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(data),n));
  g.instanceCount=attributes[0][1].length/attributes[0][2];
  return g;
}
export function impactSpray(parent,time,contacts,drops){
  const rand=random(73195),height={value:1},origin=[],surface=[],fans=[],clouds=[],seeds=[],drift=[];
  const positions=[],uv=[],idx=[];
  for(let j=0;j<=4;j++)for(let i=0;i<=19;i++){
    positions.push(0,0,0);uv.push(i/19,j/4);
    if(j<4&&i<19){const k=j*20+i;idx.push(k,k+20,k+1,k+1,k+20,k+21);}
  }
  for(const hit of contacts){
    const {p,normal,width,seed,side,stone}=hit;
    for(let j=0;j<(stone?7:3);j++){
      origin.push(p.x,p.y+.055,p.z);surface.push(normal.x,normal.y,normal.z);
      fans.push(side,seed,rand(),(.38+width)*(stone?1:.67));
    }
    for(let j=0;j<(stone?29:12);j++){
      clouds.push(p.x,p.y+.08,p.z);
      seeds.push(rand(),rand(),rand(),seed);
      drift.push(side,(.53+width)*(stone?1:.66));
    }
  }
  function draw(g,material,order){
    const m=new T.Mesh(g,material);m.frustumCulled=false;m.renderOrder=order;parent.add(m);
  }
  const sheets=instanced(geometry(positions,idx,uv),[['center',origin,3],['nHit',surface,3],['jet',fans,4]]);
  draw(sheets,new T.ShaderMaterial({uniforms:{time},side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:surgeGLSL+`attribute vec3 center,nHit;attribute vec4 jet;uniform float time;
    varying vec2 st;varying float opacity,phase;
    void main(){
      st=uv;phase=jet.z*52.7;
      float cycle=.47+.38*jet.z,age=fract(time/cycle+jet.z*6.7),pressure=discharge(time-age*cycle,jet.y);
      float a=(uv.x-.5)*(1.26+1.5*jet.z)+2.0*(jet.z-.5);
      vec3 tangent=normalize(vec3(-jet.x,0.,0.)-nHit*dot(vec3(-jet.x,0.,0.),nHit));
      vec3 crosswind=cross(nHit,tangent);
      float rib=.5+.5*sin(uv.x*34.+phase+1.1*sin(uv.x*17.-age*6.));
      float r=(.07+age*(.65+.58*pressure))*uv.y*jet.w*(.87+.31*rib);
      vec3 p=center+(tangent*cos(a)+crosswind*sin(a))*r;
      p+=nHit*(jet.w*uv.y*(.19+.64*rib)*sin(age*2.9)+.13*r*(1.-uv.y));
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      opacity=smoothstep(.02,.16,age)*(1.-smoothstep(.61,.98,age))*(.25+.75*pressure)
        *(1.-smoothstep(6.,18.,-mv.z));
    }`,fragmentShader:`varying vec2 st;varying float opacity,phase;
    void main(){
      float finger=.5+.5*sin(st.x*34.+phase+1.2*sin(st.x*13.+st.y*2.));
      float rim=.53+.45*finger;
      float skin=(1.-smoothstep(rim-.09,rim,st.y))*smoothstep(.02,.18,st.y);
      float rimLight=exp(-12.*abs(st.y-rim+.10));
      vec3 c=mix(vec3(.21,.46,.49),vec3(1.19,1.31,1.20),.27+.51*rimLight+.20*finger);
      gl_FragColor=vec4(c,skin*opacity*smoothstep(0.,.14,min(st.x,1.-st.x))*(.23+.45*rimLight));}`}),.2);

  const mist=instanced(new T.PlaneGeometry(1,1),[['center',clouds,3],['seed',seeds,4],['drift',drift,2]]);
  draw(mist,new T.ShaderMaterial({uniforms:{time},transparent:true,depthWrite:false,
    vertexShader:surgeGLSL+`attribute vec3 center;attribute vec4 seed;attribute vec2 drift;uniform float time;
    varying vec2 st;varying float amount,spin,age;
    void main(){
      float life=.91+1.23*seed.z;age=fract(time/life+seed.x);
      float power=discharge(time-life*age,seed.w),a=6.283*seed.y;
      vec3 p=center;
      p.x-=drift.x*age*(.77+2.4*seed.y)*drift.y;
      p.z+=age*(.40+1.66*sin(a))+.23*sin(4.8*age+a);
      p.y+=drift.y*(.14+age*(1.0+1.83*seed.z))+.15*sin(5.*age+a);
      vec4 mv=modelViewMatrix*vec4(p,1.);
      float size=(.56+2.8*age)*(.66+seed.z)*drift.y;
      mv.xy+=(uv-.5)*vec2(1.48,1.)*size*.18;
      gl_Position=projectionMatrix*mv;st=uv*2.-1.;spin=a;
      amount=(.029+.090*power)*smoothstep(.02,.22,age)*(1.-smoothstep(.43,1.,age))*
        smoothstep(.12,.55,-mv.z)*(1.-smoothstep(7.,16.,-mv.z));
    }`,fragmentShader:`varying vec2 st;varying float amount,spin,age;
    float h(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
    void main(){
      vec2 p=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*st;
      float lobes=n(p*2.4+vec2(spin,age*.86));
      float edge=.76-dot(st,st)+.88*(lobes-.5)+.32*(n(p*6.2+lobes-age*.52)-.5);
      float cloud=smoothstep(.025,.78,edge)*(1.-smoothstep(.70,1.,length(st)));
      float light=clamp(.48+.31*st.y-.21*st.x+.28*lobes,0.,1.);
      gl_FragColor=vec4(mix(vec3(.18,.32,.39),vec3(.86,.96,.92),light),amount*cloud);
    }`}),.1);

  const beads=instanced(new T.PlaneGeometry(1,1),[['source',drops.sources,3],['launch',drops.velocity,3],
    ['drop',drops.data,4],['flowSeed',drops.seed,1]]);
  draw(beads,new T.ShaderMaterial({uniforms:{time,height},transparent:true,depthWrite:false,
    vertexShader:surgeGLSL+`attribute vec3 source,launch;attribute vec4 drop;attribute float flowSeed;
    uniform float time,height;varying vec2 st;varying float alpha,sun;
    void main(){
      float cycle=max(.17,drop.x+.09),u=fract(time/cycle+drop.y),age=u*drop.x;
      vec3 p=source+launch*age;p.y-=5.9*age*age;
      vec4 mv=modelViewMatrix*vec4(p,1.);vec2 velocity=(mat3(modelViewMatrix)*(launch-vec3(0.,11.8*age,0.))).xy;
      vec2 along=normalize(velocity+vec2(.00001)),across=vec2(-along.y,along.x);
      float pxWorld=2.*max(.07,-mv.z)/(height*projectionMatrix[1][1]);
      float radius=max(.42*pxWorld,drop.z*.18*.61);
      mv.xy+=(uv.x-.5)*along*(2.*radius+min(.029,length(velocity)*.026))+(uv.y-.5)*across*2.*radius;
      gl_Position=projectionMatrix*mv;st=uv*2.-1.;
      float power=discharge(time-u*cycle,flowSeed);
      alpha=min(1.,drop.z*.18/pxWorld)*smoothstep(.0,.05,u)*(1.-smoothstep(.82,.99,u))*(.38+.62*power)
        *(1.-smoothstep(7.,16.,-mv.z));sun=drop.w*(.62+.38*sin(u*3.14));
    }`,fragmentShader:`varying vec2 st;varying float alpha,sun;
    void main(){float r=dot(st,st),body=1.-smoothstep(.46,1.,r);
      float glint=exp(-8.*dot(st-vec2(.18,.26),st-vec2(.18,.26)));
      gl_FragColor=vec4(mix(vec3(.15,.36,.41),vec3(1.57,1.64,1.44),sun*(.41+.59*glint)),body*alpha);}`}),.3);
  return h=>{height.value=h;};
}
