import { useEffect, useMemo, useState } from 'react';
import { add, scale as mul, dot, sub, type Vec3 } from '../core/vec';
import type { DetailResult } from '../geometry/detail';
import { memberSolid } from '../geometry/solid';
import type { Member } from '../model/types';

type Pair = [number, number];
type Axis = 'w'|'h'|'t';
type Props = { extra:Member[]; result: DetailResult; selected: string|null; select: (id: string)=>void; resize:(id:string, field:Axis, value:number, original:number)=>void };
export function shiftedDimension(expr:string, old:number, next:number) {
  if (!Number.isFinite(next)||next<=0||!Number.isFinite(old)) throw Error('נדרשת מידה חיובית');
  const delta=Math.round((next-old)*1000)/1000;
  if (!delta) return expr;
  return /^\d+(\.\d+)?$/.test(expr.trim())?String(next):'('+expr+')'+(delta>0?' + ':' - ')+Math.abs(delta);
}
function lines(m:Member, origin:Vec3) {
  const raw=memberSolid(m).edges, pts:Vec3[]=[];
  for(let i=0;i<raw.length;i+=3) pts.push(sub({x:raw[i],y:raw[i+1],z:raw[i+2]},origin));
  return pts;
}
export function StudioViews({extra,result:r,selected,select,resize}:Props){
 const s=r.site;
 const [edit,setEdit]=useState<{id:string;field:Axis;old:number}|null>(null);
 const [full,expand]=useState<number|null>(null);
 useEffect(()=>{
   if(full===null)return;
   const exit=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();if(edit)setEdit(null);else expand(null)}};
   window.addEventListener('keydown',exit,true);return ()=>window.removeEventListener('keydown',exit,true)
 },[full,edit]);
 const [zoom,setZoom]=useState(1);
 const [solo,setSolo]=useState(false);
 const rows=useMemo(()=>{
  const plateIds=new Map([...r.plates].map(([id,p])=>[p.memberId,id]));
  return [r.main,...(s.host?[s.host]:[]),...extra,...r.members].map(m=>{
    const op=plateIds.get(m.id);
    try{return {id:m.id,op,pts:lines(m,s.P),kind:op?'plate':m.kind==='bolt'?'bolt':m.id===s.main.id?'main':'other'}}
    catch{return {id:m.id,op,pts:[],kind:'error'}}
  });
 },[r,s,extra]);
 const g=selected?r.plates.get(selected):undefined;
 const size=Math.max(180,s.mh*0.85,...[...r.plates.values()].map(p=>Math.hypot(...Object.values(sub(p.center,s.P)))+Math.hypot(p.w,p.h,p.t)/2));
 const center=g?sub(g.center,s.P):s.cross?mul(s.u,s.mh/2):{x:0,y:0,z:0};
 const scale=81*zoom/(g?Math.max(g.w,g.h,g.t)*(solo?.49:.74):size*.8);
 const planes:[string,Vec3,Vec3][]=[['חזית',s.a,s.u],['צד',s.w,s.u],['מבט קצה',s.a,s.w]];
 return <>{planes.map(([name,x,y],index)=>{
 const project=(p:Vec3):Pair=>[dot(sub(p,center),x)*scale,-dot(sub(p,center),y)*scale];
 const shapes=rows.filter(row=>!solo||!g||row.op===selected).map(row=>{
 let path='';
 for(let i=0;i<row.pts.length-1;i+=2){
 const [a,b]=project(row.pts[i]),[c,d]=project(row.pts[i+1]);
 if(Math.max(a,c)<-190||Math.min(a,c)>190||Math.max(b,d)<-120||Math.min(b,d)>120)continue;
 path+='M'+a.toFixed(2)+' '+b.toFixed(2)+'L'+c.toFixed(2)+' '+d.toFixed(2);
 }
 const geom=row.op?r.plates.get(row.op):null;
 return <g key={row.id} className={'sv-'+row.kind+(row.op===selected?' sv-selected':'')} onClick={()=>row.op&&select(row.op)}>
 {geom&&<polygon points={geom.poly.map(([a,b])=>project(sub(add(add(geom.center,mul(geom.X,a)),mul(geom.Y,b)),s.P)).join(',')).join(' ')} fill={geom.poly.length===3?'#25bca8':'#ff9e3d'} fillOpacity=".74" stroke="none"/>}
 <path d={path}/>{row.op&&<path d={path} stroke="transparent" strokeWidth="9" style={{cursor:'pointer'}}><title>{row.op}</title></path>}</g>
 });
 return <section key={name} className={full===index?"sv-sheet full31":"sv-sheet"} data-testid={'cs-view-'+index}>
 <b>{name} · מקומי</b><button className="expand31" data-testid={'expand31-'+index} onClick={()=>expand(full===index?null:index)}>{full===index?'חזרה לארבעה מבטים':'⤢ הגדלה'}</button>
 <svg viewBox="-170 -110 340 220" role="img" aria-label={name}>
 <path d="M-180 0H180 M0 -120V120" stroke="#c4d4df" strokeDasharray="5 4"/>
 {shapes}
 {g&&r.conn.bolts.filter(b=>b.holesIn.includes(g.memberId)).map(b=>{
  const cos=dot(b.axis,g.Z);
  if(Math.abs(cos)<1e-6)return null;
  const p=add(b.p,mul(b.axis,dot(sub(g.center,b.p),g.Z)/cos));
  const [u,v]=project(sub(p,s.P));
  const faceOn=Math.abs(dot(b.axis,x))+Math.abs(dot(b.axis,y))<1e-4;
  const radius=b.hole*scale/2,span=Math.max(3,radius+2);
  return <g key={b.id} data-testid="cs-hole" stroke="#a4540c" strokeWidth=".8" pointerEvents="none">
   {faceOn&&<circle cx={u} cy={v} r={radius}/>}
   <path d={'M'+(u-span)+' '+v+'h'+(2*span)+'M'+u+' '+(v-span)+'v'+2*span}/>
  </g>
 })}
 </svg>
 {(index===0||full===index)&&<div className="sv-controls magnify31"><button title="הגדלה" onClick={()=>setZoom(Math.min(5,zoom*1.3))}>＋</button><button title="איפוס" onClick={()=>{setZoom(1);setSolo(false)}}>איפוס</button><button title="הקטנה" onClick={()=>setZoom(Math.max(.2,zoom/1.3))}>−</button></div>}
 {index===1&&<div className="sv-controls"><button disabled={!g} onClick={()=>setSolo(!solo)}>{solo&&g?'הצג הכול':'בידוד פלטה'}</button></div>}
 {(index===2||full===index)&&<div className="sv-measures">{g&&selected?(['w','h','t'] as const).map(field=>{
 const label={w:'רוחב',h:'גובה',t:'עובי'}[field];
 return edit?.field===field&&edit.id===selected?<form key={field} onSubmit={e=>{e.preventDefault();const n=Number(new FormData(e.currentTarget).get('size'));if(n>0&&Number.isFinite(n)){resize(selected,field,n,edit.old);setEdit(null)}}}>
 <input type="number" name="size" aria-label={label} min=".001" step=".001" required autoFocus onFocus={e=>e.target.select()} defaultValue={+g[field].toFixed(3)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setEdit(null)}}}/><button>✓</button></form>:
 <button key={field} data-testid={'cs-size-'+field} onClick={()=>setEdit({field,id:selected,old:g[field]})}>{label} {+g[field].toFixed(2)}</button>
 }):'בחרו פלטה לעריכת מידות במ״מ'}</div>}
 {index===2&&rows.some(row=>row.kind==='error')&&<strong>חלק מהגופים חסרים בהיטל</strong>}
 </section>
 })}</>
}
