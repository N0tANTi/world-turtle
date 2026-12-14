import {groveLightGLSL} from './grove-light.js';
import * as T from 'three';
import {random,smooth} from './core.js';
import {ORIGIN,SCALE,vent,relief,trackX} from './voyage-camera.js';
import {springs,springBed,surfaceHeight} from './voyage-surface.js';

export const ventFloor=relief(vent.x,vent.s)+5.5;
export const firePulse=t=>.78+.27*Math.sin(2.9*t+.52*Math.sin(1.3*t))+.16*Math.sin(6.3*t+.9);

// A periodic density tile can be sampled from any direction, including from
// inside a bank. Fine erosion is sampled at a second frequency in the shader.
function densityTexture(){
  const rng=random(39164),size=64,bytes=new Uint8Array(size**3);
  const layers=[4,8,16,32].map(n=>({n,grid:Float32Array.from({length:n**3},rng)}));
  function sample({n,grid},x,y,z){
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    const u=smooth(0,1,x-i),v=smooth(0,1,y-j),w=smooth(0,1,z-k);
    let sum=0;
    for(let c=0;c<2;c++)for(let b=0;b<2;b++)for(let a=0;a<2;a++){
      sum+=grid[((k+c)%n*n+(j+b)%n)*n+(i+a)%n]*(a?u:1-u)*(b?v:1-v)*(c?w:1-w);
    }
    return sum;
  }
  for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let value=0,amp=.55;
    for(const layer of layers){
      const f=layer.n/size;
      value+=amp*sample(layer,x*f,y*f,z*f);amp*=.5;
    }
    bytes[(z*size+y)*size+x]=Math.round(255*value/1.03125);
  }
  const tex=new T.Data3DTexture(bytes,size,size,size);tex.format=T.RedFormat;
  tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.unpackAlignment=1;tex.needsUpdate=true;
  return tex;
}

const fullscreen='out vec2 uvScreen;void main(){uvScreen=uv;gl_Position=vec4(position.xy,0.,1.);}';
const jets=[[-2,224],[5.8,217],[21.5,241]].map(([x,s])=>
  `ventSteam(p,vec3(${x.toFixed(2)},${(surfaceHeight(x,s)-.26).toFixed(2)},${s.toFixed(2)}))`).join('+');
