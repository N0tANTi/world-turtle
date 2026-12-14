import * as T from 'three';
import {smooth,fb,vec} from './core.js';
import {route} from './flight.js';
import {DURATION} from './voyage-timing.mjs';

export const SCALE=.18, ORIGIN=vec(12.5,7.45,28);
export const station=t=>(t-5.25)*14.5;
export const trackX=s=>4.4*Math.sin(s*.039)+2.5*Math.sin(s*.069+.3)-16*smooth(237,294,s);
export const vent={x:13,s:234};
export const shore=x=>318+4.3*Math.sin(x*.071)+3.2*Math.sin(x*.19+.4);
export const mouth=s=>smooth(255,306,s);
export const waterLevel=2.08;
const alpineCreek=s=>smooth(123,165,s)*(1-smooth(191,220,s));
export const riverAxis=s=>trackX(s)+alpineCreek(s)*(3.4*Math.sin(s*.103)+1.7*Math.sin(s*.176));
export const riverLevel=s=>waterLevel+smooth(118,185,s)*(1-smooth(193,223,s))*5.6;
export const riverWidth=s=>(4.7+1.35*Math.sin(s*.092+.3)+.7*Math.sin(s*.21)+3.2*(1-smooth(-25,26,s))+10*mouth(s))
  *(1-.80*alpineCreek(s))*(1-.94*smooth(167,187,s)*(1-smooth(191,220,s)));
const mix=T.MathUtils.lerp;

export function relief(x,s){
  const q=fb(x*.067,s*.069),grain=fb(x*.29+42,s*.29);
  const side=x-riverAxis(s),d=Math.abs(side),width=riverWidth(s);
  const bank=smooth(width*.68,width+7,d),wall=smooth(9,53,d);
  const dry=smooth(-24,21,s)*(1-smooth(59,90,s)),ice=smooth(116,166,s)*(1-smooth(193,230,s));
  const fire=smooth(187,220,s)*(1-smooth(248,296,s));
  const dune=2.6+1.7*Math.sin(x*.16+s*.078+q*2.3)+.83*Math.sin(x*.35+s*.17+q);
  const forest=.66+bank*(2.5+4.4*q)+wall*(7+19*q);
  // Two staggered ranges leave a readable, gently rising glacial trough.
  const east=smooth(-6,6,side);
  const crest=mix(29+6*Math.sin(s*.061),37+8*Math.cos(s*.048),east);
  const range=Math.exp(-((d-crest)**2)/155)+.70*Math.exp(-((d-67)**2)/205);
  const summits=13+13*(1-Math.abs(2*q-1))+13*Math.sin(s*.047+mix(1.3,3.4,east))**2;
  const trough=Math.max(3.6+2.6*Math.sin(s*.039)+1.3*q,riverLevel(s)+.94+q);
  const pass=trough+bank*3.8+summits*range+wall*5;
  const v=Math.hypot(x-vent.x,(s-vent.s)*1.08);
  const cone=41*Math.exp(-v*v/650)-21*Math.exp(-v*v/21);
  let land=mix(forest,dune+wall*(7+10*q),dry);
  land=mix(land,pass,ice);land=mix(land,2.1+q*3.4+grain*1.45+cone*(.91+.13*grain)+wall*(4+8*q),fire);
  // One watercourse runs through the palm grove, ochre banks and alpine foothills.
  // At the divide it narrows into a meltwater channel, then the far coast drains separately.
  const wet=(1-smooth(178,190,s))+mouth(s),streamD=d;
  const bed=riverLevel(s)-1.23+.6*q+.34*grain+1.68*smooth(width*.43,width*1.22,streamD+(q-.5)*Math.min(width,1.8));
  return mix(land,bed,wet*(1-smooth(width*.70,width+Math.min(3.6,width+2*alpineCreek(s)),streamD)));
}

