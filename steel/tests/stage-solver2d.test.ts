import { describe, expect, it } from 'vitest';
import type { Result, Vec2 } from '../src/connector/kernel';
import { solve2d } from '../src/connector/stages/solver2d';
import type {
  Constraint, SPoint, SolveResult
} from '../src/connector/stages/solver2d';

const pt = (id: string, x: number, y: number): SPoint => ({ id, x, y });

const fix = (p: string, x: number, y: number): Constraint =>
  ({ k: 'fix', p, x, y });

const dist = (a: string, b: string, d: number): Constraint =>
  ({ k: 'dist', a, b, d });

function solved(
  points: readonly SPoint[],
  constraints: readonly Constraint[]
): SolveResult {
  const r = solve2d(points, constraints);
  expect(r.ok).toBe(true);

  if (!r.ok) throw new Error(JSON.stringify(r.errors));

  return r.value;
}

function at(r: SolveResult, id: string, expected: Vec2): void {
  expect(Math.abs(r.points[id][0] - expected[0])).toBeLessThanOrEqual(1e-6);
  expect(Math.abs(r.points[id][1] - expected[1])).toBeLessThanOrEqual(1e-6);
}

function error(r: Result<SolveResult>, code: string): void {
  expect(r.ok).toBe(false);

  if (r.ok) throw new Error('ציפינו לשגיאה');

  expect(r.errors[0].code).toBe(code);
  expect(r.errors[0].text).toMatch(/[א-ת]/);
}

const radial = [pt('p0', 0, 0), pt('p1', 10, 5)];

const radialConstraints = [
  fix('p0', 0, 0),
  dist('p0', 'p1', 10)
];

