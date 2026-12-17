
import { describe, expect, it } from 'vitest';

import { polyOf } from '../src/connector/kernel';

import type {
  Result,
  Vec2,
} from '../src/connector/kernel';

import {
  holeDiameter,
  checkBoltGroup,
} from '../src/connector/stages/boltRules';

import type {
  BoltRuleTable,
  BoltGroupInput,
  BoltViolation,
} from '../src/connector/stages/boltRules';

// ערכי בדיקה בלבד, אינם ערכים תקניים.
const T: BoltRuleTable = {
  source: {
    standard: 'TEST',
    edition: '0',
    clause: '0',
  },
  e1Min: 1.2,
  e2Min: 1.2,
  p1Min: 2.2,
  p2Min: 2.4,
  edgeMaxExposedK: 4,
  edgeMaxExposedAdd: 40,
  pitchMaxK: 14,
  pitchMaxAbs: 200,
  clearance: [
    { upTo: 14, clearance: 1 },
    { upTo: 24, clearance: 2 },
    { upTo: 1e9, clearance: 3 },
  ],
};

const A = polyOf([
  [0, 0],
  [200, 0],
  [200, 150],
  [0, 150],
]);

const B = polyOf([
  [0, 0],
  [300, 0],
  [300, 300],
  [0, 300],
]);

const C = polyOf([
  [0, 0],
  [400, 0],
  [400, 100],
  [0, 100],
]);

function input(
  holes: readonly Vec2[],
  overrides: Partial<BoltGroupInput> = {}
): BoltGroupInput {
  return {
    d: 20,
    d0: 22,
    t: 10,
    exposed: false,
    outline: A,
    table: T,
    holes,
    ...overrides,
  };
}

function unwrap<TValue>(result: Result<TValue>): TValue {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      result.errors.map((error) => error.text).join('; ')
    );
  }

  return result.value;
}

function expectError<TValue>(
  result: Result<TValue>,
  code: string
): void {
  expect(result.ok).toBe(false);

  if (!result.ok) {
    expect(result.errors[0].code).toBe(code);
    expect(result.errors[0].text.length).toBeGreaterThan(0);
  }
}

function expectViolation(
  result: Result<BoltViolation[]>,
  expected: {
    code: BoltViolation['code'];
    hole: number;
    other?: number;
    measured: number;
    limit: number;
  }
): void {
  const values = unwrap(result);

  expect(values).toHaveLength(1);

  const value = values[0];

  expect(value.code).toBe(expected.code);
  expect(value.hole).toBe(expected.hole);
  expect(value.other).toBe(expected.other);
  expect(value.measured).toBeCloseTo(expected.measured, 6);
  expect(value.limit).toBeCloseTo(expected.limit, 6);
  expect(value.text).toMatch(/[\u0590-\u05FF]/);
}

