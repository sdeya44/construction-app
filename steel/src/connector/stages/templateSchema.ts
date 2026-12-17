// הנחות: נתוני JSON רגילים; undefined במערך הופך ל-null, ובשדה מושמט.
// קודי הדוגמאות גוברים על כלל הקידומת. אין אימות תוכן גיאומטרי או ביטויים.
import { ok, fail } from '../kernel';
import type { Result, Msg } from '../kernel';

export const CURRENT_FORMAT = 1;

export interface TemplateVar { name: string; expr: string; note?: string }
export interface TemplateParam {
  name: string; label: string; kind: 'number' | 'select' | 'toggle';
  unit?: string; min?: number; max?: number;
  options?: { value: number; label: string }[];
  group?: string; show?: boolean; hint?: string;
}
export interface TemplateOp { k: string; id: string; [key: string]: unknown }
export interface TemplateDetail {
  id: string; name: string; note?: string;
  vars: TemplateVar[];
  params?: TemplateParam[];
  ops: TemplateOp[];
  family?: string; category?: string; version?: number;
  match?: { member?: string[]; host?: string[]; angMin?: number; angMax?: number };
  provenance?: { url?: string; path?: string; basis?: string; commit?: string };
  [key: string]: unknown;
}
export interface ConnectorTemplate { schema: 'kayan-connector'; format: 1; detail: TemplateDetail }
export interface ConnectorLibrary { schema: 'kayan-connector-library'; format: 1; items: ConnectorTemplate[] }

type RecordData = Record<string, unknown>;
const record = (v: unknown): v is RecordData =>
  typeof v === 'object' && v !== null && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const nonempty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const identifier = /^[A-Za-z_֐-׿][A-Za-z0-9_֐-׿]*$/;
const child = (p: string, k: string): string => p ? p + '.' + k : k;

const add = (out: Msg[], code: string, p: string, text: string): void => {
  out.push({ code, text: (p || '$') + ': ' + text });
};

function unique(out: Msg[], seen: Set<string>, v: unknown, p: string, code: string): void {
  if (typeof v !== 'string') return;
  if (seen.has(v)) add(out, code, p, 'מזהה או שם כפול');
  seen.add(v);
}

function optionalStrings(out: Msg[], r: RecordData, p: string, keys: string[], code: string): void {
  for (const k of keys)
    if (r[k] !== undefined && typeof r[k] !== 'string')
      add(out, code, child(p, k), 'נדרשת מחרוזת');
}

export function canonicalJson(v: unknown): Result<string> {
  const errors: Msg[] = [];
  const active = new Set<object>();

  function visit(x: unknown, p: string): string {
    if (x === null || x === undefined) return 'null';
    if (typeof x === 'boolean' || typeof x === 'string') return JSON.stringify(x);

    if (typeof x === 'number') {
      if (Number.isFinite(x)) return JSON.stringify(x);
      add(errors, 'EXT-NUM', p, 'מספר לא סופי');
      return 'null';
    }

    if (!Array.isArray(x) && !record(x)) {
      add(errors, 'EXT-TYPE', p, 'ערך אינו נתון JSON נתמך');
      return 'null';
    }

    if (active.has(x)) {
      add(errors, 'EXT-CYCLE', p, 'הפניה מעגלית');
      return 'null';
    }

    active.add(x);
    let result: string;

    if (Array.isArray(x)) {
      const parts: string[] = [];
      for (let i = 0; i < x.length; i++) parts.push(visit(x[i], p + '[' + i + ']'));
      result = '[' + parts.join(',') + ']';
    } else {
      const parts: string[] = [];
      // כתיבה ישירה מבטיחה מיון גם למפתחות שהם מספרים כמחרוזות.
      for (const k of Object.keys(x).sort()) {
        const value = x[k];
        if (value === undefined) continue;
        parts.push(JSON.stringify(k) + ':' + visit(value, child(p, k)));
      }
      result = '{' + parts.join(',') + '}';
    }

    active.delete(x);
    return result;
  }

  if (v === undefined) return fail('EXT-TYPE', '$: אין ערך JSON בשורש');
  const json = visit(v, '');
  return errors.length ? { ok: false, errors } : ok(json);
}

