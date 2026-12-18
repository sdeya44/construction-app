import {add,dot,scale,sub,linePlaneT} from '../core/vec';
import type {DetailResult,PlateGeom} from '../geometry/detail';

/** קונטור הפלטה אחרי חיתוך הקצה במישור המארח (`clipHost` ⇒ `startCut`/`endCut` של חבר הפלטה), בקואורדינטות הפלטה. תצוגה בלבד — מחקה את הטלת קודקודי החתך לאורך ציר החבר (כמו ב-`solid.ts`). null = אין חיתוך. */
export function cutOutline(g:PlateGeom,r:DetailResult):[number,number][]|null{
 const m=r.members.find(x=>x.id===g.memberId);
 if(!m||(!m.startCut&&!m.endCut))return null;
 const ax=sub(m.end,m.start),L=Math.hypot(ax.x,ax.y,ax.z);
 if(L<1e-9)return null;
 const d=scale(ax,1/L);
 let changed=false;
 const out=g.poly.map(([x,y]):[number,number]=>{
  const q=add(g.center,add(scale(g.X,x),scale(g.Y,y)));
  const plane=dot(sub(q,m.start),d)<L/2?m.startCut:m.endCut;
  if(!plane)return [x,y];
  const t=linePlaneT(q,d,plane);
  if(t===null||Math.abs(t)<1e-6)return [x,y];
  changed=true;
  const p=add(q,scale(d,t)),v=sub(p,g.center);
  return [dot(v,g.X),dot(v,g.Y)];
 });
 return changed?out:null;
}
