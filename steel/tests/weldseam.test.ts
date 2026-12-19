import { describe, it, expect } from 'vitest';
import { v3, len, sub } from '../src/core/vec';
import { bodyOfPlate, seamCandidates, bodyFromTris, defaultSeam, matchPicks, pickOf, seamFrame } from '../src/geometry/weldSeam';

const plate = (cx: number, cy: number, cz: number, w: number, h: number, t: number, zAxis: 'z' | 'x' = 'z') => ({
  center: v3(cx, cy, cz), X: zAxis === 'z' ? v3(1, 0, 0) : v3(0, 1, 0), Y: zAxis === 'z' ? v3(0, 1, 0) : v3(0, 0, 1), Z: zAxis === 'z' ? v3(0, 0, 1) : v3(1, 0, 0), t,
  poly: [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as [number, number][],
});
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
  const P = (x: number, y: number, z: number) => [x, y, z], q = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
  const v = [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
  return bodyFromTris([...q(v[0], v[1], v[2], v[3]), ...q(v[4], v[5], v[6], v[7]), ...q(v[0], v[1], v[5], v[4]), ...q(v[1], v[2], v[6], v[5]), ...q(v[2], v[3], v[7], v[6]), ...q(v[3], v[0], v[4], v[7])]);
};
const total = (l: { length: number }[]) => l.reduce((s, x) => s + x.length, 0);

describe('WELDSEAM-01 קווי מגע בין שני גופים', () => {
  it('קופסה 80×80 עומדת על פלטה: קווי המגע = ארבע צלעות החתך (320), gap=0', () => {
    const A = box(-40, 40, -40, 40, 5, 105), B = bodyOfPlate(plate(0, 0, 0, 200, 200, 10));
    const c = seamCandidates(A, B).filter((x) => x.gap === 0);
    expect(total(c)).toBeCloseTo(320, 1);
  });
  it('פלטה צרה מהחתך (חופפת): 2×40 קצוות הקופסה על הפלטה + 2×80 קצוות הפלטה מתחת לקופסה', () => {
    const A = box(-40, 40, -40, 40, 5, 105), B = bodyOfPlate(plate(0, 0, 0, 40, 200, 10));
    const c = seamCandidates(A, B).filter((x) => x.gap === 0);
    expect(total(c)).toBeCloseTo(240, 0);
  });
  it('פלטה עומדת (עובי 10) על פנים של קופסה: קו המגע = היקף הקצה התחתון (220)', () => {
    // הקופסה: עליון בz=0; הפלטה במישור x–z (Z-normal = y), עומדת עליו, אורך 100 לאורך x, גובה 60
    const A = box(-100, 100, -100, 100, -50, 0), B = bodyOfPlate({ center: v3(0, 0, 30), X: v3(1, 0, 0), Y: v3(0, 0, 1), Z: v3(0, 1, 0), t: 10, poly: [[-50, -30], [50, -30], [50, 30], [-50, 30]] });
    const c = seamCandidates(A, B).filter((x) => x.gap === 0);
    expect(total(c)).toBeCloseTo(220, 1); // היקף הקצה התחתון של הפלטה: 2×100 + 2×10
  });
  it('מרווח עבודה: הפלטה מורמת 12 מ"מ מעל הקופסה — אין מגע, יש מועמדים עם gap=12', () => {
    const A = box(-40, 40, -40, 40, 17, 117), B = bodyOfPlate(plate(0, 0, 0, 200, 200, 10));
    const all = seamCandidates(A, B);
    expect(all.filter((x) => x.gap === 0)).toHaveLength(0);
    const g = all.filter((x) => Math.abs(x.gap - 12) < 0.6);
    expect(total(g)).toBeCloseTo(320, 1);
    expect(total(defaultSeam(all))).toBeCloseTo(320, 1);
  });
  it('מעבר מרווח המקסימום (50 מ"מ) — אין מועמדים', () => {
    const A = box(-40, 40, -40, 40, 55, 155), B = bodyOfPlate(plate(0, 0, 0, 200, 200, 10));
    expect(seamCandidates(A, B)).toHaveLength(0);
  });
  it('בחירה שמורה (אמצע+כיוון) מותאמת מחדש גם אחרי הזזה קטנה', () => {
    const f = seamFrame(v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0));
    const B = bodyOfPlate(plate(0, 0, 0, 200, 200, 10)), c1 = seamCandidates(box(-40, 40, -40, 40, 5, 105), B).filter((x) => x.gap === 0);
    const pick = pickOf(f, c1[0]);
    const c2 = seamCandidates(box(-45, 35, -40, 40, 5, 105), B).filter((x) => x.gap === 0);
    const r = matchPicks(c2, [pick], f);
    expect(r.missing).toBe(0);
    expect(len(sub(r.lines[0].a, r.lines[0].b))).toBeGreaterThan(70);
    expect(matchPicks([], [pick], f).missing).toBe(1);
  });
});

