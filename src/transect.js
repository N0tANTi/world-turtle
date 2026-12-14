import * as T from 'three';
import {TAU,smooth,fb,noise,random,mesh,mat,geometry,batch,canvasTexture} from './core.js';
import {lightWoodland} from './grove-light.js';
import {riverSurface} from './river-optics.js';
import {riverLife} from './river-life.js';
import {shoreDetail} from './shore-detail.js';
import {cliffExposure,dressCliff} from './spray-cliffs.js';
import {firePulse,ventFloor} from './mountain-air.js';
import {leafSpray,mottled,palmLeaves} from './land.js';
import {leafBranch,windMaterial,windDepth} from './leaf-branches.js';
import {bolePoint,boleShape,canopyShape,woodlandFoliage} from './woodland.js';
import {trackX,flightX,vent,station,riverWidth,riverAxis,shore,mouth,SCALE} from './voyage-camera.js';
import {surfaceHeight as relief,inCascade} from './voyage-surface.js';

const hashNoise=`
float hh(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float nn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+1.),f.x),f.y);}
float trinoise(vec3 p,vec3 normal){vec3 g=abs(normal)+.08;g*=g;g/=dot(g,vec3(1.));
  return dot(g,vec3(nn(p.yz+17.),nn(p.xz+41.),nn(p.xy+63.)));}
`;
function geology(sandstone=false){
  const m=mat(0xffffff,{vertexColors:!sandstone,roughness:.93,side:sandstone?T.DoubleSide:T.FrontSide});
  m.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 rockP,terrainNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrockP=position;terrainNormal=normal;');
    shader.fragmentShader='varying vec3 rockP,terrainNormal;\n'+hashNoise+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 p=rockP;vec2 u=vec2(p.x+.37*p.z,p.y*.81+p.z*.25);
      float rough=nn(u*1.6), grit=nn(u*11.7),fold=nn(p.xz*.105);
      `+(sandstone?`
      float beds=p.y*.71+.40*sin(p.x*.23)+.82*fold+.23*nn(u*.56)+.16*nn(p.xz*.76);
      float joint=nn(vec2(p.x*.42+p.z*.13,p.y*.12+fold));
      beds+=.13*smoothstep(.43,.55,joint)+.18*nn(u*.28);
      float seam=fract(beds),fine=fract(5.2*beds+.13*rough);
      vec3 rock=mix(vec3(.245,.066,.033),vec3(.66,.285,.124),nn(vec2(floor(beds)*.59,6.)));
      rock=mix(rock,vec3(.24,.105,.068),.52*(1.-smoothstep(.03,.20,seam)));
      rock=mix(rock,vec3(.76,.455,.255),.33*smoothstep(.61,.91,seam));
      float pockets=smoothstep(.66,.84,nn(u*4.+fold)+.20*(rough-.5));
      float crossbed=sin(17.*p.y+5.*p.x+4.*nn(u*.55));
      float split=(1.-smoothstep(.012,.062,abs(joint-.47)))*smoothstep(.37,.65,rough+.24*fold);
      float lip=(1.-smoothstep(.02,.13,seam))*smoothstep(.23,.68,joint+.19*rough);
      diffuseColor.rgb=rock*(.75+.18*rough+.13*grit+.10*smoothstep(.07,.34,fine)-.22*pockets+.05*crossbed-.38*split-.30*lip);
      `:`
      float threshold=-p.z+.4*p.y+3.8*sin(p.x*.15)+5.*fold;
      float ice=smoothstep(118.,164.,threshold)*(1.-smoothstep(193.,228.,threshold));
      float up=abs(normalize(terrainNormal).y);
      float breaks=abs(nn(p.xz*.86+vec2(p.y*.32,fold))-.5);
      vec3 slab=mix(vec3(.045,.063,.085),vec3(.23,.28,.32),rough*.72+.28*grit);
      float bedding=abs(sin(p.y*1.5+p.x*.53+1.7*nn(p.xz*.45)));
      float drift=smoothstep(.43,.77,up+(fold-.5)*.36+(rough-.5)*.18-(1.-smoothstep(.025,.16,breaks))*.14);
      slab*=.64+.36*smoothstep(.07,.59,bedding);
      float driftWave=sin(p.x*3.8+p.z*1.15+4.*nn(p.xz*.34)+.76*sin(p.z*.73));
      float windRib=smoothstep(.40,1.,driftWave)*(.32+.65*fold);
      float granular=nn(p.xz*15.3+vec2(rough,p.y*.47));
      vec3 snowpack=mix(vec3(.43,.57,.72),vec3(.89,.93,.95),.59+.23*rough+.15*windRib+.10*granular);
      float windward=dot(normalize(terrainNormal),normalize(vec3(-.82,0.,.57)));
      float scour=smoothstep(.12,.69,windward+.70*(fold-.5)+.37*(rough-.5));
      float bench=smoothstep(.36,.78,up)*smoothstep(.28,.79,fold+.14*rough);
      drift=clamp(drift-.78*scour*(1.-.57*bench)+.26*(1.-scour)*bench,0.,1.);
      vec3 glacier=mix(slab,snowpack,drift);
      float autumn=smoothstep(56.,85.,-p.z)*(1.-smoothstep(127.,156.,-p.z));
      float wet=(1.-smoothstep(2.1,4.5,p.y))*(1.-ice);
      float pebbles=nn(p.xz*5.70+vec2(grit,rough)),litter=nn(p.xz*2.1+fold)+.22*pebbles;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.14,.073,.031)*(.56+.81*rough),autumn*(.28+.33*fold));
      diffuseColor.rgb+=vec3(.15,.064,.012)*autumn*smoothstep(.72,.88,litter);
      diffuseColor.rgb*=1.-.36*wet;
      diffuseColor.rgb+=vec3(.085,.077,.054)*wet*smoothstep(.67,.84,pebbles+.15*rough);
      diffuseColor.rgb=mix(diffuseColor.rgb,glacier,ice*.98);
      float ripple=sin(6.*p.x+2.2*p.z+3.*nn(p.xz*.38));
      float hot=smoothstep(195.,222.,-p.z)*(1.-smoothstep(255.,284.,-p.z));
      float fractured=abs(nn(p.xz*2.+vec2(.41*p.y,fold+rough*.43))-.49);
      float joints=abs(nn(vec2(p.x+p.z*.43,p.y-p.z*.28)*1.85+fold*2.)-.49);
      float clinker=nn(u*6.8+vec2(nn(u*1.3),rough*.34));
      vec3 N=normalize(terrainNormal);
      float chips=trinoise(p*2.7,N),pits=trinoise(p*8.3+chips,N);
      vec3 basalt=mix(vec3(.021,.018,.023),vec3(.133,.098,.083),.45*chips+.35*pits+.20*clinker);
      basalt*=.60+.40*smoothstep(.012,.16,joints);
      basalt+=vec3(.064,.029,.014)*smoothstep(.50,.72,fold+.22*(clinker-.5))*(.4+.6*rough);
      float ledge=.5+.5*sin(.98*p.y+.17*p.x+.20*p.z+3.6*fold);
      float fallLine=atan(p.z+234.,p.x-13.);
      float talus=smoothstep(.52,.85,up)*smoothstep(.12,.87,.5+.5*cos(22.*fallLine+3.4*fold));
      basalt*=.75+.33*ledge+.20*chips;
      basalt+=vec3(.12,.068,.041)*talus*(.45+.55*clinker);
      diffuseColor.rgb=mix(diffuseColor.rgb,basalt,hot*.94);
      diffuseColor.rgb*=.80+.18*rough+.12*grit+.052*ripple*(1.-smoothstep(54.,79.,-p.z));
      `));
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec2 st=vec2(rockP.x+rockP.z*.37,rockP.y*.85+rockP.z*.26);
      float rift=abs(nn(st*1.85+nn(st*.57))-.49);
      float basaltMask=smoothstep(193.,220.,-rockP.z)*(1.-smoothstep(255.,284.,-rockP.z));
      float bump=.010*nn(st*2.4)+.0033*nn(st*9.3)+.00065*nn(st*29.)
        +basaltMask*(.011*smoothstep(.012,.17,rift)+.026*trinoise(rockP*4.5,normalize(terrainNormal)));
      vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);
      vec3 r0=cross(q1,normal),r1=cross(normal,q0);
      float det=dot(q0,r0);
      normal=normalize(abs(det)*normal-sign(det)*(dFdx(bump)*r0+dFdy(bump)*r1));`);
    if(!sandstone)dressCliff(shader,true);
  };m.customProgramCacheKey=()=>sandstone?'bedded sandstone':'transect ground';return m;
}
function ground(parent){
  const pos=[],idx=[],colors=[],habitat=[],cols=288,rows=810;
  const base=new T.Color(),sandy=new T.Color('#d5a574'),wood=new T.Color('#78633a'),ash=new T.Color('#363138');
  const coastal=new T.Color('#839062'),scoria=new T.Color('#664943');
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const side=i/cols*2-1,x=side*(26+86*Math.abs(side)),s=-113+j/rows*(shore(x)+113);
    const y=relief(x,s),q=fb(x*.13,s*.13);
    habitat.push(...cliffExposure(x,s));
    pos.push(x,y,-s);base.set('#536d40').lerp(sandy,smooth(-18,21,s)).lerp(wood,smooth(51,84,s));
    base.lerp(ash,smooth(178,214,s)).lerp(coastal,mouth(s)).multiplyScalar(.65+.63*q);
    if(s>197&&s<275)base.lerp(scoria,smooth(.42,.76,q)*.55);
    base.toArray(colors,colors.length);
    if(i<cols&&j<rows){const a=j*(cols+1)+i;idx.push(a,a+1,a+cols+1,a+1,a+cols+2,a+cols+1);}
  }
  const g=geometry(pos,idx,null,colors);g.setAttribute('cliffHabitat',new T.Float32BufferAttribute(habitat,2));
  const m=mesh(parent,g,geology());m.receiveShadow=true;m.castShadow=true;
}
function redRocks(parent){
  const p=[],ix=[],rng=random(9952);
  function strip(start,rows,steps){for(let i=0;i<rows;i++)for(let j=0;j<steps;j++){
    const a=start+i*(steps+1)+j;ix.push(a,a+steps+1,a+1,a+steps+1,a+steps+2,a+1);
  }}
  function butte(x,s,rx,rz,h){
    const floor=relief(x,s)-1.8,seed=rng()*44,start=p.length/3,n=62,rings=63;
    for(let i=0;i<=rings;i++)for(let j=0;j<=n;j++){
      const t=i/rings,a=j/n*TAU,xx=Math.cos(a),zz=Math.sin(a);
      const fluting=fb(xx*2.3+seed,zz*2.3),beds=.023*Math.sin(t*79+seed)+.04*Math.sin(t*28+seed*.3+2*fluting);
      const cap=Math.pow(Math.min(1,(1-t)*15),.35);
      const r=cap*((1.02-.44*t+.18*Math.exp(-t*8))+beds+.43*(fluting-.5));
      p.push(x+rx*xx*r+.10*rx*Math.sin(t*2.7),floor+h*t+.23*fluting,-s+rz*zz*r);
    }strip(start,rings,n);
  }
  for(let n=0;n<45;n++){
    const s=-17+rng()*101,side=rng()>.52?1:-1,x=trackX(s)+side*(15+rng()*59);
    butte(x,s,4+rng()*11,3.6+rng()*7,6+rng()*17);
  }
  const s=47,x=trackX(s),start=p.length/3,n=112,steps=188;
  for(let i=0;i<=steps;i++)for(let j=0;j<=n;j++){
    const t=i/steps,a=Math.PI*t,b=j/n*TAU,ca=Math.cos(a),sa=Math.sin(a);
    const cx=x+11.5*ca+1.2*sa,cy=1.2+12.6*sa+.85*Math.sin(2*a);
    const w=(2.7+2.2*Math.abs(ca)**2+.38*Math.cos(3*a))*(.92+.14*noise(i*.072,Math.cos(b)*1.6));
    const y=cy+sa*w*Math.cos(b),xx=cx+ca*w*Math.cos(b),zz=2*ca+w*1.24*Math.sin(b);
    const joint=noise(xx*.38+zz*.19,y*.15+1.2);
    const bed=y*.77+.23*ca+.37*fb(xx*.22,zz*.28)+.23*smooth(.45,.57,joint);
    const phase=bed-Math.floor(bed),ledge=smooth(.10,.25,phase)*(1-smooth(.71,.98,phase));
    const chip=smooth(.34,.69,noise(xx*.56+y*.18,zz*.43))*(1-smooth(.035,.19,Math.abs(joint-.51)));
    const thick=w+.51*ledge*(.30+.80*joint)-.56*chip-.14*(1-ledge)+.29*(noise(xx*.78,zz*.81)-.5);
    p.push(cx+ca*thick*Math.cos(b),cy+sa*thick*Math.cos(b),-s+2*ca+thick*1.24*Math.sin(b));
  }strip(start,steps,n);
  butte(x-14,s,6.9,6,8.4);butte(x+15,s-1.6,7.1,8.2,10.7);
  const m=mesh(parent,geometry(p,ix),geology(true));m.castShadow=true;m.receiveShadow=true;
}
// Crown and loose leaf instances along the entire continent would otherwise be
// submitted even when most are behind the viewer, including in the reflection.
function forestBatches(parent,shape,material,entries,shadows=false,depth=null){
  const tiles=new Map();
  for(const e of entries){
    const id=Math.floor(e[0]/30)+','+Math.floor(e[2]/32);
    if(!tiles.has(id))tiles.set(id,[]);
    tiles.get(id).push(e);
  }
  for(const group of tiles.values()){
    const trees=batch(parent,shape,material,group);
    trees.castShadow=shadows;trees.receiveShadow=true;
    if(depth)trees.customDepthMaterial=depth;
  }
}
function firCrown(seed,frost){
  const rng=random(seed),p=[],uv=[],ix=[],col=[];
  const tile=document.createElement('canvas');tile.width=192;tile.height=256;
  const ctx=tile.getContext('2d');
  // Paint one needled, snow-loaded bough from the attachment to the leader.
  // The empty pixels between its side shoots cut open the tree silhouette.
  function twig(x,y,dx,dy,length,width,depth){
    const endX=x+length*dx,endY=y+length*dy;
    ctx.strokeStyle=depth===2?'#65594b':'#43544b';ctx.lineWidth=width;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(endX,endY);ctx.stroke();
    const count=depth===2?14:depth===1?9:6;
    for(let k=0;k<count;k++)for(const side of [-1,1]){
      const u=(k+.35+.27*rng())/count,b=.43+.58*rng(),a=Math.atan2(dy,dx)+side*b;
      const xx=x+dx*length*u,yy=y+dy*length*u;
      const l=length*(depth===2?.36:depth===1?.30:.48)*(1-.70*u)*(.74+.45*rng());
      if(depth>0)twig(xx,yy,Math.cos(a),Math.sin(a),l,width*.53,depth-1);
      else{
        const lit=rng() < frost*(.38+.60*u);
        ctx.strokeStyle=lit?(rng()<.52?'#c8d5d7':'#9daeb6'):(rng()<.50?'#415e52':'#60766b');
        ctx.lineWidth=lit?2.9:2;ctx.beginPath();ctx.moveTo(xx,yy);
        ctx.lineTo(xx+l*Math.cos(a),yy+l*Math.sin(a));ctx.stroke();
      }
    }
  }
  twig(96,250,0,-1,240,5.0,2);
  for(let tier=0;tier<11;tier++){
    const u=tier/11,n=Math.round(8-3*u),phase=rng()*TAU;
    for(let j=0;j<n;j++){
      const a=phase+TAU*(j+.23*rng())/n,root=.15+.79*u+.028*rng();
      const len=(.30*(1-u)**.71+.023)*(.82+.28*rng()),color=.79+.23*rng();
      const first=p.length/3;
      for(let k=0;k<=3;k++)for(const v of [-1,0,1]){
        const f=k/3,r=.006+f*len,across=v*len*(.22+.23*Math.sin(Math.PI*f));
        p.push(r*Math.cos(a)-across*Math.sin(a),root+(.11*f-.78*Math.sin(f*2.0))*len-.15*Math.abs(across),
          r*Math.sin(a)+across*Math.cos(a));
        uv.push((v+1)/2,f);col.push(color,color,color);
      }
      for(let k=0;k<3;k++)for(let j=0;j<2;j++){const b=first+k*3+j;ix.push(b,b+1,b+3,b+1,b+4,b+3);}
    }
  }
  const map=canvasTexture(tile),m=new T.MeshLambertMaterial({map,alphaTest:.29,side:T.DoubleSide,vertexColors:true});
  return [geometry(p,ix,uv,col),m];
}
function grove(parent,time,atlas){
  const rng=random(710),trunks=[],leaves=[],stones=[],firs=[[],[],[]];
  const habit=random(355712),boles=[[],[],[],[]],crowns=[[],[],[],[]];
  const forks=random(42719),branches=Array.from({length:6},()=>[]);
  const palette=['#923c29','#b54422','#d46120','#e68025','#e7a536','#d2ac41','#829049'];
  const palms=[],green=['#235e52','#246b51','#387b4e','#498441','#709643','#86a340','#a6ad54'];
  for(let i=0;i<15600;i++){
    const autumn=i<5600,s=autumn?56+rng()*109:i<12800?-103+rng()*139:253+rng()*71;
    const x=trackX(s)+(rng()<.5?-1:1)*(riverWidth(s)+1.8+Math.pow(rng(),1.28)*56);
    const cover=autumn?smooth(55,80,s)*(1-smooth(127,166,s)):
      s<55?1-smooth(-22,32,s):smooth(253,284,s)*smooth(shore(x)-1,shore(x)-8,s);
    const stand=fb(x*.081+43,s*.064-2),age=noise(x*.049-34,s*.057+21);
    const density=.07+.91*smooth(.28,.64,stand);
    if(rng()>cover*density||inCascade(x,s))continue;
    const y=relief(x,s),young=rng()<.19+.24*(1-stand),heightBand=smooth(.21,.81,age);
    const edge=smooth(riverWidth(s)+1,riverWidth(s)+10,Math.abs(x-riverAxis(s)));
    const gap=noise(.101*x+.019*s+10,.105*s-29);
    const form=Math.min(3,Math.floor(4*(.45*habit()+.55*gap)));
    const glade=smooth(.55,.82,gap)*(1-.48*heightBand);
    const stature=[.80,1.18,.94,.71][form]*(.74+.46*smooth(.23,.74,stand)+.14*habit())*(1-.59*glade);
    const h=(young?1.1+1.6*rng():2.8+4.3*heightBand+1.4*rng())*(rng()<.055?1.38:1)*(.68+.32*edge)*stature;
    const umbrella=!autumn&&stand>.54,w=h*(umbrella?.50+.18*rng():.24+.18*rng())*[1.28,.75,1.06,1.43][form];
    const rot=rng()*TAU,colourBand=fb(x*.074-17,s*.080+94)*.80+.20*rng();
    const sheltered=autumn&&young&&gap>.53&&stand>.46;
    const c=sheltered?(gap>.69?'#82904f':'#ad9854'):(autumn?palette:green)[Math.round(6*smooth(.27,.72,colourBand))];
    if(!autumn&&rng()<.095&&Math.abs(x-trackX(s))<32){
      atlas.crown(x,s,y+h*1.52+w*.44,w*1.68,w*1.68,w*.75);
      palms.push([x,y+h*1.52,-s,w,w,w,rot,'#cfdb9d']);trunks.push([x,y+h*.70,-s,h*.044,h*1.66,h*.044,rot,'#766047']);continue;
    }
    const distance=Math.abs(x-riverAxis(s))-riverWidth(s);
    const bark=['#705a45','#807365','#68594c','#584d3b'][form];
    boles[form].push([x,y,-s,h,h,h,rot,bark]);
    const cos=Math.cos(rot),sin=Math.sin(rot);
    function alongBole(u){
      const [bx,,bz]=bolePoint(u,form);
      return [x+h*(bx*cos+bz*sin),y+u*h,-s+h*(bz*cos-bx*sin)];
    }
    const open=distance<11.5+7.8*noise(x*.16,s*.17);
    if(open){
      const limbs=young?6:umbrella?10:8;
      for(let k=0;k<limbs;k++){
        const level=k/(limbs-1),angle=rot+k*2.40+.40*forks()+.60*Math.sin(k*.91+form);
        const crownBase=[.23,.44,.31,.18][form];
        const root=alongBole(crownBase+(.83-crownBase)*level);
        let spread=w*(1.44-.67*level)*(.72+.46*forks())*(1+.19*Math.cos(angle-rot));
        if(s>117&&s<166){
          // The alpine creek meanders across the survey line. Shorten the
          // inward shoots at this pinch point in rest space, including room
          // for leaf tips to swing. The clearance is independent of playback.
          const offset=root[0]-flightX(-root[2]);
          const inward=Math.max(.20,-Math.sign(offset)*Math.cos(angle)+.52);
          const room=Math.max(.12,(Math.abs(offset)-2.9)/(1.83*inward));
          spread=T.MathUtils.lerp(spread,Math.min(room,spread),smooth(117,132,s));
        }
        branches[(autumn?3:0)+Math.floor(forks()*3)].push([
          ...root,spread,h*(.52+.20*forks()),spread,
          angle,c,.12+.34*level+.16*(forks()-.5),.32*(forks()-.5)]);
      }
    }
    const count=young?3:umbrella?6:4,vertical=(umbrella?.43:autumn?.86:.70)*[.72,1.29,1.,.59][form];
    const [cx,,cz]=alongBole(.89);
    for(let j=0;j<count;j++){
      const a=rot+j*2.4+.52*rng(),r=j?w*(.37+.41*rng()):0;
      const xx=cx+r*Math.cos(a),z=cz+r*Math.sin(a),yy=y+h-(j?h*(.10+.21*rng()):0);
      const size=w*(.47+.24*rng()),tall=size*vertical;
      const depth=size*(.78+.38*rng());
      atlas.crown(xx,-z,yy+tall*(open?.67:1.),size*(open?1.08:1.29),depth*1.14,tall*1.4);
      if(!open||distance>6.8&&j===0){
        const fill=open?.69:1.17;
        crowns[(form+j)%4].push([xx,yy,z,size*fill,tall*fill,depth*fill,a,c]);
      }
      if(Math.abs(x-trackX(s))<39)for(let k=0;k<9;k++){
        const turn=k*2.399+a,lat=(k+.45)/9*Math.PI,rad=size*Math.sin(lat);
        const scale=size*(1.16+.36*rng()),tilt=.18*rng();
        if(!open)leaves.push([xx+Math.cos(turn)*rad,yy+tall*Math.cos(lat),z+Math.sin(turn)*rad,
          scale,size*1.48,size*1.4,turn,c,tilt,.24+.94*Math.cos(lat)]);
      }
    }
    // The lower storey forms islands around damp hollows and leaves gaps
    // between stands. Its silhouette sits well below the mature crowns.
    if(distance<24&&gap>.42&&habit()<.43*(1-.55*glade)){
      const n=2+Math.floor(4*habit()),radius=.65+h*.24;
      const tint=autumn?(gap>.69?'#ba893f':'#82904c'):(gap>.66?'#72964a':'#456e4c');
      for(let j=0;j<n;j++){
        const a=habit()*TAU,r=radius*habit(),xx=x+r*Math.cos(a),ss=s+r*Math.sin(a);
        if(inCascade(xx,ss))continue;
        const size=(.45+habit()**1.2*1.35)*(.67+.42*gap);
        crowns[(form+j)%4].push([xx,relief(xx,ss)+.60*size,-ss,size,size*(.55+.55*habit()),size*.94,a,tint]);
      }
    }
    if(autumn&&distance>5&&distance<34&&gap<.43&&habit()<.21){
      const xx=x+1.2,ss=s-.75,hh=h*(.65+.49*habit()),ww=hh*(.79+.22*habit()),yy=relief(xx,ss);
      trunks.push([xx,yy+hh*.44,-ss,.030*hh,.98*hh,.030*hh,rot,'#594b3d']);
      firs[0].push([xx,yy,-ss,ww,hh,ww,rot,'#94a786']);
    }
  }
  const rough=new T.SphereGeometry(1,14,11),v=rough.attributes.position;
  for(let i=0;i<v.count;i++){
    const k=.83+.36*noise(v.getX(i)*9+v.getZ(i)*7,v.getY(i)*12);v.setXYZ(i,v.getX(i)*k,v.getY(i)*k,v.getZ(i)*k);
  }rough.computeVertexNormals();
  const bark=mat(0xffffff);
  const translucent=windMaterial(time,'leaf'),twigs=windMaterial(time,'wood');
  const leafShade=windDepth(time,'leaf'),branchShade=windDepth(time,'wood');
  branches.forEach((entries,i)=>{
    const bough=leafBranch(170+i*27,i>=3);
    forestBatches(parent,bough.leaves,translucent,entries,true,leafShade);
    forestBatches(parent,bough.wood,twigs,entries.map(e=>[...e.slice(0,7),null,...e.slice(8)]),true,branchShade);
  });
  forestBatches(parent,palmLeaves(),windMaterial(time,'palm'),palms,true,windDepth(time,'palm'));
  const woodland=woodlandFoliage(),grain=new T.MeshLambertMaterial({vertexColors:true});
  for(let i=0;i<crowns.length;i++){
    forestBatches(parent,boleShape(i),grain,boles[i],true);
    forestBatches(parent,canopyShape(i),woodland,crowns[i],true);
  }
  const [spray,foliage]=leafSpray();forestBatches(parent,spray,foliage,leaves);
  for(let i=0;i<3200;i++){
    const s=-80+rng()*395,x=trackX(s)+(rng()-.5)*123,y=relief(x,s);
    const size=.055+rng()**2*.57;
    const ice=s>141&&s<199,fire=s>=199;
    if(inCascade(x,s)||Math.abs(relief(x+.5,s)-relief(x-.5,s))>1.8)continue;
    stones.push([x,y-size*.11,-s,size*1.36,size*(.42+rng()*.48),size,rng()*TAU,
      fire?'#463c3d':ice?(i%3?'#a2aab2':'#565a60'):s<69?'#a97856':'#79765e']);
  }
  for(let i=0;i<1900;i++){
    const s=113+rng()*93,x=trackX(s)+(rng()<.5?-1:1)*(7+rng()**1.25*50),y=relief(x,s);
    const band=smooth(113,140,s)*(1-smooth(174,202,s))*(1-smooth(16,36,y));
    const stand=fb(x*.094+9,s*.076);
    if(rng()>band*(.11+.90*smooth(.26,.71,stand)))continue;
    const h=1.1+2.3*rng()**1.4+3.7*smooth(.27,.71,stand),ice=smooth(127,172,s+7*Math.sin(x*.2));
    const rot=rng()*TAU,w=h*(.82+rng()*.24);
    const shelter=fb(x*.132+.5,s*.107),snowLoad=ice*smooth(.27,.71,shelter);
    const variant=Math.round(2*ice*(.31+.69*shelter));
    const root=y-h*(.035+.27*snowLoad),lean=(noise(x*.27,s*.27)-.43)*.18*ice;
    trunks.push([x,root+h*.44,-s,.028*h,.98*h,.028*h,rot,'#64584b',lean]);
    atlas.crown(x,s,root+h,h*.25,h*.25,h*.82);
    firs[variant].push([x,root,-s,w,h,w,rot,null,lean]);
  }
  for(let i=0;i<firs.length;i++)forestBatches(parent,...firCrown(1206+31*i,.18+.39*i),firs[i]);
  forestBatches(parent,new T.CylinderGeometry(.38,1,1,7),bark,trunks);
  batch(parent,rough,mottled('stone'),stones);
}
function eruption(parent,time){
  const rng=random(991),p=[],uv=[],idx=[];
  const lava=new T.ShaderMaterial({uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),time},fog:true,side:T.DoubleSide,vertexShader:`varying vec2 tex;varying vec3 wp;
    #include <fog_pars_vertex>
    void main(){tex=uv;wp=position;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
    }`,
    fragmentShader:hashNoise+`varying vec2 tex;varying vec3 wp;uniform float time;
    #include <fog_pars_fragment>
    float cracks(vec2 st){
      vec2 cell=floor(st),uv=fract(st);float first=8.,second=8.;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        vec2 offset=vec2(i,j),id=cell+offset;
        vec2 site=offset+.16+.66*vec2(hh(id+vec2(1.8,53.4)),hh(id+vec2(31.7,4.2)))-uv;
        float d=dot(site,site);second=min(second,max(first,d));first=min(first,d);
      }
      return sqrt(second)-sqrt(first);
    }
    void main(){
      float edge=abs(tex.x*2.-1.),rock=nn(wp.xz*8.1+wp.y*.47);
      vec2 st=vec2(tex.x*8.6,tex.y*3.85-time*1.65);
      st+=2.35*vec2(nn(st*.29+13.),nn(st*.34+4.))+.29*vec2(rock,nn(wp.xz*4.2));
      float sides=smoothstep(.49,.98,edge+.18*(rock-.5));
      float plate=cracks(st),braid=nn(st*1.95+.34*rock),core=(1.-sides)*(.39+.57*braid);
      float jam=smoothstep(.21,.65,nn(st*.35+1.7*rock)+.49*sides);
      float crust=smoothstep(.012,.14,plate+.087*(braid-.5))*(.22+.78*jam);
      vec3 pool=mix(vec3(.60,.037,.005),vec3(3.85,.84,.075),core);
      pool+=vec3(.87,.22,.035)*(1.-smoothstep(.010,.073,plate))*(.32+.68*braid);
      vec3 chilled=vec3(.157,.039,.019)*(.38+1.02*rock);
      float radius=length(wp.xz-vec2(13.,-234.));
      float bridge=smoothstep(.42,.67,nn(wp.xz*.44+vec2(9.,1.))+.18*nn(wp.xz*1.3)+.11*sides);
      float covered=mix(.30,.98,bridge)*smoothstep(6.7,13.8,radius);
      vec3 flow=mix(pool,chilled,max(.94*crust,covered))*(.72+.36*braid);
      float lake=1.-smoothstep(4.3,6.5,radius);
      gl_FragColor=vec4(mix(flow,vec3(6.2,2.6,.47)*(.71+.44*rock),lake),1.);
      #include <fog_fragment>
    }`});
  function vein(angle,len,width,start=6,offset=0){
    const first=p.length/3;
    for(let i=0;i<=100;i++){
      const f=i/100,r=start+len*f,a=angle+offset+.17*Math.sin(f*6+angle)*f+.07*Math.sin(f*18.5+angle);
      const x=vent.x+Math.cos(a)*r,s=vent.s+Math.sin(a)*r;
      for(let j=0;j<=6;j++){
        const v=(j/3-1)*width*.78*(.2+.8*(1-f))*(.67+.66*noise(r*.58,angle*3));
        const xx=x-v*Math.sin(a),ss=s+v*Math.cos(a);
        p.push(xx,relief(xx,ss)+.23,-ss);uv.push(j/6,r);
        if(i<100&&j<6){const k=first+i*7+j;idx.push(k,k+1,k+7,k+1,k+8,k+7);}
      }
    }
  }
  for(const [a,l,w] of [[-2.65,30,1.05],[-2,25,1.3],[-1.23,28,.94],[-.37,19,.77],[.65,22,.8],[1.63,21,.62],[2.83,23,.91]]){
    vein(a,l,w);vein(a,l*.47,w*.57,6+l*.44,.13);
  }
  mesh(parent,geometry(p,idx,uv),lava);
  const floor=ventFloor;
  const lakeShape=new T.CircleGeometry(4.6,100);
  lakeShape.rotateX(-Math.PI*.5);lakeShape.translate(vent.x,floor,-vent.s);mesh(parent,lakeShape,lava);
  const light=new T.PointLight(0xff933b,14,66*SCALE,2);light.position.set(vent.x,floor+11,-vent.s);parent.add(light);
  const pos=[],seeds=[],vel=[];
  for(let i=0;i<2650;i++){
    const a=rng()*TAU,r=1.7*Math.sqrt(rng()),lateral=(i%7===0?12:6.2)*Math.sqrt(rng());
    pos.push(vent.x+r*Math.cos(a),floor+1.2,-vent.s+r*Math.sin(a));
    seeds.push(rng(),rng());vel.push(lateral*Math.cos(a),12+rng()*20,lateral*Math.sin(a));
  }
  // Project both ends of each incandescent fragment. Its tail is longest at
  // launch, gets shorter at the apex, then follows the falling arc.
  const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1,1));
  for(const [name,arr,n] of [['launch',pos,3],['seed',seeds,2],['velocity',vel,3]])
    g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(arr),n));
  g.instanceCount=seeds.length/2;
  const m=new T.ShaderMaterial({uniforms:{time,pixels:{value:1},pulse:{value:1}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec3 launch,velocity;attribute vec2 seed;uniform float time,pixels,pulse;
      varying vec2 tex;varying float fade,heat;
      vec3 flight(float t){return launch+velocity*t+vec3(.85*t*t,-8.4*t*t,.14*t*t);}
      void main(){tex=uv;float u=fract(seed.x+time*(.32+.09*seed.y)),t=u*2.7;
        vec3 tail=flight(max(0.,t-.040-.05*seed.y)),head=flight(t);
        vec4 mv=modelViewMatrix*vec4(mix(tail,head,uv.x),1.);
        vec2 v=normalize((mat3(modelViewMatrix)*(head-tail)).xy+vec2(.0001));
        float r=.022+.073*pow(seed.y,3.);
        mv.xy+=vec2(-v.y,v.x)*(uv.y-.5)*max(r*${SCALE.toFixed(2)},-mv.z/pixels);
        gl_Position=projectionMatrix*mv;fade=smoothstep(0.,.05,u)*(1.-smoothstep(.76,1.,u))*(1.-smoothstep(12.,32.,-mv.z));
        heat=(.69+.51*seed.y)*(.78+.28*pulse)*(1.-.56*u);
      }`,
    fragmentShader:`varying vec2 tex;varying float fade,heat;void main(){
      float width=1.-abs(2.*tex.y-1.),body=smoothstep(0.,.56,width)*smoothstep(0.,.3,tex.x)*(1.-smoothstep(.82,1.,tex.x));
      gl_FragColor=vec4(mix(vec3(2.2,.18,.018),vec3(8.2,3.5,.55),smoothstep(.33,1.,heat*tex.x)),body*fade);}`});
  const sparks=mesh(parent,g,m);sparks.frustumCulled=false;
  return (t,h)=>{const pulse=firePulse(t);light.intensity=9+12*pulse;m.uniforms.pulse.value=pulse;m.uniforms.pixels.value=h;};
}
function airborneAsh(parent,time){
  const rng=random(17436),origins=[],seeds=[];
  // The cloud lies downwind of the vent. Its falling flakes travel through
  // world space so the camera overtakes some grains while others stay distant.
  for(let i=0;i<4900;i++){
    const s=196+rng()*70,x=vent.x-5-rng()**.8*42;
    const top=31+14*Math.exp(-((s-232)**2)/520);
    origins.push(x,top+(rng()-.49)*34,-s);seeds.push(rng(),rng(),rng(),rng());
  }
  const shard=geometry([-.64,-.37,0, .14,-.54,.12, .66,-.12,.04, .33,.46,-.04, -.37,.34,.10],[0,1,4,1,2,4,2,3,4]);
  const g=new T.InstancedBufferGeometry().copy(shard);
  g.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(origins),3));
  g.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),4));g.instanceCount=seeds.length/4;
  const ash=mesh(parent,g,new T.ShaderMaterial({uniforms:{time},side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`uniform float time;attribute vec3 origin;attribute vec4 seed;varying vec3 tint;varying float alpha;
    void main(){
      float u=fract(time*(.12+.08*seed.z)+seed.x),a=time*(2.+3.*seed.y)+45.*seed.w;
      vec3 p=origin+vec3(-u*(6.+9.*seed.y),-u*(2.+5.*seed.w)+.64*sin(a),1.2*sin(a*.61));
      vec4 mv=modelViewMatrix*vec4(p,1.);
      float hot=smoothstep(.84,.97,seed.z)*(1.-smoothstep(7.,36.,length(p.xz-vec2(13.,-234.))));
      float radius=(.034+.24*pow(seed.y,3.))*(.85+.42*hot);
      vec2 flap=position.xy*vec2(1.,.26+.74*abs(cos(a*1.23)));
      mv.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*flap*radius*.18;
      tint=mix(vec3(.018,.024,.033)*(.61+.90*seed.x),vec3(3.8,1.02,.15),hot*(.61+.39*abs(cos(a))));
      alpha=.84*smoothstep(0.,.13,u)*(1.-smoothstep(.82,1.,u))*smoothstep(.12,.33,-mv.z)*(1.-smoothstep(4.,10.,-mv.z));
      gl_Position=projectionMatrix*mv;
    }`,fragmentShader:'varying vec3 tint;varying float alpha;void main(){gl_FragColor=vec4(tint,alpha);}'
  }));
  ash.frustumCulled=false;return ash;
}
function autumnLeaves(parent,time){
  const rng=random(832),p=[],uv=[],ix=[],origins=[],seeds=[],col=[];
  // Fold each leaf around its midrib; notches, fine veins and changing roll
  // alternate broad faces and thin profiles as it crosses the flight path.
  for(let i=0;i<=12;i++){
    const t=i/12,width=Math.sin(Math.PI*t)**.76*(i%2?.82:1);
    for(const side of [-1,0,1]){
      p.push(side*width,(t-.5)*2.,.24*width*(1-Math.abs(side))+.15*t*t);
      uv.push(side,t);
    }
    if(i<12){const k=i*3;ix.push(k,k+1,k+3,k+1,k+4,k+3,k+1,k+2,k+4,k+2,k+5,k+4);}
  }
  const base=geometry(p,ix,uv),g=new T.InstancedBufferGeometry().copy(base);
  const palette=['#bd762e','#b5522c','#dda641','#b8943a','#a6562c','#d88431'];
  for(let i=0;i<690;i++){
    const s=66+rng()*79,x=trackX(s)+(rng()-.5)*29;
    origins.push(x,relief(x,s)+.64+rng()*10,-s);
    seeds.push(rng(),rng(),rng(),rng());new T.Color(palette[i%palette.length]).toArray(col,col.length);
  }
  for(const [name,values,n] of [['origin',origins,3],['seed',seeds,4],['pigment',col,3]])
    g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(values),n));
  g.instanceCount=origins.length/3;
  const leaves=mesh(parent,g,new T.ShaderMaterial({uniforms:{time},side:T.DoubleSide,
    vertexShader:`attribute vec3 origin,pigment;attribute vec4 seed;uniform float time;varying vec2 leaf;varying vec3 tint;
      void main(){leaf=uv;float f=time*(1.+seed.y)+6.283*seed.x;
        vec3 q=position*vec3(.049+.065*seed.z,.078+.102*seed.z,.072);
        float roll=f*1.64+sin(f*2.3)*.69,tilt=.59+1.17*sin(f*1.22+seed.z);
        q.zy=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*q.zy;
        q.xz=mat2(cos(roll),-sin(roll),sin(roll),cos(roll))*q.xz;
        vec3 wind=vec3(1.22*sin(f),.82*cos(f*1.37)+.35*sin(f*2.1),.88*cos(f*.83));
        tint=pigment*(.56+.51*abs(cos(tilt)*sin(roll+.76)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(origin+wind+q,1.);
      }`,
    fragmentShader:`varying vec2 leaf;varying vec3 tint;void main(){
      float midrib=1.-smoothstep(.015,.075,abs(leaf.x));
      float vein=abs(fract(leaf.y*8.1-abs(leaf.x)*.81+.5)-.5);
      float fine=1.-smoothstep(.025,.11,vein);
      gl_FragColor=vec4(tint*(.84+.13*smoothstep(-1.,.5,leaf.x))*(1.-.12*fine)+vec3(.13,.086,.024)*midrib,1.);
    }`}));
  leaves.frustumCulled=false;
}
function weather(parent,time){
  autumnLeaves(parent,time);
  const ap=[],au=[],ai=[];
  for(let i=0;i<=210;i++)for(let j=0;j<=9;j++){
    const u=i/210,v=j/9,x=-153+u*300,z=-235-16*Math.sin(u*8)-8*Math.sin(u*25);
    ap.push(x,30+v*29+6*Math.sin(u*9)+4*Math.sin(u*20)+v*6*Math.cos(u*21),z-13*v);
    au.push(u,v);if(i<210&&j<9){const k=i*10+j;ai.push(k,k+1,k+10,k+1,k+11,k+10);}
  }
  const aurora=mesh(parent,geometry(ap,ai,au),new T.ShaderMaterial({uniforms:{time,intensity:{value:0}},side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:hashNoise+`varying vec2 tex;uniform float time,intensity;void main(){vec2 p=tex;
      float v=pow(1.-p.y,2.)*smoothstep(.0,.18,p.y),curtain=nn(vec2(p.x*290.+time*.21,p.y*3.))*.58+nn(vec2(p.x*65.-time*.2,p.y*2.))*.42;
      float edge=smoothstep(0.,.14,p.x)*(1.-smoothstep(.85,1.,p.x));
      gl_FragColor=vec4(mix(vec3(.10,.71,.51),vec3(.28,.21,.53),p.y),v*curtain*.43*intensity*edge);}`}));
  aurora.renderOrder=-2;
  return s=>{aurora.visible=s>107&&s<209;aurora.material.uniforms.intensity.value=smooth(107,150,s)*(1-smooth(185,209,s));};
}
export function transect(parent,atlas,shadow){
  const time={value:0};ground(parent);redRocks(parent);grove(parent,time,atlas);bankside(parent);shoreDetail(parent);riverSurface(parent,time,atlas,shadow);const lights=weather(parent,time);
  const plume=eruption(parent,time),life=riverLife(parent,time),ash=airborneAsh(parent,time);
  const materials=new Set();
  parent.traverse(object=>{
    const m=object.material;
    if(m&&(m.isMeshLambertMaterial||m.isMeshStandardMaterial)&&!materials.has(m)){
      materials.add(m);lightWoodland(m,atlas,!!m.isMeshLambertMaterial);
    }
  });
  return (t,h)=>{time.value=t;lights(station(t));plume(t,h);life(t,h);ash.visible=t>15&&t<24.6;};
}
function bankside(parent){
  const rng=random(50112),p=[],col=[],rocks=[];
  const stoneColors=['#776b49','#86805d','#60644b','#96895f'];
  for(let i=0;i<17200;i++){
    const s=-87+rng()*403,x=trackX(s)+(rng()>.5?1:-1)*(3.1+rng()**1.35*18.2),y=relief(x,s);
    const alpine=smooth(128,156,s)*(1-smooth(255,287,s));
    if(y<1.94||y>13||rng()<alpine*.97||inCascade(x,s))continue;
    const moisture=smooth(3.7,2.15,y);
    if(i%29===0){
      const r=.12+rng()**1.4*(.47+moisture*.31);
      rocks.push([x,y-.14,-s,r*1.27,r*.58,r,rng()*TAU,stoneColors[i%4]]);
    }
    const sand=s>0&&s<67,clr=new T.Color((sand?['#9e915a','#af9456','#94875e']:['#676e40','#8e8949','#929053','#677a4a'])[i%(sand?3:4)]);
    const scale=(.09+.29*rng())*(1+.55*moisture);
    for(let j=0;j<5;j++){
      const a=rng()*TAU,dx=Math.sin(a),dz=Math.cos(a),w=scale*(.035+.057*rng()),l=scale*(.68+.70*rng());
      p.push(x+dz*w,y-.045,-s-dx*w,x-dz*w,y-.045,-s+dx*w,x+l*.35*dx,y+l*.55,-s+l*.35*dz,
        x+dz*w,y-.045,-s-dx*w,x+l*.35*dx,y+l*.55,-s+l*.35*dz,x+l*.77*dx,y+l*.86,-s+l*.77*dz);
      for(const k of [.62,.67,.96,.62,.96,1.16])clr.clone().multiplyScalar(k).toArray(col,col.length);
    }
  }
  mesh(parent,geometry(p,null,null,col),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  batch(parent,new T.SphereGeometry(1,10,8),mottled('stone'),rocks);
}
