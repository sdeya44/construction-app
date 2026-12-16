/**
 * COPE — S3: קיטום קצה קורת I (מוצק מדורג, חתימת חלק, חסימת NC1).
 * COPE-01 נפח המוצק = מלא − נפח הקיטום (בודק גם כיוון משולשים) · COPE-02 קיטום עליון+תחתון, שני קצוות
 * COPE-03 בלי cope — המוצק זהה בדיוק לקודם · COPE-04 קיטומים חופפים ⇒ נפילה למוצק רגיל
 */
import { describe, expect, it } from 'vitest';
import { memberSolid, clipRing } from '../src/geometry/solid';
import { getProfile } from '../src/profiles/library';
import type { Member } from '../src/model/types';

const mem = (cope?: Member['cope']): Member => ({ id: 'B1', kind: 'beam', label: 'b', start: { x: 0, y: 0, z: 0 }, end: { x: 1000, y: 0, z: 0 }, profile: 'IPE300', material: 'S235', rollDeg: 0, mirror: false, anchor: 'center', refUp: { x: 0, y: 0, z: 1 }, source: 'generated', manualPlacement: false, ...(cope ? { cope } : {}) } as Member);
/** נפח חתום ממשולשים (משפט הדיברגנץ) */
const vol = (tris: number[]) => { let v = 0; for (let i = 0; i < tris.length; i += 9) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(i, i + 9) as number[]; v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6; } return v; };
const area = (r: { u: number; v: number }[]) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i]!, q = r[(i + 1) % r.length]!; a += p.u * q.v - q.u * p.v; } return a / 2; };
const prof = () => getProfile('IPE300').outline.outer;
const hiOf = () => Math.max(...prof().map((p) => p.v)), loOf = () => Math.min(...prof().map((p) => p.v));
const notchTop = (d: number) => area(prof()) - area(clipRing(prof(), -1e9, hiOf() - d));
const notchBot = (d: number) => area(prof()) - area(clipRing(prof(), loOf() + d, 1e9));

describe('COPE S3 מוצק מדורג', () => {
  it('COPE-01 קיטום עליון בקצה: נפח = מלא − שטח הקיטום·c (נפח חיובי ⇒ כיוון משולשים תקין)', () => {
    const full = Math.abs(vol(memberSolid(mem()).tris));
    const c = vol(memberSolid(mem({ start: { top: { c: 100, d: 40 } } })).tris);
    expect(c).toBeGreaterThan(0);
    expect(Math.abs(c)).toBeCloseTo(full - notchTop(40) * 100, -1);
    expect(notchTop(40)).toBeGreaterThan(1000); // הקיטום באמת מסיר חומר (אגף + חלק מהווב)
  });
  it('COPE-02 עליון+תחתון בשני הקצוות בכמה אורכים — נפח נכון', () => {
    const full = Math.abs(vol(memberSolid(mem()).tris));
    const cope = { start: { top: { c: 100, d: 40 }, bottom: { c: 60, d: 30 } }, end: { top: { c: 80, d: 35 } } };
    const v = vol(memberSolid(mem(cope)).tris);
    const expected = full - notchTop(40) * 100 - notchBot(30) * 60 - notchTop(35) * 80;
    // שני הקיטומים בקצה ההתחלה חופפים בקטע 0..60 (בשני הצדדים יחד) — אין חפיפה בין הפסים, לכן הסכום מדויק
    expect(Math.abs(v)).toBeCloseTo(expected, -1);
  });
  it('COPE-03 בלי cope / cope ריק — מוצק זהה בדיוק', () => {
    const a = memberSolid(mem()), b = memberSolid(mem({}));
    expect(b.tris).toEqual(a.tris);
    expect(b.edges).toEqual(a.edges);
  });
  it('COPE-04 קיטומים חופפים/ארוכים מהאלמנט ⇒ מוצק רגיל (בלי קריסה)', () => {
    const a = memberSolid(mem());
    const b = memberSolid(mem({ start: { top: { c: 600, d: 40 } }, end: { top: { c: 600, d: 40 } } }));
    expect(b.tris.length).toBe(a.tris.length);
  });
});

import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import type { CustomDetail, DetailOp } from '../src/model/types';

