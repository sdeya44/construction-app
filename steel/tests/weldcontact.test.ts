import {describe,it,expect} from 'vitest';
import {capContact} from '../src/geometry/weldContact';
import {v3,len,sub} from '../src/core/vec';
import {memberSolid} from '../src/geometry/solid';

const plate=(w:number,h:number)=>({id:'P',center:v3(0,0,0),X:v3(1,0,0),Y:v3(0,1,0),Z:v3(0,0,1),t:10,w,h,poly:[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]] as [number,number][],hand:1,memberId:'m',target:'t'}) as any;
const ring=(a:number,z=5)=>[v3(-a/2,-a/2,z),v3(a/2,-a/2,z),v3(a/2,a/2,z),v3(-a/2,a/2,z)];

describe('WELDCONTACT-01 אורך ריתוך = קו המגע',()=>{
 it('ריבועי 80 על פלטה גדולה = 320 (לא היקף הפלטה)',()=>{expect(capContact(plate(200,200),ring(80))).toBeCloseTo(320,3)});
 it('פלטה קטנה מהחתך: רק הקטעים שבתוך הפלטה',()=>{expect(capContact(plate(40,200),ring(80))).toBeCloseTo(80,3)});
 it('טבעת לא על פני הפלטה = null',()=>{expect(capContact(plate(200,200),ring(80,40))).toBeNull()});
 it('פלטה קעורה = null (נשאר ההיקף הישן)',()=>{const g=plate(200,200);g.poly=[[-100,-100],[100,-100],[100,100],[0,0],[-100,100]];expect(capContact(g,ring(80))).toBeNull()});
});

import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import type { CustomDetail } from '../src/model/types';

describe('WELDCONTACT-02 אורך הריתוך במנוע',()=>{
 it('preset-flange: ריתוך הפלטה לאלמנט = היקף החתך בקצה (RHS80x80), לא היקף הפלטה; ריתוך עם len מפורש לא משתנה',()=>{
  const b=defaultBuilding();b.kneeBraces={...defaultKneeBraces(),enabled:true,profile:'RHS80x80x4',angle:45};
  const p=newProject('wc',b),d=generate(p),m=d.members.find(x=>x.id.startsWith('KB.'))!,s=findSite(d.members,m,'start')!;
  const det=structuredClone(detailPresets().find(x=>x.id==='preset-flange')!) as CustomDetail;
  const r=buildDetail(s,det);expect(r.errors).toEqual({});
  const w=r.conn.welds.find(x=>x.id.endsWith('.W1'))!;
  const g=r.plates.get('P1')!;
  let per=0;for(let i=0;i<g.poly.length;i++){const a=g.poly[i],c=g.poly[(i+1)%g.poly.length];per+=Math.hypot(c[0]-a[0],c[1]-a[1])}
  expect(w.length).toBeLessThan(per);
  const sd=memberSolid(r.main),ring=s.end==='start'?sd.startRing:sd.endRing;let rp=0;for(let i=0;i<ring.length;i++)rp+=len(sub(ring[(i+1)%ring.length],ring[i]));
  // האורך = היקף החתך החיצוני בקצה (בחיתוך אלכסוני גדול מ-4×80); נמדד כאן ישירות מהטבעת
  expect(Math.abs(w.length-Math.round(rp))).toBeLessThanOrEqual(1);expect(w.length).toBeGreaterThan(300);
  const d2=structuredClone(det);(d2.ops.find(o=>o.k==='weld')as any).len='123';
  expect(buildDetail(s,d2).conn.welds.find(x=>x.id.endsWith('.W1'))!.length).toBe(123);
 });
});
