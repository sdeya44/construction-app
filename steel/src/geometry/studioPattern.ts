import {solve2d,type Constraint} from '../connector/stages/solver2d';
import type {PlateGeom} from './detail';
import type {DetailOp} from '../model/types';
export function pattern(g:Pick<PlateGeom,'w'|'h'|'poly'|'id'>,v:number[],hid:string,bid:string){
 const [cols,rows,x,y,d,d0]=v;
 if(v.length!==6||!v.every(n=>Number.isFinite(n)&&n>0)||![rows,cols].every(n=>Number.isInteger(n)&&n<=6)||d0<=d)return {error:'נדרשים ערכים חיוביים, עד 6 שורות ועמודות וחור גדול מהבורג'};
 const dx=cols===1?0:g.w-2*x,dy=rows===1?0:g.h-2*y;
 if(cols>1&&dx/(cols-1)<=d0||rows>1&&dy/(rows-1)<=d0)return {error:'אין מקום למערך ללא חפיפת חורים'};
 const pts=[{id:'O',x:-dx/2,y:-dy/2}];
 const c:Constraint[]=[{k:'fix',p:'O',x:-dx/2,y:-dy/2}];
 if(dx){pts.push({id:'X',x:dx/2,y:-dy/2});c.push({k:'horiz',a:'O',b:'X'},{k:'dist',a:'O',b:'X',d:dx})}
 if(dy){pts.push({id:'Y',x:-dx/2,y:dy/2});c.push({k:'vert',a:'O',b:'Y'},{k:'dist',a:'O',b:'Y',d:dy})}
 const r=solve2d(pts,c);
 if(!r.ok||r.value.status!=='ok')return {error:'לא ניתן לפתור את אילוצי המערך'};
 const {O,X,Y}=r.value.points;
 const px=X?(X[0]-O[0])/(cols-1):0,py=Y?(Y[1]-O[1])/(rows-1):0;
 const centers=Array.from({length:rows*cols},(_,i)=>[O[0]+(i%cols)*px,O[1]+Math.floor(i/cols)*py]);
 for(const [a,b] of centers){
  let inside=false,min=Infinity;
  g.poly.forEach(([u,w],i)=>{
   const [j,k]=g.poly[(i+1)%g.poly.length],l=j-u,m=k-w;
   if((w>b)!==(k>b)&&a<u+l*(b-w)/m)inside=!inside;
   const t=Math.min(1,Math.max(0,((a-u)*l+(b-w)*m)/(l*l+m*m||1)));
   min=Math.min(min,Math.hypot(a-u-t*l,b-w-t*m));
  });
  if(!inside||min<=d0/2)return {error:'חור נוגע בגבול הפלטה או חורג ממנו'};
 }
 const ops:DetailOp[]=[
 {k:'holes',symmetricGrid:true,id:hid,ref:{on:g.id,face:'z+',along:'0',across:'0'},rows:String(rows),cols:String(cols),px:cols===1?'0':'('+g.id+'.w - 2 * '+x+') / '+(cols-1),py:rows===1?'0':'('+g.id+'.h - 2 * '+y+') / '+(rows-1),d0:String(d0)},
 {k:'bolts',id:bid,holes:hid,d:String(d),grade:'8.8',site:true}];
 return {ops,centers,px,py};
}
