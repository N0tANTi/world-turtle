import * as T from 'three';
import {frameCamera,route} from './flight.js';

export const valleyScale=new T.Vector3(.86,.75,.73);
export const valleyLift=1.5;
function exitKey(t,roll){
  const c=new T.PerspectiveCamera();frameCamera(c,t);
  const aim=c.getWorldDirection(new T.Vector3()).multiplyScalar(10.8).add(c.position);
  const transform=p=>{p.multiply(valleyScale);p.y+=valleyLift;return p.toArray();};
  return [t,transform(c.position),transform(aim),[c.fov,roll]];
}
const keys=[
  exitKey(2.99,.012),exitKey(3.16,.035),
  [3.60,[12.1,8.1,-29.6],[9,4,-40],[68,-.045]],
  [4.13,[17.1,8.0,-37.3],[7,3.3,-52],[64,-.07]],
  [4.65,[19.0,12.5,-46.5],[4.2,4.7,-69],[58,-.03]],
  [5.30,[9.5,27.5,-58.5],[1.6,4.3,-78],[55,.012]],
  [5.82,[3.8,37,-60],[0,5,-80],[52,.014]],
  [6.32,[5.5,44,-55],[0,4,-78],[53,.014]],
  [6.92,[25,65,-54],[0,1,-62],[55,.026]],
  [7.56,[52,100,-38],[0,-2,-37],[57,.05]],
  [8.30,[76,146,5],[0,-4,-16],[51,.075]],
  [9.14,[85,185,46],[0,-7,-3],[43,.12]],
  [9.70,[87,200,58],[0,-12,4],[41,.15]],
  [10,[87,202,60],[0,-12,5],[41,.15]]
];
export function bellyCamera(camera,t){
  if(t<=3.16){
    frameCamera(camera,t);
    const forward=camera.getWorldDirection(new T.Vector3()).multiply(valleyScale);
    const up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion).multiply(valleyScale);
    camera.position.multiply(valleyScale);camera.position.y+=valleyLift;
    camera.up.copy(up).normalize();camera.lookAt(camera.position.clone().add(forward));
  }else{
    camera.position.fromArray(route(keys,t,1));camera.up.set(0,1,0);camera.lookAt(...route(keys,t,2));
    const [fov,roll]=route(keys,t,3);camera.rotateZ(roll);camera.fov=fov;camera.updateProjectionMatrix();
  }
}
