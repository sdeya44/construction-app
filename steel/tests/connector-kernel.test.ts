import { describe, expect, it } from 'vitest';
import { checkPoly, fail, nearAng, nearLen, ok, polyOf, TOL } from '../src/connector/kernel';
import { fromKernelVec3, plateContour, toAppPoly, toKernelVec3 } from '../src/connector/adapters';
import { platePoly } from '../src/geometry/detail';

describe('ליבת מחברים (kernel)', () => {
  it('KRN-01: סבולות ותוצאות', () => {
    expect(TOL).toEqual({ len: 0.1, ang: 0.01 });
    expect(nearLen(10, 10.09)).toBe(true);
    expect(nearLen(10, 10.2)).toBe(false);
    expect(nearAng(45, 45.009)).toBe(true);
    expect(ok(3).ok).toBe(true);
    const f = fail('X-01', 'שגיאה');
    expect(f.ok).toBe(false);
    if (!f.ok) expect(f.errors[0]).toEqual({ code: 'X-01', text: 'שגיאה' });
  });
  it('KRN-02: ולידציית מתאר', () => {
    expect(checkPoly(polyOf([[0, 0], [10, 0], [0, 10]]))).toEqual([]);
    expect(checkPoly(polyOf([[0, 0], [1, 1]])).map((m) => m.code)).toContain('POLY-N');
    expect(checkPoly({ pts: [[0, 0], [1, 0], [0, 1]], bulge: [0] }).map((m) => m.code)).toContain('POLY-BULGE');
    expect(checkPoly(polyOf([[0, 0], [NaN, 0], [0, 1]])).map((m) => m.code)).toContain('POLY-NUM');
  });
  it('KRN-03: מתאמים — הלוך-חזור זהה', () => {
    const v = [1.5, -2, 300] as const;
    expect(fromKernelVec3(v)).toEqual({ x: 1.5, y: -2, z: 300 });
    expect(toKernelVec3(fromKernelVec3(v))).toEqual([1.5, -2, 300]);
    for (const [shape, ch, cor] of [['rect', 0, [false, false, false, false]], ['cham', 12, [true, false, true, false]], ['tri', 0, [false, false, false, false]], ['round', 0, [false, false, false, false]]] as const) {
      const app = platePoly(shape, 120, 200, ch, [...cor]);
      const back = toAppPoly(plateContour(shape, 120, 200, ch, [...cor]));
      expect(back).toEqual(app);
    }
    expect(toAppPoly({ pts: [[0, 0], [1, 0], [0, 1]], bulge: [0, 0.4, 0] })).toBeNull();
  });
});