const spray=springs.map(f=>{
  const {x,s}=springBed(f,.84,0);
  return `sprayBank(p,vec3(${x.toFixed(2)},2.2,${s.toFixed(2)}),${f.side.toFixed(1)})`;
}).join('+');
const march=`
precision highp sampler3D;
${groveLightGLSL}
in vec2 uvScreen;out vec4 result;
uniform sampler3D field;uniform sampler2D sceneDepth;
uniform highp sampler2DShadow canopyShadow;
uniform mat4 sunMatrix;uniform vec3 corridorOrigin;
uniform mat4 inverseLens;uniform mat3 orientation;uniform vec3 eye,source;
uniform float time,scale,nearClip,farClip,pulse,wide,strength;
float n(vec3 p){return texture(field,p).r;}
float canopySun(vec3 p){
  vec3 world=corridorOrigin+vec3(p.x,p.y,-p.z)*scale;
  vec3 uv=(sunMatrix*vec4(world,1.)).xyz;
  if(any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))return 1.;
  vec2 d=2.7/vec2(textureSize(canopyShadow,0));
  float z=uv.z-.00034;
  return .25*(texture(canopyShadow,vec3(uv.xy+d,z))+texture(canopyShadow,vec3(uv.xy-d,z))+
    texture(canopyShadow,vec3(uv.xy+d*vec2(1,-1),z))+texture(canopyShadow,vec3(uv.xy+d*vec2(-1,1),z)));
}
float bank(vec3 p,vec3 center,vec3 radii){vec3 q=(p-center)/radii;return 1.-dot(q,q);}
float ventSteam(vec3 p,vec3 foot){
  float h=p.y-foot.y;
  if(h<0.||h>17.)return 0.;
  vec2 bend=vec2(-.032*h*h,.20*h)+.42*sin(h*.57-time*1.7+foot.x);
  vec2 d=p.xz-foot.xz-bend;
  float r=.77+.19*h,envelope=1.-dot(d,d)/(r*r);
  if(envelope<-.58)return 0.;
  vec3 flow=p*.105-vec3(-.08,.17,.033)*time;
  return .14*max(0.,envelope+2.0*(n(flow)-.50)+.80*(n(flow*3.1)-.5))*(1.-smoothstep(6.,17.,h));
}
float sprayBank(vec3 p,vec3 foot,float side){
  vec3 q=p-foot;float run=-side*q.x;
  if(run< -4.5||run>19.||q.y<-.4||q.y>7.8||abs(q.z)>13.)return 0.;
  float bend=.48*sin(time*.76-run*.31);
  float pool=bank(q,vec3(-side*2.,1.22,.35),vec3(5.1,2.18,4.7));
  float drift=bank(q,vec3(-side*8.3,1.72+bend*.26,2.6+bend),vec3(8.2,1.45,4.4));
  float lift=bank(q,vec3(-side*5.2,3.95+.33*bend,-1.8+bend),vec3(4.7,2.35,2.8));
  float shape=max(pool,max(.77*drift,.68*lift));if(shape<-.45)return 0.;
  vec3 flow=q*vec3(.093,.128,.098)+time*vec3(.093*side,-.045,-.038);
  float billow=n(flow),lace=n(flow*3.13+vec3(0.,-.032*time,billow));
  float erosion=1.82*(billow-.51)+.73*(lace-.5);
  return .102*max(0.,shape+erosion-.17)*(1.-smoothstep(10.,19.,run));
}
vec3 densities(vec3 p){
  float s=p.z,t=time;
  float snow=0.;
  if(wide<.5 && s<124.){
    vec3 q=p-vec3(1.6*sin(.28*t+s*.03),0.,0.);
    float crowns=max(bank(q,vec3(-29.,28.,12.),vec3(24.,7.,19.)),
                 max(bank(q,vec3(37.,33.,48.),vec3(23.,8.,18.)),
                     bank(q,vec3(-24.,26.,100.),vec3(25.,7.,13.))));
    float vapor=max(bank(q,vec3(-6.,7.,-38.),vec3(17.,3.1,15.)),
               max(bank(q,vec3(6.,6.,-5.),vec3(19.,2.6,14.)),bank(q,vec3(-9.,6.,93.),vec3(19.,2.5,16.))));
    float nearFalls=1.-smoothstep(3.,25.,abs(s+27.));
    float shape=max(crowns,vapor*(.57-.16*nearFalls));
    if(shape>-.40){
      vec3 st=p*.024-vec3(t*.015,0.,0.);
      snow=max(0.,shape+1.7*(n(st)-.51)+.5*(n(st*3.7)-.52)-.28)*mix(.014,.095,smoothstep(11.,23.,p.y));
    }
  }
  if(wide<.5 && s>117. && s<275.){
    // First a low wind slab crosses the creek, then two staggered saddle banks
    // part around the vent. High, slower banks give the pass a distant skyline.
    float wind=2.2*sin(t*.46+s*.04);
    vec3 q=p-vec3(wind,1.1*sin(.13*p.x+.3*t),0.);
    float low=max(bank(q,vec3(-9.,13.,153.),vec3(17.,3.1,11.)),
                  bank(q,vec3(9.,17.8,178.),vec3(18.,3.5,12.)));
    float banks=max(bank(q,vec3(-21.,25.,176.),vec3(19.,7.,14.)),
                max(bank(q,vec3(23.,30.,199.),vec3(21.,9.,14.)),
                    bank(q,vec3(-15.,29.,210.),vec3(17.,7.,11.))));
    float high=max(bank(q,vec3(39.,44.,187.),vec3(28.,10.,24.)),
               max(bank(q,vec3(-44.,42.,210.),vec3(30.,11.,23.)),
                   bank(q,vec3(-32.,33.,243.),vec3(27.,8.,18.))));
    float shape=max(low*.53,max(banks,high));
    if(shape>-.53){
      vec3 flow=(q-vec3(t*.85,t*.06,t*.27))*vec3(.024,.032,.023);
      float billows=n(flow),filaments=n(flow*3.83+vec3(.47,t*-.013,.82));
      float edge=shape+1.65*(billows-.50)+.77*(filaments-.52)-.33;
      snow=max(0.,edge)*(.052+.11*billows);
    }
  }
  if(wide<.5){
    if(s>208.&&s<254.)snow+=${jets};
    if(s<0.||s>280.)snow+=${spray};
    if(s>307.&&p.y<39.){
      vec3 q=p-vec3(1.9*sin(time*.47+s*.019),0.,0.);
      float shape=max(bank(q,vec3(-29.,5.,325.),vec3(28.,8.,13.)),
                  max(bank(q,vec3(7.,7.,345.),vec3(21.,7.,16.)),bank(q,vec3(-45.,15.,394.),vec3(30.,12.,17.))));
      if(shape>-.48){
        vec3 st=(p-vec3(time*.83,time*.12,0.))*.033;
        snow+=.035*max(0.,shape+2.05*(n(st)-.5)+.87*(n(st*3.5)-.5)-.24);
      }
    }
  }
  float h=p.y-source.y;
  if(h< -4.||h>75.)return vec3(snow,0.,0.);
  float a=max(0.,h),u=a/70.;
  vec2 center=source.xz+vec2(.0039*a*a+.5*sin(.21*a-t*1.1),.12*a+1.5*u*sin(t*.67+a*.15));
  vec2 d=p.xz-center;
  float radius=2.9+.185*a+.9*sin(a*.33-1.5*t)*smoothstep(1.,15.,a);
  float shell=1.-dot(d,d)/(radius*radius);
  if(shell<-.72)return vec3(snow,0.,0.);
  vec3 curl=vec3(d.x*.051,h*.052-t*.17,d.y*.051);
  curl.xz+=.16*vec2(sin(.19*h-1.06*t),cos(.23*h-1.16*t));
  float coarse=n(curl),fine=n(curl*3.7+vec3(.25,-t*.07,.73));
  float roll=.18*sin(h*.54-t*2.36+6.*coarse);
  float density=max(0.,shell+(coarse-.50)*2.85+(fine-.51)*1.25+roll-.30)
    *smoothstep(-4.,1.,h)*(1.-smoothstep(48.,74.,h));
  float incandescent=(1.-smoothstep(7.,21.,a+(coarse-.5)*20.))
    *smoothstep(-.12,.82,shell+(fine-.52)*2.5+roll);
  return vec3(snow,density*(.25+.19*coarse),incandescent);
}
void main(){
  vec3 viewRay=(inverseLens*vec4(uvScreen*2.-1.,1.,1.)).xyz;
  vec3 dir=orientation*normalize(viewRay);dir.z=-dir.z;
  float depth=texture(sceneDepth,uvScreen).r;
  float z=nearClip*farClip/(farClip-depth*(farClip-nearClip));
  float limit=z*length(viewRay)/(-viewRay.z*scale);
  vec3 lo=mix(vec3(-87.,2.,-58.),source+vec3(-18.,-4.,-17.),wide);
  vec3 hi=mix(vec3(83.,source.y+75.,mix(276.,425.,smoothstep(20.,23.,time))),source+vec3(45.,75.,25.),wide);
  vec3 inv=1./(dir+vec3(1e-8));
  vec3 a=(lo-eye)*inv,b=(hi-eye)*inv,beg=min(a,b),end=max(a,b);
  float start=max(0.,max(beg.x,max(beg.y,beg.z))),stop=min(limit,min(end.x,min(end.y,end.z)));
  vec3 sum=vec3(0.);float trans=1.;
  if(start<stop){
    float stepSize=max((stop-start)/80.,.24);
    float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float d=start+stepSize*(.28+.43*jitter);
    vec3 sun=normalize(vec3(-.57,.76,.34));float forward=pow(max(0.,dot(dir,sun)),3.);
    for(int i=0;i<86;i++){
      if(d>=stop||trans<.012)break;
      vec3 p=eye+dir*d,v=densities(p);float rho=v.x+v.y;
      if(rho>.0006){
        vec3 occluder=densities(p+sun*3.4)+.85*densities(p+sun*9.)+.55*densities(p+sun*17.);
        float direct=exp(-7.8*(occluder.x+occluder.y));
        if(wide<.5&&p.y<26.&&(p.z<130.||(p.z>285.&&p.z<316.))){
          direct*=(.32+.68*canopySun(p))*mix(1.,.26+.74*cloudLight(p),groveZone(p.z));
        }
        vec3 whiteout=vec3(.12,.185,.31)+vec3(.91,.82,.66)*direct*(.80+.54*forward);
        if(wide<.5&&((p.z>-43.&&p.z<-12.)||(p.z>285.&&p.z<314.))&&p.y<11.){
          vec3 bounced=vec3(.095,.20,.255)+vec3(.70,.72,.65)*direct*(.62+.43*forward);
          whiteout=mix(whiteout,bounced,1.-smoothstep(6.,11.,p.y));
        }
        float reflectedFire=pulse*exp(-length((p-source-vec3(0.,7.,0.))*vec3(1.,.61,1.))*.095);
        whiteout+=vec3(.73,.24,.041)*reflectedFire;
        float reach=length((p-(source+vec3(0.,10.,0.)))*vec3(1.,.72,1.));
        float underlight=pulse*exp(-reach*.081)*exp(-3.1*densities(p+normalize(source+vec3(0.,7.,0.)-p)*4.).y);
        vec3 ash=vec3(.022,.026,.037)+vec3(.185,.154,.135)*direct;
        ash+=vec3(3.1,.59,.075)*underlight;
        ash+=vec3(12.2,3.25,.33)*v.z*v.z*pulse;
        ash=mix(vec3(.22,.25,.30),ash,exp(-.000095*d*d*(1.-wide)));
        vec3 light=(v.x*whiteout+v.y*ash)/rho;
        light=mix(light,vec3(.39,.45,.52),min(.28,d*.0014)*(1.-wide)*(1.-v.z));
        float alpha=1.-exp(-rho*strength*min(stepSize,stop-d));
        sum+=trans*alpha*light;trans*=1.-alpha;
      }
      d+=stepSize;
    }
  }
  result=vec4(sum,trans);
}`;

