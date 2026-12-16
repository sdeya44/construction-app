
import { describe, expect, it } from 'vitest';

import {
  copeProfile,
  flangeCutProfile,
  suggestCope,
} from '../src/connector/stages/cope';

import type {
  CopeInput,
  FlangeCutInput,
  SuggestCopeInput,
} from '../src/connector/stages/cope';

import { checkPoly } from '../src/connector/kernel';
import type { Poly, Result } from '../src/connector/kernel';

const B = -Math.tan(Math.PI / 8);
const EPS = 1e-6;

const base: CopeInput = {
  h: 300,
  L: 1000,
  r: 0,
};

const flange: FlangeCutInput = {
  bf: 200,
  L: 500,
  c: 100,
  keep: 100,
  r: 0,
};

const support: SuggestCopeInput = {
  supportBf: 200,
  supportTw: 10,
  beamTf: 15,
  gap: 10,
};

function unwrap<T>(result: Result<T>): T {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      result.errors.map((e) => e.code).join(', ')
    );
  }

  return result.value;
}

function expectError<T>(
  result: Result<T>,
  code: string
): void {
  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('התקבלה הצלחה במקום שגיאה');
  }

  expect(result.errors[0]?.code).toBe(code);
  expect(result.errors[0]?.text.length).toBeGreaterThan(0);
}

function expectNear(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(EPS);
}

// שטח חתום הכולל את תיקוני קטעי הקשתות.
function signedArea(p: Poly): number {
  let area = 0;

  for (let j = 0; j < p.pts.length; j++) {
    const a = p.pts[j];
    const b = p.pts[(j + 1) % p.pts.length];

    area += (a[0] * b[1] - b[0] * a[1]) / 2;

    const bulge = p.bulge[j];

    if (bulge !== 0) {
      const theta = 4 * Math.atan(bulge);

      const chord = Math.hypot(
        b[0] - a[0],
        b[1] - a[1]
      );

      const rho =
        chord / (2 * Math.sin(Math.abs(theta) / 2));

      area +=
        (rho * rho / 2) *
        (theta - Math.sin(theta));
    }
  }

  return area;
}

// היקף הכולל אורכי קשתות במקום מיתרים.
function perimeter(p: Poly): number {
  let length = 0;

  for (let j = 0; j < p.pts.length; j++) {
    const a = p.pts[j];
    const b = p.pts[(j + 1) % p.pts.length];

    const chord = Math.hypot(
      b[0] - a[0],
      b[1] - a[1]
    );

    const bulge = p.bulge[j];

    if (bulge === 0) {
      length += chord;
    } else {
      const theta = Math.abs(4 * Math.atan(bulge));
      const rho = chord / (2 * Math.sin(theta / 2));

      length += rho * theta;
    }
  }

  return length;
}

function expectValid(p: Poly): void {
  expect(checkPoly(p)).toEqual([]);
  expect(p.pts.length).toBe(p.bulge.length);
  expect(signedArea(p)).toBeGreaterThan(0);
}

function expectBulges(
  p: Poly,
  arcIndices: readonly number[]
): void {
  expect(p.bulge.length).toBe(p.pts.length);

  p.bulge.forEach((b, j) => {
    expectNear(b, arcIndices.includes(j) ? B : 0);
  });
}

