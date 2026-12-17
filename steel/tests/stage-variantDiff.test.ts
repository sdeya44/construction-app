
import { describe, expect, it } from 'vitest';

import { polyOf } from '../src/connector/kernel';

import type {
  Result,
  Poly
} from '../src/connector/kernel';

import {
  diffVariants,
  groupIdentical,
  signature
} from '../src/connector/stages/variantDiff';

import type {
  PlateSig,
  BoltSig,
  WeldSig,
  PartSig,
  VariantSig,
  VariantDiff
} from '../src/connector/stages/variantDiff';

function value<T>(result: Result<T>): T {
  if (!result.ok) {
    throw new Error(
      result.errors.map(e => e.code).join(', ')
    );
  }

  return result.value;
}

function errorCode<T>(result: Result<T>): string {
  if (result.ok) {
    throw new Error('הפעולה הייתה אמורה להיכשל');
  }

  expect(result.errors.length).toBeGreaterThan(0);
  expect(result.errors[0].text).toMatch(/[\u0590-\u05FF]/);

  return result.errors[0].code;
}

const P1: PlateSig = {
  kind: 'plate',
  id: 'P1',
  t: 12,
  origin: [0, 0, 0],
  x: [1, 0, 0],
  z: [0, 0, 1],
  poly: polyOf([
    [0, 0],
    [200, 0],
    [200, 150],
    [0, 150]
  ])
};

const B11: BoltSig = {
  kind: 'bolt',
  id: 'B1.1',
  d: 16,
  grade: '8.8',
  p: [50, 40, 0],
  axis: [0, 0, 1],
  length: 40
};

const W1: WeldSig = {
  kind: 'weld',
  id: 'W1',
  type: 'fillet',
  a: 5,
  length: 150,
  from: [0, 0, 0],
  to: [150, 0, 0]
};

const A: VariantSig = {
  id: 'A',
  parts: [P1, B11, W1]
};

const B: VariantSig = {
  id: 'B',
  parts: [
    { ...P1, t: 14 },
    { ...B11, d: 20 },
    { ...B11, id: 'B1.2', p: [150, 40, 0] },
    W1
  ]
};

const SAME: VariantDiff = {
  same: true,
  added: [],
  removed: [],
  changed: [],
  maxDelta: 0
};

function variant(
  id: string,
  ...parts: PartSig[]
): VariantSig {
  return { id, parts };
}

function withPlate(
  patch: Partial<PlateSig>,
  id = 'V'
): VariantSig {
  return variant(id, { ...P1, ...patch }, B11, W1);
}

function withBolt(
  patch: Partial<BoltSig>,
  id = 'V'
): VariantSig {
  return variant(id, P1, { ...B11, ...patch }, W1);
}

function withWeld(
  patch: Partial<WeldSig>,
  id = 'V'
): VariantSig {
  return variant(id, P1, B11, { ...W1, ...patch });
}

function paths(d: VariantDiff): string[] {
  return d.changed.flatMap(
    p => p.changes.map(c => c.path)
  );
}

function deepFreeze<T>(obj: T): T {
  if (obj !== null && typeof obj === 'object') {
    Object.freeze(obj);

    for (const child of Object.values(obj)) {
      deepFreeze(child);
    }
  }

  return obj;
}

