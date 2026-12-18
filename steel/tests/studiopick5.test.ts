/**
 * PICK5 — שלב ב' של Connection Studio 5.0: זיהוי פאות/קצוות/נקודות בפלטה ובפרופיל (שכבה טהורה, `ui/studioPick5.ts`).
 * PICK5-01: פאות פלטה — z± זהות ל-`frame()` של המנוע; פאות עובי חיצוניות ובעלות נורמל יחידה.
 * PICK5-02: קצוות ונקודות פלטה — אורכים לפי המידות, ארבע פינות 0..3, מרכז.
 * PICK5-03: פרופיל — קצוות אורך על שתי הפאות הסמוכות; נקודות על החתך.
 * PICK5-04: דירוג לפי מסך (קצה/נקודה), זיהוי פאה לפי נורמל.
 * PICK5-05: פעולות — הנחת פלטה על פאה (מנוע בונה ללא שגיאות במקום הלחיצה), קיטום פינה, ריתוך באורך מפורש.
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import { add, dot, len, scale, sub, type Vec3 } from '../src/core/vec';
import type { CustomDetail, Project } from '../src/model/types';
import { cornerPatch, faceAt, ghostPlateEdges, memberEdges, memberFaces, memberPoints, plateEdges, plateFaces, platePoints, rankEdges, rankPoints, refOnFace, weldOnEdge } from '../src/ui/studioPick5';

const proj = (): Project => { const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4' }; return newProject('pick5', b); };
const det = (id = 'preset-plate-plate') => structuredClone(detailPresets().find((x) => x.id === id)!) as CustomDetail;
const setup = (id?: string) => { const d = generate(proj()); const m = d.members.find((x) => x.id.startsWith('KB.'))!; const s = findSite(d.members, m, 'start')!; return { s, r: buildDetail(s, det(id)) }; };
const near = (a: Vec3, b: Vec3, tol = 1e-6) => len(sub(a, b)) <= tol;

describe('PICK5-01 פאות פלטה', () => {
  const { r } = setup();
  const g = [...r.plates.values()][0]!;
  const faces = plateFaces(g);
  it('שתי פאות z± זהות לחלוטין ל-frame() של המנוע', () => {
    expect(r.errors).toEqual({});
    for (const k of ['z+', 'z-'] as const) {
      const f = faces.find((x) => x.face === k)!, e = r.frame({ on: g.id, face: k })!;
      expect(near(f.frame.base, e.base) && near(f.frame.n, e.n) && near(f.frame.e1, e.e1) && near(f.frame.e2, e.e2), k).toBe(true);
    }
  });
  it('פאות עובי: אחת לכל צלע, נורמל יחידה החוצה מהפלטה, מאונך ל-Z', () => {
    const sides = faces.filter((x) => x.kind === 'side');
    expect(sides.length).toBe(g.poly.length);
    for (const f of sides) {
      expect(len(f.frame.n)).toBeCloseTo(1, 6);
      expect(Math.abs(dot(f.frame.n, g.Z))).toBeLessThan(1e-6);
      expect(dot(f.frame.n, sub(f.frame.base, g.center))).toBeGreaterThan(0);
      expect(f.face).toBeUndefined();
    }
  });
});

describe('PICK5-02 קצוות ונקודות פלטה', () => {
  const { r } = setup();
  const g = [...r.plates.values()][0]!;
  it('אורכי הקצוות = מידות הפלטה, שני פנים לכל צלע', () => {
    const e = plateEdges(g), tops = e.filter((x) => x.id.endsWith('+'));
    expect(e.length).toBe(g.poly.length * 2);
    expect(tops.map((x) => x.length).sort((a, b) => a - b)).toEqual([g.w, g.w, g.h, g.h].sort((a, b) => a - b).map((x) => Math.round(x * 10) / 10));
    for (const x of e) expect(len(sub(x.b, x.a))).toBeCloseTo(x.length, 0);
  });
  it('נקודות: מרכז + קודקוד לכל פינה; פינות 0..3 מכוסות', () => {
    const p = platePoints(g);
    expect(p.filter((x) => x.kind === 'center').length).toBe(1);
    expect(new Set(p.filter((x) => x.kind === 'vertex').map((x) => x.corner))).toEqual(new Set([0, 1, 2, 3]));
    expect(near(p.find((x) => x.kind === 'center')!.p, g.center)).toBe(true);
  });
  it('פלטה מקוטמת: 8 קודקודים, שתי נקודות לכל פינה', () => {
    const c = setup('preset-plate-plate-cham'), gg = [...c.r.plates.values()][0]!;
    expect(gg.poly.length).toBe(8);
    expect(platePoints(gg).filter((x) => x.kind === 'vertex').length).toBe(8);
  });
});

describe('PICK5-03 פרופיל', () => {
  const { s } = setup();
  const m = s.main, edges = memberEdges(m, s.P), pts = memberPoints(m, s.P), faces = memberFaces(m, s.P);
  it('קצוות אורך: כל קצה על שתי הפאות הסמוכות שלו', () => {
    expect(edges.length).toBeGreaterThanOrEqual(4);
    for (const e of edges) {
      expect(e.adj.length).toBe(2);
      for (const k of e.adj) {
        const f = faces.find((x) => x.face === k)!;
        for (const q of [e.a, e.b]) expect(Math.abs(dot(sub(q, f.frame.base), f.frame.n)), `${e.id}/${k}`).toBeLessThan(0.5);
      }
      expect(len(sub(e.b, e.a))).toBeLessThanOrEqual(2400 + 1e-6);
    }
  });
  it('נקודות: קודקודי החתך בתחנת האתר, על מישור החתך', () => {
    expect(pts.length).toBe(edges.length);
    for (const p of pts) expect(Math.abs(dot(sub(p.p, s.P), sub(m.end, m.start)))).toBeLessThan(1e-3 * len(sub(m.end, m.start)) + 1e-6);
  });
});

describe('PICK5-04 דירוג מסך וזיהוי פאה', () => {
  const { r } = setup();
  const g = [...r.plates.values()][0]!;
  const proj2: (p: Vec3) => { x: number; y: number; depth: number } = (p) => ({ x: dot(p, g.X), y: -dot(p, g.Y), depth: dot(p, g.Z) });
  it('קצה קרוב ראשון; מחוץ לסף — לא', () => {
    const e = plateEdges(g).filter((x) => x.id.endsWith('+')), a = e[0]!, mid = scale(add(a.a, a.b), .5), q = proj2(mid);
    expect(rankEdges(e, proj2, q.x, q.y + 2)[0]!.edge.id).toBe(a.id);
    expect(rankEdges(e, proj2, q.x + 500, q.y + 500)).toEqual([]);
  });
  it('נקודה קרובה לפי פיקסלים', () => {
    const p = platePoints(g).filter((x) => x.kind === 'vertex'), q = proj2(p[1]!.p);
    expect(rankPoints(p, proj2, q.x + 3, q.y - 3)[0]!.point.id).toBe(p[1]!.id);
  });
  it('faceAt לפי נורמל ומרחק מהמישור', () => {
    const f = plateFaces(g), top = f.find((x) => x.kind === 'z+')!;
    expect(faceAt(f, add(g.center, scale(g.Z, g.t / 2)), g.Z)?.id).toBe(top.id);
    expect(faceAt(f, add(g.center, scale(g.Z, g.t / 2 + 5)), g.Z)).toBeUndefined();
  });
});

describe('PICK5-05 פעולות', () => {
  it('הנחת פלטה על פאת פלטה במקום הלחיצה — המנוע בונה בלי שגיאות והפלטה במקום', () => {
    const { s, r } = setup(), d = det();
    const g = [...r.plates.values()][0]!, top = plateFaces(g).find((x) => x.kind === 'z+')!;
    const click = add(add(top.frame.base, scale(top.frame.e1, 12)), scale(top.frame.e2, -7));
    const ref = refOnFace(top, g.id, click)!;
    d.ops.push({ k: 'plate', id: 'PX', name: 'x', mode: 'flat', ref, shape: 'rect', off: '0', spin: '0', w: '80', h: '120', t: '10', ch: '0', corners: [false, false, false, false] });
    const r2 = buildDetail(s, d);
    expect(r2.errors).toEqual({});
    const px = r2.plates.get('PX')!;
    expect(near(px.center, add(click, scale(top.frame.n, 5)), 0.2)).toBe(true);
    const gh = ghostPlateEdges(top.frame, 12, -7);
    expect(gh.length).toBe(12 * 6);
    expect(Math.abs(gh[0]! - px.center.x)).toBeLessThan(200);
  });
  it('הנחת פלטה על פאת פרופיל (skin) בלחיצה', () => {
    const { s } = setup(), d = det(), f = memberFaces(s.main, s.P).sort((a, b) => b.frame.e2.x - a.frame.e2.x)[0]!;
    const ref = refOnFace(f, 'main', add(f.frame.base, scale(f.frame.e1, 30)))!;
    d.ops.push({ k: 'plate', id: 'PX', name: 'x', mode: 'flat', ref, shape: 'rect', off: '0', spin: '0', w: '80', h: '120', t: '10', ch: '0', corners: [false, false, false, false] });
    const r2 = buildDetail(s, d);
    expect(r2.errors).toEqual({});
    expect(r2.plates.has('PX')).toBe(true);
  });
  it('פאת עובי אינה ניתנת להנחה (אין ref)', () => {
    const { r } = setup(), g = [...r.plates.values()][0]!, side = plateFaces(g).find((x) => x.kind === 'side')!;
    expect(refOnFace(side, g.id, g.center)).toBeNull();
  });
  it('קיטום פינה: הפעלה, כיבוי חוזר למלבן, חסימה בפינות פרמטריות וצורה אחרת', () => {
    const op = { k: 'plate', id: 'P', ref: { on: 'main', face: 'end', along: '0', across: '0' }, mode: 'flat', spin: '0', off: '0', shape: 'rect', w: '100', h: '100', t: '8', ch: '0', corners: [false, false, false, false] } as const;
    const p1 = cornerPatch(op as never, 2)!;
    expect(p1).toMatchObject({ shape: 'cham', ch: '10' }); expect(p1.corners).toEqual([false, false, true, false]);
    const p2 = cornerPatch({ ...op, ...p1 } as never, 2)!;
    expect(p2.shape).toBe('rect');
    expect(cornerPatch({ ...op, cornerOn: ['1', '0', '0', '0'] } as never, 0)).toBeNull();
    expect(cornerPatch({ ...op, shape: 'round' } as never, 0)).toBeNull();
  });
  it('ריתוך לאורך קצה פלטה: אורך מפורש, והמנוע מקבל אותו', () => {
    const { s, r } = setup(), d = det(), g = [...r.plates.values()][0]!, e = plateEdges(g)[0]!;
    const op = weldOnEdge(e, 'WX')!;
    expect(op.len).toBe(String(e.length));
    d.ops.push(op);
    const r2 = buildDetail(s, d);
    expect(r2.errors).toEqual({});
    const w = r2.conn.welds.find((x) => x.id.endsWith('.WX'))!;
    expect(w).toBeDefined(); expect(w.length).toBeCloseTo(e.length, 0);
    const m = memberEdges(s.main, s.P)[0]!;
    expect(weldOnEdge(m, 'W')).toBeNull();
  });
});
