/**
 * ביקורת מחבר מול כללי התקן המזוקקים (`knowledge/rules.json`). קלט: BuildDTO. פלט: ממצאים עם הפניה לסעיף.
 * זה כלי עזר טרום-תכן לגיאומטריה בלבד (מרווחי ברגים, קדח, ריתוך) — אין בו חישוב עומסים ואין בו אישור הנדסי.
 */
import rules from '../knowledge/rules.json';
import type { BuildDTO } from './contract';

export interface AuditFinding { rule: string; ref: string; severity: 'error' | 'warning' | 'info'; message: string; where: string }
const R = rules as any;

/** מרחק מנקודה לקטע */
function distSeg(px: number, py: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L2)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z;

/** מרווח קדח נומינלי מותר לפי EN 1090-2 טבלה 11 (עגול רגיל), כולל הערה e ל-M12/M14 */
export function maxNormalClearance(d: number, noteE = true): number {
  const row = R.holeClearance.normalRound.find((r: any) => d <= r.dMax);
  const c = row ? row.clr : 3;
  return noteE && d <= 14 ? Math.max(c, 2) : c;
}

export interface HoleGeom { holeId: string; boltId?: string; plate: string; plateId: string; memberId: string; t: number; d0: number; e: number; p: number | null; u: number; v: number }
/** גיאומטריית כל קדח בפלטה: מרחק קצה מינימלי ומרחק מינימלי לקדח שכן (מ"מ) */
export function holeGeometry(b: BuildDTO): HoleGeom[] {
  const out: HoleGeom[] = [];
  for (const p of b.plates) {
    const holes = b.holes.filter((h) => h.memberId === p.memberId && h.source === 'bolt');
    const pts = holes.map((h) => { const rel = { x: h.center.x - p.center.x, y: h.center.y - p.center.y, z: h.center.z - p.center.z }; return { h, u: dot(rel, p.X), v: dot(rel, p.Y) }; });
    for (const q of pts) {
      let e = Infinity; const poly = p.poly;
      for (let i = 0; i < poly.length; i++) e = Math.min(e, distSeg(q.u, q.v, poly[i], poly[(i + 1) % poly.length]));
      let pp: number | null = null;
      for (const o of pts) if (o !== q) { const dd = Math.hypot(q.u - o.u, q.v - o.v); if (pp === null || dd < pp) pp = dd; }
      out.push({ holeId: q.h.id, boltId: q.h.boltId, plate: p.name, plateId: p.id, memberId: p.memberId, t: p.t, d0: q.h.diameter, e, p: pp, u: q.u, v: q.v });
    }
  }
  return out;
}

export function auditBuild(b: BuildDTO): AuditFinding[] {
  const out: AuditFinding[] = [];
  const S = R.spacing, ref33 = 'EN 1993-1-8 טבלה 3.3';
  const boltsById = new Map(b.bolts.map((x) => [x.id, x]));
  // ── קדחים: מרווח מעל המותר ──
  for (const bo of b.bolts) {
    const c = bo.holeD - bo.d;
    const max = maxNormalClearance(bo.d);
    if (!(c <= max + 1e-9)) out.push({ rule: 'HOLE_CLEARANCE', ref: 'EN 1090-2 טבלה 11', severity: bo.anchor ? 'info' : 'warning', where: bo.id,
      message: `מרווח קדח ${c} מ"מ ל-M${bo.d} חורג מהמותר בקדח רגיל (${max}); זה קדח גדול/חריץ ויש לציין זאת במפרט` });
  }
  // ── מרווחי קצה ובין ברגים על כל פלטה ──
  for (const p of b.plates) {
    const holes = b.holes.filter((h) => h.memberId === p.memberId && h.source === 'bolt');
    const pts = holes.map((h) => {
      const rel = { x: h.center.x - p.center.x, y: h.center.y - p.center.y, z: h.center.z - p.center.z };
      return { h, u: dot(rel, p.X), v: dot(rel, p.Y) };
    });
    const poly = p.poly;
    for (const q of pts) {
      if (poly.length < 3) break;
      let e = Infinity;
      for (let i = 0; i < poly.length; i++) e = Math.min(e, distSeg(q.u, q.v, poly[i], poly[(i + 1) % poly.length]));
      const d0 = q.h.diameter, ratio = e / d0;
      if (ratio < S.min.e1 - 1e-9) out.push({ rule: 'EDGE_MIN', ref: ref33, severity: 'error', where: `${p.name}/${q.h.id}`,
        message: `מרחק קצה ${e.toFixed(1)} מ"מ = ${ratio.toFixed(2)}·d0 < ${S.min.e1}·d0 (נדרש ${(S.min.e1 * d0).toFixed(1)}). הערה: קצה ריתוך נמדד כקצה חופשי` });
      const tMax = S.max.edge_exposed;
      if (e > tMax.k * p.t + tMax.add_mm) out.push({ rule: 'EDGE_MAX', ref: ref33, severity: 'info', where: `${p.name}/${q.h.id}`,
        message: `מרחק קצה ${e.toFixed(1)} > 4t+40 (${tMax.k * p.t + tMax.add_mm}); חל רק בפלדה חשופה או בלחיצה` });
    }
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const dd = Math.hypot(pts[i].u - pts[j].u, pts[i].v - pts[j].v), d0 = pts[i].h.diameter;
      const minP = Math.min(S.min.p1, S.min.p2); // בלי סיווג שורה/עמודה — מינימום מתיר ביותר
      if (dd < minP * d0 - 1e-9) out.push({ rule: 'PITCH_MIN', ref: ref33, severity: 'error', where: `${p.name}/${pts[i].h.id}-${pts[j].h.id}`,
        message: `מרחק בין ברגים ${dd.toFixed(1)} מ"מ < ${minP}·d0 (${(minP * d0).toFixed(1)})` });
    }
  }
  // ── ריתוכים ──
  for (const w of b.welds) {
    if (w.a < R.fillet.minThroat_mm) out.push({ rule: 'WELD_THROAT', ref: 'EN 1993-1-8 §4.5.2(2)', severity: 'error', where: w.id, message: `גובה גרון a=${w.a} < ${R.fillet.minThroat_mm} מ"מ` });
    const minL = Math.max(30, 6 * w.a);
    if (w.length > 0 && w.length < minL) out.push({ rule: 'WELD_SHORT', ref: 'EN 1993-1-8 §4.5.1(2)', severity: 'warning', where: w.id, message: `אורך ${w.length.toFixed(0)} < max(30, 6a)=${minL}: אין להניח שהריתוך נושא עומס` });
    const leg = w.a * Math.SQRT2, minLeg = R.fillet.practical.minLeg_mm;
    if (leg < minLeg) out.push({ rule: 'WELD_LEG_PRACTICAL', ref: 'נוהג (הנחה, לא תקן)', severity: 'info', where: w.id, message: `שוק ${leg.toFixed(1)} מ"מ < ${minLeg} (כלל אצבע ייצור)` });
  }
  void boltsById;
  return out;
}
