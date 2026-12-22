
import { describe, expect, it } from 'vitest';

import type {
  Poly,
  Result,
  Vec2,
} from '../src/connector/kernel';

import { polyOf } from '../src/connector/kernel';

import type {
  Contact,
  WeldPattern,
  WeldPlan,
} from '../src/connector/stages/weldPlan';

import {
  findContacts,
  planWelds,
} from '../src/connector/stages/weldPlan';

const A = polyOf([
  [0, 0],
  [100, 0],
  [100, 50],
  [0, 50],
]);

function rect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Poly {
  return polyOf([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);
}

function unwrap<T>(r: Result<T>): T {
  expect(r.ok).toBe(true);

  if (!r.ok) {
    throw new Error(r.errors.map((e) => e.code).join(','));
  }

  return r.value;
}

function errorCode<T>(r: Result<T>): string {
  expect(r.ok).toBe(false);

  if (r.ok) {
    throw new Error('התקבלה הצלחה במקום שגיאה');
  }

  expect(r.errors[0].text.length).toBeGreaterThan(0);

  return r.errors[0].code;
}

function contact(length: number): Contact {
  return {
    a: 0,
    b: 0,
    p0: [0, 0],
    p1: [length, 0],
    length,
  };
}

function intermittent(
  L: number,
  len: number,
  gap: number,
  sides: 1 | 2 = 1,
): Result<WeldPlan> {
  return planWelds(
    [contact(L)],
    {
      pattern: { kind: 'intermittent', len, gap },
      sides,
      size: 5,
    },
  );
}

function ranges(plan: WeldPlan): number[][] {
  return plan.segments.map(
    (s) => [s.p0[0], s.p1[0]],
  );
}

const continuousOptions = {
  pattern: { kind: 'continuous' } as const,
  sides: 1 as const,
  size: 5,
};

describe('S8 — findContacts', () => {
  it('S8-01 מגע חלקי באורך 30', () => {
    const B = rect(100, 10, 160, 40);

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 1,
        b: 3,
        p0: [100, 10],
        p1: [100, 40],
        length: 30,
      },
    ]);
  });

  it('S8-02 חפיפה חלקית באורך 20', () => {
    const B = rect(100, 30, 160, 80);

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 1,
        b: 3,
        p0: [100, 30],
        p1: [100, 50],
        length: 20,
      },
    ]);
  });

  it('S8-03 מרחק 0.2 מחוץ לסבולת', () => {
    const B = rect(100.2, 10, 160, 40);

    expect(unwrap(findContacts(A, B))).toEqual([]);
  });

  it('S8-04 מרחק 0.05 בתוך הסבולת', () => {
    const B = rect(100.05, 10, 160, 40);

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 1,
        b: 3,
        p0: [100, 10],
        p1: [100, 40],
        length: 30,
      },
    ]);
  });

  it('S8-05 מגע בנקודה בלבד אינו מוחזר', () => {
    const B = rect(100, 50, 160, 80);

    expect(unwrap(findContacts(A, B))).toEqual([]);
  });

  it('S8-06 מגע אופקי בכיוון הקצה של A', () => {
    const B = rect(0, 50, 100, 80);

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 2,
        b: 0,
        p0: [100, 50],
        p1: [0, 50],
        length: 100,
      },
    ]);
  });

  it('S8-07 סימטריה בהחלפת המתארים', () => {
    const B = rect(100.05, 10, 160, 40);

    const ab = unwrap(findContacts(A, B));
    const ba = unwrap(findContacts(B, A));

    expect(ab).toHaveLength(1);
    expect(ba).toHaveLength(1);

    expect(ba[0]).toEqual({
      a: ab[0].b,
      b: ab[0].a,
      p0: [100.05, 40],
      p1: [100.05, 10],
      length: 30,
    });
  });

  it('S8-08 חפיפה באורך 0.001 אינה מוחזרת', () => {
    const B = rect(100, 49.999, 160, 80);

    expect(unwrap(findContacts(A, B))).toEqual([]);
  });

  it('S8-09 חפיפה בדיוק בסבולת אינה מוחזרת', () => {
    const P = rect(0, 0, 10, 10);
    const B = rect(10, 0, 20, 0.1);

    expect(unwrap(findContacts(P, B))).toEqual([]);
  });

  it('S8-10 חפיפה מעט מעל הסבולת מוחזרת', () => {
    const P = rect(0, 0, 10, 10);
    const B = rect(10, 0, 20, 0.101);

    expect(unwrap(findContacts(P, B))).toEqual([
      {
        a: 1,
        b: 3,
        p0: [10, 0],
        p1: [10, 0.101],
        length: 0.101,
      },
    ]);
  });

  it('S8-11 שני מגעים בו זמנית ומיון תקין', () => {
    const B = rect(0, -10, 100, 60);

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 1,
        b: 1,
        p0: [100, 0],
        p1: [100, 50],
        length: 50,
      },
      {
        a: 3,
        b: 3,
        p0: [0, 50],
        p1: [0, 0],
        length: 50,
      },
    ]);
  });

  it('S8-12 ערך NaN בנקודה', () => {
    const B = polyOf([
      [NaN, 0],
      [100, 0],
      [100, 50],
    ]);

    expect(errorCode(findContacts(A, B))).toBe('S8-NUM');
  });

  it('S8-13 ערך Infinity בנקודה', () => {
    const B = polyOf([
      [0, Infinity],
      [100, 0],
      [100, 50],
    ]);

    expect(errorCode(findContacts(A, B))).toBe('S8-NUM');
  });

  it('S8-14 פחות משלוש נקודות', () => {
    const B = polyOf([[0, 0], [100, 0]]);

    expect(errorCode(findContacts(A, B))).toBe('S8-POLY');
  });

  it('S8-15 קשת אינה נתמכת', () => {
    const B: Poly = {
      pts: A.pts,
      bulge: [0, 0.5, 0, 0],
    };

    expect(errorCode(findContacts(A, B))).toBe('S8-POLY');
  });

  it('S8-16 מספר ערכי bulge אינו תואם', () => {
    const B: Poly = {
      pts: A.pts,
      bulge: [0, 0],
    };

    expect(errorCode(findContacts(A, B))).toBe('S8-POLY');
  });

  it('S8-17 ערך bulge לא סופי', () => {
    const B: Poly = {
      pts: A.pts,
      bulge: [0, NaN, 0, 0],
    };

    expect(errorCode(findContacts(A, B))).toBe('S8-NUM');
  });

  it('S8-18 קדימות שגיאה מספרית לשגיאת מתאר', () => {
    const B = polyOf([[NaN, 0]]);

    expect(errorCode(findContacts(A, B))).toBe('S8-NUM');
  });

  it('S8-19 קצה באורך אפס אינו גורם לשגיאה', () => {
    const B = polyOf([
      [100, 10],
      [160, 10],
      [160, 10],
      [160, 40],
      [100, 40],
    ]);

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 1,
        b: 4,
        p0: [100, 10],
        p1: [100, 40],
        length: 30,
      },
    ]);
  });

  it('S8-20 מתארים מרוחקים', () => {
    expect(
      unwrap(findContacts(A, rect(200, 200, 300, 300))),
    ).toEqual([]);
  });

  it('S8-21 עיגול קואורדינטות לתשע ספרות', () => {
    const B = rect(
      100,
      10.1234567894,
      160,
      40.1234567894,
    );

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 1,
        b: 3,
        p0: [100, 10.123456789],
        p1: [100, 40.123456789],
        length: 30,
      },
    ]);
  });

  it('S8-22 ביטול אפס שלילי', () => {
    const P = polyOf([
      [-0, -0],
      [100, 0],
      [100, 50],
      [0, 50],
    ]);

    const B = rect(-10, 0, 0, 50);
    const result = unwrap(findContacts(P, B));

    expect(result).toHaveLength(1);

    for (const c of result) {
      for (const v of [...c.p0, ...c.p1]) {
        expect(Object.is(v, -0)).toBe(false);
      }
    }
  });

  it('S8-23 מגע אלכסוני', () => {
    const P = polyOf([
      [0, 0],
      [100, 100],
      [0, 100],
    ]);

    const B = polyOf([
      [25, 25],
      [75, 75],
      [100, 0],
    ]);

    expect(unwrap(findContacts(P, B))).toEqual([
      {
        a: 0,
        b: 0,
        p0: [25, 25],
        p1: [75, 75],
        length: 70.710678119,
      },
    ]);
  });

  it('S8-24 קצוות שאינם מקבילים', () => {
    const B = polyOf([
      [100, 10],
      [160, 10],
      [160, 40],
      [100.001, 40],
    ]);

    expect(unwrap(findContacts(A, B))).toEqual([]);
  });

  it('S8-25 סטייה זוויתית בתוך הסבולת', () => {
    const B = polyOf([
      [100, 10],
      [160, 10],
      [160, 40],
      [100.00001, 40],
    ]);

    expect(unwrap(findContacts(A, B))).toEqual([
      {
        a: 1,
        b: 3,
        p0: [100, 10],
        p1: [100, 40],
        length: 30,
      },
    ]);
  });

  it('S8-26 אי שינוי קלט ודטרמיניזם', () => {
    const B = rect(100, 10, 160, 40);

    const before = JSON.stringify([A, B]);

    const first = findContacts(A, B);
    const second = findContacts(A, B);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(JSON.stringify([A, B])).toBe(before);
  });
});