describe('S12 - diffVariants', () => {
  it('S12-01: זיהוי תוספת ושינויים מספריים', () => {
    expect(value(diffVariants(A, B))).toEqual({
      same: false,
      added: ['B1.2'],
      removed: [],
      changed: [
        {
          id: 'B1.1',
          kind: 'bolt',
          changes: [
            { path: 'd', a: 16, b: 20, delta: 4 }
          ]
        },
        {
          id: 'P1',
          kind: 'plate',
          changes: [
            { path: 't', a: 12, b: 14, delta: 2 }
          ]
        }
      ],
      maxDelta: 4
    });
  });

  it('S12-02: סימטריה בהיפוך ההשוואה', () => {
    expect(value(diffVariants(B, A))).toEqual({
      same: false,
      added: [],
      removed: ['B1.2'],
      changed: [
        {
          id: 'B1.1',
          kind: 'bolt',
          changes: [
            { path: 'd', a: 20, b: 16, delta: 4 }
          ]
        },
        {
          id: 'P1',
          kind: 'plate',
          changes: [
            { path: 't', a: 14, b: 12, delta: 2 }
          ]
        }
      ],
      maxDelta: 4
    });
  });

  it('S12-03: שינוי בתוך סבולת ברירת המחדל', () => {
    expect(
      value(diffVariants(A, withPlate({ t: 12.05 })))
    ).toEqual(SAME);
  });

  it('S12-04: שינוי מחוץ לסבולת', () => {
    const d = value(
      diffVariants(A, withPlate({ t: 12.11 }))
    );

    expect(d.same).toBe(false);
    expect(d.changed).toHaveLength(1);

    const change = d.changed[0].changes[0];

    expect(change.path).toBe('t');
    expect(change.a).toBe(12);
    expect(change.b).toBe(12.11);
    expect(change.delta).toBeCloseTo(0.11, 9);
    expect(d.maxDelta).toBeCloseTo(0.11, 9);
  });

  it('S12-05: סבולת מותאמת אישית', () => {
    expect(
      value(
        diffVariants(
          A,
          withPlate({ t: 12.11 }),
          { tol: 0.2 }
        )
      )
    ).toEqual(SAME);
  });

  it('S12-06: שוויון בדיוק בגבול הסבולת', () => {
    const v = withPlate({ t: 12.1 });

    expect(value(diffVariants(A, v))).toEqual(SAME);
    expect(value(diffVariants(v, A))).toEqual(SAME);

    expect(
      value(diffVariants(A, withPlate({ t: 12.100001 })))
        .same
    ).toBe(false);
  });

  it('S12-07: רכיב כיוון בתוך הסבולת', () => {
    expect(
      value(
        diffVariants(
          A,
          withBolt({ axis: [0, 0.00005, 1] })
        )
      )
    ).toEqual(SAME);
  });

  it('S12-08: רכיב כיוון מחוץ לסבולת', () => {
    const d = value(
      diffVariants(
        A,
        withBolt({ axis: [0, 0.0005, 1] })
      )
    );

    expect(d.changed).toEqual([
      {
        id: 'B1.1',
        kind: 'bolt',
        changes: [
          {
            path: 'axis.y',
            a: 0,
            b: 0.0005,
            delta: 0.0005
          }
        ]
      }
    ]);

    expect(d.maxDelta).toBe(0.0005);
  });

  it('S12-09: סדר החלקים ומזהה הווריאנט אינם משפיעים', () => {
    const v = {
      id: 'OTHER',
      parts: [...A.parts].reverse()
    };

    expect(value(diffVariants(A, v))).toEqual(SAME);
  });

  it('S12-10: שינוי סוג חלק בעל אותו מזהה', () => {
    const a = variant('X', { ...B11, id: 'X1' });
    const b = variant('Y', { ...W1, id: 'X1' });

    expect(value(diffVariants(a, b))).toEqual({
      same: false,
      added: [],
      removed: [],
      changed: [
        {
          id: 'X1',
          kind: 'bolt',
          changes: [
            { path: 'kind', a: 'bolt', b: 'weld' }
          ]
        }
      ],
      maxDelta: 0
    });

    expect(value(diffVariants(b, a)).changed).toEqual([
      {
        id: 'X1',
        kind: 'weld',
        changes: [
          { path: 'kind', a: 'weld', b: 'bolt' }
        ]
      }
    ]);
  });

  it('S12-11: שינוי מספר נקודות המתאר', () => {
    const v = withPlate({
      poly: polyOf([
        [0, 0],
        [200, 0],
        [205, 150],
        [100, 175],
        [0, 150]
      ])
    });

    const d = value(diffVariants(A, v));

    expect(d.changed).toEqual([
      {
        id: 'P1',
        kind: 'plate',
        changes: [
          { path: 'poly.n', a: 4, b: 5, delta: 1 }
        ]
      }
    ]);

    expect(d.maxDelta).toBe(1);
  });

  it('S12-12: שינוי קואורדינטה במתאר', () => {
    const v = withPlate({
      poly: polyOf([
        [0, 0],
        [200, 0],
        [205, 150],
        [0, 150]
      ])
    });

    expect(value(diffVariants(A, v)).changed).toEqual([
      {
        id: 'P1',
        kind: 'plate',
        changes: [
          {
            path: 'poly.pts[2].x',
            a: 200,
            b: 205,
            delta: 5
          }
        ]
      }
    ]);
  });

  it('S12-13: סבולת bulge קבועה', () => {
    const near = withPlate({
      poly: {
        pts: P1.poly.pts,
        bulge: [0.0001, 0, 0, 0]
      }
    });

    const far = withPlate({
      poly: {
        pts: P1.poly.pts,
        bulge: [0.0002, 0, 0, 0]
      }
    });

    expect(value(diffVariants(A, near))).toEqual(SAME);

    expect(
      value(diffVariants(A, far, { tol: 10 })).changed
    ).toEqual([
      {
        id: 'P1',
        kind: 'plate',
        changes: [
          {
            path: 'poly.bulge[0]',
            a: 0,
            b: 0.0002,
            delta: 0.0002
          }
        ]
      }
    ]);
  });

  it('S12-14: סדר כל שדות הפלטה', () => {
    const v = withPlate({
      t: 14,
      origin: [1, 2, 3],
      x: [0.5, 0.5, 0.5],
      z: [0.5, 0.5, 0.5],
      poly: {
        pts: [
          [1, 1],
          [201, 1],
          [201, 151],
          [1, 151]
        ],
        bulge: [0.1, 0.2, 0.3, 0.4]
      }
    });

    expect(paths(value(diffVariants(A, v)))).toEqual([
      't',
      'origin.x',
      'origin.y',
      'origin.z',
      'x.x',
      'x.y',
      'x.z',
      'z.x',
      'z.y',
      'z.z',
      'poly.pts[0].x',
      'poly.pts[0].y',
      'poly.pts[1].x',
      'poly.pts[1].y',
      'poly.pts[2].x',
      'poly.pts[2].y',
      'poly.pts[3].x',
      'poly.pts[3].y',
      'poly.bulge[0]',
      'poly.bulge[1]',
      'poly.bulge[2]',
      'poly.bulge[3]'
    ]);
  });

  it('S12-15: סדר כל שדות הבורג', () => {
    const v = withBolt({
      d: 20,
      grade: '10.9',
      p: [51, 42, 3],
      axis: [0.5, 0.5, 0.5],
      length: 60
    });

    const d = value(diffVariants(A, v));

    expect(paths(d)).toEqual([
      'd',
      'grade',
      'p.x',
      'p.y',
      'p.z',
      'axis.x',
      'axis.y',
      'axis.z',
      'length'
    ]);

    expect(d.changed[0].changes[1]).toEqual({
      path: 'grade',
      a: '8.8',
      b: '10.9'
    });

    expect(d.maxDelta).toBe(20);
  });

  it('S12-16: סדר כל שדות הריתוך', () => {
    const v = withWeld({
      type: 'butt',
      a: 8,
      length: 180,
      from: [1, 2, 3],
      to: [151, 2, 3]
    });

    const d = value(diffVariants(A, v));

    expect(paths(d)).toEqual([
      'type',
      'a',
      'length',
      'from.x',
      'from.y',
      'from.z',
      'to.x',
      'to.y',
      'to.z'
    ]);

    expect(d.changed[0].changes[0]).toEqual({
      path: 'type',
      a: 'fillet',
      b: 'butt'
    });

    expect(d.maxDelta).toBe(30);
  });

  it('S12-17: מיון מזהים בהשוואת מחרוזות רגילה', () => {
    const a = variant(
      'A',
      { ...B11, id: 'z' },
      { ...B11, id: 'A' },
      { ...B11, id: '2' },
      { ...B11, id: '10' }
    );

    const b = variant(
      'B',
      { ...B11, id: 'b' },
      { ...B11, id: 'B' },
      { ...B11, id: '3' },
      { ...B11, id: '11' }
    );

    const d = value(diffVariants(a, b));

    expect(d.removed).toEqual(['10', '2', 'A', 'z']);
    expect(d.added).toEqual(['11', '3', 'B', 'b']);
    expect(d.changed).toEqual([]);
    expect(d.maxDelta).toBe(0);
  });

  it('S12-18: התאמת חלקים לפי מזהה בלבד', () => {
    const a = variant('A', { ...P1, id: 'P1' });
    const b = variant('B', { ...P1, id: 'P2' });

    expect(value(diffVariants(a, b))).toEqual({
      same: false,
      added: ['P2'],
      removed: ['P1'],
      changed: [],
      maxDelta: 0
    });
  });

  it('S12-19: שינוי מחרוזת ללא delta', () => {
    const d = value(
      diffVariants(A, withBolt({ grade: '10.9' }))
    );

    expect(d.same).toBe(false);
    expect(d.maxDelta).toBe(0);

    expect(d.changed[0].changes[0]).toEqual({
      path: 'grade',
      a: '8.8',
      b: '10.9'
    });
  });

  it('S12-20: וריאנטים ריקים', () => {
    expect(
      value(diffVariants(variant('A'), variant('B')))
    ).toEqual(SAME);
  });

  it('S12-21: סבולת אורכים אינה משנה סבולת כיוונים', () => {
    const v = withBolt({
      axis: [0, 0.0002, 1]
    });

    expect(
      value(diffVariants(A, v, { tol: 100 })).same
    ).toBe(false);
  });

  it('S12-22: אין נרמול סדר נקודות המתאר', () => {
    const pts = P1.poly.pts;

    const v = withPlate({
      poly: polyOf([
        pts[1],
        pts[2],
        pts[3],
        pts[0]
      ])
    });

    expect(value(diffVariants(A, v)).same).toBe(false);
  });

  it('S12-23: גבול סבולת רכיבי כיוון', () => {
    const v = withBolt({
      axis: [0, 0.0001, 1]
    });

    expect(value(diffVariants(A, v))).toEqual(SAME);
  });

  it('S12-24: מיון חלקים שהשתנו', () => {
    const a = variant(
      'A',
      { ...B11, id: 'z' },
      { ...B11, id: '2' },
      { ...B11, id: '10' },
      { ...B11, id: 'A' }
    );

    const b: VariantSig = {
      id: 'B',
      parts: a.parts.map(p =>
        p.kind === 'bolt' ? { ...p, d: 20 } : p
      )
    };

    expect(
      value(diffVariants(a, b)).changed.map(p => p.id)
    ).toEqual(['10', '2', 'A', 'z']);
  });
});

