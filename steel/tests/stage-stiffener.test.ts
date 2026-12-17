
import { describe, expect, it } from 'vitest';

import {
  stiffenerOutline,
  stiffenerLevels,
  baseRibOutline
} from '../src/connector/stages/stiffener';

import type {
  StiffenerInput,
  BeamFlanges,
  BaseRibInput
} from '../src/connector/stages/stiffener';

import { checkPoly } from '../src/connector/kernel';

import type {
  Poly,
  Result,
  Vec2
} from '../src/connector/kernel';

// נתוני בסיס קבועים לבדיקות.

const stiffener: Readonly<StiffenerInput> = Object.freeze({
  h: 300,
  bf: 150,
  tf: 10,
  tw: 8,
  inset: 2,
  gap: 0,
  clipWeb: 12,
  clipTip: 0
});

const beam: Readonly<BeamFlanges> = Object.freeze({
  top: 2700,
  bottom: 2400,
  tf: 12
});

const rib: Readonly<BaseRibInput> = Object.freeze({
  w: 100,
  hRib: 150,
  hOuter: 20,
  clip: 10
});

// פונקציות עזר לבדיקת גאומטריה.

function unwrap<T>(result: Result<T>): T {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      result.errors.map(e => e.text).join('; ')
    );
  }

  expect(result.warnings).toEqual([]);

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

  expect(result.errors.length).toBeGreaterThan(0);
  expect(result.errors[0].code).toBe(code);
  expect(result.errors[0].text).toMatch(/[\u0590-\u05FF]/);
}

function signedArea(p: Poly): number {
  let sum = 0;

  for (let j = 0; j < p.pts.length; j++) {
    const a = p.pts[j];
    const b = p.pts[(j + 1) % p.pts.length];

    sum += a[0] * b[1] - b[0] * a[1];
  }

  return sum / 2;
}

function perimeter(p: Poly): number {
  let sum = 0;

  for (let j = 0; j < p.pts.length; j++) {
    const a = p.pts[j];
    const b = p.pts[(j + 1) % p.pts.length];

    sum += Math.hypot(
      b[0] - a[0],
      b[1] - a[1]
    );
  }

  return sum;
}

function expectNear(
  actual: number,
  expected: number
): void {
  expect(Math.abs(actual - expected))
    .toBeLessThanOrEqual(1e-6);
}

function expectValidPoly(p: Poly): void {
  expect(checkPoly(p)).toEqual([]);
  expect(signedArea(p)).toBeGreaterThan(0);

  expect(p.bulge).toEqual(
    p.pts.map(() => 0)
  );

  const unique = new Set(
    p.pts.map(([x, y]) => `${x},${y}`)
  );

  expect(unique.size).toBe(p.pts.length);

  for (let j = 0; j < p.pts.length; j++) {
    const a = p.pts[j];
    const b = p.pts[(j + 1) % p.pts.length];

    expect(
      Math.hypot(b[0] - a[0], b[1] - a[1])
    ).toBeGreaterThan(0);
  }
}

function expectGeometry(
  p: Poly,
  pts: readonly Vec2[],
  area: number,
  length: number
): void {
  expectValidPoly(p);
  expect(p.pts).toEqual(pts);
  expectNear(signedArea(p), area);
  expectNear(perimeter(p), length);
}

