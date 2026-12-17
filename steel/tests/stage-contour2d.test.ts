
import { describe, expect, it } from 'vitest';

import type {
  Poly,
  Result,
  Vec2
} from '../src/connector/kernel';

import {
  polyOf
} from '../src/connector/kernel';

import {
  rectPoly,
  circlePoly,
  polyArea,
  polyPerimeter,
  polyBounds,
  isSimple,
  chamferCorners,
  filletCorners,
  offsetPoly
} from '../src/connector/stages/contour2d';

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(
      result.errors.map(e => `${e.code}: ${e.text}`).join('; ')
    );
  }

  return result.value;
}

function expectError<T>(
  result: Result<T>,
  code: string
): void {
  expect(result.ok).toBe(false);

  if (!result.ok) {
    expect(result.errors[0].code).toBe(code);
    expect(result.errors[0].text.length).toBeGreaterThan(0);
  }
}

function expectPoint(actual: Vec2, expected: Vec2): void {
  expect(actual[0]).toBeCloseTo(expected[0], 6);
  expect(actual[1]).toBeCloseTo(expected[1], 6);
}

function expectPoints(
  actual: readonly Vec2[],
  expected: readonly Vec2[]
): void {
  expect(actual.length).toBe(expected.length);

  expected.forEach((q, i) => {
    expectPoint(actual[i], q);
  });
}

function rectangle(): Poly {
  return unwrap(rectPoly(100, 50));
}

function lShape(): Poly {
  return polyOf([
    [0, 0],
    [100, 0],
    [100, 40],
    [40, 40],
    [40, 100],
    [0, 100]
  ]);
}

