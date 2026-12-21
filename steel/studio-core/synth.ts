/**
 * יצירת מחבר חדש בצורה פרמטרית + בדיקת תקינות מבנה המחבר (lint).
 *  - `synthesizeFinPlate(spec)`: מחבר סנפיר-לווב מ-spec קצר (d, שורות, עובי, ריתוך). כל מידה נגזרת בשרשרת משתנים תלויה
 *    (d → d0 → py, e1, e2 → hmin → h, w) לפי כללי EN 1993-1-8 טבלה 3.3 / EN 1090-2 טבלה 11 (rules.json), ולא מספרים קבועים.
 *  - אילוצים מוצהרים (`constraints`) נוצרים אוטומטית וה-engine מעריך אותם בכל בנייה (CD_CONSTRAINT).
 *  - `lintConnector(det)`: משתנה לא מוגדר, מעגל תלויות, משתנה/פרמטר יתום, הפניית פעולה לפעולה שאינה קיימת, חוסר אילוצים.
 *  - `feasibleWindow(det, name, values, test)`: טווח ערכים של פרמטר שבו כל האילוצים מתקיימים (סריקה בשלבים).
 * טרום-תכן בלבד; אין כאן שינוי במנוע הגאומטריה.
 */
import lib from '../src/geometry/data/connLibrary.json';
import { EXPR_FUNCS, tryExpr } from '../src/core/expr';
import type { CustomDetail, DetailConstraint, DetailOp } from '../src/model/types';

/** שמות שהמנוע מספק לכל ביטוי (siteVars ב-detail.ts) */
export const SCOPE_NAMES = ['ftop', 'fbot', 'mh', 'mb', 'pb', 'mt', 'mtf', 'hh', 'hr', 'ph', 'hb', 'htf', 'htw', 'hd', 'ang', 'hs', 'ha', 'wo', 'cs', 'sr', 'ev', 'xs', 'rh'];

export interface FinSpec { id?: string; name?: string; d: 12 | 16 | 20 | 24; grade?: '8.8' | '10.9'; rows: number; t?: number; a?: number }

