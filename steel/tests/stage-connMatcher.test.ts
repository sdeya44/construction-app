
import { describe, expect, it } from 'vitest';

import type { Result } from '../src/connector/kernel';

import {
  matchConnectors
} from '../src/connector/stages/connMatcher';

import type {
  Encounter,
  Rule,
  Match,
  WhyCode
} from '../src/connector/stages/connMatcher';

const encounter: Encounter = {
  kind: 'beam-web',
  support: 'I',
  beam: 'I',
  angle: 90,
  gap: 10,
  beamDepth: 300
};

const catalog: readonly Rule[] = [
  {
    id: 'shear',
    nameHe: 'מחבר גזירה',
    kinds: ['beam-web'],
    supports: ['I', 'H'],
    beams: ['I', 'H'],
    angleMin: 85,
    angleMax: 95,
    gapMax: 20,
    minBeamDepth: 150,
    priority: 50
  },
  {
    id: 'endpl',
    nameHe: 'פלטת קצה',
    kinds: ['beam-web', 'beam-flange'],
    supports: ['I', 'H', 'RHS'],
    beams: ['I', 'H'],
    angleMin: 80,
    angleMax: 100,
    gapMax: 30,
    priority: 60
  },
  {
    id: 'skew',
    nameHe: 'מחבר אלכסוני',
    kinds: ['beam-web'],
    supports: ['I', 'H'],
    beams: ['I', 'H', 'C'],
    angleMin: 30,
    angleMax: 150,
    gapMax: 40,
    priority: 30
  },
  {
    id: 'gus',
    nameHe: 'פלטת קשר',
    kinds: ['beam-end'],
    supports: ['RHS', 'CHS'],
    beams: ['RHS', 'CHS', 'L'],
    angleMin: 20,
    angleMax: 160,
    gapMax: 10,
    priority: 40
  }
];

const baseRule: Rule = {
  id: 'test',
  nameHe: 'מחבר בדיקה',
  kinds: ['beam-web'],
  supports: ['I'],
  beams: ['I'],
  angleMin: 0,
  angleMax: 180,
  gapMax: 100,
  priority: 50
};

function rule(overrides: Partial<Rule> = {}): Rule {
  return { ...baseRule, ...overrides };
}

function values(result: Result<Match[]>): Match[] {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      `התקבלה שגיאה: ${JSON.stringify(result.errors)}`
    );
  }

  expect(result.warnings).toEqual([]);

  return result.value;
}

function errorCode(
  result: Result<Match[]>,
  code: string
): void {
  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('התקבלה הצלחה במקום שגיאה');
  }

  expect(result.errors[0].code).toBe(code);
  expect(result.errors[0].text.trim().length)
    .toBeGreaterThan(0);
  expect(result.errors[0].text)
    .toMatch(/[\u0590-\u05FF]/);
}

function codes(match: Match): WhyCode[] {
  return match.reasons.map(reason => reason.code);
}

function byId(matches: Match[], id: string): Match {
  const found = matches.find(match => match.id === id);

  if (found === undefined) {
    throw new Error(`מחבר חסר: ${id}`);
  }

  return found;
}

