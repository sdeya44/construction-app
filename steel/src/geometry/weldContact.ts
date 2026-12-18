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

/**
 * קו המגע בין פלטה שטוחה לבין קצה האלמנט (טבעת החתך החיצונית שלו): סכום האורכים של קטעי המתאר
 * שנמצאים על הפנים הרחבה של הפלטה ובתוך המצולע שלה. null = אין מגע ברור (הטבעת לא שטוחה על הפלטה,
 * הפלטה קעורה, או שאין חפיפה) — והקורא נשאר עם ההיקף הישן.
 */
export function capContact(g:PlateGeom,ring:readonly Vec3[]){
 if(ring.length<3||g.poly.length<3)return null;
 const tolZ=1.5;
 const P=ring.map(p=>{const v=sub(p,g.center);return {z:dot(v,g.Z),x:dot(v,g.X),y:dot(v,g.Y)}});
 if(!P.every(p=>Math.abs(Math.abs(p.z)-g.t/2)<tolZ))return null;
 const poly=g.poly;let sgn=0;
 for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],c=poly[(i+2)%poly.length];const cr=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(Math.abs(cr)<1e-9)continue;const s=Math.sign(cr);if(!sgn)sgn=s;else if(s!==sgn)return null}
 if(!sgn)return null;
 let total=0;
 for(let i=0;i<P.length;i++){
  const p=P[i],q=P[(i+1)%P.length];let t0=0,t1=1;const dx=q.x-p.x,dy=q.y-p.y;
  for(let k=0;k<poly.length&&t1>t0;k++){
   const a=poly[k],b=poly[(k+1)%poly.length],ex=b[0]-a[0],ey=b[1]-a[1];
   const n0=sgn*(ex*(p.y-a[1])-ey*(p.x-a[0])),dn=sgn*(ex*dy-ey*dx);
   if(Math.abs(dn)<1e-12){if(n0<-1e-6){t1=t0-1}continue}
   const t=-n0/dn;
   if(dn>0)t0=Math.max(t0,t);else t1=Math.min(t1,t)
  }
  if(t1>t0)total+=(t1-t0)*Math.hypot(dx,dy)
 }
 return total>1?total:null
}
