import {fb,smooth} from './core.js';
import {relief,riverAxis,riverWidth,vent} from './voyage-camera.js';

// Springs run through two projecting shelves. Water, stones, trees and the
// terrain sample the same bed. The flight envelope uses its original survey.
export const springs=[
  {s:-27,side:1,height:7.3,width:4.5},
  {s:300,side:-1,height:5.6,width:5.1}
];
export const inCascade=(x,s)=>springs.some(f=>Math.abs(s-f.s)<f.width*1.03
  &&(x-riverAxis(s))*f.side>riverWidth(s)-4.7&&(x-riverAxis(s))*f.side<riverWidth(s)+7.3);
export function springBed(spring,u,v){
  const s=spring.s+v*spring.width+.95*u+.37*Math.sin(3.4*u+v);
  const x=riverAxis(s)+spring.side*(riverWidth(s)+6.2-10.1*u);
  return {x,s};
}

function spur(x,s,cx,cs,tilt,width,length,height){
  const along=(s-cs)/length,across=(x-cx-(s-cs)*tilt)/width;
  const spine=Math.max(0,1-Math.abs(across))**1.52;
  return height*spine*Math.exp(-along*along*2.1);
}
export function surfaceHeight(x,s){
  let y=relief(x,s);
  for(const spring of springs){
    const along=s-spring.s;
    if(Math.abs(along)>spring.width*2.4)continue;
    const bank=(x-riverAxis(s))*spring.side-riverWidth(s);
    const seam=.67*Math.sin(along*.86)+.36*Math.cos(along*1.7);
    const shelf=(.77*smooth(-.10,1.64,bank+seam)+.23*smooth(-3.4,-1.6,bank+seam*.8))*(1-smooth(8.6,20,bank));
    const gully=1-.18*Math.exp(-(((along-1.1)/(spring.width*.66))**2));
    y+=spring.height*shelf*(1-smooth(spring.width*.76,spring.width*2.4,Math.abs(along)))*gully;
  }
  if(s<189||s>277)return y;
  const dx=x-vent.x,ds=s-vent.s,r=Math.hypot(dx,ds),a=Math.atan2(ds,dx);
  const coarse=fb(x*.073,s*.066),broken=.81+.26*coarse+.037*Math.sin(s*.49+x*.16);
  const corrugation=1-Math.abs(Math.sin(4*a+1.5*coarse+.041*r));
  const flank=smooth(4,11,r)*(1-smooth(12,35,r))*(1.65*Math.sin(a*3+.7)+3.3*corrugation**2-.76);
  const rim=1.85*Math.exp(-((r-7.5)**2)/11)*Math.sin(2.0*a+.8)*(.7+.30*Math.cos(5*a));
  const outer=spur(x,s,35,244,-.46,15,23,26)+spur(x,s,-19,242,.43,15,23,24)
    +spur(x,s,22,213,.51,12,14,10)+spur(x,s,-36,258,-.31,19,27,23);
  return y+(outer*broken+flank+rim)*smooth(189,201,s)*(1-smooth(260,277,s));
}
