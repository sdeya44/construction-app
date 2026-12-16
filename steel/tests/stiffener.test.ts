/**
 * STIFF — S4: צורת הפלטה `stiff` (צלע חיזוק לווב) בפעולת plate של פרט מהסטודיו.
 * STIFF-01 המתאר = מתאר S4 על חתך הפרופיל (שטח) · STIFF-02 בלי צורה זו הפרטים המוכנים לא משתנים
 * STIFF-03 מידות לא תקינות ⇒ שגיאה בעברית · STIFF-04 פרופיל שאינו I ⇒ שגיאה · STIFF-05 מתאר נכנס ל-NC1 כקונטור
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import { stiffenerOutline } from '../src/connector/stages/stiffener';
import { stiffenerPoly } from '../src/connector/appBridge';
import { contourArea } from '../src/geometry/solid';
import { getProfile } from '../src/profiles/library';
import type { CustomDetail, DetailOp } from '../src/model/types';

const d = generate(newProject('st', defaultBuilding()));
const site = () => { for (const m of d.members.filter((x) => /^(IPE|HEA|HEB|HEM|INP)/.test(x.profile) && x.kind !== 'purlin')) for (const e of ['start', 'end'] as const) { const s = findSite(d.members, m, e); if (s && !s.cross && !s.mid) return s; } return null; };
const withStiff = (o: Partial<Extract<DetailOp, { k: 'plate' }>> = {}): CustomDetail => {
  const det = structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail;
  det.ops = [...det.ops, { k: 'plate', id: 'S1', ref: { on: 'main', face: 'web', along: '0', across: '0' }, mode: 'stand', spin: '0', off: '0', shape: 'stiff', w: '1', h: '1', t: '10', ch: '0', corners: [false, false, false, false], stiff: { inset: '2', gap: '0', clipWeb: '12', clipTip: '0' }, ...o } as DetailOp];
  return det;
};
const area = (pts: readonly (readonly [number, number])[]) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i]!, q = pts[(i + 1) % pts.length]!; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };

describe('STIFF S4 צלע חיזוק', () => {
  it('STIFF-01 הפלטה בצורת stiff: קונטור זהה בשטח למתאר S4 של חתך הקורה', () => {
    const s = site()!;
    const r = buildDetail(s, withStiff());
    expect(r.errors.S1).toBeUndefined();
    const pm = r.members.find((x) => x.id.endsWith('.S1'))!;
    expect(pm.contour && pm.contour.length).toBeGreaterThanOrEqual(5);
    const pr = getProfile(s.main.profile);
    const exp = stiffenerOutline({ h: pr.dims.h!, bf: pr.dims.b!, tf: pr.dims.tf!, tw: pr.dims.tw!, inset: 2, gap: 0, clipWeb: 12, clipTip: 0 });
    expect(exp.ok).toBe(true);
    // הקונטור של חלק הפלטה מעוגל (plateMember) — סטייה עד 0.2% בשטח
    if (exp.ok) expect(Math.abs(contourArea(pm.contour!) - area(exp.value.pts)) / area(exp.value.pts)).toBeLessThan(0.002);
  });
  it('STIFF-02 בלי צורה stiff — הפרט המוכן לא משתנה (אין שגיאות חדשות)', () => {
    const s = site()!;
    const base = buildDetail(s, structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail);
    expect(Object.keys(base.errors)).toEqual([]);
    expect(base.members.some((x) => x.id.endsWith('.S1'))).toBe(false);
  });
  it('STIFF-03 קיטום שמבטל את הצלע ⇒ שגיאה בעברית ובלי פלטה', () => {
    const r = buildDetail(site()!, withStiff({ stiff: { inset: '2', gap: '0', clipWeb: '500', clipTip: '0' } }));
    expect(r.errors.S1).toMatch(/קיטומ|מרווח/);
    expect(r.members.some((x) => x.id.endsWith('.S1'))).toBe(false);
  });
  it('STIFF-04 נשענת על פלטה (לא אלמנט) / פרופיל ללא ווב ⇒ שגיאה', () => {
    expect(buildDetail(site()!, withStiff({ ref: { on: 'P1', face: 'z+', along: '0', across: '0' } })).errors.S1).toMatch(/צלע חיזוק/);
    expect(stiffenerPoly({ h: 0, bf: 0, tf: 0, tw: 0, inset: 0, gap: 0, clipWeb: 0, clipTip: 0 })).toEqual({ error: expect.stringMatching(/פרופיל I/) });
  });
  it('STIFF-05 stiffenerPoly: מידות w ו-H כמו S4 (דוגמה 1 מהמפרט)', () => {
    const r = stiffenerPoly({ h: 300, bf: 150, tf: 10, tw: 8, inset: 2, gap: 0, clipWeb: 12, clipTip: 0 }) as { pts: [number, number][]; w: number; H: number };
    expect(r.w).toBe(69);
    expect(r.H).toBe(280);
    expect(area(r.pts)).toBeCloseTo(19176, 3);
  });
});