describe('S12 - groupIdentical', () => {
  it('S12-25: קיבוץ לפי הדוגמה המחייבת', () => {
    const A2: VariantSig = {
      id: 'A2',
      parts: [...withPlate({ t: 12.05 }).parts].reverse()
    };

    expect(
      value(groupIdentical([A, A2, B]))
    ).toEqual([
      ['A', 'A2'],
      ['B']
    ]);
  });

  it('S12-26: שלושה זהים ושניים שונים', () => {
    const A2 = withPlate({ t: 12.02 }, 'A2');
    const A3 = withPlate({ t: 12.08 }, 'A3');
    const C = withBolt({ d: 24 }, 'C');

    expect(
      value(groupIdentical([A, B, A2, C, A3]))
    ).toEqual([
      ['A', 'A2', 'A3'],
      ['B'],
      ['C']
    ]);
  });

  it('S12-27: זהות אינה טרנזיטיבית', () => {
    const v1 = withPlate({ t: 12 }, 'V1');
    const v2 = withPlate({ t: 12.08 }, 'V2');
    const v3 = withPlate({ t: 12.16 }, 'V3');

    expect(value(diffVariants(v1, v2)).same).toBe(true);
    expect(value(diffVariants(v2, v3)).same).toBe(true);
    expect(value(diffVariants(v1, v3)).same).toBe(false);

    expect(
      value(groupIdentical([v1, v2, v3]))
    ).toEqual([
      ['V1', 'V2'],
      ['V3']
    ]);
  });

  it('S12-28: הצטרפות לקבוצה הראשונה המתאימה', () => {
    const v1 = withPlate({ t: 12 }, 'V1');
    const v2 = withPlate({ t: 12.18 }, 'V2');
    const v3 = withPlate({ t: 12.09 }, 'V3');

    expect(
      value(groupIdentical([v1, v2, v3]))
    ).toEqual([
      ['V1', 'V3'],
      ['V2']
    ]);
  });

  it('S12-29: רשימת קלט ריקה', () => {
    expect(value(groupIdentical([]))).toEqual([]);
  });

  it('S12-30: סבולת מותאמת בקיבוץ', () => {
    const v = withPlate({ t: 12.15 }, 'A2');

    expect(
      value(groupIdentical([A, v], { tol: 0.2 }))
    ).toEqual([['A', 'A2']]);
  });

  it('S12-31: קיבוץ וריאנטים ללא חלקים', () => {
    expect(
      value(groupIdentical([
        variant('X'),
        A,
        variant('Y')
      ]))
    ).toEqual([
      ['X', 'Y'],
      ['A']
    ]);
  });

  it('S12-32: וריאנט יחיד', () => {
    expect(value(groupIdentical([A]))).toEqual([['A']]);
  });
});

