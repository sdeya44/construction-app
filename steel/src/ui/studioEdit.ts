import type {CustomDetail,DetailOp} from '../model/types';
import type {PlateGeom} from '../geometry/detail';

export function offsetExpression(expr:string,mm:number){
 if(!Number.isFinite(mm))throw Error('היסט לא תקין');
 const n=Math.round(mm*1000)/1000;
 if(!n)return expr;
 if(/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(expr.trim()))return String(Math.round((Number(expr)+n)*1000)/1000);
 return '('+expr+')'+(n>0?' + ':' - ')+Math.abs(n)
}

export function translate(d:CustomDetail,id:string,u:number,v:number):CustomDetail{
 return {...d,ops:d.ops.map(o=>o.id===id&&'ref'in o?{...o,ref:{...o.ref,along:offsetExpression(o.ref.along,u),across:offsetExpression(o.ref.across,v)}}:o)}
}

export function readGrid(g:PlateGeom,ops:DetailOp[],values:Record<string,number>){
 const groups=ops.filter(o=>o.k==='holes'&&o.ref.on===g.id);
 const old=groups[0],links=old?ops.filter(o=>'holes'in o&&o.holes===old.id):[];
 const bolt=links[0];
 const fallback=['1','2','25','25','12','14'];
 if(!old)return {v:fallback,locked:false};
 if(groups.length!==1||old.k!=='holes'||links.length!==1||bolt?.k!=='bolts'||bolt.anchor||old.ring||old.removed?.trim()||old.free?.trim()||old.rot&&old.rot!=='0'||old.ref.face!=='z+'||old.ref.along!=='0'||old.ref.across!=='0')return {v:fallback,locked:true};
 const val=(prop:string)=>values[old.id+'.'+prop];
 const cols=val('cols'),rows=val('rows');
 const a=[cols,rows,cols===1?g.w/2:(g.w-(cols-1)*val('px'))/2,rows===1?g.h/2:(g.h-(rows-1)*val('py'))/2,values[bolt.id+'.d'],val('d0')];
 return {v:a.map(x=>String(Math.round(x*1e6)/1e6)),locked:!a.every(Number.isFinite)}
}
export function mergeGrid(items:DetailOp[],ops:DetailOp[],orig:string[],next:string[]){
 return items.map(item=>{
  const o=ops.find(x=>x.id===item.id);
  if(o?.k==='holes'&&item.k==='holes'){
   const x=orig[0]!==next[0]||orig[2]!==next[2],y=orig[1]!==next[1]||orig[3]!==next[3];
   return {...o,symmetricGrid:true,cols:orig[0]===next[0]?o.cols:item.cols,rows:orig[1]===next[1]?o.rows:item.rows,px:x?item.px:o.px,py:y?item.py:o.py,d0:orig[5]===next[5]?o.d0:item.d0}
  }
  if(o?.k==='bolts'&&item.k==='bolts')return {...o,d:orig[4]===next[4]?o.d:item.d};
  return item
 })
}
