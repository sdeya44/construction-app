import {add,sub,scale,dot,cross,len,norm,type Vec3} from '../core/vec';
import type {CustomDetail,Member} from '../model/types';
import {localFrame} from './frame';
import {memberSolid} from './solid';
import {getProfile} from '../profiles/library';
import type {Frame} from './detail';
import {lex,tryExpr,type Vars} from '../core/expr';

export const structural=(m:Member)=>['column','beam','rafter','brace','girt','purlin'].includes(m.kind);
export function nearby(m:Member,p:Vec3){
 const d=sub(m.end,m.start),t=dot(sub(p,m.start),d)/Math.max(dot(d,d),1e-8);
 return len(sub(p,add(m.start,scale(d,Math.max(0,Math.min(1,t))))))<900
}
export function faceList(m:Member,p:Vec3){
 if(!structural(m)||m.contour)return [];
 const f=localFrame(m),solid=memberSolid(m.cope?{...m,cope:undefined}:m),ring=solid.startRing, family=getProfile(m.profile).family;
 const proj=(pt:Vec3)=>add(pt,scale(f.ex,dot(sub(p,pt),f.ex)));
 const points=ring.map(proj);
 const dir=points.reduce((v,q,i)=>v+dot(cross(sub(q,m.start),sub(points[(i+1)%points.length],m.start)),f.ex),0)>0?1:-1;
 return points.flatMap((pt,i)=>{
 const end=points[(i+1)%points.length],d=sub(end,pt),width=len(d);
 if(width<2)return [];
 const n=scale(norm(cross(d,f.ex)),dir),e2=cross(n,f.ex),base=scale(add(pt,end),.5);
 const uv=[dot(n,f.u),dot(n,f.v)];
 const side=Math.abs(uv[0])>.999?(uv[0]>0?'צד +':'צד −'):Math.abs(uv[1])>.999?(uv[1]>0?'עליון':'תחתון'):'משופע';
 const frame:Frame={base,n,e1:f.ex,e2,hand:1};
 const key=['skin',family,points.length,i,...uv.map(v=>Math.round(v*1000))].join(':');
 return [{key,frame,width,label:side+' · פאה '+(i+1)+' · '+Number(width.toFixed(1))+' מ״מ'}]
 })
}
export function pickFace(m:Member,origin:Vec3,point:Vec3,normal:Vec3){
 return faceList(m,origin).find(({frame:f,width})=>dot(normal,f.n)>.999&&Math.abs(dot(sub(point,f.base),f.n))<.1&&Math.abs(dot(sub(point,f.base),f.e2))<=width/2+.1)
}
export function externalIds(d:CustomDetail){
 return [...new Set(d.ops.flatMap(op=>{
 const keys=['ref' in op?op.ref.on:'',op.k==='weld'?op.to??'':''];
 return keys.filter(x=>x.startsWith('member:')).map(x=>x.slice(7))
 }))];
}
// Compute dependent dimensions before resolving geometry, without relying on array order.
export function resolveDimensions(det:CustomDetail,vars:Vars,overrides:Vars,errors:Record<string,string>){
 const expr=new Map<string,string>(),source=new Map<string,string>();
 for(const v of det.vars){
  if(Object.hasOwn(overrides,v.name)){vars[v.name]=overrides[v.name];continue}
  expr.set(v.name,v.expr);source.set(v.name,'var.'+v.name)
 }
 for(const op of det.ops)if(op.k==='plate'||op.k==='endplate')for(const field of ['w','h','t'] as const){
  const name=op.id+'.'+field;
  expr.set(name,op.k==='plate'&&op.shape==='round'&&field==='h'?op.id+'.w':op[field]);source.set(name,name);
 }
 const seen=new Set<string>(),stack:string[]=[];
 function visit(key:string){
  if(seen.has(key)||!expr.has(key))return;
  if(stack.includes(key)){const loop=stack.slice(stack.indexOf(key));for(const k of loop)errors[source.get(k)!]='קשר מעגלי · '+loop.concat(key).join(' ← ');return}
  stack.push(key);const formula=expr.get(key)!;
  try{for(const token of lex(String(formula)))if(token.k==='id')visit(token.v)}catch{/* tryExpr reports invalid expressions */}
  stack.pop();seen.add(key);
  const r=tryExpr(formula,vars,0);
  if(!r.err)vars[key]=r.v;
  else if(source.get(key)?.startsWith('var.')){errors[source.get(key)!]??=r.err;vars[key]=0}
 }
 for(const key of expr.keys())visit(key);
}