describe('S12 - signature', () => {
  it('S12-33: חתימה מדויקת לפי הדוגמה המחייבת', () => {
    const v = variant('V', {
      kind: 'bolt',
      id: 'B1',
      d: 16,
      grade: '8.8',
      p: [1, 2, 3],
      axis: [0, 0, 1],
      length: 40
    });

    expect(value(signature(v))).toBe(
      '{"parts":[{"kind":"bolt","id":"B1","d":16,' +
      '"grade":"8.8","p":[1,2,3],"axis":[0,0,1],' +
      '"length":40}]}'
    );
  });

  it('S12-34: חתימה בלתי תלויה בסדר חלקים', () => {
    const v: VariantSig = {
      id: 'OTHER',
      parts: [...A.parts].reverse()
    };

    expect(value(signature(A))).toBe(value(signature(v)));
  });

  it('S12-35: עיגול לשלוש ספרות', () => {
    expect(
      value(signature(withPlate({ t: 12.0004 })))
    ).toBe(value(signature(A)));

    expect(
      value(signature(withPlate({ t: 12.0006 })))
    ).not.toBe(value(signature(A)));
  });

  it('S12-36: סדר מפתחות קנוני בכל סוג חלק', () => {
    expect(value(signature(A))).toBe(
      '{"parts":[' +
      '{"kind":"bolt","id":"B1.1","d":16,' +
      '"grade":"8.8","p":[50,40,0],"axis":[0,0,1],' +
      '"length":40},' +
      '{"kind":"plate","id":"P1","t":12,' +
      '"origin":[0,0,0],"x":[1,0,0],"z":[0,0,1],' +
      '"poly":{"pts":[[0,0],[200,0],[200,150],[0,150]],' +
      '"bulge":[0,0,0,0]}},' +
      '{"kind":"weld","id":"W1","type":"fillet",' +
      '"a":5,"length":150,"from":[0,0,0],' +
      '"to":[150,0,0]}' +
      ']}'
    );
  });

  it('S12-37: נרמול אפס שלילי', () => {
    const v = withPlate({
      origin: [-0, -0.0004, 0]
    });

    expect(value(signature(v))).toBe(value(signature(A)));
  });

  it('S12-38: חתימה לווריאנט ריק', () => {
    expect(value(signature(variant('EMPTY'))))
      .toBe('{"parts":[]}');
  });

  it('S12-39: חתימה אינה תלויה בסדר מפתחות הקלט', () => {
    const p: PlateSig = {
      poly: {
        bulge: P1.poly.bulge,
        pts: P1.poly.pts
      },
      z: P1.z,
      x: P1.x,
      origin: P1.origin,
      t: P1.t,
      id: P1.id,
      kind: 'plate'
    };

    expect(
      value(signature(variant('X', p)))
    ).toBe(
      value(signature(variant('Y', P1)))
    );
  });

  it('S12-40: עיגול וקטורים ונקודות מתאר וקשתות', () => {
    const v = withPlate({
      origin: [1.2346, -2.3456, -0.0001],
      poly: {
        pts: [
          [0.0004, 0],
          [200.0004, 0],
          [200, 150],
          [0, 150]
        ],
        bulge: [0.1236, -0.1236, 0, 0]
      }
    });

    const s = value(signature(v));

    expect(s).toContain(
      '"origin":[1.235,-2.346,0]'
    );

    expect(s).toContain(
      '"pts":[[0,0],[200,0],[200,150],[0,150]]'
    );

    expect(s).toContain(
      '"bulge":[0.124,-0.124,0,0]'
    );
  });

  it('S12-41: חתימה של מספר סופי גדול', () => {
    const v = withPlate({ t: Number.MAX_VALUE });
    const s = value(signature(v));

    expect(s).toContain(
      `"t":${JSON.stringify(Number.MAX_VALUE)}`
    );

    expect(s).not.toContain('null');
  });

  it('S12-42: חתימה וזהות בסבולת הן פעולות שונות', () => {
    const v = withPlate({ t: 12.05 });

    expect(value(diffVariants(A, v)).same).toBe(true);

    expect(value(signature(A)))
      .not.toBe(value(signature(v)));
  });
});