describe('S5 – פותר אילוצים דו ממדי', () => {

  it('S5-01 מלבן מוגדר במלואו', () => {
    const p = [
      pt('p0', 0, 0), pt('p1', 95, 3),
      pt('p2', 98, 48), pt('p3', 2, 52)
    ];

    const c: Constraint[] = [
      fix('p0', 0, 0),
      { k: 'horiz', a: 'p0', b: 'p1' },
      { k: 'vert', a: 'p1', b: 'p2' },
      { k: 'horiz', a: 'p3', b: 'p2' },
      { k: 'vert', a: 'p0', b: 'p3' },
      dist('p0', 'p1', 100),
      dist('p1', 'p2', 50)
    ];

    const r = solved(p, c);

    at(r, 'p0', [0, 0]);
    at(r, 'p1', [100, 0]);
    at(r, 'p2', [100, 50]);
    at(r, 'p3', [0, 50]);

    expect(r).toMatchObject({
      dof: 0, status: 'ok', redundant: [], worst: null
    });

    expect(r.residual).toBeLessThanOrEqual(1e-10);
  });

  it('S5-02 חוסר אילוצים והיטל רדיאלי', () => {
    const r = solved(radial, radialConstraints);

    at(r, 'p0', [0, 0]);
    at(r, 'p1', [8.94427191, 4.472135955]);

    expect(r).toMatchObject({
      dof: 1, status: 'under', redundant: [], worst: null
    });
  });

  it('S5-03 עודף עקבי ואינדקס השורה התלויה', () => {
    const r = solved(radial, [
      ...radialConstraints, dist('p0', 'p1', 10)
    ]);

    at(r, 'p1', [8.94427191, 4.472135955]);

    expect(r).toMatchObject({
      dof: 1, status: 'redundant', redundant: [2], worst: null
    });
  });

  it('S5-04 מרחקים סותרים', () => {
    const r = solved(radial, [
      ...radialConstraints, dist('p0', 'p1', 20)
    ]);

    expect(r.status).toBe('conflict');
    expect(Math.abs(r.residual - 5)).toBeLessThanOrEqual(1e-6);
    expect([1, 2]).toContain(r.worst);
    expect(r.redundant).toEqual([]);
  });

  it('S5-05 זווית חתומה 45 מעלות', () => {
    const r = solved([
      pt('p0', 0, 0), pt('p1', 10, 0), pt('p2', 6, 6)
    ], [
      fix('p0', 0, 0),
      fix('p1', 10, 0),
      {
        k: 'angle',
        a1: 'p0', a2: 'p1', b1: 'p0', b2: 'p2',
        deg: 45
      },
      dist('p0', 'p2', 10)
    ]);

    at(r, 'p2', [7.071067812, 7.071067812]);
    expect(r).toMatchObject({ dof: 0, status: 'ok' });
  });

  it('S5-06 מקביל ומרחק', () => {
    const r = solved([
      pt('p0', 0, 0), pt('p1', 10, 0),
      pt('p2', 0, 5), pt('p3', 9, 6)
    ], [
      fix('p0', 0, 0), fix('p1', 10, 0), fix('p2', 0, 5),
      { k: 'parallel', a1: 'p0', a2: 'p1', b1: 'p2', b2: 'p3' },
      dist('p2', 'p3', 12)
    ]);

    at(r, 'p3', [12, 5]);
    expect(r).toMatchObject({ dof: 0, status: 'ok' });
  });

  it('S5-07 שני ניצבים באורך שווה', () => {
    const r = solved([
      pt('p0', 0, 0), pt('p1', 40, 0),
      pt('p2', 38, 35), pt('p3', 3, 28)
    ], [
      fix('p0', 0, 0), fix('p1', 40, 0),
      { k: 'perp', a1: 'p0', a2: 'p1', b1: 'p1', b2: 'p2' },
      dist('p1', 'p2', 30),
      { k: 'perp', a1: 'p0', a2: 'p1', b1: 'p0', b2: 'p3' },
      { k: 'equal', a1: 'p0', a2: 'p3', b1: 'p1', b2: 'p2' }
    ]);

    at(r, 'p2', [40, 30]);
    at(r, 'p3', [0, 30]);

    expect(r).toMatchObject({ dof: 0, status: 'ok' });
  });

  it('S5-08 חפיפת נקודות', () => {
    const r = solved([
      pt('p0', 0, 0), pt('p1', 10, 0), pt('p2', 11, 3)
    ], [
      fix('p0', 0, 0),
      fix('p1', 10, 0),
      { k: 'coinc', a: 'p1', b: 'p2' }
    ]);

    at(r, 'p2', [10, 0]);
    expect(r).toMatchObject({ dof: 0, status: 'ok' });
  });

  it('S5-09 מספרים לא סופיים בכל שדה מספרי', () => {
    error(solve2d([pt('a', NaN, 0)], []), 'S5-NUM');
    error(solve2d([pt('a', 0, Infinity)], []), 'S5-NUM');
    error(solve2d([], [fix('a', Infinity, 0)]), 'S5-NUM');
    error(solve2d(radial, [fix('p0', 0, -Infinity)]), 'S5-NUM');
    error(solve2d(radial, [dist('p0', 'p1', NaN)]), 'S5-NUM');

    error(solve2d(radial, [{
      k: 'angle',
      a1: 'p0', a2: 'p1', b1: 'p0', b2: 'p1',
      deg: Infinity
    }]), 'S5-NUM');
  });

  it('S5-10 גבולות ספירה', () => {
    error(solve2d([], []), 'S5-COUNT');

    const p = Array.from(
      { length: 201 }, (_, i) => pt('p' + i, i, 0)
    );

    error(solve2d(p, []), 'S5-COUNT');

    error(solve2d(radial,
      Array.from({ length: 1001 }, () => dist('p0', 'p1', 10))
    ), 'S5-COUNT');

    expect(solved(p.slice(0, 200), []).dof).toBe(400);

    const r = solved(
      [pt('a', 0, 0)],
      Array.from({ length: 1000 }, () => fix('a', 0, 0))
    );

    expect(r.dof).toBe(0);
    expect(r.redundant.length).toBe(999);
  });

  it('S5-11 מזהה כפול קודם להפניה חסרה', () => {
    error(solve2d([
      pt('a', 0, 0), pt('a', 1, 0)
    ], [dist('a', 'b', -1)]), 'S5-DUP');
  });

  it('S5-12 הפניה חסרה קודמת למרחק שלילי', () => {
    error(solve2d(radial, [
      dist('p0', 'p1', -1), fix('missing', 0, 0)
    ]), 'S5-REF');
  });

  it('S5-13 מרחק שלילי קודם לניוון', () => {
    error(solve2d(radial, [
      { k: 'perp', a1: 'p0', a2: 'p0', b1: 'p0', b2: 'p1' },
      dist('p0', 'p1', -1)
    ]), 'S5-PARAM');
  });

  it('S5-14 קווים מנוונים בשני צדי כל אילוץ כיוון', () => {
    const p = [
      pt('a', 0, 0), pt('b', 0, 0), pt('c', 1, 0)
    ];

    for (const k of ['parallel', 'perp', 'angle'] as const) {
      for (const [a1, a2, b1, b2] of [
        ['a', 'b', 'a', 'c'],
        ['a', 'c', 'b', 'b']
      ]) {
        const c: Constraint = k === 'angle'
          ? { k, a1, a2, b1, b2, deg: 0 }
          : { k, a1, a2, b1, b2 };

        error(solve2d(p, [c]), 'S5-DEGEN');
      }
    }
  });

  it('S5-15 מרחק אפס ואורך אפס ב-equal מותרים', () => {
    const p = [pt('a', 0, 0), pt('b', 3, 4)];

    const r = solved(p, [
      fix('a', 0, 0), dist('a', 'b', 0)
    ]);

    at(r, 'b', [0, 0]);
    expect(r.status).not.toBe('conflict');

    const e = solved(p, [
      { k: 'equal', a1: 'a', a2: 'a', b1: 'b', b2: 'b' }
    ]);

    expect(e).toMatchObject({
      dof: 4, status: 'redundant', redundant: [0]
    });
  });

  it('S5-16 זווית שלילית עם נרמול מעבר ל-360', () => {
    const r = solved([
      pt('a', 0, 0), pt('b', 10, 0), pt('c', 4, -5)
    ], [
      fix('a', 0, 0), fix('b', 10, 0), dist('a', 'c', 10),
      {
        k: 'angle',
        a1: 'a', a2: 'b', b1: 'a', b2: 'c',
        deg: 315
      }
    ]);

    at(r, 'c', [Math.sqrt(50), -Math.sqrt(50)]);
    expect(r.status).toBe('ok');
  });

  it('S5-17 מקביל בכיוון הפוך מותר', () => {
    const r = solved([
      pt('a', 0, 0), pt('b', 10, 0),
      pt('c', 0, 5), pt('d', -9, 6)
    ], [
      fix('a', 0, 0), fix('b', 10, 0), fix('c', 0, 5),
      dist('c', 'd', 10),
      { k: 'parallel', a1: 'a', a2: 'b', b1: 'c', b2: 'd' }
    ]);

    at(r, 'd', [-10, 5]);
    expect(r.status).toBe('ok');
  });

  it('S5-18 שוויון בשאריות נותן את האינדקס הנמוך', () => {
    const r = solved([pt('a', 0, 0)], [
      fix('a', -2, 0), fix('a', 2, 0)
    ]);

    expect(r).toMatchObject({
      status: 'conflict', worst: 0, residual: 2, redundant: []
    });
  });

  it('S5-19 רשת 20 נקודות, כל דרגות החופש נקבעות', () => {
    const p: SPoint[] = [];
    const c: Constraint[] = [fix('p0', 0, 0)];

    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 5; x++) {
        const k = 5 * y + x;
        const id = 'p' + k;

        p.push(pt(
          id,
          100 * x + (k % 3 - 1) * 2,
          50 * y + (k % 4 - 2) * 2
        ));

        if (x > 0) {
          c.push({ k: 'horiz', a: 'p' + (k - 1), b: id });

          if (y === 0) {
            c.push(dist('p' + (k - 1), id, 100));
          }
        }

        if (y > 0) {
          c.push({ k: 'vert', a: 'p' + (k - 5), b: id });

          if (x === 0) {
            c.push(dist('p' + (k - 5), id, 50));
          }
        }
      }
    }

    const r = solved(p, c);

    expect(r).toMatchObject({ status: 'ok', dof: 0 });

    p.forEach((v, i) => {
      at(r, v.id, [100 * (i % 5), 50 * Math.floor(i / 5)]);
    });
  });

  it('S5-20 פתרון חוזר ודטרמיניזם', () => {
    const r = solved(radial, radialConstraints);

    expect(solved(radial, radialConstraints)).toEqual(r);

    const again = solved(
      radial.map(p => pt(p.id, ...r.points[p.id])),
      radialConstraints
    );

    expect(again.points).toEqual(r.points);
    expect(again.iterations).toBeLessThanOrEqual(1);
    expect(again.status).toBe(r.status);
  });

  it('S5-21 קלט קפוא, סדר מזהים ועיגול ללא מינוס אפס', () => {
    const p = Object.freeze([
      Object.freeze(pt('12', -1e-12, 1.1234567894)),
      Object.freeze(pt('2', 3, 4)),
      Object.freeze(pt('__proto__', 5, 6))
    ]);

    const c = Object.freeze([Object.freeze(fix('2', 3, 4))]);
    const r = solved(p, c);

    expect(Object.keys(r.points)).toEqual(['12', '2', '__proto__']);
    expect(r.points['12']).toEqual([0, 1.123456789]);
    expect(Object.is(r.points['12'][0], -0)).toBe(false);
    expect(r.points['__proto__']).toEqual([5, 6]);
    expect(p[0].x).toBe(-1e-12);
    expect(r.dof).toBe(4);
  });

  it('S5-22 ללא אילוצים', () => {
    const r = solved([pt('a', 1, 2)], []);

    expect(r).toMatchObject({
      status: 'under', dof: 2, iterations: 0,
      residual: 0, redundant: [], worst: null
    });

    at(r, 'a', [1, 2]);
  });

  it('S5-23 תלות בשורה אחת מתוך אילוץ דו-שורי', () => {
    const r = solved([
      pt('a', 0, 0), pt('b', 1, 2)
    ], [
      { k: 'vert', a: 'a', b: 'b' },
      { k: 'coinc', a: 'a', b: 'b' }
    ]);

    expect(r).toMatchObject({
      status: 'redundant', dof: 2, redundant: [1], worst: null
    });

    at(r, 'a', [0.5, 1]);
    at(r, 'b', [0.5, 1]);
  });

  it('S5-24 200 נקודות ו-400 מרחקים בפחות משתי שניות', () => {
    const p: SPoint[] = [];
    const c: Constraint[] = [];

    for (let i = 0; i < 200; i++) {
      p.push(pt(
        'p' + i,
        i * 10 + (i % 3) * 0.3,
        (i % 2) * 0.4
      ));
    }

    for (let i = 0; i < 100; i++) {
      for (let j = 0; j < 4; j++) {
        c.push(dist('p' + (2 * i), 'p' + (2 * i + 1), 10));
      }
    }

    const start = performance.now();
    const r = solved(p, c);

    expect(performance.now() - start).toBeLessThan(2000);
    expect(r.residual).toBeLessThanOrEqual(1e-10);
    expect(r).toMatchObject({ status: 'redundant', dof: 300 });
    expect(r.redundant).toHaveLength(300);
  });

  it('S5-25 רשת מרחקים מקושרת בגודל המרבי למבחן הביצועים', () => {
    const p: SPoint[] = Array.from({ length: 200 }, (_, i) =>
      pt(
        'p' + i,
        10 * (i % 20) + 0.3 * Math.sin(i),
        10 * Math.floor(i / 20) + 0.3 * Math.cos(i)
      )
    );

    const c: Constraint[] = [];

    for (let i = 0; i < 200; i++) {
      if (i % 20 !== 19) {
        c.push(dist('p' + i, 'p' + (i + 1), 10));
      }

      if (i < 180) {
        c.push(dist('p' + i, 'p' + (i + 20), 10));
      }
    }

    for (let i = 0; c.length < 400; i++) {
      if (i % 20 !== 19) {
        c.push(dist('p' + i, 'p' + (i + 21), Math.sqrt(200)));
      }
    }

    const start = performance.now();
    const r = solved(p, c);

    expect(performance.now() - start).toBeLessThan(2000);
    expect(r.residual).toBeLessThanOrEqual(1e-10);
    expect(r.status).not.toBe('conflict');

    // סתירה באותה רשת גדולה.
    c[399] = dist('p0', 'p1', 20);

    const conflictStart = performance.now();
    const conflict = solved(p, c);

    expect(performance.now() - conflictStart).toBeLessThan(2000);
    expect(conflict.status).toBe('conflict');
    expect(conflict.residual).toBeGreaterThanOrEqual(5 - 1e-6);
  });

  it('S5-26 ניוון במהלך צעד עוצר בנקודה התקינה האחרונה', () => {
    const base = 1e12;

    const p = [
      pt('a', base, 0), pt('b', base + 1, 0),
      pt('c', 0, 1), pt('d', 1, 1)
    ];

    const r = solved(p, [
      fix('a', base, 0), fix('b', base, 0),
      fix('c', 0, 1), fix('d', 1, 1),
      { k: 'parallel', a1: 'a', a2: 'b', b1: 'c', b2: 'd' }
    ]);

    expect(r).toMatchObject({
      status: 'conflict', iterations: 0, worst: 1
    });

    at(r, 'b', [base + 1, 0]);
  });

  it('S5-27 נקודת התחלה סינגולרית לא מחייבת חריגה', () => {
    const r = solved([
      pt('a', 0, 0), pt('b', 0, 0)
    ], [dist('a', 'b', 5)]);

    expect(r).toMatchObject({
      status: 'conflict', residual: 5, worst: 0
    });
  });
});
