import * as T from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a=0, b=1) => Math.max(a, Math.min(b,x));
export function smooth(a,b,x) {
  const t=clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}
export function random(seed) {
  return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296);
}
const sample=random(2281);
const field=Float32Array.from({length:65536},sample);
export function noise(x,y) {
  const a=Math.floor(x), b=Math.floor(y), u=smooth(0,1,x-a), v=smooth(0,1,y-b);
  const i=(b&255)*256, j=((b+1)&255)*256, l=a&255, r=(a+1)&255;
  return T.MathUtils.lerp(T.MathUtils.lerp(field[i+l],field[i+r],u),T.MathUtils.lerp(field[j+l],field[j+r],u),v);
}
export function fb(x,y) {
  return noise(x,y)*.52+noise(x*2.07+15,y*2.07-31)*.27+noise(x*4.3,y*4.3+85)*.14+noise(x*9.1,y*9.1)*.07;
}
export const vec=(x,y,z)=>new T.Vector3(x,y,z);
export const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.83,...extra});
export function mesh(parent,geometry,material) {
  const m=new T.Mesh(geometry,material);
  parent.add(m); return m;
}
export function ellipsoid(parent,material,x,y,z,a,b,c,detail=32) {
  const m=mesh(parent,new T.SphereGeometry(1,detail,Math.max(12,detail/2)),material);
  m.position.set(x,y,z); m.scale.set(a,b,c); return m;
}
export function geometry(positions,indices,uvs,colors) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  if(uvs) g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  if(colors) g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  if(indices) g.setIndex(indices);
  g.computeVertexNormals(); return g;
}
export function strand(parent,points,radius,material,segments=32,sides=6) {
  const curve=new T.CatmullRomCurve3(points.map(p=>vec(...p)));
  return mesh(parent,new T.TubeGeometry(curve,segments,radius,sides,false),material);
}
export function canvasTexture(canvas) {
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace; texture.anisotropy=8;
  return texture;
}
export function batch(parent,g,m,entries) {
  if(!entries.length)return;
  const inst=new T.InstancedMesh(g,m,entries.length), o=new T.Object3D();
  entries.forEach(([x,y,z,sx,sy,sz,ry,color,rz=0,rx=0],i)=>{
    o.position.set(x,y,z); o.rotation.set(rx,ry,rz,'YXZ'); o.scale.set(sx,sy,sz); o.updateMatrix();
    inst.setMatrixAt(i,o.matrix); if(color) inst.setColorAt(i,new T.Color(color));
  });
  inst.computeBoundingSphere(); parent.add(inst); return inst;
}
