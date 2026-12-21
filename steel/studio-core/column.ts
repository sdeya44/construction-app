/**
 * רכיבי עמוד (EN 1993-1-8 §6.2.6): גזירת פנל, דחיסה רוחבית, מתיחה רוחבית של ווב עמוד I/H מכורס, לא מוקשח.
 * קלט: מומנט מחבר ומידות. טרום-תכן; הנחות מפורטות ב-rules.json (columnWeb.toolSimplifications).
 */
import rules from '../knowledge/rules.json';
import { tStubRd, type SteelName } from './capacity';

const R = rules as any;
export interface IDims { h: number; b: number; tw: number; tf: number; r: number; A: number }
export interface ColInput {
  col: IDims; steel: SteelName; Mj: number; /** kN·m */ z: number; /** זרוע כוחות mm */
  beta: number; conn: 'welded' | 'endplate'; tfb: number; a: number; /** גרון ריתוך אגף/פלטה */ tp?: number; sp?: number; sigmaCom?: number;
  /** עמוד מוקשח: צלעות רוחביות בשני האזורים (מיושרות לאגפי הקורה), צלע bst×tst (שני צדי הווב), לוח ווב משלים */ stiff?: { transverse?: boolean; bst?: number; tst?: number; supp?: { bs: number; ts: number; sides: 1 | 2 } };
}
export interface ColRow { id: string; label: string; ref: string; demand: number; capacity: number; util: number; note?: string }

export const shearAreaI = (c: IDims, eta = 1.2) => Math.max(c.A - 2 * c.b * c.tf + (c.tw + 2 * c.r) * c.tf, eta * (c.h - 2 * c.tf) * c.tw);
export function omega(beta: number, beffTwc: number, Avc: number): number {
  const w1 = 1 / Math.sqrt(1 + 1.3 * (beffTwc / Avc) ** 2), w2 = 1 / Math.sqrt(1 + 5.2 * (beffTwc / Avc) ** 2);
  if (beta <= 0.5) return 1; if (beta < 1) return w1 + 2 * (1 - beta) * (1 - w1); if (beta === 1) return w1; if (beta < 2) return w1 + (beta - 1) * (w2 - w1); return w2;
}
export function columnChecks(i: ColInput): { rows: ColRow[]; notes: string[] } {
  const { col: c, steel } = i, fy = R.steel.grades[steel].fy, g0 = R.gamma.gM0, g1 = 1.0, E = R.columnWeb.E, kN = (n: number) => Math.round(n / 10) / 100;
  const F = i.Mj * 1e6 / i.z, s = c.r, rows: ColRow[] = [], notes: string[] = [], st = i.stiff, eps = Math.sqrt(235 / fy), sp = st?.supp;
  const suppOk = !!sp && sp.ts >= c.tw && sp.bs <= 40 * eps * sp.ts, Avc = shearAreaI(c) + (suppOk ? sp!.bs * c.tw : 0), twE = suppOk ? (sp!.sides === 2 ? 2 : 1.5) * c.tw : c.tw;
  if (sp) rows.push({ id: 'col-supp-plate', label: 'לוח ווב משלים — תנאי תקינות', ref: 'EN 1993-1-8 §6.2.6.1(6),(8)–(13)', demand: Math.max(c.tw / sp.ts, sp.bs / (40 * eps * sp.ts)), capacity: 1, util: Math.max(c.tw / sp.ts, sp.bs / (40 * eps * sp.ts)), note: `ts≥tw ו-bs≤40ε·ts; אותה פלדה, ריתוך לכוח הפועל וקצוות לפי 6.2.6.1(9)–(10),(12) — באחריות המהנדס; ${suppOk ? 'Avc+=bs·tw, tw,eff=' + twE / c.tw + '·tw' : 'לא נלקח בחשבון'}` });
  const Mfc = 0.25 * c.b * c.tf * c.tf * fy / g0, Vadd = st?.transverse ? 2 * Mfc / i.z : 0;
  const Vr = 0.9 * fy * Avc / (Math.sqrt(3) * g0) + Vadd;
  rows.push({ id: 'col-shear', label: 'פנל ווב עמוד בגזירה', ref: 'EN 1993-1-8 §6.2.6.1 (6.7)', demand: kN(F), capacity: kN(Vr), util: F / Vr, note: `Avc=${Avc.toFixed(0)} מ"מ² (η=1.2); Vwp,Ed=M/z ללא גזירת עמוד` + (Vadd ? `; Vwp,add=${kN(Vadd)} kN (6.8, Mpl,st=0 שמרני, ds=z)` : '') });
  const bC = i.tfb + 2 * Math.SQRT2 * i.a + 5 * (c.tf + s) + (i.conn === 'endplate' ? (i.sp ?? i.tp ?? 0) : 0);
  const om = omega(i.beta, bC * c.tw, Avc), kwc = i.sigmaCom !== undefined && i.sigmaCom > 0.7 * fy ? 1.7 - i.sigmaCom / fy : 1;
  const dwc = c.h - 2 * (c.tf + c.r), lp = 0.932 * Math.sqrt(bC * dwc * fy / (E * c.tw ** 2)), rho = lp <= 0.72 ? 1 : (lp - 0.2) / lp ** 2;
  const Fc = Math.min(om * kwc * bC * twE * fy / g0, om * kwc * rho * bC * twE * fy / g1);
  const stF = st?.transverse && st.bst && st.tst;
  if (st?.transverse && !stF) notes.push('צלעות רוחביות סומנו אך לא הוזנו bst ו-tst — ווב עמוד לא נבדק');
  if (stF) {
    const Ast = 2 * st!.bst! * st!.tst!, Rst = Ast * fy / g0, cls = st!.bst! / st!.tst!;
    rows.push({ id: 'col-stiffener', label: 'צלעות רוחביות בדחיסה/מתיחה (ווב לא נלקח בחשבון)', ref: 'EN 1993-1-8 §6.2.6.2(4)–(5), 6.2.6.3(5)–(6); EN 1993-1-1 §6.2.4', demand: kN(F), capacity: kN(Rst), util: F / Rst, note: `2·${st!.bst}×${st!.tst}, התנגדות פלסטית בלבד — ביצלול/הערכת חתך אפקטיבי וריתוך הצלעות באחריות המהנדס` });
    rows.push({ id: 'col-stiffener-class', label: 'צלעות: bst/tst מול 14ε (בליטה, מחלקה 3)', ref: 'EN 1993-1-1 טבלה 5.2', demand: Math.round(cls * 10) / 10, capacity: Math.round(14 * eps * 10) / 10, util: cls / (14 * eps), note: 'בליטה לחוץ' });
    if (i.conn === 'welded') notes.push('צלעות מיושרות לאגפי הקורה (חובה בחיבור מרותך)'); else notes.push('בחיבור ברגים הצלע בדחיסה מיושרת למרכז אגף הקורה (6.2.6.2(5))');
    return { rows, notes };
  }
  rows.push({ id: 'col-web-comp', label: 'ווב עמוד בדחיסה רוחבית', ref: 'EN 1993-1-8 §6.2.6.2 (6.9)–(6.14), טבלה 6.3', demand: kN(F), capacity: kN(Fc), util: F / Fc, note: `${twE !== c.tw ? 'tw,eff=' + twE.toFixed(1) + ', ' : ''}beff=${bC.toFixed(1)}, ω=${om.toFixed(3)}, ρ=${rho.toFixed(3)}, β=${i.beta}${i.sigmaCom === undefined ? ', kwc=1 (σcom,Ed לא ידוע)' : ''}` });
  if (i.conn === 'welded') {
    const bT = i.tfb + 2 * Math.SQRT2 * i.a + 5 * (c.tf + s), omT = omega(i.beta, bT * c.tw, Avc), Ft = omT * bT * c.tw * fy / g0;
    rows.push({ id: 'col-web-tens', label: 'ווב עמוד במתיחה רוחבית (מרותך)', ref: 'EN 1993-1-8 §6.2.6.3 (6.15)–(6.16)', demand: kN(F), capacity: kN(Ft), util: F / Ft, note: `beff,t=${bT.toFixed(1)}, ω=${omT.toFixed(3)}` });
  } else notes.push('מתיחת ווב/כיפוף אגף עמוד במחבר ברגים נבדקים דרך T-stub של אגף העמוד (§6.2.6.4) — לא חושב אוטומטית כאן');
  return { rows, notes };
}

