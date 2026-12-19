import type { CustomDetail } from '../model/types';
import type { DetailResult } from './detail';
import { plateViews } from './connSheet';

/**
 * בדיקת חוזק ראשונית של מחבר (6.2) לפי נוסחאות EN 1993-1-8 (טבלה 3.4 וסעיף 4.5.3.3 — שיטה פשוטה לריתוך).
 * **סטטוס: הנוסחאות הוזנו מהכרות עם התקן, ללא גישה לנוסח בסביבת הפיתוח — לא אומתו מול הנוסח.**
 * הבדיקה גסה ושמרנית בכוונה: חלוקת עומס שווה בין ברגים, מרחקי שפה = המינימלי, ללא מומנט, ללא נעילת פלטה/ווב.
 * אינה תכן ואינה אישור מהנדס.
 */
export const CAPACITY_VERIFIED = false;
export const GAMMA_M2 = 1.25;

/** שטח מאמץ As (מ״מ²) לפי קוטר M */
export const BOLT_AS: Record<number, number> = { 12: 84.3, 14: 115, 16: 157, 18: 192, 20: 245, 22: 303, 24: 353, 27: 459, 30: 561 };
export const BOLT_FUB: Record<string, number> = { '4.6': 400, '4.8': 400, '5.6': 500, '5.8': 500, '6.8': 600, '8.8': 800, '10.9': 1000 };
export const STEEL_FU: Record<string, number> = { S235: 360, S275: 430, S355: 490 };
export const WELD_BETA_W: Record<string, number> = { S235: 0.8, S275: 0.85, S355: 0.9 };

export type SteelGrade = 'S235' | 'S275' | 'S355';

/** חוזק גזירה לבורג למישור גזירה (N), הברגה במישור הגזירה */
export const boltShearRd = (d: number, grade: string): number => {
  const as = BOLT_AS[d], fub = BOLT_FUB[grade]; if (!as || !fub) return NaN;
  const av = ['4.6', '5.6', '8.8'].includes(grade) ? 0.6 : 0.5;
  return (av * fub * as) / GAMMA_M2;
};
/** חוזק מתיחה לבורג (N): k2=0.9 */
export const boltTensionRd = (d: number, grade: string): number => {
  const as = BOLT_AS[d], fub = BOLT_FUB[grade]; if (!as || !fub) return NaN;
  return (0.9 * fub * as) / GAMMA_M2;
};
/** מעיכה (N): k1·αb·fu·d·t/γM2 — e1=e2=שפה מינימלית, ללא תנאי מרווח בין ברגים (שמרני) */
export const boltBearingRd = (d: number, d0: number, t: number, e: number, grade: string, steel: SteelGrade): number => {
  const fu = STEEL_FU[steel]!, fub = BOLT_FUB[grade]; if (!fub || d0 <= 0) return NaN;
  const ab = Math.min(e / (3 * d0), fub / fu, 1), k1 = Math.min(2.8 * (e / d0) - 1.7, 2.5);
  if (ab <= 0 || k1 <= 0) return 0;
  return (k1 * ab * fu * d * t) / GAMMA_M2;
};
/** חוזק ריתוך קטנה לכל מ״מ אורך (N/mm): fu/(√3·βw·γM2)·a */
export const weldRdPerMm = (a: number, steel: SteelGrade): number => (STEEL_FU[steel]! / (Math.sqrt(3) * WELD_BETA_W[steel]! * GAMMA_M2)) * a;

export interface CheckRow { id: string; label: string; demand: number; capacity: number; util: number; unit: 'kN'; note?: string }
export interface CheckResult { rows: CheckRow[]; maxUtil: number; ok: boolean; warnings: string[]; verified: boolean }

export interface Loads { V: number; N: number; steel: SteelGrade }

const kN = (n: number) => Math.round((n / 1000) * 100) / 100;
const dist = (p: [number, number], a: [number, number], b: [number, number]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
};