/** מזהים בביטוי (בלי פונקציות ובלי הפניות `Pn.field`) */
export function identsOf(expr: string): string[] {
  const s = String(expr).replace(/\b[A-Za-z_]\w*\.(?:w|h|t)\b/g, ' ').replace(/@\w+/g, ' '), out = new Set<string>();
  for (const m of s.matchAll(/[A-Za-z_]\w*/g)) { const n = m[0], rest = s.slice(m.index! + n.length); if (EXPR_FUNCS.includes(n) && /^\s*\(/.test(rest)) continue; out.add(n); }
  return [...out];
}

/** אילוצי תכן שנגזרים מהתקן; ביטויים נשענים על משתני המחבר (d0, py, h, w, t, a, rows) */
export function finConstraints(): DetailConstraint[] {
  return [
    { id: 'K1', label: 'מרווח שורות p1 ≥ 2.2·d0 (EN 1993-1-8 טבלה 3.3)', expr: 'py >= 2.2*d0', severity: 'error', message: 'מרווח בין ברגים קטן מהמינימום' },
    { id: 'K2', label: 'מרחק קצה לאורך הכוח e1 ≥ 1.2·d0', expr: '(h-(rows-1)*py)/2 >= 1.2*d0', severity: 'error', message: 'מרחק קצה לאורך הכוח קטן מהמינימום' },
    { id: 'K3', label: 'מרחק קצה ניצב e2 ≥ 1.2·d0', expr: 'w/2 >= 1.2*d0', severity: 'error', message: 'מרחק קצה ניצב קטן מהמינימום' },
    { id: 'K4', label: 'מרווח קדח d0−d: 1 עד M14, 2 עד M24, 3 מעליו (EN 1090-2 טבלה 11)', expr: '(d0-d == if(d<=14,1,if(d<=24,2,3)))', severity: 'error', message: 'קדח מחוץ לטווח הרגיל' },
    { id: 'K5', label: 'מרחק קצה מקסימלי e1 ≤ 4t+40 (חשיפה/לחיצה)', expr: '(h-(rows-1)*py)/2 <= 4*t+40', severity: 'warning', message: 'מרחק קצה גדול — סכנת ביצלול/קורוזיה (הנחה לחשיפה)' },
    { id: 'K6', label: 'גובה הסנפיר נכנס בין אגפי הקורה h ≤ mh−2·mtf', expr: 'h <= mh-2*mtf', severity: 'warning', message: 'הסנפיר גבוה מהווב הפנוי — דרוש קילוף/הקטנת שורות' },
    { id: 'K7', label: 'ריתוך: 3 ≤ a ≤ 0.7·t', expr: '(a >= 3)*(a <= 0.7*t)', severity: 'warning', message: 'עובי גרון מחוץ לטווח מומלץ (הנחה: 0.7t)' },
    { id: 'K8', label: 'עובי סנפיר t ≤ d/2+2 (דקדקות — נוהג, הנחה)', expr: 't <= d/2+2', severity: 'warning', message: 'סנפיר עבה ביחס לבורג — הכשל יהיה בבורג, לא בפלטה (נוהג מקובל, לא מהתקן)' },
  ];
}

const tplOf = (id: string) => (lib as unknown as CustomDetail[]).find((c) => c.id === id)!;

/** מחבר סנפיר-לווב פרמטרי חדש. בסיס: lib-fin-web; כל המידות נגזרות ב"שרשרת" ולא קבועות */
export function synthesizeFinPlate(spec: FinSpec): CustomDetail {
  const base = JSON.parse(JSON.stringify(tplOf('lib-fin-web'))) as CustomDetail, t = spec.t ?? Math.max(8, Math.round(spec.d / 2)), a = spec.a ?? Math.max(4, Math.min(Math.floor(0.7 * t), 8));
  const vars = [
    { name: 'd', expr: String(spec.d), note: 'קוטר בורג — מ״מ' },
    { name: 'd0', expr: 'd+if(d<=14,1,if(d<=24,2,3))', note: 'קוטר קדח (EN 1090-2 טבלה 11)' },
    { name: 't', expr: String(t), note: 'עובי סנפיר' },
    { name: 'rows', expr: String(spec.rows), note: 'מספר שורות ברגים (לאורך הכוח)' },
    { name: 'py', expr: 'r5(2.5*d0)', note: 'מרווח שורות — 2.5·d0 מעוגל ל-5 (≥ 2.2·d0)' },
    { name: 'e1', expr: 'r5(1.5*d0)', note: 'מרחק קצה לאורך הכוח — 1.5·d0 מעוגל ל-5 (≥ 1.2·d0)' },
    { name: 'e2', expr: 'r5(1.5*d0)', note: 'מרחק קצה ניצב' },
    { name: 'hmin', expr: '(rows-1)*py+2*e1', note: 'גובה מינימלי שמכיל את קבוצת הברגים' },
    { name: 'h', expr: 'hmin', note: 'גובה סנפיר (תלוי בשורות)' },
    { name: 'w', expr: 'max(150, 2*e2+40)', note: 'רוחב סנפיר' },
    { name: 'a', expr: String(a), note: 'עובי גרון ריתוך' },
  ];
  const ops = base.ops.map((o) => {
    const x = JSON.parse(JSON.stringify(o)) as DetailOp & Record<string, unknown>;
    if (x.k === 'plate') { x.w = 'w'; x.h = 'h'; x.t = 't'; }
    if (x.k === 'holes') { x.rows = 'rows'; x.cols = '1'; x.px = '0'; x.py = 'py'; x.d0 = 'd0'; }
    if (x.k === 'bolts') { x.d = 'd'; x.grade = spec.grade ?? '8.8'; }
    if (x.k === 'weld') { x.a = 'a'; }
    return x as DetailOp;
  });
  const params = [
    { name: 'd', label: 'קוטר בורג', kind: 'select' as const, group: 'ברגים', options: [12, 16, 20, 24].map((v) => ({ value: v, label: 'M' + v })) },
    { name: 'rows', label: 'שורות ברגים', kind: 'select' as const, group: 'ברגים', options: [2, 3, 4, 5, 6, 7, 8].map((v) => ({ value: v, label: String(v) })) },
    { name: 't', label: 'עובי סנפיר', kind: 'number' as const, unit: 'מ"מ', min: 6, max: 30, group: 'פלטות' },
    { name: 'a', label: 'גרון ריתוך', kind: 'number' as const, unit: 'מ"מ', min: 3, max: 12, group: 'ריתוך' },
  ];
  return { ...base, id: spec.id ?? `syn-fin-M${spec.d}-${spec.rows}r`, name: spec.name ?? `סנפיר M${spec.d} · ${spec.rows} שורות (נגזר)`, note: 'מחבר פרמטרי שנוצר מ-spec: כל מידה נגזרת מ-d דרך שרשרת משתנים, עם אילוצי תכן מוצהרים.', vars, params, ops, constraints: finConstraints(), provenance: { basis: 'synthesizeFinPlate — נגזר מ-lib-fin-web; כללים מ-knowledge/rules.json' }, version: 1 };
}

export interface LintIssue { severity: 'error' | 'warning' | 'info'; code: string; message: string }
const refsOf = (op: Record<string, unknown>) => ['holes', 'part', 'on'].map((k) => op[k]).filter((x): x is string => typeof x === 'string').concat(((op.ref as { on?: string } | undefined)?.on) ? [(op.ref as { on: string }).on] : []);

/** בדיקת מבנה: תלויות, סדר חישוב, הפניות, אילוצים. מחזיר ממצאים + סדר חישוב טופולוגי של המשתנים */
export function lintConnector(det: CustomDetail): { issues: LintIssue[]; order: string[] } {
  const issues: LintIssue[] = [], names = new Set(det.vars.map((v) => v.name)), deps = new Map<string, string[]>();
  const dup = det.vars.map((v) => v.name).filter((n, i, a) => a.indexOf(n) !== i); for (const n of new Set(dup)) issues.push({ severity: 'error', code: 'VAR_DUP', message: `משתנה ${n} מוגדר יותר מפעם אחת` });
  for (const v of det.vars) {
    const ds = identsOf(String(v.expr)), bad = ds.filter((d) => !names.has(d) && !SCOPE_NAMES.includes(d));
    for (const b of bad) issues.push({ severity: 'error', code: 'VAR_UNDEF', message: `במשתנה ${v.name}: "${b}" לא מוגדר (לא משתנה ולא ערך אתר)` });
    deps.set(v.name, ds.filter((d) => names.has(d)));
  }
  const order: string[] = [], state = new Map<string, 0 | 1 | 2>(); let cyc = false;
  const visit = (n: string, path: string[]) => { const s = state.get(n) ?? 0; if (s === 2) return; if (s === 1) { if (!cyc) issues.push({ severity: 'error', code: 'VAR_CYCLE', message: `מעגל תלויות: ${[...path.slice(path.indexOf(n)), n].join(' → ')}` }); cyc = true; return; } state.set(n, 1); for (const d of deps.get(n) ?? []) visit(d, [...path, n]); state.set(n, 2); order.push(n); };
  for (const n of names) visit(n, []);
  // שימוש: משתנה שאינו מופיע בפעולה/אילוץ/משתנה אחר/פרמטר
  const used = new Set<string>(); const scan = (v: unknown) => { if (typeof v === 'string') for (const i of identsOf(v)) used.add(i); else if (Array.isArray(v)) v.forEach(scan); else if (v && typeof v === 'object') Object.values(v).forEach(scan); };
  det.ops.forEach((o) => scan(o)); (det.constraints ?? []).forEach((c) => scan(c.expr)); det.vars.forEach((v) => scan(v.expr));
  for (const v of det.vars) if (!used.has(v.name) && !(det.params ?? []).some((p) => p.name === v.name)) issues.push({ severity: 'warning', code: 'VAR_UNUSED', message: `משתנה ${v.name} לא בשימוש — מספר קבוע במקום אחר?` });
  for (const p of det.params ?? []) if (!names.has(p.name)) issues.push({ severity: 'error', code: 'PARAM_ORPHAN', message: `פרמטר ${p.name} לא קשור למשתנה` });
  const ids = new Set(det.ops.map((o) => (o as { id?: string }).id).filter(Boolean) as string[]);
  for (const o of det.ops) for (const r of refsOf(o as unknown as Record<string, unknown>)) if (!ids.has(r) && !['host', 'main', 'member', 'hit'].includes(r) && !r.startsWith('member:')) issues.push({ severity: 'error', code: 'OP_REF', message: `פעולה ${(o as { id?: string }).id ?? o.k} מפנה ל-${r} שאינו קיים` });
  for (const o of det.ops) for (const k of ['w', 'h', 't', 'px', 'py', 'a', 'rows', 'cols']) { const x = (o as unknown as Record<string, unknown>)[k]; if (typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x.trim()) && !['rows', 'cols', 'px'].includes(k) && Number(x) > 0) issues.push({ severity: 'info', code: 'MAGIC_NUMBER', message: `פעולה ${(o as { id?: string }).id ?? o.k}.${k} = ${x}: מספר קבוע — לא תלוי ב-d/t (שבירה אם יוחלף קוטר בורג)` }); }
  const cs = det.constraints ?? [];
  if (!cs.length) issues.push({ severity: 'warning', code: 'NO_CONSTRAINTS', message: 'למחבר אין אילוצים מוצהרים — כשל תקן יתגלה רק בביקורת אחרי הבנייה' });
  for (const c of cs) for (const b of identsOf(String(c.expr)).filter((d) => !names.has(d) && !SCOPE_NAMES.includes(d))) issues.push({ severity: 'error', code: 'CONSTRAINT_UNDEF', message: `אילוץ ${c.id}: "${b}" לא מוגדר` });
  return { issues, order };
}