function checkDetail(d: unknown, errors: Msg[], warnings: Msg[]): void {
  if (!record(d)) {
    add(errors, 'TPL-DETAIL', 'detail', 'נדרש אובייקט פרטי מחבר');
    return;
  }

  if (!nonempty(d.id)) add(errors, 'TPL-ID', 'detail.id', 'נדרש מזהה לא ריק');
  if (!nonempty(d.name)) add(errors, 'TPL-NAME', 'detail.name', 'נדרש שם לא ריק');

  optionalStrings(errors, d, 'detail', ['note', 'family', 'category'], 'TPL-DETAIL-FIELD');

  if (d.version !== undefined && (!finite(d.version) || !Number.isInteger(d.version) || d.version <= 0))
    add(warnings, 'TPL-VERSION', 'detail.version', 'רצוי מספר שלם חיובי');

  const vars = new Set<string>();
  const varNames = new Set<string>();

  if (!Array.isArray(d.vars)) add(errors, 'TPL-VARS', 'detail.vars', 'נדרש מערך משתנים');
  else {
    for (let i = 0; i < d.vars.length; i++) {
      const p = 'detail.vars[' + i + ']';
      const v = record(d.vars[i]) ? d.vars[i] as RecordData : {};

      if (typeof v.name !== 'string' || !identifier.test(v.name))
        add(errors, 'TPL-VAR-NAME', p + '.name', 'שם משתנה אינו מזהה חוקי');
      else vars.add(v.name);

      unique(errors, varNames, v.name, p + '.name', 'TPL-VAR-DUP');

      if (typeof v.expr !== 'string') add(errors, 'TPL-VAR-EXPR', p + '.expr', 'נדרש ביטוי כמחרוזת');
      optionalStrings(errors, v, p, ['note'], 'TPL-VAR-NOTE');
    }
  }

  if (d.params !== undefined) {
    if (!Array.isArray(d.params)) add(errors, 'TPL-PARAMS', 'detail.params', 'נדרש מערך פרמטרים');
    else {
      const names = new Set<string>();

      for (let i = 0; i < d.params.length; i++) {
        const p = 'detail.params[' + i + ']';
        const v = record(d.params[i]) ? d.params[i] as RecordData : {};

        if (typeof v.name !== 'string' || !vars.has(v.name))
          add(errors, 'TPL-PARAM-NOVAR', p + '.name', 'הפרמטר אינו מקושר למשתנה תקין');

        unique(errors, names, v.name, p + '.name', 'TPL-PARAM-DUP');

        if (typeof v.label !== 'string')
          add(errors, 'TPL-PARAM-LABEL', p + '.label', 'נדרשת תווית כמחרוזת');

        if (v.kind !== 'number' && v.kind !== 'select' && v.kind !== 'toggle')
          add(errors, 'TPL-PARAM-KIND', p + '.kind', 'סוג פרמטר אינו חוקי');

        for (const k of ['min', 'max'])
          if (v[k] !== undefined && !finite(v[k]))
            add(errors, 'TPL-PARAM-RANGE', p + '.' + k, 'נדרש מספר סופי');

        if (finite(v.min) && finite(v.max) && v.min > v.max)
          add(errors, 'TPL-PARAM-RANGE', p + '.min', 'המינימום גדול מהמקסימום');

        if (v.options !== undefined || v.kind === 'select') {
          if (!Array.isArray(v.options) || (v.kind === 'select' && v.options.length === 0))
            add(errors, 'TPL-PARAM-OPTIONS', p + '.options', 'נדרש מערך אפשרויות תקין ולא ריק לבחירה');
          else {
            for (let j = 0; j < v.options.length; j++) {
              const op = record(v.options[j]) ? v.options[j] as RecordData : {};
              const q = p + '.options[' + j + ']';

              if (!finite(op.value))
                add(errors, 'TPL-PARAM-OPTIONS', q + '.value', 'נדרש מספר סופי');

              if (typeof op.label !== 'string')
                add(errors, 'TPL-PARAM-OPTIONS', q + '.label', 'נדרשת מחרוזת');
            }
          }
        }

        optionalStrings(errors, v, p, ['unit', 'group', 'hint'], 'TPL-PARAM-FIELD');

        if (v.show !== undefined && typeof v.show !== 'boolean')
          add(errors, 'TPL-PARAM-FIELD', p + '.show', 'נדרש ערך בוליאני');
      }
    }
  }

  if (!Array.isArray(d.ops) || d.ops.length === 0)
    add(errors, 'TPL-OPS', 'detail.ops', 'נדרש מערך פעולות שאינו ריק');
  else {
    const ids = new Set<string>();

    for (let i = 0; i < d.ops.length; i++) {
      const p = 'detail.ops[' + i + ']';
      const v = record(d.ops[i]) ? d.ops[i] as RecordData : {};

      if (!nonempty(v.k)) add(errors, 'TPL-OP-K', p + '.k', 'נדרש סוג פעולה לא ריק');
      if (!nonempty(v.id)) add(errors, 'TPL-OP-ID', p + '.id', 'נדרש מזהה פעולה לא ריק');

      unique(errors, ids, v.id, p + '.id', 'TPL-OP-DUP');
    }
  }

  if (d.match !== undefined) {
    if (!record(d.match)) add(errors, 'TPL-MATCH', 'detail.match', 'נדרש אובייקט התאמה');
    else {
      for (const k of ['member', 'host']) {
        const a = d.match[k];
        if (a === undefined) continue;

        if (!Array.isArray(a))
          add(errors, 'TPL-MATCH', 'detail.match.' + k, 'נדרש מערך מחרוזות');
        else for (let i = 0; i < a.length; i++)
          if (typeof a[i] !== 'string')
            add(errors, 'TPL-MATCH', 'detail.match.' + k + '[' + i + ']', 'נדרשת מחרוזת');
      }

      for (const k of ['angMin', 'angMax'])
        if (d.match[k] !== undefined && !finite(d.match[k]))
          add(errors, 'TPL-MATCH', 'detail.match.' + k, 'נדרש מספר סופי');
    }
  }

  if (d.provenance !== undefined) {
    if (!record(d.provenance))
      add(errors, 'TPL-PROVENANCE', 'detail.provenance', 'נדרש אובייקט מקור');
    else optionalStrings(
      errors, d.provenance, 'detail.provenance',
      ['url', 'path', 'basis', 'commit'], 'TPL-PROVENANCE'
    );
  }
}

