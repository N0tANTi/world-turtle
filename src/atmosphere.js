import * as T from 'three';
import {TAU,random,fb,mesh,geometry,canvasTexture,smooth} from './core.js';
import {riverX,waterY,banks,height,radius,craterCenter} from './land.js';

export function cosmos(scene) {
  const canvas=document.createElement('canvas');canvas.width=3072;canvas.height=1536;
  const ctx=canvas.getContext('2d'),rng=random(7165);
  const small=document.createElement('canvas');small.width=1792;small.height=896;
  const s=small.getContext('2d'),pix=s.createImageData(small.width,small.height);
  for(let y=0;y<small.height;y++)for(let x=0;x<small.width;x++){
    const u=x/small.width*TAU,v=(y/small.height-.5)*Math.PI,dx=Math.cos(v)*Math.cos(u),dz=Math.cos(v)*Math.sin(u),dy=Math.sin(v);
    const a=dx*6.2+dz*2.3,b=dy*7.6-dz*2.7,c=dz*7.2-dx*2.1;
    const warp=fb(a+72,b+63),cloud=fb(a+1.5*warp,b+c*.53)*.61+fb(c+warp,b-a*.41)*.39;
    const vein=fb(a*3.4+warp*3.1,b*3.4+c*1.6+cloud*3.1)*.61+fb(c*4.1-cloud*4,b*4.1-a*2.0)*.39;
    const band=.35+.65*Math.exp(-Math.pow((dy-.35*dx+.33*dz+.04)/.51,2));
    const fine=fb(a*12+vein*5,b*12+c*4-cloud*4),scratches=fb(c*34+vein*8,b*34+fine*8-a*7);
    const dust=smooth(.32,.65,vein+(fine-.5)*.28),bright=smooth(.34,.64,cloud);
    const n=band*dust*(.23+1.26*bright)*(.28+fine)*(.38+.95*scratches),violet=smooth(.31,.68,warp);
    const i=(y*small.width+x)*4;
    pix.data[i]=14+n*(18+violet*66);pix.data[i+1]=20+n*(67-violet*46);
    pix.data[i+2]=35+n*(60+violet*12);pix.data[i+3]=255;
  }
  s.putImageData(pix,0,0);ctx.drawImage(small,0,0,canvas.width,canvas.height);
  const sky=canvasTexture(canvas);sky.mapping=T.EquirectangularReflectionMapping;
  // A background sphere retains the full resolution of the painted stars.
  const valleyAir={value:1},groundAir={value:0},deepSpace={value:0},horizonTint={value:new T.Color()};
  const dome=mesh(scene,new T.SphereGeometry(700,64,40),new T.ShaderMaterial({uniforms:{skyMap:{value:sky},valleyAir,groundAir,horizonTint,deepSpace},
    vertexShader:'varying vec2 v;varying vec3 dir;void main(){v=uv;dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;varying vec3 dir;uniform sampler2D skyMap;uniform float valleyAir,groundAir,deepSpace;uniform vec3 horizonTint;
      ${__VOYAGE__?`
      float cell(vec3 q){q=fract(q*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float cloudNoise(vec3 p){
        vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(mix(cell(i),cell(i+vec3(1,0,0)),f.x),mix(cell(i+vec3(0,1,0)),cell(i+vec3(1,1,0)),f.x),f.y),
          mix(mix(cell(i+vec3(0,0,1)),cell(i+vec3(1,0,1)),f.x),mix(cell(i+vec3(0,1,1)),cell(i+1.),f.x),f.y),f.z);
      }
      vec3 galaxy(vec3 d,vec3 nebula){
        float large=cloudNoise(d*5.4+17.);
        float knot=cloudNoise(d*18.+3.6*large),fine=cloudNoise(d*58.+2.8*knot);
        float lane=dot(d,normalize(vec3(-.92,.34,.18)))-.09+.16*(large-.5);
        float ribbon=exp(-lane*lane*29.);
        float fleck=cloudNoise(d*169.+3.6*fine),wisps=cloudNoise(d*336.+4.1*fleck);
        float gas=.27*large+.33*knot+.25*fine+.15*fleck;
        float dust=lane+.029+.055*(2.*knot-1.)+.023*(2.*fine-1.);
        float secondary=dust-.098+.033*(fine-.5);
        float extinction=(1.-.72*exp(-dust*dust*590.))*(1.-.37*exp(-secondary*secondary*2900.));
        float bulge=exp(-6.*dot(d-vec3(-.58,-.809,.092),d-vec3(-.58,-.809,.092)));
        float light=ribbon*extinction*(.25+1.46*smoothstep(.29,.78,gas))*(.51+.70*bulge);
        vec3 base=vec3(.009,.015,.035)+nebula*vec3(.63,.86,1.10);
        vec3 stars=mix(vec3(.034,.075,.135),vec3(.155,.124,.126),bulge*(.51+.49*knot));
        float clouds=smoothstep(.48,.76,gas+.14*(wisps-.5));
        return base+stars*light*(.82+.36*fleck)+vec3(.043,.062,.087)*ribbon*clouds;
      }`:''}
      void main(){
      vec3 d=normalize(dir);float air=exp(-pow((d.y-.045)/.25,2.))*valleyAir*.85;
      vec3 starDust=texture2D(skyMap,v).rgb;starDust=mix(starDust,vec3(dot(starDust,vec3(.25,.55,.20))),${__NURSERY__?'.46':'.22'})*${__NURSERY__?'.46':'.85'};
      ${__VOYAGE__?`vec3 nebula=texture2D(skyMap,v).rgb;
      float filament=smoothstep(.009,.076,max(nebula.r,nebula.g));
      starDust=mix(starDust,nebula*vec3(.98,.90,1.06),.34+.48*filament);
      if(deepSpace>0.)starDust=mix(starDust,galaxy(d,nebula),deepSpace);`:''}
      vec3 sky=mix(starDust,vec3(.13,.17,.20),air);
      vec3 local=mix(horizonTint,vec3(.040,.075,.138),smoothstep(-.025,.52,d.y));
      vec3 airColor=mix(sky,local,groundAir);
      ${__VOYAGE__?'airColor=mix(airColor,horizonTint,smoothstep(0.,.31,groundAir)*(1.-smoothstep(.035,.33,d.y)));':''}
      gl_FragColor=vec4(airColor,1.);}`,
    side:T.BackSide,fog:false,depthWrite:false}));
  dome.renderOrder=-5;
  const time={value:0},pixels={value:1},sp=[],sizes=[],lum=[];
  for(let i=0;i<168000;i++){
    const a=rng()*TAU,y=rng()*2-1,r=Math.sqrt(1-y*y),v=rng(),az=rng();
    sp.push(530*Math.cos(a)*r,530*y,530*Math.sin(a)*r);
    sizes.push(.58+Math.pow(v,4)*2.24+(v>.998?1.85:0));
    const color=new T.Color(az<.18?'#f2c69f':az>.62?'#b2cce6':'#fbf6ed').multiplyScalar(.12+.43*v);
    if(__NURSERY__)color.multiplyScalar(.48);
    lum.push(color.r,color.g,color.b);
  }
  const sg=new T.BufferGeometry();sg.setAttribute('position',new T.Float32BufferAttribute(sp,3));sg.setAttribute('sz',new T.Float32BufferAttribute(sizes,1));sg.setAttribute('color',new T.Float32BufferAttribute(lum,3));
  const starAlpha={value:1};
  const stars=new T.Points(sg,new T.ShaderMaterial({uniforms:{pixels,starAlpha},vertexColors:true,transparent:true,depthWrite:false,
    vertexShader:'attribute float sz;uniform float pixels;varying vec3 col;void main(){col=color;gl_PointSize=max(1.,sz*pixels);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 col;uniform float starAlpha;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(col,starAlpha*exp(-2.1*d*d)*smoothstep(1.,.55,d));}'}));
  stars.frustumCulled=false;scene.add(stars);stars.renderOrder=-4;
  let beacons;
  if(__VOYAGE__){
    const pos=[],size=[],color=[],draw=random(11986);
    for(let i=0;i<3900;i++){
      const a=TAU*draw(),y=2*draw()-1,r=Math.sqrt(1-y*y),q=draw()**3;
      pos.push(510*r*Math.cos(a),510*y,510*r*Math.sin(a));size.push(1.7+5.4*q);
      const tint=new T.Color(draw()<.23?'#ffce98':draw()<.64?'#b8deff':'#fff3e6');
      tint.multiplyScalar(.70+1.65*q).toArray(color,color.length);
    }
    const g=new T.BufferGeometry();
    for(const [name,data,n] of [['position',pos,3],['size',size,1],['color',color,3]])g.setAttribute(name,new T.Float32BufferAttribute(data,n));
    beacons=new T.Points(g,new T.ShaderMaterial({uniforms:{deepSpace,pixels},transparent:true,blending:T.AdditiveBlending,
      depthWrite:false,vertexColors:true,vertexShader:`attribute float size;uniform float pixels;varying vec3 energy;
      void main(){energy=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=max(2.,size*pixels);}`,
      fragmentShader:`uniform float deepSpace;varying vec3 energy;void main(){vec2 p=(gl_PointCoord-.5)*2.;
      float q=dot(p,p),light=exp(-q*36.)+.16*exp(-q*7.);
      gl_FragColor=vec4(energy,deepSpace*light*(1.-smoothstep(.66,1.,q)));}`}));
    beacons.frustumCulled=false;beacons.renderOrder=-3;scene.add(beacons);
  }
  const lens=mesh(scene,new T.PlaneGeometry(1,1),new T.ShaderMaterial({
    uniforms:{time},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec2 v; uniform float time;
      void main(){
        vec2 p=(v-.5)*2.; p=mat2(.995,-.100,.100,.995)*p;
        float r=length(p), a=atan(p.y,p.x), ring=.24;
        float q=length(vec2(p.x,(p.y-.017*cos(p.x*5.5))*6.6));
        float phase=q*84.+1.9*sin(a*3.+q*7.-time*.53)+time*.9;
        float fibres=.68+.18*sin(phase)+.095*sin(phase*1.83+a*11.)+.045*cos(phase*3.25+a*9.);
        float disc=exp(-abs(p.y)*16.)*smoothstep(.96,.4,abs(p.x))*smoothstep(.17,.28,q);
        float line=exp(-abs(q-.42)*4.9)*disc*(.15+.85*fibres)*(.92-.27*p.x);
        float front=smoothstep(.02,-.045,p.y);float core=smoothstep(ring+.003,ring-.01,r);
        line*=1.-core*(1.-front);
        float arc=exp(-abs(r-ring)*58.)*(.65+.35*sin(a))+
          .27*exp(-abs(r-ring-.034)*28.)*(.56+.44*sin(a));
        float haze=.27*exp(-abs(r-ring)*7.);
        float E=(line*2.5+arc*1.6+haze)*smoothstep(1.,.86,length(p));
        float alpha=max(core,clamp(E*2.9,0.,1.));
        vec3 col=mix(vec3(.75,.16,.037),vec3(1.,.69,.31),smoothstep(.08,.68,E));
        col=mix(col,vec3(1.,.94,.71),smoothstep(.8,1.7,E));
        col*=core>.5?clamp(E*1.3,.014,1.):1.;
        gl_FragColor=vec4(col,alpha);
      }`,transparent:true,depthWrite:false,side:T.DoubleSide
  }));
  lens.visible=!__VOYAGE__;lens.scale.setScalar(__NURSERY__?95:78);
  if(__NURSERY__)lens.position.set(-208,-151,75);else lens.position.set(-140,21,-80);lens.renderOrder=-1;
  return (t,cam,air=1-smooth(2.4,4.1,t),local=false)=>{
    groundAir.value=Number(local);starAlpha.value=1-groundAir.value;
    deepSpace.value=smooth(24.5,29.4,t)*starAlpha.value;
    if(beacons){beacons.visible=deepSpace.value>0;beacons.position.copy(cam.position);}
    horizonTint.value.copy(scene.fog.color);stars.visible=starAlpha.value>0;dome.position.copy(cam.position);stars.position.copy(cam.position);
    pixels.value=document.querySelector('canvas').height/700;lens.quaternion.copy(cam.quaternion);time.value=t;valleyAir.value=air;
  };
}
const vertex=`varying vec2 v;varying vec3 w;void main(){v=uv;vec4 world=modelMatrix*vec4(position,1.);w=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`;
const hash=`float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1)),f.x),f.y);}`;
const crest=`vec3 crestColor(float u,float y,float t){
  float strand=.56*n(vec2(u*91.+1.8*sin(y*.43+t),y*.16-t*.79))+.30*n(vec2(u*216.,y*.48-t*2.1))+.14*n(vec2(u*533.,y*.9-t*3.5));
  return mix(vec3(.038,.24,.285),vec3(.89,1.02,.99),smoothstep(.27,.74,strand));}`;
