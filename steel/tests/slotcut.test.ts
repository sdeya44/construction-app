import {describe,it,expect} from 'vitest';
import {defaultBuilding,newProject} from '../src/model/defaults';
import {generate} from '../src/geometry/generate';
import {defaultKneeBraces} from '../src/geometry/knee';
import {buildDetail,findSite} from '../src/geometry/detail';
import {kneeFinRecipe} from '../src/geometry/convRecipes';
import {memberSolid} from '../src/geometry/solid';
import type {CustomDetail} from '../src/model/types';
import {Vector3} from 'three';
import {cachedSolid} from '../src/view/scene';
import {cachedSolidPure} from '../src/drawing/solidCache';
const proj=()=>{const b=defaultBuilding();b.kneeBraces={...defaultKneeBraces(),enabled:true};return newProject('x',b)};
import {getProfile} from '../src/profiles/library';
const vol=(t:number[])=>{let v=0;for(let i=0;i<t.length;i+=9){const a=new Vector3(t[i],t[i+1],t[i+2]),b=new Vector3(t[i+3],t[i+4],t[i+5]),c=new Vector3(t[i+6],t[i+7],t[i+8]);v+=a.dot(b.clone().cross(c))/6}return Math.abs(v)};
describe('חריץ בקצה פרופיל חלול — תלות בלשונית וחיתוך במוצק',()=>{
 const d=generate(proj()),m=d.members.filter(x=>x.id.startsWith('KB.'))[0]!,s=findSite(d.members,m,'start')!;
 const build=(drop:string[]=[])=>{const det:CustomDetail=JSON.parse(JSON.stringify(kneeFinRecipe()));det.ops=det.ops.filter(o=>!drop.includes(o.id)&&!('part' in o&&drop.includes((o as {part:string}).part)));return buildDetail(s,det)};
 it('SLOT-D1: החריץ משרת את T1 — בלי T1 אין חריץ; עם T1 יש',()=>{
  expect(build().conn.slots?.length??0).toBe(1);
  expect(build(['T1']).conn.slots?.length??0).toBe(0);
  const det:CustomDetail=JSON.parse(JSON.stringify(kneeFinRecipe()));expect(det.ops.find(o=>o.k==='slot'&&o.id==='S1')).toMatchObject({for:'T1'});
 });
 it('SLOT-D2: חריץ בלי for (פרט ישן) נשאר גם בלי הפלטות — תאימות לאחור',()=>{
  const det:CustomDetail=JSON.parse(JSON.stringify(kneeFinRecipe()));for(const o of det.ops)if(o.k==='slot')delete (o as {for?:string}).for;
  det.ops=det.ops.filter(o=>o.id!=='T1'&&!('part' in o&&(o as {part:string}).part==='T1'));
  expect(buildDetail(s,det).conn.slots?.length??0).toBe(1);
 });
 it('SLOT-S1: מוצק האלכסון חתוך — נפח קטן בכמות החריץ (2 דפנות × עובי × רוחב × עומק), לא מרוסק',()=>{
  const r=build(),mm=r.main,sl=r.conn.slots![0];
  const plain=vol(memberSolid(mm,[]).tris),cut=vol(memberSolid(mm,[sl]).tris);
  expect(cut).toBeLessThan(plain-1);
  // חריץ בעומק L וברוחב w מוריד לכל היותר 2 דפנות: 2·t·w·L (קירוב עליון עם 10% מרווח)
  const t=getProfile(mm.profile).dims.t as number;
  expect(Math.abs((plain-cut)-2*t*sl.w*sl.L)).toBeLessThan(5); // בדיוק שתי דפנות × עובי × רוחב × עומק
 });
 it('SLOT-S2: במודל המלא האלכסון נחתך במוצק של התצוגה, וההיפוך (מוצק "טהור" לשרטוטים/CAD) נשאר שלם',()=>{
  const withSlot=d.connections.filter(c=>c.slots?.length);
  expect(withSlot.length).toBeGreaterThan(0);
  const sl=withSlot[0].slots![0],mm=d.byId.get(sl.memberId)!;
  expect(vol(cachedSolid(mm).tris)).toBeLessThan(vol(cachedSolidPure(mm).tris)-1);
  expect(vol(cachedSolidPure(mm).tris)).toBeCloseTo(vol(memberSolid(mm,[]).tris),6);
 });
});
