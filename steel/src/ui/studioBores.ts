import * as T from 'three';
import {dot,sub,add,scale} from '../core/vec';
import type {PlateGeom,DetailResult} from '../geometry/detail';

export function plateHoles(g:PlateGeom,r:DetailResult){
 const records=[
 ...r.conn.bolts.filter(b=>b.holesIn.includes(g.memberId)).map(b=>({id:b.id,p:b.p,axis:b.axis,d:b.hole,slot:b.slots?.[g.memberId]})),
 ...(r.conn.holes??[]).filter(b=>b.memberId===g.memberId)];
 return records.map(b=>{
   const cos=dot(b.axis,g.Z);
   if(Math.abs(cos)<.999999||b.slot||!(b.d>0))return null;
   const p=sub(add(b.p,scale(b.axis,dot(sub(g.center,b.p),g.Z)/cos)),g.center);
   return {id:b.id,x:dot(p,g.X),y:dot(p,g.Y),r:b.d/2};
 });
}

// A separate mesh only for the render pass. Local axes are the same as the dimension editor.
export function piercedPlate(g:PlateGeom,r:DetailResult){
 const holes=plateHoles(g,r);
 if(!holes.length)return null;
 const ring=g.poly.map(([x,y])=>new T.Vector2(x,y));
 const shape=new T.Shape(ring);
 const seen:{x:number;y:number;r:number}[]=[];
 for(const hole of holes){
   if(!hole)throw Error('unsupported bore');
   const {x,y,r}=hole;
   let inside=false;
   for(let i=0;i<ring.length;i++){
     const a=ring[i],b=ring[(i+1)%ring.length],edge=b.clone().sub(a);
     const w=new T.Vector2(x,y).sub(a);
     if((a.y>y)!==(b.y>y)&&x<a.x+edge.x*(y-a.y)/edge.y)inside=!inside;
     const h=T.MathUtils.clamp(edge.dot(w)/(edge.lengthSq()||1),0,1);
     if(w.addScaledVector(edge,-h).length()<=r+.001)throw Error('edge');
   }
   if(!inside||seen.some(c=>Math.hypot(x-c.x,y-c.y)<=c.r+r+.001))throw Error('overlap or outside');
   const path=new T.Path();path.absarc(x,y,r,0,Math.PI*2,true);shape.holes.push(path);seen.push(hole)
 }
 const geo=new T.ExtrudeGeometry(shape,{depth:g.t,bevelEnabled:false,steps:1,curveSegments:24});
 const axis=(v:PlateGeom['X'])=>new T.Vector3().copy(v);
 const mat=new T.Matrix4().makeBasis(axis(g.X),axis(g.Y),axis(g.Z)).setPosition(axis(g.center));
 geo.translate(0,0,-g.t/2).applyMatrix4(mat);
 const edges=new T.EdgesGeometry(geo,12);
 const tris=geo.getAttribute('position').array,outline=edges.getAttribute('position').array;
 geo.dispose();edges.dispose();
 return {tris,edges:outline}
}
