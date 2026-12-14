import * as T from 'three';
import {TAU,clamp,fb,noise,random,smooth,mat} from './core.js';

// The same cell field gives the plate its pigment, keratin crown and worn rim.
// Relief and specularity stay independent of the warm and dark pigment patches.
export function scuteMaterial(kind) {
  const face=kind==='face',neck=kind==='neck';
  const cols=face?27:neck?57:28,rows=face?16:neck?46:17;
  const w=face?1536:896,h=face?1024:576,rng=random(face?571:neck?822:96);
  const cells=Array.from({length:cols*rows},()=>[.15+rng()*.7,.12+rng()*.76,rng(),rng()]);
  const chips=Array.from({length:4096},()=>[.15+.7*rng(),.15+.7*rng(),rng()]);
  const rgb=new Uint8Array(w*h*4),norm=new Uint8Array(w*h*4),surface=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h,a=u*TAU,b=v*TAU;
    // Periodic domain warp leaves no cut on the animal's midline.
    const px=u*cols+.23*Math.sin(a*6+b*3)+.14*Math.cos(b*9-a*2);
    const py=v*rows+.19*Math.cos(b*4+a*5)+.11*Math.sin(a*7+b*5);
    const ix=Math.floor(px),iy=Math.floor(py);
    let first=20,second=21,seed=0,vein=0,cx=0,cy=0;
    for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      const cell=cells[((iy+j+rows*2)%rows)*cols+(ix+k+cols*2)%cols];
      const dx=ix+k+cell[0]-px,dy=iy+j+cell[1]-py,dist=dx*dx+dy*dy;
      if(dist<first){second=first;first=dist;seed=cell[2];vein=cell[3];cx=dx;cy=dy;}
      else if(dist<second)second=dist;
    }
    const gap=Math.sqrt(second)-Math.sqrt(first);
    const m=fb(px*3.3,py*3.3),fleck=fb(px*17.1,py*16.1);
    const dome=smooth(.005,.24,gap+.047*(m-.5));
    const facet=Math.abs(Math.sin(Math.atan2(cy,cx)*3+vein*8));
    const age=smooth(.12,.56,gap+(.28*m-.14)+.095*Math.sin(7*cx+vein*8));
    const amber=face?.36+.68*seed:neck?.27+.37*seed:.20+.66*seed;
    const ink=age*amber*(.73+.27*facet);
    const seam=1-smooth(.003,.052,gap),ridge=Math.exp(-Math.pow((gap-.081)/.055,2));
    const pits=Math.max(0,noise(px*30,py*31)-.66)*2.2,grit=(fleck-.5)*39+(m-.5)*41;
    const fold=neck?Math.pow(.5+.5*Math.cos(v*TAU*14.5+1.6*Math.cos(a)+.26*Math.sin(a*5)),6):0;
    const k=(y*w+x)*4;
    let chip=0,lip=0;
    if(face){
      const xx=px*4.7,yy=py*4.7,sx=Math.floor(xx),sy=Math.floor(yy);
      let closest=9,next=10;
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        const small=chips[((sy+j)&63)*64+((sx+i)&63)];
        const ex=sx+i+small[0]-xx,ey=sy+j+small[1]-yy,d=ex*ex+ey*ey;
        if(d<closest){next=closest;closest=d;chip=small[2]-.5+.30*ex-.21*ey;}
        else if(d<next)next=d;
      }
      lip=smooth(0,.15,next-closest);
    }
    const patina=chip*(face?32:0);
    const base=face?[215,157,86]:neck?[163,120,70]:[133,109,68];
    rgb[k]=clamp(base[0]-ink*112+ridge*16-seam*26+grit+patina-pits*22-fold*52,0,255);
    rgb[k+1]=clamp(base[1]-ink*123+ridge*12-seam*22+grit*.82+patina*.85-pits*16-fold*45,0,255);
    rgb[k+2]=clamp(base[2]-ink*73+ridge*13-seam*13+grit*.60+patina*.73-pits*11-fold*23,0,255);
    rgb[k+3]=255;
    surface[k/4]=dome*.49+ridge*.07+.14*m+.13*fleck+.16*facet*dome-.12*pits-fold*.19+.15*chip+.071*lip;
  }
  const relief=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,k=i*4,v=surface[i];
    const dx=(surface[y*w+(x+1)%w]-surface[y*w+(x+w-1)%w])*4.8;
    const dy=(surface[((y+1)%h)*w+x]-surface[((y+h-1)%h)*w+x])*4.1;
    const len=Math.hypot(dx,dy,1);
    norm[k]=128-127*dx/len;norm[k+1]=128-127*dy/len;norm[k+2]=128+127/len;norm[k+3]=255;
    relief[k]=clamp(v)*255;relief[k+1]=clamp(.85-v*.47)*255;relief[k+2]=0;relief[k+3]=255;
  }
  function texture(data,colorSpace=T.NoColorSpace){
    const tex=new T.DataTexture(data,w,h);
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=colorSpace;
    tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;
    tex.anisotropy=8;tex.needsUpdate=true;return tex;
  }
  const height=texture(relief);
  return mat(0xffffff,{map:texture(rgb,T.SRGBColorSpace),normalMap:texture(norm),normalScale:new T.Vector2(.72,.72),
    roughness:1,roughnessMap:height,displacementMap:height,displacementScale:face?.12:.07,displacementBias:-.04,side:T.DoubleSide});
}

