/**
 * ריתוך כתפר בין שני חלקים (A, B).
 * מחשב את כל קווי המגע האפשריים בין שני גופים — בפנים ובחוץ — כמועמדים; המשתמש בוחר אילו מהם מרותכים.
 * גם כשיש מרווח עבודה (חריץ גדול מעובי הפלטה) ואין מגע ממשי: פיאות מקבילות מנוגדות במרחק ≤ GAP_MAX
 * מניבות קווי מועמד עם `gap` > 0 (התפר נמתח מעל המרווח).
 *
 * שכבה טהורה: אין תלות בממשק. גוף = אשכולות פיאות מישוריות (מישור + משולשים + קצוות שפה).
 */
import { ShapeUtils, Vector2 } from 'three';
import { add, cross, dot, len, norm, scale, sub, type Vec3 } from '../core/vec';

export const GAP_MAX = 40; // מ"מ — מרווח מקסימלי שמוצע לגישור
const TOUCH = 0.5; // מ"מ — סטייה שנחשבת מגע
const MIN_LINE = 3; // מ"מ — קו קצר מזה לא מוצע

export interface SeamFace { n: Vec3; d: number; tris: Vec3[][]; edges: [Vec3, Vec3][] }
export interface SeamBody { faces: SeamFace[] }
export interface SeamLine { a: Vec3; b: Vec3; length: number; /** מרווח (0 = מגע) */ gap: number; /** שני החלקים: מאיזה צד של הגוף נלקח הקו */ side: 'A' | 'B' }