describe('S12 - validation', () => {
  const invalidNumbers: VariantSig[] = [
    withPlate({ t: NaN }),
    withPlate({ origin: [Infinity, 0, 0] }),
    withPlate({ x: [NaN, 0, 0] }),
    withPlate({ z: [0, 0, -Infinity] }),
    withPlate({
      poly: {
        pts: [[NaN, 0], [1, 1]],
        bulge: [0, 0]
      }
    }),
    withPlate({
      poly: {
        pts: P1.poly.pts,
        bulge: [0, Infinity, 0, 0]
      }
    }),
    withBolt({ d: Infinity }),
    withBolt({ p: [0, NaN, 0] }),
    withBolt({ axis: [0, 0, Infinity] }),
    withBolt({ length: NaN }),
    withWeld({ a: NaN }),
    withWeld({ length: Infinity }),
    withWeld({ from: [0, NaN, 0] }),
    withWeld({ to: [0, 0, -Infinity] })
  ];

  it('S12-43: מספר לא סופי בכל שדה מספרי', () => {
    for (const v of invalidNumbers) {
      expect(errorCode(diffVariants(A, v)))
        .toBe('S12-NUM');

      expect(errorCode(diffVariants(v, A)))
        .toBe('S12-NUM');

      expect(errorCode(signature(v)))
        .toBe('S12-NUM');

      expect(errorCode(groupIdentical([A, v])))
        .toBe('S12-NUM');
    }
  });

  it('S12-44: סבולת לא תקינה', () => {
    for (const tol of [0, -1, NaN, Infinity, -Infinity]) {
      expect(
        errorCode(diffVariants(A, B, { tol }))
      ).toBe('S12-TOL');

      expect(
        errorCode(groupIdentical([A, B], { tol }))
      ).toBe('S12-TOL');

      expect(
        errorCode(groupIdentical([], { tol }))
      ).toBe('S12-TOL');
    }
  });

  it('S12-45: מזהה חלק כפול', () => {
    const v = variant('DUP', P1, P1);

    expect(errorCode(diffVariants(A, v)))
      .toBe('S12-DUP');

    expect(errorCode(diffVariants(v, A)))
      .toBe('S12-DUP');

    expect(errorCode(signature(v)))
      .toBe('S12-DUP');

    expect(errorCode(groupIdentical([A, v])))
      .toBe('S12-DUP');
  });

  it('S12-46: מזהה כפול בין סוגי חלקים שונים', () => {
    const v = variant(
      'DUP',
      P1,
      { ...B11, id: P1.id }
    );

    expect(errorCode(signature(v))).toBe('S12-DUP');
  });

  it('S12-47: מתאר עם פחות משתי נקודות', () => {
    const invalidPolys: Poly[] = [
      { pts: [], bulge: [] },
      { pts: [[0, 0]], bulge: [0] }
    ];

    for (const poly of invalidPolys) {
      const v = withPlate({ poly });

      expect(errorCode(diffVariants(A, v)))
        .toBe('S12-POLY');

      expect(errorCode(signature(v)))
        .toBe('S12-POLY');

      expect(errorCode(groupIdentical([A, v])))
        .toBe('S12-POLY');
    }
  });

  it('S12-48: אורך מערך bulge אינו תואם', () => {
    const v = withPlate({
      poly: {
        pts: P1.poly.pts,
        bulge: [0, 0, 0]
      }
    });

    expect(errorCode(diffVariants(A, v)))
      .toBe('S12-POLY');

    expect(errorCode(signature(v)))
      .toBe('S12-POLY');

    expect(errorCode(groupIdentical([A, v])))
      .toBe('S12-POLY');
  });

  it('S12-49: מתאר בן שתי נקודות מותר בחוזה S12', () => {
    const v = withPlate({
      poly: polyOf([[0, 0], [100, 0]])
    });

    expect(signature(v).ok).toBe(true);
    expect(value(diffVariants(v, v))).toEqual(SAME);

    expect(value(groupIdentical([v])))
      .toEqual([[v.id]]);
  });

  it('S12-50: מזהה וריאנט כפול בקיבוץ בלבד', () => {
    const v = { ...B, id: A.id };

    expect(errorCode(groupIdentical([A, v])))
      .toBe('S12-DUPV');

    expect(diffVariants(A, v).ok).toBe(true);
  });

  it('S12-51: קדימות NUM לפני TOL', () => {
    const v = withPlate({ t: NaN });

    expect(
      errorCode(diffVariants(A, v, { tol: 0 }))
    ).toBe('S12-NUM');
  });

  it('S12-52: קדימות TOL לפני DUP', () => {
    const v = variant('DUP', P1, P1);

    expect(
      errorCode(diffVariants(v, A, { tol: -1 }))
    ).toBe('S12-TOL');
  });

  it('S12-53: קדימות DUP לפני POLY', () => {
    const p: PlateSig = {
      ...P1,
      poly: { pts: [], bulge: [] }
    };

    const v = variant('DUP', p, p);

    expect(errorCode(diffVariants(v, A)))
      .toBe('S12-DUP');

    expect(errorCode(signature(v)))
      .toBe('S12-DUP');
  });

  it('S12-54: קדימות POLY לפני DUPV', () => {
    const v = withPlate({
      poly: { pts: [], bulge: [] }
    }, A.id);

    expect(errorCode(groupIdentical([A, v])))
      .toBe('S12-POLY');
  });

  it('S12-55: קדימות NUM גם בין וריאנטים שונים', () => {
    const a = variant('DUP', P1, P1);
    const b = withPlate({ t: NaN });

    expect(errorCode(diffVariants(a, b)))
      .toBe('S12-NUM');

    expect(errorCode(groupIdentical([a, b])))
      .toBe('S12-NUM');
  });

  it('S12-56: אימות a קודם כאשר קוד השגיאה זהה', () => {
    const a = variant('FIRST', { ...P1, t: NaN });
    const b = variant('SECOND', { ...P1, t: Infinity });

    const result = diffVariants(a, b);

    expect(errorCode(result)).toBe('S12-NUM');

    if (!result.ok) {
      expect(result.errors[0].text).toContain('FIRST');
      expect(result.errors[0].text).not.toContain('SECOND');
    }
  });
});