export function cornea() {
  return new T.ShaderMaterial({
    vertexShader:`varying vec2 eyeUv;varying vec3 worldP;
      varying vec3 axisX;varying vec3 axisY;
      void main(){eyeUv=position.xy;vec4 p=modelMatrix*vec4(position,1.);worldP=p.xyz;
      axisX=normalize(modelMatrix[0].xyz);axisY=normalize(modelMatrix[1].xyz);gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`varying vec2 eyeUv;varying vec3 worldP;varying vec3 axisX;varying vec3 axisY;
      float hash(float p){return fract(sin(p*143.571)*4367.514);}
      float band(float x){float i=floor(x),f=fract(x);return mix(hash(i),hash(i+1.),f*f*(3.-2.*f));}
      void main(){
        vec3 v=normalize(cameraPosition-worldP);
        vec2 view=vec2(dot(v,axisX),dot(v,axisY));
        vec2 uv=eyeUv+view*.084; float r=length(uv),a=atan(uv.y,uv.x);
        float spiral=a+.022*sin(11.*a+r*10.)+.014*sin(29.*a-r*15.);
        float threads=.53*band(spiral*65.)+.31*band(spiral*138.+r*2.)+.16*band(spiral*262.);
        float waves=sin(r*46.+threads*18.+4.*sin(a*13.));
        vec3 gold=mix(vec3(.028,.022,.009),vec3(.36,.26,.078),smoothstep(.35,.80,threads));
        gold*=.68+.32*waves;gold+=vec3(.13,.09,.013)*exp(-abs(r-.37)*16.)*threads;
        float iris=1.-smoothstep(.52,.87,r),pupil=smoothstep(.29,.32,r+.013*threads);
        vec3 col=mix(vec3(.012,.009,.009),gold,iris);
        col=mix(vec3(.008,.013,.018),col,pupil);
        col*=.94-.76*smoothstep(.04,.65,uv.y);
        // The curved tear film carries a small lensed arc over the recessed iris.
        vec2 h=(eyeUv-vec2(-.235,.19)-view*.30);h.y+=.16*h.x;
        float ring=exp(-abs(length(h)-.084)*130.);
        float disc=exp(-abs(h.y)*360.)*exp(-abs(h.x)*9.)*smoothstep(.062,.096,abs(h.x));
        col+=vec3(1.35,.93,.43)*(ring+disc)*.91+vec3(.29,.18,.06)*exp(-length(h)*15.);
        vec2 soft=eyeUv-vec2(.35,-.19)-view*.17;
        col+=vec3(.48,.57,.58)*exp(-dot(soft,soft)*1500.);
        col+=vec3(.024,.042,.060)*smoothstep(.66,.97,r)*(.5+.5*sin(a));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}
