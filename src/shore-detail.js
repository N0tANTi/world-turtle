import * as T from 'three';
import {TAU,random,noise,fb,geometry,batch} from './core.js';
import {trackX,riverAxis,riverWidth,riverLevel,vent} from './voyage-camera.js';
import {surfaceHeight as relief,inCascade} from './voyage-surface.js';

function brokenRock(seed,ice){
  const rng=random(seed),g=new T.IcosahedronGeometry(1,2),p=g.attributes.position,colors=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),b=fb(x*3.1+seed,z*3.8+y*.69);
    const r=.81+.27*b+.065*Math.sin(x*7.+z*4.1);
    const cap=Math.min(y,.61+.27*x+.13*b),v=new T.Color('#414955').lerp(new T.Color('#8e9390'),.17+.68*b);
    const joint=.5+.5*Math.sin((cap+x*.31-z*.16)*22.+1.7*b);
    v.multiplyScalar(.60+.47*b+.20*joint);
    if(ice){
      const layer=T.MathUtils.smoothstep(y+.29*x+.11*z+.62*(b-.5),.39,.72);
      v.lerp(new T.Color('#d6e0e4'),layer*(.76+.24*b));
    }
    p.setXYZ(i,r*x+.14*cap,cap*r,r*z);v.toArray(colors,colors.length);
  }
  g.computeVertexNormals();g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return g;
}

export function shoreDetail(parent){
  const rng=random(64731),rock=Array.from({length:6},()=>[]),ferns=[];
  const up=new T.Vector3(0,1,0),normal=new T.Vector3(),orient=new T.Quaternion(),turn=new T.Quaternion(),angles=new T.Euler();
  const ang=()=>rng()*TAU;
  function stone(x,s,w,h,d,yaw,ice,tint,bury=.30){
    if(inCascade(x,s))return;
    const y=relief(x,s),span=Math.max(.32,w*.60);
    normal.set(relief(x-span,s)-relief(x+span,s),2*span,relief(x,s+span)-relief(x,s-span)).normalize();
    orient.setFromUnitVectors(up,normal).multiply(turn.setFromAxisAngle(up,yaw));
    angles.setFromQuaternion(orient,'YXZ');
    rock[(ice?3:0)+Math.floor(rng()*3)].push([x,y-h*bury,-s,w,h,d,angles.y,tint,angles.z,angles.x]);
  }
  // Group outcrops along a joint strike; a fan of progressively smaller
  // fragments runs from the parent rock towards the toe of each slope.
  for(let i=0;i<92;i++){
    const s=122+rng()*84,side=rng()<.5?-1:1,offset=13+37*rng(),cx=riverAxis(s)+side*offset;
    const strike=.36+.46*noise(cx*.1,s*.1),scale=.65+1.3*rng();
    for(let k=0;k<6;k++){
      const f=k/5,w=(1.2+rng()*1.8)*scale*(1-.43*f);
      stone(cx+(k-2)*1.7*scale,s+(k-2)*.65*scale,w,w*(.57+rng()*.54),w*(.48+.41*rng()),strike+.34*rng(),true,'#d7e1e4');
    }
    for(let j=0;j<28;j++){
      const f=rng(),x=riverAxis(s)+side*(offset*(1-f)+3.3*f)+(rng()-.5)*(3+7*f);
      const w=(.12+.80*rng()**1.7)*(1-.54*f)*scale;
      stone(x,s+(rng()-.5)*(3+12*f),w,w*.60,w*(.6+.3*rng()),strike+rng(),i%4!==0,'#d9dcda');
    }
  }
  for(let i=0;i<210;i++){
    const a=ang(),q=7+Math.sqrt(rng())*29,x=vent.x+q*Math.sin(a),s=vent.s+q*Math.cos(a);
    const w=(.11+1.13*rng()**2)*(q<12?1.28:1);
    for(let k=0;k<6;k++){
      const chip=w*(.36+.81*rng());
      stone(x+(rng()-.5)*2.8,s+(rng()-.5)*2.9,chip,chip*(.57+rng()*.34),chip*.76,a+rng(),false,'#aa9183',.16);
    }
  }
  for(let i=0;i<530;i++){
    const s=-92+rng()*408;
    if(s>139&&s<265)continue;
    const side=rng()>.5?1:-1,axis=riverAxis(s);
    const x=axis+side*riverWidth(s)*(.79+.48*rng()),w=.12+.69*rng()**1.8;
    for(let j=0;j<9;j++)stone(x+(rng()-.5)*2.2,s+(rng()-.5)*3.7,w*(.44+rng()),w*.5,w*.78,ang(),false,s<40?'#ad9e78':'#9fac87',.43);
  }
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.88});
  rock.forEach((instances,i)=>{
    const group=batch(parent,brokenRock(820+i*17,i>=3),material,instances);
    if(group){group.castShadow=true;group.receiveShadow=true;}
  });
  // Each frond has a raised midrib and paired leaflets. Colour and
  // silhouette vary further where the autumn understory reaches the water.
  const pos=[],color=[],indices=[];
  for(let leaf=0;leaf<9;leaf++){
    const a=leaf*2.399+.19*rng(),dx=Math.cos(a),dz=Math.sin(a),length=.4+.55*rng();
    for(let j=1;j<12;j++)for(const side of [-1,1]){
      const t=j/12,r=length*t,l=.17*Math.sin(Math.PI*t)**.8*length;
      const x=dx*r,z=dz*r,y=length*(.17+.85*Math.sin(t*2.35));
      const ex=x-side*dz*l+dx*.09,ez=z+side*dx*l+dz*.09;
      const k=pos.length/3;pos.push(x,y,z,x+dx*.071,y+.024,z+dz*.071,ex,y-.045,ez,x+dx*.13,y+.007,z+dz*.13);
      indices.push(k,k+1,k+2,k+1,k+3,k+2);
      for(const c of ['#526838','#a2ad60','#789351','#6e8146'])new T.Color(c).toArray(color,color.length);
    }
  }
  for(let i=0;i<11000;i++){
    const s=-95+409*rng();if(s>132&&s<263||s>9&&s<58)continue;
    const x=trackX(s)+(rng()<.5?-1:1)*(riverWidth(s)*(.76+.57*rng())+rng()**1.7*10);
    const y=relief(x,s);if(inCascade(x,s)||y<riverLevel(s)-.06||fb(x*.27,s*.18)<.45)continue;
    const h=.21+.71*rng()**1.3,autumn=s>56&&s<137;
    ferns.push([x,y-.08,-s,h*1.12,h,h,ang(),autumn?'#c6a86d':'#b2c992']);
  }
  const foliage=batch(parent,geometry(pos,indices,null,color),new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),ferns);
  if(foliage)foliage.receiveShadow=true;
}