describe('S2 — contour2d', () => {

  it('S2-01 — יצירת מלבן לפי החוזה', () => {
    const p = rectangle();

    expect(p.pts).toEqual([
      [0, 0],
      [100, 0],
      [100, 50],
      [0, 50]
    ]);

    expect(p.bulge).toEqual([0, 0, 0, 0]);
  });

  it('S2-02 — שטח מלבן', () => {
    expect(polyArea(rectangle())).toBeCloseTo(5000, 6);
  });

  it('S2-03 — היקף מלבן', () => {
    expect(polyPerimeter(rectangle())).toBeCloseTo(300, 6);
  });

  it('S2-04 — תחום מלבן', () => {
    expect(polyBounds(rectangle())).toEqual({
      min: [0, 0],
      max: [100, 50]
    });
  });

  it('S2-05 — מידות מלבן לא תקינות', () => {
    expectError(rectPoly(0, 5), 'S2-DIM');
    expectError(rectPoly(-1, 5), 'S2-DIM');
    expectError(rectPoly(5, -1), 'S2-DIM');
    expectError(rectPoly(NaN, 5), 'S2-DIM');
    expectError(rectPoly(5, Infinity), 'S2-DIM');
  });

  it('S2-06 — יצירת עיגול משתי קשתות', () => {
    const p = unwrap(circlePoly(10));

    expect(p.pts).toEqual([[-10, 0], [10, 0]]);
    expect(p.bulge).toEqual([1, 1]);
  });

  it('S2-07 — שטח עיגול', () => {
    const p = unwrap(circlePoly(10));

    expect(polyArea(p)).toBeCloseTo(100 * Math.PI, 6);
  });

  it('S2-08 — היקף עיגול', () => {
    const p = unwrap(circlePoly(10));

    expect(polyPerimeter(p)).toBeCloseTo(20 * Math.PI, 6);
  });

  it('S2-09 — תחום עיגול כולל קצוות הקשתות', () => {
    const bounds = polyBounds(unwrap(circlePoly(10)));

    expectPoint(bounds.min, [-10, -10]);
    expectPoint(bounds.max, [10, 10]);
  });

  it('S2-10 — רדיוס עיגול לא תקין', () => {
    expectError(circlePoly(0), 'S2-DIM');
    expectError(circlePoly(-5), 'S2-DIM');
    expectError(circlePoly(NaN), 'S2-NUM');
    expectError(circlePoly(Infinity), 'S2-NUM');
  });

  it('S2-11 — קיטום פינה אחת במלבן', () => {
    const p = unwrap(
      chamferCorners(rectangle(), [0, 0, 10, 0])
    );

    expectPoints(p.pts, [
      [0, 0],
      [100, 0],
      [100, 40],
      [90, 50],
      [0, 50]
    ]);

    expect(p.bulge).toEqual([0, 0, 0, 0, 0]);

    expect(polyArea(p)).toBeCloseTo(4950, 6);

    expect(polyPerimeter(p)).toBeCloseTo(
      300 - 20 + 10 * Math.SQRT2,
      6
    );
  });

  it('S2-12 — עיגול פינה אחת במלבן', () => {
    const p = unwrap(
      filletCorners(rectangle(), [0, 0, 10, 0])
    );

    expectPoints(p.pts, [
      [0, 0],
      [100, 0],
      [100, 40],
      [90, 50],
      [0, 50]
    ]);

    expect(p.bulge[0]).toBe(0);
    expect(p.bulge[1]).toBe(0);
    expect(p.bulge[2]).toBeCloseTo(
      Math.tan(Math.PI / 8),
      6
    );
    expect(p.bulge[3]).toBe(0);
    expect(p.bulge[4]).toBe(0);

    expect(polyArea(p)).toBeCloseTo(
      5000 - (100 - 25 * Math.PI),
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      280 + 5 * Math.PI,
      6
    );
  });

  it('S2-13 — קיטום גדול מאורך קטע סמוך', () => {
    const result = chamferCorners(
      rectangle(),
      [0, 0, 60, 0]
    );

    expectError(result, 'S2-TOO-BIG');

    if (!result.ok) {
      expect(result.errors[0].text).toContain('קודקוד');
      expect(result.errors[0].text).toContain('3');
    }
  });

  it('S2-14 — רדיוס גדול מאורך קטע סמוך', () => {
    expectError(
      filletCorners(rectangle(), [0, 0, 60, 0]),
      'S2-TOO-BIG'
    );
  });

  it('S2-15 — סכום רגלי קיטום גדול מאורך הקטע', () => {
    expectError(
      chamferCorners(rectangle(), [0, 30, 30, 0]),
      'S2-TOO-BIG'
    );
  });

  it('S2-16 — סכום רגלי עיגול גדול מאורך הקטע', () => {
    expectError(
      filletCorners(rectangle(), [0, 30, 30, 0]),
      'S2-TOO-BIG'
    );
  });

  it('S2-17 — מערך מידות באורך שגוי', () => {
    expectError(
      chamferCorners(rectangle(), [1, 2]),
      'S2-LEN'
    );

    expectError(
      filletCorners(rectangle(), [1, 2, 3]),
      'S2-LEN'
    );
  });

  it('S2-18 — מתאר בכיוון השעון', () => {
    const p = polyOf([
      [0, 0],
      [0, 50],
      [100, 50],
      [100, 0]
    ]);

    expect(polyArea(p)).toBeCloseTo(-5000, 6);

    expectError(
      chamferCorners(p, [1, 1, 1, 1]),
      'S2-ORIENT'
    );

    expectError(
      filletCorners(p, [1, 1, 1, 1]),
      'S2-ORIENT'
    );

    expectError(offsetPoly(p, 5), 'S2-ORIENT');
  });

  it('S2-19 — דחיית פעולות על מתאר עם קשתות', () => {
    const p = unwrap(circlePoly(10));

    expectError(isSimple(p), 'S2-ARC');
    expectError(offsetPoly(p, 5), 'S2-ARC');
    expectError(chamferCorners(p, [1, 1]), 'S2-ARC');
    expectError(filletCorners(p, [1, 1]), 'S2-ARC');
  });

  it('S2-20 — היסט מלבן החוצה', () => {
    const p = unwrap(offsetPoly(rectangle(), 5));

    expectPoints(p.pts, [
      [-5, -5],
      [105, -5],
      [105, 55],
      [-5, 55]
    ]);

    expect(polyArea(p)).toBeCloseTo(6600, 6);
    expect(polyPerimeter(p)).toBeCloseTo(340, 6);
  });

  it('S2-21 — היסט מלבן פנימה', () => {
    const p = unwrap(offsetPoly(rectangle(), -5));

    expectPoints(p.pts, [
      [5, 5],
      [95, 5],
      [95, 45],
      [5, 45]
    ]);

    expect(polyArea(p)).toBeCloseTo(3600, 6);
    expect(polyPerimeter(p)).toBeCloseTo(260, 6);
  });

  it('S2-22 — קריסת מתאר בהיסט פנימה', () => {
    expectError(
      offsetPoly(rectangle(), -30),
      'S2-COLLAPSE'
    );

    expectError(
      offsetPoly(rectangle(), -25),
      'S2-COLLAPSE'
    );

    expectError(
      offsetPoly(rectangle(), -100),
      'S2-COLLAPSE'
    );
  });

  it('S2-23 — זיהוי מתאר פרפר', () => {
    const p = polyOf([
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10]
    ]);

    expect(unwrap(isSimple(p))).toBe(false);
  });

  it('S2-24 — מלבן הוא מתאר פשוט', () => {
    expect(unwrap(isSimple(rectangle()))).toBe(true);
  });

  it('S2-25 — פרמטרים לא סופיים', () => {
    expectError(
      offsetPoly(rectangle(), NaN),
      'S2-NUM'
    );

    expectError(
      offsetPoly(rectangle(), Infinity),
      'S2-NUM'
    );

    expectError(
      chamferCorners(rectangle(), [0, NaN, 0, 0]),
      'S2-NUM'
    );

    expectError(
      filletCorners(rectangle(), [0, Infinity, 0, 0]),
      'S2-NUM'
    );
  });

  it('S2-26 — קואורדינטות לא סופיות', () => {
    const p = polyOf([
      [0, 0],
      [Infinity, 0],
      [10, 10],
      [0, 10]
    ]);

    expectError(isSimple(p), 'S2-NUM');
    expectError(offsetPoly(p, 5), 'S2-NUM');
    expectError(chamferCorners(p, [1, 1, 1, 1]), 'S2-NUM');
    expectError(filletCorners(p, [1, 1, 1, 1]), 'S2-NUM');
  });

  it('S2-27 — ערך bulge לא סופי', () => {
    const p: Poly = {
      pts: rectangle().pts,
      bulge: [0, NaN, 0, 0]
    };

    expectError(isSimple(p), 'S2-NUM');
    expectError(offsetPoly(p, 5), 'S2-NUM');
  });

  it('S2-28 — משולש ישר זווית', () => {
    const p = polyOf([
      [0, 0],
      [30, 0],
      [0, 40]
    ]);

    expect(polyArea(p)).toBeCloseTo(600, 6);
    expect(polyPerimeter(p)).toBeCloseTo(120, 6);
    expect(unwrap(isSimple(p))).toBe(true);
  });

  it('S2-29 — היסט משולש החוצה', () => {
    const p = polyOf([
      [0, 0],
      [30, 0],
      [0, 40]
    ]);

    const result = unwrap(offsetPoly(p, 5));

    expectPoints(result.pts, [
      [-5, -5],
      [40, -5],
      [-5, 55]
    ]);

    expect(polyArea(result)).toBeCloseTo(1350, 6);
  });

  it('S2-30 — מתאר L קעור', () => {
    const p = lShape();

    expect(polyArea(p)).toBeCloseTo(6400, 6);
    expect(polyPerimeter(p)).toBeCloseTo(400, 6);
    expect(unwrap(isSimple(p))).toBe(true);
  });

  it('S2-31 — עיגול פינה קעורה עם bulge שלילי', () => {
    const p = unwrap(
      filletCorners(lShape(), [0, 0, 0, 10, 0, 0])
    );

    expectPoints(p.pts, [
      [0, 0],
      [100, 0],
      [100, 40],
      [50, 40],
      [40, 50],
      [40, 100],
      [0, 100]
    ]);

    expect(p.bulge[3]).toBeCloseTo(
      -Math.tan(Math.PI / 8),
      6
    );

    expect(polyArea(p)).toBeCloseTo(
      6400 + 100 - 25 * Math.PI,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      380 + 5 * Math.PI,
      6
    );
  });

  it('S2-32 — קיטום פינה קעורה', () => {
    const p = unwrap(
      chamferCorners(lShape(), [0, 0, 0, 10, 0, 0])
    );

    expect(polyArea(p)).toBeCloseTo(6450, 6);
    expect(unwrap(isSimple(p))).toBe(true);
  });

  it('S2-33 — קיטום כל ארבע הפינות', () => {
    const p = unwrap(
      chamferCorners(rectangle(), [10, 10, 10, 10])
    );

    expect(p.pts.length).toBe(8);

    expectPoints(p.pts, [
      [0, 10],
      [10, 0],
      [90, 0],
      [100, 10],
      [100, 40],
      [90, 50],
      [10, 50],
      [0, 40]
    ]);

    expect(polyArea(p)).toBeCloseTo(4800, 6);

    expect(polyPerimeter(p)).toBeCloseTo(
      220 + 40 * Math.SQRT2,
      6
    );

    expect(unwrap(isSimple(p))).toBe(true);
  });

  it('S2-34 — עיגול כל ארבע הפינות', () => {
    const p = unwrap(
      filletCorners(rectangle(), [10, 10, 10, 10])
    );

    expect(p.pts.length).toBe(8);

    expect(polyArea(p)).toBeCloseTo(
      4600 + 100 * Math.PI,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      220 + 20 * Math.PI,
      6
    );

    for (let i = 0; i < 8; i++) {
      expect(p.bulge[i]).toBeCloseTo(
        i % 2 === 0 ? Math.tan(Math.PI / 8) : 0,
        6
      );
    }
  });

  it('S2-35 — היסט מתאר L החוצה', () => {
    const p = unwrap(offsetPoly(lShape(), 5));

    expectPoints(p.pts, [
      [-5, -5],
      [105, -5],
      [105, 45],
      [45, 45],
      [45, 105],
      [-5, 105]
    ]);

    expect(polyArea(p)).toBeCloseTo(8500, 6);
    expect(unwrap(isSimple(p))).toBe(true);
  });

  it('S2-36 — היסט מתאר L פנימה', () => {
    const p = unwrap(offsetPoly(lShape(), -5));

    expectPoints(p.pts, [
      [5, 5],
      [95, 5],
      [95, 35],
      [35, 35],
      [35, 95],
      [5, 95]
    ]);

    expect(polyArea(p)).toBeCloseTo(4500, 6);
    expect(unwrap(isSimple(p))).toBe(true);
  });

  it('S2-37 — שטח עיגול בכיוון השעון', () => {
    const p: Poly = {
      pts: [[-10, 0], [10, 0]],
      bulge: [-1, -1]
    };

    expect(polyArea(p)).toBeCloseTo(
      -100 * Math.PI,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      20 * Math.PI,
      6
    );

    const bounds = polyBounds(p);

    expectPoint(bounds.min, [-10, -10]);
    expectPoint(bounds.max, [10, 10]);
  });

  it('S2-38 — תחום חצי עיגול', () => {
    const p: Poly = {
      pts: [[-10, 0], [10, 0]],
      bulge: [1, 0]
    };

    const bounds = polyBounds(p);

    expectPoint(bounds.min, [-10, -10]);
    expectPoint(bounds.max, [10, 0]);

    expect(polyArea(p)).toBeCloseTo(
      50 * Math.PI,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      20 + 10 * Math.PI,
      6
    );
  });

  it('S2-39 — קשת גדולה מ-180 מעלות', () => {
    const p: Poly = {
      pts: [[10, 0], [0, -10]],
      bulge: [Math.tan(3 * Math.PI / 8), 0]
    };

    const bounds = polyBounds(p);

    expectPoint(bounds.min, [-10, -10]);
    expectPoint(bounds.max, [10, 10]);

    expect(polyArea(p)).toBeCloseTo(
      75 * Math.PI + 50,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      15 * Math.PI + 10 * Math.SQRT2,
      6
    );
  });

  it('S2-40 — קשת שלילית גדולה מ-180 מעלות', () => {
    const p: Poly = {
      pts: [[0, -10], [10, 0]],
      bulge: [-Math.tan(3 * Math.PI / 8), 0]
    };

    const bounds = polyBounds(p);

    expectPoint(bounds.min, [-10, -10]);
    expectPoint(bounds.max, [10, 10]);

    expect(polyArea(p)).toBeCloseTo(
      -(75 * Math.PI + 50),
      6
    );
  });

  it('S2-41 — קיטום ועיגול במידה אפס', () => {
    const p = rectangle();

    const chamfered = unwrap(
      chamferCorners(p, [0, 0, 0, 0])
    );

    const rounded = unwrap(
      filletCorners(p, [0, 0, 0, 0])
    );

    expect(chamfered).toEqual(p);
    expect(rounded).toEqual(p);

    expect(chamfered).not.toBe(p);
    expect(rounded).not.toBe(p);
  });

  it('S2-42 — היסט אפס מחזיר מתאר חדש', () => {
    const p = rectangle();
    const result = unwrap(offsetPoly(p, 0));

    expect(result).toEqual(p);
    expect(result).not.toBe(p);
    expect(result.pts).not.toBe(p.pts);
    expect(result.bulge).not.toBe(p.bulge);
  });

  it('S2-43 — מידות פינה שליליות', () => {
    expectError(
      chamferCorners(rectangle(), [0, -1, 0, 0]),
      'S2-DIM'
    );

    expectError(
      filletCorners(rectangle(), [0, -1, 0, 0]),
      'S2-DIM'
    );
  });

  it('S2-44 — אורך מערך bulge לא תקין', () => {
    const p: Poly = {
      pts: rectangle().pts,
      bulge: [0, 0]
    };

    expectError(isSimple(p), 'S2-LEN');
    expectError(offsetPoly(p, 5), 'S2-LEN');
  });

  it('S2-45 — קודקודים כפולים סמוכים', () => {
    const p = polyOf([
      [0, 0],
      [100, 0],
      [100, 0],
      [100, 50],
      [0, 50]
    ]);

    expectError(isSimple(p), 'S2-DEGENERATE');
    expectError(offsetPoly(p, 5), 'S2-DEGENERATE');
  });

  it('S2-46 — חפיפה בין קטעים סמוכים', () => {
    const p = polyOf([
      [0, 0],
      [100, 0],
      [50, 0],
      [100, 50],
      [0, 50]
    ]);

    expect(unwrap(isSimple(p))).toBe(false);
  });

  it('S2-47 — נגיעה בין קטעים לא סמוכים', () => {
    const p = polyOf([
      [0, 0],
      [100, 0],
      [100, 100],
      [50, 0],
      [0, 100]
    ]);

    expect(unwrap(isSimple(p))).toBe(false);
  });

  it('S2-48 — קטעים קולינאריים ללא חפיפה', () => {
    const p = polyOf([
      [0, 0],
      [50, 0],
      [100, 0],
      [100, 50],
      [0, 50]
    ]);

    expect(unwrap(isSimple(p))).toBe(true);

    const result = unwrap(offsetPoly(p, 5));

    expectPoints(result.pts, [
      [-5, -5],
      [50, -5],
      [105, -5],
      [105, 55],
      [-5, 55]
    ]);
  });

  it('S2-49 — שתי רגלי קיטום נפגשות בדיוק', () => {
    const p = unwrap(
      chamferCorners(rectangle(), [0, 25, 25, 0])
    );

    expectPoints(p.pts, [
      [0, 0],
      [75, 0],
      [100, 25],
      [75, 50],
      [0, 50]
    ]);

    expect(polyArea(p)).toBeCloseTo(4375, 6);
    expect(unwrap(isSimple(p))).toBe(true);
  });

  it('S2-50 — שתי קשתות משיקות נפגשות בדיוק', () => {
    const p = unwrap(
      filletCorners(rectangle(), [0, 25, 25, 0])
    );

    expect(p.pts.length).toBe(5);

    expectPoints(p.pts, [
      [0, 0],
      [75, 0],
      [100, 25],
      [75, 50],
      [0, 50]
    ]);

    expect(p.bulge[1]).toBeCloseTo(
      Math.tan(Math.PI / 8),
      6
    );

    expect(p.bulge[2]).toBeCloseTo(
      Math.tan(Math.PI / 8),
      6
    );

    expect(polyArea(p)).toBeCloseTo(
      5000 - 1250 + 312.5 * Math.PI,
      6
    );
  });

  it('S2-51 — עיגול כל הפינות של ריבוע לעיגול', () => {
    const square = unwrap(rectPoly(20, 20));

    const p = unwrap(
      filletCorners(square, [10, 10, 10, 10])
    );

    expect(p.pts.length).toBe(4);

    expect(polyArea(p)).toBeCloseTo(
      100 * Math.PI,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      20 * Math.PI,
      6
    );

    const bounds = polyBounds(p);

    expectPoint(bounds.min, [0, 0]);
    expectPoint(bounds.max, [20, 20]);
  });

  it('S2-52 — עיגול פינה בזווית שאינה 90 מעלות', () => {
    const p = polyOf([
      [0, 0],
      [100, 0],
      [0, 100]
    ]);

    const result = unwrap(
      filletCorners(p, [0, 5, 0])
    );

    const leg = 5 * Math.tan(3 * Math.PI / 8);

    expectPoint(result.pts[1], [
      100 - leg,
      0
    ]);

    expectPoint(result.pts[2], [
      100 - leg / Math.SQRT2,
      leg / Math.SQRT2
    ]);

    expect(result.bulge[1]).toBeCloseTo(
      Math.tan(3 * Math.PI / 16),
      6
    );
  });

  it('S2-53 — שמירת דיוק במתאר מרוחק מהראשית', () => {
    const p = polyOf([
      [1e9, 1e9],
      [1e9 + 100, 1e9],
      [1e9 + 100, 1e9 + 50],
      [1e9, 1e9 + 50]
    ]);

    expect(polyArea(p)).toBeCloseTo(5000, 6);
    expect(polyPerimeter(p)).toBeCloseTo(300, 6);
  });

  it('S2-54 — קשת קטנה מאוד', () => {
    const p: Poly = {
      pts: [[0, 0], [100, 0], [100, 50], [0, 50]],
      bulge: [1e-8, 0, 0, 0]
    };

    expect(polyArea(p)).toBeCloseTo(
      5000 + 10000 * 1e-8 / 3,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(300, 6);
  });

  it('S2-55 — אין שינוי בקלט', () => {
    const pts: readonly Vec2[] = Object.freeze([
      Object.freeze([0, 0] as const),
      Object.freeze([100, 0] as const),
      Object.freeze([100, 50] as const),
      Object.freeze([0, 50] as const)
    ]);

    const p: Poly = Object.freeze({
      pts,
      bulge: Object.freeze([0, 0, 0, 0])
    });

    const values = Object.freeze([5, 5, 5, 5]);

    const before = JSON.stringify(p);
    const beforeValues = JSON.stringify(values);

    polyArea(p);
    polyPerimeter(p);
    polyBounds(p);
    isSimple(p);

    unwrap(chamferCorners(p, values));
    unwrap(filletCorners(p, values));
    unwrap(offsetPoly(p, 5));

    expect(JSON.stringify(p)).toBe(before);
    expect(JSON.stringify(values)).toBe(beforeValues);
  });

  it('S2-56 — דטרמיניזם של פעולות המתאר', () => {
    const p = rectangle();

    expect(
      filletCorners(p, [5, 10, 15, 0])
    ).toEqual(
      filletCorners(p, [5, 10, 15, 0])
    );

    expect(
      chamferCorners(p, [5, 10, 15, 0])
    ).toEqual(
      chamferCorners(p, [5, 10, 15, 0])
    );

    expect(offsetPoly(p, 5)).toEqual(offsetPoly(p, 5));
  });

  it('S2-57 — קריסת מתאר L בהיסט פנימה', () => {
    expectError(
      offsetPoly(lShape(), -20),
      'S2-COLLAPSE'
    );

    expectError(
      offsetPoly(lShape(), -30),
      'S2-COLLAPSE'
    );
  });

  it('S2-58 — מתאר עם פחות משלוש נקודות', () => {
    const p = polyOf([[0, 0], [10, 0]]);

    expectError(isSimple(p), 'S2-LEN');
    expectError(offsetPoly(p, 5), 'S2-LEN');
  });

  it('S2-59 — עיבוד קודקוד קולינארי', () => {
    const p = polyOf([
      [0, 0],
      [50, 0],
      [100, 0],
      [100, 50],
      [0, 50]
    ]);

    expectError(
      chamferCorners(p, [0, 5, 0, 0, 0]),
      'S2-DEGENERATE'
    );

    expectError(
      filletCorners(p, [0, 5, 0, 0, 0]),
      'S2-DEGENERATE'
    );
  });

  it('S2-60 — מתאר בעל 2000 קודקודים', () => {
    const n = 2000;
    const radius = 1000;

    const pts: Vec2[] = Array.from(
      { length: n },
      (_, i): Vec2 => {
        const a = 2 * Math.PI * i / n;

        return [
          radius * Math.cos(a),
          radius * Math.sin(a)
        ];
      }
    );

    const p = polyOf(pts);

    expect(unwrap(isSimple(p))).toBe(true);

    expect(polyArea(p)).toBeCloseTo(
      n * radius ** 2 * Math.sin(2 * Math.PI / n) / 2,
      6
    );

    expect(polyPerimeter(p)).toBeCloseTo(
      2 * n * radius * Math.sin(Math.PI / n),
      6
    );

    expect(unwrap(offsetPoly(p, 5)).pts.length).toBe(n);
  }, 1000);

});