describe('S4 - stiffenerOutline', () => {

  it('S4-01 קיטום בצד הווב בלבד', () => {
    const p = unwrap(stiffenerOutline(stiffener));

    expectGeometry(
      p,
      [
        [12, 0],
        [69, 0],
        [69, 280],
        [12, 280],
        [0, 268],
        [0, 12]
      ],
      19176,
      683.9411255
    );
  });

  it('S4-02 קיטום בכל ארבע הפינות', () => {
    const p = unwrap(stiffenerOutline({
      ...stiffener,
      clipTip: 12
    }));

    expectGeometry(
      p,
      [
        [12, 0],
        [57, 0],
        [69, 12],
        [69, 268],
        [57, 280],
        [12, 280],
        [0, 268],
        [0, 12]
      ],
      19032,
      669.8822510
    );
  });

  it('S4-03 מרווח של שני מילימטרים בכל צד', () => {
    const p = unwrap(stiffenerOutline({
      ...stiffener,
      gap: 2
    }));

    expectGeometry(
      p,
      [
        [12, 0],
        [69, 0],
        [69, 276],
        [12, 276],
        [0, 264],
        [0, 12]
      ],
      18900,
      675.9411255
    );
  });

  it('S4-04 מתאר מלבני ללא קיטומים', () => {
    const p = unwrap(stiffenerOutline({
      ...stiffener,
      clipWeb: 0,
      clipTip: 0
    }));

    expectGeometry(
      p,
      [
        [0, 0],
        [69, 0],
        [69, 280],
        [0, 280]
      ],
      19320,
      698
    );
  });

  it('S4-05 קיטום בצד הקצה בלבד', () => {
    const p = unwrap(stiffenerOutline({
      ...stiffener,
      clipWeb: 0,
      clipTip: 12
    }));

    expectGeometry(
      p,
      [
        [0, 0],
        [57, 0],
        [69, 12],
        [69, 268],
        [57, 280],
        [0, 280]
      ],
      19176,
      683.9411255
    );
  });

  it('S4-06 ערכים לא סופיים בכל שדות הקלט', () => {
    const keys: (keyof StiffenerInput)[] = [
      'h', 'bf', 'tf', 'tw',
      'inset', 'gap', 'clipWeb', 'clipTip'
    ];

    for (const key of keys) {
      for (const value of [NaN, Infinity, -Infinity]) {
        expectError(
          stiffenerOutline({
            ...stiffener,
            [key]: value
          }),
          'S4-NUM'
        );
      }
    }
  });

  it('S4-07 מידות פרופיל אפסיות או שליליות', () => {
    const keys: (keyof StiffenerInput)[] = [
      'h', 'bf', 'tf', 'tw'
    ];

    for (const key of keys) {
      for (const value of [0, -1]) {
        expectError(
          stiffenerOutline({
            ...stiffener,
            [key]: value
          }),
          'S4-DIM'
        );
      }
    }
  });

  it('S4-08 נסיגה מרווח וקיטומים שליליים', () => {
    const keys: (keyof StiffenerInput)[] = [
      'inset', 'gap', 'clipWeb', 'clipTip'
    ];

    for (const key of keys) {
      expectError(
        stiffenerOutline({
          ...stiffener,
          [key]: -1
        }),
        'S4-DIM'
      );
    }
  });

  it('S4-09 רוחב פנוי אפסי או שלילי', () => {
    for (const inset of [71, 72]) {
      expectError(
        stiffenerOutline({
          ...stiffener,
          inset
        }),
        'S4-WEB'
      );
    }

    expectError(
      stiffenerOutline({
        ...stiffener,
        bf: 8
      }),
      'S4-WEB'
    );
  });

  it('S4-10 גובה פנוי אפסי או שלילי', () => {
    for (const gap of [140, 141]) {
      expectError(
        stiffenerOutline({
          ...stiffener,
          gap
        }),
        'S4-WEB'
      );
    }

    expectError(
      stiffenerOutline({
        ...stiffener,
        tf: 150
      }),
      'S4-WEB'
    );
  });

  it('S4-11 קיטומים מבטלים קטע אופקי', () => {
    for (const clipTip of [57, 58]) {
      expectError(
        stiffenerOutline({
          ...stiffener,
          clipTip
        }),
        'S4-CLIP'
      );
    }
  });

  it('S4-12 קיטום מבטל קטע אנכי בצד הווב', () => {
    for (const clipWeb of [140, 141]) {
      expectError(
        stiffenerOutline({
          ...stiffener,
          bf: 400,
          clipWeb
        }),
        'S4-CLIP'
      );
    }
  });

  it('S4-13 קיטום מבטל קטע אנכי בצד הקצה', () => {
    for (const clipTip of [140, 141]) {
      expectError(
        stiffenerOutline({
          ...stiffener,
          bf: 400,
          clipWeb: 0,
          clipTip
        }),
        'S4-CLIP'
      );
    }
  });

  it('S4-14 קטע אופקי חיובי סמוך לגבול', () => {
    const p = unwrap(stiffenerOutline({
      ...stiffener,
      clipTip: 57 - 1e-7
    }));

    expectValidPoly(p);

    expectNear(
      p.pts[1][0] - p.pts[0][0],
      1e-7
    );
  });

  it('S4-15 קטע אנכי חיובי סמוך לגבול', () => {
    const p = unwrap(stiffenerOutline({
      ...stiffener,
      bf: 400,
      clipWeb: 140 - 1e-7,
      clipTip: 0
    }));

    expectValidPoly(p);
  });

  it('S4-16 סדר קדימות השגיאות', () => {
    expectError(
      stiffenerOutline({
        ...stiffener,
        h: NaN,
        bf: -1
      }),
      'S4-NUM'
    );

    expectError(
      stiffenerOutline({
        ...stiffener,
        h: -1,
        inset: 1000
      }),
      'S4-DIM'
    );

    expectError(
      stiffenerOutline({
        ...stiffener,
        inset: 1000,
        clipWeb: 1000
      }),
      'S4-WEB'
    );
  });

  it('S4-17 נסיגה ומרווח אפסיים', () => {
    const p = unwrap(stiffenerOutline({
      ...stiffener,
      inset: 0,
      gap: 0,
      clipWeb: 0,
      clipTip: 0
    }));

    expectGeometry(
      p,
      [
        [0, 0],
        [71, 0],
        [71, 280],
        [0, 280]
      ],
      19880,
      702
    );
  });

  it('S4-18 קלט בלתי משתנה ופלט חדש', () => {
    const snapshot = { ...stiffener };

    const a = unwrap(stiffenerOutline(stiffener));
    const b = unwrap(stiffenerOutline(stiffener));

    expect(stiffener).toEqual(snapshot);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.pts).not.toBe(b.pts);
    expect(a.bulge).not.toBe(b.bulge);

    for (let j = 0; j < a.pts.length; j++) {
      expect(a.pts[j]).not.toBe(b.pts[j]);
    }
  });
});