const combine=`in vec2 uvScreen;out vec4 result;
uniform sampler2D film,air,sceneDepth;uniform vec2 dims;uniform float nearClip,farClip;
float eyeZ(vec2 uv){float d=texture(sceneDepth,uv).r;return nearClip*farClip/(farClip-d*(farClip-nearClip));}
void main(){
  vec2 xy=uvScreen*dims-.5,f=fract(xy),base=floor(xy)+.5;
  float z=eyeZ(uvScreen),sum=0.;vec4 v=vec4(0.);
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 ij=vec2(i,j),uv=(base+ij)/dims;
    vec2 bilinear=mix(1.-f,f,ij);
    float w=bilinear.x*bilinear.y/(1.+48.*abs(eyeZ(uv)-z)/max(.1,z));
    v+=texture(air,uv)*w;sum+=w;
  }
  v/=max(sum,.00001);result=vec4(texture(film,uvScreen).rgb*v.a+v.rgb,1.);
}`;

function spindrift(){
  const rng=random(392),count=11500,centers=[],seeds=[];
  for(let i=0;i<count;i++){
    const s=118+rng()*99,x=trackX(s)+(rng()-.5)*57;
    centers.push(x,relief(x,s)+.7+rng()**1.32*26,-s);seeds.push(rng(),rng(),rng(),rng());
  }
  const shape=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  shape.setAttribute('center',new T.InstancedBufferAttribute(new Float32Array(centers),3));
  shape.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),4));shape.instanceCount=count;
  const uniforms={time:{value:0},dims:{value:new T.Vector2()},depthMap:{value:null},oldVP:{value:new T.Matrix4()}};
  const material=new T.ShaderMaterial({uniforms,transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`attribute vec3 center;attribute vec4 seed;uniform float time;uniform mat4 oldVP;uniform vec2 dims;
    varying vec2 coord;varying float alpha;varying vec3 tint;
    vec3 at(float t){float u=fract(t*(.16+.11*seed.z)+seed.x);return center+vec3((u-.5)*(13.+13.*seed.w),-u*(3.+3.*seed.y)+.32*sin(t*2.+seed.x*37.),2.*sin(u*4.+seed.y*14.));}
    void main(){coord=uv;float u=fract(time*(.16+.11*seed.z)+seed.x);
      vec4 world=modelMatrix*vec4(at(time),1.);vec4 head=projectionMatrix*viewMatrix*world;
      vec4 tail=oldVP*modelMatrix*vec4(at(time-.018),1.);
      vec2 flight=(head.xy/max(.03,head.w)-tail.xy/max(.03,tail.w))*.5*dims;
      float speed=length(flight);vec2 along=speed>.01?flight/speed:vec2(1.,0.);float px=dims.y/max(1.,head.w)*.18;
      float width=clamp(px*(.006+.018*seed.w),.48,dims.y*.0036);
      float len=clamp(speed*(.63+.78*seed.z),width*1.6,dims.y*.055);
      head.xy+=2.*head.w/dims*(along*(uv.x-.55)*len+vec2(-along.y,along.x)*(uv.y-.5)*width*2.);
      gl_Position=head;alpha=smoothstep(.04,.16,u)*(1.-smoothstep(.85,.97,u))*smoothstep(.14,.47,head.w)
        *smoothstep(119.,147.,-center.z)*(1.-smoothstep(187.,215.,-center.z))*(.23+.56*seed.y)*exp(-.0045*head.w*head.w);
      tint=mix(vec3(.48,.61,.79),vec3(1.32,1.45,1.55),seed.z);
    }`,
    fragmentShader:`uniform sampler2D depthMap;uniform vec2 dims;varying vec2 coord;varying float alpha;varying vec3 tint;
    void main(){if(gl_FragCoord.z>texture2D(depthMap,gl_FragCoord.xy/dims).r+.000004)discard;
      float k=1.-dot((coord-.5)*2.,(coord-.5)*2.);gl_FragColor=vec4(tint,alpha*max(0.,k));}`});
  const snow=new T.Mesh(shape,material);snow.scale.setScalar(SCALE);snow.position.copy(ORIGIN);snow.frustumCulled=false;
  return snow;
}

