import {it,expect} from 'vitest';
import {memberSolid} from '../src/geometry/solid';
import {getProfile} from '../src/profiles/library';
import {detailPresets,buildDetail,findSite} from '../src/geometry/detail';
import {newProject} from '../src/model/defaults';
import {generate} from '../src/geometry/generate';
import {readGrid,translate,offsetExpression} from '../src/ui/studioEdit';
import type {Member} from '../src/model/types';

const d=generate(newProject()),s=findSite(d.members,d.byId.get('PL.L.07')!,'x:F1')!;
it('position stays linked when thickness changes',()=>{
 const source=detailPresets()[2],moved=translate(source,'P1',-35,20);
 const o=moved.ops[0];if(o.k!=='plate')throw Error();
 expect(o.ref.across).toBe('(cs*(wo + P1.t/2)) + 20');
 expect(o.ref.along).toBe('-35');
 const v=buildDetail(s,moved).values;
 o.t='14';const u=buildDetail(s,moved).values;
 expect(Math.abs(u['P1.across']-v['P1.across'])).toBeCloseTo(3);
 expect(offsetExpression('x',0)).toBe('x');
 expect(()=>offsetExpression('x',Infinity)).toThrow();
});
it('existing grid and complex group safeguards',()=>{
 const det=detailPresets()[2],op=det.ops.find(o=>o.k==='holes')!;
 if(op.k!=='holes')throw Error();op.py='70';
 const r=buildDetail(s,det),g=r.plates.get('P1')!;
 expect(readGrid(g,det.ops,r.values).v).toEqual(['1','2','90','20','12','14']);
 op.free='0,10';expect(readGrid(g,det.ops,r.values).locked).toBe(true)
});
const member=(profile:string):Member=>({...s.main,id:'audit',profile,kind:'beam',start:{x:0,y:0,z:0},end:{x:1000,y:0,z:0},anchor:'center',refUp:{x:0,y:0,z:1},startCut:undefined,endCut:undefined,rollDeg:0});
function probe(m:Member){
 const {tris}=memberSolid(m),edges=new Map<string,number[]>();
 let volume=0;
 for(let i=0;i<tris.length;i+=9){
  const [x,y,z,a,b,c,d,e,f]=tris.slice(i,i+9);
  volume+=(x*(b*f-e*c)+y*(c*d-f*a)+z*(a*e-d*b))/6;
  const points=[0,3,6].map(j=>tris.slice(i+j,i+j+3).map(n=>Math.round(n*1e6)).join(','));
  points.forEach((p,j)=>{const q=points[(j+1)%3],k=[p,q].sort().join('/');edges.set(k,[...(edges.get(k)??[]),p<q?1:-1])})
 }
 const bad=[...edges.values()].filter(a=>a.length!==2||a[0]===a[1]).length;
 console.log(JSON.stringify({profile:m.profile,cope:!!m.cope,triangles:tris.length/9,volume,bad}));
 return {bad,V:Math.abs(volume)}
}
for(const name of ['IPE300','HEA200','RHS80x80x4'])it('section extrusion '+name,()=>{
 const outline=getProfile(name).outline;
 const area=(r:typeof outline.outer)=>Math.abs(r.reduce((n,p,i)=>{const q=r[(i+1)%r.length];return n+p.u*q.v-p.v*q.u},0)/2);
 const target=1000*(area(outline.outer)-outline.holes.reduce((n,q)=>n+area(q),0));
 const {bad,V}=probe(member(name));expect(Math.abs(V/target-1)).toBeLessThan(1e-7);expect(bad).toBe(0)
});
it('record topological seam count at a stepped end',()=>{
 const m=member('IPE300'),plain=probe(m),cut=probe({...m,cope:{end:{top:{c:100,d:40}}}});
 expect(cut.V).toBeLessThan(plain.V);expect(cut.V).toBeGreaterThan(0);expect(cut.bad).toBe(0);
});
import {copyPlan} from '../src/ui/studioCopy';
import {reviewStudio} from '../src/ui/studioReview';
it('copy independently, reject shared drilling changes',()=>{
 const p=newProject(),t=detailPresets()[2],key='PL.L.07|x:F1';
 const a=reviewStudio(p,generate(p),[key],t).command.run(p),live=generate(a);
 const plan=copyPlan(a,live,key,'PL.L.07|x:F2',t);
 const b=plan.report.command.run(a);
 expect(b.detailAssign?.[key]).toBe(t.id);expect(b.detailAssign?.['PL.L.07|x:F2']).not.toBe(t.id);
 expect(()=>copyPlan(a,live,key,'PL.L.07|x:F3',t).report.command.run(a)).toThrow()
});
it('orthogonal weld legs follow distinct contacts',()=>{
 const w=buildDetail(s,detailPresets()[2]).conn.welds;
 // 1.151: ריתוך פלטה שטוחה נמדד לפי קווי המגע בפועל (ולא היקף הפלטה); רגלי הפלטה העומדת — כמו קודם
 expect(w.map(x=>x.length)).toEqual([236,136,330]);expect(w[1].from).not.toEqual(w[2].from)
})