// The flight envelope only follows broad contours. A compact spatial filter
// keeps individual stones and gullies out of the camera pitch.
export function flightX(s){return trackX(s)-7.3*smooth(180,219,s)*(1-smooth(239,275,s))+.7*Math.sin(s*.031);}
const heights=[];
for(let s=-110;s<=358;s++){
  const woods=1-smooth(-62,-15,s),ice=smooth(112,160,s)*(1-smooth(197,224,s));
  const hill=smooth(164,229,s)*(1-smooth(233,292,s));
  heights.push(Math.max(5.7+3.2*woods+6.2*ice+37.5*hill,relief(flightX(s),s)+4.7));
}
function altitude(s){
  let sum=0,w=0;
  for(let i=-9;i<=9;i++){
    const k=T.MathUtils.clamp(s+110+i,0,heights.length-1),j=Math.floor(k),weight=Math.exp(-i*i/38);
    sum+=weight*mix(heights[j],heights[Math.min(j+1,heights.length-1)],k-j);w+=weight;
  }
  return sum/w;
}
const toWorld=p=>p.multiplyScalar(SCALE).add(ORIGIN);
function nearKey(t){
  const s=station(t),x=flightX(s),y=altitude(s),lead=18;
  const shoulder=smooth(174,216,s)*(1-smooth(225,256,s));
  const ax=mix(flightX(s+lead),vent.x,.50*shoulder);
  const targetY=mix(altitude(s+lead)-2.0,relief(vent.x+3,vent.s)+8,.59*shoulder);
  const ay=y+(targetY>y?10*Math.tanh((targetY-y)/10):targetY-y);
  // Look across the rim on the way past, retaining forward motion towards the lagoon.
  const remaining=vent.s-s-8,ahead=mix(lead,8+.5*(remaining+Math.hypot(remaining,4)),.60*shoulder);
  const pos=toWorld(vec(x,y,-s));
  const dir=vec(ax-x,ay-y,-ahead).normalize();
  const bank=.042*Math.sin(s*.041+.4)-.050*shoulder;
  return [t,pos.toArray(),dir.toArray(),[65-5*shoulder,bank]];
}
function characterKey(t,pos,aim,fov,bank){
  return [t,pos,vec(...aim).sub(vec(...pos)).normalize().toArray(),[fov,bank]];
}
const JOIN=26.5;
const tail=[nearKey(JOIN-.25),nearKey(JOIN),nearKey(JOIN+.25),
  characterKey(27.25,[10.02,10.4,-32.2],[9.0,8,-49],65,.012),
  characterKey(28.05,[10.4,17.8,-41.5],[5.3,6.2,-70],60,.008),
  characterKey(29.0,[7.0,31.5,-59],[.6,5,-79],53,.008),
  characterKey(29.65,[5.6,39,-60],[0,4.9,-79],51,.011),
  characterKey(30.5,[13,56,-57],[0,3,-69],52,.015),
  characterKey(31.55,[41,94,-42],[0,0,-44],55,.029),
  characterKey(32.8,[72,146,0],[0,-4,-14],51,.054),
  characterKey(34.1,[84,186,44],[0,-8,-2],43,.11),
  characterKey(35.15,[87,198,57],[0,-11,3.4],41,.14),
  characterKey(DURATION,[88.1,202,61],[0,-12,5],41,.15)];
export function voyageCamera(camera,t){
  let key;
  if(t<JOIN)key=nearKey(t);
  else{
    key=[t,route(tail,t,1),route(tail,t,2),route(tail,t,3)];
    if(t<JOIN+.50){
      const near=nearKey(t),blend=smooth(JOIN,JOIN+.50,t);
      for(let col=1;col<=3;col++)key[col]=key[col].map((n,i)=>mix(near[col][i],n,blend));
    }
  }
  const [fov,roll]=key[3];camera.position.fromArray(key[1]);camera.up.set(0,1,0);
  camera.lookAt(vec(...key[2]).add(camera.position));camera.rotateZ(roll);camera.fov=fov;camera.updateProjectionMatrix();
}