describe('S4 - stiffenerLevels', () => {

  it('S4-19 מרכזי אגפי הקורה', () => {
    const levels = unwrap(stiffenerLevels(beam));

    expect(levels).toEqual([
      { flange: 'top', y: 2694 },
      { flange: 'bottom', y: 2406 }
    ]);
  });

  it('S4-20 גבהים לא סופיים בכל שדות הקלט', () => {
    const keys: (keyof BeamFlanges)[] = [
      'top', 'bottom', 'tf'
    ];

    for (const key of keys) {
      for (const value of [NaN, Infinity, -Infinity]) {
        expectError(
          stiffenerLevels({
            ...beam,
            [key]: value
          }),
          'S4-NUM'
        );
      }
    }
  });

  it('S4-21 אגף עליון אינו גבוה מהתחתון', () => {
    for (const top of [2400, 2399]) {
      expectError(
        stiffenerLevels({
          ...beam,
          top
        }),
        'S4-BEAM'
      );
    }
  });

  it('S4-22 עובי אגף אפסי או שלילי', () => {
    for (const tf of [0, -1]) {
      expectError(
        stiffenerLevels({
          ...beam,
          tf
        }),
        'S4-BEAM'
      );
    }
  });

  it('S4-23 עובי אגפים שווה או גדול מהגבול', () => {
    for (const tf of [150, 151]) {
      expectError(
        stiffenerLevels({
          ...beam,
          tf
        }),
        'S4-BEAM'
      );
    }
  });

  it('S4-24 עובי אגף סמוך לגבול התקין', () => {
    const tf = 150 - 1e-7;

    const levels = unwrap(stiffenerLevels({
      ...beam,
      tf
    }));

    expectNear(levels[0].y, 2700 - tf / 2);
    expectNear(levels[1].y, 2400 + tf / 2);
  });

  it('S4-25 מערכת צירים עם גבהים שליליים', () => {
    const levels = unwrap(stiffenerLevels({
      top: -100,
      bottom: -400,
      tf: 12
    }));

    expect(levels).toEqual([
      { flange: 'top', y: -106 },
      { flange: 'bottom', y: -394 }
    ]);
  });

  it('S4-26 גבהים משני צדי ראשית הצירים', () => {
    const levels = unwrap(stiffenerLevels({
      top: 100,
      bottom: -100,
      tf: 10
    }));

    expect(levels).toEqual([
      { flange: 'top', y: 95 },
      { flange: 'bottom', y: -95 }
    ]);
  });

  it('S4-27 קדימות שגיאת מספר לא סופי', () => {
    expectError(
      stiffenerLevels({
        top: NaN,
        bottom: 2400,
        tf: -1
      }),
      'S4-NUM'
    );
  });

  it('S4-28 קלט בלתי משתנה ופלט חדש', () => {
    const snapshot = { ...beam };

    const a = unwrap(stiffenerLevels(beam));
    const b = unwrap(stiffenerLevels(beam));

    expect(beam).toEqual(snapshot);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a[0]).not.toBe(b[0]);
    expect(a[1]).not.toBe(b[1]);
  });
});