const key3 = (p: Vec3) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)},${Math.round(p.z * 10)}`;

/** בונה גוף ממשולשים (9 מספרים למשולש): מקבץ משולשים קו-מישוריים לפיאות, ומוצא קצוות שפה (קצה שמופיע פעם אחת) */
export function bodyFromTris(tris: ArrayLike<number>): SeamBody {
  const T: Vec3[][] = [];
  for (let i = 0; i + 8 < tris.length; i += 9) T.push([{ x: tris[i], y: tris[i + 1], z: tris[i + 2] }, { x: tris[i + 3], y: tris[i + 4], z: tris[i + 5] }, { x: tris[i + 6], y: tris[i + 7], z: tris[i + 8] }]);
  if (!T.length) return { faces: [] };
  const c = T.flat().reduce((s, p) => add(s, p), { x: 0, y: 0, z: 0 }), n0 = T.length * 3, cen = scale(c, 1 / n0);
  const faces: SeamFace[] = [];
  for (const t of T) {
    let n = cross(sub(t[1], t[0]), sub(t[2], t[0]));
    const l = len(n);
    if (l < 1e-6) continue;
    n = scale(n, 1 / l);
    // כיוון החוצה מהגוף
    if (dot(n, sub(scale(add(add(t[0], t[1]), t[2]), 1 / 3), cen)) < 0) n = scale(n, -1);
    const d = dot(n, t[0]);
    let f = faces.find((x) => dot(x.n, n) > 0.9995 && Math.abs(x.d - d) < 0.3);
    if (!f) { f = { n, d, tris: [], edges: [] }; faces.push(f); }
    f.tris.push(t);
  }
  for (const f of faces) {
    const cnt = new Map<string, { a: Vec3; b: Vec3; k: number }>();
    for (const t of f.tris) for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3], ka = key3(a), kb = key3(b), k = ka < kb ? ka + '|' + kb : kb + '|' + ka, e = cnt.get(k);
      if (e) e.k++; else cnt.set(k, { a, b, k: 1 });
    }
    f.edges = [...cnt.values()].filter((e) => e.k === 1 && len(sub(e.a, e.b)) >= MIN_LINE).map((e) => [e.a, e.b] as [Vec3, Vec3]);
  }
  return { faces };
}

/** גוף של פלטה חופשית: מצולע `poly` במישור (X, Y), עובי t לאורך Z, ממורכז ב-center */
export function bodyOfPlate(g: { center: Vec3; X: Vec3; Y: Vec3; Z: Vec3; t: number; poly: [number, number][] }): SeamBody {
  const P = (x: number, y: number, z: number) => add(g.center, add(scale(g.X, x), add(scale(g.Y, y), scale(g.Z, z)))), h = g.t / 2, out: number[] = [];
  const push = (...ps: Vec3[]) => ps.forEach((p) => out.push(p.x, p.y, p.z));
  const idx = ShapeUtils.triangulateShape(g.poly.map(([x, y]) => new Vector2(x, y)), []);
  for (const [i, j, k] of idx) for (const z of [h, -h]) push(P(...g.poly[i], z), P(...g.poly[j], z), P(...g.poly[k], z));
  for (let i = 0; i < g.poly.length; i++) {
    const p = g.poly[i], q = g.poly[(i + 1) % g.poly.length];
    push(P(p[0], p[1], -h), P(q[0], q[1], -h), P(q[0], q[1], h), P(p[0], p[1], -h), P(q[0], q[1], h), P(p[0], p[1], h));
  }
  return bodyFromTris(out);
}

/** קוטע את הקטע p→q לחלקים שנמצאים בתוך אחד המשולשים של הפיאה (המשולשים קו-מישוריים עם הקטע) */
function clipToFace(p: Vec3, q: Vec3, f: SeamFace): [number, number][] {
  const ivs: [number, number][] = [], d = sub(q, p);
  for (const t of f.tris) {
    let t0 = 0, t1 = 1;
    const N = norm(cross(sub(t[1], t[0]), sub(t[2], t[0])));
    for (let i = 0; i < 3 && t1 > t0; i++) {
      const V0 = t[i], e = sub(t[(i + 1) % 3], V0), el = len(e);
      if (el < 1e-9) continue;
      const eu = scale(e, 1 / el), nn = cross(N, eu); // פנימה = dot(nn, X−V0) ≥ −TOUCH (משולש מכוון חיובית סביב N)
      const f0 = dot(nn, sub(p, V0)) + 0.05, f1 = dot(nn, d);
      if (Math.abs(f1) < 1e-12) { if (f0 < 0) t1 = t0 - 1; continue; }
      const tt = -f0 / f1;
      if (f1 > 0) t0 = Math.max(t0, tt); else t1 = Math.min(t1, tt);
    }
    if (t1 > t0) ivs.push([Math.max(0, t0), Math.min(1, t1)]);
  }
  ivs.sort((x, y) => x[0] - y[0]);
  const m: [number, number][] = [];
  for (const iv of ivs) { const l = m[m.length - 1]; if (l && iv[0] <= l[1] + 1e-6) l[1] = Math.max(l[1], iv[1]); else m.push([iv[0], iv[1]]); }
  return m;
}

/** קווי מועמד של קצוות הגוף `from` על פיאות הגוף `to` (מגע או מרווח) */
function edgesOnto(from: SeamBody, to: SeamBody, side: 'A' | 'B'): SeamLine[] {
  const res: SeamLine[] = [];
  for (const fa of from.faces) for (const [a, b] of fa.edges) for (const fb of to.faces) {
    const da = dot(fb.n, a) - fb.d, db = dot(fb.n, b) - fb.d;
    let gap = 0, p = a, q = b;
    if (Math.abs(da) <= TOUCH && Math.abs(db) <= TOUCH) {
      // הקצה שוכב במישור הפיאה. אם הגופים באותו כיוון (פיאות חופפות באותה פנים) — אין תפר
      if (dot(fa.n, fb.n) > 0.999) continue;
    } else if (dot(fa.n, fb.n) < -0.999 && Math.abs(da - db) <= TOUCH && Math.abs(da) > TOUCH && Math.abs(da) <= GAP_MAX) {
      // פיאות מקבילות מנוגדות במרחק: מקרינים את הקצה על מישור הפיאה השנייה
      gap = Math.abs(da); p = sub(a, scale(fb.n, da)); q = sub(b, scale(fb.n, db));
    } else continue;
    for (const [t0, t1] of clipToFace(p, q, fb)) {
      const pa = add(a, scale(sub(b, a), t0)), pb = add(a, scale(sub(b, a), t1)), l = len(sub(pb, pa));
      if (l >= MIN_LINE) res.push({ a: pa, b: pb, length: l, gap, side });
    }
  }
  return res;
}

const sameLine = (x: SeamLine, y: SeamLine) => {
  const d = norm(sub(x.b, x.a)), e = sub(y.a, x.a), e2 = sub(y.b, x.a);
  if (Math.abs(Math.abs(dot(d, norm(sub(y.b, y.a)))) - 1) > 1e-3) return false;
  const off = (v: Vec3) => len(sub(v, scale(d, dot(v, d))));
  if (off(e) > 1 || off(e2) > 1) return false;
  const y0 = dot(e, d), y1 = dot(e2, d), lo = Math.min(y0, y1), hi = Math.max(y0, y1), xl = len(sub(x.b, x.a));
  return Math.min(hi, xl) - Math.max(lo, 0) > 0.8 * Math.min(xl, hi - lo);
};

/** כל קווי המגע/המרווח האפשריים בין גוף A לגוף B, בלי כפילויות */
export function seamCandidates(A: SeamBody, B: SeamBody): SeamLine[] {
  const all = [...edgesOnto(A, B, 'A'), ...edgesOnto(B, A, 'B')].sort((x, y) => x.gap - y.gap || y.length - x.length);
  const out: SeamLine[] = [];
  for (const l of all) if (!out.some((o) => sameLine(o, l))) out.push(l);
  return out;
}

/** בחירת משתמש נשמרת כנקודת אמצע + כיוון במערכת האתר (כדי לשרוד שינוי פרמטרים והעתקה לאתר אחר) */
export interface SeamPick { m: [number, number, number]; d: [number, number, number] }
export interface SeamFrame { o: Vec3; e1: Vec3; e2: Vec3; e3: Vec3 }
export const seamFrame = (o: Vec3, u: Vec3, a: Vec3): SeamFrame => { const e1 = norm(u), e3 = norm(cross(e1, a)), e2 = cross(e3, e1); return { o, e1, e2, e3 }; };
const toLocal = (f: SeamFrame, p: Vec3): [number, number, number] => { const v = sub(p, f.o); return [dot(v, f.e1), dot(v, f.e2), dot(v, f.e3)]; };
const dirLocal = (f: SeamFrame, a: Vec3, b: Vec3): [number, number, number] => { const v = norm(sub(b, a)); return [dot(v, f.e1), dot(v, f.e2), dot(v, f.e3)]; };
export const pickOf = (f: SeamFrame, l: SeamLine): SeamPick => ({ m: toLocal(f, scale(add(l.a, l.b), 0.5)), d: dirLocal(f, l.a, l.b) });

export const PICK_TOL = 30;
/** מתאים בחירות שמורות למועמדים נוכחיים; מחזיר את הקווים שנמצאו ואת מספר הבחירות שלא נמצא להן קו */
export function matchPicks(cands: SeamLine[], picks: SeamPick[], f: SeamFrame) {
  const lines: SeamLine[] = []; let missing = 0;
  for (const pk of picks) {
    let best: SeamLine | null = null, bd = PICK_TOL;
    for (const c of cands) {
      const m = toLocal(f, scale(add(c.a, c.b), 0.5)), d = dirLocal(f, c.a, c.b);
      const dd = Math.hypot(m[0] - pk.m[0], m[1] - pk.m[1], m[2] - pk.m[2]), par = Math.abs(d[0] * pk.d[0] + d[1] * pk.d[1] + d[2] * pk.d[2]);
      if (par > 0.95 && dd < bd) { bd = dd; best = c; }
    }
    if (best) { if (!lines.includes(best)) lines.push(best); } else missing++;
  }
  return { lines, missing };
}

/**
 * ברירת מחדל מוצעת: כל קווי המגע (gap = 0) שאינם **פנימיים**. בחתך חלול יש שני מתארים על אותה פיאה (חיצוני ופנימי);
 * קו נחשב פנימי אם יש קו מקביל שחופף לו לפחות חצי מאורכו, במרחק ≤ 15 מ"מ ממנו, וקרוב יותר לשפה החיצונית של הקבוצה.
 * הקווים הפנימיים לא מסומנים מראש אבל נשארים ברשימה לבחירה ידנית. בהיעדר מגע — קבוצת המרווח הקטן ביותר.
 */
export function defaultSeam(cands: SeamLine[]): SeamLine[] {
  const g0 = cands.filter((c) => c.gap === 0);
  const pool = g0.length ? g0 : cands.length ? cands.filter((c) => Math.abs(c.gap - Math.min(...cands.map((x) => x.gap))) < 0.5) : [];
  if (pool.length < 2) return pool;
  const mid = (l: SeamLine) => scale(add(l.a, l.b), 0.5), cen = scale(pool.reduce((s, l) => add(s, mid(l)), { x: 0, y: 0, z: 0 }), 1 / pool.length);
  const inner = (L: SeamLine) => {
    const d = norm(sub(L.b, L.a)), mL = mid(L);
    return pool.some((M) => {
      if (M === L || Math.abs(dot(d, norm(sub(M.b, M.a)))) < 0.999) return false;
      const v = sub(mid(M), mL), perp = sub(v, scale(d, dot(v, d))), off = len(perp);
      if (off <= 0.5 || off > 15 || dot(perp, sub(mL, cen)) <= 0) return false;
      const t0 = dot(sub(M.a, L.a), d), t1 = dot(sub(M.b, L.a), d), ov = Math.min(Math.max(t0, t1), L.length) - Math.max(Math.min(t0, t1), 0);
      return ov >= 0.5 * L.length;
    });
  };
  return pool.filter((l) => !inner(l));
}
