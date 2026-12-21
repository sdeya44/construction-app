/**
 * רכיבי עמוד (EN 1993-1-8 §6.2.6): גזירת פנל, דחיסה רוחבית, מתיחה רוחבית של ווב עמוד I/H מכורס, לא מוקשח.
 * קלט: מומנט מחבר ומידות. טרום-תכן; הנחות מפורטות ב-rules.json (columnWeb.toolSimplifications).
 */
import rules from '../knowledge/rules.json';
import type { SteelName } from './capacity';

const R = rules as any;
export interface IDims { h: number; b: number; tw: number; tf: number; r: number; A: number }
export interface ColInput {
  col: IDims; steel: SteelName; Mj: number; /** kN·m */ z: number; /** זרוע כוחות mm */
  beta: number; conn: 'welded' | 'endplate'; tfb: number; a: number; /** גרון ריתוך אגף/פלטה */ tp?: number; sp?: number; sigmaCom?: number;
}
export interface ColRow { id: string; label: string; ref: string; demand: number; capacity: number; util: number; note?: string }

export const shearAreaI = (c: IDims, eta = 1.2) => Math.max(c.A - 2 * c.b * c.tf + (c.tw + 2 * c.r) * c.tf, eta * (c.h - 2 * c.tf) * c.tw);
export function omega(beta: number, beffTwc: number, Avc: number): number {
  const w1 = 1 / Math.sqrt(1 + 1.3 * (beffTwc / Avc) ** 2), w2 = 1 / Math.sqrt(1 + 5.2 * (beffTwc / Avc) ** 2);
  if (beta <= 0.5) return 1; if (beta < 1) return w1 + 2 * (1 - beta) * (1 - w1); if (beta === 1) return w1; if (beta < 2) return w1 + (beta - 1) * (w2 - w1); return w2;
}
export function columnChecks(i: ColInput): { rows: ColRow[]; notes: string[] } {
  const { col: c, steel } = i, fy = R.steel.grades[steel].fy, g0 = R.gamma.gM0, g1 = 1.0, E = R.columnWeb.E, kN = (n: number) => Math.round(n / 10) / 100;
  const F = i.Mj * 1e6 / i.z, Avc = shearAreaI(c), s = c.r, rows: ColRow[] = [], notes: string[] = [];
  const Vr = 0.9 * fy * Avc / (Math.sqrt(3) * g0);
  rows.push({ id: 'col-shear', label: 'פנל ווב עמוד בגזירה', ref: 'EN 1993-1-8 §6.2.6.1 (6.7)', demand: kN(F), capacity: kN(Vr), util: F / Vr, note: `Avc=${Avc.toFixed(0)} מ"מ² (η=1.2); Vwp,Ed=M/z ללא גזירת עמוד` });
  const bC = i.tfb + 2 * Math.SQRT2 * i.a + 5 * (c.tf + s) + (i.conn === 'endplate' ? (i.sp ?? i.tp ?? 0) : 0);
  const om = omega(i.beta, bC * c.tw, Avc), kwc = i.sigmaCom !== undefined && i.sigmaCom > 0.7 * fy ? 1.7 - i.sigmaCom / fy : 1;
  const dwc = c.h - 2 * (c.tf + c.r), lp = 0.932 * Math.sqrt(bC * dwc * fy / (E * c.tw ** 2)), rho = lp <= 0.72 ? 1 : (lp - 0.2) / lp ** 2;
  const Fc = Math.min(om * kwc * bC * c.tw * fy / g0, om * kwc * rho * bC * c.tw * fy / g1);
  rows.push({ id: 'col-web-comp', label: 'ווב עמוד בדחיסה רוחבית', ref: 'EN 1993-1-8 §6.2.6.2 (6.9)–(6.14), טבלה 6.3', demand: kN(F), capacity: kN(Fc), util: F / Fc, note: `beff=${bC.toFixed(1)}, ω=${om.toFixed(3)}, ρ=${rho.toFixed(3)}, β=${i.beta}${i.sigmaCom === undefined ? ', kwc=1 (σcom,Ed לא ידוע)' : ''}` });
  if (i.conn === 'welded') {
    const bT = i.tfb + 2 * Math.SQRT2 * i.a + 5 * (c.tf + s), omT = omega(i.beta, bT * c.tw, Avc), Ft = omT * bT * c.tw * fy / g0;
    rows.push({ id: 'col-web-tens', label: 'ווב עמוד במתיחה רוחבית (מרותך)', ref: 'EN 1993-1-8 §6.2.6.3 (6.15)–(6.16)', demand: kN(F), capacity: kN(Ft), util: F / Ft, note: `beff,t=${bT.toFixed(1)}, ω=${omT.toFixed(3)}` });
  } else notes.push('מתיחת ווב/כיפוף אגף עמוד במחבר ברגים נבדקים דרך T-stub של אגף העמוד (§6.2.6.4) — לא חושב אוטומטית כאן');
  return { rows, notes };
}
