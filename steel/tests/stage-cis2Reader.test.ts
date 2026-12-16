
import { describe, expect, it } from 'vitest';

import {
  parseP21,
  typeCounts,
  sectionProfiles,
  cartesianPoints,
} from '../src/connector/stages/cis2Reader';

import type {
  P21File,
  P21Value,
} from '../src/connector/stages/cis2Reader';

import type { Result } from '../src/connector/kernel';

const SAMPLE = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('test'),'2;1');
FILE_NAME('a.stp','2003-02-11T13:21:32-06:00',('J'),(''),'pp','sys','');
FILE_SCHEMA(('STRUCTURAL_FRAME_SCHEMA'));
ENDSEC;
DATA;
#1=CARTESIAN_POINT('p1',(0.,0.,1.5E+2));
#2=CARTESIAN_POINT('it''s',(1,2,3));
/* c */ #3=SECTION_PROFILE_I_TYPE(0,'W12x26',$,.T.,#1,*,LENGTH_MEASURE(3.5));
#4=(
  GEOMETRIC_REPRESENTATION_CONTEXT(3)
  REPRESENTATION_CONTEXT('Line points','Cartesian points')
);
#5=ITEM('long
 name');
ENDSEC;
END-ISO-10303-21;`;

function wrap(
  data: string,
  header = '',
): string {
  return [
    'ISO-10303-21;',
    'HEADER;',
    header,
    'ENDSEC;',
    'DATA;',
    data,
    'ENDSEC;',
    'END-ISO-10303-21;',
  ].join('\n');
}

function unwrap(result: Result<P21File>): P21File {
  expect(result.ok).toBe(true);

  if (!result.ok) {
    throw new Error(
      result.errors.map((error) => error.text).join('\n'),
    );
  }

  expect(result.warnings).toEqual([]);

  return result.value;
}

function expectError(
  input: string,
  code: string,
  line?: number,
): void {
  const result = parseP21(input);

  expect(result.ok).toBe(false);

  if (result.ok) {
    throw new Error('צפויה שגיאה');
  }

  expect(result.errors[0].code).toBe(code);

  if (code === 'S14-SYNTAX') {
    expect(result.errors[0].text).toMatch(
      /שורה \d+/,
    );
  }

  if (line !== undefined) {
    expect(result.errors[0].text).toMatch(
      new RegExp(`שורה ${line}(?!\\d)`),
    );
  }
}

describe('S14 — cis2Reader', () => {
  it('S14-01: כותרת וסדר יישויות בדוגמת החוזה', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(file.header.map((p) => p.type)).toEqual([
      'FILE_DESCRIPTION',
      'FILE_NAME',
      'FILE_SCHEMA',
    ]);

    expect(file.header[2].args).toEqual([
      ['STRUCTURAL_FRAME_SCHEMA'],
    ]);

    expect(file.entities).toHaveLength(5);

    expect(file.entities.map((e) => e.id)).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });

  it('S14-02: מספרים ומחרוזות בדוגמת החוזה', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(file.entities[0]).toEqual({
      id: 1,
      parts: [
        {
          type: 'CARTESIAN_POINT',
          args: ['p1', [0, 0, 150]],
        },
      ],
    });

    expect(file.entities[1].parts[0].args).toEqual([
      "it's",
      [1, 2, 3],
    ]);
  });

  it('S14-03: כל סוגי הערכים בדוגמת החוזה', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(file.entities[2].parts[0]).toEqual({
      type: 'SECTION_PROFILE_I_TYPE',
      args: [
        0,
        'W12x26',
        null,
        { enum: 'T' },
        { ref: 1 },
        { derived: true },
        {
          type: 'LENGTH_MEASURE',
          args: [3.5],
        },
      ],
    });
  });

  it('S14-04: יישות מורכבת בדוגמת החוזה', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(file.entities[3]).toEqual({
      id: 4,
      parts: [
        {
          type: 'GEOMETRIC_REPRESENTATION_CONTEXT',
          args: [3],
        },
        {
          type: 'REPRESENTATION_CONTEXT',
          args: ['Line points', 'Cartesian points'],
        },
      ],
    });
  });

  it('S14-05: מחיקת מעבר שורה במחרוזת', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(file.entities[4].parts[0].args).toEqual([
      'long name',
    ]);
  });

  it('S14-06: ספירת סוגים כולל חלקי יישות מורכבת', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(typeCounts(file)).toEqual({
      CARTESIAN_POINT: 2,
      SECTION_PROFILE_I_TYPE: 1,
      GEOMETRIC_REPRESENTATION_CONTEXT: 1,
      REPRESENTATION_CONTEXT: 1,
      ITEM: 1,
    });
  });

  it('S14-07: חילוץ פרופילים בדוגמת החוזה', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(sectionProfiles(file)).toEqual([
      {
        id: 3,
        type: 'SECTION_PROFILE_I_TYPE',
        name: 'W12x26',
      },
    ]);
  });

  it('S14-08: חילוץ נקודות בדוגמת החוזה', () => {
    const file = unwrap(parseP21(SAMPLE));

    expect(cartesianPoints(file)).toEqual(
      new Map([
        [1, [0, 0, 150]],
        [2, [1, 2, 3]],
      ]),
    );
  });

  it('S14-09: קלט ריק או פורמט אחר', () => {
    for (const input of [
      '',
      ' \r\n\t ',
      '/* comment */',
      'NOT STEP',
      '<xml/>',
      'HEADER;',
      '"binary"',
    ]) {
      expectError(input, 'S14-HEADER');
    }
  });

  it('S14-10: סמני מעטפת חסרים', () => {
    for (const marker of [
      'ISO-10303-21;',
      'HEADER;',
      'DATA;',
      'END-ISO-10303-21;',
    ]) {
      expectError(
        SAMPLE.replace(marker, ''),
        'S14-HEADER',
      );
    }
  });

  it('S14-11: סוגריים לא מאוזנים', () => {
    expectError(
      wrap('#1=A((1,2);'),
      'S14-SYNTAX',
    );

    expectError(
      wrap('#1=A(1,2));'),
      'S14-SYNTAX',
    );
  });

  it('S14-12: שם ללא ארגומנטים בתוך ערך', () => {
    expectError(
      wrap('#1=A(INVALID);'),
      'S14-SYNTAX',
    );
  });

  it('S14-13: מחרוזת שאינה סגורה', () => {
    expectError(
      wrap("#1=A('unterminated);"),
      'S14-SYNTAX',
    );
  });

  it('S14-14: נקודה ופסיק חסרה', () => {
    expectError(
      wrap('#1=A(1)'),
      'S14-SYNTAX',
      7,
    );
  });

  it('S14-15: הערה שאינה סגורה', () => {
    expectError(
      wrap('#1=A(1); /* unterminated'),
      'S14-SYNTAX',
    );

    expectError(
      '/* unterminated',
      'S14-SYNTAX',
      1,
    );
  });

  it('S14-16: ערך בינארי אינו נתמך', () => {
    expectError(
      wrap('#1=A("ABC");'),
      'S14-SYNTAX',
      6,
    );
  });

  it('S14-17: מזהי יישויות כפולים', () => {
    expectError(
      wrap('#1=A();\n#1=B();'),
      'S14-DUPID',
      7,
    );

    expectError(
      wrap('#1=A();\n#01=B();'),
      'S14-DUPID',
    );
  });

  it('S14-18: הפניה חסרה בכל עומק', () => {
    for (const data of [
      '#1=A(#9);',
      '#1=A(((#9)));',
      '#1=A(TYPED(#9));',
      '#1=(A() B(TYPED((#9))));',
    ]) {
      expectError(
        wrap(data),
        'S14-REF',
      );
    }

    expectError(
      wrap('#1=A();', 'ITEM(#9);'),
      'S14-REF',
    );
  });

  it('S14-19: הפניות קדימה ואחורה והפניה עצמית', () => {
    const file = unwrap(
      parseP21(
        wrap(
          '#1=A(#2,#1);\n#2=B(#1);',
        ),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      { ref: 2 },
      { ref: 1 },
    ]);

    expect(file.entities[1].parts[0].args).toEqual([
      { ref: 1 },
    ]);
  });

  it('S14-20: צורות מספריות תקינות', () => {
    const file = unwrap(
      parseP21(
        wrap(
          '#1=A(1.,.5,-.5,+3,-3,1.5E+2,2e-2,1.E3,0);',
        ),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      1,
      0.5,
      -0.5,
      3,
      -3,
      150,
      0.02,
      1000,
      0,
    ]);
  });

  it('S14-21: מספרים בלתי תקינים ולא סופיים', () => {
    for (const value of [
      '1.2.3',
      '--1',
      '++1',
      '1E',
      '1E+',
      '1E999',
      '-1E999',
      'NaN',
      'Infinity',
      '-Infinity',
      '1abc',
      '0x12',
      '.',
      '+',
    ]) {
      expectError(
        wrap(`#1=A(${value});`),
        'S14-SYNTAX',
      );
    }
  });

  it('S14-22: רווחים והערות בין אסימונים', () => {
    const input = `
      /* leading */
      ISO-10303-21 /* a */ ;
      HEADER /* b */ ;
      FILE_SCHEMA /* c */ ( ('SCHEMA') ) ;
      ENDSEC ;
      DATA ;
      #1 /* d */ = /* e */ item (
        1 /* f */ ,
        ( /* g */ 2 , 3 ) ,
        $
      ) ;
      ENDSEC ;
      END-ISO-10303-21 ;
      /* trailing */
    `;

    const file = unwrap(parseP21(input));

    expect(file.entities).toEqual([
      {
        id: 1,
        parts: [
          {
            type: 'ITEM',
            args: [1, [2, 3], null],
          },
        ],
      },
    ]);
  });

  it('S14-23: הערות וסימני תחביר בתוך מחרוזת', () => {
    const file = unwrap(
      parseP21(
        wrap(
          "#1=A('/* text */ ; #99 ( ) $ *');",
        ),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      '/* text */ ; #99 ( ) $ *',
    ]);
  });

  it('S14-24: מחיקת CR ו-LF ושמירת יתר התווים', () => {
    const file = unwrap(
      parseP21(
        wrap("#1=A('ab\r\ncd\ref\ngh\t ij');"),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      'abcdefgh\t ij',
    ]);
  });

  it('S14-25: רצפי בריחה נשמרים ללא פענוח', () => {
    // תוקן בקליטה: String.raw שמסתיים ב-\ אינו JS חוקי; אותו ערך כמחרוזת רגילה
    const value = '\\X\\41\\S\\D\\X2\\0041\\X0\\';

    const file = unwrap(
      parseP21(
        wrap(`#1=A('${value}');`),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      value,
    ]);
  });

  it('S14-26: רשימות ריקות וערכים טיפוסיים מקוננים', () => {
    const file = unwrap(
      parseP21(
        wrap('#1=A((),B(),C(D((1,2),$)),.f.);'),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      [],
      { type: 'B', args: [] },
      {
        type: 'C',
        args: [
          {
            type: 'D',
            args: [[1, 2], null],
          },
        ],
      },
      { enum: 'F' },
    ]);
  });

  it('S14-27: המרת שמות סוג לאותיות גדולות', () => {
    const file = unwrap(
      parseP21(
        wrap(
          '#1=cartesian_point(\'p\',(1,2,3));\n' +
          '#2=some_type(inner_type(.true.));',
        ),
      ),
    );

    expect(file.entities[0].parts[0].type).toBe(
      'CARTESIAN_POINT',
    );

    expect(file.entities[1].parts[0]).toEqual({
      type: 'SOME_TYPE',
      args: [
        {
          type: 'INNER_TYPE',
          args: [{ enum: 'TRUE' }],
        },
      ],
    });
  });

  it('S14-28: מיון פרופילים ודילוג על יישויות מורכבות', () => {
    const file = unwrap(
      parseP21(
        wrap(`
          #20=SECTION_PROFILE_I_TYPE(0,'IPE200');
          #3=SECTION_PROFILE_RECTANGULAR(0,'RHS80');
          #8=SECTION_PROFILE_OTHER(0,$);
          #9=SECTION_PROFILE_OTHER(0,123);
          #7=(SECTION_PROFILE_I_TYPE(0,'skip') A());
          #1=SECTION_PROFILE(0,'skip');
          #6=SECTION_PROFILE_OTHER();
        `),
      ),
    );

    expect(sectionProfiles(file)).toEqual([
      {
        id: 3,
        type: 'SECTION_PROFILE_RECTANGULAR',
        name: 'RHS80',
      },
      {
        id: 6,
        type: 'SECTION_PROFILE_OTHER',
        name: '',
      },
      {
        id: 8,
        type: 'SECTION_PROFILE_OTHER',
        name: '',
      },
      {
        id: 9,
        type: 'SECTION_PROFILE_OTHER',
        name: '',
      },
      {
        id: 20,
        type: 'SECTION_PROFILE_I_TYPE',
        name: 'IPE200',
      },
    ]);
  });

  it('S14-29: נקודות דו-ממדיות ותלת-ממדיות בלבד', () => {
    const file = unwrap(
      parseP21(
        wrap(`
          #1=CARTESIAN_POINT('a',(1,2));
          #2=CARTESIAN_POINT('b',(3,4,5));
          #3=CARTESIAN_POINT('c',(1));
          #4=CARTESIAN_POINT('d',(1,2,3,4));
          #5=CARTESIAN_POINT('e',(1,'2',3));
          #6=CARTESIAN_POINT('f',(1,$,3));
          #7=CARTESIAN_POINT('g',(1,#1,3));
          #8=CARTESIAN_POINT('h',1);
          #9=CARTESIAN_POINT();
          #10=(CARTESIAN_POINT('i',(1,2,3)) A());
          #11=CARTESIAN_POINT('j',((1),2,3));
          #12=CARTESIAN_POINT('k',(1,2,.T.));
        `),
      ),
    );

    expect(cartesianPoints(file)).toEqual(
      new Map([
        [1, [1, 2, 0]],
        [2, [3, 4, 5]],
      ]),
    );
  });

  it('S14-30: ספירת חלקים חוזרים ללא כותרת', () => {
    const file = unwrap(
      parseP21(
        wrap(
          '#1=A();\n#2=(A() B() A());',
          'A();',
        ),
      ),
    );

    expect(typeCounts(file)).toEqual({
      A: 3,
      B: 1,
    });
  });

  it('S14-31: תחביר פסיקים בלתי תקין', () => {
    for (const data of [
      '#1=A(,1);',
      '#1=A(1,);',
      '#1=A(1,,2);',
      '#1=A(1 2);',
      '#1=A((,));',
      '#1=A(B(1,));',
      '#1=(A(),B());',
      '#1=();',
    ]) {
      expectError(
        wrap(data),
        'S14-SYNTAX',
      );
    }
  });

  it('S14-32: מספרי שורות עם LF ו-CRLF', () => {
    for (const newline of ['\n', '\r\n', '\r']) {
      const input = [
        'ISO-10303-21;',
        'HEADER;',
        'ENDSEC;',
        'DATA;',
        '/* comment',
        'continued */',
        '#1=A(1,',
        '@);',
        'ENDSEC;',
        'END-ISO-10303-21;',
      ].join(newline);

      expectError(
        input,
        'S14-SYNTAX',
        8,
      );
    }
  });

  it('S14-33: מספר שורה לאחר מחרוזת מרובת שורות', () => {
    expectError(
      wrap("#1=A('a\r\nb',@);"),
      'S14-SYNTAX',
      7,
    );
  });

  it('S14-34: קינון רשימות בעומק 1000', () => {
    const depth = 1000;

    const input = wrap(
      '#1=A(' +
        '('.repeat(depth) +
        '42' +
        ')'.repeat(depth) +
        ');',
    );

    const file = unwrap(parseP21(input));

    let value: P21Value =
      file.entities[0].parts[0].args[0];

    for (let i = 0; i < depth; i++) {
      expect(Array.isArray(value)).toBe(true);

      if (!Array.isArray(value)) {
        throw new Error('מבנה קינון שגוי');
      }

      expect(value.length).toBe(1);
      value = value[0];
    }

    expect(value).toBe(42);
  });

  it('S14-35: גבול קינון 2000', () => {
    const nested = (depth: number): string =>
      wrap(
        '#1=A(' +
          '('.repeat(depth) +
          '1' +
          ')'.repeat(depth) +
          ');',
      );

    expect(parseP21(nested(2000)).ok).toBe(true);

    expectError(
      nested(2001),
      'S14-SYNTAX',
    );
  });

  it('S14-36: קינון ערכים טיפוסיים ללא רקורסיה', () => {
    const depth = 1000;

    const file = unwrap(
      parseP21(
        wrap(
          '#1=A(' +
            'T('.repeat(depth) +
            '#1' +
            ')'.repeat(depth) +
            ');',
        ),
      ),
    );

    let value: P21Value =
      file.entities[0].parts[0].args[0];

    for (let i = 0; i < depth; i++) {
      if (
        value === null ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        !('type' in value)
      ) {
        throw new Error('ערך טיפוסי חסר');
      }

      expect(value.type).toBe('T');
      value = value.args[0];
    }

    expect(value).toEqual({ ref: 1 });
  });

  it('S14-37: הפניה חסרה בעומק 1000', () => {
    expectError(
      wrap(
        '#1=A(' +
          '('.repeat(1000) +
          '#999' +
          ')'.repeat(1000) +
          ');',
      ),
      'S14-REF',
    );
  });

  it('S14-38: קדימות תחביר על כפילות והפניות', () => {
    expectError(
      wrap(`
        #1=A(#999);
        #1=B();
        #2=C(1,);
      `),
      'S14-SYNTAX',
    );
  });

  it('S14-39: קדימות כפילות על הפניה חסרה', () => {
    expectError(
      wrap('#1=A(#999);\n#1=B();'),
      'S14-DUPID',
    );
  });

  it('S14-40: קובץ תקין ללא יישויות', () => {
    const file = unwrap(parseP21(wrap('')));

    expect(file).toEqual({
      header: [],
      entities: [],
    });

    expect(typeCounts(file)).toEqual({});
    expect(sectionProfiles(file)).toEqual([]);
    expect(cartesianPoints(file).size).toBe(0);
  });

  it('S14-41: מחרוזת ריקה וגרש בודד', () => {
    const file = unwrap(
      parseP21(
        wrap("#1=A('', '''', 'a''b');"),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      '',
      "'",
      "a'b",
    ]);
  });

  it('S14-42: תוכן בלתי חוקי אחרי סוף הקובץ', () => {
    expectError(
      wrap('#1=A();') + '\n#2=B();',
      'S14-SYNTAX',
    );
  });

  it('S14-43: מזהים שאינם מספרים שלמים בטוחים', () => {
    for (const data of [
      '#9007199254740992=A();',
      '#-1=A();',
      '#1.5=A();',
      '#1=A(#9007199254740992);',
    ]) {
      expectError(
        wrap(data),
        'S14-SYNTAX',
      );
    }
  });

  it('S14-44: מחרוזת ארוכה שנשברה באמצע', () => {
    const expected = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(
      1000,
    );

    const chunks = expected.match(/.{1,73}/g) ?? [];

    const file = unwrap(
      parseP21(
        wrap(
          `#1=A('${chunks.join('\r\n')}');`,
        ),
      ),
    );

    expect(file.entities[0].parts[0].args[0]).toBe(
      expected,
    );
  });

  it('S14-45: דטרמיניזם ופלט עצמאי', () => {
    const first = unwrap(parseP21(SAMPLE));
    const second = unwrap(parseP21(SAMPLE));

    expect(first).toEqual(second);
    expect(first).not.toBe(second);

    expect(first.entities).not.toBe(
      second.entities,
    );

    first.entities[0].parts[0].args[0] = 'changed';

    expect(second.entities[0].parts[0].args[0]).toBe(
      'p1',
    );
  });

  it('S14-46: שאילתות אינן משנות את הקלט', () => {
    const file = unwrap(parseP21(SAMPLE));
    const before = JSON.stringify(file);

    const counts = typeCounts(file);
    const profiles = sectionProfiles(file);
    const points = cartesianPoints(file);

    counts.CARTESIAN_POINT = 999;
    profiles[0].name = 'changed';

    const point = points.get(1);

    if (point !== undefined) {
      point[0] = 999;
    }

    expect(JSON.stringify(file)).toBe(before);

    expect(typeCounts(file).CARTESIAN_POINT).toBe(2);
    expect(sectionProfiles(file)[0].name).toBe('W12x26');
    expect(cartesianPoints(file).get(1)).toEqual([
      0, 0, 150,
    ]);
  });

  it('S14-47: 2000 יישויות בפחות משנייה', () => {
    const data = Array.from(
      { length: 2000 },
      (_, i) =>
        `#${i + 1}=CARTESIAN_POINT('P',(1,2,3));`,
    ).join('\n');

    const input = wrap(data);

    const start = performance.now();
    const result = parseP21(input);
    const elapsed = performance.now() - start;

    const file = unwrap(result);

    expect(file.entities).toHaveLength(2000);
    expect(elapsed).toBeLessThan(1000);
  });

  it('S14-48: 60000 יישויות בכ-5MB בפחות מ-3 שניות', () => {
    const count = 60000;

    const label = 'P'.repeat(38);

    const data = Array.from(
      { length: count },
      (_, i) =>
        `#${i + 1}=CARTESIAN_POINT('${label}',(${i},2.5,3.5));`,
    ).join('\n');

    const input = wrap(data);

    const start = performance.now();
    const result = parseP21(input);
    const elapsed = performance.now() - start;

    const file = unwrap(result);

    expect(file.entities).toHaveLength(count);

    expect(typeCounts(file)).toEqual({
      CARTESIAN_POINT: count,
    });

    expect(file.entities[0].id).toBe(1);
    expect(file.entities[count - 1].id).toBe(count);

    expect(elapsed).toBeLessThan(3000);
  }, 10000);

  it('S14-49: שרשרת הפניות ארוכה ללא מעקב רקורסיבי', () => {
    const count = 10000;

    const data = Array.from(
      { length: count },
      (_, i) =>
        `#${i + 1}=A(#${i + 2 <= count ? i + 2 : 1});`,
    ).join('\n');

    const file = unwrap(parseP21(wrap(data)));

    expect(file.entities).toHaveLength(count);
    expect(typeCounts(file)).toEqual({ A: count });
  });

  it('S14-50: הערות ורווחים לאחר סמן הסיום', () => {
    const file = unwrap(
      parseP21(
        wrap('#1=A();') +
          '\r\n /* final comment */ \t\n',
      ),
    );

    expect(file.entities).toHaveLength(1);
  });

  it('S14-51: סמן סיום בתוך מחרוזת אינו מסיים קובץ', () => {
    const file = unwrap(
      parseP21(
        wrap(
          "#1=A('ENDSEC; END-ISO-10303-21;');",
        ),
      ),
    );

    expect(file.entities[0].parts[0].args).toEqual([
      'ENDSEC; END-ISO-10303-21;',
    ]);
  });

  it('S14-52: שמות סוג שאינם מתנגשים בתכונות אובייקט', () => {
    const file = unwrap(
      parseP21(
        wrap('#1=CONSTRUCTOR();\n#2=__PROTO__();'),
      ),
    );

    const counts = typeCounts(file);

    expect(counts.CONSTRUCTOR).toBe(1);
    expect(counts.__PROTO__).toBe(1);

    expect(Object.keys(counts)).toEqual([
      'CONSTRUCTOR',
      '__PROTO__',
    ]);
  });

  it('S14-53: מספרים לא סופיים במבנה נקודות חיצוני', () => {
    const file: P21File = {
      header: [],
      entities: [
        {
          id: 1,
          parts: [
            {
              type: 'CARTESIAN_POINT',
              args: ['a', [Infinity, 0, 0]],
            },
          ],
        },
        {
          id: 2,
          parts: [
            {
              type: 'CARTESIAN_POINT',
              args: ['b', [0, NaN]],
            },
          ],
        },
      ],
    };

    expect(cartesianPoints(file).size).toBe(0);
  });
});