describe('S12 - purity and performance', () => {
  it('S12-57: הקלט אינו משתנה גם כשהוא מוקפא', () => {
    const a = deepFreeze(
      variant('A', P1, B11, W1)
    );

    const b = deepFreeze(
      variant(
        'B',
        { ...P1, t: 14 },
        B11,
        W1
      )
    );

    const beforeA = JSON.stringify(a);
    const beforeB = JSON.stringify(b);

    expect(diffVariants(a, b).ok).toBe(true);
    expect(groupIdentical([a, b]).ok).toBe(true);
    expect(signature(a).ok).toBe(true);

    expect(JSON.stringify(a)).toBe(beforeA);
    expect(JSON.stringify(b)).toBe(beforeB);
  });

  it('S12-58: כל קריאה מחזירה פלט עצמאי', () => {
    const d1 = value(diffVariants(A, B));
    const d2 = value(diffVariants(A, B));

    expect(d1).toEqual(d2);
    expect(d1).not.toBe(d2);
    expect(d1.added).not.toBe(d2.added);
    expect(d1.removed).not.toBe(d2.removed);
    expect(d1.changed).not.toBe(d2.changed);

    expect(d1.changed[0].changes)
      .not.toBe(d2.changed[0].changes);

    expect(d1.changed[0].changes[0])
      .not.toBe(d2.changed[0].changes[0]);

    d1.added.push('EXTRA');
    d1.changed[0].changes[0].a = 999;

    expect(d2.added).toEqual(['B1.2']);
    expect(d2.changed[0].changes[0].a).toBe(16);
  });

  it('S12-59: פלט קיבוץ עצמאי', () => {
    const g1 = value(groupIdentical([A, B]));
    const g2 = value(groupIdentical([A, B]));

    expect(g1).not.toBe(g2);
    expect(g1[0]).not.toBe(g2[0]);

    g1[0].push('EXTRA');

    expect(g2).toEqual([['A'], ['B']]);
  });

  it('S12-60: דטרמיניזם בכל שלוש הפונקציות', () => {
    const d = diffVariants(A, B);
    const g = groupIdentical([A, B]);
    const s = signature(A);

    for (let i = 0; i < 20; i++) {
      expect(diffVariants(A, B)).toEqual(d);
      expect(groupIdentical([A, B])).toEqual(g);
      expect(signature(A)).toEqual(s);
    }
  });

  it('S12-61: השוואת 500 חלקים בפחות מ-100ms', () => {
    const parts: BoltSig[] = Array.from(
      { length: 500 },
      (_, i) => ({
        ...B11,
        id: `B${i}`,
        p: [i * 50, 0, 0]
      })
    );

    const a: VariantSig = {
      id: 'A',
      parts
    };

    const b: VariantSig = {
      id: 'B',
      parts: parts.map(p => ({
        ...p,
        d: 20
      }))
    };

    const start = performance.now();
    const result = diffVariants(a, b);
    const elapsed = performance.now() - start;

    expect(value(result).changed).toHaveLength(500);
    expect(value(result).maxDelta).toBe(4);
    expect(elapsed).toBeLessThan(100);
  });

  it('S12-62: קיבוץ 200 וריאנטים בני 50 חלקים בפחות משנייה', () => {
    const vs: VariantSig[] = Array.from(
      { length: 200 },
      (_, i) => ({
        id: `V${i}`,
        parts: Array.from(
          { length: 50 },
          (_, j): BoltSig => ({
            ...B11,
            id: `B${j}`,
            p: [j * 50, 0, 0],
            d: j === 49 ? 16 + i : 16
          })
        )
      })
    );

    const start = performance.now();
    const result = groupIdentical(vs);
    const elapsed = performance.now() - start;

    const groups = value(result);

    expect(groups).toHaveLength(200);
    expect(groups.every(g => g.length === 1)).toBe(true);
    expect(groups[0]).toEqual(['V0']);
    expect(groups[199]).toEqual(['V199']);
    expect(elapsed).toBeLessThan(1000);
  });

  it('S12-63: קיבוץ 200 וריאנטים זהים', () => {
    const parts: PlateSig[] = Array.from(
      { length: 50 },
      (_, i) => ({
        ...P1,
        id: `P${i}`,
        origin: [i * 200, 0, 0]
      })
    );

    const vs: VariantSig[] = Array.from(
      { length: 200 },
      (_, i) => ({
        id: `V${i}`,
        parts: i % 2 === 0
          ? [...parts]
          : [...parts].reverse()
      })
    );

    const start = performance.now();
    const result = groupIdentical(vs);
    const elapsed = performance.now() - start;

    expect(value(result)).toEqual([
      vs.map(v => v.id)
    ]);

    expect(elapsed).toBeLessThan(1000);
  });

  it('S12-64: השוואת 2,000 חלקים בפחות משנייה', () => {
    const parts: BoltSig[] = Array.from(
      { length: 2000 },
      (_, i) => ({
        ...B11,
        id: `B${i}`,
        p: [i * 10, 0, 0]
      })
    );

    const a: VariantSig = { id: 'A', parts };

    const b: VariantSig = {
      id: 'B',
      parts: [...parts].reverse()
    };

    const start = performance.now();
    const result = diffVariants(a, b);
    const elapsed = performance.now() - start;

    expect(value(result)).toEqual(SAME);
    expect(elapsed).toBeLessThan(1000);
  });
});
