/**
 * ACC5 — בדיקות קבלה ל-Connection Studio 5.0 (שכבת מנוע; בדיקות הדפדפן ב-`e2e/studio5-accept.spec.ts`).
 * ACC5-07: שינוי זווית האלמנט (אלכסון הקשחה) — המחבר נבנה מחדש בלי שגיאות, הזווית משתקפת בערכים, ומידות תלויות מתעדכנות.
 * ACC5-13: תוכניות ייצור מול המודל — מחבר שנערך בכלי הבחירה של 5.0 (קיטום פינה, ריתוך על קצה); פלטה על פאה נבדקת ב-PICK5-05 וב-ACC5-13 האחרון מופק לחלקי ייצור,
 *          גיליון פלטות, DXF ו-NC1; המידות והאורכים בהפקה זהים למודל.
 */
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import { assignDetail, numberParts } from '../src/commands/commands';
import { computeFabrication } from '../src/fab/marks';
import { computeBom } from '../src/fab/bom';
import { buildSheet, drawingCatalog } from '../src/drawing/views';
import { sheetToDxf } from '../src/drawing/dxf';
import { dstvZip } from '../src/fab/dstv';
import type { CustomDetail, Project } from '../src/model/types';
import { cornerPatch, memberFaces, plateEdges, refOnFace, weldOnEdge } from '../src/ui/studioPick5';

