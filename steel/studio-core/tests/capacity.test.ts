/** CAP: קיבולת לפי EN 1993-1-8 — ערכים ידניים מול הנוסחאות */
import { describe, expect, it } from 'vitest';
import { boltFv, boltFt, boltFpC, boltFb, weldFvwd, capacityCheck, tStubRd, blockTearingRd, boltBp } from '../capacity';
import { checkConn } from '../../src/geometry/connCheck';
import { boltShearRd, boltTensionRd } from '../../src/geometry/connCheck';
import { createEngineStudio, memoryStorage } from '../engine-adapter';

describe('CAP קיבולת', () => {
  it('CAP-01 ערכי בורג ידועים: M20 8.8 Fv=0.6·800·245/1.25=94.08kN, Ft=0.9·800·245/1.25=141.12kN, Fp,C=0.7·800·245=137.2kN', () => {
    expect(boltFv(20, '8.8')).toBeCloseTo(94080, 0); expect(boltFt(20, '8.8')).toBeCloseTo(141120, 0); expect(boltFpC(20, '8.8')).toBeCloseTo(137200, 0);
    expect(boltFv(16, '10.9')).toBeCloseTo(0.5 * 1000 * 157 / 1.25, 0); // αv=0.5 ל-10.9
  });
  it('CAP-02 עקבי עם checkConn הישן לגזירה/מתיחה', () => {
    for (const d of [12, 16, 20, 24]) for (const g of ['4.6', '8.8', '10.9']) { expect(boltFv(d, g)).toBeCloseTo(boltShearRd(d, g), 3); expect(boltFt(d, g)).toBeCloseTo(boltTensionRd(d, g), 3); }
  });
  it('CAP-03 מעיכה ידנית: d=20,d0=22,t=10,e=40,p=70,8.8,S355', () => {
    const e = 40, p = 70, d0 = 22, ad = Math.min(e / (3 * d0), p / (3 * d0) - 0.25), ab = Math.min(ad, 800 / 490, 1), k1 = Math.min(2.8 * e / d0 - 1.7, 1.4 * p / d0 - 1.7, 2.5);
    expect(boltFb(20, d0, 10, e, p, '8.8', 'S355')).toBeCloseTo(k1 * ab * 490 * 20 * 10 / 1.25, 3);
    expect(boltFb(20, d0, 10, e, p, '8.8', 'S355', 0.8)).toBeCloseTo(0.8 * boltFb(20, d0, 10, e, p, '8.8', 'S355'), 6);
  });
  it('CAP-04 ריתוך: fvw,d S355 = 490/(√3·0.9·1.25)', () => { expect(weldFvwd('S355')).toBeCloseTo(490 / (Math.sqrt(3) * 0.9 * 1.25), 6); });
  it('CAP-05 הרצה על מחבר אמיתי: שורות, הנחות, ולא נבדק מוצהרים; עומס כפול ⇒ ניצולת כפולה (גזירה)', () => {
    const a = createEngineStudio(memoryStorage()); let done = 0;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && /fin-web|endplate/.test(x.id)); if (!c) continue;
      const b = a.build(j.id, a.getConnector(c.id)!), r1 = capacityCheck(b, { steel: 'S355', V: 20, N: 0, category: 'A' }), r2 = capacityCheck(b, { steel: 'S355', V: 40, N: 0, category: 'A' });
      expect(r1.rows.length).toBeGreaterThan(0); expect(r1.assumptions.length).toBeGreaterThan(3); expect(r1.notChecked.length).toBeGreaterThan(5);
      const s1 = r1.rows.find((x) => x.id.startsWith('shear'))!, s2 = r2.rows.find((x) => x.id.startsWith('shear'))!; expect(s2.util / s1.util).toBeCloseTo(2, 6);
      const sl = capacityCheck(b, { steel: 'S355', V: 20, N: 5, category: 'C', frictionClass: 'B' }); expect(sl.rows.some((x) => x.id.startsWith('tension'))).toBe(true);
      done++; if (done >= 3) break; }
    expect(done).toBeGreaterThan(0); void checkConn;
  });
});