describe('S4 - baseRibOutline', () => {

  it('S4-29 צלע טרפזית עם קיטום', () => {
    const p = unwrap(baseRibOutline(rib));

    expectGeometry(
      p,
      [
        [10, 0],
        [100, 0],
        [100, 20],
        [0, 150],
        [0, 10]
      ],
      8450,
      428.1543303
    );
  });

  it('S4-30 צלע משולשת ללא קיטום', () => {
    const p = unwrap(baseRibOutline({
      ...rib,
      hOuter: 0,
      clip: 0
    }));

    expectGeometry(
      p,
      [
        [0, 0],
        [100, 0],
        [0, 150]
      ],
      7500,
      430.2775638
    );
  });

  it('S4-31 צלע משולשת עם קיטום', () => {
    const p = unwrap(baseRibOutline({
      ...rib,
      hOuter: 0
    }));

    expectGeometry(
      p,
      [
        [10, 0],
        [100, 0],
        [0, 150],
        [0, 10]
      ],
      7450,
      424.4196994
    );
  });

  it('S4-32 צלע טרפזית ללא קיטום', () => {
    const p = unwrap(baseRibOutline({
      ...rib,
      clip: 0
    }));

    expectGeometry(
      p,
      [
        [0, 0],
        [100, 0],
        [100, 20],
        [0, 150]
      ],
      8500,
      270 + Math.hypot(100, 130)
    );
  });

  it('S4-33 ערכים לא סופיים בכל שדות הקלט', () => {
    const keys: (keyof BaseRibInput)[] = [
      'w', 'hRib', 'hOuter', 'clip'
    ];

    for (const key of keys) {
      for (const value of [NaN, Infinity, -Infinity]) {
        expectError(
          baseRibOutline({
            ...rib,
            [key]: value
          }),
          'S4-NUM'
        );
      }
    }
  });

  it('S4-34 רוחב או גובה אפסיים ושליליים', () => {
    const keys: (keyof BaseRibInput)[] = [
      'w', 'hRib'
    ];

    for (const key of keys) {
      for (const value of [0, -1]) {
        expectError(
          baseRibOutline({
            ...rib,
            [key]: value
          }),
          'S4-DIM'
        );
      }
    }
  });

  it('S4-35 גובה חיצוני או קיטום שליליים', () => {
    expectError(
      baseRibOutline({
        ...rib,
        hOuter: -1
      }),
      'S4-DIM'
    );

    expectError(
      baseRibOutline({
        ...rib,
        clip: -1
      }),
      'S4-DIM'
    );
  });

  it('S4-36 גובה חיצוני שווה או גדול מגובה הצלע', () => {
    for (const hOuter of [150, 151]) {
      expectError(
        baseRibOutline({
          ...rib,
          hOuter
        }),
        'S4-SHAPE'
      );
    }
  });

  it('S4-37 קיטום שווה או גדול מרוחב הצלע', () => {
    for (const clip of [100, 101]) {
      expectError(
        baseRibOutline({
          ...rib,
          clip
        }),
        'S4-CLIP'
      );
    }
  });

  it('S4-38 קיטום שווה או גדול מגובה הצלע', () => {
    for (const clip of [150, 151]) {
      expectError(
        baseRibOutline({
          ...rib,
          w: 200,
          clip
        }),
        'S4-CLIP'
      );
    }
  });

  it('S4-39 קיטום סמוך לגבול הרוחב', () => {
    const p = unwrap(baseRibOutline({
      ...rib,
      clip: 100 - 1e-7
    }));

    expectValidPoly(p);
  });

  it('S4-40 קיטום סמוך לגבול הגובה', () => {
    const p = unwrap(baseRibOutline({
      ...rib,
      w: 200,
      clip: 150 - 1e-7
    }));

    expectValidPoly(p);
  });

  it('S4-41 גובה חיצוני סמוך לגובה הצלע', () => {
    const p = unwrap(baseRibOutline({
      ...rib,
      hOuter: 150 - 1e-7
    }));

    expectValidPoly(p);
  });

  it('S4-42 סדר קדימות השגיאות', () => {
    expectError(
      baseRibOutline({
        ...rib,
        w: NaN,
        hRib: -1
      }),
      'S4-NUM'
    );

    expectError(
      baseRibOutline({
        ...rib,
        w: -1,
        hOuter: 200
      }),
      'S4-DIM'
    );

    expectError(
      baseRibOutline({
        ...rib,
        hOuter: 200,
        clip: 200
      }),
      'S4-SHAPE'
    );
  });

  it('S4-43 קלט בלתי משתנה ופלט חדש', () => {
    const snapshot = { ...rib };

    const a = unwrap(baseRibOutline(rib));
    const b = unwrap(baseRibOutline(rib));

    expect(rib).toEqual(snapshot);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a.pts).not.toBe(b.pts);
    expect(a.bulge).not.toBe(b.bulge);

    for (let j = 0; j < a.pts.length; j++) {
      expect(a.pts[j]).not.toBe(b.pts[j]);
    }
  });
});
