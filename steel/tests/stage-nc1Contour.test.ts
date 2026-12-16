
import { describe, expect, it } from 'vitest';

import type {
  Poly,
  Result,
  Vec2,
} from '../src/connector/kernel';

import { polyOf } from '../src/connector/kernel';

import {
  readContours,
  writeContours,
} from '../src/connector/stages/nc1Contour';

import type {
  Nc1Contour,
  NcFace,
} from '../src/connector/stages/nc1Contour';

function unwrap<T>(result: Result<T>): T {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      result.errors.map(e => e.code).join(', '),
    );
  }

  expect(result.warnings).toEqual([]);

  return result.value;
}

function expectError<T>(
  result: Result<T>,
  code: string,
): void {
  expect(result.ok).toBe(false);

  if (!result.ok) {
    expect(result.errors[0].code).toBe(code);
    expect(result.errors[0].text.length)
      .toBeGreaterThan(0);
  }
}

function contour(
  poly: Poly,
  kind: 'AK' | 'IK' = 'AK',
  face: NcFace = 'v',
): Nc1Contour {
  return { kind, face, poly };
}

function crlf(lines: readonly string[]): string {
  return lines.join('\r\n') + '\r\n';
}

const RECT = contour(
  polyOf([
    [0, 0],
    [200, 0],
    [200, 100],
    [0, 100],
  ]),
);

const RECT_TEXT = crlf([
  'AK',
  '  v       0.00       0.00       0.00',
  '  v     200.00       0.00       0.00',
  '  v     200.00     100.00       0.00',
  '  v       0.00     100.00       0.00',
  '  v       0.00       0.00       0.00',
]);

const NOTCH = contour({
  pts: [
    [0, 0],
    [1000, 0],
    [1000, 300],
    [100, 300],
    [100, 270],
    [90, 260],
    [0, 260],
  ],
  bulge: [
    0, 0, 0, 0,
    -0.41421356237,
    0, 0,
  ],
});

const NOTCH_TEXT = crlf([
  'AK',
  '  v       0.00       0.00       0.00',
  '  v    1000.00       0.00       0.00',
  '  v    1000.00     300.00       0.00',
  '  v     100.00     300.00       0.00',
  '  v     100.00     270.00       0.00',
  '  v      90.00     260.00     -10.00',
  '  v       0.00     260.00       0.00',
  '  v       0.00       0.00       0.00',
]);

const CIRCLE = contour(
  {
    pts: [[61, 30], [39, 30]],
    bulge: [1, 1],
  },
  'IK',
);

const CIRCLE_TEXT = crlf([
  'IK',
  '  v      61.00      30.00       0.00',
  '  v      39.00      30.00     -11.00',
  '  v      61.00      30.00     -11.00',
]);