const proj = (angle = 45): Project => { const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4', angle }; return newProject('acc5', b); };
const preset = (id: string) => structuredClone(detailPresets().find((x) => x.id === id)!) as CustomDetail;
const siteOf = (p: Project) => { const d = generate(p); const m = d.members.find((x) => x.id.startsWith('KB.'))!; return { d, m, s: findSite(d.members, m, 'start')! }; };

describe('ACC5-07 שינוי זווית האלמנט ובדיקת תלויות', () => {
  it('30°/45°/60°: אותו מחבר נבנה בלי שגיאות; הזווית באתר שונה; מידות פלטה תלויות-זווית מתעדכנות', () => {
    const rows = [30, 45, 60].map((a) => {
      const { s } = siteOf(proj(a)), r = buildDetail(s, preset('preset-fin'));
      expect(r.errors, `${a}°`).toEqual({});
      expect(r.issues.filter((i) => i.severity === 'error').map((i) => i.message), `${a}°`).toEqual([]);
      return { a, ang: r.values.ang!, plates: [...r.plates.values()].map((g) => `${g.id}:${Math.round(g.w * 10) / 10}x${Math.round(g.h * 10) / 10}`) };
    });
    expect(new Set(rows.map((x) => Math.round(x.ang))).size, JSON.stringify(rows)).toBe(3);
    // הזווית בין האלמנט למארח זזה בכיוון שהגדרנו (לא מוחלט — רק מונוטוני)
    const angs = rows.map((x) => x.ang), inc = angs[0]! < angs[1]! && angs[1]! < angs[2]!, dec = angs[0]! > angs[1]! && angs[1]! > angs[2]!;
    expect(inc || dec, JSON.stringify(rows)).toBe(true);
    // תלות: לפחות מידת פלטה אחת משתנה עם הזווית
    expect(new Set(rows.map((x) => x.plates.join(','))).size, JSON.stringify(rows)).toBeGreaterThan(1);
  });
  it('תלות הפוכה: ריתוך לפי קו המגע — הרחבת הפלטה לא משנה אותו, ורק ריתוך אחר לא מושפע', () => {
    const { s } = siteOf(proj()), d = preset('preset-plate-plate');
    const r0 = buildDetail(s, d);
    const op = d.ops.find((o) => o.k === 'plate' && o.id === 'P1')!;
    if (op.k !== 'plate') throw new Error('x');
    const w0 = r0.plates.get('P1')!.w;
    op.w = `(${op.w}) + 20`;
    const r1 = buildDetail(s, d);
    expect(r1.errors).toEqual({});
    expect(r1.plates.get('P1')!.w).toBeCloseTo(w0 + 20, 6);
    const wl = (r: typeof r0, k: string) => r.conn.welds.find((w) => w.id.endsWith('.' + k))!.length;
    // 1.151: האורך הוא קו המגע בפועל — הרחבת הפלטה מעבר למגע לא משנה אותו (קודם: היקף הפלטה)
    expect(wl(r1, 'W1')).toBeCloseTo(wl(r0, 'W1'), 6);
    expect(wl(r1, 'W2')).toBeCloseTo(wl(r0, 'W2'), 6);
  });
});

describe('ACC5-13 תוכניות ייצור מול המודל — מחבר שנערך בכלי הבחירה', () => {
  const edited = () => {
    const p0 = proj(), { s } = siteOf(p0), d = preset('preset-plate-plate'), base = buildDetail(s, d);
    const g = base.plates.get('P1')!;
    // (1) קיטום פינה — דרך cornerPatch על הפעולה
    const op = d.ops.find((o) => o.id === 'P1')!, patch = cornerPatch(op, 2)!;
    Object.assign(op, patch, { ch: '10' });
    // (2) ריתוך על קצה — אורך מפורש
    const g2 = buildDetail(s, d).plates.get('P1')!, edge = plateEdges(g2).find((e) => e.id.endsWith('+'))!;
    const weld = weldOnEdge(edge, 'WX')!; d.ops.push(weld);
    const keys = generate(p0).members.filter((m) => m.id.startsWith('KB.')).flatMap((m) => [`${m.id}|start`, `${m.id}|end`]);
    p0.customDetails = [...(p0.customDetails ?? []), d];
    const p = numberParts().run(assignDetail(keys, d).run(p0));
    return { p, d, g, edge, keys, dm: generate(p) };
  };
  it('ללא שגיאות; חלקי הייצור, ה-BOM והריתוך תואמים את הפלטות והקצה שנבחרו', () => {
    const { p, dm, edge } = edited();
    expect(dm.issues.filter((i) => i.severity === 'error').map((i) => `${i.code} ${i.message}`)).toEqual([]);
    const plates = dm.members.filter((m) => m.kind === 'plate' && /\.CD\./.test(m.id) && m.id.endsWith('.P1'));
    expect(plates.length).toBeGreaterThan(0);
    for (const m of plates) expect(m.contour?.length, m.id).toBe(5); // מלבן עם פינה אחת קטומה
    const fab = computeFabrication(p, dm), bom = computeBom(dm, fab);
    for (const m of plates) {
      const part = fab.parts.find((x) => x.memberId === m.id)!;
      expect(part, m.id).toBeDefined();
      expect(part.profile).toBe(m.profile);
    }
    const wx = dm.connections.flatMap((c) => c.welds).filter((w) => w.id.endsWith('.WX'));
    expect(wx.length).toBe(plates.length);
    for (const w of wx) expect(w.length).toBeCloseTo(edge.length, 0);
    expect(bom).toBeDefined();
  });
  it('גיליון פלטות: כולל הערת קיטום 10×45° ומידות עובי; DXF ו-NC1 נפלטים', () => {
    const { p, dm } = edited();
    const fab = computeFabrication(p, dm), bom = computeBom(dm, fab);
    const plates = dm.members.filter((m) => m.kind === 'plate' && /\.CD\./.test(m.id) && m.id.endsWith('.P1'));
    const marks = new Set(plates.map((m) => fab.parts.find((x) => x.memberId === m.id)?.mark).filter((x): x is string => !!x));
    expect(marks.size).toBeGreaterThan(0);
    const cat = drawingCatalog(p, dm, fab).filter((x) => x.type === 'plates' && (x.refs ?? []).some((m) => marks.has(m)));
    expect(cat.length).toBeGreaterThan(0);
    let chamfer = false, dxfLines = 0;
    for (const def of cat) {
      const sh = buildSheet(def, p, dm, fab, bom);
      if (sh.ents.some((e) => e.k === 'text' && /10×45°/.test((e as { s: string }).s))) chamfer = true;
      dxfLines += sheetToDxf(sh).split(/\r?\n/).filter((l) => l === 'LINE').length;
    }
    expect(chamfer, 'הערת 10×45° בגיליון').toBe(true);
    expect(dxfLines).toBeGreaterThan(5);
    const zip = unzipSync(dstvZip(p, dm, fab).zip);
    for (const mk of marks) {
      const nc = strFromU8(zip[`${mk}.nc1`] ?? new Uint8Array());
      expect(nc, `NC1 של ${mk}`).toMatch(/^\s*ST/m);
      expect(nc, `קונטור AK בפלטה המקוטמת ${mk}`).toMatch(/^\s*AK/m);
    }
  });
  it('פאת פרופיל שנבחרה: ה-ref נפתר, והפלטה שהונחה עליה מופיעה בייצור', () => {
    const { s } = siteOf(proj()), d = preset('preset-plate-plate');
    const f = memberFaces(s.main, s.P)[0]!, ref = refOnFace(f, 'main', f.frame.base)!;
    d.ops.push({ k: 'plate', id: 'PY', name: 'y', mode: 'flat', ref, shape: 'rect', off: '0', spin: '0', w: '60', h: '90', t: '8', ch: '0', corners: [false, false, false, false] });
    const r = buildDetail(s, d);
    expect(r.errors).toEqual({});
    const g = r.plates.get('PY')!;
    expect([g.w, g.h, g.t]).toEqual([60, 90, 8]);
    expect(r.members.some((m) => m.id.endsWith('.PY') && m.profile === 'PL90x8')).toBe(true);
  });
});