describe('S10 connMatcher', () => {

  it('S10-01: התאמה רגילה ודירוג מלא', () => {
    const matches = values(
      matchConnectors(encounter, catalog)
    );

    expect(matches.map(m => m.id)).toEqual([
      'endpl', 'shear', 'skew', 'gus'
    ]);

    expect(matches.map(m => m.score)).toEqual([
      58.333333, 47.5, 28.75, 0
    ]);

    expect(matches.map(m => m.ok)).toEqual([
      true, true, true, false
    ]);

    expect(codes(matches[3])).toEqual([
      'S10-KIND',
      'S10-SUPPORT',
      'S10-BEAM'
    ]);

    expect(matches[0].reasons).toEqual([]);
    expect(matches[1].reasons).toEqual([]);
    expect(matches[2].reasons).toEqual([]);
  });

  it('S10-02: מפגש בזווית 60 מעלות', () => {
    const matches = values(
      matchConnectors(
        { ...encounter, angle: 60, gap: 0 },
        catalog
      )
    );

    expect(matches.map(m => m.id)).toEqual([
      'skew', 'endpl', 'shear', 'gus'
    ]);

    expect(matches[0].score).toBe(27.5);

    expect(matches.map(m => m.ok)).toEqual([
      true, false, false, false
    ]);

    expect(codes(matches[1])).toEqual(['S10-ANGLE']);
    expect(codes(matches[2])).toEqual(['S10-ANGLE']);

    expect(codes(matches[3])).toEqual([
      'S10-KIND',
      'S10-SUPPORT',
      'S10-BEAM'
    ]);
  });

  it('S10-03: מרווח 25 וגובה קורה 100', () => {
    const matches = values(
      matchConnectors(
        {
          ...encounter,
          angle: 90,
          gap: 25,
          beamDepth: 100
        },
        catalog
      )
    );

    expect(matches.map(m => m.id)).toEqual([
      'endpl', 'skew', 'shear', 'gus'
    ]);

    expect(matches.map(m => m.score)).toEqual([
      55.833333, 26.875, 0, 0
    ]);

    expect(codes(matches[2])).toEqual([
      'S10-GAP',
      'S10-DEPTH-MIN'
    ]);

    expect(codes(matches[3])).toEqual([
      'S10-KIND',
      'S10-SUPPORT',
      'S10-BEAM',
      'S10-GAP'
    ]);

    expect(matches[2].reasons[0]).toMatchObject({
      code: 'S10-GAP',
      got: 25,
      want: '≤ 20'
    });

    expect(matches[2].reasons[1]).toMatchObject({
      code: 'S10-DEPTH-MIN',
      got: 100,
      want: '≥ 150'
    });
  });

  it('S10-04: עומק חסר אינו פוסל התאמה', () => {
    const matches = values(
      matchConnectors(
        { ...encounter, beamDepth: undefined },
        catalog
      )
    );

    const shear = byId(matches, 'shear');

    expect(shear.ok).toBe(true);
    expect(shear.reasons).toEqual([]);
    expect(shear.notes).toEqual([
      'S10-DEPTH-UNKNOWN'
    ]);

    expect(byId(matches, 'endpl').notes).toEqual([]);
  });

  it('S10-05: קטלוג ריק', () => {
    expect(
      matchConnectors(encounter, [])
    ).toEqual({
      ok: true,
      value: [],
      warnings: []
    });
  });

  it('S10-06: ערכים לא סופיים במפגש', () => {
    const invalidValues = [
      NaN, Infinity, -Infinity
    ];

    for (const n of invalidValues) {
      errorCode(
        matchConnectors(
          { ...encounter, angle: n },
          catalog
        ),
        'S10-NUM'
      );

      errorCode(
        matchConnectors(
          { ...encounter, gap: n },
          catalog
        ),
        'S10-NUM'
      );

      errorCode(
        matchConnectors(
          { ...encounter, beamDepth: n },
          catalog
        ),
        'S10-NUM'
      );
    }
  });

  it('S10-07: ערכים לא סופיים בכל שדות הכלל', () => {
    const fields = [
      'angleMin',
      'angleMax',
      'gapMax',
      'minBeamDepth',
      'maxBeamDepth',
      'priority'
    ] as const;

    for (const field of fields) {
      for (const n of [NaN, Infinity, -Infinity]) {
        errorCode(
          matchConnectors(
            encounter,
            [rule({ [field]: n })]
          ),
          'S10-NUM'
        );
      }
    }
  });

  it('S10-08: זווית מפגש מחוץ לטווח', () => {
    for (const angle of [-0.001, 180.001]) {
      errorCode(
        matchConnectors(
          { ...encounter, angle },
          catalog
        ),
        'S10-ANGLE-RANGE'
      );
    }
  });

  it('S10-09: מידות מפגש לא תקינות', () => {
    const invalid: Encounter[] = [
      { ...encounter, gap: -0.001 },
      { ...encounter, beamDepth: 0 },
      { ...encounter, beamDepth: -1 }
    ];

    for (const e of invalid) {
      errorCode(
        matchConnectors(e, catalog),
        'S10-DIM'
      );
    }
  });

  it('S10-10: מזהה כפול בקטלוג', () => {
    errorCode(
      matchConnectors(
        encounter,
        [
          rule({ id: 'duplicate' }),
          rule({ id: 'duplicate', priority: 100 })
        ]
      ),
      'S10-DUP'
    );
  });

  it('S10-11: כללי קטלוג פגומים', () => {
    const invalidRules: Rule[] = [
      rule({ kinds: [] }),
      rule({ supports: [] }),
      rule({ beams: [] }),
      rule({ angleMin: 100, angleMax: 90 }),
      rule({ angleMin: -1 }),
      rule({ angleMax: 181 }),
      rule({ gapMax: -1 }),
      rule({
        minBeamDepth: 300,
        maxBeamDepth: 200
      })
    ];

    for (const invalid of invalidRules) {
      errorCode(
        matchConnectors(encounter, [invalid]),
        'S10-RULE'
      );
    }
  });

  it('S10-12: גבולות זווית מתקבלים במדויק', () => {
    const r = rule({
      angleMin: 85,
      angleMax: 95,
      gapMax: 20
    });

    for (const angle of [85, 95]) {
      const [match] = values(
        matchConnectors(
          { ...encounter, angle, gap: 0 },
          [r]
        )
      );

      expect(match.ok).toBe(true);
      expect(match.score).toBe(45);
    }

    for (const angle of [84.999999, 95.000001]) {
      const [match] = values(
        matchConnectors(
          { ...encounter, angle },
          [r]
        )
      );

      expect(match.ok).toBe(false);
      expect(codes(match)).toEqual(['S10-ANGLE']);
    }
  });

  it('S10-13: זוויות מוחלטות 0 ו-180', () => {
    for (const angle of [0, 180]) {
      const [match] = values(
        matchConnectors(
          { ...encounter, angle, gap: 0 },
          [baseRule]
        )
      );

      expect(match.ok).toBe(true);
      expect(match.score).toBe(45);
    }
  });

  it('S10-14: טווח זווית ומרווח ברוחב אפס', () => {
    const r = rule({
      angleMin: 90,
      angleMax: 90,
      gapMax: 0,
      priority: 70
    });

    const [match] = values(
      matchConnectors(
        { ...encounter, gap: 0 },
        [r]
      )
    );

    expect(match.ok).toBe(true);
    expect(match.score).toBe(70);
    expect(Number.isFinite(match.score)).toBe(true);

    const [rejected] = values(
      matchConnectors(
        { ...encounter, gap: 0.001 },
        [r]
      )
    );

    expect(rejected.ok).toBe(false);
    expect(codes(rejected)).toEqual(['S10-GAP']);
  });

  it('S10-15: גבולות מרווח וגובה קורה', () => {
    const r = rule({
      gapMax: 20,
      minBeamDepth: 150,
      maxBeamDepth: 300
    });

    for (const beamDepth of [150, 300]) {
      const [match] = values(
        matchConnectors(
          { ...encounter, gap: 20, beamDepth },
          [r]
        )
      );

      expect(match.ok).toBe(true);
      expect(match.score).toBe(45);
    }

    const [below] = values(
      matchConnectors(
        { ...encounter, beamDepth: 149.999 },
        [r]
      )
    );

    const [above] = values(
      matchConnectors(
        { ...encounter, beamDepth: 300.001 },
        [r]
      )
    );

    expect(codes(below)).toEqual(['S10-DEPTH-MIN']);
    expect(codes(above)).toEqual(['S10-DEPTH-MAX']);
  });

  it('S10-16: מגבלת עומק מרבי ללא עומק מזערי', () => {
    const r = rule({ maxBeamDepth: 200 });

    const [match] = values(
      matchConnectors(encounter, [r])
    );

    expect(match.ok).toBe(false);
    expect(match.score).toBe(0);

    expect(match.reasons[0]).toMatchObject({
      code: 'S10-DEPTH-MAX',
      got: 300,
      want: '≤ 200'
    });
  });

  it('S10-17: איסוף מלא של סיבות בסדר הקבוע', () => {
    const r = rule({
      kinds: ['base'],
      supports: ['RHS'],
      beams: ['CHS'],
      angleMin: 0,
      angleMax: 30,
      gapMax: 5,
      minBeamDepth: 400
    });

    const [match] = values(
      matchConnectors(encounter, [r])
    );

    expect(match.ok).toBe(false);
    expect(match.score).toBe(0);

    expect(codes(match)).toEqual([
      'S10-KIND',
      'S10-SUPPORT',
      'S10-BEAM',
      'S10-ANGLE',
      'S10-GAP',
      'S10-DEPTH-MIN'
    ]);

    expect(match.reasons.map(r => r.got)).toEqual([
      'beam-web', 'I', 'I', 90, 10, 300
    ]);

    for (const reason of match.reasons) {
      expect(reason.textHe.trim().length)
        .toBeGreaterThan(0);

      expect(reason.textHe)
        .toMatch(/[\u0590-\u05FF]/);

      expect(reason.want.trim().length)
        .toBeGreaterThan(0);
    }
  });

  it('S10-18: שוויון בציון ובעדיפות מוכרע לפי id', () => {
    const rules = [
      rule({ id: 'z' }),
      rule({ id: 'b' }),
      rule({ id: 'A' }),
      rule({ id: 'a' })
    ];

    const matches = values(
      matchConnectors(encounter, rules)
    );

    expect(matches.map(m => m.id)).toEqual([
      'A', 'a', 'b', 'z'
    ]);

    expect(matches.every(m => m.score === 49.5))
      .toBe(true);
  });

  it('S10-19: שוויון בציון מוכרע לפי עדיפות', () => {
    const rules = [
      rule({
        id: 'a-low',
        priority: 50,
        gapMax: 100
      }),
      rule({
        id: 'z-high',
        priority: 54.5,
        gapMax: 10
      })
    ];

    const matches = values(
      matchConnectors(encounter, rules)
    );

    expect(matches.map(m => m.score)).toEqual([
      49.5, 49.5
    ]);

    expect(matches.map(m => m.id)).toEqual([
      'z-high', 'a-low'
    ]);
  });

  it('S10-20: דירוג לפי ציון מעוגל ולא ציון גולמי', () => {
    const rules = [
      rule({
        id: 'z',
        priority: 50.0000001,
        gapMax: 100
      }),
      rule({
        id: 'a',
        priority: 50.0000002,
        gapMax: 100
      })
    ];

    const matches = values(
      matchConnectors(encounter, rules)
    );

    expect(matches.map(m => m.score)).toEqual([
      49.5, 49.5
    ]);

    expect(matches.map(m => m.id)).toEqual([
      'a', 'z'
    ]);
  });

  it('S10-21: עיגול זהה ועדיפות זהה מוכרעים לפי id', () => {
    const rules = [
      rule({
        id: 'z',
        gapMax: 100.00001
      }),
      rule({
        id: 'a',
        gapMax: 100
      })
    ];

    const matches = values(
      matchConnectors(encounter, rules)
    );

    expect(matches.map(m => m.score)).toEqual([
      49.5, 49.5
    ]);

    expect(matches.map(m => m.id)).toEqual([
      'a', 'z'
    ]);
  });

  it('S10-22: דירוג נדחים לפי מספר סיבות ועדיפות', () => {
    const rules = [
      rule({
        id: 'many',
        priority: 100,
        kinds: ['base'],
        supports: ['RHS']
      }),
      rule({
        id: 'z',
        priority: 50,
        kinds: ['base']
      }),
      rule({
        id: 'a',
        priority: 50,
        kinds: ['base']
      }),
      rule({
        id: 'high',
        priority: 60,
        kinds: ['base']
      })
    ];

    const matches = values(
      matchConnectors(encounter, rules)
    );

    expect(matches.map(m => m.id)).toEqual([
      'high', 'a', 'z', 'many'
    ]);

    expect(matches.map(m => m.reasons.length)).toEqual([
      1, 1, 1, 2
    ]);

    expect(matches.every(m => !m.ok && m.score === 0))
      .toBe(true);
  });

  it('S10-23: מתאים עם ציון שלילי קודם לנדחה', () => {
    const rules = [
      rule({
        id: 'rejected',
        priority: 100,
        kinds: ['base']
      }),
      rule({
        id: 'accepted',
        priority: -10
      })
    ];

    const matches = values(
      matchConnectors(encounter, rules)
    );

    expect(matches.map(m => m.id)).toEqual([
      'accepted', 'rejected'
    ]);

    expect(matches[0].ok).toBe(true);
    expect(matches[0].score).toBe(-10.5);
    expect(matches[1].score).toBe(0);
  });

  it('S10-24: עומק חסר עם שתי מגבלות יוצר הערה אחת', () => {
    const [match] = values(
      matchConnectors(
        { ...encounter, beamDepth: undefined },
        [
          rule({
            minBeamDepth: 150,
            maxBeamDepth: 300
          })
        ]
      )
    );

    expect(match.ok).toBe(true);
    expect(match.notes).toEqual([
      'S10-DEPTH-UNKNOWN'
    ]);
  });

  it('S10-25: הערת עומק חסר גם במחבר שנדחה', () => {
    const [match] = values(
      matchConnectors(
        { ...encounter, beamDepth: undefined },
        [
          rule({
            kinds: ['base'],
            maxBeamDepth: 300
          })
        ]
      )
    );

    expect(match.ok).toBe(false);
    expect(codes(match)).toEqual(['S10-KIND']);

    expect(match.notes).toEqual([
      'S10-DEPTH-UNKNOWN'
    ]);
  });

  it('S10-26: קדימות NUM לכל יתר השגיאות', () => {
    errorCode(
      matchConnectors(
        { ...encounter, angle: -1, gap: -1 },
        [
          rule({ kinds: [] }),
          rule({ priority: Infinity })
        ]
      ),
      'S10-NUM'
    );
  });

  it('S10-27: קדימות ANGLE-RANGE לפני DIM', () => {
    errorCode(
      matchConnectors(
        { ...encounter, angle: 181, gap: -1 },
        [rule({ kinds: [] })]
      ),
      'S10-ANGLE-RANGE'
    );
  });

  it('S10-28: קדימות DIM לפני DUP', () => {
    errorCode(
      matchConnectors(
        { ...encounter, gap: -1 },
        [baseRule, baseRule]
      ),
      'S10-DIM'
    );
  });

  it('S10-29: קדימות DUP לפני RULE', () => {
    errorCode(
      matchConnectors(
        encounter,
        [
          rule({ kinds: [] }),
          rule({ gapMax: -1 })
        ]
      ),
      'S10-DUP'
    );
  });

  it('S10-30: קטלוג ריק אינו עוקף אימות מפגש', () => {
    errorCode(
      matchConnectors(
        { ...encounter, angle: NaN },
        []
      ),
      'S10-NUM'
    );
  });

  it('S10-31: דטרמיניזם ואי תלות בסדר הקטלוג', () => {
    const first = values(
      matchConnectors(encounter, catalog)
    );

    const second = values(
      matchConnectors(
        encounter,
        [...catalog].reverse()
      )
    );

    expect(first).toEqual(second);

    expect(
      values(matchConnectors(encounter, catalog))
    ).toEqual(first);
  });

  it('S10-32: הקלט נשאר ללא שינוי', () => {
    const frozenEncounter = Object.freeze({
      ...encounter
    });

    const frozenCatalog = Object.freeze(
      catalog.map(r => Object.freeze({
        ...r,
        kinds: Object.freeze([...r.kinds]),
        supports: Object.freeze([...r.supports]),
        beams: Object.freeze([...r.beams])
      }))
    );

    const before = JSON.stringify({
      frozenEncounter,
      frozenCatalog
    });

    values(
      matchConnectors(
        frozenEncounter,
        frozenCatalog
      )
    );

    expect(
      JSON.stringify({
        frozenEncounter,
        frozenCatalog
      })
    ).toBe(before);
  });

  it('S10-33: הפלט אינו משותף בין קריאות', () => {
    const first = values(
      matchConnectors(encounter, catalog)
    );

    const second = values(
      matchConnectors(encounter, catalog)
    );

    expect(first).not.toBe(second);

    for (let i = 0; i < first.length; i++) {
      expect(first[i]).not.toBe(second[i]);

      expect(first[i].reasons)
        .not.toBe(second[i].reasons);

      expect(first[i].notes)
        .not.toBe(second[i].notes);
    }

    const firstGus = byId(first, 'gus');
    const secondGus = byId(second, 'gus');

    expect(firstGus.reasons[0])
      .not.toBe(secondGus.reasons[0]);

    firstGus.reasons[0].textHe = 'שינוי לבדיקה';

    expect(secondGus.reasons[0].textHe)
      .not.toBe('שינוי לבדיקה');
  });

  it('S10-34: אין אפס שלילי בציון', () => {
    const [match] = values(
      matchConnectors(
        { ...encounter, gap: 0 },
        [rule({ priority: -0.0000001 })]
      )
    );

    expect(match.ok).toBe(true);
    expect(Object.is(match.score, -0)).toBe(false);
    expect(match.score).toBe(0);
  });

  it('S10-35: קטלוג של 1000 כללים בפחות מ-100ms', () => {
    const largeCatalog: Rule[] = Array.from(
      { length: 1000 },
      (_, i) => rule({
        id: `connector-${String(i).padStart(4, '0')}`,
        priority: i % 101,
        kinds: i % 2 === 0
          ? ['beam-web']
          : ['base']
      })
    );

    const start = performance.now();

    const result = matchConnectors(
      encounter,
      largeCatalog
    );

    const elapsed = performance.now() - start;

    const matches = values(result);

    expect(matches).toHaveLength(1000);
    expect(elapsed).toBeLessThan(100);

    expect(matches.slice(0, 500).every(m => m.ok))
      .toBe(true);

    expect(matches.slice(500).every(m => !m.ok))
      .toBe(true);

    expect(new Set(matches.map(m => m.id)).size)
      .toBe(1000);
  });

  it('S10-36: קטלוג של 2000 כללים בפחות משנייה', () => {
    const largeCatalog: Rule[] = Array.from(
      { length: 2000 },
      (_, i) => rule({
        id: `rule-${i}`,
        priority: i % 101,
        gapMax: i % 3 === 0 ? 5 : 100
      })
    );

    const start = performance.now();

    const result = matchConnectors(
      encounter,
      largeCatalog
    );

    const elapsed = performance.now() - start;

    expect(values(result)).toHaveLength(2000);
    expect(elapsed).toBeLessThan(1000);
  });

  it('S10-37: ערכי עדיפות סופיים קיצוניים', () => {
    const matches = values(
      matchConnectors(
        encounter,
        [
          rule({
            id: 'low',
            priority: -Number.MAX_VALUE
          }),
          rule({
            id: 'high',
            priority: Number.MAX_VALUE
          })
        ]
      )
    );

    expect(matches.map(m => m.id)).toEqual([
      'high', 'low'
    ]);

    expect(matches.every(m => Number.isFinite(m.score)))
      .toBe(true);
  });

  it('S10-38: שוויון בגבולות עומק מזערי ומרבי', () => {
    const [match] = values(
      matchConnectors(
        encounter,
        [
          rule({
            minBeamDepth: 300,
            maxBeamDepth: 300
          })
        ]
      )
    );

    expect(match.ok).toBe(true);
    expect(match.reasons).toEqual([]);
    expect(match.notes).toEqual([]);
  });

  it('S10-39: עומק חסר עם מגבלה מרבית בלבד', () => {
    const [match] = values(
      matchConnectors(
        { ...encounter, beamDepth: undefined },
        [rule({ maxBeamDepth: 200 })]
      )
    );

    expect(match.ok).toBe(true);
    expect(match.notes).toEqual([
      'S10-DEPTH-UNKNOWN'
    ]);
  });

  it('S10-40: ציון גבוה קודם לעדיפות גבוהה', () => {
    const matches = values(
      matchConnectors(
        encounter,
        [
          rule({
            id: 'high-priority',
            priority: 52,
            gapMax: 10
          }),
          rule({
            id: 'high-score',
            priority: 50,
            gapMax: 100
          })
        ]
      )
    );

    expect(matches.map(m => m.id)).toEqual([
      'high-score', 'high-priority'
    ]);

    expect(matches.map(m => m.score)).toEqual([
      49.5, 47
    ]);
  });
});