describe('S1 - קוטר חור נומינלי', () => {
  it('S1-01: קוטר בורג 10', () => {
    expect(unwrap(holeDiameter(10, T))).toBe(11);
  });

  it('S1-02: קוטר בורג 12', () => {
    expect(unwrap(holeDiameter(12, T))).toBe(13);
  });

  it('S1-03: קוטר בורג 14', () => {
    expect(unwrap(holeDiameter(14, T))).toBe(15);
  });

  it('S1-04: קוטר בורג 16', () => {
    expect(unwrap(holeDiameter(16, T))).toBe(18);
  });

  it('S1-05: קוטר בורג 20', () => {
    expect(unwrap(holeDiameter(20, T))).toBe(22);
  });

  it('S1-06: קוטר בורג 24', () => {
    expect(unwrap(holeDiameter(24, T))).toBe(26);
  });

  it('S1-07: קוטר בורג 27', () => {
    expect(unwrap(holeDiameter(27, T))).toBe(30);
  });

  it('S1-08: קוטר בורג 30', () => {
    expect(unwrap(holeDiameter(30, T))).toBe(33);
  });

  it('S1-09: קוטר אפס', () => {
    expectError(holeDiameter(0, T), 'S1-D');
  });

  it('S1-10: קוטר NaN', () => {
    expectError(holeDiameter(NaN, T), 'S1-D');
  });

  it('S1-11: טבלת רווחים ריקה', () => {
    expectError(
      holeDiameter(20, { ...T, clearance: [] }),
      'S1-TABLE'
    );
  });

  it('S1-12: קוטר שלילי', () => {
    expectError(holeDiameter(-20, T), 'S1-D');
  });

  it('S1-13: קוטר אינסופי', () => {
    expectError(holeDiameter(Infinity, T), 'S1-D');
  });

  it('S1-14: קוטר מחוץ לטווח הטבלה', () => {
    expectError(holeDiameter(1e9 + 1, T), 'S1-TABLE');
  });

  it('S1-15: טבלה שאינה ממוינת', () => {
    expectError(
      holeDiameter(20, {
        ...T,
        clearance: [
          { upTo: 24, clearance: 2 },
          { upTo: 14, clearance: 1 },
        ],
      }),
      'S1-TABLE'
    );
  });

  it('S1-16: מעבר בין מדרגות קוטר', () => {
    expect(
      unwrap(holeDiameter(14.01, T))
    ).toBeCloseTo(16.01, 6);
  });

  it('S1-17: רווח חור שלילי', () => {
    expectError(
      holeDiameter(20, {
        ...T,
        clearance: [
          { upTo: 30, clearance: -1 },
        ],
      }),
      'S1-TABLE'
    );
  });

  it('S1-18: מקור כלל חסר', () => {
    expectError(
      holeDiameter(20, {
        ...T,
        source: {
          standard: '',
          edition: '0',
          clause: '0',
        },
      }),
      'S1-TABLE'
    );
  });
});

describe('S1 - דוגמאות הקבלה המחייבות', () => {
  it('S1-19: קבוצת חורים תקינה', () => {
    expect(
      unwrap(checkBoltGroup(input([
        [30, 30],
        [100, 30],
      ])))
    ).toEqual([]);
  });

  it('S1-20: מרחק שפה קטן מהמינימום', () => {
    expectViolation(
      checkBoltGroup(input([[25, 75]])),
      {
        code: 'S1-EDGE-MIN',
        hole: 0,
        measured: 25,
        limit: 26.4,
      }
    );
  });

  it('S1-21: מרחק מרכזים ניצב לכיוון העומס', () => {
    expectViolation(
      checkBoltGroup(input(
        [[100, 40], [100, 75]],
        { loadDir: [1, 0] }
      )),
      {
        code: 'S1-PITCH2-MIN',
        hole: 0,
        other: 1,
        measured: 35,
        limit: 52.8,
      }
    );
  });

  it('S1-22: מרחק מרכזים ללא כיוון עומס', () => {
    expectViolation(
      checkBoltGroup(input([
        [100, 40],
        [100, 75],
      ])),
      {
        code: 'S1-PITCH1-MIN',
        hole: 0,
        other: 1,
        measured: 35,
        limit: 48.4,
      }
    );
  });

  it('S1-23: מרחק מרכזים בשורה', () => {
    expectViolation(
      checkBoltGroup(input(
        [[30, 30], [60, 30]],
        { loadDir: [1, 0] }
      )),
      {
        code: 'S1-PITCH1-MIN',
        hole: 0,
        other: 1,
        measured: 30,
        limit: 48.4,
      }
    );
  });

  it('S1-24: מרחק שפה מרבי בחיבור חשוף', () => {
    expectViolation(
      checkBoltGroup(input(
        [[150, 150]],
        { outline: B, exposed: true }
      )),
      {
        code: 'S1-EDGE-MAX',
        hole: 0,
        measured: 150,
        limit: 80,
      }
    );
  });

  it('S1-25: אין בדיקת מקסימום בחיבור שאינו חשוף', () => {
    expect(
      unwrap(checkBoltGroup(input(
        [[150, 150]],
        { outline: B, exposed: false }
      )))
    ).toEqual([]);
  });

  it('S1-26: מרחק מרכזים מרבי בחיבור חשוף', () => {
    expectViolation(
      checkBoltGroup(input(
        [[50, 50], [350, 50]],
        { outline: C, exposed: true }
      )),
      {
        code: 'S1-PITCH-MAX',
        hole: 0,
        other: 1,
        measured: 300,
        limit: 140,
      }
    );
  });

  it('S1-27: חור מחוץ למתאר', () => {
    const result = unwrap(
      checkBoltGroup(input([[-5, 10]]))
    );

    expect(result).toHaveLength(1);
    expect(result[0].code).toBe('S1-OUTSIDE');
    expect(result[0].hole).toBe(0);
  });

  it('S1-28: מתאר עם קשת', () => {
    expectError(
      checkBoltGroup(input([[30, 30]], {
        outline: {
          pts: A.pts,
          bulge: [0, 0.1, 0, 0],
        },
      })),
      'S1-ARC'
    );
  });

  it('S1-29: עובי פלטה אפס', () => {
    expectError(
      checkBoltGroup(input([[30, 30]], { t: 0 })),
      'S1-T'
    );
  });

  it('S1-30: קבוצת חורים ריקה', () => {
    expect(
      unwrap(checkBoltGroup(input([])))
    ).toEqual([]);
  });

  it('S1-31: סדר חריגות לפי החוזה', () => {
    const result = unwrap(
      checkBoltGroup(input([
        [10, 10],
        [20, 10],
        [30, 10],
      ]))
    );

    expect(result.map((v) => [
      v.hole,
      v.code,
      v.other,
    ])).toEqual([
      [0, 'S1-EDGE-MIN', undefined],
      [0, 'S1-PITCH1-MIN', 1],
      [0, 'S1-PITCH1-MIN', 2],
      [1, 'S1-EDGE-MIN', undefined],
      [1, 'S1-PITCH1-MIN', 2],
      [2, 'S1-EDGE-MIN', undefined],
    ]);
  });
});