describe('COPE S3 פעולת cope בפרט (buildDetail)', () => {
  const d = generate(newProject('cp', defaultBuilding()));
  const iBeams = d.members.filter((m) => /^(IPE|HEA|HEB|HEM|INP)/.test(m.profile) && m.kind !== 'purlin');
  const withCope = (o: Partial<Extract<DetailOp, { k: 'cope' }>>): CustomDetail => {
    const det = structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail;
    det.ops = [...det.ops, { k: 'cope', id: 'K1', topC: '100', topD: '40', botC: '', botD: '', r: '0', ...o } as DetailOp];
    return det;
  };
  const siteOf = () => { for (const m of iBeams) for (const e of ['start', 'end'] as const) { const s = findSite(d.members, m, e); if (s && !s.cross && !s.mid) return s; } return null; };
  it('COPE-05 הפעולה מציבה cope על האלמנט הראשי בקצה הנכון, בלי שגיאות', () => {
    const s = siteOf();
    expect(s, 'אין אתר קורת I בפרויקט ברירת המחדל').toBeTruthy();
    const r = buildDetail(s!, withCope({}));
    expect(r.errors.K1).toBeUndefined();
    const ce = s!.end === 'start' ? r.main.cope?.start : r.main.cope?.end;
    expect(ce?.top).toEqual({ c: 100, d: 40 });
    expect(ce?.bottom).toBeUndefined();
    expect(r.issues.some((i) => i.code === 'CD_COPE_PROD')).toBe(true);
  });
  it('COPE-06 בלי cope — main.cope לא קיים (הפרט המוכן לא משתנה)', () => {
    const s = siteOf()!;
    const base = structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail;
    expect(buildDetail(s, base).main.cope).toBeUndefined();
  });
  it('COPE-07 עומק גדול מגובה הקורה / אורך גדול מהקטע ⇒ שגיאה בעברית ובלי cope', () => {
    const s = siteOf()!;
    const r1 = buildDetail(s, withCope({ topD: '500' }));
    expect(r1.errors.K1).toMatch(/עומק/);
    expect(r1.main.cope).toBeUndefined();
    const r2 = buildDetail(s, withCope({ topC: '100000' }));
    expect(r2.errors.K1).toMatch(/אורך/);
  });
  it('COPE-08 קיטום רדוד מעובי האגף ⇒ אזהרת CD_COPE', () => {
    const r = buildDetail(siteOf()!, withCope({ topD: '5' }));
    expect(r.issues.some((i) => i.code === 'CD_COPE')).toBe(true);
  });
  it('COPE-09 פרופיל שאינו I ⇒ שגיאה', () => {
    const m = d.members.find((x) => /^(RHS|SHS|CHS)/.test(x.profile) && x.kind !== 'purlin');
    if (!m) return;
    const s = findSite(d.members, m, 'start');
    if (!s || s.cross || s.mid) return;
    expect(buildDetail(s, withCope({})).errors.K1).toMatch(/I/);
  });
});

import { computeFabrication } from '../src/fab/marks';
import { partSheet } from '../src/drawing/part';
import { newSheet } from '../src/drawing/sheet';

describe('COPE S3 מקצה לקצה: מודל נגזר, סימון, שרטוט חלק', () => {
  const p0 = newProject('cp2', defaultBuilding());
  const d0 = generate(p0);
  const pick = () => { for (const m of d0.members.filter((x) => /^(IPE|HEA|HEB|HEM|INP)/.test(x.profile) && x.kind !== 'purlin')) for (const e of ['start', 'end'] as const) { const s = findSite(d0.members, m, e); if (s && !s.cross && !s.mid) return { m, e, s }; } return null; };
  it('COPE-10 הפרט מוחל: member.cope במודל הנגזר, החתימה משתנה, ההערה בשרטוט החלק', () => {
    const t = pick()!;
    const det = structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail;
    det.ops = [...det.ops, { k: 'cope', id: 'K1', topC: '100', topD: '40', botC: '', botD: '', r: '0' } as DetailOp];
    const p1 = { ...p0, customDetails: [det], detailAssign: { [t.s.key]: det.id } };
    const d1 = generate(p1);
    const m1 = d1.byId.get(t.m.id)!;
    const ce = t.e === 'start' ? m1.cope?.start : m1.cope?.end;
    expect(ce?.top).toEqual({ c: 100, d: 40 });
    // לאלמנטים אחרים אין cope
    expect(d1.members.filter((x) => x.cope && x.id !== t.m.id).length).toBe(0);
    // החתימה: לחלק עם cope סימון שונה מהחלק בלי
    const f0 = computeFabrication(p0, d0), f1 = computeFabrication(p1, d1);
    const part1 = f1.parts.find((x) => x.memberId === t.m.id)!;
    const part0 = f0.parts.find((x) => x.memberId === t.m.id)!;
    expect(part1.signature ?? part1.mark).not.toBe(part0.signature ?? part0.mark);
    // שרטוט חלק: ההערה
    const sh = newSheet('A3', {} as never, 10);
    const txt = JSON.stringify(partSheet(sh, f1, d1, part1.mark)) + JSON.stringify(sh.ents);
    expect(txt).toMatch(/cope/);
    // מבט החזית: מידות הקיטום (אורך 100, עומק 40) כטקסט מידה, ומדרגה בקו מתאר — יותר קווי מתאר מבחלק בלי קיטום
    const dimTxt = sh.ents.filter((e) => e.k === 'text' && e.layer === 'DIM').map((e) => (e as { s: string }).s);
    expect(dimTxt).toContain('100');
    expect(dimTxt).toContain('40');
    const sh0 = newSheet('A3', {} as never, 10);
    partSheet(sh0, f0, d0, part0.mark);
    const outl = (x: typeof sh) => x.ents.filter((e) => e.k === 'line' && e.layer === 'OUTLINE').length;
    expect(outl(sh)).toBeGreaterThan(outl(sh0));
    expect(sh0.ents.filter((e) => e.k === 'text' && (e as { s: string }).s === '40' && e.layer === 'DIM').length).toBe(0);
  });
});
