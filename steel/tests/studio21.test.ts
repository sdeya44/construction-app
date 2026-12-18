import {it,expect} from 'vitest';
import {generate} from '../src/geometry/generate';
import {newProject} from '../src/model/defaults';
import {detailPresets,findSite,buildDetail} from '../src/geometry/detail';
import {faceList,pickFace,resolveDimensions} from '../src/geometry/studioFaces';
import {reviewStudio} from '../src/ui/studioReview';
import {pattern} from '../src/geometry/studioPattern';
import {migrate} from '../src/model/migrate';
const p=newProject(),d=generate(p),s=findSite(d.members,d.byId.get('PL.L.07')!,'x:F1')!;
const m=d.byId.get('F1.COL.L')!,f=faceList(m,s.P)[0];
function make(){
 const t=detailPresets()[2];
 t.ops.push({k:'plate',id:'P8',ref:{on:'member:'+m.id,face:f.key,along:'-650',across:'0'},shape:'rect',mode:'flat',w:'80',h:'120',off:'0',t:'10',spin:'0',ch:'0',corners:[false,false,false,false]},{k:'weld',id:'W8',part:'P8',a:'5',site:false});
 return t
}
it('face identity and picking',()=>{
 expect(pickFace(m,s.P,f.frame.base,f.frame.n)?.key).toBe(f.key);
 expect(faceList({...m,profile:'HEA300'},s.P).some(x=>x.key===f.key)).toBe(true);
 expect(faceList({...m,profile:'IPE200'},s.P).some(x=>x.key===f.key)).toBe(false)
});
it('third participant survives serialization and regeneration',()=>{
 const r=reviewStudio(p,d,[s.key],make());
 expect(r.blockers).toEqual([]);
 const saved=migrate(JSON.parse(JSON.stringify(r.command.run(p))));
 const conn=generate(saved).connections.find(c=>c.custom?.site===s.key)!;
 expect(conn.members).toContain(m.id);expect(conn.welds.some(w=>JSON.stringify(w).includes(m.id))).toBe(true);
});
it.each(['bad face','missing member'])('preserves native connection on %s',what=>{
 const t=make(),o=t.ops.find(o=>o.id==='P8')!;
 if(o.k==='plate'){if(what==='bad face')o.ref.face='skin:invalid';else o.ref.on='member:gone'}
 const r=reviewStudio(p,d,[s.key],t);
 expect(r.blockers.length).toBeGreaterThan(0);expect(r.projected.connById.has('C.PC.PL.L.07.F1')).toBe(true)
});
it('rejects shared absolute anchors',()=>expect(reviewStudio(p,d,[s.key,'PL.L.07|x:F2'],make()).blockers.join()).toContain('שיוך נפרד'));
it('deep dependencies and cycle',()=>{
 const t=make(),errors={},values:Record<string,number>={};
 t.vars=['a1','a2','a3','a4','a5'].map((name,i)=>({name,expr:i===4?'P8.w':'a'+(i+2)+' + 1',note:''}));
 resolveDimensions(t,values,{},errors);expect(values.a1).toBe(84);
 t.vars[4].expr='a1';resolveDimensions(t,{}, {},errors);expect(JSON.stringify(errors)).toContain('מעגלי')
});
it('parametric bolt grid on actual column',()=>{
 const t=make(),build=()=>buildDetail(s,t,{others:[m]}),g=build().plates.get('P8')!;
 for(const v of [[4,4,35,30,12,14],[2,2,5,25,12,14],[1,1,15,15,14,12]])expect(pattern(g,v,'H8','B8').error).toBeTruthy();
 const grid=pattern(g,[1,2,25,25,12,14],'H8','B8');expect(grid.py).toBe(70);
 t.ops.push(...grid.ops!);
 expect(build().conn.bolts.filter(b=>b.holesIn.includes(m.id))).toHaveLength(2);
 const op=t.ops.find(o=>o.id==='P8')!;if(op.k==='plate')op.h='150';
 expect(build().values['H8.py']).toBe(100)
 if(op.k==='plate')op.h='40';expect(build().errors.H8).toBeTruthy();
});
import {horizontalBrace} from '../src/geometry/studioBrace';
import {presetFits} from '../src/geometry/detail';
it.each([0,500,-500])('horizontal fin and tongue at lateral offset %i',y=>{
 const main={...m,id:'B.TEST',kind:'brace' as const,profile:'RHS80x80x4',start:{x:110,y:0,z:3000},end:{x:2000,y,z:3000},refUp:{x:0,y:0,z:1},rollDeg:0,anchor:'center' as const,startCut:undefined,endCut:undefined};
 const site=findSite([main,m],main,'start')!,recipe=horizontalBrace();
 expect(presetFits(recipe,site)).toBe(true);expect(presetFits(recipe,s)).toBe(false);
 const r=buildDetail(site,recipe);
 expect(r.errors).toEqual({});expect(r.issues.filter(i=>i.severity==='error')).toEqual([]);
 expect(r.conn.slots).toHaveLength(1);expect(r.conn.welds).toHaveLength(2);expect(r.conn.bolts).toHaveLength(2);
 for(const bolt of r.conn.bolts)expect(bolt.holesIn).toHaveLength(2);
 const lower=r.plates.get('F1')!,upper=r.plates.get('T1')!;
 expect(lower.Z.z).toBeCloseTo(1);expect(upper.Z.z).toBeCloseTo(1);
 expect(lower.center.z+lower.t/2).toBeCloseTo(upper.center.z-upper.t/2)
});
import {blankDetail,stiffenerPlacement} from '../src/geometry/detail';
import {cutLength} from '../src/geometry/solid';
it.each(['start','end'] as const)('cope and stiffener preview persists in sandbox, wrong host is blocked at %s',end=>{
 const site=findSite(d.members,d.byId.get('F1.RAF.L')!,end)!,pl=stiffenerPlacement(site,true)!;
 const t=blankDetail();
 t.ops=[{k:'cope',id:'K1',topC:'100',topD:'40',botC:'',botD:'',r:'0'},{k:'plate',id:'P1',ref:pl.ref,mode:'stand',spin:pl.spin,off:pl.off,shape:'stiff',w:'1',h:'1',t:'10',ch:'0',corners:[false,false,false,false],stiff:{inset:'2',gap:'0',clipWeb:'12',clipTip:'0'}}];
 const r=reviewStudio(p,d,[site.key],t),member=r.projected.byId.get(site.main.id)!;
 expect(member.cope?.[end]?.top).toBeTruthy();
 expect(r.projected.members.some(x=>x.id.endsWith('.P1')&&x.contour&&x.id.includes(site.main.id))).toBe(true);
 expect(Number.isFinite(cutLength(member).max)).toBe(true);
 expect(r.blockers.join()).toContain('המשתתפים אינם תואמים');
 expect(()=>r.command.run(p)).toThrow()
});
