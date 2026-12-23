import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { proposeSplicesFor, setSplices } from '../src/commands/commands';
import { computeFabrication } from '../src/fab/marks';
import { computeBom } from '../src/fab/bom';
import { buildSheet, drawingCatalog } from '../src/drawing/views';
import type { Project } from '../src/model/types';

// הבדיקות כאן על חיבורים ידניים — חלוקה אוטומטית כבויה
const geo = () => { const p = newProject('t', defaultBuilding()); p.settings.autoSplice = false; return p; };

describe('חיבור המשך פטה — פלטה ו-4 ברגים (2 בכל פטה)', () => {
  it('תפר סמוך לתומך (סוף מוט 12 מטר): פלטה בצד הפנימי של הווב, 4 ברגים מחוץ לרוחב הזוויתן, ברגי התומך עוברים גם בפלטה', () => {
    const p = proposeSplicesFor(['PL.L.03']).run(geo());
    const d = generate(p);
    const ts = p.splices['PL.L.03'];
    expect(ts).toEqual([12000, 24000]);
    const s0 = d.byId.get('PL.L.03')!.start.y;
    expect(d.splices.filter((s) => s.memberId === 'PL.L.03').every((s) => s.status === 'bolted')).toBe(true);
    const c = d.connById.get('C.PS.PL.L.03.1')!;
    expect(c.type).toBe('purlin-splice');
    expect(c.bolts.length).toBe(4);
    const rel = c.bolts.map((b) => Math.round(b.p.y - s0 - 12000)).sort((a, b) => a - b);
    // צד ללא תומך: 60 מהתפר; צד התומך (מרכז ב-+50, רוחב 100): מעבר לזוויתן + 35
    expect(rel).toEqual([-60, -60, 135, 135]);
    expect(c.bolts.every((b) => b.d === 12 && b.location === 'site' && b.grip === 3 + 6)).toBe(true);
    expect(d.byId.get('C.PS.PL.L.03.1.PL')!.profile).toBe('PL160x6');
    // ברגי התומך הסמוך עוברים בפלטה
    const sup = d.supports.find((s) => s.purlinId === 'PL.L.03' && Math.abs(s.p.y - s0 - 12050) < 1)!;
    const cc = d.connById.get(`C.PC.PL.L.03.${sup.frameId}`)!;
    expect(cc.bolts.every((b) => b.holesIn.includes('C.PS.PL.L.03.1.PL') && b.grip === 8 + 3 + 6)).toBe(true);
    expect(d.parts.filter((x) => x.memberId === 'PL.L.03').map((x) => Math.round(x.length))).toEqual([12000, 12000, 6100]);
    expect(d.issues.filter((i) => i.code === 'CLASH' || (i.severity !== 'info' && i.elementId?.startsWith('C.PS')))).toEqual([]);
  });
  it('תפר באמצע מפתח: עמודת ברגים במרחק ברירת המחדל; חורים בשני חלקי הפטה', () => {
    const p = setSplices('PL.R.02', [10000]).run(geo());
    const d = generate(p);
    const c = d.connById.get('C.PS.PL.R.02.1')!;
    const s0 = d.byId.get('PL.R.02')!.start.y;
    expect(c.bolts.map((b) => Math.round(Math.abs(b.p.y - s0 - 10000))).sort()).toEqual([60, 60, 60, 60]);
    const fab = computeFabrication(p, d);
    const parts = fab.parts.filter((x) => x.memberId === 'PL.R.02');
    expect(parts.length).toBe(2);
    for (const pt of parts) expect(pt.holes.filter((h) => h.boltId.startsWith('C.PS.')).length).toBe(2);
    expect(d.issues.filter((i) => i.code === 'SPLICE_DESIGN')).toEqual([]);
    expect(d.issues.filter((i) => i.code === 'CLASH')).toEqual([]);
  });
});

describe('אורך קטע פטה לפי מפתחים', () => {
  it('2 מפתחים: תפר מעל מסגרות 3 ו-5', () => {
    const p0 = geo();
    p0.building.purlins.pieceBays = 2;
    const p = proposeSplicesFor(['PL.R.05']).run(p0);
    const d = generate(p);
    expect(d.parts.filter((x) => x.memberId === 'PL.R.05').map((x) => Math.round(x.length))).toEqual([12050, 12000, 6050]);
    // תפר בדיוק מעל תומך: ברגים משני צדי הזוויתן, ברגי הזוויתן עוברים בפלטה
    const c = d.connById.get('C.PS.PL.R.05.1')!;
    const s0 = d.byId.get('PL.R.05')!.start.y;
    expect(c.bolts.map((b) => Math.round(b.p.y - s0 - 12050)).sort((a, b) => a - b)).toEqual([-85, -85, 85, 85]);
    expect(d.issues.filter((i) => i.code === 'CLASH')).toEqual([]);
  });
});

/** T116: הסטטוס נגזר מהחיבור שנבנה — במודל ובתוכנית הגג */
const rafterId = (p: Project) => generate(p).members.find((m) => m.kind === 'rafter')!.id;
const st = (p: Project, id: string) => generate(p).splices.filter((s) => s.memberId === id).map((s) => s.status);
const seam = (recipe: boolean) => {
  const p = geo();
  for (const k of ['left', 'right'] as const) p.building.purlins[k] = { ...p.building.purlins[k], cleat: { ...p.building.purlins[k].cleat, spliceCleat: true } };
  if (recipe) p.building.purlins.engine = 'recipe';
  p.splices['PL.L.03'] = [12000, 24000];
  return p;
};