export function mountainAir(renderer,macroFloor,sunShadow,atlas){
  const options={type:T.HalfFloatType,depthBuffer:false};
  const clouds=new T.WebGLRenderTarget(1,1,{...options,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
  const composite=new T.WebGLRenderTarget(1,1,options);
  const u={field:{value:densityTexture()},source:{value:new T.Vector3(vent.x,ventFloor,vent.s)},
    groveAtlas:{value:atlas.texture},canopyShadow:{value:null},sunMatrix:{value:sunShadow.matrix},corridorOrigin:{value:ORIGIN},
    eye:{value:new T.Vector3()},orientation:{value:new T.Matrix3()},inverseLens:{value:null},
    sceneDepth:{value:null},time:{value:0},pulse:{value:1},scale:{value:SCALE},wide:{value:0},strength:{value:1},nearClip:{value:0},farClip:{value:0}};
  const blend={film:{value:null},air:{value:clouds.texture},sceneDepth:u.sceneDepth,
    dims:{value:new T.Vector2()},nearClip:u.nearClip,farClip:u.farClip};
  const shader=(fragmentShader,uniforms)=>new T.ShaderMaterial({glslVersion:T.GLSL3,vertexShader:fullscreen,fragmentShader,uniforms,depthTest:false,depthWrite:false});
  const air=shader(march,u),mix=shader(combine,blend),screen=new T.Scene(),ortho=new T.Camera();
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),air);screen.add(quad);
  const flakes=spindrift(),drift=new T.Scene();drift.add(flakes);
  const center=new T.Vector3(),macroScale=.205;
  return (film,camera,oldVP,t)=>{
    const wide=t>=29.05,scale=wide?macroScale:SCALE;
    if(wide)center.set(ORIGIN.x+(SCALE-scale)*vent.x,macroFloor-scale*ventFloor,ORIGIN.z-(SCALE-scale)*vent.s);
    else center.copy(ORIGIN);
    const w=film.width,h=film.height,cw=Math.ceil(w*.5),ch=Math.ceil(h*.5);
    if(composite.width!==w||composite.height!==h){composite.setSize(w,h);clouds.setSize(cw,ch);}
    u.eye.value.copy(camera.position).sub(center).divideScalar(scale);u.eye.value.z*=-1;
    u.orientation.value.setFromMatrix4(camera.matrixWorld);u.inverseLens.value=camera.projectionMatrixInverse;
    u.time.value=t;u.scale.value=scale;u.pulse.value=firePulse(t);u.wide.value=Number(wide);
    u.strength.value=wide?1:1-smooth(27.9,29.05,t);
    u.canopyShadow.value=sunShadow.map.depthTexture;
    u.sceneDepth.value=film.depthTexture;u.nearClip.value=camera.near;u.farClip.value=camera.far;
    quad.material=air;renderer.setRenderTarget(clouds);renderer.render(screen,ortho);
    blend.film.value=film.texture;blend.dims.value.set(cw,ch);
    quad.material=mix;renderer.setRenderTarget(composite);renderer.render(screen,ortho);
    if(!wide){
      const s=flakes.material.uniforms;s.time.value=t;s.dims.value.set(w,h);s.depthMap.value=film.depthTexture;s.oldVP.value.copy(oldVP);
      renderer.autoClear=false;renderer.render(drift,camera);renderer.autoClear=true;
    }
    return composite.texture;
  };
}
