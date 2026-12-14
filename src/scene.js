import * as T from 'three';
import {continent,riverX,waterY} from './land.js';
import {optics} from './optics.js';
import {nursery} from './nursery.js';
import {bellyContinent,aerialCraterHeight} from './belly-land.js';
import {mountainAir} from './mountain-air.js';
import {bellyCamera,valleyScale,valleyLift} from './belly-camera.js';
import {voyageCamera,station,SCALE,ORIGIN} from './voyage-camera.js';
import {DURATION} from './voyage-timing.mjs';
import {transect} from './transect.js';
import {makeGroveLight} from './grove-light.js';
import {turtle} from './turtle.js';
import {water,cosmos,caldera} from './atmosphere.js';
import {flock,mist,frameCamera} from './flight.js';

const canvas=document.querySelector('canvas');
const renderer=new T.WebGLRenderer({canvas,antialias:!__NURSERY__,powerPreference:'high-performance',preserveDrawingBuffer:false});
renderer.outputColorSpace=T.SRGBColorSpace;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.13;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,16/9,.07,1200);
scene.fog=new T.FogExp2(0x849e94,.023);
const world=new T.Group();scene.add(world);
// A dim sky and two broad light sources give worn keratin a directional reflection.
const lighting=new Float32Array(192*96*4);
const warm=new T.Vector3(-.52,.57,-.63).normalize(),cool=new T.Vector3(.75,.43,.51).normalize(),dir=new T.Vector3();
for(let y=0;y<96;y++)for(let x=0;x<192;x++){
  const lat=(y/95-.5)*Math.PI,lon=(x/192-.5)*2*Math.PI;
  dir.set(Math.cos(lon)*Math.cos(lat),Math.sin(lat),Math.sin(lon)*Math.cos(lat));
  const sunlight=7*Math.pow(Math.max(0,dir.dot(warm)),32),bounce=2.2*Math.pow(Math.max(0,dir.dot(cool)),14);
  const sky=.07+.14*Math.max(0,dir.y),i=(y*192+x)*4;
  lighting.set([sky*.80+sunlight+bounce*.53,sky*.88+sunlight*.70+bounce*.75,sky+sunlight*.44+bounce,1],i);
}
const hdri=new T.DataTexture(lighting,192,96,T.RGBAFormat,T.FloatType);hdri.mapping=T.EquirectangularReflectionMapping;hdri.needsUpdate=true;
const envFilter=new T.PMREMGenerator(renderer),reflection=envFilter.fromEquirectangular(hdri);
scene.environment=reflection.texture;scene.environmentIntensity=.42;envFilter.dispose();hdri.dispose();
const hemisphere=new T.HemisphereLight(0xc0d6f6,0x63534c,1.04);scene.add(hemisphere);
const key=new T.DirectionalLight(0xffdfac,3.1);key.position.set(-36,47,-45);
key.castShadow=true;key.shadow.mapSize.set(3072,3072);
Object.assign(key.shadow.camera,{left:-57,right:57,top:66,bottom:-64,near:1,far:180});
if(__NURSERY__)Object.assign(key.shadow.camera,{left:-102,right:102,top:110,bottom:-110,far:265});
key.shadow.bias=-.00028;key.shadow.normalBias=.080;scene.add(key);
const fill=new T.DirectionalLight(0xa5c7fa,1.08);fill.position.set(38,19,17);scene.add(fill);
const pose=__VOYAGE__?voyageCamera:__NURSERY__?bellyCamera:frameCamera;
const animateBody=__NURSERY__?nursery(world):turtle(world);
const aerial=new T.Group();world.add(aerial);
const animateAerial=__NURSERY__?bellyContinent(aerial):null;
aerial.visible=false;
const sky=cosmos(scene);
const clampStep=T.MathUtils.smoothstep;
function sampleScene(){
  const valley=new T.Group(),birds=new T.Group();world.add(valley,birds);
  if(__NURSERY__){valley.scale.copy(valleyScale);valley.position.y=valleyLift;}
  birds.scale.copy(valley.scale);birds.position.copy(valley.position);
  continent(valley);const eruption=caldera(valley);
  const probes=[7,-29].map(z=>{
    const map=new T.WebGLCubeRenderTarget(192,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
    const probe=new T.CubeCamera(.12,1100,map);probe.position.set(riverX(z),waterY(z)+.42,z);
    valley.localToWorld(probe.position);sky(0,camera);probe.update(renderer,scene);return map.texture;
  });
  const current=water(valley,...probes),fly=flock(birds),cloud=mist(valley);
  return (t,h)=>{
    const wide=__NURSERY__&&t>=5.3;valley.visible=!wide;aerial.visible=wide;
    scene.fog.color.set(0x758995);scene.fog.density=.00085+.014*(1-clampStep(t,2.8,4.0));
    animateBody(t);fly(t);if(!wide){current(t);cloud(t);eruption(t,h);}
    sky(t,camera);return wide?1:0;
  };
}
const groveLight=__VOYAGE__?makeGroveLight():null;
function passageScene(){
  const terrain=new T.Group();world.add(terrain);terrain.scale.setScalar(SCALE);terrain.position.copy(ORIGIN);
  const animate=transect(terrain,groveLight,key.shadow);
  const sand=new T.Color(0xb99a7b),ice=new T.Color(0x596f96),ash=new T.Color(0x34374e),coast=new T.Color(0x7299a2);
  key.target.position.set(8,3,-1);key.target.updateMatrixWorld();key.shadow.normalBias=.023;
  return (t,h)=>{
    // The head fills the frame and both versions of the belly are behind the
    // camera here. The same physical camera continues to the final panorama.
    const wide=t>=29.05,s=station(t),clear=clampStep(t,22.6,29.0);
    terrain.visible=!wide;aerial.visible=wide;
    scene.fog.color.set(0x789798).lerp(sand,clampStep(s,-24,20)).lerp(ice,clampStep(s,111,166))
      .lerp(ash,clampStep(s,191,225)).lerp(coast,clampStep(s,248,295));
    const altitude=clampStep(s,164,217)*(1-clampStep(s,240,280));
    const valleyDensity=(.0080-.0011*clampStep(s,117,173)-.0006*altitude)/SCALE;
    // FogExp2 acts on eye-space depth squared. Ease the transmission to the
    // actual distant head; linear interpolation of density hid it until the lip.
    const transmission=.028+.958*clampStep(t,22.9,29.0);
    const distance=Math.max(18,Math.hypot(camera.position.x,camera.position.y-15,camera.position.z+76));
    const coastalDensity=Math.sqrt(-Math.log(transmission))/distance;
    scene.fog.density=T.MathUtils.lerp(valleyDensity,coastalDensity,clampStep(t,21.5,23.35));
    scene.fog.density=T.MathUtils.lerp(scene.fog.density,.00085,clampStep(t,27.9,29.2));
    hemisphere.intensity=.81+.23*clear;fill.intensity=.73+.35*clear;
    animateBody(t,5.95+t-29.25);if(wide)animateAerial(t);else animate(t,h);
    sky(t,camera,(1-clear)*(.58-.26*altitude),(1-clear)*(.83-.20*clampStep(s,122,163)-.31*altitude));
    return wide?1:0;
  };
}
const advance=__VOYAGE__?passageScene():sampleScene();
const expose=optics(renderer,scene,camera,__VOYAGE__?mountainAir(renderer,aerialCraterHeight(),key.shadow,groveLight):null);
const duration=__VOYAGE__?DURATION:10,manual=new URLSearchParams(location.search).has('capture');
let width=0,height=0,shadowPhase=-1,lastTime=0;
function render(t) {
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(width!==w||height!==h){width=w;height=h;renderer.setSize(w,h,false);camera.aspect=w/h;}
  pose(camera,t);const phase=advance(t,h);
  const changed=__NURSERY__&&phase!==shadowPhase;
  if(__VOYAGE__&&t!==lastTime&&(phase===0||Math.min(t,lastTime)<29.1&&Math.max(t,lastTime)>21.9))
    renderer.shadowMap.needsUpdate=true;
  if(changed){
    if(__VOYAGE__){
      const span=phase===0?43:110;Object.assign(key.shadow.camera,{left:-span,right:span,top:span,bottom:-span});
      key.shadow.camera.updateProjectionMatrix();
    }
    renderer.shadowMap.needsUpdate=true;shadowPhase=phase;
  }
  if(changed||(__VOYAGE__&&(t<lastTime||t-lastTime>1)))expose(w,h,t,pose);
  expose(w,h,t,pose);lastTime=t;
}
const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
window.worldTurtle={duration,render,gpu:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'WebGL2'};
// Populate both terrain scales and their reflection/shadow programs before
// the first displayed valley frame, including in direct-seek captures.
if(__VOYAGE__)render(duration);
render(0);
if(!manual){
  const toggle=document.querySelector('#play'),audio=document.querySelector('audio'),sound=document.querySelector('#sound'),seek=document.querySelector('input');
  let t=0,playing=true,enabled=false,last=performance.now();
  function play(chosen){
    playing=chosen;toggle.textContent=playing?'暂停':'播放';
    if(playing&&enabled){audio.currentTime=t;audio.play().catch(()=>{});}else audio.pause();
  }
  toggle.onclick=()=>{if(t>=duration)t=0;play(!playing);};
  seek.oninput=()=>{t=Number(seek.value);audio.currentTime=Math.min(t,duration-.001);render(t);};
  sound.onclick=()=>{enabled=!enabled;sound.textContent=enabled?'关闭声音':'开启声音';play(playing);};
  document.addEventListener('keydown',event=>{
    if(event.code==='Space'&&event.target.tagName!=='BUTTON'&&event.target.tagName!=='INPUT'){event.preventDefault();toggle.click();}
  });
  function loop(now) {
    if(playing){
      t=enabled&&!audio.paused?audio.currentTime:Math.min(duration,t+(now-last)/1000);
      if(t>=duration-.004||enabled&&audio.ended){t=duration;play(false);}
      seek.value=t;render(t);
    }else if(canvas.clientWidth!==width||canvas.clientHeight!==height)render(t);
    last=now;requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
