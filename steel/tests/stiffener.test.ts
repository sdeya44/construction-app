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
import { contourArea, memberSolid } from '../src/geometry/solid';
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

import { baseRibPoly, flangeLevels } from '../src/connector/appBridge';
import { siteVars } from '../src/geometry/detail';
import { baseRibOutline } from '../src/connector/stages/stiffener';
import { computeFabrication } from '../src/fab/marks';

describe('STIFF S4 — מפלסי אגפים וצלע בסיס', () => {
  it('STIFF-06 flangeLevels: מרכזי האגפים; חתך לא תקין ⇒ null; siteVars מכיל ftop/fbot תואמים', () => {
    expect(flangeLevels(300, 10)).toEqual({ top: 145, bottom: -145 });
    expect(flangeLevels(10, 8)).toBeNull();
    const s = site()!, v = siteVars(s), pr = getProfile(s.main.profile);
    expect(v.ftop).toBeCloseTo(pr.props.h / 2 - pr.dims.tf! / 2, 6);
    expect(v.fbot).toBeCloseTo(-v.ftop!, 6);
  });
  it('STIFF-07 צלע בסיס: צורת rib בפלטה = מתאר S4 (שטח), ושגיאה בעברית לקיטום גדול מדי', () => {
    const s = site()!;
    const mk = (rib: { hOuter: string; clip: string }): CustomDetail => withStiff({ shape: 'rib', w: '100', h: '150', rib, ref: { on: 'main', face: 'web', along: '0', across: '0' } });
    const r = buildDetail(s, mk({ hOuter: '20', clip: '10' }));
    expect(r.errors.S1).toBeUndefined();
    const pm = r.members.find((x) => x.id.endsWith('.S1'))!;
    expect(contourArea(pm.contour!)).toBeCloseTo(8450, -1); // דוגמה 7 במפרט
    expect(buildDetail(s, mk({ hOuter: '20', clip: '500' })).errors.S1).toMatch(/קיטום/);
    expect(baseRibPoly({ w: 100, hRib: 150, hOuter: 20, clip: 10 })).toEqual({ pts: (baseRibOutline({ w: 100, hRib: 150, hOuter: 20, clip: 10 }) as unknown as { value: { pts: [number, number][] } }).value.pts });
  });
  it('STIFF-08 משקל חלק מקוצץ קטן ממשקל החלק המלא בדיוק בנפח הקיטום', () => {
    const p0 = newProject('w', defaultBuilding()), d0 = generate(p0);
    const s = site()!;
    const det = structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail;
    det.ops = [...det.ops, { k: 'cope', id: 'K1', topC: '100', topD: '40', botC: '', botD: '', r: '0' } as DetailOp];
    const p1 = { ...p0, customDetails: [det], detailAssign: { [s.key]: det.id } };
    const d1 = generate(p1);
    const w0 = computeFabrication(p0, d0).parts.find((x) => x.memberId === s.main.id)!.weight;
    const w1 = computeFabrication(p1, d1).parts.find((x) => x.memberId === s.main.id)!.weight;
    expect(w1).toBeLessThan(w0);
    // הפרש המשקל = נפח המוצק שהוסר (נמדד ממשולשי המוצק, בלי תלות בנוסחת החתך) × צפיפות
    const vol = (tris: number[]) => { let v = 0; for (let i = 0; i < tris.length; i += 9) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(i, i + 9) as number[]; v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6; } return Math.abs(v); };
    const dv = vol(memberSolid(d0.byId.get(s.main.id)!).tris) - vol(memberSolid(d1.byId.get(s.main.id)!).tris);
    expect(dv).toBeGreaterThan(1000);
    // סטייה קטנה צפויה: הקצה חתוך בזווית, והנוסחה מניחה קיטום ניצב (שטח × אורך) — עד 1%
    expect(Math.abs(w0 - w1 - (dv * 7850) / 1e9) / (w0 - w1)).toBeLessThan(0.01);
  });
});

import { stiffenerPlacement } from '../src/geometry/detail';
import { localFrame } from '../src/geometry/frame';
import { dot, sub } from '../src/core/vec';

describe('STIFF S4 — הנחה נכונה על הווב (בדיקה גאומטרית של הפלטה שנבנתה)', () => {
  const check = (s: NonNullable<ReturnType<typeof site>>, host: boolean) => {
    const pl = stiffenerPlacement(s, true)!;
    expect(pl).toBeTruthy();
    expect(pl.ref.on).toBe(host ? 'host' : 'main');
    const det = withStiff({ ref: pl.ref, spin: pl.spin, off: pl.off });
    const r = buildDetail(s, det);
    expect(r.errors.S1).toBeUndefined();
    const g = r.plates.get('S1')!;
    const tgt = host ? s.host! : s.main, f = localFrame(tgt), pr = getProfile(tgt.profile);
    const rel = sub(g.center, tgt.start);
    // עובי לאורך ציר האלמנט; רוחב הצלע (X) ניצב לווב; עומק (Y) לאורך גובה החתך
    expect(Math.abs(dot(g.Z, f.ex))).toBeGreaterThan(0.99);
    expect(Math.abs(dot(g.X, f.u))).toBeGreaterThan(0.99);
    expect(Math.abs(dot(g.Y, f.v))).toBeGreaterThan(0.99);
    // מרכז הצלע בין פני הווב לקצה האגף (בכיוון u), ובתוך גובה החתך (v)
    const u = Math.abs(dot(rel, f.u)), v = Math.abs(dot(rel, f.v));
    expect(u).toBeGreaterThan(pr.dims.tw! / 2);
    expect(u).toBeLessThan(pr.dims.b! / 2);
    expect(v).toBeLessThan(pr.dims.h! / 2);
    // הצלע לא חורגת מהאגף: הקצה החיצוני בתוך b/2
    expect(u + g.w / 2).toBeLessThanOrEqual(pr.dims.b! / 2 + 0.5);
  };
  it('STIFF-09 על ווב האלמנט הראשי (קורת I): X ניצב לווב, Z לאורך הציר, בתוך החתך', () => {
    const s = findSite(d.members, d.byId.get('F1.RAF.L')!, 'start')!;
    check(s, false);
  });
  it('STIFF-10 אתר שהאלמנט הראשי בו אינו I (מוט/פלטה) ⇒ אין הנחה (null) — ללא ניחוש; ווב מארח לא נתמך', () => {
    const sites = d.members.flatMap((mm) => (['start', 'end'] as const).map((e) => findSite(d.members, mm, e))).filter((x) => x && x.host && x.webOff != null && !/^(IPE|HEA|HEB|HEM|INP)/.test(x.main.profile));
    expect(sites.length, 'אין אתר מארח-I עם אלמנט שאינו I').toBeGreaterThan(0);
    for (const s of sites.slice(0, 5)) expect(stiffenerPlacement(s!, true)).toBeNull();
  });
});
