/**
 * Connection Studio 5.0 — שלב ב': זיהוי פאות, קצוות ונקודות לבחירה במודל.
 * שכבה טהורה (בלי three ובלי מצב): מחשבת מועמדים מתוך `PlateGeom` (פלטות) ו-`memberSolid`/`faceList` (פרופילים),
 * ופונקציות דירוג לפי מרחק מסך. לא משנה מנוע, מודל נתונים או פורמט שמירה — קצה ונקודה הם בחירה בלבד
 * (אפשרות ב'): הם מזינים את הפעולות הקיימות (פלטה על פאה, ריתוך באורך מפורש, קיטום פינה), ואינם נשמרים כ-`DetailRef`.
 */
import { add, cross, dot, len, norm, scale, sub, type Vec3 } from '../core/vec';
import type { Frame, PlateGeom } from '../geometry/detail';
import { faceList, structural } from '../geometry/studioFaces';
import { memberSolid } from '../geometry/solid';
import { localFrame } from '../geometry/frame';
import type { DetailOp, DetailRef, Member } from '../model/types';

export type PickMode = 'face' | 'edge' | 'point';
export interface FaceC { id: string; owner: string; ownerKind: 'plate' | 'member'; label: string; kind: 'z+' | 'z-' | 'side' | 'skin'; frame: Frame; /** מפתח הפאה ב-DetailRef (פלטה: z+/z-; פרופיל: skin:…); פאת עובי — אין */ face?: string; outline: Vec3[]; area?: number }
export interface EdgeC { id: string; owner: string; ownerKind: 'plate' | 'member'; label: string; a: Vec3; b: Vec3; length: number; /** מזהי הפאות הסמוכות */ adj: string[]; idx: number }
export interface PointC { id: string; owner: string; ownerKind: 'plate' | 'member'; label: string; p: Vec3; idx: number; kind: 'vertex' | 'center'; /** פינת מלבן 0..3 (↗ ↖ ↙ ↘ כמו `corners`), לקודקוד פלטה בלבד */ corner?: number; adj: string[] }