/** הערכת אילוצים על ערכי משתנים נתונים (לטובת בדיקה ללא אתר) — מחזיר כל אילוץ ומצבו */
export function evalConstraints(det: CustomDetail, scope: Record<string, number>): { id: string; ok: boolean; severity: string; error?: string }[] {
  const vals: Record<string, number> = { ...scope }; const { order } = lintConnector(det), byName = new Map(det.vars.map((v) => [v.name, v]));
  for (const n of order) { const v = byName.get(n)!, r = tryExpr(String(v.expr), vals, 0); if (!r.err) vals[n] = r.v; }
  return (det.constraints ?? []).map((c) => { const r = tryExpr(String(c.expr), vals, 0); return { id: c.id, severity: c.severity, ok: !r.err && Number.isFinite(r.v) && r.v !== 0, ...(r.err ? { error: r.err } : {}) }; });
}

/** טווח ערכים רציף של משתנה-פרמטר (בצעד) שבו אין אילוץ-שגיאה שנכשל. override דורס את נוסחת המשתנה (כמו פרמטר במופע) */
export function feasibleWindow(det: CustomDetail, name: string, from: number, to: number, step: number, scope: Record<string, number>, severity: 'error' | 'warning' = 'error'): { ok: number[]; min?: number; max?: number } {
  const ok: number[] = [];
  for (let x = from; x <= to + 1e-9; x += step) {
    const d2: CustomDetail = { ...det, vars: det.vars.map((v) => (v.name === name ? { ...v, expr: String(x) } : v)) };
    if (evalConstraints(d2, scope).every((r) => r.ok || (severity === 'error' && r.severity !== 'error'))) ok.push(x);
  }
  return { ok, min: ok[0], max: ok[ok.length - 1] };
}
