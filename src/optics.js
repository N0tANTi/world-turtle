import * as T from 'three';
import {springs} from './voyage-surface.js';
import {station} from './voyage-camera.js';

const fullscreen=`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const wetGlass=`
vec3 beadHash(vec2 id){
  vec3 p=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yzz)*p.zyx);
}
// One bead per cell can move inside its cell. The meniscus refracts the
// scene behind it; the slower film on the glass remains along its wake.
vec4 beadLayer(vec2 uv,float cells,float clock,float side,float seed){
  vec2 grid=uv*vec2(aspect,1.)*cells+vec2(seed,seed*.37),id=floor(grid),st=fract(grid);
  vec3 h=beadHash(id+seed),h2=beadHash(id.yx+seed+37.);
  float age=clock-.37*h.z-.18*h2.x;
  float life=smoothstep(-.02,.055,age)*(1.-smoothstep(.62,1.33,age*(.64+.78*h.x)));
  float hit=smoothstep(-.21,.54,(uv.x-.5)*side+.21*h.y+.21*abs(uv.y-.50))*
    smoothstep(.32,.69,h2.y+.11*sin(3.*id.x+id.y));
  float r=(.032+.114*h.y*h.y)*(.83+.19*h2.z)*sqrt(max(life,.0));
  float slide=min(.36,max(0.,age-.12)*max(0.,age-.12)*(.16+.35*h.y));
  vec2 center=vec2(.24+.52*h2.z+.021*sin(8.*slide+seed),.52+.26*h2.y-slide);
  vec2 delta=st-center;delta.x+=.036*slide*side;
  vec2 q=delta/max(r,.002);q.y*=.83+.36*h2.x;
  float rr=dot(q,q),k=1.-smoothstep(.69,1.,rr);
  float trail=(1.-smoothstep(.0,.20,abs(q.x)))*smoothstep(.74,1.12,q.y)
    *(1.-smoothstep(slide*.63,slide+.014,delta.y))*life*.22;
  float norm=k*hit*life,lip=exp(-abs(rr-.70)*9.)*max(0.,dot(q,vec2(-.55,.84)));
  return vec4(-q*r/cells*1.28*norm,lip*norm+trail*.28,k*hit*life);
}
vec4 sprayOptics(float t){
  vec4 drops=vec4(0.);
  ${springs.map((f,i)=>{
    const arrival=(f.s-station(0))/ (station(1)-station(0));
    return `{float age=(t-${(arrival-.12).toFixed(3)})*.71;
    if(age>-.02&&age<2.2){drops+=beadLayer(v,4.3,age,${f.side.toFixed(1)},${(13.7+14*i).toFixed(1)});
      drops+=beadLayer(v,10.4,age*.98,${f.side.toFixed(1)},${(25.3+14*i).toFixed(1)});}}`;
  }).join('\n')}
  return drops;
}`;

// Evaluate the shutter from camera poses, so a seek renders exactly the same exposure.
export function optics(renderer,scene,camera,atmosphere) {
  // Keep a single depth sample for the nursery cut's coastline and cloud layers.
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples:__NURSERY__?0:2});
  target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  const glow=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  const passScene=new T.Scene(),passCamera=new T.Camera();
  const highlights=new T.ShaderMaterial({vertexShader:fullscreen,depthTest:false,depthWrite:false,
    uniforms:{film:{value:target.texture},stepUV:{value:new T.Vector2()}},
    fragmentShader:`varying vec2 v;uniform sampler2D film;uniform vec2 stepUV;
      void main(){vec3 sum=vec3(0.);float norm=0.;
        for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
          vec2 d=vec2(i,j);float weight=exp(-dot(d,d)*.34);
          vec3 c=texture2D(film,v+stepUV*d).rgb;float l=max(c.r,max(c.g,c.b));
          sum+=c*smoothstep(.65,2.8,l)*weight;norm+=weight;
        }gl_FragColor=vec4(sum/norm,1.);}`});
  const uniforms={film:{value:target.texture},depth:{value:target.depthTexture},glow:{value:glow.texture},
    inverseVP:{value:new T.Matrix4()},previousVP:{value:new T.Matrix4()},aspect:{value:1},time:{value:0}};
  const finish=new T.ShaderMaterial({vertexShader:fullscreen,uniforms,depthWrite:false,depthTest:false,
    fragmentShader:`varying vec2 v;uniform sampler2D film,depth,glow;uniform mat4 inverseVP,previousVP;uniform float aspect,time;
      ${__VOYAGE__?wetGlass:''}
      void main(){
        ${__VOYAGE__?'vec4 bead=sprayOptics(time);vec2 sampleUV=clamp(v+bead.xy/vec2(aspect,1.),.001,.999);':'vec2 sampleUV=v;'}
        float d=texture2D(depth,sampleUV).r;
        vec4 w=inverseVP*vec4(sampleUV*2.-1.,d*2.-1.,1.);w/=w.w;
        vec4 old=previousVP*w;vec2 flow=(sampleUV-(old.xy/max(.01,old.w)*.5+.5));
        float speed=length(flow*vec2(aspect,1.));flow*=min(1.,mix(.024,.008,smoothstep(.9991,1.,d))/max(speed,.00001));
        vec3 col=texture2D(film,sampleUV).rgb;float sum=1.;
        for(int i=0;i<10;i++){
          float t=(float(i)+.5)/10.-.5;vec2 p=clamp(sampleUV+t*flow,0.,1.);
          float dz=abs(texture2D(depth,p).r-d);
          float weight=exp(-t*t*4.)/(1.+1100.*dz);
          col+=texture2D(film,p).rgb*weight;sum+=weight;
        }
        col/=sum;vec3 bloom=vec3(0.);
        for(int i=0;i<8;i++){float a=float(i)*.785398; bloom+=texture2D(glow,sampleUV+vec2(cos(a)/aspect,sin(a))*.008).rgb;}
        col+=bloom*.019;
        float l=dot(col,vec3(.2126,.7152,.0722));
        col=mix(vec3(l),col,1.07)*vec3(1.015,.996,1.017);
        ${__VOYAGE__?`
        float snow=smoothstep(13.,16.,time)*(1.-smoothstep(18.,19.6,time));
        float coast=smoothstep(21.7,24.3,time)*(1.-smoothstep(26.8,29.2,time));
        float onLand=1.-smoothstep(25.2,29.8,time);
        float shade=1.-smoothstep(.055,.55,l);
        col*=mix(vec3(1.),vec3(.87,.985,1.07),shade*(.35+.65*onLand));
        col*=mix(vec3(1.),vec3(.94,.978,1.11),snow*shade);
        col*=mix(vec3(1.),vec3(.95,1.025,1.012),coast);
        col=mix(col,col*.86+vec3(.26,.38,.39)*.09,min(1.,bead.w));
        col+=vec3(.81,.94,.99)*bead.z*.43;
        `:''}
        col*=1.-.13*smoothstep(.22,.72,length(v-.5));gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        ${__VOYAGE__?`
        vec3 rgb=gl_FragColor.rgb;
        float y=dot(rgb,vec3(.2126,.7152,.0722));
        float chroma=max(rgb.r,max(rgb.g,rgb.b))-min(rgb.r,min(rgb.g,rgb.b));
        float vibrance=(.10+.23*onLand)*(1.-smoothstep(.36,.88,chroma));
        rgb=mix(vec3(y),rgb,1.+vibrance*smoothstep(.015,.13,chroma));
        rgb*=.965+.065*smoothstep(.12,.62,y);
        gl_FragColor.rgb=clamp(rgb,0.,1.);
        `:''}
        #include <colorspace_fragment>
        float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy+mod(floor(time*60.),19.),vec2(.06711056,.00583715))))-.5;
        gl_FragColor.rgb+=grain*.005;
      }`});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),highlights);passScene.add(quad);
  const prevCamera=new T.PerspectiveCamera();
  return (w,h,t,pose,shotStart=0)=>{
    if(target.width!==w||target.height!==h){
      target.setSize(w,h);glow.setSize(Math.max(1,w>>3),Math.max(1,h>>3));
      highlights.uniforms.stepUV.value.set(2.75/w,2.75/h);
    }
    camera.updateMatrixWorld();prevCamera.aspect=camera.aspect;prevCamera.near=camera.near;prevCamera.far=camera.far;
    pose(prevCamera,Math.max(shotStart,t-.016));prevCamera.updateMatrixWorld();
    uniforms.inverseVP.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
    uniforms.previousVP.value.multiplyMatrices(prevCamera.projectionMatrix,prevCamera.matrixWorldInverse);
    uniforms.aspect.value=w/h;uniforms.time.value=t;
    renderer.setRenderTarget(target);renderer.render(scene,camera);
    const film=atmosphere?atmosphere(target,camera,uniforms.previousVP.value,t):target.texture;
    highlights.uniforms.film.value=film;uniforms.film.value=film;
    quad.material=highlights;renderer.setRenderTarget(glow);renderer.render(passScene,passCamera);
    quad.material=finish;renderer.setRenderTarget(null);renderer.render(passScene,passCamera);
  };
}