/** כיפוף אגף עמוד מכורס לא מוקשח, חיבור ברגים (EN 1993-1-8 §6.2.6.4.1): שורת 2 ברגים פנימית, T-stub לפי טבלאות 6.2 ו-6.4 */
export function columnFlangeBending(c: IDims, steel: SteelName, w: number, boltFt: number, Fd: number, stiffened = false): ColRow | string {
  const m = (w - c.tw) / 2 - 0.8 * c.r, e = (c.b - w) / 2;
  if (!(m > 0) || !(e > 0)) return `גאומטריית אגף לא תקפה (m=${m.toFixed(1)}, e=${e.toFixed(1)}) — מכוון ברגים רחב/צר מדי לעמוד`;
  const cp = 2 * Math.PI * m, nc = stiffened ? 4.45 * m : 4 * m + 1.25 * e, T = tStubRd(Math.min(cp, nc), nc, m, e, c.tf, steel, 2 * boltFt);
  return { id: 'col-flange-bend', label: `אגף עמוד בכיפוף (T-stub, מצב ${T.mode})`, ref: stiffened ? 'EN 1993-1-8 §6.2.6.4.1, טבלאות 6.2 ו-6.5 (שורה סמוכה לצלע), איור 6.11' : 'EN 1993-1-8 §6.2.6.4.1, טבלאות 6.2 ו-6.4', demand: Math.round(Fd / 10) / 100, capacity: Math.round(T.F / 10) / 100, util: Fd / T.F, note: `w=${w.toFixed(0)}, m=${m.toFixed(1)}, e=${e.toFixed(1)}, leff1=${Math.min(cp, nc).toFixed(0)}, leff2=${nc.toFixed(0)} (${stiffened ? 'שורה סמוכה לצלע, α=4.45 חסם תחתון' : 'שורה פנימית'}, 2 ברגים)` };
}
/** אגף קורה ווב בדחיסה (§6.2.6.7): Fc,fb,Rd = Mc,Rd/(h-tfb), Mc,Rd=Wel·fy/γM0 (שמרני) */
export function beamFlangeCompression(h: number, tfb: number, Wel: number, steel: SteelName, Fd: number): ColRow {
  const F = Wel * R.steel.grades[steel].fy / R.gamma.gM0 / (h - tfb);
  return { id: 'beam-flange-comp', label: 'אגף וווב קורה בדחיסה', ref: 'EN 1993-1-8 §6.2.6.7', demand: Math.round(Fd / 10) / 100, capacity: Math.round(F / 10) / 100, util: Fd / F, note: 'Wel (שמרני)' };
}
