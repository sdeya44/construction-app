import {expect,it} from 'vitest';
import {newProject} from '../src/model/defaults';
import {generate} from '../src/geometry/generate';
import {detailPresets} from '../src/geometry/detail';
import {reviewStudio} from '../src/ui/studioReview';
import {shiftedDimension} from '../src/ui/StudioViews';
const p=newProject(),base=generate(p),presets=detailPresets();
it('leaves live project intact and replaces one cleat',()=>{
 const old=JSON.stringify(p),r=reviewStudio(p,base,['PL.L.07|x:F1'],presets[2]);
 expect(r.removed.map(c=>c.id)).toEqual(['C.PC.PL.L.07.F1']);
 expect(r.blockers).toEqual([]);expect(JSON.stringify(p)).toBe(old);
 expect(r.command.run(p).detailAssign?.['PL.L.07|x:F1']).toBe(presets[2].id);
 expect(()=>r.command.run({...p})).toThrow();
});
it('detects a change to a shared splice hole',()=>{
 const r=reviewStudio(p,base,['PL.L.07|x:F3'],presets[2]);
 expect(r.blockers.length).toBeGreaterThan(0);expect(()=>r.command.run(p)).toThrow()
});
it('prevents a missing target from applying the rest of a group',()=>{
 const r=reviewStudio(p,base,['PL.L.07|x:F1','missing|end'],presets[2]);
 expect(()=>r.command.run(p)).toThrow()
});
it('flags incorrect eave participants',()=>{
 const r=reviewStudio(p,base,['F1.RAF.L|start'],presets[1]);
 expect(r.blockers.length).toBeGreaterThan(0)
});
it('keeps an editable link to the profile',()=>{
 expect(shiftedDimension('mh + 20',320,330)).toBe('(mh + 20) + 10');
 expect(shiftedDimension('8',8,12)).toBe('12');
 expect(()=>shiftedDimension('8',8,-5)).toThrow()
});