describe('S3 — copeProfile', () => {
  it('S3-01: מלבן ללא קיטומים', () => {
    const p = unwrap(copeProfile(base));

    expect(p.pts).toEqual([
      [0, 0],
      [1000, 0],
      [1000, 300],
      [0, 300],
    ]);

    expectBulges(p, []);
    expectNear(signedArea(p), 300000);
    expectNear(perimeter(p), 2600);
    expectValid(p);
  });

  it('S3-02: קיטום עליון חד', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        top: { c: 100, d: 40 },
      })
    );

    expect(p.pts).toEqual([
      [0, 0],
      [1000, 0],
      [1000, 300],
      [100, 300],
      [100, 260],
      [0, 260],
    ]);

    expectBulges(p, []);
    expectNear(signedArea(p), 296000);
    expectNear(perimeter(p), 2600);
    expectValid(p);
  });

  it('S3-03: קיטום עליון עם רדיוס 10', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        top: { c: 100, d: 40 },
        r: 10,
      })
    );

    expect(p.pts).toEqual([
      [0, 0],
      [1000, 0],
      [1000, 300],
      [100, 300],
      [100, 270],
      [90, 260],
      [0, 260],
    ]);

    expectBulges(p, [4]);
    expectNear(signedArea(p), 296021.4601837);
    expectNear(perimeter(p), 2595.7079633);
    expectValid(p);
  });

  it('S3-04: שני קיטומים חדים', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        top: { c: 100, d: 40 },
        bottom: { c: 80, d: 30 },
      })
    );

    expect(p.pts).toEqual([
      [0, 30],
      [80, 30],
      [80, 0],
      [1000, 0],
      [1000, 300],
      [100, 300],
      [100, 260],
      [0, 260],
    ]);

    expectBulges(p, []);
    expectNear(signedArea(p), 293600);
    expectNear(perimeter(p), 2600);
    expectValid(p);
  });

  it('S3-05: קיטום תחתון עם רדיוס 10', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        bottom: { c: 80, d: 30 },
        r: 10,
      })
    );

    expect(p.pts).toEqual([
      [0, 30],
      [70, 30],
      [80, 20],
      [80, 0],
      [1000, 0],
      [1000, 300],
      [0, 300],
    ]);

    expectBulges(p, [1]);
    expectNear(signedArea(p), 297621.4601837);
    expectNear(perimeter(p), 2595.7079633);
    expectValid(p);
  });

  it('S3-06: אזהרת קיטום רדוד', () => {
    const result = copeProfile({
      ...base,
      top: { c: 100, d: 10 },
      tf: 15,
    });

    unwrap(result);

    if (result.ok) {
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0].code).toBe('S3-SHALLOW');
    }
  });

  it('S3-07: עומק שווה לעובי אגף', () => {
    const result = copeProfile({
      ...base,
      top: { c: 100, d: 15 },
      tf: 15,
    });

    unwrap(result);

    if (result.ok) {
      expect(result.warnings).toEqual([]);
    }
  });

  it('S3-08: ללא עובי אגף אין אזהרה', () => {
    const result = copeProfile({
      ...base,
      top: { c: 100, d: 10 },
    });

    unwrap(result);

    if (result.ok) {
      expect(result.warnings).toEqual([]);
    }
  });

  it('S3-09: שני קיטומים עם רדיוס', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        top: { c: 100, d: 40 },
        bottom: { c: 80, d: 30 },
        r: 10,
      })
    );

    expect(p.pts).toEqual([
      [0, 30],
      [70, 30],
      [80, 20],
      [80, 0],
      [1000, 0],
      [1000, 300],
      [100, 300],
      [100, 270],
      [90, 260],
      [0, 260],
    ]);

    expectBulges(p, [1, 7]);

    expectNear(
      signedArea(p),
      293600 + 200 * (1 - Math.PI / 4)
    );

    expectNear(
      perimeter(p),
      2600 - 40 + 10 * Math.PI
    );

    expectValid(p);
  });

  it('S3-10: ערכים לא סופיים בכל שדות הקלט', () => {
    const cases: CopeInput[] = [
      { ...base, h: NaN },
      { ...base, L: Infinity },
      { ...base, r: -Infinity },
      { ...base, tf: NaN },
      { ...base, top: { c: NaN, d: 40 } },
      { ...base, top: { c: 100, d: Infinity } },
      { ...base, bottom: { c: Infinity, d: 30 } },
      { ...base, bottom: { c: 80, d: NaN } },
    ];

    cases.forEach((input) => {
      expectError(copeProfile(input), 'S3-NUM');
    });
  });

  it('S3-11: מידות לא תקינות', () => {
    const cases: CopeInput[] = [
      { ...base, h: 0 },
      { ...base, h: -1 },
      { ...base, L: 0 },
      { ...base, L: -1 },
      { ...base, r: -1 },
      { ...base, top: { c: 0, d: 40 } },
      { ...base, top: { c: 100, d: 0 } },
      { ...base, bottom: { c: -1, d: 30 } },
      { ...base, bottom: { c: 80, d: -1 } },
    ];

    cases.forEach((input) => {
      expectError(copeProfile(input), 'S3-DIM');
    });
  });

  it('S3-12: אורך קיטום שווה או גדול מאורך הקורה', () => {
    expectError(
      copeProfile({
        ...base,
        top: { c: 1000, d: 40 },
      }),
      'S3-LEN'
    );

    expectError(
      copeProfile({
        ...base,
        bottom: { c: 1001, d: 30 },
      }),
      'S3-LEN'
    );
  });

  it('S3-13: עומק קיטומים שווה או גדול מגובה הקורה', () => {
    expectError(
      copeProfile({
        ...base,
        top: { c: 100, d: 300 },
      }),
      'S3-DEPTH'
    );

    expectError(
      copeProfile({
        ...base,
        top: { c: 100, d: 180 },
        bottom: { c: 80, d: 120 },
      }),
      'S3-DEPTH'
    );

    expectError(
      copeProfile({
        ...base,
        top: { c: 100, d: 180 },
        bottom: { c: 80, d: 121 },
      }),
      'S3-DEPTH'
    );
  });

  it('S3-14: רדיוס גדול מעומק או מאורך הקיטום', () => {
    expectError(
      copeProfile({
        ...base,
        top: { c: 100, d: 40 },
        r: 41,
      }),
      'S3-RADIUS'
    );

    expectError(
      copeProfile({
        ...base,
        bottom: { c: 10, d: 30 },
        r: 11,
      }),
      'S3-RADIUS'
    );

    expectError(
      copeProfile({
        ...base,
        top: { c: 100, d: 40 },
        bottom: { c: 80, d: 5 },
        r: 10,
      }),
      'S3-RADIUS'
    );
  });

  it('S3-15: רדיוס שווה לעומק הקיטום', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        top: { c: 100, d: 40 },
        r: 40,
      })
    );

    expectNear(
      signedArea(p),
      296000 + 1600 * (1 - Math.PI / 4)
    );

    expectBulges(p, [4]);
    expectValid(p);
  });

  it('S3-16: רדיוס שווה לאורך הקיטום', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        bottom: { c: 10, d: 30 },
        r: 10,
      })
    );

    expectNear(
      signedArea(p),
      299700 + 100 * (1 - Math.PI / 4)
    );

    expectBulges(p, [1]);
    expectValid(p);
  });

  it('S3-17: אורך קיטום קרוב לגבול העליון', () => {
    const c = base.L - EPS;

    const p = unwrap(
      copeProfile({
        ...base,
        top: { c, d: 40 },
      })
    );

    expectNear(signedArea(p), 300000 - c * 40);
    expectValid(p);
  });

  it('S3-18: עומק קיטומים קרוב לגובה הקורה', () => {
    const p = unwrap(
      copeProfile({
        ...base,
        top: { c: 100, d: 150 },
        bottom: { c: 80, d: 150 - EPS },
      })
    );

    expectValid(p);
  });

  it('S3-19: סדר קדימות השגיאות', () => {
    expectError(
      copeProfile({
        ...base,
        h: -1,
        r: NaN,
      }),
      'S3-NUM'
    );

    expectError(
      copeProfile({
        ...base,
        h: 0,
        top: { c: 1000, d: 400 },
      }),
      'S3-DIM'
    );

    expectError(
      copeProfile({
        ...base,
        top: { c: 1000, d: 400 },
        r: 500,
      }),
      'S3-LEN'
    );

    expectError(
      copeProfile({
        ...base,
        top: { c: 100, d: 300 },
        r: 500,
      }),
      'S3-DEPTH'
    );
  });

  it('S3-20: אזהרה נפרדת לכל קיטום רדוד', () => {
    const result = copeProfile({
      ...base,
      top: { c: 100, d: 10 },
      bottom: { c: 80, d: 5 },
      tf: 15,
    });

    unwrap(result);

    if (result.ok) {
      expect(result.warnings.map((w) => w.code)).toEqual([
        'S3-SHALLOW',
        'S3-SHALLOW',
      ]);
    }
  });

  it('S3-21: רדיוס ללא קיטומים אינו משנה מתאר', () => {
    const p = unwrap(
      copeProfile({ ...base, r: 100 })
    );

    expect(p).toEqual(unwrap(copeProfile(base)));
    expectValid(p);
  });

  it('S3-22: טוהר, דטרמיניזם ואובייקטים חדשים', () => {
    const input = Object.freeze({
      ...base,
      top: Object.freeze({ c: 100, d: 40 }),
      bottom: Object.freeze({ c: 80, d: 30 }),
      r: 10,
    });

    const before = JSON.stringify(input);

    const first = unwrap(copeProfile(input));
    const second = unwrap(copeProfile(input));

    expect(JSON.stringify(input)).toBe(before);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.pts).not.toBe(second.pts);
    expect(first.bulge).not.toBe(second.bulge);
    expect(first.pts[0]).not.toBe(second.pts[0]);
  });
});