export function checkConn(det: CustomDetail, res: DetailResult, loads: Loads): CheckResult {
  const rows: CheckRow[] = [], warnings: string[] = [];
  const bolts = res.conn.bolts.filter((b) => !b.rod), n = bolts.length;
  const V = Math.max(0, loads.V) * 1000, N = Math.max(0, loads.N) * 1000; // N
  if (n === 0) warnings.push('אין ברגים במחבר — נבדקו הריתוכים בלבד');
  if (n > 0) {
    const groups = new Map<string, { d: number; grade: string; k: number }>();
    for (const b of bolts) { const k = `${b.d}|${b.grade}`; const e = groups.get(k); if (e) e.k++; else groups.set(k, { d: b.d, grade: b.grade, k: 1 }); }
    for (const [, g] of groups) {
      const Fv = boltShearRd(g.d, g.grade), Ft = boltTensionRd(g.d, g.grade);
      if (!Number.isFinite(Fv)) { warnings.push(`M${g.d} ${g.grade}: אין נתוני חוזק בטבלה`); continue; }
      const fv = V / n, ft = N / n;
      rows.push({ id: `shear-M${g.d}-${g.grade}`, label: `גזירה לבורג M${g.d} ${g.grade} (${g.k}×)`, demand: kN(fv), capacity: kN(Fv), util: fv / Fv, unit: 'kN', note: 'מישור גזירה אחד, הברגה במישור' });
      if (N > 0) {
        rows.push({ id: `tension-M${g.d}-${g.grade}`, label: `מתיחה לבורג M${g.d} ${g.grade}`, demand: kN(ft), capacity: kN(Ft), util: ft / Ft, unit: 'kN' });
        rows.push({ id: `inter-M${g.d}-${g.grade}`, label: `אינטראקציה גזירה+מתיחה M${g.d}`, demand: kN(fv), capacity: kN(Fv), util: fv / Fv + ft / (1.4 * Ft), unit: 'kN', note: 'Fv/Fv,Rd + Ft/(1.4·Ft,Rd) ≤ 1' });
      }
    }
    // מעיכה בפלטות: לכל פלטה עם חורים — שפה מינימלית מהחורים אל קו המתאר
    const views = plateViews(det, res);
    const b0 = bolts[0]!;
    for (const v of views) {
      if (!v.holes.length) continue;
      const poly = v.g.poly; let e = Infinity;
      for (const h of v.holes) for (let i = 0; i < poly.length; i++) e = Math.min(e, dist([h.x, h.y], poly[i]!, poly[(i + 1) % poly.length]!));
      const d0 = v.holes[0]!.d, Fb = boltBearingRd(b0.d, d0, v.g.t, e, b0.grade, loads.steel);
      if (!Number.isFinite(Fb)) continue;
      const fv = V / n;
      rows.push({ id: `bearing-${v.id}`, label: `מעיכה בפלטה ${v.id} (t=${Math.round(v.g.t * 10) / 10}, שפה ${Math.round(e * 10) / 10})`, demand: kN(fv), capacity: kN(Fb), util: Fb > 0 ? fv / Fb : Infinity, unit: 'kN', note: 'e1=e2=שפה מינימלית; ללא תנאי מרווח' });
    }
  }
  const welds = res.conn.welds;
  if (welds.length) {
    // שיטה פשוטה: אורך אפקטיבי = אורך − 2a לכל תפר; הכוח השקול V וN משותף בין כל התפרים (שמרני: ללא חלוקה לפי קשיחות)
    let cap = 0; for (const w of welds) cap += weldRdPerMm(w.a, loads.steel) * Math.max(0, w.length - 2 * w.a);
    const F = Math.hypot(V, N);
    rows.push({ id: 'weld-total', label: `ריתוכים (${welds.length}) — שיטה פשוטה, ${loads.steel}`, demand: kN(F), capacity: kN(cap), util: cap > 0 ? F / cap : Infinity, unit: 'kN', note: 'אורך אפקטיבי = אורך − 2a; כוח שקול מול סכום החוזקים' });
  }
  const maxUtil = rows.reduce((m, r) => Math.max(m, r.util), 0);
  return { rows, maxUtil, ok: rows.length > 0 && maxUtil <= 1, warnings, verified: CAPACITY_VERIFIED };
}
