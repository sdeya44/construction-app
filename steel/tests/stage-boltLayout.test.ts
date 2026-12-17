
import { describe, expect, it } from 'vitest';

import type { Result, Vec2 } from '../src/connector/kernel';

import {
  boltLayout,
  layoutBounds
} from '../src/connector/stages/boltLayout';

import type {
  LayoutInput,
  LayoutHole
} from '../src/connector/stages/boltLayout';

type GridInput = Extract<LayoutInput, { kind: 'grid' }>;
type FreeInput = Extract<LayoutInput, { kind: 'free' }>;

function grid(
  overrides: Partial<GridInput> = {}
): GridInput {
  return {
    kind: 'grid',
    rows: 2,
    cols: 3,
    px: 60,
    py: 80,
    anchor: 'first',
    origin: [50, 40],
    angle: 0,
    ...overrides
  };
}

function free(
  overrides: Partial<FreeInput> = {}
): FreeInput {
  return {
    kind: 'free',
    pts: [[0, 0], [30, 10]],
    origin: [100, 100],
    angle: 0,
    ...overrides
  };
}

function unwrap(
  result: Result<LayoutHole[]>
): LayoutHole[] {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      result.errors.map(e => e.code).join(', ')
    );
  }

  expect(result.warnings).toEqual([]);

  return result.value;
}

function points(input: LayoutInput): Vec2[] {
  return unwrap(boltLayout(input)).map(h => h.p);
}

function expectError(
  input: LayoutInput,
  code: string
): void {
  const result = boltLayout(input);

  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('התקבלה הצלחה במקום שגיאה');
  }

  expect(result.errors[0].code).toBe(code);
  expect(result.errors[0].text).toMatch(/[\u0590-\u05FF]/);
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