describe('S1 - גבולות וגיאומטריה', () => {
  it('S1-32: שוויון מדויק למרחק שפה מינימלי', () => {
    expect(
      unwrap(checkBoltGroup(input([[26.4, 75]])))
    ).toEqual([]);
  });

  it('S1-33: מרחק שפה מתחת לגבול', () => {
    expectViolation(
      checkBoltGroup(input([[26.399, 75]])),
      {
        code: 'S1-EDGE-MIN',
        hole: 0,
        measured: 26.399,
        limit: 26.4,
      }
    );
  });

  it('S1-34: שוויון למרחק מרכזים בשורה', () => {
    expect(
      unwrap(checkBoltGroup(input([
        [30, 50],
        [78.4, 50],
      ])))
    ).toEqual([]);
  });

  it('S1-35: שוויון למרחק מרכזים ניצב', () => {
    expect(
      unwrap(checkBoltGroup(input(
        [[100, 40], [100, 92.8]],
        { loadDir: [1, 0] }
      )))
    ).toEqual([]);
  });

  it('S1-36: שוויון למרחק שפה מרבי', () => {
    expect(
      unwrap(checkBoltGroup(input(
        [[80, 150]],
        { outline: B, exposed: true }
      )))
    ).toEqual([]);
  });

  it('S1-37: שוויון למרחק מרכזים מרבי', () => {
    expect(
      unwrap(checkBoltGroup(input(
        [[50, 50], [190, 50]],
        { outline: C, exposed: true }
      )))
    ).toEqual([]);
  });

  it('S1-38: חור על קו המתאר', () => {
    expectViolation(
      checkBoltGroup(input([[0, 75]])),
      {
        code: 'S1-OUTSIDE',
        hole: 0,
        measured: 0,
        limit: 0,
      }
    );
  });

  it('S1-39: חור בפינת המתאר', () => {
    expectViolation(
      checkBoltGroup(input([[0, 0]])),
      {
        code: 'S1-OUTSIDE',
        hole: 0,
        measured: 0,
        limit: 0,
      }
    );
  });

  it('S1-40: מתאר בכיוון השעון', () => {
    expect(
      unwrap(checkBoltGroup(input(
        [[30, 30], [100, 30]],
        { outline: polyOf([...A.pts].reverse()) }
      )))
    ).toEqual([]);
  });

  it('S1-41: מרחק לפינה ולא לישר אינסופי', () => {
    const outline = polyOf([
      [0, 0],
      [200, 0],
      [200, 100],
      [100, 100],
      [100, 200],
      [0, 200],
    ]);

    expectViolation(
      checkBoltGroup(input(
        [[85, 85]],
        { outline }
      )),
      {
        code: 'S1-EDGE-MIN',
        hole: 0,
        measured: Math.sqrt(450),
        limit: 26.4,
      }
    );
  });

  it('S1-42: חור באזור החסר במתאר קעור', () => {
    const outline = polyOf([
      [0, 0],
      [200, 0],
      [200, 100],
      [100, 100],
      [100, 200],
      [0, 200],
    ]);

    const result = unwrap(
      checkBoltGroup(input([[150, 150]], { outline }))
    );

    expect(result).toHaveLength(1);
    expect(result[0].code).toBe('S1-OUTSIDE');
  });

  it('S1-43: שני חורים בעלי מרכז זהה', () => {
    expectViolation(
      checkBoltGroup(input([
        [100, 75],
        [100, 75],
      ])),
      {
        code: 'S1-PITCH1-MIN',
        hole: 0,
        other: 1,
        measured: 0,
        limit: 48.4,
      }
    );
  });

  it('S1-44: שימוש במקדם השפה הגדול ביותר', () => {
    expectViolation(
      checkBoltGroup(input([[30, 75]], {
        table: { ...T, e2Min: 1.5 },
      })),
      {
        code: 'S1-EDGE-MIN',
        hole: 0,
        measured: 30,
        limit: 33,
      }
    );
  });

  it('S1-45: רכיב אורכי קטן מסף הסיווג', () => {
    expectViolation(
      checkBoltGroup(input(
        [[50, 50], [60, 90]],
        { loadDir: [1, 0] }
      )),
      {
        code: 'S1-PITCH2-MIN',
        hole: 0,
        other: 1,
        measured: 40,
        limit: 52.8,
      }
    );
  });

  it('S1-46: רכיב אורכי שווה לסף הסיווג', () => {
    expectViolation(
      checkBoltGroup(input(
        [[50, 50], [61, 90]],
        { loadDir: [1, 0] }
      )),
      {
        code: 'S1-PITCH1-MIN',
        hole: 0,
        other: 1,
        measured: Math.hypot(11, 40),
        limit: 48.4,
      }
    );
  });

  it('S1-47: כיוון עומס מסובב', () => {
    expectViolation(
      checkBoltGroup(input(
        [[50, 75], [85, 75]],
        { loadDir: [0, 1] }
      )),
      {
        code: 'S1-PITCH2-MIN',
        hole: 0,
        other: 1,
        measured: 35,
        limit: 52.8,
      }
    );
  });

  it('S1-48: נרמול וקטור כיוון עומס', () => {
    const holes: readonly Vec2[] = [
      [50, 75],
      [85, 75],
    ];

    const first = unwrap(checkBoltGroup(input(
      holes,
      { loadDir: [0, 1] }
    )));

    const second = unwrap(checkBoltGroup(input(
      holes,
      { loadDir: [0, 10] }
    )));

    expect(first).toEqual(second);
  });

  it('S1-49: מקסימום נבדק רק לשכנים הקרובים', () => {
    expect(
      unwrap(checkBoltGroup(input(
        [[50, 50], [150, 50], [250, 50], [350, 50]],
        { outline: C, exposed: true }
      )))
    ).toEqual([]);
  });

  it('S1-50: זוג שכנים מדווח פעם אחת בלבד', () => {
    const result = unwrap(
      checkBoltGroup(input(
        [[50, 50], [350, 50]],
        { outline: C, exposed: true }
      ))
    );

    expect(result).toHaveLength(1);
    expect(result[0].hole).toBe(0);
    expect(result[0].other).toBe(1);
  });

  it('S1-51: בחירה דטרמיניסטית בשוויון שכנים', () => {
    const outline = polyOf([
      [0, 0],
      [500, 0],
      [500, 100],
      [0, 100],
    ]);

    const result = unwrap(
      checkBoltGroup(input(
        [[50, 50], [250, 50], [450, 50]],
        { outline, exposed: true }
      ))
    );

    expect(result.map((v) => [
      v.code,
      v.hole,
      v.other,
    ])).toEqual([
      ['S1-PITCH-MAX', 0, 1],
      ['S1-PITCH-MAX', 1, 2],
    ]);
  });

  it('S1-52: מגבלת מקסימום מוחלטת', () => {
    expectViolation(
      checkBoltGroup(input(
        [[50, 50], [350, 50]],
        {
          outline: C,
          exposed: true,
          t: 30,
        }
      )),
      {
        code: 'S1-PITCH-MAX',
        hole: 0,
        other: 1,
        measured: 300,
        limit: 200,
      }
    );
  });

  it('S1-53: חור מחוץ למתאר אינו יוצר חריגה זוגית', () => {
    const result = unwrap(
      checkBoltGroup(input([
        [-1, 75],
        [30, 75],
      ]))
    );

    expect(result).toHaveLength(1);
    expect(result[0].code).toBe('S1-OUTSIDE');
  });

  it('S1-54: סבולת מספרית בגבול', () => {
    expect(
      unwrap(checkBoltGroup(input([
        [26.4 - 5e-10, 75],
      ])))
    ).toEqual([]);
  });

  it('S1-55: חריגה מעבר לסבולת המספרית', () => {
    const result = unwrap(
      checkBoltGroup(input([
        [26.4 - 2e-9, 75],
      ]))
    );

    expect(result).toHaveLength(1);
    expect(result[0].code).toBe('S1-EDGE-MIN');
  });
});

