import {describe,it,expect} from 'vitest';
import {defaultBuilding,newProject} from '../src/model/defaults';
import {generate} from '../src/geometry/generate';
import {defaultKneeBraces} from '../src/geometry/knee';
import {buildDetail,findSite} from '../src/geometry/detail';
import {kneeFinRecipe} from '../src/geometry/convRecipes';
import {cutOutline} from '../src/ui/studioCut';
import type {CustomDetail} from '../src/model/types';
const kneeProject=()=>{const b=defaultBuilding();b.kneeBraces={...defaultKneeBraces(),enabled:true};return newProject('x',b)};
describe('קונטור פלטה חתוכה לפי המארח (תצוגת הסטודיו)',()=>{
 const d=generate(kneeProject()),m=d.members.filter(x=>x.id.startsWith('KB.'))[0]!,s=findSite(d.members,m,'start')!;
 const build=(clip:boolean)=>{const det:CustomDetail=JSON.parse(JSON.stringify(kneeFinRecipe()));for(const o of det.ops)if(o.k==='plate'&&o.id==='F1'){if(clip)o.clipHost=true;else delete o.clipHost}return buildDetail(s,det)};
 it('SC-CUT-01: בלי clipHost — אין קונטור חתוך; עם clipHost — הקונטור שונה מהמלבן ושטחו קטן',()=>{
  const a=build(false),b=build(true);
  expect(cutOutline(a.plates.get('F1')!,a)).toBeNull();
  const g=b.plates.get('F1')!,c=cutOutline(g,b)!;
  expect(c).toBeTruthy();
  const area=(p:[number,number][])=>Math.abs(p.reduce((t,q,i)=>{const n=p[(i+1)%p.length];return t+q[0]*n[1]-n[0]*q[1]},0))/2;
  expect(area(c)).toBeLessThan(area(g.poly)-1);
  expect(c).toHaveLength(g.poly.length);
 });
});
