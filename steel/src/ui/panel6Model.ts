/**
 * החלונית השמאלית (קונספט 6.1) — שכבת נתונים טהורה: שדות לפי סוג רכיב, עריכה שמשמרת את עץ הביטוי, גיאומטריית התרשימים.
 * אין כאן React ואין מנוע חדש: רק קריאה מה-DetailOp/DetailResult הקיימים, וכתיבה דרך `patch` של הסטודיו.
 */
import { tryExpr } from '../core/expr';
import { add, dot, scale, sub } from '../core/vec';
import { gridHoles } from '../connector/appBridge';
import type { DetailResult, PlateGeom } from '../geometry/detail';
import type { CustomDetail, DetailOp } from '../model/types';

export type Kind6 = 'num' | 'int' | 'text' | 'select' | 'toggle';
export interface F6 {
  /** מפתח יציב בתוך החלונית (מזהה פעולה + שדה) */
  key: string;
  label: string;
  unit: string;
  /** מזהה הפעולה שבה הערך נכתב (קבוצת החורים של ברגים היא פעולה אחרת מהברגים) */
  target: string;
  prop: string;
  kind: Kind6;
  /** הביטוי הנוכחי (טקסט) */
  expr: string;
  /** הערך המחושב */
  num?: number;
  min?: number; max?: number; step: number;
  opts?: string[];
  group: string;
  hint?: string;
  /** מספר התג בתרשים */
  tag?: number;
}

const val = (expr: string, vars: Record<string, number>) => { const r = tryExpr(expr, vars); return r.err ? undefined : r.v; };
const NUM = /^-?\d+(\.\d+)?$/;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** שינוי ערך של ביטוי תוך שמירת עץ הביטוי: ליטרל מוחלף; ביטוי מקבל היסט יחסי `(expr) ± Δ` (בלי הצטברות — תמיד מול הבסיס) */
export function shiftExpr(base: string, baseVal: number, next: number): string {
  if (!Number.isFinite(next) || !Number.isFinite(baseVal)) return base;
  const d = r3(next - baseVal);
  if (!d) return base;
  if (NUM.test(base.trim())) return String(r3(next));
  return `(${base}) ${d > 0 ? '+' : '-'} ${Math.abs(d)}`;
}

/** תוצאת עריכת טקסט: מספר → שמירת עץ הביטוי (היסט מול הבסיס); כל דבר אחר (ביטוי/שם משתנה) מחליף כמו שהוא */
export function commitText(text: string, baseExpr: string, baseVal: number | undefined): string {
  const t = text.trim();
  if (NUM.test(t) && baseVal !== undefined && !NUM.test(baseExpr.trim())) return shiftExpr(baseExpr, baseVal, Number(t));
  return t;
}

const SHAPE: Record<string, string> = { rect: 'מלבנית', cham: 'עם קיטום', tri: 'משולש', rtri: 'משולש ישר-זווית', round: 'עגולה', stiff: 'צלע חיזוק', rib: 'צלע בסיס' };
export const shapeName = (s: string) => SHAPE[s] ?? s;

/** קבוצות החורים והברגים שמקושרים לפלטה */
export function linksOf(det: CustomDetail, plateId: string) {
  const holes = det.ops.filter((o): o is Extract<DetailOp, { k: 'holes' }> => o.k === 'holes' && o.ref.on === plateId);
  const bolts = det.ops.filter((o): o is Extract<DetailOp, { k: 'bolts' }> => o.k === 'bolts' && holes.some((h) => h.id === o.holes));
  const welds = det.ops.filter((o): o is Extract<DetailOp, { k: 'weld' }> => o.k === 'weld' && (o.part === plateId || o.to === plateId));
  const slots = det.ops.filter((o) => o.k === 'slot' && o.for === plateId);
  return { holes, bolts, welds, slots };
}

