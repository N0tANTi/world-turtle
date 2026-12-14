import * as T from 'three';
import {fb,smooth} from './core.js';
import {ORIGIN,SCALE,riverAxis,riverWidth} from './voyage-camera.js';
import {surfaceHeight} from './voyage-surface.js';

const width=336,height=672,west=-108,start=-122,extent=224,length=458;
// Open sky above selected groups of trees. Coordinates are projected down
// the actual key-light ray, so the patch continues onto the bank and water.
const openings=[
  [-73,1,7,6],[-51,1,10,8],[-32,-1,5,7],[-17,1,8,9],[5,-1,6,6],
  [66,-1,7,7],[83,1,8,8],[97,-1,7,10],[114,1,7,6],[134,-1,8,9],
  [277,-1,9,9],[295,1,11,7],[309,-1,7,7]
].map(([s,side,rx,rz])=>{
  const x=riverAxis(s)+side*(riverWidth(s)+4),y=surfaceHeight(x,s)+4.2;
  return {x:x+y,s:s-y,rx,rz};
});

export function makeGroveLight(){
  const bytes=new Uint8Array(width*height*4);
  for(let row=0;row<height;row++)for(let col=0;col<width;col++){
    const x=west+(col+.5)*extent/width,s=start+(row+.5)*length/height,i=4*(row*width+col);
    const cloud=fb(x*.045+25,s*.039-14),edge=fb(x*.14-9,s*.12+41);
    let sun=.035+.74*smooth(.48,.71,cloud+.20*(edge-.5));
    for(const hole of openings){
      const dz=(s-hole.s)/hole.rz,dx=(x-hole.x)/hole.rx-.35*dz;
      if(Math.abs(dz)>1.55||Math.abs(dx)>1.55)continue;
      const d=dx*dx+dz*dz+.93*(edge-.5)+.51*(cloud-.50);
      sun=Math.max(sun,1-smooth(.23,1.39,d));
    }
    bytes[i]=Math.round(Math.max(0,Math.min(1,surfaceHeight(x,s)/100))*255);
    bytes[i+1]=Math.round(255*sun);bytes[i+3]=255;
  }
  const texture=new T.DataTexture(bytes,width,height);
  texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
  // Record rounded crown envelopes in the same coordinates as the wind
  // instancing. A continuous envelope supplies soft occlusion between trees.
  function crown(x,s,top,rx,rz,thickness){
    const cx=(x-west)*width/extent-.5,cz=(s-start)*height/length-.5;
    const w=Math.max(.7,rx*width/extent),l=Math.max(.7,rz*height/length);
    for(let j=Math.max(0,Math.ceil(cz-l));j<=Math.min(height-1,Math.floor(cz+l));j++){
      for(let k=Math.max(0,Math.ceil(cx-w));k<=Math.min(width-1,Math.floor(cx+w));k++){
        const d=((k-cx)/w)**2+((j-cz)/l)**2;
        if(d>=1)continue;
        const i=(j*width+k)*4,h=top-thickness*(1-Math.sqrt(1-d));
        bytes[i]=Math.max(bytes[i],Math.round(255*Math.min(1,h/100)));
      }
    }
  }
  return {texture,crown};
}

export const groveLightGLSL=`
uniform sampler2D groveAtlas;
vec2 groveUV(vec2 xs){return (xs-vec2(${west}.,${start}.))/vec2(${extent}.,${length}.);}
float groveZone(float s){
  return max(1.-smoothstep(-17.,18.,s),max(smoothstep(48.,74.,s)*(1.-smoothstep(126.,161.,s)),
    smoothstep(251.,280.,s)*(1.-smoothstep(304.,324.,s))));
}
float cloudLight(vec3 p){return texture2D(groveAtlas,groveUV(p.xz+vec2(p.y,-p.y))).g;}
float rayClear(vec3 p,float rise,float soft){
  float top=100.*texture2D(groveAtlas,groveUV(p.xz+vec2(-rise,rise))).r;
  return smoothstep(-soft,soft,p.y+rise-top);
}
vec2 groveLightAt(vec3 p){
  float top=100.*texture2D(groveAtlas,groveUV(p.xz)).r;
  float sky=smoothstep(-6.8,1.3,p.y-top);
  float nearRay=rayClear(p,1.35,1.12)*rayClear(p,3.7,1.60);
  float farRay=rayClear(p,8.8,2.5)*rayClear(p,16.4,3.1);
  float sun=cloudLight(p)*mix(.18,1.,nearRay*farRay);
  return vec2(sun,sky);
}
`;

export function lightWoodland(material,atlas,foliage){
  const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    shader.uniforms.groveAtlas={value:atlas.texture};
    shader.vertexShader='varying vec3 groveP;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vec4 localGrove=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        localGrove=instanceMatrix*localGrove;
      #endif
      vec3 site=((modelMatrix*localGrove).xyz-vec3(${ORIGIN.x},${ORIGIN.y},${ORIGIN.z}.))/${SCALE};
      groveP=vec3(site.xy,-site.z);`);
    shader.fragmentShader='varying vec3 groveP;\n'+groveLightGLSL+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float weight=groveZone(groveP.z);
      if(weight>.001){
        vec2 light=groveLightAt(groveP);
        float windowLight=smoothstep(.08,.92,light.x)*(.55+.45*light.y);
        vec3 bounce=outgoingLight*vec3(.25,.36,.49)*(.65+.35*light.y)+diffuseColor.rgb*vec3(.007,.018,.029);
        vec3 beam=outgoingLight*vec3(1.53,1.28,.94)+reflectedLight.directDiffuse*vec3(.18,.09,.016);
        ${foliage?'beam+=diffuseColor.rgb*vec3(.20,.13,.038)*light.y;':''}
        outgoingLight=mix(outgoingLight,mix(bounce,beam,windowLight),weight*${foliage?'1.':'.79'});
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>key+'-woodland-light-'+foliage;
  return material;
}
