import { describe, expect, it } from 'vitest';
import type { Result } from '../src/connector/kernel';
import {
  CURRENT_FORMAT, canonicalJson, migrateTemplate, templateHash,
  validateLibrary, validateTemplate,
} from '../src/connector/stages/templateSchema';
import type { ConnectorTemplate } from '../src/connector/stages/templateSchema';

const M = (): ConnectorTemplate => ({
  schema: 'kayan-connector', format: 1,
  detail: {
    id: 't1',
    name: 'Test',
    vars: [{ name: 'a', expr: '10' }],
    ops: [{ k: 'cut', id: 'c1' }]
  },
});

const L = (items: unknown[]) => ({
  schema: 'kayan-connector-library',
  format: 1,
  items
});

function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.errors.map(m => m.text).join('; '));
  return r.value;
}

function errors<T>(r: Result<T>) {
  if (r.ok) throw new Error('נדרשה שגיאה');
  return r.errors;
}

const codes = <T>(r: Result<T>): string[] => errors(r).map(m => m.code);

describe('S9 templateSchema', () => {

  it('S9-01 JSON קנוני מדויק', () => {
    expect(CURRENT_FORMAT).toBe(1);
    expect(value(canonicalJson(M()))).toBe(
      '{"detail":{"id":"t1","name":"Test","ops":[{"id":"c1","k":"cut"}],"vars":[{"expr":"10","name":"a"}]},"format":1,"schema":"kayan-connector"}'
    );
  });

  it('S9-02 חתימה מדויקת וסדר מפתחות', () => {
    const t = {
      detail: {
        ops: [{ id: 'c1', k: 'cut' }],
        vars: [{ expr: '10', name: 'a' }],
        name: 'Test',
        id: 't1'
      },
      format: 1,
      schema: 'kayan-connector'
    } as const;

    expect(value(templateHash(M()))).toBe('f0938714');
    expect(value(templateHash(value(validateTemplate(t))))).toBe('f0938714');

    expect(value(templateHash(value(validateTemplate({
      ...M(),
      detail: { ...M().detail, name: 'Changed' }
    }))))).not.toBe('f0938714');
  });

  it('S9-03 תבנית תקינה', () => {
    expect(validateTemplate(M())).toEqual({
      ok: true,
      value: M(),
      warnings: []
    });
  });

  it('S9-04 מיגרציה ישנה ומודרנית', () => {
    expect(value(templateHash(value(migrateTemplate(M().detail))))).toBe('f0938714');
    expect(value(templateHash(value(migrateTemplate(M()))))).toBe('f0938714');
    expect(codes(migrateTemplate({ ...M(), format: 2 }))).toContain('TPL-FUTURE');
  });

  it('S9-05 שגיאות מעטפת ושדות', () => {
    expect(codes(validateTemplate(null))).toContain('TPL-TYPE');
    expect(codes(validateTemplate([]))).toContain('TPL-TYPE');

    expect(codes(validateTemplate({
      ...M(),
      schema: 'other',
      format: 2,
      detail: {
        ...M().detail,
        id: '',
        name: 7,
        vars: {},
        ops: []
      }
    }))).toEqual(expect.arrayContaining([
      'TPL-SCHEMA',
      'TPL-FORMAT',
      'TPL-ID',
      'TPL-NAME',
      'TPL-VARS',
      'TPL-OPS'
    ]));

    expect(codes(validateTemplate({
      ...M(), detail: null
    }))).toContain('TPL-DETAIL');
  });

  it('S9-06 איסוף שגיאות משתנים ונתיבים', () => {
    const r = validateTemplate({
      ...M(),
      detail: {
        ...M().detail,
        vars: [
          { name: 'a', expr: '1' },
          { name: 'a', expr: 3 },
          { name: 'a.b', expr: 'x' },
          { name: '2a', expr: '' },
          null,
        ]
      }
    });

    expect(errors(r)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'TPL-VAR-DUP',
        text: expect.stringContaining('detail.vars[1].name')
      }),
      expect.objectContaining({
        code: 'TPL-VAR-EXPR',
        text: expect.stringContaining('detail.vars[1].expr')
      }),
      expect.objectContaining({
        code: 'TPL-VAR-NAME',
        text: expect.stringContaining('detail.vars[2].name')
      }),
    ]));

    expect(codes(r).filter(c => c === 'TPL-VAR-NAME')).toHaveLength(3);
  });

  it('S9-07 איסוף שגיאות פרמטרים', () => {
    const r = validateTemplate({
      ...M(),
      detail: {
        ...M().detail,
        params: [
          { name: 'absent', label: 'x', kind: 'text' },
          { name: 'a', label: 'a', kind: 'number', min: 20, max: 10 },
          { name: 'a', label: 'a', kind: 'select', options: [] },
        ]
      }
    });

    expect(codes(r)).toEqual(expect.arrayContaining([
      'TPL-PARAM-NOVAR',
      'TPL-PARAM-KIND',
      'TPL-PARAM-RANGE',
      'TPL-PARAM-OPTIONS',
      'TPL-PARAM-DUP',
    ]));
  });

  it('S9-08 איסוף שגיאות פעולות', () => {
    const r = validateTemplate({
      ...M(),
      detail: {
        ...M().detail,
        ops: [
          { k: 'cut', id: 'x' },
          { k: '', id: 'x' },
          { k: 'weld' },
          null,
        ]
      }
    });

    expect(codes(r)).toEqual(expect.arrayContaining([
      'TPL-OP-K', 'TPL-OP-ID', 'TPL-OP-DUP'
    ]));

    expect(errors(r).some(m => m.text.includes('detail.ops[2].id'))).toBe(true);

    expect(codes(validateTemplate({
      ...M(),
      detail: { ...M().detail, ops: null }
    }))).toContain('TPL-OPS');
  });

  it('S9-09 ספרייה תקינה ומזהה כפול', () => {
    expect(codes(validateLibrary(L([M(), M()])))).toContain('TPL-DUP-ID');

    const t2 = {
      ...M(),
      detail: { ...M().detail, id: 't2' }
    };

    expect(value(validateLibrary(L([M(), t2]))).items).toEqual([M(), t2]);
    expect(value(validateLibrary(L([]))).items).toEqual([]);
  });

  it('S9-10 ספרייה עם מיגרציה ושגיאות ממוספרות', () => {
    const t2 = { ...M().detail, id: 't2', version: 0 };
    const good = validateLibrary(L([M(), t2]));

    expect(value(good).items[1].detail).toEqual(t2);

    if (good.ok)
      expect(good.warnings[0].text).toContain('items[1].detail.version');

    const bad = validateLibrary(L([
      M(),
      { ...t2, ops: [] },
      { ...M(), format: 2 }
    ]));

    expect(errors(bad)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'TPL-OPS',
        text: expect.stringContaining('items[1].detail.ops')
      }),
      expect.objectContaining({
        code: 'TPL-FUTURE',
        text: expect.stringContaining('items[2].format')
      }),
    ]));

    expect(codes(validateLibrary({
      schema: 'bad', format: 0, items: null
    }))).toEqual(expect.arrayContaining([
      'TPL-SCHEMA', 'TPL-FORMAT', 'TPL-ITEMS'
    ]));
  });

  it('S9-11 השמטת undefined ומספרים לא סופיים', () => {
    const x = { b: 1, a: [2, { d: 1, c: undefined }] };

    expect(value(canonicalJson(x))).toBe('{"a":[2,{"d":1}],"b":1}');
    expect(codes(canonicalJson({ ...x, e: NaN }))).toContain('EXT-NUM');
    expect(codes(canonicalJson([Infinity, -Infinity]))).toEqual(['EXT-NUM', 'EXT-NUM']);
    expect(value(canonicalJson([undefined, null, -0]))).toBe('[null,null,0]');
  });

  it('S9-12 מחזורים לעומת הפניות משותפות', () => {
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;

    expect(codes(canonicalJson(cycle))).toContain('EXT-CYCLE');

    expect(codes(validateTemplate({
      ...M(),
      detail: { ...M().detail, extra: cycle }
    }))).toContain('EXT-CYCLE');

    const shared = { x: 1 };

    expect(value(canonicalJson([shared, shared]))).toBe('[{"x":1},{"x":1}]');
  });

  it('S9-13 שימור שדות זרים והעתקה עמוקה ללא שינוי מקור', () => {
    const input = {
      ...M(),
      detail: {
        ...M().detail,
        unknown: { x: [1, 2] },
        ops: [{
          k: 'future-op',
          id: 'x',
          data: { x: 7 }
        }]
      }
    };

    const before = value(canonicalJson(input));

    Object.freeze(input.detail.unknown.x);
    Object.freeze(input.detail.unknown);
    Object.freeze(input.detail.ops[0].data);
    Object.freeze(input.detail);

    for (const output of [
      value(validateTemplate(input)),
      value(migrateTemplate(input.detail))
    ]) {
      expect(output.detail.unknown).toEqual(input.detail.unknown);
      expect(output.detail.unknown).not.toBe(input.detail.unknown);

      const extra = output.detail.unknown as { x: number[] };
      extra.x[0] = 99;

      expect(output.detail.ops[0].data).not.toBe(input.detail.ops[0].data);
    }

    expect(value(canonicalJson(input))).toBe(before);
  });

  it('S9-14 גרסת פרט נותנת אזהרה בלבד', () => {
    for (const version of [0, -1, 1.5, '1', null]) {
      const r = validateTemplate({
        ...M(),
        detail: { ...M().detail, version }
      });

      expect(r.ok).toBe(true);

      if (r.ok) expect(r.warnings).toEqual([
        expect.objectContaining({
          code: 'TPL-VERSION',
          text: expect.stringContaining('detail.version')
        }),
      ]);
    }

    const good = validateTemplate({
      ...M(),
      detail: { ...M().detail, version: 1 }
    });

    if (good.ok) expect(good.warnings).toEqual([]);
    else throw new Error('גרסה תקינה נדחתה');

    expect(codes(validateTemplate({
      ...M(),
      detail: { ...M().detail, version: Infinity }
    }))).toContain('EXT-NUM');
  });

  it('S9-15 עברית וקידוד UTF-8', () => {
    const base = M();

    const t = {
      ...base,
      detail: {
        ...base.detail,
        name: 'בדיקה',
        vars: [{ name: 'רוחב', expr: '10' }]
      }
    };

    expect(value(templateHash(value(validateTemplate(t))))).toBe('7dcd3605');
  });

  it('S9-16 פרמטרים תקינים, וגבולות שווים', () => {
    const t = M();

    t.detail.vars.push(
      { name: 'b', expr: '' },
      { name: '_ג3', expr: '2' }
    );

    t.detail.params = [
      {
        name: 'a',
        label: 'מספר',
        kind: 'number',
        min: 1,
        max: 1,
        unit: 'mm'
      },
      {
        name: 'b',
        label: 'בחירה',
        kind: 'select',
        options: [{ value: 2, label: 'שתיים' }]
      },
      {
        name: '_ג3',
        label: 'מתג',
        kind: 'toggle',
        show: false
      },
    ];

    expect(value(validateTemplate(t))).toEqual(t);

    const bad = {
      ...t,
      detail: {
        ...t.detail,
        params: [{
          name: 'a',
          label: 1,
          kind: 'select',
          options: [{ value: 'x', label: null }]
        }]
      }
    };

    expect(codes(validateTemplate(bad))).toEqual(expect.arrayContaining([
      'TPL-PARAM-LABEL', 'TPL-PARAM-OPTIONS'
    ]));
  });

  it('S9-17 ערכים זרים, מפתחות מספריים ובטיחות JSON', () => {
    expect(value(canonicalJson({ 2: 2, 10: 10 }))).toBe('{"10":10,"2":2}');
    expect(codes(canonicalJson(undefined))).toContain('EXT-TYPE');
    expect(codes(canonicalJson({ x: BigInt(1) }))).toContain('EXT-TYPE');
    expect(codes(canonicalJson({ x: () => 1 }))).toContain('EXT-TYPE');

    const t = M();
    t.detail.extra = NaN;

    expect(codes(templateHash(t))).toContain('EXT-NUM');
    expect(codes(validateTemplate(t))).toContain('EXT-NUM');

    const obj: unknown = JSON.parse('{"__proto__":{"x":1}}');

    expect(value(canonicalJson(obj))).toBe('{"__proto__":{"x":1}}');
  });

  it('S9-18 מערכים ונתוני התאמה ומקור', () => {
    const t = M();

    t.detail.vars = [];
    t.detail.match = {
      member: ['RHS'],
      host: ['IPE'],
      angMin: 0,
      angMax: 90
    };
    t.detail.provenance = { path: '/test', basis: 'sample' };

    expect(value(validateTemplate(t))).toEqual(t);

    const bad = {
      ...t,
      detail: {
        ...t.detail,
        match: { host: [1], angMin: '0' },
        provenance: { commit: 123 }
      }
    };

    expect(codes(validateTemplate(bad))).toEqual(expect.arrayContaining([
      'TPL-MATCH', 'TPL-PROVENANCE'
    ]));

    expect(value(canonicalJson([2, 1]))).not.toBe(value(canonicalJson([1, 2])));
  });

  it('S9-19 ביצועים עם 500 ו-2000 פעולות', () => {
    for (const n of [500, 2000]) {
      const t = M();

      t.detail.ops = Array.from({ length: n }, (_, i) => ({
        k: 'cut',
        id: 'c' + i,
        data: { depth: i }
      }));

      const start = performance.now();
      const copy = value(validateTemplate(t));

      expect(copy.detail.ops).toHaveLength(n);
      expect(value(templateHash(copy))).toMatch(/^[0-9a-f]{8}$/);
      expect(performance.now() - start).toBeLessThan(1000);
    }
  });
});
