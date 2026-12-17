
import { describe, expect, it } from 'vitest';

import {
  QA_CATALOG,
  labelOf,
  summarize,
  aggregate,
  releaseGate,
} from '../src/connector/stages/qaStatus';

import type {
  QaFact,
  QaInput,
  QaSummary,
} from '../src/connector/stages/qaStatus';

function checked(...facts: QaFact[]): QaInput {
  return { checked: true, facts };
}

function unchecked(...facts: QaFact[]): QaInput {
  return { checked: false, facts };
}

function error(
  code: string,
  where?: string,
): QaFact {
  return {
    code,
    severity: 'error',
    ...(where === undefined ? {} : { where }),
  };
}

function warning(code: string): QaFact {
  return { code, severity: 'warning' };
}

function info(
  code: string,
  needsDecision = false,
): QaFact {
  return {
    code,
    severity: 'info',
    needsDecision,
  };
}

function freezeSummary(
  summary: QaSummary,
): QaSummary {
  Object.freeze(summary.counts);
  Object.freeze(summary.codes);

  if (summary.first !== undefined) {
    Object.freeze(summary.first);
  }

  return Object.freeze(summary);
}

describe('S11 qaStatus', () => {
  it('S11-01: קטלוג מלא ומדויק', () => {
    expect(
      QA_CATALOG.map((entry) => [
        entry.code,
        entry.group,
        entry.labelHe,
        entry.critical,
      ]),
    ).toEqual([
      [
        'QA-CLASH',
        'התנגשות',
        'התנגשות בלתי רצויה',
        true,
      ],
      [
        'QA-HOLE-OUT',
        'חורים וברגים',
        'קדח מחוץ לחלק',
        true,
      ],
      [
        'QA-BOLT-MISS',
        'חורים וברגים',
        'בורג שאינו עובר בחלקים המיועדים',
        true,
      ],
      [
        'QA-HOLE-DUP',
        'חורים וברגים',
        'חורים כפולים או חופפים',
        false,
      ],
      [
        'QA-PLATE-FREE',
        'חיבור',
        'פלטה שאינה מחוברת',
        true,
      ],
      [
        'QA-WELD-NOCONTACT',
        'חיבור',
        'ריתוך ללא מגע מתאים',
        true,
      ],
      [
        'QA-CONSTRAINT',
        'אילוצים',
        'אילוצים סותרים',
        true,
      ],
      [
        'QA-CUT-MISSING',
        'חיתוך',
        'חיתוך חסר',
        true,
      ],
      [
        'QA-GEOM-INVALID',
        'גאומטריה',
        'גאומטריה לא חוקית',
        true,
      ],
      [
        'QA-ACCESS',
        'גישה',
        'גישה פיזית לברגים',
        false,
      ],
      [
        'QA-PROFILE-CHANGED',
        'עדכניות',
        'שיבוש בעקבות שינוי פרופיל',
        false,
      ],
      [
        'QA-REF-LOST',
        'אילוצים',
        'מחבר שאיבד את הייחוס שלו',
        true,
      ],
      [
        'QA-DRAWING-STALE',
        'עדכניות',
        'שרטוט שאינו מעודכן',
        false,
      ],
    ]);
  });

  it('S11-02: תוויות בעברית וקוד לא מוכר', () => {
    for (const entry of QA_CATALOG) {
      expect(labelOf(entry.code)).toBe(entry.labelHe);
    }

    expect(labelOf('QA-X')).toBe('QA-X');
    expect(labelOf('')).toBe('');
    expect(labelOf('__proto__')).toBe('__proto__');
    expect(labelOf('constructor')).toBe('constructor');
  });

  it('S11-03: מחבר שלא נבדק מקבל אפור', () => {
    expect(summarize(unchecked())).toEqual({
      status: 'gray',
      counts: { error: 0, warning: 0, info: 0 },
      codes: {},
      reasonHe: 'טרם נבדק',
    });
  });

  it('S11-04: התעלמות מממצאים במחבר שלא נבדק', () => {
    const result = summarize(
      unchecked(
        error('QA-CLASH'),
        warning('QA-HOLE-DUP'),
        info('QA-ACCESS', true),
      ),
    );

    expect(result).toEqual(summarize(unchecked()));
    expect(result.first).toBeUndefined();
  });

  it('S11-05: מחבר תקין מקבל ירוק', () => {
    expect(summarize(checked())).toEqual({
      status: 'green',
      counts: { error: 0, warning: 0, info: 0 },
      codes: {},
      reasonHe: 'עבר את הבדיקות הגאומטריות',
    });
  });

  it('S11-06: אזהרה מקבלת צהוב', () => {
    const fact = warning('QA-HOLE-DUP');
    const result = summarize(checked(fact));

    expect(result).toEqual({
      status: 'yellow',
      counts: { error: 0, warning: 1, info: 0 },
      codes: { 'QA-HOLE-DUP': 1 },
      first: fact,
      reasonHe: 'דורש בדיקה או החלטה',
    });

    expect(result.first).not.toBe(fact);
  });

  it('S11-07: שגיאה ואזהרה מקבלות אדום', () => {
    const clash = error('QA-CLASH', 'M1/M2');

    const result = summarize(
      checked(clash, warning('QA-HOLE-DUP')),
    );

    expect(result).toEqual({
      status: 'red',
      counts: { error: 1, warning: 1, info: 0 },
      codes: {
        'QA-CLASH': 1,
        'QA-HOLE-DUP': 1,
      },
      first: clash,
      reasonHe: 'שגיאה המחייבת טיפול',
    });
  });

  it('S11-08: מידע הדורש החלטה מקבל צהוב', () => {
    const fact = info('QA-ACCESS', true);
    const result = summarize(checked(fact));

    expect(result.status).toBe('yellow');
    expect(result.counts.info).toBe(1);
    expect(result.first).toEqual(fact);
    expect(result.reasonHe).toBe('דורש בדיקה או החלטה');
  });

  it('S11-09: מידע רגיל אינו פוגע בסטטוס', () => {
    const result = summarize(
      checked(info('QA-ACCESS')),
    );

    expect(result.status).toBe('green');
    expect(result.counts).toEqual({
      error: 0,
      warning: 0,
      info: 1,
    });
    expect(result.codes).toEqual({
      'QA-ACCESS': 1,
    });
    expect(result.first).toBeUndefined();
  });

  it('S11-10: בחירת השגיאה הראשונה לפי סדר הקלט', () => {
    const first = error('QA-HOLE-OUT', 'P1');

    const result = summarize(
      checked(
        info('QA-ACCESS', true),
        warning('QA-HOLE-DUP'),
        first,
        error('QA-CLASH'),
      ),
    );

    expect(result.first).toEqual(first);
    expect(result.status).toBe('red');
  });

  it('S11-11: בחירת אזהרה לפני ממצא הדורש החלטה', () => {
    const first = warning('QA-HOLE-DUP');

    const result = summarize(
      checked(
        info('QA-ACCESS', true),
        first,
        warning('QA-DRAWING-STALE'),
      ),
    );

    expect(result.first).toEqual(first);
    expect(result.status).toBe('yellow');
  });

  it('S11-12: בחירת הממצא הראשון הדורש החלטה', () => {
    const first = info('QA-ACCESS', true);

    const result = summarize(
      checked(
        info('QA-X'),
        first,
        info('QA-PROFILE-CHANGED', true),
      ),
    );

    expect(result.first).toEqual(first);
  });

  it('S11-13: ספירת קוד חוזר בכל סוגי החומרה', () => {
    const result = summarize(
      checked(
        error('QA-X'),
        warning('QA-X'),
        info('QA-X'),
        error('QA-X'),
      ),
    );

    expect(result.codes).toEqual({
      'QA-X': 4,
    });

    expect(result.counts).toEqual({
      error: 2,
      warning: 1,
      info: 1,
    });
  });

  it('S11-14: צהוב גובר על אפור וירוק', () => {
    const result = aggregate([
      summarize(checked()),
      summarize(checked(warning('QA-HOLE-DUP'))),
      summarize(unchecked()),
    ]);

    expect(result.status).toBe('yellow');
    expect(result.first?.code).toBe('QA-HOLE-DUP');
    expect(result.reasonHe).toBe('דורש בדיקה או החלטה');
  });

  it('S11-15: אפור גובר על ירוק', () => {
    const result = aggregate([
      summarize(checked(info('QA-ACCESS'))),
      summarize(unchecked()),
    ]);

    expect(result.status).toBe('gray');
    expect(result.reasonHe).toBe('טרם נבדק');
    expect(result.counts.info).toBe(1);
    expect(result.first).toBeUndefined();
  });

  it('S11-16: צבירת רשימה ריקה', () => {
    expect(aggregate([])).toEqual({
      status: 'gray',
      counts: { error: 0, warning: 0, info: 0 },
      codes: {},
      reasonHe: 'טרם נבדק',
    });
  });

  it('S11-17: צבירת מחברים ירוקים', () => {
    const result = aggregate([
      summarize(checked()),
      summarize(checked()),
    ]);

    expect(result.status).toBe('green');
    expect(result.reasonHe).toBe(
      'עבר את הבדיקות הגאומטריות',
    );
  });

  it('S11-18: אדום גובר על כל יתר הסטטוסים', () => {
    const result = aggregate([
      summarize(checked()),
      summarize(unchecked()),
      summarize(checked(warning('QA-ACCESS'))),
      summarize(checked(error('QA-CLASH'))),
    ]);

    expect(result.status).toBe('red');
    expect(result.first?.code).toBe('QA-CLASH');
    expect(result.reasonHe).toBe(
      'שגיאה המחייבת טיפול',
    );
  });

  it('S11-19: צבירת ספירות וקודים חוזרים', () => {
    const result = aggregate([
      summarize(
        checked(
          error('QA-CLASH'),
          warning('QA-HOLE-DUP'),
          info('QA-ACCESS'),
        ),
      ),
      summarize(
        checked(
          error('QA-CLASH'),
          warning('QA-ACCESS'),
        ),
      ),
    ]);

    expect(result.counts).toEqual({
      error: 2,
      warning: 2,
      info: 1,
    });

    expect(result.codes).toEqual({
      'QA-CLASH': 2,
      'QA-HOLE-DUP': 1,
      'QA-ACCESS': 2,
    });
  });

  it('S11-20: בחירת הפריט הראשון בסטטוס החמור ביותר', () => {
    const first = summarize(
      checked(error('QA-HOLE-OUT', 'P1')),
    );

    const second = summarize(
      checked(error('QA-CLASH', 'M1')),
    );

    const result = aggregate([
      summarize(checked(warning('QA-HOLE-DUP'))),
      first,
      second,
    ]);

    expect(result.first).toEqual(first.first);
    expect(result.first).not.toBe(first.first);
  });

  it('S11-21: אין דילוג על פריט ראשון ללא first', () => {
    const first: QaSummary = {
      status: 'red',
      counts: { error: 1, warning: 0, info: 0 },
      codes: { 'QA-X': 1 },
      reasonHe: 'שגיאה המחייבת טיפול',
    };

    const result = aggregate([
      first,
      summarize(checked(error('QA-CLASH'))),
    ]);

    expect(result.status).toBe('red');
    expect(result.first).toBeUndefined();
  });

  it('S11-22: שער שחרור חוסם קריטי ולא מוכר בלבד', () => {
    const result = releaseGate([
      {
        id: 'C1',
        input: checked(error('QA-CLASH', 'M1')),
      },
      {
        id: 'C2',
        input: checked(error('QA-HOLE-DUP')),
      },
      {
        id: 'C3',
        input: checked(error('QA-X')),
      },
    ]);

    expect(result).toEqual({
      allowed: false,
      blockers: [
        {
          id: 'C1',
          code: 'QA-CLASH',
          text: 'התנגשות בלתי רצויה \u2014 M1',
        },
        {
          id: 'C3',
          code: 'QA-X',
          text: 'QA-X',
        },
      ],
    });
  });

  it('S11-23: כל הקודים הקריטיים חוסמים כשגיאה', () => {
    for (const entry of QA_CATALOG) {
      const result = releaseGate([
        {
          id: 'C1',
          input: checked(error(entry.code)),
        },
      ]);

      expect(result.allowed).toBe(!entry.critical);
      expect(result.blockers.length).toBe(
        entry.critical ? 1 : 0,
      );
    }
  });

  it('S11-24: אזהרות לעולם אינן חוסמות', () => {
    const result = releaseGate([
      {
        id: 'C1',
        input: checked(
          ...QA_CATALOG.map((entry) =>
            warning(entry.code),
          ),
          warning('QA-X'),
        ),
      },
    ]);

    expect(result).toEqual({
      allowed: true,
      blockers: [],
    });
  });

  it('S11-25: מידע והחלטה אינם חוסמים', () => {
    const result = releaseGate([
      {
        id: 'C1',
        input: checked(
          info('QA-CLASH', true),
          info('QA-X', true),
        ),
      },
    ]);

    expect(result.allowed).toBe(true);
    expect(result.blockers).toEqual([]);
  });

  it('S11-26: מחבר שלא נבדק אינו חוסם כברירת מחדל', () => {
    const items = [
      {
        id: 'C1',
        input: unchecked(error('QA-CLASH')),
      },
    ];

    expect(releaseGate(items)).toEqual({
      allowed: true,
      blockers: [],
    });

    expect(
      releaseGate(items, { blockUnchecked: false }),
    ).toEqual({
      allowed: true,
      blockers: [],
    });
  });

  it('S11-27: חסימת מחבר שלא נבדק לפי הגדרה', () => {
    const result = releaseGate(
      [
        {
          id: 'C1',
          input: unchecked(error('QA-CLASH')),
        },
      ],
      { blockUnchecked: true },
    );

    expect(result).toEqual({
      allowed: false,
      blockers: [
        {
          id: 'C1',
          code: 'QA-UNCHECKED',
          text: 'טרם נבדק',
        },
      ],
    });
  });

  it('S11-28: שער שחרור לרשימה ריקה', () => {
    expect(releaseGate([])).toEqual({
      allowed: true,
      blockers: [],
    });

    expect(
      releaseGate([], { blockUnchecked: true }),
    ).toEqual({
      allowed: true,
      blockers: [],
    });
  });

  it('S11-29: סדר החוסמים נשמר ללא מיון או איחוד', () => {
    const result = releaseGate(
      [
        {
          id: 'C2',
          input: checked(
            error('QA-REF-LOST'),
            warning('QA-CLASH'),
            error('QA-HOLE-DUP'),
            error('QA-CLASH', 'M2'),
            error('QA-CLASH', 'M3'),
          ),
        },
        {
          id: 'C1',
          input: unchecked(),
        },
        {
          id: 'C3',
          input: checked(error('QA-X')),
        },
      ],
      { blockUnchecked: true },
    );

    expect(
      result.blockers.map((blocker) => [
        blocker.id,
        blocker.code,
      ]),
    ).toEqual([
      ['C2', 'QA-REF-LOST'],
      ['C2', 'QA-CLASH'],
      ['C2', 'QA-CLASH'],
      ['C1', 'QA-UNCHECKED'],
      ['C3', 'QA-X'],
    ]);
  });

  it('S11-30: פורמט טקסט חוסם לפי הקטלוג והמיקום', () => {
    const result = releaseGate([
      {
        id: 'C1',
        input: checked(
          {
            code: 'QA-CLASH',
            severity: 'error',
            where: 'M1',
            text: 'טקסט חלופי',
          },
          error('QA-HOLE-OUT', ''),
          error('QA-X', 'P7'),
        ),
      },
    ]);

    expect(result.blockers.map((b) => b.text)).toEqual([
      'התנגשות בלתי רצויה \u2014 M1',
      'קדח מחוץ לחלק',
      'QA-X \u2014 P7',
    ]);
  });

  it('S11-31: שגיאה לא קריטית אדומה אך אינה חוסמת', () => {
    const input = checked(error('QA-HOLE-DUP'));

    expect(summarize(input).status).toBe('red');

    expect(
      releaseGate([{ id: 'C1', input }]).allowed,
    ).toBe(true);
  });

  it('S11-32: סיכום קלט מוקפא ללא שינוי', () => {
    const fact = Object.freeze(
      error('QA-CLASH', 'M1'),
    );

    const input: QaInput = Object.freeze({
      checked: true,
      facts: Object.freeze([fact]),
    });

    const before = JSON.stringify(input);
    const result = summarize(input);

    expect(result.status).toBe('red');
    expect(result.first).toEqual(fact);
    expect(result.first).not.toBe(fact);
    expect(JSON.stringify(input)).toBe(before);

    if (result.first !== undefined) {
      result.first.where = 'M2';
    }

    expect(fact.where).toBe('M1');
  });

  it('S11-33: צבירת סיכומים מוקפאים ללא שינוי', () => {
    const first = freezeSummary(
      summarize(checked(error('QA-CLASH'))),
    );

    const second = freezeSummary(
      summarize(checked(warning('QA-HOLE-DUP'))),
    );

    const items = Object.freeze([first, second]);
    const before = JSON.stringify(items);

    const result = aggregate(items);

    expect(result.status).toBe('red');
    expect(result.counts).not.toBe(first.counts);
    expect(result.codes).not.toBe(first.codes);
    expect(result.first).not.toBe(first.first);

    result.counts.error = 99;
    result.codes['QA-CLASH'] = 99;

    expect(JSON.stringify(items)).toBe(before);
  });

  it('S11-34: שער שחרור עם קלט מוקפא', () => {
    const input: QaInput = Object.freeze({
      checked: true,
      facts: Object.freeze([
        Object.freeze(error('QA-CLASH')),
      ]),
    });

    const items = Object.freeze([
      Object.freeze({ id: 'C1', input }),
    ]);

    const opts = Object.freeze({
      blockUnchecked: true,
    });

    const before = JSON.stringify(items);
    const result = releaseGate(items, opts);

    expect(result.allowed).toBe(false);
    expect(result.blockers).toHaveLength(1);
    expect(JSON.stringify(items)).toBe(before);
  });

  it('S11-35: עמידות לקודים מיוחדים במפת הספירות', () => {
    const result = summarize(
      checked(
        error('__proto__'),
        warning('__proto__'),
        info('constructor'),
        info('toString'),
        info('hasOwnProperty'),
        info(''),
      ),
    );

    expect(result.codes['__proto__']).toBe(2);
    expect(result.codes['constructor']).toBe(1);
    expect(result.codes['toString']).toBe(1);
    expect(result.codes['hasOwnProperty']).toBe(1);
    expect(result.codes['']).toBe(1);

    expect(Object.keys(result.codes)).toHaveLength(5);
    expect(Object.getPrototypeOf(result.codes)).toBe(
      Object.prototype,
    );
  });

  it('S11-36: צבירת קודים מיוחדים ללא פגיעה במפה', () => {
    const result = aggregate([
      summarize(
        checked(
          error('__proto__'),
          warning('constructor'),
        ),
      ),
      summarize(
        checked(
          error('__proto__'),
          info('constructor'),
        ),
      ),
    ]);

    expect(result.codes['__proto__']).toBe(2);
    expect(result.codes['constructor']).toBe(2);
    expect(Object.keys(result.codes)).toHaveLength(2);
    expect(Object.getPrototypeOf(result.codes)).toBe(
      Object.prototype,
    );
  });

  it('S11-37: קוד לא מוכר וריק מטופלים באופן שמרני', () => {
    const result = releaseGate([
      {
        id: 'C1',
        input: checked(
          error('__proto__'),
          error('constructor'),
          error(''),
        ),
      },
    ]);

    expect(result.allowed).toBe(false);

    expect(result.blockers.map((b) => b.code)).toEqual([
      '__proto__',
      'constructor',
      '',
    ]);
  });

  it('S11-38: הקטלוג מוגן משינויים', () => {
    expect(Object.isFrozen(QA_CATALOG)).toBe(true);

    for (const entry of QA_CATALOG) {
      expect(Object.isFrozen(entry)).toBe(true);
    }

    expect(
      new Set(QA_CATALOG.map((entry) => entry.code)).size,
    ).toBe(13);
  });

  it('S11-39: קריאות חוזרות מחזירות תוצאות עצמאיות', () => {
    const input = checked(error('QA-CLASH'));

    const first = summarize(input);
    const second = summarize(input);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.counts).not.toBe(second.counts);
    expect(first.codes).not.toBe(second.codes);
    expect(first.first).not.toBe(second.first);

    first.counts.error = 100;
    first.codes['QA-CLASH'] = 100;

    expect(second.counts.error).toBe(1);
    expect(second.codes['QA-CLASH']).toBe(1);
  });

  it('S11-40: סיכום 2000 ממצאים בפחות משנייה', () => {
    const facts = Array.from(
      { length: 2000 },
      (_, i) =>
        i % 2 === 0
          ? error('QA-CLASH')
          : warning('QA-HOLE-DUP'),
    );

    const input = checked(...facts);

    const start = performance.now();
    const result = summarize(input);
    const elapsed = performance.now() - start;

    expect(result.status).toBe('red');

    expect(result.counts).toEqual({
      error: 1000,
      warning: 1000,
      info: 0,
    });

    expect(elapsed).toBeLessThan(1000);
  });

  it('S11-41: צבירת 2000 מחברים בפחות משנייה', () => {
    const items = Array.from(
      { length: 2000 },
      (_, i) =>
        summarize(
          checked(
            i % 2 === 0
              ? error('QA-CLASH')
              : warning('QA-HOLE-DUP'),
          ),
        ),
    );

    const start = performance.now();
    const result = aggregate(items);
    const elapsed = performance.now() - start;

    expect(result.status).toBe('red');
    expect(result.counts.error).toBe(1000);
    expect(result.counts.warning).toBe(1000);
    expect(result.codes['QA-CLASH']).toBe(1000);
    expect(result.codes['QA-HOLE-DUP']).toBe(1000);
    expect(elapsed).toBeLessThan(1000);
  });

  it('S11-42: שער שחרור ל-5000 מחברים בפחות משנייה', () => {
    const items = Array.from(
      { length: 5000 },
      (_, i) => ({
        id: `C${i}`,
        input: checked(
          i % 2 === 0
            ? error('QA-CLASH', `M${i}`)
            : error('QA-HOLE-DUP'),
        ),
      }),
    );

    const start = performance.now();
    const result = releaseGate(items);
    const elapsed = performance.now() - start;

    expect(result.allowed).toBe(false);
    expect(result.blockers).toHaveLength(2500);
    expect(result.blockers[0]?.id).toBe('C0');
    expect(result.blockers[2499]?.id).toBe('C4998');
    expect(elapsed).toBeLessThan(1000);
  });

  it('S11-43: שער שחרור דטרמיניסטי ותוצאות עצמאיות', () => {
    const items = [
      {
        id: 'C1',
        input: checked(error('QA-CLASH')),
      },
    ];

    const first = releaseGate(items);
    const second = releaseGate(items);

    expect(first).toEqual(second);
    expect(first.blockers).not.toBe(second.blockers);
    expect(first.blockers[0]).not.toBe(
      second.blockers[0],
    );
  });

  it('S11-44: כל שילובי הסטטוסים בצבירה', () => {
    const summaries = [
      summarize(checked()),
      summarize(unchecked()),
      summarize(checked(warning('QA-ACCESS'))),
      summarize(checked(error('QA-CLASH'))),
    ] as const;

    for (let i = 0; i < summaries.length; i += 1) {
      for (let j = 0; j < summaries.length; j += 1) {
        const result = aggregate([
          summaries[i],
          summaries[j],
        ]);

        expect(result.status).toBe(
          summaries[Math.max(i, j)].status,
        );
      }
    }
  });
});