import { buildHandoff } from '../handoff';
describe('HND חבילה למהנדס', () => {
  it('HND-01 הדוח כולל הצהרת טרום-תכן, קלטים, ממצאים, קיבולת, הנחות, "לא נבדק", מקורות וחתימה; אחרי התיקון אין חסם קצה', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-fin-web'); if (!c) continue;
      const h = a.handoff(j.id, a.getConnector(c.id)!, { steel: 'S355', V: 30, N: 0, category: 'A' });
      for (const s of ['טרום-תכן – לאשר מול מהנדס', '## 1. קלטי תכן', '## 3. ממצאי גיאומטריה', '## 4. בדיקת קיבולת', 'הנחות החישוב', '## 5. מה לא נבדק', '## 6. מקורות', '## 8. אישור מהנדס', 'EN 1993-1-8']) expect(h.markdown).toContain(s);
      expect(h.blockers.some((x) => x.includes('EDGE_MIN'))).toBe(false); expect(typeof h.ready).toBe('boolean'); seen = true; break; }
    expect(seen).toBe(true); void buildHandoff;
  });
  it('HND-02 מפגש לא קיים נכשל בבירור', () => {
    const a = createEngineStudio(memoryStorage()); const j = a.listJoints()[0];
    expect(() => a.handoff('nope', a.getConnector(a.listConnectors(j.id)[0].id)!, { steel: 'S355', V: 1, N: 0, category: 'A' })).toThrow(/לא נמצא/);
  });
});

describe('CAP2 מומנט, T-stub, block tearing, עקיצה', () => {
  it('CAP-06 T-stub ידני: leff=100,m=40,e=50,tf=20,S355,2×M20 8.8 ⇒ מצב 2, F=(2·3.55e6+50·282240)/90', () => {
    const T = tStubRd(100, 100, 40, 50, 20, 'S355', 2 * boltFt(20, '8.8'));
    expect(T.F1).toBeCloseTo(4 * 3.55e6 / 40, 3); expect(T.F2).toBeCloseTo((2 * 3.55e6 + 50 * 282240) / 90, 2); expect(T.mode).toBe(2); expect(T.F).toBeCloseTo(235689.3, 0);
  });
  it('CAP-07 block tearing ידני (3.10): Ant=300, Anv=1500, S355', () => {
    expect(blockTearingRd(300, 1500, 'S355', true)).toBeCloseTo(0.5 * 490 * 300 / 1.25 + 355 * 1500 / Math.sqrt(3), 3);
    expect(blockTearingRd(300, 1500, 'S355', false)).toBeCloseTo(490 * 300 / 1.25 + 355 * 1500 / Math.sqrt(3), 3);
  });
  it('CAP-08 Bp,Rd ידני M20, t=10, S355; M14 אין dm ⇒ NaN', () => {
    expect(boltBp(20, 10, 'S355')).toBeCloseTo(0.6 * Math.PI * 31.31 * 10 * 490 / 1.25, 2); expect(boltBp(14, 10, 'S355')).toBeNaN();
  });
  it('CAP-09 מומנט מעלה את הגזירה לבורג, ועם M=0 התוצאה זהה לבלי M', () => {
    const a = createEngineStudio(memoryStorage()); let done = 0;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-fin-web'); if (!c) continue;
      const b = a.build(j.id, a.getConnector(c.id)!), get = (M?: number) => capacityCheck(b, { steel: 'S355', V: 30, N: 0, category: 'A', M }).rows.find((r) => r.id.startsWith('shear'))!;
      expect(get(0).util).toBeCloseTo(get(undefined).util, 9); expect(get(5).util).toBeGreaterThan(get(0).util); expect(get(5).label).toContain('מומנט'); done++; break; }
    expect(done).toBe(1);
  });
  it('CAP-10 fin plate: block tearing מחושב ללא התנגשות עם הנחות; עם N ו-plateBending ללא ריתוך מזוהה מוצהר ולא נעלם', () => {
    const a = createEngineStudio(memoryStorage()); let blk = 0, pun = 0, ts = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) {
      const b = a.build(j.id, a.getConnector(c.id)!), r = capacityCheck(b, { steel: 'S355', V: 30, N: 10, category: 'A', plateBending: true });
      blk += r.rows.filter((x) => x.id.startsWith('block')).length; pun += r.rows.filter((x) => x.id.startsWith('punch')).length; ts += r.rows.filter((x) => x.id.startsWith('tstub')).length;
      for (const x of r.rows) { expect(Number.isFinite(x.demand)).toBe(true); expect(x.util).toBeGreaterThanOrEqual(0); }
    }
    expect(blk).toBeGreaterThan(0); expect(pun).toBeGreaterThan(0); expect(ts).toBeGreaterThan(0);
  });
});