describe('S1 - קלט פסול', () => {
  it('S1-56: קוטר בורג לא סופי', () => {
    expectError(
      checkBoltGroup(input([], { d: NaN })),
      'S1-D'
    );
  });

  it('S1-57: קוטר חור אפס', () => {
    expectError(
      checkBoltGroup(input([], { d0: 0 })),
      'S1-D0'
    );
  });

  it('S1-58: קוטר חור קטן מקוטר הבורג', () => {
    expectError(
      checkBoltGroup(input([], { d0: 19 })),
      'S1-D0'
    );
  });

  it('S1-59: קוטר חור אינסופי', () => {
    expectError(
      checkBoltGroup(input([], { d0: Infinity })),
      'S1-D0'
    );
  });

  it('S1-60: עובי פלטה שלילי', () => {
    expectError(
      checkBoltGroup(input([], { t: -10 })),
      'S1-T'
    );
  });

  it('S1-61: עובי פלטה לא סופי', () => {
    expectError(
      checkBoltGroup(input([], { t: Infinity })),
      'S1-T'
    );
  });

  it('S1-62: מרכז חור לא סופי', () => {
    expectError(
      checkBoltGroup(input([[NaN, 50]])),
      'S1-HOLE'
    );
  });

  it('S1-63: מרכז חור אינסופי', () => {
    expectError(
      checkBoltGroup(input([[50, Infinity]])),
      'S1-HOLE'
    );
  });

  it('S1-64: וקטור כיוון עומס אפס', () => {
    expectError(
      checkBoltGroup(input([], { loadDir: [0, 0] })),
      'S1-LOADDIR'
    );
  });

  it('S1-65: וקטור כיוון עומס לא סופי', () => {
    expectError(
      checkBoltGroup(input([], { loadDir: [NaN, 1] })),
      'S1-LOADDIR'
    );
  });

  it('S1-66: מתאר עם פחות משלוש נקודות', () => {
    expectError(
      checkBoltGroup(input([], {
        outline: polyOf([[0, 0], [100, 0]]),
      })),
      'S1-POLY'
    );
  });

  it('S1-67: מספר ערכי bulge אינו תואם', () => {
    expectError(
      checkBoltGroup(input([], {
        outline: {
          pts: A.pts,
          bulge: [0, 0],
        },
      })),
      'S1-POLY'
    );
  });

  it('S1-68: נקודת מתאר לא סופית', () => {
    expectError(
      checkBoltGroup(input([], {
        outline: polyOf([
          [0, 0],
          [Infinity, 0],
          [0, 100],
        ]),
      })),
      'S1-POLY'
    );
  });

  it('S1-69: מקדם כלל לא סופי', () => {
    expectError(
      checkBoltGroup(input([], {
        table: { ...T, p1Min: NaN },
      })),
      'S1-TABLE'
    );
  });

  it('S1-70: מקדם כלל שלילי', () => {
    expectError(
      checkBoltGroup(input([], {
        table: { ...T, e1Min: -1 },
      })),
      'S1-TABLE'
    );
  });

  it('S1-71: ערך bulge לא סופי', () => {
    expectError(
      checkBoltGroup(input([], {
        outline: {
          pts: A.pts,
          bulge: [0, NaN, 0, 0],
        },
      })),
      'S1-POLY'
    );
  });
});