import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import type { CustomDetail } from '../src/model/types';

describe('WELDSEAM-02 מנוע: ריתוך כתפר', () => {
  const setup = () => {
    const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4', angle: 45 };
    const d = generate(newProject('ws', b)), m = d.members.find((x) => x.id.startsWith('KB.'))!, s = findSite(d.members, m, 'start')!;
    return { s, det: structuredClone(detailPresets().find((x) => x.id === 'preset-flange')!) as CustomDetail };
  };
  it('בחירת קווים → אורך = סכום הקווים; בחירת תת-קבוצה → אורך קטן; gap=0 ללא אזהרות מרווח', () => {
    const { s, det } = setup();
    const r0 = buildDetail(s, det), cands = r0.seamLines('P1', 'main').filter((c) => c.gap === 0);
    expect(cands.length).toBeGreaterThan(0);
    const fr = seamFrame(s.P, s.u, s.a);
    const mk = (lines: typeof cands) => { const d2 = structuredClone(det); const w = d2.ops.find((o) => o.k === 'weld' && o.id === 'W1') as any; w.to = 'main'; w.seam = { picks: lines.map((l) => pickOf(fr, l)) }; return buildDetail(s, d2); };
    const all = mk(cands), w1 = all.conn.welds.find((x) => x.id.endsWith('.W1'))!;
    expect(all.errors).toEqual({});
    expect(w1.seam!.length).toBe(cands.length);
    expect(Math.abs(w1.length - Math.round(cands.reduce((x, c) => x + c.length, 0)))).toBeLessThanOrEqual(1);
    const one = mk(cands.slice(0, 1)).conn.welds.find((x) => x.id.endsWith('.W1'))!;
    expect(one.length).toBeLessThan(w1.length);
    expect(one.seam!).toHaveLength(1);
    expect(mk([]).errors.W1).toBeTruthy();
  });
});

describe('WELDSEAM-03 לשונית בחריץ: תפר אמיתי לאורך קצוות החריץ', () => {
  it('preset-fin: W1 הוא 4 קווים (2 צדי לשונית × 2 דפנות) באורך הכניסה, ו-W2 תפר סנפיר-מארח', () => {
    const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4', angle: 45 };
    const d = generate(newProject('ws', b)), m = d.members.find((x) => x.id.startsWith('KB.'))!, s = findSite(d.members, m, 'start')!;
    const r = buildDetail(s, structuredClone(detailPresets().find((x) => x.id === 'preset-fin')!) as CustomDetail);
    const w1 = r.conn.welds.find((x) => x.id.endsWith('.W1'))!, w2 = r.conn.welds.find((x) => x.id.endsWith('.W2'))!;
    expect(w1.seam).toHaveLength(4);
    expect(w1.seam!.every((l) => Math.abs(len(sub(l.b, l.a)) - 80) < 0.6)).toBe(true);
    expect(w2.seam!.length).toBeGreaterThan(0);
  });
});