export function water(parent,nearProbe,farProbe) {
  const time={value:0},p=[],uv=[],idx=[],start=40;
  let end=-40;while(radius(riverX(end),end)<1)end-=.025;
  for(let i=0;i<=256;i++){
    const z=start+(end-start)*i/256;
    for(let j=0;j<11;j++){
      const t=j/10,edge=smooth(-39,end,z),x=riverX(z)+(t*2-1)*(banks(z)+3.1-2.05*edge);
      const lip=-48*Math.sqrt(1-(x/37)**2);
      p.push(x,waterY(z)+.055,z+(lip-.50-end)*edge);uv.push(t,z);
      if(i<256&&j<10){const k=i*11+j;idx.push(k,k+1,k+11,k+1,k+12,k+11);}
    }
  }
  const riverMat=new T.ShaderMaterial({uniforms:{time,mouth:{value:end},nearProbe:{value:nearProbe},farProbe:{value:farProbe}},side:T.DoubleSide,vertexShader:vertex,fragmentShader:`
    varying vec2 v;varying vec3 w;uniform float time,mouth;uniform samplerCube nearProbe,farProbe;`+hash+crest+`
    float waterHeight(vec2 p){
      return .28*n(p*vec2(2.,5.8)+vec2(.2,time*1.4))+.38*n(p*vec2(.65,1.3)+vec2(time*.14,time*.65))+
        .12*sin(p.y*3.2+sin(p.x*1.7-time*.5)+time*1.6)+.07*sin(7.*p.y+time*2.4);
    }
    void main(){vec2 p=w.xz;float a=waterHeight(p);vec3 N=normalize(vec3((a-waterHeight(p+vec2(.055,0)))*.79,1.,(a-waterHeight(p+vec2(0,.055)))*.79));
      vec3 V=normalize(cameraPosition-w),L=normalize(vec3(-.45,.46,-.78));
      float f=pow(1.-abs(dot(V,N)),3.6);
      float glitter=pow(max(0.,dot(N,normalize(V+L))),510.)*(.17+.83*smoothstep(.36,.71,n(p*21.+vec2(.0,time*2.))));
      float edge=pow(abs(v.x*2.-1.),2.);
      vec3 reflected=reflect(-V,N);
      vec3 env=mix(textureCube(nearProbe,reflected).rgb,textureCube(farProbe,reflected).rgb,smoothstep(13.,-29.,p.y));
      vec3 col=mix(vec3(.004,.029,.038),vec3(.021,.124,.106),edge*.83+.17*a);
      float lagoon=smoothstep(-25.,-37.,p.y);
      float reef=n(p*.83+vec2(a,.0))*.4+n(p*.26)*.6;
      col=mix(col,mix(vec3(.003,.105,.142),vec3(.014,.38,.30),reef),lagoon);
      col=mix(col,min(env,vec3(1.0))*.26+.003,(.18+.65*f)*(1.-.45*lagoon))+vec3(1.05,.85,.60)*glitter;
      col+=vec3(.018,.053,.055)*smoothstep(.49,.72,a)*edge;
      float foam=smoothstep(.52,.75,n(p*vec2(2.,4.)+vec2(.17,time*1.9))*.6+.4*n(p*9.+time*.7));
      float lip=smoothstep(-42.,-45.,v.y);
      col=mix(col,vec3(.50,.73,.70),foam*(.014+edge*.17+lip*.32));
      col=mix(col,crestColor(v.x,v.y-mouth,time),1.-smoothstep(.04,1.6,v.y-mouth));
      gl_FragColor=vec4(col,1.);}`});
  mesh(parent,geometry(p,idx,uv),riverMat);
  const fallsMat=new T.ShaderMaterial({uniforms:{time},side:T.DoubleSide,transparent:true,depthWrite:false,vertexShader:vertex,
    fragmentShader:`varying vec2 v;varying vec3 w; uniform float time;`+hash+crest+`
      void main(){
        float stripe=n(vec2(v.x*89.,v.y*2.8-time*.73))*.65+n(vec2(v.x*31.,v.y*5.-time*1.4))*.35;
        float fleck=n(vec2(v.x*59.,v.y*33.-time*13.));
        float edge=smoothstep(0.,.1,v.x)*smoothstep(1.,.9,v.x),tail=smoothstep(1.,.65,v.y);
        float alpha=edge*tail*(.40+.60*smoothstep(.25,.78,stripe+.10*fleck));
        vec3 c=crestColor(1.-v.x,-v.y*17.,time);
        c=mix(c,vec3(.86,.94,.97),v.y*(.23+.55*fleck));alpha=mix(edge,alpha,smoothstep(0.,.14,v.y));
        gl_FragColor=vec4(c,alpha);}`});
  for(const [cx,cz,dx,dz,width,len] of [[riverX(end),end,0,-1,banks(end)+1.05,19],[34,16,.95,.31,2.0,16],[-34,-17,-.93,-.35,1.3,13],[27,32,.73,.69,1.1,13]]){
    const ps=[],us=[],is=[],top=cz===end?waterY(end)+.055:.88;
    for(let i=0;i<=40;i++)for(let j=0;j<=22;j++){
      const t=i/40,u=j/22,d=.05+2.15*Math.sin(t*Math.PI*.59)+1.1*t,across=(2*u-1)*width*(1+.13*t);
      const x=cx+dx*d+dz*across,lip=cz===end?-48*Math.sqrt(1-(x/37)**2)-.47:cz;
      ps.push(x,top-len*Math.pow(t,1.60)-.18*t*Math.sin(u*44),lip+dz*d-dx*across);
      us.push(u,t);
      if(i<40&&j<22){const k=i*23+j;is.push(k,k+1,k+23,k+1,k+24,k+23);}
    }
    mesh(parent,geometry(ps,is,us),fallsMat);
  }
  const droplets=[],attrs=[],rng=random(8115);
  for(let j=0;j<2100;j++){
    const across=(rng()*2-1)*(banks(end)+1.05),x=riverX(end)+across;
    droplets.push(x,waterY(end)+.03,-48*Math.sqrt(1-(x/37)**2)-.52);
    attrs.push(rng(),rng(),rng(),rng());
  }
  const sprayGeometry=new T.BufferGeometry();sprayGeometry.setAttribute('position',new T.Float32BufferAttribute(droplets,3));
  sprayGeometry.setAttribute('seed',new T.Float32BufferAttribute(attrs,4));
  const sprayMaterial=new T.ShaderMaterial({uniforms:{time},depthWrite:false,transparent:true,
    vertexShader:`attribute vec4 seed;uniform float time;varying float alpha;
      void main(){float age=fract(seed.x+time*(.44+.17*seed.y)),t=age*1.9;vec3 p=position;
      p.x+=(seed.z-.5)*t*1.5;p.y+=t*(.6+seed.w*1.2)-4.5*t*t;p.z-=(1.8+.7*seed.z)*t;
      vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp((9.+21.*seed.w)/max(1.,-mv.z),.65,3.2);alpha=sin(age*3.14159)*(.19+.52*seed.w);}`,
    fragmentShader:'varying float alpha;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(.76,.89,.91,alpha*(1.-smoothstep(.25,1.,r)));}'});
  const spray=new T.Points(sprayGeometry,sprayMaterial);spray.frustumCulled=false;parent.add(spray);
  return t=>{time.value=t;};
}
export function caldera(parent) {
  const rng=random(122),positions=[],colors=[],indices=[];
  const [cx,cz]=craterCenter;
  function channel(startX,startZ,heading,length,width,seed,branch) {
    let x=startX,z=startZ,turn=heading;
    const count=Math.ceil(length*5),first=positions.length/3;
    const forks=[];
    for(let i=0;i<=count;i++) {
      const u=i/count,step=length/count;
      const rock=fb(x*.45+seed,z*.45);
      turn=heading+.59*Math.sin(u*8+seed)+.84*(rock-.5)+.19*Math.sin(u*29+seed);
      const half=width*(1.05-.83*u)*(.51+rock*.94);
      for(let j=-2;j<=2;j++){
        const v=j/2,px=x-Math.sin(turn)*half*v,pz=z+Math.cos(turn)*half*v;
        positions.push(px,height(px,pz)+.10+(1-v*v)*.06,pz);
        const c=Math.abs(j)===2?new T.Color(.27,.031,.009):Math.abs(j)===1?
          new T.Color(1.65,.23,.027):new T.Color(3.2,.98,.15);
        c.multiplyScalar((.76+rock*.65)*(1-.34*u));colors.push(c.r,c.g,c.b);
        if(i<count&&j<2){const k=first+i*5+j+2;indices.push(k,k+1,k+5,k+1,k+6,k+5);}
      }
      if(!branch&&(i===Math.floor(count*.41)||i===Math.floor(count*.68)))
        forks.push([x,z,turn+(i%2?1:-1)*(.64+rng()*.38)]);
      x+=Math.cos(turn)*step;z+=Math.sin(turn)*step;
    }
    for(const [bx,bz,dir] of forks)channel(bx,bz,dir,length*.39,width*.53,seed+3.7,true);
  }
  for(const angle of [-2.82,-1.92,-1.31,-.53,.12,1.0,1.63,2.35]){
    channel(cx+Math.cos(angle)*1.4,cz+Math.sin(angle)*1.4,angle,6.5+rng()*7.1,.28+rng()*.39,rng()*18,false);
  }
  mesh(parent,geometry(positions,indices,null,colors),new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  const vent=mesh(parent,new T.CircleGeometry(1.48,64),new T.MeshBasicMaterial({color:new T.Color(4,1.24,.17)}));
  vent.position.set(cx,height(cx,cz)+1.4,cz);vent.rotation.x=-Math.PI/2;
  const seeds=[],speed=[],offsets=[];
  for(let i=0;i<320;i++){
    const a=rng()*TAU,r=Math.sqrt(rng())*.95;
    offsets.push(cx+Math.cos(a)*r,vent.position.y,cz+Math.sin(a)*r);
    speed.push(Math.cos(a)*(.55+rng()*1.4),3.7+rng()*4,Math.sin(a)*(.55+rng()*1.4));
    seeds.push(rng(),.05+rng()*.14);
  }
  const g=new T.BufferGeometry();
  for(const [name,data,size] of [['position',offsets,3],['speed',speed,3],['seed',seeds,2]])g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  const uniforms={time:{value:0},pixels:{value:1}};
  const embers=new T.Points(g,new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute vec3 speed;attribute vec2 seed;uniform float time,pixels;varying float age;
      void main(){age=fract(seed.x+time*.64);float t=age*1.56;vec3 p=position+speed*t;p.y-=3.8*t*t;
        vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(pixels*seed.y/max(1.,-mv.z),.8,9.);}`,
    fragmentShader:`varying float age;void main(){float r=length(gl_PointCoord-.5)*2.;
      gl_FragColor=vec4(mix(vec3(4.,1.4,.19),vec3(1.4,.12,.015),age),exp(-r*r*3.)*smoothstep(1.,.65,age));}`}));
  parent.add(embers);
  return (t,h)=>{uniforms.time.value=t;uniforms.pixels.value=h;};
}
