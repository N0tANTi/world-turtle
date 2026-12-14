import * as T from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {geometry,smooth} from './core.js';
import {riverAxis,riverLevel,riverWidth,shore,waterLevel} from './voyage-camera.js';
import {springs,springBed,surfaceHeight} from './voyage-surface.js';
import {groveLightGLSL} from './grove-light.js';

const mouths=springs.map(f=>springBed(f,1.09,0));
const noise=`
float wh(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float wn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+1.),f.x),f.y);}
vec2 wavelet(vec2 p){
  vec2 i=floor(p),f=fract(p),u=f*f*f*(f*(6.*f-15.)+10.),du=30.*f*f*(f-1.)*(f-1.);
  float a=wh(i),b=wh(i+vec2(1,0)),c=wh(i+vec2(0,1)),d=wh(i+1.);
  vec2 pixel=fwidth(p);
  return du*vec2(mix(b-a,d-c,u.y),mix(c-a,d-b,u.x))*(1.-smoothstep(.15,.81,max(pixel.x,pixel.y)));
}
`;
const vertex=`
attribute vec4 channel;
uniform mat4 textureMatrix;
varying vec4 mirror,course;varying vec3 waterWorld,waterSite;varying float bank;
void main(){
  vec4 p=vec4(position,1.);
  course=channel;waterSite=vec3(p.x,p.z+${waterLevel},p.y);
  bank=abs(uv.x*2.-1.);
  waterWorld=(modelMatrix*p).xyz;mirror=textureMatrix*p;
  gl_Position=projectionMatrix*modelViewMatrix*p;
}`;
const fragment=noise+groveLightGLSL+`
uniform sampler2D tDiffuse;uniform highp sampler2DShadow sunDepth;uniform mat4 sunMatrix,textureMatrix;
uniform float time,hasShadow;
varying vec4 mirror,course;varying vec3 waterWorld,waterSite;varying float bank;

float stoneShadow(){
  vec3 uv=(sunMatrix*vec4(waterWorld,1.)).xyz;
  if(hasShadow<.5||any(lessThan(uv,vec3(0.)))||any(greaterThan(uv,vec3(1.))))return 1.;
  return texture(sunDepth,vec3(uv.xy,uv.z-.00024));
}
float driftingFoam(vec2 p,float t){
  vec2 q=mat2(.80,.60,-.60,.80)*p;
  q+=vec2(.24*t,-.48*t);
  vec2 eddy=vec2(wn(q*.81+4.),wn(q*.77-3.))-.5;
  q=mat2(.94,-.34,.34,.94)*(q+1.52*eddy);
  float lumps=wn(q*2.8+eddy),grain=wn(q*13.3+2.*eddy),speck=wn(q*27.1+grain);
  float distanceToFilm=abs(.53-(.61*lumps+.25*grain+.14*speck));
  float threads=(1.-smoothstep(.010,.081,distanceToFilm))*smoothstep(.36,.69,grain);
  return (.12*lumps+.69*threads+.19*smoothstep(.66,.86,speck))*smoothstep(.28,.72,lumps);
}
// Phase gradients are in local metres. Eliminate unresolved wavelengths at
// the horizon instead of letting them flicker in and out of the sun's path.
vec2 wave(vec2 pos,vec2 k,float phase,float bend,float height){
  float a=dot(pos,k)+phase+bend;
  return height*k*cos(a)*(1.-smoothstep(.65,2.9,fwidth(a)));
}
vec2 poolWave(vec2 pos,vec2 mouth,float side,out float wake){
  vec2 d=(pos-mouth)*vec2(-side,1.);
  float fan=exp(-.14*dot(d*vec2(.78,.66),d*vec2(.78,.66)))*smoothstep(-1.3,1.4,d.x);
  float r=length(d*vec2(1.,.79)),a=r*8.8-time*6.8+.52*sin(2.2*d.y-time*.76);
  wake=fan*(.42+.58*wn(pos*2.7-time*.31));
  return vec2(-side*d.x,.62*d.y)/max(.20,r)*cos(a)*.092*fan*(1.-smoothstep(.7,2.9,fwidth(a)));
}
// Rounded stones on a fixed bed. Refraction moves their apparent position;
// the current advects the caustic light across them independently.
vec3 gravel(vec2 p,float sand){
  vec2 grid=p*vec2(3.8,4.6),cell=floor(grid),f=fract(grid);
  float nearest=5.,second=6.,seed=0.;vec2 radial=vec2(0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 k=vec2(i,j),id=k+cell;
    vec2 d=f-k-.15-.70*vec2(wh(id+1.5),wh(id+18.9));
    float r=dot(d,d);
    if(r<nearest){second=nearest;nearest=r;seed=wh(id+77.1);radial=d;}else second=min(second,r);
  }
  float border=sqrt(second)-sqrt(nearest),pebble=smoothstep(.012,.15,border);
  vec3 clay=mix(vec3(.059,.068,.041),vec3(.28,.224,.13),sand);
  vec3 chip=mix(vec3(.091,.105,.077),vec3(.34,.285,.176),seed);
  return mix(clay,chip*(.87+.34*dot(radial,vec2(-.7,.5))),pebble*(1.-.43*sand));
}
void main(){
  vec2 p=waterSite.xz;float s=p.y,depth=max(.012,course.w);
  float coast=smoothstep(253.,302.,s),autumn=smoothstep(51.,82.,s)*(1.-smoothstep(126.,153.,s));
  float melt=smoothstep(120.,152.,s)*(1.-smoothstep(171.,196.,s));
  vec2 along=normalize(vec2(course.y,1.)),across=vec2(along.y,-along.x);
  float inner=clamp(.5+.5*course.z*sign(course.x),0.,1.);
  float edge=smoothstep(.45,.97,bank);
  float pace=mix(-1.,1.,coast)*(.66+.91*melt+.30*coast);
  float slack=mix(1.,.56+.31*inner,edge);
  vec2 fp=vec2(course.x,s),adv=fp-vec2(0.,time*pace);
  float fetchStrength=wn(p*.29+vec2(.32*wn(p*.65),-.065*time*pace));
  float wrinkle=.67*sin(fp.y*.34+fp.x*.61-time*.49*pace)+.94*sin(fp.x*.37-fp.y*.18);
  vec2 bend=vec2(wn(adv*.23),wn(.42*adv+17.))*2.-1.;
  vec2 flow=fp+1.27*bend+.53*vec2(wrinkle,wn(fp*.65));
  vec2 slopes=wave(flow,vec2(.79,1.43),-1.36*time*pace,1.37*fetchStrength,.014+.024*coast);
  slopes+=wave(flow,vec2(-2.23,3.1),-2.01*time*pace,wrinkle,.007+.007*melt);
  slopes+=wave(flow,vec2(2.55,6.16),-4.2*time*pace,wrinkle*2.1,.0023+.0032*melt);
  slopes+=wavelet(adv*vec2(1.9,3.6)+.90*bend)*vec2(.020,.033);
  slopes+=wavelet(adv*vec2(5.2,8.7)-vec2(.14*time,.29*time)*pace+1.67*bend)*vec2(.022,.026);
  slopes*=slack*(.54+1.20*smoothstep(.24,.79,fetchStrength));
  vec2 slope=slopes.x*across+slopes.y*along;
  float foamA,foamB;
  slope+=poolWave(p,vec2(${mouths[0].x.toFixed(3)},${mouths[0].s.toFixed(3)}),1.,foamA);
  slope+=poolWave(p,vec2(${mouths[1].x.toFixed(3)},${mouths[1].s.toFixed(3)}),-1.,foamB);
  vec3 N=normalize(vec3(-slope.x,1.,slope.y)),V=normalize(cameraPosition-waterWorld);
  float nv=clamp(dot(N,V),.015,1.),skyView=1.-nv;
  vec3 L=normalize(vec3(-1.,1.,-1.)),R=reflect(-V,N);
  vec2 grove=groveLightAt(waterSite);float sun=stoneShadow()*mix(1.,grove.x,groveZone(s));
  float rough=.09+.12*fetchStrength+.12*melt+.10*(foamA+foamB);
  // Project the deflected reflection ray, including its vertical change at
  // grazing angles. Distant ripples converge naturally in screen space.
  vec3 rayDelta=R-reflect(-V,vec3(0.,1.,0.));
  vec4 offset=textureMatrix*vec4(vec3(rayDelta.x,-rayDelta.z,rayDelta.y)*mix(4.5,9.3,skyView),0.);
  vec2 flatUV=mirror.xy/mirror.w;
  vec2 deflection=(mirror.xy+offset.xy)/max(.001,mirror.w+offset.w)-flatUV;
  vec2 uv=clamp(flatUV+clamp(deflection,vec2(-.034),vec2(.034)),.007,.993);
  vec2 radius=(.00068+.0048*rough+.0019*melt)*vec2(1.,1.77);
  vec3 refl=texture2D(tDiffuse,uv).rgb*.40;
  refl+=.15*(texture2D(tDiffuse,uv+radius).rgb+texture2D(tDiffuse,uv-radius).rgb+
    texture2D(tDiffuse,uv+radius*vec2(-1,1)).rgb+texture2D(tDiffuse,uv+radius*vec2(1,-1)).rgb);
  float horizon=pow(skyView,2.6),skyReflection=smoothstep(.15,.70,dot(refl,vec3(.22,.65,.13)));
  // Warm skylight on open autumn reaches survives even in the bank's shadow.
  vec3 skyTint=mix(vec3(.13,.21,.27),vec3(.49,.31,.18),autumn*(.42+.53*max(0.,-R.z)));
  refl=mix(refl,skyTint,horizon*(.12+.19*skyReflection));
  float meanAngle=1.-clamp(mix(V.y,nv,.27),.015,1.);
  float fresnel=.024+.976*pow(meanAngle,5.);
  vec3 reflected=refl*(fresnel+.070*meanAngle)*(1.-.29*melt);
  float skyWindow=pow(max(0.,dot(R,normalize(vec3(-.38,.33,-.86)))),13.);
  reflected+=mix(vec3(.084,.117,.14),vec3(.35,.218,.094),autumn)*skyWindow*
    (.11+.89*sun)*(.20+.80*skyReflection)*(.35+.65*skyView);
  float path=depth/max(.66,sqrt(1.-(1.-nv*nv)*.56));
  vec3 extinction=mix(vec3(3.5,2.34,1.97),vec3(1.47,.79,.65),coast);
  extinction*=mix(1.,.73,melt);
  vec3 transmit=exp(-extinction*path);
  vec2 bedP=p-slope*(depth*.71)+vec2(V.x,-V.z)*depth*.25;
  float sand=.27+.50*coast+.14*wn(bedP*.56);
  vec3 bed=gravel(bedP,sand);
  float sandbar=coast*smoothstep(.30,.80,wn(bedP*.22+.49*wn(bedP*.69)));
  float sandWave=sin(bedP.y*13.6+2.2*bedP.x+3.9*wn(bedP*.78));
  bed=mix(bed,vec3(.46,.38,.235)*(.84+.16*sandWave),sandbar*(1.-smoothstep(.45,1.35,depth)));
  float focus=sin(4.6*bedP.x+1.8*bedP.y+2.8*wn(bedP*.83)-time*.83)*.52
    +.48*sin(-2.7*bedP.x+5.1*bedP.y+2.2*wn(bedP*.69+9.)+time*.61);
  float caustic=smoothstep(.66,.98,focus)*(1.-smoothstep(.55,1.33,depth))*sun;
  bed*=vec3(.55,.70,.75)*(.45+.56*sun)+vec3(.75,.84,.61)*caustic;
  vec3 body=mix(vec3(.005,.025,.035),vec3(.024,.150,.155),coast);
  body=mix(body,vec3(.045,.134,.157),melt*.73);
  body*=.78+.30*sun;
  vec3 water=(1.-fresnel)*(bed*transmit+body*(1.-transmit))+reflected;
  vec3 H=normalize(V+L);float nh=max(dot(N,H),0.),alpha=.07+.065*rough;
  float a2=alpha*alpha,den=1.+(a2-1.)*nh*nh;
  float glint=a2/(3.14159*den*den);
  water+=sun*vec3(1.0,.82,.61)*min(1.15,glint*.016/(.21+nv));
  float aerated=smoothstep(.14,.78,foamA+foamB)+.18*melt*edge;
  if(aerated>.002){
    float foam=driftingFoam(p,time*pace)*aerated;
    water=mix(water,vec3(.41,.55,.57),min(.39,.61*foam));
  }
  gl_FragColor=vec4(water,1.);
}`;