describe('S7 — boltLayout', () => {
  it('S7-01 רשת עם ראשית בבורג הראשון', () => {
    expect(points(grid())).toEqual([
      [50, 40],
      [110, 40],
      [170, 40],
      [50, 120],
      [110, 120],
      [170, 120]
    ]);
  });

  it('S7-02 רשת עם ראשית במרכז', () => {
    expect(points(grid({
      anchor: 'center',
      origin: [100, 75]
    }))).toEqual([
      [40, 35],
      [100, 35],
      [160, 35],
      [40, 115],
      [100, 115],
      [160, 115]
    ]);
  });

  it('S7-03 סיבוב שורה ב-90 מעלות', () => {
    expect(points(grid({
      rows: 1,
      cols: 3,
      px: 50,
      py: 0,
      anchor: 'center',
      origin: [0, 0],
      angle: 90
    }))).toEqual([
      [0, -50],
      [0, 0],
      [0, 50]
    ]);
  });

  it('S7-04 רשת היקפית בלבד', () => {
    expect(points(grid({
      rows: 3,
      cols: 3,
      px: 50,
      py: 50,
      anchor: 'center',
      origin: [0, 0],
      ring: true
    }))).toEqual([
      [-50, -50],
      [0, -50],
      [50, -50],
      [-50, 0],
      [50, 0],
      [-50, 50],
      [0, 50],
      [50, 50]
    ]);
  });

  it('S7-05 הסרת בורג לפי עמודה ושורה', () => {
    expect(points(grid({
      rows: 2,
      cols: 2,
      px: 40,
      py: 40,
      origin: [0, 0],
      removed: [[1, 1]]
    }))).toEqual([
      [0, 0],
      [40, 0],
      [0, 40]
    ]);
  });

  it('S7-06 סיבוב חריץ עם הקבוצה', () => {
    const holes = unwrap(boltLayout(grid({
      rows: 1,
      cols: 2,
      px: 60,
      py: 0,
      origin: [0, 0],
      angle: 90,
      slot: { length: 30, angle: 0 }
    })));

    expect(holes).toEqual([
      {
        p: [0, 0],
        slot: { length: 30, angle: 90 }
      },
      {
        p: [0, 60],
        slot: { length: 30, angle: 90 }
      }
    ]);
  });

  it('S7-07 מערך חופשי ללא סיבוב', () => {
    expect(points(free())).toEqual([
      [100, 100],
      [130, 110]
    ]);
  });

  it('S7-08 מערך חופשי בסיבוב 180 מעלות', () => {
    expect(points(free({
      angle: 180
    }))).toEqual([
      [100, 100],
      [70, 90]
    ]);
  });

  it('S7-09 תחום רשת רגילה', () => {
    const holes = unwrap(boltLayout(grid()));

    expect(layoutBounds(holes)).toEqual({
      min: [50, 40],
      max: [170, 120],
      width: 120,
      height: 80
    });
  });

  it('S7-10 תחום מערך ריק', () => {
    expect(layoutBounds([])).toEqual({
      min: [0, 0],
      max: [0, 0],
      width: 0,
      height: 0
    });
  });

  it('S7-11 דחיית ערכים לא סופיים ברשת', () => {
    const cases: Partial<GridInput>[] = [
      { rows: NaN },
      { cols: Infinity },
      { px: -Infinity },
      { py: NaN },
      { angle: Infinity },
      { origin: [NaN, 0] },
      { origin: [0, Infinity] },
      { removed: [[NaN, 0]] },
      { removed: [[0, Infinity]] },
      { slot: { length: Infinity, angle: 0 } },
      { slot: { length: 30, angle: NaN } }
    ];

    for (const overrides of cases) {
      expectError(grid(overrides), 'S7-NUM');
    }
  });

  it('S7-12 דחיית ערכים לא סופיים במערך חופשי', () => {
    const cases: Partial<FreeInput>[] = [
      { pts: [[0, NaN]] },
      { pts: [[Infinity, 0]] },
      { origin: [0, Infinity] },
      { angle: NaN },
      { slot: { length: NaN, angle: 0 } },
      { slot: { length: 20, angle: Infinity } }
    ];

    for (const overrides of cases) {
      expectError(free(overrides), 'S7-NUM');
    }
  });

  it('S7-13 דחיית כמות שורות או עמודות שגויה', () => {
    const cases: Partial<GridInput>[] = [
      { rows: 0 },
      { rows: -1 },
      { rows: 1.5 },
      { rows: 501 },
      { cols: 0 },
      { cols: -1 },
      { cols: 2.5 },
      { cols: 501 },
      { rows: 71, cols: 71 }
    ];

    for (const overrides of cases) {
      expectError(grid(overrides), 'S7-COUNT');
    }
  });

  it('S7-14 דחיית מערך חופשי ריק או גדול מדי', () => {
    expectError(free({
      pts: []
    }), 'S7-COUNT');

    const pts: Vec2[] = Array.from(
      { length: 5001 },
      (_, n): Vec2 => [n, 0]
    );

    expectError(free({ pts }), 'S7-COUNT');
  });

  it('S7-15 דחיית מרווחים שאינם חיוביים', () => {
    for (const pitch of [0, -1, -60]) {
      expectError(grid({
        px: pitch
      }), 'S7-PITCH');

      expectError(grid({
        py: pitch
      }), 'S7-PITCH');
    }
  });

  it('S7-16 דחיית אורך חריץ לא חיובי', () => {
    for (const length of [0, -1, -30]) {
      expectError(grid({
        slot: { length, angle: 0 }
      }), 'S7-SLOT');

      expectError(free({
        slot: { length, angle: 0 }
      }), 'S7-SLOT');
    }
  });

  it('S7-17 דחיית אינדקס הסרה שגוי', () => {
    const indices: Vec2[] = [
      [-1, 0],
      [0, -1],
      [3, 0],
      [0, 2],
      [1.5, 0],
      [0, 0.5]
    ];

    for (const index of indices) {
      expectError(grid({
        removed: [index]
      }), 'S7-REMOVED');
    }
  });

  it('S7-18 דחיית רשת שכל הברגים הוסרו ממנה', () => {
    expectError(grid({
      rows: 1,
      cols: 1,
      removed: [[0, 0]]
    }), 'S7-EMPTY');
  });

  it('S7-19 דחיית נקודות כפולות במערך חופשי', () => {
    const cases: readonly Vec2[][] = [
      [[0, 0], [0, 0]],
      [[0, 0], [0.009, 0]],
      [[0, 0], [0.006, 0.006]],
      [[0, 0], [100, 100], [0.001, 0]]
    ];

    for (const pts of cases) {
      expectError(free({ pts }), 'S7-DUP');
    }
  });

  it('S7-20 מרחק 0.01 מ״מ בדיוק מותר', () => {
    expect(points(free({
      pts: [[0, 0], [0.01, 0]],
      origin: [0, 0]
    }))).toEqual([
      [0, 0],
      [0.01, 0]
    ]);
  });

  it('S7-21 שילוב היקף והסרה', () => {
    expect(points(grid({
      rows: 3,
      cols: 3,
      px: 50,
      py: 50,
      origin: [0, 0],
      ring: true,
      removed: [[1, 1], [2, 0]]
    }))).toEqual([
      [0, 0],
      [50, 0],
      [0, 50],
      [100, 50],
      [0, 100],
      [50, 100],
      [100, 100]
    ]);
  });

  it('S7-22 הסרת כל ברגי ההיקף', () => {
    expectError(grid({
      rows: 3,
      cols: 3,
      ring: true,
      removed: [
        [0, 0], [1, 0], [2, 0],
        [0, 1], [2, 1],
        [0, 2], [1, 2], [2, 2]
      ]
    }), 'S7-EMPTY');
  });

  it('S7-23 רשת היקפית בעלת שורה אחת', () => {
    expect(points(grid({
      rows: 1,
      cols: 3,
      px: 50,
      py: 0,
      origin: [0, 0],
      ring: true
    }))).toEqual([
      [0, 0],
      [50, 0],
      [100, 0]
    ]);
  });

  it('S7-24 רשת היקפית בעלת עמודה אחת', () => {
    expect(points(grid({
      rows: 3,
      cols: 1,
      px: 0,
      py: 50,
      origin: [0, 0],
      ring: true
    }))).toEqual([
      [0, 0],
      [0, 50],
      [0, 100]
    ]);
  });

  it('S7-25 בורג יחיד עם מרווחים לא רלוונטיים', () => {
    expect(points(grid({
      rows: 1,
      cols: 1,
      px: -50,
      py: -80,
      anchor: 'center',
      origin: [20, 30],
      angle: 270,
      ring: true
    }))).toEqual([[20, 30]]);
  });

  it('S7-26 גבול מרבי של 5000 ברגים ברשת', () => {
    const holes = unwrap(boltLayout(grid({
      rows: 500,
      cols: 10,
      px: 20,
      py: 30,
      origin: [0, 0]
    })));

    expect(holes).toHaveLength(5000);
    expect(holes[0].p).toEqual([0, 0]);
    expect(holes[4999].p).toEqual([180, 14970]);
  });

  it('S7-27 מגבלת הכמות חלה לפני סינון היקפי', () => {
    expectError(grid({
      rows: 100,
      cols: 100,
      ring: true
    }), 'S7-COUNT');
  });

  it('S7-28 גבול מרבי במערך חופשי', () => {
    const pts: Vec2[] = Array.from(
      { length: 5000 },
      (_, n): Vec2 => [n, 0]
    );

    const holes = unwrap(boltLayout(free({
      pts,
      origin: [0, 0]
    })));

    expect(holes).toHaveLength(5000);
    expect(holes[4999].p).toEqual([4999, 0]);
  });

  it('S7-29 רשת 70×70 בסיבוב 37 מעלות', () => {
    const rows = 70;
    const cols = 70;
    const px = 60;
    const py = 80;

    const holes = unwrap(boltLayout(grid({
      rows,
      cols,
      px,
      py,
      anchor: 'center',
      origin: [100, 200],
      angle: 37
    })));

    expect(holes).toHaveLength(4900);

    let maxError = 0;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        const p = holes[index].p;

        if (col < cols - 1) {
          maxError = Math.max(
            maxError,
            Math.abs(
              distance(p, holes[index + 1].p) - px
            )
          );
        }

        if (row < rows - 1) {
          maxError = Math.max(
            maxError,
            Math.abs(
              distance(p, holes[index + cols].p) - py
            )
          );
        }
      }
    }

    expect(maxError).toBeLessThanOrEqual(1e-6);
  });

  it('S7-30 חריץ בסיבוב 270 מעלות', () => {
    const holes = unwrap(boltLayout(grid({
      rows: 1,
      cols: 2,
      px: 60,
      py: 0,
      origin: [0, 0],
      angle: 270,
      slot: { length: 30, angle: 0 }
    })));

    expect(holes).toEqual([
      {
        p: [0, 0],
        slot: { length: 30, angle: 270 }
      },
      {
        p: [0, -60],
        slot: { length: 30, angle: 270 }
      }
    ]);
  });

  it('S7-31 נרמול זווית חריץ מעל 360 מעלות', () => {
    const holes = unwrap(boltLayout(free({
      angle: 270,
      slot: { length: 30, angle: 120 }
    })));

    for (const hole of holes) {
      expect(hole.slot).toEqual({
        length: 30,
        angle: 30
      });
    }
  });

  it('S7-32 נרמול זווית חריץ שלילית', () => {
    const holes = unwrap(boltLayout(free({
      angle: -90,
      slot: { length: 25, angle: -30 }
    })));

    for (const hole of holes) {
      expect(hole.slot?.angle).toBe(240);
    }
  });

  it('S7-33 נרמול זווית חריץ ל-0', () => {
    const holes = unwrap(boltLayout(free({
      angle: 270,
      slot: { length: 25, angle: 90 }
    })));

    for (const hole of holes) {
      expect(hole.slot?.angle).toBe(0);
      expect(Object.is(hole.slot?.angle, -0)).toBe(false);
    }
  });

  it('S7-34 סיבובים שקולים מפיקים תוצאה זהה', () => {
    const base = points(grid({ angle: 37 }));

    expect(points(grid({
      angle: 397
    }))).toEqual(base);

    expect(points(grid({
      angle: -323
    }))).toEqual(base);
  });

  it('S7-35 עיגול לתשע ספרות אחרי הנקודה', () => {
    expect(points(free({
      pts: [[1, 0]],
      origin: [0, 0],
      angle: 45
    }))).toEqual([
      [0.707106781, 0.707106781]
    ]);
  });

  it('S7-36 מניעת אפס שלילי בפלט', () => {
    const holes = unwrap(boltLayout(free({
      pts: [[0, 0], [10, 0], [0, 10]],
      origin: [-0, -0],
      angle: 270,
      slot: { length: 30, angle: -270 }
    })));

    for (const hole of holes) {
      expect(Object.is(hole.p[0], -0)).toBe(false);
      expect(Object.is(hole.p[1], -0)).toBe(false);
      expect(Object.is(hole.slot?.angle, -0)).toBe(false);
    }
  });

  it('S7-37 תחום לפי מרכזי חורים ללא אורך חריץ', () => {
    const holes = unwrap(boltLayout(free({
      pts: [[-20, -30], [40, 50]],
      origin: [0, 0],
      slot: { length: 200, angle: 45 }
    })));

    expect(layoutBounds(holes)).toEqual({
      min: [-20, -30],
      max: [40, 50],
      width: 60,
      height: 80
    });
  });

  it('S7-38 תחום של בורג יחיד', () => {
    expect(layoutBounds([
      { p: [-10, 25] }
    ])).toEqual({
      min: [-10, 25],
      max: [-10, 25],
      width: 0,
      height: 0
    });
  });

  it('S7-39 סדר שגיאות: NUM לפני COUNT', () => {
    expectError(grid({
      rows: 0,
      angle: NaN,
      px: -1
    }), 'S7-NUM');
  });

  it('S7-40 סדר שגיאות: COUNT לפני PITCH', () => {
    expectError(grid({
      rows: 0,
      px: -1
    }), 'S7-COUNT');
  });

  it('S7-41 סדר שגיאות: PITCH לפני SLOT', () => {
    expectError(grid({
      px: 0,
      slot: { length: 0, angle: 0 }
    }), 'S7-PITCH');
  });

  it('S7-42 סדר שגיאות: SLOT לפני REMOVED', () => {
    expectError(grid({
      slot: { length: -1, angle: 0 },
      removed: [[100, 100]]
    }), 'S7-SLOT');
  });

  it('S7-43 סדר שגיאות: REMOVED לפני EMPTY', () => {
    expectError(grid({
      rows: 1,
      cols: 1,
      removed: [[0, 0], [1, 0]]
    }), 'S7-REMOVED');
  });

  it('S7-44 סדר שגיאות: SLOT לפני DUP', () => {
    expectError(free({
      pts: [[0, 0], [0, 0]],
      slot: { length: 0, angle: 0 }
    }), 'S7-SLOT');
  });

  it('S7-45 אינדקס הסרה חוזר מותר', () => {
    expect(points(grid({
      rows: 1,
      cols: 3,
      px: 50,
      py: 0,
      origin: [0, 0],
      removed: [[1, 0], [1, 0]]
    }))).toEqual([
      [0, 0],
      [100, 0]
    ]);
  });

  it('S7-46 אי שינוי קלט רשת קפוא', () => {
    const input: GridInput = Object.freeze(grid({
      origin: Object.freeze([50, 40] as const),
      removed: Object.freeze([
        Object.freeze([1, 0] as const)
      ]),
      slot: Object.freeze({
        length: 30,
        angle: 45
      })
    }));

    const before = JSON.stringify(input);

    unwrap(boltLayout(input));

    expect(JSON.stringify(input)).toBe(before);
  });

  it('S7-47 אי שינוי קלט חופשי קפוא', () => {
    const input: FreeInput = Object.freeze(free({
      pts: Object.freeze([
        Object.freeze([0, 0] as const),
        Object.freeze([30, 10] as const)
      ]),
      origin: Object.freeze([100, 100] as const),
      slot: Object.freeze({
        length: 30,
        angle: 45
      })
    }));

    const before = JSON.stringify(input);

    unwrap(boltLayout(input));

    expect(JSON.stringify(input)).toBe(before);
  });

  it('S7-48 פלט חדש בכל קריאה', () => {
    const input = free({
      slot: { length: 30, angle: 45 }
    });

    const a = unwrap(boltLayout(input));
    const b = unwrap(boltLayout(input));

    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a[0]).not.toBe(b[0]);
    expect(a[0].p).not.toBe(b[0].p);
    expect(a[0].p).not.toBe(input.pts[0]);
    expect(a[0].slot).not.toBe(b[0].slot);
    expect(a[0].slot).not.toBe(a[1].slot);
    expect(a[0].slot).not.toBe(input.slot);
  });

  it('S7-49 ללא שדה חריץ כאשר לא הוגדר חריץ', () => {
    const holes = unwrap(boltLayout(grid()));

    for (const hole of holes) {
      expect(hole).not.toHaveProperty('slot');
    }
  });

  it('S7-50 שמירת סדר נקודות במערך חופשי', () => {
    expect(points(free({
      pts: [[40, 20], [-10, 30], [0, 0]],
      origin: [0, 0]
    }))).toEqual([
      [40, 20],
      [-10, 30],
      [0, 0]
    ]);
  });

  it('S7-51 סופיות מרווח גם כאשר הציר אינו פעיל', () => {
    expectError(grid({
      rows: 1,
      py: NaN
    }), 'S7-NUM');

    expectError(grid({
      cols: 1,
      px: Infinity
    }), 'S7-NUM');
  });

  it('S7-52 גלישה מספרית אינה מפיקה חורים לא סופיים', () => {
    expectError(grid({
      rows: 1,
      cols: 3,
      px: Number.MAX_VALUE,
      py: 0,
      origin: [0, 0]
    }), 'S7-NUM');
  });

  it('S7-53 סיבוב סביב ראשית הקבוצה ולא ראשית הפלטה', () => {
    expect(points(grid({
      rows: 1,
      cols: 2,
      px: 50,
      py: 0,
      origin: [100, 200],
      angle: 90
    }))).toEqual([
      [100, 200],
      [100, 250]
    ]);
  });

  it('S7-54 ראשית מרכז נשמרת לאחר הסרת בורג', () => {
    expect(points(grid({
      rows: 1,
      cols: 3,
      px: 50,
      py: 0,
      anchor: 'center',
      origin: [0, 0],
      removed: [[2, 0]]
    }))).toEqual([
      [-50, 0],
      [0, 0]
    ]);
  });
});
