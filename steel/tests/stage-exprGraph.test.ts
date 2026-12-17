
import { describe, expect, it } from 'vitest';

import {
  identsOf,
  resolveGraph,
  dependentsOf
} from '../src/connector/stages/exprGraph';

import type {
  ExprDef,
  EvalFn,
  GraphResult
} from '../src/connector/stages/exprGraph';

import type { Result } from '../src/connector/kernel';

// מחשבון בדיקות בלבד: מספרים, משתנים ופעולות חשבון.
const evaluate: EvalFn = (src, vars) => {
  let pos = 0;

  function skip(): void {
    while (pos < src.length && /\s/.test(src[pos])) {
      pos++;
    }
  }

  function take(char: string): boolean {
    skip();

    if (src[pos] !== char) return false;

    pos++;
    return true;
  }

  function primary(): number {
    skip();

    if (take('(')) {
      const value = expression();

      if (!take(')')) {
        throw new Error('חסר סוגר סוגר');
      }

      return value;
    }

    const rest = src.slice(pos);

    const number =
      /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/
        .exec(rest);

    if (number !== null) {
      pos += number[0].length;
      return Number(number[0]);
    }

    const identifier =
      /^[A-Za-z_\u0590-\u05FF][A-Za-z0-9_.\u0590-\u05FF]*/
        .exec(rest);

    if (identifier !== null) {
      const name = identifier[0];

      pos += name.length;

      if (
        !Object.prototype.hasOwnProperty.call(vars, name)
      ) {
        throw new Error(`משתנה לא מוגדר: ${name}`);
      }

      return vars[name];
    }

    throw new Error('ביטוי לא תקין');
  }

  function unary(): number {
    if (take('+')) return unary();
    if (take('-')) return -unary();

    return primary();
  }

  function term(): number {
    let value = unary();

    while (true) {
      if (take('*')) {
        value *= unary();
      } else if (take('/')) {
        value /= unary();
      } else {
        return value;
      }
    }
  }

  function expression(): number {
    let value = term();

    while (true) {
      if (take('+')) {
        value += term();
      } else if (take('-')) {
        value -= term();
      } else {
        return value;
      }
    }
  }

  const result = expression();

  skip();

  if (pos !== src.length) {
    throw new Error('תווים מיותרים בביטוי');
  }

  return result;
};

function def(name: string, expr: string): ExprDef {
  return { name, expr };
}

function success(
  result: Result<GraphResult>
): GraphResult {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      result.errors.map(error => error.text).join('; ')
    );
  }

  expect(result.warnings).toEqual([]);

  return result.value;
}

function failure(
  result: Result<GraphResult>,
  code: string,
  fragment?: string
): string {
  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('התקבלה הצלחה במקום שגיאה');
  }

  expect(result.errors).toHaveLength(1);
  expect(result.errors[0].code).toBe(code);
  expect(result.errors[0].text).toMatch(/[\u0590-\u05FF]/);

  if (fragment !== undefined) {
    expect(result.errors[0].text).toContain(fragment);
  }

  return result.errors[0].text;
}