describe('SPL-S1/S2 תפר בקורה', () => {
  it('SPL-S1: פלטות קצה ⇒ מוברג, ואין "דורש תכנון"', () => {
    const p0 = geo(), id = rafterId(p0), p = setSplices(id, [3000]).run(p0);
    expect(st(p, id)).toEqual(['bolted']);
    const d = generate(p);
    expect(d.splices.find((s) => s.memberId === id)!.connId).toBe(`C.RS.${id}.1`);
    expect(d.issues.filter((i) => i.code === 'SPLICE_DESIGN')).toEqual([]);
  });
  it('SPL-S2: חיבור מרותך ⇒ welded', () => {
    const p0 = geo(); p0.settings.spliceJoint = { beams: 'welded', columns: 'welded' };
    const id = rafterId(p0), p = setSplices(id, [3000]).run(p0);
    expect(st(p, id)).toEqual(['welded']);
    expect(generate(p).splices.find((s) => s.memberId === id)!.connId).toBe(`C.WS.${id}.1`);
  });
});

describe('SPL-S3 תפר פטה על תושבת תפר ⇒ מוברג', () => {
  for (const recipe of [false, true]) it(recipe ? 'מתכון' : 'קוד ישן', () => {
    const d = generate(seam(recipe));
    const sp = d.splices.filter((s) => s.memberId === 'PL.L.03');
    expect(sp.map((s) => s.status)).toEqual(['bolted', 'bolted']);
    for (const s of sp) expect(d.connById.get(s.connId!)!.spliceRef).toBe(`PL.L.03|${s.t}`);
    expect(d.issues.filter((i) => i.code === 'SPLICE_DESIGN')).toEqual([]);
  });
});

describe('SPL-S4 תפר בלי חיבור מתוכנן ⇒ דורש תכנון', () => {
  it('אלכסון', () => {
    const p0 = geo(), br = generate(p0).members.find((m) => m.kind === 'brace' && Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y, m.end.z - m.start.z) > 3000)!;
    const p = setSplices(br.id, [1500]).run(p0);
    expect(st(p, br.id)).toEqual(['requires-design']);
  });
});

describe('SPL-S5 תוכנית הגג: סמל ומקרא לפי הסטטוס', () => {
  const roof = (p: Project) => {
    const d = generate(p), fab = computeFabrication(p, d), bom = computeBom(d, fab);
    const def = drawingCatalog(p, d, fab).find((x) => x.id === 'D-ROOF')!;
    const sh = buildSheet(def, p, d, fab, bom);
    const circles = sh.ents.filter((e) => e.k === 'circle' && e.layer === 'MARK' && Math.abs(e.r - 1.2) < 1e-6).length;
    const squares = sh.ents.filter((e) => e.k === 'poly' && e.layer === 'MARK' && e.closed && e.pts.length === 4 && Math.abs(e.pts[1]!.x - e.pts[0]!.x - 2.4) < 1e-6).length;
    const legend = sh.ents.flatMap((e) => (e.k === 'text' && e.s.includes('מידות פטות') ? [e.s] : []))[0]!;
    const count = (s: string) => d.splices.filter((x) => x.status === s && ['purlin', 'rafter'].includes(d.byId.get(x.memberId)!.kind)).length;
    return { circles, squares, legend, count };
  };
  it('מוברג + מרותך, כולל תפר קורה; המקרא רק מהקיימים', () => {
    const p0 = geo(); p0.settings.spliceJoint = { beams: 'welded' };
    let p = setSplices(rafterId(p0), [3000]).run(p0);
    p = setSplices('PL.R.02', [10000]).run(p);
    const r = roof(p);
    expect([r.count('bolted'), r.count('welded'), r.count('requires-design')]).toEqual([1, 1, 0]);
    expect(r.circles).toBe(1);
    expect(r.squares).toBe(1);
    expect(r.legend).toContain('עיגול – מוברג');
    expect(r.legend).toContain('ריבוע – מרותך במסגריה');
    expect(r.legend).not.toContain('דורש תכנון');
  });
  it('בלי תפרים — בלי מקרא חיבורים', () => {
    const r = roof(geo());
    expect(r.legend).not.toMatch(/מוברג|מרותך|דורש תכנון/);
  });
});

describe('SPL-S6 מתכוני תפר (מנוע הסטודיו) ⇒ אותו סטטוס כמו הקוד הישן', () => {
  it('פטה: purlins.splice.engine = recipe', () => {
    const p = setSplices('PL.L.02', [10000]).run(geo());
    const q = structuredClone(p); q.building.purlins.splice.engine = 'recipe';
    expect(generate(q).connections.some((c) => c.custom)).toBe(true);
    expect(st(q, 'PL.L.02')).toEqual(st(p, 'PL.L.02'));
    expect(st(q, 'PL.L.02')).toEqual(['bolted']);
  });
  for (const joint of ['endplate', 'welded'] as const) it(`קורה: settings.spliceEngine = recipe · ${joint}`, () => {
    const p0 = geo(); if (joint === 'welded') p0.settings.spliceJoint = { beams: 'welded' };
    p0.settings.spliceEngine = 'recipe';
    const id = rafterId(p0), q = setSplices(id, [3000]).run(p0), d = generate(q);
    expect(d.connections.some((c) => c.custom)).toBe(true);
    const sp = d.splices.find((x) => x.memberId === id)!;
    expect(sp.status).toBe(joint === 'welded' ? 'welded' : 'bolted');
    expect(d.connById.has(sp.connId!)).toBe(true); // הקישור לחיבור שקיים בפועל
  });
});