export function fieldsFor(op: DetailOp, det: CustomDetail, res: DetailResult): F6[] {
  const v = res.values, out: F6[] = [];
  const add6 = (f: Omit<F6, 'num' | 'key'> & { key?: string; num?: number }) => out.push({ ...f, key: f.key ?? `${f.target}.${f.prop}`, num: f.num ?? (f.kind === 'text' || f.kind === 'select' || f.kind === 'toggle' ? undefined : val(f.expr, v)) });
  if (op.k === 'plate') {
    add6({ target: op.id, prop: 'name', label: 'שם', unit: '', kind: 'text', expr: op.name ?? '', step: 0, group: 'גיאומטריה' });
    if (op.shape !== 'stiff') add6({ target: op.id, prop: 'w', label: op.shape === 'round' ? 'קוטר' : 'רוחב', unit: 'מ״מ', kind: 'num', expr: op.w, num: v[`${op.id}.w`], min: 1, step: 1, group: 'גיאומטריה', hint: 'מידת הפלטה לאורך הציר המקומי X' });
    if (op.shape !== 'stiff' && op.shape !== 'round') add6({ target: op.id, prop: 'h', label: 'גובה', unit: 'מ״מ', kind: 'num', expr: op.h, num: v[`${op.id}.h`], min: 1, step: 1, group: 'גיאומטריה', hint: 'מידת הפלטה לאורך הציר המקומי Y' });
    add6({ target: op.id, prop: 't', label: 'עובי', unit: 'מ״מ', kind: 'num', expr: op.t, num: v[`${op.id}.t`], min: 1, step: 1, group: 'גיאומטריה' });
    add6({ target: op.id, prop: 'off', label: 'היסט', unit: 'מ״מ', kind: 'num', expr: op.off, num: v[`${op.id}.off`], step: 1, group: 'מיקום', hint: 'הזזה ניצבת לפנים שעליהן הפלטה יושבת' });
    add6({ target: op.id, prop: 'spin', label: 'סיבוב', unit: '°', kind: 'num', expr: op.spin, num: v[`${op.id}.spin`], step: 1, group: 'מיקום' });
  } else if (op.k === 'bolts') {
    add6({ target: op.id, prop: 'd', label: 'קוטר בורג', unit: 'מ״מ', kind: 'num', expr: op.d, num: v[`${op.id}.d`], min: 6, max: 48, step: 2, group: 'בורג' });
    add6({ target: op.id, prop: 'grade', label: 'דרגה', unit: '', kind: 'select', expr: op.grade, opts: [...new Set(['8.8', '10.9', op.grade])], step: 0, group: 'בורג' });
    add6({ target: op.id, prop: 'site', label: 'מקום התקנה', unit: '', kind: 'toggle', expr: op.site ? '1' : '0', opts: ['מסגרייה', 'שטח'], step: 0, group: 'בורג' });
    const h = det.ops.find((o): o is Extract<DetailOp, { k: 'holes' }> => o.k === 'holes' && o.id === op.holes);
    if (h) {
      add6({ target: h.id, prop: 'rows', label: 'שורות', unit: '', kind: 'int', expr: h.rows, min: 1, max: 12, step: 1, group: 'מערך חורים' });
      add6({ target: h.id, prop: 'cols', label: 'טורים', unit: '', kind: 'int', expr: h.cols, min: 1, max: 12, step: 1, group: 'מערך חורים' });
      add6({ target: h.id, prop: 'py', label: 'מרווח שורות', unit: 'מ״מ', kind: 'num', expr: h.py, num: v[`${h.id}.py`], min: 1, step: 1, group: 'מערך חורים' });
      add6({ target: h.id, prop: 'px', label: 'מרווח טורים', unit: 'מ״מ', kind: 'num', expr: h.px, num: v[`${h.id}.px`], min: 1, step: 1, group: 'מערך חורים' });
      add6({ target: h.id, prop: 'd0', label: 'קוטר חור', unit: 'מ״מ', kind: 'num', expr: h.d0, num: v[`${h.id}.d0`], min: 1, step: 1, group: 'מערך חורים', hint: 'קוטר החור גדול מקוטר הבורג בהתאם לכללי הפרויקט' });
    }
  } else if (op.k === 'weld') {
    add6({ target: op.id, prop: 'a', label: 'גרון a', unit: 'מ״מ', kind: 'num', expr: op.a, num: v[`${op.id}.a`], min: 2, max: 20, step: 1, group: 'תפר' });
    if (!op.seam) add6({ target: op.id, prop: 'len', label: 'אורך (ריק = נגזר)', unit: 'מ״מ', kind: 'num', expr: op.len ?? '', step: 5, group: 'תפר', hint: 'ריק: האורך נגזר מקו המגע' });
    add6({ target: op.id, prop: 'site', label: 'מקום ריתוך', unit: '', kind: 'toggle', expr: op.site ? '1' : '0', opts: ['מסגרייה', 'שטח'], step: 0, group: 'תפר' });
    add6({ target: op.id, prop: 'stitchLen', label: 'לסירוגין: אורך קטע', unit: 'מ״מ', kind: 'num', expr: op.stitch?.len ?? '', step: 5, group: 'תפר', hint: 'ריק = תפר רציף' });
  }
  let n = 0; out.forEach((f) => { if (f.kind !== 'text' && f.kind !== 'select' && f.kind !== 'toggle') f.tag = ++n; });
  return out;
}

