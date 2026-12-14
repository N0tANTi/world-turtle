import * as T from 'three';
import {TAU,canvasTexture,geometry,random} from './core.js';

// Coordinates are fractions of tree height. The foliage and the woody
// geometry both use this spine, including the lower forks and bent leaders.
const forms=[[.19,.12,-.08],[.07,-.045,.065],[-.16,.075,.11],[.28,-.10,.07]];
export function bolePoint(t,form){
  const [lean,bend,side]=forms[form];
  return [lean*t*t+bend*Math.sin(t*3.8)*t,t,side*t*Math.sin(t*3.6)];
}
export function boleShape(form){
  const p=[],ix=[],cols=[],rng=random(8151+83*form);
  function limb(point,radius,steps,sides){
    const start=p.length/3,grooves=Array.from({length:sides},()=>.80+.32*rng());
    for(let i=0;i<=steps;i++){
      const t=i/steps,[x,y,z]=point(t),r=radius(t);
      for(let j=0;j<sides;j++){
        const a=j*TAU/sides+.16*t,rr=r*grooves[j];
        p.push(x+rr*Math.cos(a),y,z+rr*Math.sin(a));
        const tone=(.62+.29*t+.14*grooves[j])*(.89+.12*rng());
        cols.push(tone,tone*.93,tone*.85);
        if(i<steps){
          const k=start+i*sides+j,b=start+i*sides+(j+1)%sides;
          ix.push(k,k+sides,b,k+sides,b+sides,b);
        }
      }
    }
  }
  limb(t=>bolePoint(t*.94-.055,form),t=>.033*(1-.89*t)+.038*Math.exp(-t*22),9,9);
  const count=form===1?3:5;
  for(let j=0;j<count;j++){
    const h=.30+.44*j/count+.08*rng(),[x,y,z]=bolePoint(h,form);
    const a=j*2.40+.32*rng(),length=(.12+.20*rng())*(form===1?.70:1);
    limb(t=>[x+Math.cos(a)*length*t,y+.22*t+.08*t*t,z+Math.sin(a)*length*t],
      t=>(.018+.009*(1-h))*(1-.94*t),4,6);
  }
  return geometry(p,ix,null,cols);
}

// A spray contains several overlapping leaflets with open space between its
// shoots. Mipmapping lets small leaves merge into lit masses on the far bank.
export function woodlandFoliage(){
  const tile=document.createElement('canvas');tile.width=tile.height=256;
  const ctx=tile.getContext('2d'),rng=random(38218);
  for(let shoot=0;shoot<15;shoot++){
    const a=TAU*(shoot+.37*rng())/15,len=65+52*rng(),x0=122+rng()*13,y0=125+rng()*12;
    for(let k=0;k<7;k++){
      const t=(k+.5)/7,x=x0+Math.cos(a)*len*t,y=y0+Math.sin(a)*len*t;
      for(let j=0;j<17;j++){
        const aa=TAU*rng(),radius=Math.sqrt(rng())*(13+12*Math.sin(Math.PI*t));
        const xx=x+radius*Math.cos(aa),yy=y+radius*Math.sin(aa),l=4+6*rng();
        const shade=Math.floor(142+62*t+49*rng()),turn=aa+.5*Math.sin(a);
        ctx.fillStyle='rgb('+shade+','+shade+','+Math.round(shade*.96)+')';
        ctx.beginPath();ctx.ellipse(xx,yy,l,l*(.33+.28*rng()),turn,0,TAU);ctx.fill();
      }
    }
  }
  const material=new T.MeshLambertMaterial({map:canvasTexture(tile),alphaTest:.30,side:T.DoubleSide,vertexColors:true});
  material.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight+=diffuseColor.rgb*vec3(.14,.19,.17);
      #include <opaque_fragment>`);
  };
  return material;
}

export function canopyShape(form){
  const rng=random(4915+1231*form),p=[],uv=[],ix=[],colors=[];
  const pads=[8,10,7,9][form],lean=[.33,-.19,.09,.48][form];
  for(let j=0;j<pads;j++){
    const a=j*2.399+.91*rng(),t=j/(pads-1);
    const r=(.34+.50*rng())*Math.sin(t*1.84),y=.79-1.13*t+.35*(rng()-.5);
    const dx=Math.cos(a),dz=Math.sin(a),reach=.59+.42*rng(),across=.38+.38*rng();
    const pitch=.19+.64*rng(),cant=(rng()-.5)*.79,arch=.17+.19*rng();
    const start=p.length/3;
    for(let row=0;row<=3;row++)for(let col=0;col<=3;col++){
      const u=col/3*2-1,v=row/3*2-1,along=r+v*reach;
      p.push(y*lean+dx*along-dz*u*across,y+arch*(1-u*u)-.22*v*v+pitch*v+cant*u,dz*along+dx*u*across);
      uv.push(u*.5+.5,v*.5+.5);
      const light=.60+.24*(1-t)+.18*(v*.5+.5);
      colors.push(light,light,.94*light);
      if(row<3&&col<3){const k=start+row*4+col;ix.push(k,k+1,k+4,k+1,k+5,k+4);}
    }
  }
  return geometry(p,ix,uv,colors);
}