const r1 = (x: number) => Math.round(x * 10) / 10;
const world = (g: PlateGeom, x: number, y: number, z: number): Vec3 => add(add(add(g.center, scale(g.X, x)), scale(g.Y, y)), scale(g.Z, z));
const polyArea = (p: [number, number][]) => Math.abs(p.reduce((s, q, i) => { const n = p[(i + 1) % p.length]!; return s + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;

/** פאות פלטה: שני הפנים הגדולים (`z+`/`z-`, כמו `frame()` ב-detail.ts) וארבע-עד-N פאות עובי, אחת לכל צלע של הקונטור. */
export function plateFaces(g: PlateGeom): FaceC[] {
  const out: FaceC[] = [];
  const area = r1(polyArea(g.poly));
  for (const sg of [1, -1] as const) {
    const n = scale(g.Z, sg), e1 = g.Y;
    out.push({ id: `${g.id}|z${sg > 0 ? '+' : '-'}`, owner: g.id, ownerKind: 'plate', kind: sg > 0 ? 'z+' : 'z-', face: sg > 0 ? 'z+' : 'z-', label: `פלטה ${g.id} · פנים ${sg > 0 ? 'עליונות (z+)' : 'תחתונות (z−)'} · ${area} מ״מ²`, area,
      frame: { base: add(g.center, scale(n, g.t / 2)), n, e1, e2: scale(cross(n, e1), g.hand), hand: g.hand },
      outline: g.poly.map(([x, y]) => world(g, x, y, sg * g.t / 2)) });
  }
  const cx = g.poly.reduce((s, q) => s + q[0], 0) / g.poly.length, cy = g.poly.reduce((s, q) => s + q[1], 0) / g.poly.length;
  g.poly.forEach((q, i) => {
    const nx = g.poly[(i + 1) % g.poly.length]!;
    const d = world(g, nx[0], nx[1], 0), a = world(g, q[0], q[1], 0), L = len(sub(d, a));
    if (L < 1e-6) return;
    let n = norm(cross(sub(d, a), g.Z));
    if (dot(n, sub(scale(add(a, d), .5), world(g, cx, cy, 0))) < 0) n = scale(n, -1);
    const e1 = g.Z;
    out.push({ id: `${g.id}|s${i}`, owner: g.id, ownerKind: 'plate', kind: 'side', label: `פלטה ${g.id} · פאת עובי ${i + 1} · ${r1(L)}×${r1(g.t)} מ״מ`, area: r1(L * g.t),
      frame: { base: scale(add(a, d), .5), n, e1, e2: scale(cross(n, e1), g.hand), hand: g.hand },
      outline: [world(g, q[0], q[1], g.t / 2), world(g, nx[0], nx[1], g.t / 2), world(g, nx[0], nx[1], -g.t / 2), world(g, q[0], q[1], -g.t / 2)] });
  });
  return out;
}

/** קצוות פלטה: היקף הפנים העליונות והתחתונות (קטע לכל צלע). הפאות הסמוכות: הפנים וצלע העובי. */
export function plateEdges(g: PlateGeom): EdgeC[] {
  const out: EdgeC[] = [];
  g.poly.forEach((q, i) => {
    const nx = g.poly[(i + 1) % g.poly.length]!, L = Math.hypot(nx[0] - q[0], nx[1] - q[1]);
    if (L < 1e-6) return;
    for (const sg of [1, -1] as const)
      out.push({ id: `${g.id}|e${i}${sg > 0 ? '+' : '-'}`, owner: g.id, ownerKind: 'plate', label: `פלטה ${g.id} · קצה ${i + 1} (${sg > 0 ? 'עליון' : 'תחתון'}) · אורך ${r1(L)} מ״מ`, a: world(g, q[0], q[1], sg * g.t / 2), b: world(g, nx[0], nx[1], sg * g.t / 2), length: r1(L), idx: i, adj: [`${g.id}|z${sg > 0 ? '+' : '-'}`, `${g.id}|s${i}`] });
  });
  return out;
}

/** נקודות פלטה: קודקודי הקונטור (בפנים העליונות) ומרכז הפלטה. */
export function platePoints(g: PlateGeom): PointC[] {
  const out: PointC[] = [{ id: `${g.id}|c`, owner: g.id, ownerKind: 'plate', label: `פלטה ${g.id} · מרכז`, p: g.center, idx: -1, kind: 'center', adj: [] }];
  g.poly.forEach(([x, y], i) => {
    const corner = x >= 0 ? (y >= 0 ? 0 : 3) : (y >= 0 ? 1 : 2);
    out.push({ id: `${g.id}|v${i}`, owner: g.id, ownerKind: 'plate', label: `פלטה ${g.id} · קודקוד ${i + 1} (${r1(x)}, ${r1(y)})`, p: world(g, x, y, g.t / 2), idx: i, kind: 'vertex', corner, adj: [`${g.id}|s${i}`, `${g.id}|s${(i + g.poly.length - 1) % g.poly.length}`] });
  });
  return out;
}

const skinIdx = (key: string) => Number(key.split(':')[3]);

/** קצוות אורך של פרופיל (קודקוד חתך i = צומת פאות i−1 ו-i), גזורים לטווח סביב נקודת האתר. */
export function memberEdges(m: Member, P: Vec3, range = 1200): EdgeC[] {
  if (!structural(m) || m.contour) return [];
  const sol = memberSolid(m.cope ? { ...m, cope: undefined } : m), S = sol.startRing, E = sol.endRing;
  if (!S.length || S.length !== E.length) return [];
  const d = norm(sub(m.end, m.start)), s0 = dot(sub(P, m.start), d), lo = s0 - range, hi = s0 + range;
  const faces = faceList(m, P), n = S.length;
  const fid = (i: number) => faces.find((f) => skinIdx(f.key) === (i + n) % n)?.key;
  const out: EdgeC[] = [];
  for (let i = 0; i < n; i++) {
    const a = S[i]!, b = E[i]!, sa = dot(sub(a, m.start), d), sb = dot(sub(b, m.start), d);
    if (Math.abs(sb - sa) < 1e-6) continue;
    const ta = (lo - sa) / (sb - sa), tb = (hi - sa) / (sb - sa);
    const t0 = Math.max(0, Math.min(1, Math.min(ta, tb))), t1 = Math.max(0, Math.min(1, Math.max(ta, tb)));
    const pa = add(a, scale(sub(b, a), t0)), pb = add(a, scale(sub(b, a), t1));
    const L = len(sub(pb, pa));
    if (L < 1) continue;
    out.push({ id: `${m.id}|e${i}`, owner: m.id, ownerKind: 'member', label: `${m.label} · קצה אורך ${i + 1}`, a: pa, b: pb, length: r1(len(sub(b, a))), idx: i, adj: [fid(i - 1), fid(i)].filter((x): x is string => !!x) });
  }
  return out;
}

/** נקודות פרופיל: קודקודי החתך בתחנת האתר (מוקרנים כמו ב-`faceList`). */
export function memberPoints(m: Member, P: Vec3): PointC[] {
  if (!structural(m) || m.contour) return [];
  const f = localFrame(m), ring = memberSolid(m.cope ? { ...m, cope: undefined } : m).startRing, faces = faceList(m, P), n = ring.length;
  const fid = (i: number) => faces.find((x) => skinIdx(x.key) === (i + n) % n)?.key;
  return ring.map((pt, i) => ({ id: `${m.id}|v${i}`, owner: m.id, ownerKind: 'member' as const, label: `${m.label} · קודקוד חתך ${i + 1}`, p: add(pt, scale(f.ex, dot(sub(P, pt), f.ex))), idx: i, kind: 'vertex' as const, adj: [fid(i - 1), fid(i)].filter((x): x is string => !!x) }));
}

/** פאות פרופיל כמועמדים (מ-`faceList`): מסגרת המשטח ומתאר מלבני סביב נקודה. */
export function memberFaces(m: Member, P: Vec3, around?: Vec3, half = 150): FaceC[] {
  return faceList(m, P).map((f) => {
    const c = around ? add(f.frame.base, scale(f.frame.e1, dot(sub(around, f.frame.base), f.frame.e1))) : f.frame.base, w = f.width / 2;
    const q = (a: number, b: number) => add(add(c, scale(f.frame.e1, a)), scale(f.frame.e2, b));
    return { id: `${m.id}|${f.key}`, owner: m.id, ownerKind: 'member' as const, label: `${m.label} · ${f.label}`, kind: 'skin' as const, face: f.key, frame: f.frame, outline: [q(-half, -w), q(half, -w), q(half, w), q(-half, w)] };
  });
}

export interface Proj { (p: Vec3): { x: number; y: number; depth: number } | null }
/** מרחק נקודה מקטע במסך + פרמטר t לאורך הקטע */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
  return { d: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t };
}
/** קצוות לפי קרבה לסמן (פיקסלים), הקרוב ראשון; `t` = המקום לאורך הקצה. סינון הסתרה — באחריות הקורא. */
export function rankEdges(edges: EdgeC[], proj: Proj, cx: number, cy: number, tol = 9): { edge: EdgeC; d: number; t: number }[] {
  const out: { edge: EdgeC; d: number; t: number }[] = [];
  for (const e of edges) {
    const a = proj(e.a), b = proj(e.b); if (!a || !b) continue;
    const r = segDist(cx, cy, a.x, a.y, b.x, b.y);
    if (r.d <= tol) out.push({ edge: e, d: r.d, t: r.t });
  }
  return out.sort((x, y) => x.d - y.d);
}
export function rankPoints(points: PointC[], proj: Proj, cx: number, cy: number, tol = 11): { point: PointC; d: number }[] {
  const out: { point: PointC; d: number }[] = [];
  for (const p of points) { const q = proj(p.p); if (!q) continue; const d = Math.hypot(cx - q.x, cy - q.y); if (d <= tol) out.push({ point: p, d }); }
  return out.sort((x, y) => x.d - y.d);
}
/** הפאה שהלחיצה פגעה בה (לפי נורמל ומרחק מהמישור) */
export function faceAt(faces: FaceC[], p: Vec3, n: Vec3): FaceC | undefined {
  return faces.filter((f) => dot(n, f.frame.n) > .98 && Math.abs(dot(sub(p, f.frame.base), f.frame.n)) < .25)
    .sort((a, b) => Math.abs(dot(sub(p, a.frame.base), a.frame.n)) - Math.abs(dot(sub(p, b.frame.base), b.frame.n)))[0];
}

/** DetailRef להנחת פלטה על פאה, במקום הלחיצה (לאורך/לרוחב לפי מסגרת הפאה, מעוגל ל-0.1 כמו `pickSkin`) */
export function refOnFace(f: FaceC, on: string, at: Vec3): DetailRef | null {
  if (!f.face) return null;
  const d = sub(at, f.frame.base);
  return { on, face: f.face, along: String(r1(dot(d, f.frame.e1))), across: String(r1(dot(d, f.frame.e2))) };
}

/** תצוגה מקדימה להנחת פלטה ברירת מחדל (ברוחב 80, גובה 120, עובי 10 — כמו `newSkin`): 12 קצוות של התיבה, מספרים שטוחים (6 לקטע) */
export function ghostPlateEdges(fr: Frame, along: number, across: number, w = 80, h = 120, t = 10): number[] {
  const o = add(add(fr.base, scale(fr.e1, along)), scale(fr.e2, across)), c = add(o, scale(fr.n, t / 2));
  const corner = (i: number, j: number, k: number) => add(add(add(c, scale(fr.e2, (i - .5) * w)), scale(fr.e1, (j - .5) * h)), scale(fr.n, (k - .5) * t));
  const out: number[] = [], push = (a: Vec3, b: Vec3) => out.push(a.x, a.y, a.z, b.x, b.y, b.z);
  for (const i of [0, 1]) for (const j of [0, 1]) push(corner(i, j, 0), corner(i, j, 1));
  for (const k of [0, 1]) for (const i of [0, 1]) push(corner(i, 0, k), corner(i, 1, k));
  for (const k of [0, 1]) for (const j of [0, 1]) push(corner(0, j, k), corner(1, j, k));
  return out;
}

/** שינוי פעולת פלטה לקיטום/ביטול קיטום של פינה (שימוש בשדות קיימים `shape`/`ch`/`corners`); null אם לא נתמך (צורה אחרת או פינות פרמטריות) */
export function cornerPatch(op: DetailOp, k: number): { shape: 'rect' | 'cham'; ch: string; corners: [boolean, boolean, boolean, boolean] } | null {
  if (op.k !== 'plate' || op.cornerOn || (op.shape !== 'rect' && op.shape !== 'cham') || k < 0 || k > 3) return null;
  const c = [...op.corners] as [boolean, boolean, boolean, boolean];
  c[k] = !c[k];
  const ch = Number(op.ch) > 0 ? op.ch : '10';
  return { shape: c.some(Boolean) ? 'cham' : 'rect', ch, corners: c };
}

/** פעולת ריתוך באורך מפורש לאורך קצה פלטה (שדות קיימים: `part`, `a`, `len`) */
export function weldOnEdge(e: EdgeC, id: string, a = '5'): Extract<DetailOp, { k: 'weld' }> | null {
  return e.ownerKind === 'plate' ? { k: 'weld', id, part: e.owner, a, site: false, len: String(e.length) } : null;
}

/** בחירה שבוצעה במודל */
export interface Picked5 { mode: PickMode; /** נקודת הלחיצה / הנקודה על הקצה */ at: Vec3; face?: FaceC; edge?: EdgeC; point?: PointC; /** הפאות הסמוכות לקצה/לנקודה (פרופיל) — לפעולות הנחה */ adjFaces: FaceC[] }
/** תצוגה מקדימה לפני אישור: תיבת רפאים (קטעים), קטע מודגש או נקודה */
export interface Preview5 { lines?: number[]; seg?: [Vec3, Vec3]; pt?: Vec3; note: string }
export type Do5 = { k: 'plate'; ref: DetailRef; member: string } | { k: 'weld'; op: Extract<DetailOp, { k: 'weld' }> } | { k: 'corner'; opId: string; patch: NonNullable<ReturnType<typeof cornerPatch>> };
export interface Act5 { id: string; label: string; hint: string; preview: Preview5; run: Do5 }
export interface Env5 { ops: DetailOp[]; mainId: string; hostId?: string; nextWeldId: string }

const onOf = (f: { owner: string; ownerKind: 'plate' | 'member' }, e: Env5) => f.ownerKind === 'plate' ? f.owner : f.owner === e.mainId ? 'main' : f.owner === e.hostId ? 'host' : 'member:' + f.owner;

/** הפעולות שמוצעות לבחירה — כולן דרך פעולות/שדות קיימים; בלי פעולה מתאימה — רשימה ריקה (מידע בלבד) */
export function actionsFor(s: Picked5, e: Env5): Act5[] {
  const out: Act5[] = [];
  const place = (f: FaceC, at: Vec3, label: string, hint: string) => {
    const ref = refOnFace(f, onOf(f, e), at); if (!ref) return;
    out.push({ id: 'plate:' + f.id, label, hint, run: { k: 'plate', ref, member: f.owner }, preview: { lines: ghostPlateEdges(f.frame, Number(ref.along), Number(ref.across)), note: 'פלטה 80×120×10 מ״מ — המידות ניתנות לעריכה אחרי האישור' } });
  };
  if (s.mode === 'face' && s.face) place(s.face, s.at, 'פלטה על הפאה', s.face.ownerKind === 'plate' ? 'פלטה על פאת פלטה, במקום הלחיצה' : 'פלטה על פאת הפרופיל, במקום הלחיצה');
  if (s.mode === 'edge' && s.edge) {
    // ריתוך על קצה נבחר אינו מוצע: מודל הנתונים אינו שומר איזה קצה (אורך בלבד), והתצוגה הייתה מציירת היקף פלטה — ראו הערת 1.150
    s.adjFaces.forEach((f, i) => place(f, s.at, `פלטה על פאה סמוכה ${i + 1}`, f.label));
  }
  if (s.mode === 'point' && s.point) {
    const p = s.point;
    if (p.ownerKind === 'plate' && p.kind === 'vertex' && p.corner !== undefined) {
      const op = e.ops.find((o) => o.id === p.owner), patch = op ? cornerPatch(op, p.corner) : null;
      if (op?.k === 'plate' && patch) { const on = op.corners[p.corner]; out.push({ id: 'corner', label: on ? 'ביטול קיטום הפינה' : 'קיטום הפינה', hint: on ? 'חזרה לפינה ישרה' : `קיטום ${patch.ch} מ״מ (ניתן לעריכה)`, run: { k: 'corner', opId: op.id, patch }, preview: { pt: p.p, note: on ? 'הפינה תחזור לישרה' : `קיטום ${patch.ch} מ״מ בפינה ${p.corner + 1}` } }); }
    }
    if (p.ownerKind === 'member') s.adjFaces.forEach((f, i) => place(f, p.p, `פלטה בפינה — פאה ${i + 1}`, f.label));
  }
  return out;
}
