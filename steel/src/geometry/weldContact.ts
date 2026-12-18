import type {PlateGeom} from './detail';
import {dot,add,scale,sub,len,type Vec3} from '../core/vec';

// A full straight edge on a broad face of a convex rectangular plate.
// No inference for partial overlaps, trimmed targets or several candidates.
export function plateEdgeContact(source:PlateGeom,target:PlateGeom){
 if(target.poly.length!==4||!target.poly.every(([u,v])=>Math.abs(Math.abs(u)-target.w/2)<1e-6&&Math.abs(Math.abs(v)-target.h/2)<1e-6))return null;
 const tol=.001;
 const face=(p:Vec3)=>{
  const v=sub(p,target.center),z=dot(v,target.Z);
  if(Math.abs(dot(v,target.X))>target.w/2+tol||Math.abs(dot(v,target.Y))>target.h/2+tol||Math.abs(Math.abs(z)-target.t/2)>tol)return 0;
  return Math.sign(z)
 };
 const points=source.poly.map(([x,y])=>add(source.center,add(scale(source.X,x),scale(source.Y,y))));
 const found=points.flatMap((p,i)=>{
  const q=points[(i+1)%points.length],side=face(p);
  if(!side||side!==face(q)||len(sub(p,q))<tol)return [];
  for(const a of [p,q])for(const sign of [-1,1])if(face(add(a,scale(source.Z,sign*source.t/2)))!==side)return [];
  return [{from:p,to:q,length:len(sub(p,q))}]
 });
 return found.length===1?found[0]:null
}