describe('S13 — nc1Contour', () => {
  it('S13-01 מלבן בפורמט מדויק', () => {
    expect(
      unwrap(writeContours([RECT])),
    ).toBe(RECT_TEXT);
  });

  it('S13-02 קיטום עם רדיוס שלילי', () => {
    expect(
      unwrap(writeContours([NOTCH])),
    ).toBe(NOTCH_TEXT);
  });

  it('S13-03 חור עגול והיפוך כיוון', () => {
    expect(
      unwrap(writeContours([CIRCLE])),
    ).toBe(CIRCLE_TEXT);
  });

  it('S13-04 חור עגול בכיוון תקין מראש', () => {
    const c = contour(
      {
        pts: [[61, 30], [39, 30]],
        bulge: [-1, -1],
      },
      'IK',
    );

    expect(
      unwrap(writeContours([c])),
    ).toBe(CIRCLE_TEXT);
  });

  it('S13-05 קריאת מלבן', () => {
    expect(
      unwrap(readContours(RECT_TEXT)),
    ).toEqual([RECT]);
  });

  it('S13-06 קריאת קיטום מעוגל', () => {
    const result =
      unwrap(readContours(NOTCH_TEXT))[0];

    expect(result.kind).toBe('AK');
    expect(result.face).toBe('v');
    expect(result.poly.pts).toEqual(NOTCH.poly.pts);

    expect(
      Math.abs(
        result.poly.bulge[4]
        - NOTCH.poly.bulge[4],
      ),
    ).toBeLessThanOrEqual(1e-6);

    result.poly.bulge.forEach((b, i) => {
      if (i !== 4) {
        expect(b).toBe(0);
      }
    });
  });

  it('S13-07 קריאת חור עגול בן שתי נקודות', () => {
    const result =
      unwrap(readContours(CIRCLE_TEXT))[0];

    expect(result.kind).toBe('IK');
    expect(result.face).toBe('v');

    expect(result.poly.pts).toEqual([
      [61, 30],
      [39, 30],
    ]);

    expect(result.poly.bulge).toHaveLength(2);

    for (const b of result.poly.bulge) {
      expect(Math.abs(b + 1))
        .toBeLessThanOrEqual(1e-9);
    }
  });

  it('S13-08 קריאת קובץ NC1 מלא', () => {
    const text =
      'ST\r\n'
      + '  HEADER DATA\r\n'
      + '** הערה\r\n'
      + RECT_TEXT
      + 'BO\r\n'
      + '  v 50 30 22\r\n'
      + CIRCLE_TEXT
      + 'SI\r\n'
      + '  TEXT\r\n'
      + 'EN\r\n';

    const result = unwrap(readContours(text));

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual(RECT);
    expect(result[1].kind).toBe('IK');

    expect(
      unwrap(writeContours(result)),
    ).toBe(RECT_TEXT + CIRCLE_TEXT);
  });

  it('S13-09 תמיכה בסופי שורות LF', () => {
    const text = RECT_TEXT.replace(/\r\n/g, '\n');

    expect(
      unwrap(readContours(text)),
    ).toEqual([RECT]);
  });

  it('S13-10 הלוך ושוב של כל הדוגמאות', () => {
    const original = [RECT, NOTCH, CIRCLE];

    const text = unwrap(writeContours(original));
    const parsed = unwrap(readContours(text));

    expect(parsed).toHaveLength(3);

    expect(
      unwrap(writeContours(parsed)),
    ).toBe(text);

    for (let i = 0; i < original.length; i++) {
      expect(parsed[i].kind).toBe(original[i].kind);
      expect(parsed[i].face).toBe(original[i].face);

      parsed[i].poly.pts.forEach((p, j) => {
        const q = original[i].poly.pts[j];

        expect(Math.abs(p[0] - q[0]))
          .toBeLessThanOrEqual(1e-9);

        expect(Math.abs(p[1] - q[1]))
          .toBeLessThanOrEqual(1e-9);
      });

      parsed[i].poly.bulge.forEach((b, j) => {
        const expected =
          i === 2
            ? -original[i].poly.bulge[j]
            : original[i].poly.bulge[j];

        expect(Math.abs(b - expected))
          .toBeLessThanOrEqual(1e-3);
      });
    }
  });

  it('S13-11 קלט ריק וטקסט ללא מתארים', () => {
    expect(unwrap(writeContours([]))).toBe('');
    expect(unwrap(readContours(''))).toEqual([]);

    expect(
      unwrap(
        readContours(
          'ST\r\n  DATA\r\nBO\r\n  DATA\r\nEN\r\n',
        ),
      ),
    ).toEqual([]);
  });

  it('S13-12 קואורדינטה לא סופית', () => {
    const c = contour(
      polyOf([
        [NaN, 0],
        [100, 0],
        [0, 100],
      ]),
    );

    expectError(writeContours([c]), 'S13-NUM');
  });

  it('S13-13 ערך bulge לא סופי', () => {
    const c = contour({
      pts: [[0, 0], [100, 0], [0, 100]],
      bulge: [0, Infinity, 0],
    });

    expectError(writeContours([c]), 'S13-NUM');
  });

  it('S13-14 פחות משתי נקודות', () => {
    expectError(
      writeContours([
        contour(polyOf([[0, 0]])),
      ]),
      'S13-POLY',
    );
  });

  it('S13-15 אורך bulge שגוי', () => {
    const c = contour({
      pts: [[0, 0], [100, 0], [0, 100]],
      bulge: [0, 0],
    });

    expectError(writeContours([c]), 'S13-POLY');
  });

  it('S13-16 שתי נקודות עם קטע ישר', () => {
    const c = contour({
      pts: [[0, 0], [100, 0]],
      bulge: [1, 0],
    });

    expectError(writeContours([c]), 'S13-POLY');
  });

  it('S13-17 מתאר בעל שטח אפס', () => {
    const c = contour(
      polyOf([
        [0, 0],
        [100, 0],
        [200, 0],
      ]),
    );

    expectError(writeContours([c]), 'S13-POLY');
  });

  it('S13-18 קשת הגדולה מחצי מעגל', () => {
    const c = contour({
      pts: [[0, 0], [100, 0], [0, 100]],
      bulge: [1.01, 0, 0],
    });

    expectError(writeContours([c]), 'S13-MAJOR');
  });

  it('S13-19 פאה לא חוקית בכתיבה', () => {
    const c = contour(
      RECT.poly,
      'AK',
      'x' as NcFace,
    );

    expectError(writeContours([c]), 'S13-FACE');
  });

  it('S13-20 מספר שדות שגוי', () => {
    expectError(
      readContours('AK\n  v 0 0\n'),
      'S13-FORMAT',
    );
  });

  it('S13-21 שדה מספרי לא תקין', () => {
    for (const value of [
      'abc',
      'NaN',
      'Infinity',
      '1e999',
      '0xFF',
    ]) {
      expectError(
        readContours(`AK\n  v ${value} 0 0\n`),
        'S13-FORMAT',
      );
    }
  });

  it('S13-22 רדיוס ראשון שאינו אפס', () => {
    expectError(
      readContours(
        'AK\n  v 0 0 1\n  v 10 0 0\n  v 0 0 0\n',
      ),
      'S13-FORMAT',
    );
  });

  it('S13-23 בלוק קצר מדי', () => {
    expectError(
      readContours('AK\n  v 0 0 0\n  v 0 0 0\n'),
      'S13-FORMAT',
    );
  });

  it('S13-24 מתאר שאינו סגור', () => {
    expectError(
      readContours(
        'AK\n  v 0 0 0\n  v 10 0 0\n  v 0 10 0\n',
      ),
      'S13-FORMAT',
    );
  });

  it('S13-25 פאה לא חוקית בקריאה', () => {
    expectError(
      readContours(
        'AK\n  x 0 0 0\n  x 10 0 0\n  x 0 0 0\n',
      ),
      'S13-FACE',
    );
  });

  it('S13-26 רדיוס בלתי אפשרי', () => {
    expectError(
      readContours(
        'IK\n  v 0 0 0\n  v 22 0 -10\n  v 0 0 -11\n',
      ),
      'S13-RADIUS',
    );
  });

  it('S13-27 רדיוס בתחום סבולת חצי מעגל', () => {
    const c = unwrap(
      readContours(
        'IK\n'
        + '  v 0 0 0\n'
        + '  v 22.008 0 -11\n'
        + '  v 0 0 -11\n',
      ),
    )[0];

    for (const b of c.poly.bulge) {
      expect(Math.abs(b + 1))
        .toBeLessThanOrEqual(1e-9);
    }
  });

  it('S13-28 רדיוס מחוץ לסבולת', () => {
    expectError(
      readContours(
        'IK\n'
        + '  v 0 0 0\n'
        + '  v 22.012 0 -11\n'
        + '  v 0 0 -11\n',
      ),
      'S13-RADIUS',
    );
  });

  it('S13-29 סגירה בתחום הסבולת', () => {
    const c = unwrap(
      readContours(
        'AK\n'
        + '  v 0 0 0\n'
        + '  v 100 0 0\n'
        + '  v 0 100 0\n'
        + '  v 0.004 0.004 0\n',
      ),
    )[0];

    expect(c.poly.pts).toHaveLength(3);
    expect(c.poly.pts[0]).toEqual([0, 0]);
    expect(c.poly.bulge).toEqual([0, 0, 0]);
  });

  it('S13-30 סגירה מחוץ לסבולת', () => {
    expectError(
      readContours(
        'AK\n'
        + '  v 0 0 0\n'
        + '  v 100 0 0\n'
        + '  v 0 100 0\n'
        + '  v 0.006 0 0\n',
      ),
      'S13-FORMAT',
    );
  });

  it('S13-31 היפוך מלבן AK בכיוון השעון', () => {
    const c = contour(
      polyOf([
        [0, 0],
        [0, 100],
        [200, 100],
        [200, 0],
      ]),
    );

    expect(
      unwrap(writeContours([c])),
    ).toBe(RECT_TEXT);
  });

  it('S13-32 היפוך מלבן IK נגד כיוון השעון', () => {
    const c = contour(RECT.poly, 'IK');

    const result = unwrap(
      readContours(
        unwrap(writeContours([c])),
      ),
    )[0];

    expect(result.poly.pts).toEqual([
      [0, 0],
      [0, 100],
      [200, 100],
      [200, 0],
    ]);

    expect(result.poly.bulge).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('S13-33 קשת שטוחה נכתבת כקטע ישר', () => {
    const c = contour({
      pts: RECT.poly.pts,
      bulge: [1e-13, -1e-13, 0, 0],
    });

    expect(
      unwrap(writeContours([c])),
    ).toBe(RECT_TEXT);
  });

  it('S13-34 מניעת אפס שלילי', () => {
    const c = contour(
      polyOf([
        [-0.001, -0.001],
        [200, 0],
        [200, 100],
        [0, 100],
      ]),
    );

    const text = unwrap(writeContours([c]));

    expect(text).not.toContain('-0.00');
    expect(text).toBe(RECT_TEXT);
  });

  it('S13-35 כל ארבע הפאות', () => {
    const faces: NcFace[] = ['v', 'o', 'u', 'h'];

    for (const face of faces) {
      const c = contour(RECT.poly, 'AK', face);

      const result = unwrap(
        readContours(
          unwrap(writeContours([c])),
        ),
      );

      expect(result).toEqual([c]);
    }
  });

  it('S13-36 פאות שונות בתוך בלוק אחד', () => {
    expectError(
      readContours(
        'AK\n'
        + '  v 0 0 0\n'
        + '  o 10 0 0\n'
        + '  v 0 0 0\n',
      ),
      'S13-FACE',
    );
  });

  it('S13-37 רווחים משתנים וטאבים', () => {
    const text =
      'AK\n'
      + '  v\t0   0 0\n'
      + '\tv 200 0 0\n'
      + '  v 200\t100 0\n'
      + '  v 0 100 0\n'
      + '  v 0 0 0';

    expect(
      unwrap(readContours(text)),
    ).toEqual([RECT]);
  });

  it('S13-38 היפוך קשתות תוך שמירת שיוך לקטע', () => {
    const p = NOTCH.poly;

    const reversed = contour({
      pts: [
        p.pts[0],
        ...p.pts.slice(1).reverse(),
      ],
      bulge: p.bulge
        .slice()
        .reverse()
        .map(b => -b),
    });

    expect(
      unwrap(writeContours([reversed])),
    ).toBe(NOTCH_TEXT);
  });

  it('S13-39 קשת חיובית בקטע הסוגר', () => {
    const c = contour({
      pts: [
        [10, 0],
        [100, 0],
        [100, 100],
        [0, 100],
        [0, 10],
      ],
      bulge: [
        0, 0, 0, 0,
        Math.tan(Math.PI / 8),
      ],
    });

    const text = unwrap(writeContours([c]));

    expect(text).toContain(
      '  v      10.00       0.00      10.00\r\n',
    );

    const parsed = unwrap(readContours(text))[0];

    expect(
      Math.abs(
        parsed.poly.bulge[4] - c.poly.bulge[4],
      ),
    ).toBeLessThanOrEqual(1e-6);
  });

  it('S13-40 שטח קשתות קובע את הכיוון', () => {
    const c = contour({
      pts: [[-10, 0], [10, 0]],
      bulge: [-1, -0.5],
    });

    const parsed = unwrap(
      readContours(
        unwrap(writeContours([c])),
      ),
    )[0];

    expect(parsed.poly.pts).toEqual(c.poly.pts);

    expect(parsed.poly.bulge[0])
      .toBeCloseTo(0.5, 9);

    expect(parsed.poly.bulge[1])
      .toBeCloseTo(1, 9);
  });

  it('S13-41 לוח עם ארבע פינות מעוגלות ו-20 חורים', () => {
    const b = Math.tan(Math.PI / 8);

    const outer = contour({
      pts: [
        [20, 0],
        [980, 0],
        [1000, 20],
        [1000, 480],
        [980, 500],
        [20, 500],
        [0, 480],
        [0, 20],
      ],
      bulge: [0, b, 0, b, 0, b, 0, b],
    });

    const holes: Nc1Contour[] = [];

    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const x = 100 + col * 200;
        const y = 100 + row * 100;

        holes.push(
          contour(
            {
              pts: [
                [x + 11, y],
                [x - 11, y],
              ],
              bulge: [1, 1],
            },
            'IK',
          ),
        );
      }
    }

    const original = [outer, ...holes];
    const text = unwrap(writeContours(original));
    const parsed = unwrap(readContours(text));

    expect(parsed).toHaveLength(21);
    expect(parsed[0].kind).toBe('AK');

    expect(
      parsed.filter(c => c.kind === 'IK'),
    ).toHaveLength(20);

    parsed.forEach((c, i) => {
      expect(c.poly.pts).toEqual(
        original[i].poly.pts,
      );

      c.poly.bulge.forEach((value, j) => {
        const expected =
          i === 0
            ? original[i].poly.bulge[j]
            : -1;

        expect(Math.abs(value - expected))
          .toBeLessThanOrEqual(1e-3);
      });
    });

    expect(
      unwrap(writeContours(parsed)),
    ).toBe(text);
  });

  it('S13-42 הקלט נשאר ללא שינוי', () => {
    const pts: readonly Vec2[] = Object.freeze([
      Object.freeze([0, 0] as const),
      Object.freeze([0, 100] as const),
      Object.freeze([200, 100] as const),
      Object.freeze([200, 0] as const),
    ]);

    const poly: Poly = Object.freeze({
      pts,
      bulge: Object.freeze([0, 0, 0, 0]),
    });

    const input = Object.freeze([
      Object.freeze(contour(poly)),
    ]);

    const before = JSON.stringify(input);

    expect(
      unwrap(writeContours(input)),
    ).toBe(RECT_TEXT);

    expect(JSON.stringify(input)).toBe(before);
  });

  it('S13-43 דטרמיניזם', () => {
    const input = [RECT, NOTCH, CIRCLE];

    const a = unwrap(writeContours(input));
    const b = unwrap(writeContours(input));

    expect(a).toBe(b);

    expect(
      unwrap(readContours(a)),
    ).toEqual(
      unwrap(readContours(b)),
    );
  });

  it('S13-44 סדר שגיאות כתיבה', () => {
    expectError(
      writeContours([
        contour(
          {
            pts: [[NaN, 0]],
            bulge: [2],
          },
          'AK',
          'x' as NcFace,
        ),
      ]),
      'S13-NUM',
    );

    expectError(
      writeContours([
        contour(
          {
            pts: [[0, 0]],
            bulge: [2],
          },
          'AK',
          'x' as NcFace,
        ),
      ]),
      'S13-POLY',
    );

    expectError(
      writeContours([
        contour(
          {
            pts: [[0, 0], [100, 0], [0, 100]],
            bulge: [2, 0, 0],
          },
          'AK',
          'x' as NcFace,
        ),
      ]),
      'S13-MAJOR',
    );
  });

  it('S13-45 סדר שגיאות לפי הופעת השורות', () => {
    expectError(
      readContours(
        'IK\n'
        + '  v 0 0 0\n'
        + '  v 22 0 -1\n'
        + '  x 0 0 0\n',
      ),
      'S13-RADIUS',
    );
  });

  it('S13-46 בלוקים רצופים ללא שורות מפרידות', () => {
    const text = unwrap(
      writeContours([RECT, CIRCLE, NOTCH]),
    );

    expect(text).toBe(
      RECT_TEXT + CIRCLE_TEXT + NOTCH_TEXT,
    );

    expect(text.endsWith('\r\n')).toBe(true);
    expect(text).not.toContain('\r\n\r\n');
  });

  it('S13-47 עיבוד 2000 מתארים', () => {
    const input = Array.from(
      { length: 2000 },
      () => CIRCLE,
    );

    const text = unwrap(writeContours(input));
    const parsed = unwrap(readContours(text));

    expect(parsed).toHaveLength(2000);

    expect(
      unwrap(writeContours(parsed)),
    ).toBe(text);
  });

  it('S13-48 התעלמות מכותרות שאינן AK או IK', () => {
    const text =
      'ST\n'
      + '  AK\n'
      + '  IK\n'
      + 'AK_EXTRA\n'
      + '  v 0 0 0\n'
      + 'IK_EXTRA\n'
      + 'EN\n';

    expect(unwrap(readContours(text))).toEqual([]);
  });
});
