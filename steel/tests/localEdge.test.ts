import {expect,it} from 'vitest';
import {newProject} from '../src/model/defaults';
import {generate} from '../src/geometry/generate';
import {detailPresets} from '../src/geometry/detail';
import {assignDetail} from '../src/commands/commands';
for(const f of [1,3,6])it('isolates the purlin overhang at F'+f,()=>{
 const p=newProject(),before=generate(p),after=generate(assignDetail(['PL.L.07|x:F'+f],detailPresets()[2]).run(p));
 for(const m of before.members.filter(m=>m.kind==='purlin')){
  const n=after.byId.get(m.id)!;
  expect(n.start.y).toBe(m.id==='PL.L.07'&&f===1?-80:m.start.y);
  expect(n.end.y).toBe(m.id==='PL.L.07'&&f===6?30080:m.end.y)
 }
});