export function validateTemplate(raw: unknown): Result<ConnectorTemplate> {
  if (!record(raw)) return fail('TPL-TYPE', '$: נדרש אובייקט תבנית');

  const errors: Msg[] = [];
  const warnings: Msg[] = [];

  if (raw.schema !== 'kayan-connector')
    add(errors, 'TPL-SCHEMA', 'schema', 'סכמה אינה מוכרת');

  if (raw.format !== CURRENT_FORMAT)
    add(errors, 'TPL-FORMAT', 'format', 'פורמט אינו נתמך');

  checkDetail(raw.detail, errors, warnings);

  const json = canonicalJson(raw);

  if (!json.ok) return { ok: false, errors: [...errors, ...json.errors] };
  if (errors.length) return { ok: false, errors };

  return ok(JSON.parse(json.value) as ConnectorTemplate, warnings);
}

export function migrateTemplate(raw: unknown): Result<ConnectorTemplate> {
  if (!record(raw)) return fail('TPL-TYPE', '$: נדרש אובייקט תבנית');

  if (!Object.prototype.hasOwnProperty.call(raw, 'schema'))
    return validateTemplate({
      schema: 'kayan-connector',
      format: CURRENT_FORMAT,
      detail: raw
    });

  if (finite(raw.format) && raw.format > CURRENT_FORMAT)
    return fail('TPL-FUTURE', 'format: גרסת פורמט חדשה אינה נתמכת');

  return validateTemplate(raw);
}

export function validateLibrary(raw: unknown): Result<ConnectorLibrary> {
  if (!record(raw)) return fail('TPL-TYPE', '$: נדרש אובייקט ספרייה');

  const errors: Msg[] = [];
  const warnings: Msg[] = [];

  if (raw.schema !== 'kayan-connector-library')
    add(errors, 'TPL-SCHEMA', 'schema', 'סכמת ספרייה אינה מוכרת');

  if (raw.format !== CURRENT_FORMAT)
    add(errors, 'TPL-FORMAT', 'format', 'פורמט ספרייה אינו נתמך');

  const items: ConnectorTemplate[] = [];
  const ids = new Set<string>();

  const prefix = (m: Msg, i: number): Msg => ({
    code: m.code,
    text: 'items[' + i + '].' + m.text
  });

  if (!Array.isArray(raw.items))
    add(errors, 'TPL-ITEMS', 'items', 'נדרש מערך תבניות');
  else {
    for (let i = 0; i < raw.items.length; i++) {
      const r = migrateTemplate(raw.items[i]);

      // בודקים כפילות גם כאשר לתבנית אחרת באותו מזהה יש שגיאות.
      const item: unknown = raw.items[i];

      if (record(item)) {
        const detail = Object.prototype.hasOwnProperty.call(item, 'schema') ? item.detail : item;

        if (record(detail) && nonempty(detail.id))
          unique(errors, ids, detail.id, 'items[' + i + '].detail.id', 'TPL-DUP-ID');
      }

      if (!r.ok) errors.push(...r.errors.map(m => prefix(m, i)));
      else {
        items.push(r.value);
        warnings.push(...r.warnings.map(m => prefix(m, i)));
      }
    }
  }

  // שדות מעטפת נוספים אינם נשמרים, אך עדיין חייבים להיות בטוחים ל-JSON.
  const envelope = Object.fromEntries(
    Object.entries(raw).filter(([k]) => k !== 'items' || !Array.isArray(raw.items))
  );

  const json = canonicalJson(envelope);
  if (!json.ok) errors.push(...json.errors);

  return errors.length ? { ok: false, errors } :
    ok({
      schema: 'kayan-connector-library',
      format: CURRENT_FORMAT,
      items
    }, warnings);
}

export function templateHash(t: ConnectorTemplate): Result<string> {
  const json = canonicalJson(t);
  if (!json.ok) return json;

  let hash = 0x811c9dc5;

  for (const b of new TextEncoder().encode(json.value))
    hash = Math.imul(hash ^ b, 0x01000193) >>> 0;

  return ok(hash.toString(16).padStart(8, '0'));
}