export function riverSurface(parent,time,atlas,shadow){
  const p=[],ix=[],uv=[],channels=[],rows=740,cols=38;
  for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
    const survey=-110+i/rows*428,u=j/cols,width=riverWidth(survey);
    const x=riverAxis(survey)+(u*2-1)*(width+Math.min(3.2,width*.38));
    const s=survey+(shore(x)-318)*smooth(301,318,survey),y=riverLevel(s);
    p.push(x,s,y-waterLevel);uv.push(u,s);
    channels.push(x-riverAxis(s),(riverAxis(s+.5)-riverAxis(s-.5)),
      T.MathUtils.clamp((riverAxis(s+3)+riverAxis(s-3)-2*riverAxis(s))*1.8,-1,1),y-surfaceHeight(x,s));
    if(i<rows&&j<cols&&(s<187||s>250)){const k=i*(cols+1)+j;ix.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1);}
  }
  const ribbon=geometry(p,ix,uv);ribbon.setAttribute('channel',new T.Float32BufferAttribute(channels,4));
  const uniforms={textureMatrix:{value:null},tDiffuse:{value:null},color:{value:null},time,groveAtlas:{value:null},
    sunMatrix:{value:new T.Matrix4()},sunDepth:{value:null},hasShadow:{value:0}};
  const surface=new Reflector(ribbon,{textureWidth:1024,textureHeight:576,multisample:0,clipBias:.002,
    shader:{name:'River surface',uniforms,vertexShader:vertex,fragmentShader:fragment}});
  const u=surface.material.uniforms;
  u.time=time;u.groveAtlas.value=atlas.texture;u.sunMatrix.value=shadow.matrix;
  // In the mountain reach the water rises above the valley datum. Reflect
  // around the local tangent plane while keeping the river mesh in place.
  const reflect=surface.onBeforeRender,base=new T.Matrix4(),plane=new T.Matrix4(),pitch=new T.Matrix4();
  const eye=new T.Vector3(),localFromMesh=new T.Matrix4();
  surface.onBeforeRender=function(renderer,scene,camera){
    base.copy(this.matrixWorld);eye.copy(camera.position);parent.worldToLocal(eye);
    const reach=T.MathUtils.clamp(-eye.z+5,-110,318),rise=riverLevel(reach)-waterLevel;
    const slope=(riverLevel(reach+1)-riverLevel(reach-1))*.5;
    const levelAtEye=waterLevel+rise+slope*(-eye.z-reach);
    const intercept=rise-slope*reach-Math.max(0,levelAtEye+.02-eye.y);
    plane.makeTranslation(0,0,intercept).multiply(pitch.makeRotationX(Math.atan(slope)));
    localFromMesh.copy(plane).invert();this.matrixWorld.multiplyMatrices(base,plane);
    try{reflect.call(this,renderer,scene,camera);}
    finally{this.matrixWorld.copy(base);}
    u.textureMatrix.value.multiply(localFromMesh);
    u.sunDepth.value=shadow.map?.depthTexture??null;u.hasShadow.value=Number(!!u.sunDepth.value);
  };
  surface.rotation.x=-Math.PI/2;surface.position.y=waterLevel;parent.add(surface);
}