/** מיפוי שדה לעדכון על הפעולה (שדות מורכבים כמו stitch) */
export function patchOf(f: F6, op: DetailOp | undefined, value: string): Record<string, unknown> {
  if (f.prop === 'stitchLen' && op?.k === 'weld') return { stitch: value.trim() === '' ? undefined : { len: value, gap: op.stitch?.gap ?? '50' } };
  if (f.prop === 'len') return { len: value.trim() ? value : undefined };
  if (f.prop === 'name') return { name: value || undefined };
  if (f.prop === 'site') return { site: value === '1' };
  return { [f.prop]: value };
}

/** נקודות חורים בקואורדינטות הפלטה (x,y), לפי אותה בנייה כמו המנוע: frame(ref) + רשת/חופשי */
export function holePoints(res: DetailResult, h: Extract<DetailOp, { k: 'holes' }>, g: PlateGeom): [number, number][] {
  const fr = res.frame(h.ref);
  if (!fr) return [];
  const v = res.values, rows = Math.max(1, Math.round(val(h.rows, v) ?? 1)), cols = Math.max(1, Math.round(val(h.cols, v) ?? 2));
  const px = val(h.px, v) ?? 60, py = val(h.py, v) ?? 60, along = val(h.ref.along, v) ?? 0, across = val(h.ref.across, v) ?? 0;
  const rot = h.rot !== undefined && h.rot !== '' ? val(h.rot, v) ?? 0 : 0;
  const local: [number, number][] = [];
  if ((h.removed && h.removed.trim()) || (h.free && h.free.trim()) || rot !== 0) {
    const gr = gridHoles({ rows, cols, px, py, ring: h.ring, removed: h.removed, free: h.free, angle: rot });
    if ('error' in gr) return [];
    for (const [x, y] of gr.pts) local.push([along + y, across + x]);
  } else for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (!h.ring || i === 0 || i === rows - 1 || j === 0 || j === cols - 1) local.push([along + (i - (rows - 1) / 2) * py, across + (j - (cols - 1) / 2) * px]);
  return local.map(([a, b]) => { const p = add(add(fr.base, scale(fr.e1, a)), scale(fr.e2, b)), d = sub(p, g.center); return [dot(d, g.X), dot(d, g.Y)] as [number, number]; });
}

/** שורות "לפני → אחרי" של שדות שהשתנו מאז הבחירה */
export function diffRows(before: Record<string, string>, fields: F6[]): { label: string; from: string; to: string }[] {
  return fields.filter((f) => (before[f.key] ?? f.expr) !== f.expr).map((f) => {
    const show = (e: string) => (f.kind === 'toggle' ? f.opts?.[Number(e)] ?? e : e === '' ? '—' : e);
    return { label: f.label, from: show(before[f.key] ?? ''), to: show(f.expr) };
  });
}
