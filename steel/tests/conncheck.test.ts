/** CHK-01..03: בדיקת חוזק ראשונית (EN 1993-1-8 — לא אומת מול הנוסח): ערכי יד, עקביות ומחבר אמיתי */
import { describe, expect, it } from 'vitest';
import { boltBearingRd, boltShearRd, boltTensionRd, checkConn, weldRdPerMm, CAPACITY_VERIFIED } from '../src/geometry/connCheck';
import { buildDetail, detailPresets, presetFits } from '../src/geometry/detail';
import { libSites } from './libSites';

describe('CHK בדיקת חוזק ראשונית', () => {
  it('CHK-01: ערכי יד לגזירה/מתיחה — M20 8.8: Fv=94.08kN, Ft=141.12kN; M16 8.8: Fv=60.29kN; 10.9: αv=0.5', () => {
    expect(boltShearRd(20, '8.8') / 1000).toBeCloseTo(94.08, 2);
    expect(boltTensionRd(20, '8.8') / 1000).toBeCloseTo(141.12, 2);
    expect(boltShearRd(16, '8.8') / 1000).toBeCloseTo(60.29, 2);
    expect(boltShearRd(20, '10.9') / 1000).toBeCloseTo((0.5 * 1000 * 245) / 1.25 / 1000, 3);
    expect(boltShearRd(99, '8.8')).toBeNaN();
  });
  it('CHK-02: ריתוך S355 a=5: 251.5·5 N/mm; S235 a=5 קטן יותר; מעיכה עולה עם השפה', () => {
    expect(weldRdPerMm(5, 'S355')).toBeCloseTo((490 / (Math.sqrt(3) * 0.9 * 1.25)) * 5, 6);
    expect(weldRdPerMm(5, 'S235')).toBeLessThan(weldRdPerMm(5, 'S355'));
    const a = boltBearingRd(20, 22, 10, 30, '8.8', 'S355'), b = boltBearingRd(20, 22, 10, 50, '8.8', 'S355');
    expect(b).toBeGreaterThan(a);
    expect(boltBearingRd(20, 22, 20, 50, '8.8', 'S355')).toBeCloseTo(2 * b, 6); // פרופורציונלי לעובי
    expect(CAPACITY_VERIFIED).toBe(false);
  });
  const { sites } = libSites[0]![1]();
  const det = detailPresets().find((x) => x.id === 'lib-flush-end')!;
  it('CHK-03: פלטת קצה קומפקטית — 4 ברגים: ניצולת גזירה = V/4/Fv, גדלה עם העומס; אפס עומס ⇒ ניצולת 0', () => {
    const s = sites.find((x) => presetFits(det, x))!; const r = buildDetail(s, det);
    const c0 = checkConn(det, r, { V: 0, N: 0, steel: 'S355' });
    expect(c0.maxUtil).toBe(0); expect(c0.verified).toBe(false);
    const c1 = checkConn(det, r, { V: 100, N: 0, steel: 'S355' });
    const shear = c1.rows.find((x) => x.id.startsWith('shear'))!;
    expect(shear.util).toBeCloseTo(100 / 4 / (boltShearRd(16, '8.8') / 1000), 3);
    const c2 = checkConn(det, r, { V: 400, N: 50, steel: 'S355' });
    expect(c2.maxUtil).toBeGreaterThan(c1.maxUtil);
    expect(c2.rows.some((x) => x.id.startsWith('tension'))).toBe(true);
    expect(c2.rows.some((x) => x.id === 'weld-total')).toBe(true);
    expect(c1.rows.every((x) => Number.isFinite(x.util))).toBe(true);
  });
});