describe('S8 — planWelds', () => {
  it('S8-27 אורך 100 עם len30 gap20', () => {
    const p = unwrap(intermittent(100, 30, 20));

    expect(ranges(p)).toEqual([
      [0, 30],
      [70, 100],
    ]);

    expect(p.totalLength).toBe(60);
    expect(p.segments.map((s) => s.length)).toEqual([30, 30]);
  });

  it('S8-28 אורך 250 עם len50 gap50', () => {
    const p = unwrap(intermittent(250, 50, 50));

    expect(ranges(p)).toEqual([
      [0, 50],
      [100, 150],
      [200, 250],
    ]);

    expect(p.totalLength).toBe(150);
  });

  it('S8-29 אורך 140 עם מרווח מחושב 25', () => {
    const p = unwrap(intermittent(140, 30, 20));

    expect(ranges(p)).toEqual([
      [0, 30],
      [55, 85],
      [110, 140],
    ]);

    expect(p.totalLength).toBe(90);
  });

  it('S8-30 מגע קצר הופך לריתוך רציף', () => {
    const r = intermittent(60, 30, 20);
    const p = unwrap(r);

    expect(ranges(p)).toEqual([[0, 60]]);
    expect(p.totalLength).toBe(60);

    if (r.ok) {
      expect(r.warnings.map((w) => w.code)).toEqual([
        'S8-W-CONTINUOUS',
      ]);
    }
  });

  it('S8-31 ריתוך רציף בשני צדדים', () => {
    const contacts = unwrap(
      findContacts(A, rect(100, 10, 160, 40)),
    );

    const p = unwrap(
      planWelds(contacts, {
        pattern: { kind: 'continuous' },
        sides: 2,
        size: 6,
      }),
    );

    expect(p).toEqual({
      segments: [
        {
          contact: 0,
          p0: [100, 10],
          p1: [100, 40],
          length: 30,
        },
      ],
      sides: 2,
      size: 6,
      totalLength: 60,
    });
  });

  it('S8-32 גבול מדויק L=2len+gap', () => {
    const r = intermittent(80, 30, 20);
    const p = unwrap(r);

    expect(ranges(p)).toEqual([
      [0, 30],
      [50, 80],
    ]);

    expect(p.totalLength).toBe(60);

    if (r.ok) expect(r.warnings).toEqual([]);
  });

  it('S8-33 מעט מתחת לגבול', () => {
    const r = intermittent(79.999, 30, 20);
    const p = unwrap(r);

    expect(ranges(p)).toEqual([[0, 79.999]]);

    if (r.ok) {
      expect(r.warnings[0].code).toBe('S8-W-CONTINUOUS');
    }
  });

  it('S8-34 מרווח אפס מותר', () => {
    const p = unwrap(intermittent(90, 30, 0));

    expect(ranges(p)).toEqual([
      [0, 30],
      [30, 60],
      [60, 90],
    ]);

    expect(p.totalLength).toBe(90);
  });

  it('S8-35 ריתוך מקוטע בשני צדדים', () => {
    const p = unwrap(intermittent(100, 30, 20, 2));

    expect(p.segments).toHaveLength(2);
    expect(p.totalLength).toBe(120);
    expect(p.sides).toBe(2);
  });

  it('S8-36 רשימת מגעים ריקה', () => {
    expect(
      planWelds([], continuousOptions),
    ).toEqual({
      ok: true,
      value: {
        segments: [],
        sides: 1,
        size: 5,
        totalLength: 0,
      },
      warnings: [],
    });
  });

  it('S8-37 רשימה ריקה בריתוך מקוטע', () => {
    const r = planWelds([], {
      pattern: {
        kind: 'intermittent',
        len: 30,
        gap: 20,
      },
      sides: 2,
      size: 5,
    });

    expect(unwrap(r)).toEqual({
      segments: [],
      sides: 2,
      size: 5,
      totalLength: 0,
    });

    if (r.ok) expect(r.warnings).toEqual([]);
  });

  it('S8-38 גודל תפר לא סופי', () => {
    const r = planWelds([contact(100)], {
      ...continuousOptions,
      size: NaN,
    });

    expect(errorCode(r)).toBe('S8-NUM');
  });

  it('S8-39 אורך קטע לא סופי', () => {
    expect(
      errorCode(intermittent(100, Infinity, 20)),
    ).toBe('S8-NUM');
  });

  it('S8-40 מרווח לא סופי', () => {
    expect(
      errorCode(intermittent(100, 30, NaN)),
    ).toBe('S8-NUM');
  });

  it('S8-41 אורך מגע לא סופי', () => {
    const c = { ...contact(100), length: Infinity };

    expect(
      errorCode(planWelds([c], continuousOptions)),
    ).toBe('S8-NUM');
  });

  it('S8-42 נקודת מגע לא סופית', () => {
    const c: Contact = {
      ...contact(100),
      p0: [NaN, 0],
    };

    expect(
      errorCode(planWelds([c], continuousOptions)),
    ).toBe('S8-NUM');
  });

  it('S8-43 מספר צדדים שגוי', () => {
    const r = planWelds([contact(100)], {
      ...continuousOptions,
      sides: 3 as 1 | 2,
    });

    expect(errorCode(r)).toBe('S8-SIDES');
  });

  it('S8-44 גודל תפר אפס או שלילי', () => {
    for (const size of [0, -5]) {
      const r = planWelds([contact(100)], {
        ...continuousOptions,
        size,
      });

      expect(errorCode(r)).toBe('S8-PARAM');
    }
  });

  it('S8-45 אורך קטע אפס או שלילי', () => {
    for (const len of [0, -30]) {
      expect(
        errorCode(intermittent(100, len, 20)),
      ).toBe('S8-PARAM');
    }
  });

  it('S8-46 מרווח שלילי', () => {
    expect(
      errorCode(intermittent(100, 30, -1)),
    ).toBe('S8-PARAM');
  });

  it('S8-47 קדימות NUM לפני SIDES ו-PARAM', () => {
    const r = planWelds([contact(100)], {
      pattern: {
        kind: 'intermittent',
        len: NaN,
        gap: -1,
      },
      sides: 3 as 1 | 2,
      size: -5,
    });

    expect(errorCode(r)).toBe('S8-NUM');
  });

  it('S8-48 קדימות SIDES לפני PARAM', () => {
    const r = planWelds([contact(100)], {
      ...continuousOptions,
      sides: 0 as 1 | 2,
      size: -5,
    });

    expect(errorCode(r)).toBe('S8-SIDES');
  });

  it('S8-49 אורך מגע אפס או שלילי', () => {
    for (const L of [0, -10]) {
      expect(
        errorCode(
          planWelds([contact(L)], continuousOptions),
        ),
      ).toBe('S8-PARAM');
    }
  });

  it('S8-50 מספר מגעים וסדר קטעים', () => {
    const r = planWelds(
      [contact(100), contact(60), contact(140)],
      {
        pattern: {
          kind: 'intermittent',
          len: 30,
          gap: 20,
        },
        sides: 1,
        size: 5,
      },
    );

    const p = unwrap(r);

    expect(p.segments.map((s) => s.contact)).toEqual([
      0, 0, 1, 2, 2, 2,
    ]);

    expect(ranges(p)).toEqual([
      [0, 30],
      [70, 100],
      [0, 60],
      [0, 30],
      [55, 85],
      [110, 140],
    ]);

    expect(p.totalLength).toBe(210);

    if (r.ok) expect(r.warnings).toHaveLength(1);
  });

  it('S8-51 אזהרה נפרדת לכל מגע קצר', () => {
    const r = planWelds(
      [contact(40), contact(60), contact(100)],
      {
        pattern: {
          kind: 'intermittent',
          len: 30,
          gap: 20,
        },
        sides: 1,
        size: 5,
      },
    );

    expect(unwrap(r).totalLength).toBe(160);

    if (r.ok) {
      expect(r.warnings.map((w) => w.code)).toEqual([
        'S8-W-CONTINUOUS',
        'S8-W-CONTINUOUS',
      ]);
    }
  });

  it('S8-52 ריתוך בכיוון הפוך', () => {
    const c: Contact = {
      a: 0,
      b: 0,
      p0: [100, 50],
      p1: [0, 50],
      length: 100,
    };

    const p = unwrap(
      planWelds([c], {
        pattern: {
          kind: 'intermittent',
          len: 30,
          gap: 20,
        },
        sides: 1,
        size: 5,
      }),
    );

    expect(p.segments).toEqual([
      {
        contact: 0,
        p0: [100, 50],
        p1: [70, 50],
        length: 30,
      },
      {
        contact: 0,
        p0: [30, 50],
        p1: [0, 50],
        length: 30,
      },
    ]);
  });

  it('S8-53 ריתוך אנכי', () => {
    const c: Contact = {
      a: 0,
      b: 0,
      p0: [50, 0],
      p1: [50, 100],
      length: 100,
    };

    const p = unwrap(
      planWelds([c], {
        pattern: {
          kind: 'intermittent',
          len: 30,
          gap: 20,
        },
        sides: 1,
        size: 5,
      }),
    );

    expect(p.segments).toEqual([
      {
        contact: 0,
        p0: [50, 0],
        p1: [50, 30],
        length: 30,
      },
      {
        contact: 0,
        p0: [50, 70],
        p1: [50, 100],
        length: 30,
      },
    ]);
  });

  it('S8-54 ריתוך אלכסוני', () => {
    const c: Contact = {
      a: 0,
      b: 0,
      p0: [0, 0],
      p1: [60, 80],
      length: 100,
    };

    const p = unwrap(
      planWelds([c], {
        pattern: {
          kind: 'intermittent',
          len: 30,
          gap: 20,
        },
        sides: 1,
        size: 5,
      }),
    );

    expect(p.segments).toEqual([
      {
        contact: 0,
        p0: [0, 0],
        p1: [18, 24],
        length: 30,
      },
      {
        contact: 0,
        p0: [42, 56],
        p1: [60, 80],
        length: 30,
      },
    ]);
  });

  it('S8-55 מרווח מחושב שאינו מספר שלם', () => {
    const p = unwrap(intermittent(200, 30, 20));

    expect(ranges(p)).toEqual([
      [0, 30],
      [56.666666667, 86.666666667],
      [113.333333333, 143.333333333],
      [170, 200],
    ]);

    expect(p.totalLength).toBe(120);
  });

  it('S8-56 עיגול אורך כולל לתשע ספרות', () => {
    const p = unwrap(
      planWelds(
        [contact(0.1), contact(0.2)],
        {
          ...continuousOptions,
          sides: 2,
        },
      ),
    );

    expect(p.totalLength).toBe(0.6);
  });

  it('S8-57 גודל התפר מועבר ללא שינוי', () => {
    const size = 5.123456789123;

    const p = unwrap(
      planWelds([contact(100)], {
        ...continuousOptions,
        size,
      }),
    );

    expect(p.size).toBe(size);
  });

  it('S8-58 אי שינוי קלט ודטרמיניזם', () => {
    const c: Contact = Object.freeze({
      a: 0,
      b: 0,
      p0: Object.freeze([0, 0] as Vec2),
      p1: Object.freeze([100, 0] as Vec2),
      length: 100,
    });

    const contacts = Object.freeze([c]);

    const pattern: WeldPattern = Object.freeze({
      kind: 'intermittent',
      len: 30,
      gap: 20,
    });

    const options = Object.freeze({
      pattern,
      sides: 2 as const,
      size: 5,
    });

    const before = JSON.stringify([contacts, options]);

    const first = planWelds(contacts, options);
    const second = planWelds(contacts, options);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(
      JSON.stringify([contacts, options]),
    ).toBe(before);
  });

  it('S8-59 עיבוד 2000 מגעים רציפים', () => {
    const contacts = Array.from(
      { length: 2000 },
      () => contact(100),
    );

    const p = unwrap(
      planWelds(contacts, continuousOptions),
    );

    expect(p.segments).toHaveLength(2000);
    expect(p.totalLength).toBe(200000);
    expect(p.segments[1999].contact).toBe(1999);
  });

  it('S8-60 אימות קלט גם כאשר אין מגעים', () => {
    const r = planWelds([], {
      ...continuousOptions,
      size: 0,
    });

    expect(errorCode(r)).toBe('S8-PARAM');
  });

  it('S8-61 שרשרת מלאה מזיהוי מגע לתכנית ריתוך', () => {
    const B = rect(0, 50, 100, 80);

    const contacts = unwrap(findContacts(A, B));

    const p = unwrap(
      planWelds(contacts, {
        pattern: {
          kind: 'intermittent',
          len: 30,
          gap: 20,
        },
        sides: 2,
        size: 5,
      }),
    );

    expect(p.segments).toEqual([
      {
        contact: 0,
        p0: [100, 50],
        p1: [70, 50],
        length: 30,
      },
      {
        contact: 0,
        p0: [30, 50],
        p1: [0, 50],
        length: 30,
      },
    ]);

    expect(p.totalLength).toBe(120);
  });

  it('S8-62 ביצועי זיהוי מגעים ב-2000 קצוות', () => {
    const P = polyOf(
      Array.from({ length: 2000 }, (_, i): Vec2 => {
        const angle = (2 * Math.PI * i) / 2000;

        return [
          1000 * Math.cos(angle),
          1000 * Math.sin(angle),
        ];
      }),
    );

    const B = polyOf(
      P.pts.map(([x, y]): Vec2 => [x + 5000, y]),
    );

    expect(unwrap(findContacts(P, B))).toEqual([]);
  });
});