describe('S3 — flangeCutProfile', () => {
  it('S3-23: חיתוך אגף חד וממורכז', () => {
    const p = unwrap(flangeCutProfile(flange));

    expect(p.pts).toEqual([
      [0, -50],
      [100, -50],
      [100, -100],
      [500, -100],
      [500, 100],
      [100, 100],
      [100, 50],
      [0, 50],
    ]);

    expectBulges(p, []);
    expectNear(signedArea(p), 90000);
    expectNear(perimeter(p), 1400);
    expectValid(p);
  });

  it('S3-24: חיתוך אגף עם רדיוס 10', () => {
    const p = unwrap(
      flangeCutProfile({ ...flange, r: 10 })
    );

    expect(p.pts).toEqual([
      [0, -50],
      [90, -50],
      [100, -60],
      [100, -100],
      [500, -100],
      [500, 100],
      [100, 100],
      [100, 60],
      [90, 50],
      [0, 50],
    ]);

    expectBulges(p, [1, 7]);
    expectNear(signedArea(p), 90042.9203673);
    expectNear(perimeter(p), 1391.4159265);
    expectValid(p);
  });

  it('S3-25: ערכים לא סופיים', () => {
    const cases: FlangeCutInput[] = [
      { ...flange, bf: NaN },
      { ...flange, L: Infinity },
      { ...flange, c: NaN },
      { ...flange, keep: -Infinity },
      { ...flange, r: Infinity },
    ];

    cases.forEach((input) => {
      expectError(flangeCutProfile(input), 'S3-NUM');
    });
  });

  it('S3-26: מידות אגף לא תקינות', () => {
    const cases: FlangeCutInput[] = [
      { ...flange, bf: 0 },
      { ...flange, bf: -1 },
      { ...flange, L: 0 },
      { ...flange, L: -1 },
      { ...flange, c: 0 },
      { ...flange, c: -1 },
      { ...flange, r: -1 },
    ];

    cases.forEach((input) => {
      expectError(flangeCutProfile(input), 'S3-DIM');
    });
  });

  it('S3-27: רוחב אגף נשאר לא תקין', () => {
    [0, -1, 200, 201].forEach((keep) => {
      expectError(
        flangeCutProfile({ ...flange, keep }),
        'S3-KEEP'
      );
    });
  });

  it('S3-28: אורך חיתוך לא תקין', () => {
    [500, 501].forEach((c) => {
      expectError(
        flangeCutProfile({ ...flange, c }),
        'S3-LEN'
      );
    });
  });

  it('S3-29: רדיוס גדול מהמותר', () => {
    expectError(
      flangeCutProfile({ ...flange, r: 51 }),
      'S3-RADIUS'
    );

    expectError(
      flangeCutProfile({ ...flange, c: 10, r: 11 }),
      'S3-RADIUS'
    );
  });

  it('S3-30: רדיוס שווה לעומק החיתוך', () => {
    const p = unwrap(
      flangeCutProfile({ ...flange, r: 50 })
    );

    expectNear(
      signedArea(p),
      90000 + 5000 * (1 - Math.PI / 4)
    );

    expectBulges(p, [1, 7]);
    expectValid(p);
  });

  it('S3-31: רדיוס שווה לאורך החיתוך', () => {
    const p = unwrap(
      flangeCutProfile({
        ...flange,
        c: 10,
        r: 10,
      })
    );

    expectNear(
      signedArea(p),
      99000 + 200 * (1 - Math.PI / 4)
    );

    expectBulges(p, [1, 7]);
    expectValid(p);
  });

  it('S3-32: אורך חיתוך קרוב לגבול העליון', () => {
    const c = flange.L - EPS;

    const p = unwrap(
      flangeCutProfile({ ...flange, c })
    );

    expectNear(
      signedArea(p),
      flange.L * flange.bf -
        c * (flange.bf - flange.keep)
    );

    expectValid(p);
  });

  it('S3-33: רוחב נשאר קרוב לגבולות', () => {
    const narrow = unwrap(
      flangeCutProfile({
        ...flange,
        keep: EPS,
      })
    );

    const wide = unwrap(
      flangeCutProfile({
        ...flange,
        keep: flange.bf - EPS,
      })
    );

    expectValid(narrow);
    expectValid(wide);
  });

  it('S3-34: סדר קדימות השגיאות', () => {
    expectError(
      flangeCutProfile({
        ...flange,
        bf: 0,
        r: NaN,
      }),
      'S3-NUM'
    );

    expectError(
      flangeCutProfile({
        ...flange,
        bf: 0,
        keep: 0,
      }),
      'S3-DIM'
    );

    expectError(
      flangeCutProfile({
        ...flange,
        keep: 0,
        c: 500,
      }),
      'S3-KEEP'
    );

    expectError(
      flangeCutProfile({
        ...flange,
        c: 500,
        r: 100,
      }),
      'S3-LEN'
    );
  });

  it('S3-35: טוהר ודטרמיניזם', () => {
    const input = Object.freeze({
      ...flange,
      r: 10,
    });

    const before = JSON.stringify(input);

    const first = unwrap(flangeCutProfile(input));
    const second = unwrap(flangeCutProfile(input));

    expect(JSON.stringify(input)).toBe(before);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.pts).not.toBe(second.pts);
    expect(first.bulge).not.toBe(second.bulge);
    expect(first.pts[0]).not.toBe(second.pts[0]);
  });
});