describe('S6 — exprGraph', () => {
  it('S6-01 שרשרת תלויות בסדר הפוך', () => {
    const defs = [
      def('a', 'b+1'),
      def('b', 'c*2'),
      def('c', '5')
    ];

    const result = success(
      resolveGraph(defs, {}, evaluate, [])
    );

    expect(result.order).toEqual(['c', 'b', 'a']);

    expect(result.values).toEqual({
      c: 5,
      b: 10,
      a: 11
    });

    expect(result.deps).toEqual({
      a: ['b'],
      b: ['c'],
      c: []
    });
  });

  it('S6-02 שילוב ערכים ידועים', () => {
    const result = success(
      resolveGraph(
        [def('w', 'mh+20'), def('h', 'w/2')],
        { mh: 100 },
        evaluate,
        []
      )
    );

    expect(result.order).toEqual(['w', 'h']);
    expect(result.values).toEqual({ w: 120, h: 60 });
    expect(result.deps).toEqual({
      w: ['mh'],
      h: ['w']
    });

    expect(result.values).not.toHaveProperty('mh');
  });

  it('S6-03 מעגל בין שתי הגדרות', () => {
    failure(
      resolveGraph(
        [def('a', 'b'), def('b', 'a')],
        {},
        evaluate,
        []
      ),
      'EXG-CYCLE',
      'a → b → a'
    );
  });

  it('S6-04 תלות עצמית', () => {
    failure(
      resolveGraph([def('a', 'a+1')], {}, evaluate, []),
      'EXG-CYCLE',
      'a → a'
    );
  });

  it('S6-05 מזהה לא מוגדר', () => {
    failure(
      resolveGraph([def('a', 'zz+1')], {}, evaluate, []),
      'EXG-UNDEF',
      'zz'
    );
  });

  it('S6-06 איסוף כל המזהים החסרים לפי סדר הופעה', () => {
    const text = failure(
      resolveGraph(
        [
          def('a', 'zz+yy+zz'),
          def('b', 'xx+yy')
        ],
        {},
        evaluate,
        []
      ),
      'EXG-UNDEF'
    );

    expect(text).toBe('מזהים לא מוגדרים: zz, yy, xx');
  });

  it('S6-07 הגדרה כפולה', () => {
    failure(
      resolveGraph(
        [def('a', '1'), def('a', '2')],
        {},
        evaluate,
        []
      ),
      'EXG-DUP',
      'a'
    );
  });

  it('S6-08 התנגשות עם ערך ידוע', () => {
    failure(
      resolveGraph(
        [def('a', '1')],
        { a: 2 },
        evaluate,
        []
      ),
      'EXG-SHADOW',
      'a'
    );
  });

  it('S6-09 שגיאת מחשבון מועברת למשתמש', () => {
    const broken: EvalFn = () => {
      throw new Error('פעולה לא חוקית');
    };

    const text = failure(
      resolveGraph(
        [def('width', '1')],
        {},
        broken,
        []
      ),
      'EXG-EVAL',
      'width'
    );

    expect(text).toContain('פעולה לא חוקית');
  });

  it('S6-10 זיהוי פונקציות ומספרים מדעיים', () => {
    expect(
      identsOf(
        'max(30, P1.w/2) + 2^3 + 1e3',
        ['max', 'min']
      )
    ).toEqual(['P1.w']);
  });

  it('S6-11 פונקציה עם מספר משתנים', () => {
    expect(
      identsOf('if(x,a,b)', ['if'])
    ).toEqual(['x', 'a', 'b']);
  });

  it('S6-12 שם פונקציה ללא סוגר הוא משתנה', () => {
    expect(
      identsOf('max + 1', ['max'])
    ).toEqual(['max']);
  });

  it('S6-13 מזהים ייחודיים לפי סדר הופעה', () => {
    expect(
      identsOf('a+a*b', [])
    ).toEqual(['a', 'b']);
  });

  it('S6-14 תלויות ישירות ועקיפות', () => {
    const defs = [
      def('a', 'b+1'),
      def('b', 'c*2'),
      def('c', '5'),
      def('d', '9')
    ];

    expect(
      dependentsOf(defs, 'c', [])
    ).toEqual(['a', 'b']);
  });

  it('S6-15 שם שאינו מופיע בגרף', () => {
    expect(
      dependentsOf([def('a', '1')], 'missing', [])
    ).toEqual([]);
  });

  it('S6-16 מיון טופולוגי יציב', () => {
    const result = success(
      resolveGraph(
        [
          def('a', 'c+1'),
          def('b', '2'),
          def('c', '3'),
          def('d', '4')
        ],
        {},
        evaluate,
        []
      )
    );

    expect(result.order).toEqual(['b', 'c', 'a', 'd']);
  });

  it('S6-17 מזהים בעברית ונקודות', () => {
    expect(
      identsOf(
        'גובה + P1.w + _x2 + גובה',
        []
      )
    ).toEqual(['גובה', 'P1.w', '_x2']);
  });

  it('S6-18 מספרים אינם מזהים', () => {
    expect(
      identsOf(
        '12 + .5 + 1.5e3 + 2E-4 + 3e+8 + 5.',
        []
      )
    ).toEqual([]);
  });

  it('S6-19 רווח לפני סוגר פונקציה', () => {
    expect(
      identsOf('max \t (a,b) + max', ['max'])
    ).toEqual(['a', 'b', 'max']);
  });

  it('S6-20 פונקציה לא מוכרת נחשבת מזהה', () => {
    expect(
      identsOf('unknown(x)', [])
    ).toEqual(['unknown', 'x']);
  });

  it('S6-21 ביטוי ריק ללא מזהים', () => {
    expect(identsOf('', [])).toEqual([]);
    expect(identsOf('   ', [])).toEqual([]);
  });

  it('S6-22 גרף ריק', () => {
    const result = success(
      resolveGraph([], { mh: 100 }, evaluate, [])
    );

    expect(result).toEqual({
      order: [],
      values: {},
      deps: {}
    });
  });

  it('S6-23 תוצאת NaN', () => {
    failure(
      resolveGraph(
        [def('a', '0/0')],
        {},
        evaluate,
        []
      ),
      'EXG-EVAL',
      'a'
    );
  });

  it('S6-24 תוצאת Infinity', () => {
    failure(
      resolveGraph(
        [def('a', '1/0')],
        {},
        evaluate,
        []
      ),
      'EXG-EVAL',
      'a'
    );
  });

  it('S6-25 תוצאת Infinity שלילית', () => {
    failure(
      resolveGraph(
        [def('a', '-1/0')],
        {},
        evaluate,
        []
      ),
      'EXG-EVAL',
      'a'
    );
  });

  it('S6-26 ערכים ידועים שאינם סופיים', () => {
    for (const value of [NaN, Infinity, -Infinity]) {
      failure(
        resolveGraph(
          [def('a', 'mh+1')],
          { mh: value },
          evaluate,
          []
        ),
        'EXG-NUM',
        'mh'
      );
    }
  });

  it('S6-27 ערך ידוע לא תקין שאינו בשימוש', () => {
    failure(
      resolveGraph(
        [],
        { unused: NaN },
        evaluate,
        []
      ),
      'EXG-NUM',
      'unused'
    );
  });

  it('S6-28 שם הגדרה לא תקין', () => {
    for (const name of ['', '1a', 'a b', 'a-b']) {
      failure(
        resolveGraph(
          [def(name, '1')],
          {},
          evaluate,
          []
        ),
        'EXG-NAME'
      );
    }
  });

  it('S6-29 סוגריים וקדימות פעולות', () => {
    const result = success(
      resolveGraph(
        [
          def('a', '(x+2)*3'),
          def('b', 'a/2-1')
        ],
        { x: 4 },
        evaluate,
        []
      )
    );

    expect(result.values).toEqual({
      a: 18,
      b: 8
    });
  });

  it('S6-30 תלות משותפת ללא חישוב כפול', () => {
    let calls = 0;

    const counted: EvalFn = (src, vars) => {
      calls++;
      return evaluate(src, vars);
    };

    const result = success(
      resolveGraph(
        [
          def('a', 'b+c'),
          def('b', 'd*2'),
          def('c', 'd+3'),
          def('d', '5')
        ],
        {},
        counted,
        []
      )
    );

    expect(result.order).toEqual(['d', 'b', 'c', 'a']);
    expect(result.values.a).toBe(18);
    expect(calls).toBe(4);
  });

  it('S6-31 בחירת ההגדרה הראשונה המשתתפת במעגל', () => {
    failure(
      resolveGraph(
        [
          def('outside', 'b+1'),
          def('a', 'b'),
          def('b', 'a'),
          def('c', 'c')
        ],
        {},
        evaluate,
        []
      ),
      'EXG-CYCLE',
      'a → b → a'
    );
  });

  it('S6-32 מסלול מעגל לפי סדר הופעת התלויות', () => {
    failure(
      resolveGraph(
        [
          def('a', 'c+b'),
          def('b', 'a'),
          def('c', 'a')
        ],
        {},
        evaluate,
        []
      ),
      'EXG-CYCLE',
      'a → c → a'
    );
  });

  it('S6-33 ענף שאינו חוזר לנקודת תחילת המעגל', () => {
    failure(
      resolveGraph(
        [
          def('a', 'x+b'),
          def('x', 'y'),
          def('y', 'x'),
          def('b', 'a')
        ],
        {},
        evaluate,
        []
      ),
      'EXG-CYCLE',
      'a → b → a'
    );
  });

  it('S6-34 תלויות בגרף מעגלי ללא השם עצמו', () => {
    expect(
      dependentsOf(
        [
          def('a', 'b'),
          def('b', 'a'),
          def('c', 'b+1')
        ],
        'a',
        []
      )
    ).toEqual(['b', 'c']);
  });

  it('S6-35 תלויות בערך ידוע חיצוני', () => {
    expect(
      dependentsOf(
        [
          def('width', 'mh+20'),
          def('height', 'width/2'),
          def('other', '1')
        ],
        'mh',
        []
      )
    ).toEqual(['height', 'width']);
  });

  it('S6-36 פונקציה אינה יוצרת תלות בשמה', () => {
    expect(
      dependentsOf(
        [def('a', 'max(x,1)')],
        'max',
        ['max']
      )
    ).toEqual([]);
  });

  it('S6-37 אין שינוי בקלט קפוא', () => {
    const defs = Object.freeze([
      Object.freeze(def('a', 'mh+1')),
      Object.freeze(def('b', 'a*2'))
    ]);

    const known = Object.freeze({ mh: 5 });
    const funcs = Object.freeze(['max']);

    const result = success(
      resolveGraph(defs, known, evaluate, funcs)
    );

    expect(result.values).toEqual({ a: 6, b: 12 });

    expect(defs).toEqual([
      def('a', 'mh+1'),
      def('b', 'a*2')
    ]);

    expect(known).toEqual({ mh: 5 });
    expect(funcs).toEqual(['max']);

    expect(
      dependentsOf(defs, 'mh', funcs)
    ).toEqual(['a', 'b']);
  });

  it('S6-38 שמות מיוחדים של אובייקטים', () => {
    const result = success(
      resolveGraph(
        [
          def('__proto__', '5'),
          def('constructor', '__proto__+1'),
          def('toString', 'constructor+1')
        ],
        {},
        evaluate,
        []
      )
    );

    expect(result.values['__proto__']).toBe(5);
    expect(result.values['constructor']).toBe(6);
    expect(result.values['toString']).toBe(7);

    expect(
      Object.getPrototypeOf(result.values)
    ).toBe(Object.prototype);

    expect(
      Object.prototype.hasOwnProperty.call(
        result.deps,
        '__proto__'
      )
    ).toBe(true);
  });

  it('S6-39 תכונה בירושה אינה ערך ידוע', () => {
    failure(
      resolveGraph(
        [def('a', 'toString+1')],
        {},
        evaluate,
        []
      ),
      'EXG-UNDEF',
      'toString'
    );
  });

  it('S6-40 גרף שגוי אינו מפעיל את המחשבון', () => {
    let calls = 0;

    const counted: EvalFn = () => {
      calls++;
      return 1;
    };

    failure(
      resolveGraph(
        [
          def('valid', '5'),
          def('a', 'b'),
          def('b', 'a')
        ],
        {},
        counted,
        []
      ),
      'EXG-CYCLE'
    );

    expect(calls).toBe(0);

    failure(
      resolveGraph(
        [def('valid', '5'), def('a', 'missing')],
        {},
        counted,
        []
      ),
      'EXG-UNDEF'
    );

    expect(calls).toBe(0);
  });

  it('S6-41 שרשרת 2000 הגדרות ללא רקורסיה', () => {
    const n = 2000;

    const defs = Array.from(
      { length: n },
      (_, i) =>
        def(
          `v${i}`,
          i === n - 1 ? '1' : `v${i + 1}+1`
        )
    );

    const start = Date.now();

    const result = success(
      resolveGraph(defs, {}, evaluate, [])
    );

    const elapsed = Date.now() - start;

    expect(result.order).toHaveLength(n);
    expect(result.order[0]).toBe('v1999');
    expect(result.order[n - 1]).toBe('v0');
    expect(result.values.v0).toBe(n);
    expect(result.values.v1999).toBe(1);
    expect(elapsed).toBeLessThan(1000);
  });

  it('S6-42 מעגל גדול של 2000 הגדרות', () => {
    const n = 2000;

    const defs = Array.from(
      { length: n },
      (_, i) =>
        def(`v${i}`, `v${(i + 1) % n}`)
    );

    const start = Date.now();

    const text = failure(
      resolveGraph(defs, {}, evaluate, []),
      'EXG-CYCLE'
    );

    const elapsed = Date.now() - start;

    const expected = [
      ...Array.from({ length: n }, (_, i) => `v${i}`),
      'v0'
    ].join(' → ');

    expect(text).toBe(`תלות מעגלית: ${expected}`);
    expect(elapsed).toBeLessThan(1000);
  });

  it('S6-43 מעגל קטן בתוך גרף גדול', () => {
    const defs = Array.from(
      { length: 2000 },
      (_, i) => def(`v${i}`, '1')
    );

    defs[0] = def('v0', 'v1500');
    defs[1500] = def('v1500', 'v1501');
    defs[1501] = def('v1501', 'v1500');

    failure(
      resolveGraph(defs, {}, evaluate, []),
      'EXG-CYCLE',
      'v1500 → v1501 → v1500'
    );
  });

  it('S6-44 איתור 1999 תלויות עקיפות', () => {
    const n = 2000;

    const defs = Array.from(
      { length: n },
      (_, i) =>
        def(
          `v${i}`,
          i === 0 ? '1' : `v${i - 1}+1`
        )
    );

    const start = Date.now();

    const result = dependentsOf(defs, 'v0', []);

    const elapsed = Date.now() - start;

    expect(result).toHaveLength(n - 1);
    expect(result).not.toContain('v0');
    expect(result).toContain('v1999');
    expect(result).toEqual([...result].sort());
    expect(elapsed).toBeLessThan(1000);
  });

  it('S6-45 מיון יציב של 2000 הגדרות עצמאיות', () => {
    const defs = Array.from(
      { length: 2000 },
      (_, i) => def(`v${i}`, `${i}`)
    );

    const result = success(
      resolveGraph(defs, {}, evaluate, [])
    );

    expect(result.order).toEqual(
      defs.map(item => item.name)
    );
  });

  it('S6-46 תוצאה דטרמיניסטית בהרצות חוזרות', () => {
    const defs = [
      def('a', 'c+b'),
      def('b', '2'),
      def('c', '3')
    ];

    const first = resolveGraph(defs, {}, evaluate, []);
    const second = resolveGraph(defs, {}, evaluate, []);

    expect(first).toEqual(second);
  });

  it('S6-47 שגיאת תחביר מועברת מהמחשבון', () => {
    failure(
      resolveGraph(
        [def('a', '(1+2')],
        {},
        evaluate,
        []
      ),
      'EXG-EVAL',
      'חסר סוגר סוגר'
    );
  });

  it('S6-48 פונקציית חישוב חיצונית ותלויותיה', () => {
    const external: EvalFn = (src, vars) => {
      if (src === 'max(x,y)') {
        return Math.max(vars.x, vars.y);
      }

      return evaluate(src, vars);
    };

    const result = success(
      resolveGraph(
        [
          def('a', 'max(x,y)'),
          def('b', 'a+1')
        ],
        { x: 10, y: 20 },
        external,
        ['max']
      )
    );

    expect(result.order).toEqual(['a', 'b']);
    expect(result.values).toEqual({ a: 20, b: 21 });
    expect(result.deps).toEqual({
      a: ['x', 'y'],
      b: ['a']
    });
  });

  it('S6-49 עצירת חישוב לאחר כישלון הגדרה', () => {
    const calls: string[] = [];

    const counted: EvalFn = (src, vars) => {
      calls.push(src);
      return evaluate(src, vars);
    };

    failure(
      resolveGraph(
        [
          def('a', '1'),
          def('b', '1/0'),
          def('c', 'b+1')
        ],
        {},
        counted,
        []
      ),
      'EXG-EVAL',
      'b'
    );

    expect(calls).toEqual(['1', '1/0']);
  });

  it('S6-50 הבחנה בין אותיות גדולות וקטנות', () => {
    const result = success(
      resolveGraph(
        [def('a', 'A+1')],
        { A: 10 },
        evaluate,
        []
      )
    );

    expect(result.values).toEqual({ a: 11 });
    expect(result.deps).toEqual({ a: ['A'] });
  });
});