describe('S1 - עצמאות, דטרמיניזם וביצועים', () => {
  it('S1-72: אין שינוי בקלט', () => {
    const data = input([
      [25, 75],
      [50, 75],
    ]);

    const before = JSON.stringify(data);

    checkBoltGroup(data);

    expect(JSON.stringify(data)).toBe(before);
  });

  it('S1-73: תוצאה זהה בהרצות חוזרות', () => {
    const data = input(
      [[25, 75], [50, 75], [150, 75]],
      { exposed: true }
    );

    expect(checkBoltGroup(data)).toEqual(
      checkBoltGroup(data)
    );
  });

  it('S1-74: שינוי טבלת הכללים משנה את התוצאה', () => {
    const data = input([[25, 75]]);

    expect(
      unwrap(checkBoltGroup(data))
    ).toHaveLength(1);

    expect(
      unwrap(checkBoltGroup({
        ...data,
        table: {
          ...T,
          e1Min: 1,
          e2Min: 1,
        },
      }))
    ).toEqual([]);
  });

  it('S1-75: קוטר חור נקבע לפי טבלה חלופית', () => {
    expect(
      unwrap(holeDiameter(20, {
        ...T,
        clearance: [
          { upTo: 100, clearance: 4 },
        ],
      }))
    ).toBe(24);
  });

  it('S1-76: קבוצת 2000 חורים תקינים', () => {
    const holes: Vec2[] = [];

    for (let i = 0; i < 2000; i++) {
      holes.push([
        50 + (i % 50) * 100,
        50 + Math.floor(i / 50) * 100,
      ]);
    }

    const outline = polyOf([
      [0, 0],
      [5000, 0],
      [5000, 4000],
      [0, 4000],
    ]);

    const start = performance.now();

    const result = unwrap(
      checkBoltGroup(input(holes, { outline }))
    );

    const elapsed = performance.now() - start;

    expect(result).toEqual([]);
    expect(elapsed).toBeLessThan(1000);
  });

  it('S1-77: תמיכה בקלט מוקפא', () => {
    const holes: readonly Vec2[] = Object.freeze([
      Object.freeze([30, 30] as const),
      Object.freeze([100, 30] as const),
    ]);

    const data = Object.freeze(input(holes));

    expect(
      unwrap(checkBoltGroup(data))
    ).toEqual([]);
  });

  it('S1-78: חיבור שאינו חשוף ללא מגבלת מרכזים מרבית', () => {
    expect(
      unwrap(checkBoltGroup(input(
        [[50, 50], [350, 50]],
        { outline: C, exposed: false }
      )))
    ).toEqual([]);
  });
});