describe('S3 — suggestCope', () => {
  it('S3-36: הדוגמה המספרית המחייבת', () => {
    expect(unwrap(suggestCope(support))).toEqual({
      c: 105,
      d: 25,
    });
  });

  it('S3-37: עובי ווב תמיכה שווה או גדול מרוחב האגף', () => {
    [200, 201].forEach((supportTw) => {
      expectError(
        suggestCope({ ...support, supportTw }),
        'S3-SUPPORT'
      );
    });
  });

  it('S3-38: מידות תמיכה לא תקינות', () => {
    const cases: SuggestCopeInput[] = [
      { ...support, gap: -1 },
      { ...support, beamTf: 0 },
      { ...support, beamTf: -1 },
      { ...support, supportBf: 0 },
      { ...support, supportBf: -1 },
    ];

    cases.forEach((input) => {
      expectError(suggestCope(input), 'S3-DIM');
    });
  });

  it('S3-39: ערכים לא סופיים', () => {
    const cases: SuggestCopeInput[] = [
      { ...support, supportBf: NaN },
      { ...support, supportTw: Infinity },
      { ...support, beamTf: -Infinity },
      { ...support, gap: NaN },
    ];

    cases.forEach((input) => {
      expectError(suggestCope(input), 'S3-NUM');
    });
  });

  it('S3-40: מרווח אפס', () => {
    expect(
      unwrap(suggestCope({ ...support, gap: 0 }))
    ).toEqual({
      c: 95,
      d: 15,
    });
  });

  it('S3-41: עובי ווב אפס לפי החוזה המפורש', () => {
    expect(
      unwrap(suggestCope({ ...support, supportTw: 0 }))
    ).toEqual({
      c: 110,
      d: 25,
    });
  });

  it('S3-42: עובי ווב שלילי לפי החוזה המפורש', () => {
    expect(
      unwrap(suggestCope({ ...support, supportTw: -10 }))
    ).toEqual({
      c: 115,
      d: 25,
    });
  });

  it('S3-43: סדר קדימות השגיאות', () => {
    expectError(
      suggestCope({
        ...support,
        gap: -1,
        beamTf: NaN,
      }),
      'S3-NUM'
    );

    expectError(
      suggestCope({
        ...support,
        gap: -1,
        supportTw: 200,
      }),
      'S3-DIM'
    );
  });

  it('S3-44: טוהר ודטרמיניזם', () => {
    const input = Object.freeze({ ...support });
    const before = JSON.stringify(input);

    const first = unwrap(suggestCope(input));
    const second = unwrap(suggestCope(input));

    expect(JSON.stringify(input)).toBe(before);
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });

  it('S3-45: גלישה מספרית בתוצאת החישוב', () => {
    expectError(
      suggestCope({
        ...support,
        beamTf: Number.MAX_VALUE,
        gap: Number.MAX_VALUE,
      }),
      'S3-NUM'
    );
  });
});
