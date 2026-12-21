/**
 * בדיקת קיבולת מחבר (טרום-תכן) לפי EN 1993-1-8:2005 — ערכים מ-`knowledge/rules.json` (verified מול ה-PDF).
 * הנחות שמרניות/פשטניות מוצהרות בפלט (`assumptions`), ומה שלא נבדק מפורש ב-`notChecked`. אינו אישור מהנדס.
 */
import rules from '../knowledge/rules.json';
import type { BuildDTO } from './contract';
import { holeGeometry, maxNormalClearance } from './audit';

const R = rules as any;
export type SteelName = 'S235' | 'S275' | 'S355';
export interface CapacityInput {
  steel: SteelName; V: number; N: number; // kN
  /** מומנט בטווח מישור קבוצת הברגים (kN·m); 0 = ללא */ M?: number
  /** הפלטה מתכופפת תחת מתיחת הברגים (פלטת קצה/אגף): מפעיל T-stub */ plateBending?: boolean
  category: 'A' | 'B' | 'C'; frictionClass?: 'A' | 'B' | 'C' | 'D';
  /** לוח גיבוי ב-T-stub: עובי (מ"מ), אותה פלדה; טבלה 6.2 מצב 1 */ backingPlateT?: number;
  /** אקסצנטריות ריתוך: מרחק (מ"מ) בין קו פעולת V למרכז כובד קבוצת התפרים, ומומנט נוסף Mw (kN·m) */ weldEcc?: { e: number; Mw?: number };
  /** עייפות EN 1993-1-9: טווחי כוח שקולים ל-2·10^6 מחזורים (kN, שיא-לשיא), γMf (טבלה 3.1), γFf */ fatigue?: { dV: number; dN: number; gammaMf?: number; gammaFf?: number; /** סוג חיבור לפלטות: preloaded2 (מכוסה כפול, מורכב מראש) / preloaded1 (חד-צדדי מורכב) / bearing (ברגים רגילים) */ joint?: 'preloaded2' | 'preloaded1' | 'bearing' };
}
export interface CapRow { id: string; label: string; ref: string; demand: number; capacity: number; util: number; unit: 'kN' | 'kN/bolt' | 'MPa'; note?: string }
export interface CapacityResult { rows: CapRow[]; maxUtil: number; ok: boolean; assumptions: string[]; notChecked: string[]; warnings: string[]; verifiedRules: boolean }

const kN = (n: number) => Math.round((n / 1000) * 100) / 100;
const gM2 = () => R.gamma.gM2, gM3 = () => R.gamma.gM3;
const alphaV = (g: string) => (R.bolts.alphaV['0.6'].includes(g) ? 0.6 : 0.5);

export const boltFv = (d: number, g: string) => alphaV(g) * R.bolts.grades[g][1] * R.boltAs.values[d] / gM2();
export const boltFt = (d: number, g: string) => R.bolts.k2 * R.bolts.grades[g][1] * R.boltAs.values[d] / gM2();
export const boltFpC = (d: number, g: string) => 0.7 * R.bolts.grades[g][1] * R.boltAs.values[d];
export function boltFb(d: number, d0: number, t: number, e: number, p: number | null, g: string, steel: SteelName, holeFactor = 1): number {
  const fu = R.steel.grades[steel].fu, fub = R.bolts.grades[g][1];
  const ad = Math.min(e / (3 * d0), p === null ? Infinity : p / (3 * d0) - 0.25);
  const ab = Math.min(ad, fub / fu, 1);
  const k1 = Math.min(2.8 * e / d0 - 1.7, p === null ? Infinity : 1.4 * p / d0 - 1.7, 2.5);
  if (ab <= 0 || k1 <= 0) return 0;
  return holeFactor * k1 * ab * fu * d * t / gM2();
}
export const boltDm = (d: number): number | null => R.punching.dm.values[String(d)] ?? null;
/** Bp,Rd — עקיצה דרך הפלטה (טבלה 3.4) */
export const boltBp = (d: number, tp: number, steel: SteelName): number => { const dm = boltDm(d); return dm === null ? NaN : 0.6 * Math.PI * dm * tp * R.steel.grades[steel].fu / gM2(); };
/** Block tearing לפי 3.10.2: ecc=true → משוואה 3.10 (אקסצנטרי), אחרת 3.9 */
export const blockTearingRd = (Ant: number, Anv: number, steel: SteelName, ecc: boolean): number => {
  const g = R.steel.grades[steel]; return (ecc ? 0.5 : 1) * g.fu * Ant / gM2() + (1 / Math.sqrt(3)) * g.fy * Anv / R.gamma.gM0;
};
export interface TStub { mode: 1 | 2 | 3; F: number; F1: number; F2: number; F3: number; n: number; Lb_ok?: boolean }
/** T-stub לפי טבלה 6.2 (שיטה 1, ללא לוחות גיבוי, עם פריינג): leff1,leff2 במ"מ, m,e במ"מ, tf, fy; sumFt (N) לכל הברגים ב-T-stub */
export const tStubRd = (leff1: number, leff2: number, m: number, e: number, tf: number, steel: SteelName, sumFt: number, tbp = 0): TStub => {
  const fy = R.steel.grades[steel].fy, g0 = R.gamma.gM0, n = Math.min(e, 1.25 * m);
  const Mpl1 = 0.25 * leff1 * tf * tf * fy / g0, Mpl2 = 0.25 * leff2 * tf * tf * fy / g0;
  const Mbp = tbp > 0 ? 0.25 * leff1 * tbp * tbp * fy / g0 : 0, F1 = (4 * Mpl1 + 2 * Mbp) / m, F2 = (2 * Mpl2 + n * sumFt) / (m + n), F3 = sumFt, F = Math.min(F1, F2, F3);
  return { mode: F === F1 ? 1 : F === F2 ? 2 : 3, F, F1, F2, F3, n };
};
/** אפקט קבוצת שורות (טבלה 6.6, "חלק מקבוצה"): שורות לפי מרחק מהריתוך; הראשונה "מתחת לאגף" (α=4.45 חסם תחתון), אמצעיות "פנימיות", אחרונה "קצה אחר". מחזיר את תת-הקבוצה הרציפה (≥2 שורות) בעלת הניצולות הגבוהה ביותר בעומס אחיד לברג */
type RowInfo = { m: number; e: number; mRaw: number; Ft: number; t: number };
const ALPHA = 4.45; // איור 6.11 — עקומה תחתונה (שמרני)
function rowsByDistance(info: RowInfo[]): RowInfo[][] { const rowsOf: RowInfo[][] = []; for (const q of [...info].sort((a, b) => a.mRaw - b.mRaw)) { const last = rowsOf[rowsOf.length - 1]; if (last && Math.abs(last[0].mRaw - q.mRaw) < 0.5) last.push(q); else rowsOf.push([q]); } return rowsOf; }
/** T-stub של שורות i..j (טבלה 6.6): i=j → שורה בודדת (ראשונה: αm; אחרת 4m+1.25e), אחרת קבוצה. tbp = לוח גיבוי */
function groupT(rowsOf: RowInfo[][], i: number, j: number, steel: SteelName, tbp: number) {
  let cp = 0, nc = 0, holes = 0, mG = 0, eG = Infinity, Ft = 0; const t = rowsOf[i][0].t;
  for (let r = i; r <= j; r++) {
    const q = rowsOf[r], k = q.length / 2, m = Math.max(...q.map((x) => x.m)), e = Math.min(...q.map((x) => x.e));
    let c: number, n: number;
    if (i === j) { c = 2 * Math.PI * m; n = i === 0 ? ALPHA * m : 4 * m + 1.25 * e; } else {
      const pa = r > i ? rowsOf[r][0].mRaw - rowsOf[r - 1][0].mRaw : Infinity, pb = r < j ? rowsOf[r + 1][0].mRaw - rowsOf[r][0].mRaw : Infinity, p = Math.min(pa, pb), first = r === i && i === 0, last = r === j;
      if (first) { c = Math.PI * m + p; n = 0.5 * p + ALPHA * m - (2 * m + 0.625 * e); } else if (last || r === i) { c = Math.PI * m + p; n = 2 * m + 0.625 * e + 0.5 * p; } else { c = 2 * p; n = p; }
    }
    cp += c * k; nc += n * k; holes += q.length; mG = Math.max(mG, m); eG = Math.min(eG, e); Ft += q.reduce((a, x) => a + x.Ft, 0);
  }
  if (!(nc > 0) || !(mG > 0)) return null; const l1 = Math.min(nc, cp); return { T: tStubRd(l1, nc, mG, eG, t, steel, Ft, tbp), holes, l1, l2: nc, m: mG, e: eG };
}
/** אפקט קבוצת שורות (טבלה 6.6, "חלק מקבוצה"). מחזיר את תת-הקבוצה הרציפה (≥2 שורות) בעלת הניצולות הגבוהה ביותר בעומס אחיד לברג */
export function tStubGroups(info: RowInfo[], steel: SteelName, tbp = 0): { from: number; to: number; holes: number; T: TStub; l1: number; l2: number; m: number; e: number } | null {
  const rowsOf = rowsByDistance(info); if (rowsOf.length < 2) return null; let best: { from: number; to: number; holes: number; T: TStub; l1: number; l2: number; m: number; e: number; load: number } | null = null;
  for (let i = 0; i < rowsOf.length - 1; i++) for (let j = i + 1; j < rowsOf.length; j++) { const g = groupT(rowsOf, i, j, steel, tbp); if (!g) continue; const load = g.holes / g.T.F; if (!best || load > best.load) best = { from: i, to: j, ...g, load }; }
  return best;
}
/** חלוקת כוח בין שורות (EN 1993-1-8 §6.2.7.2(7)): שורות לפי סדר מרחק מהריתוך; Ftr = min(בודדת, קבוצה x..r פחות הכוחות של שורות x..r−1). מחזיר קיבולות לשורה וסכומן */
export function tStubDistribution(info: RowInfo[], steel: SteelName, tbp = 0): { rows: { holes: number; Ft: number; individual: number }[]; total: number } | null {
  const rowsOf = rowsByDistance(info); if (!rowsOf.length) return null; const Ftr: number[] = [], out: { holes: number; Ft: number; individual: number }[] = [];
  for (let r = 0; r < rowsOf.length; r++) {
    const ind = groupT(rowsOf, r, r, steel, tbp); if (!ind) return null; let cap = ind.T.F;
    for (let x = 0; x < r; x++) { const g = groupT(rowsOf, x, r, steel, tbp); if (!g) continue; let prev = 0; for (let j = x; j < r; j++) prev += Ftr[j]; cap = Math.min(cap, g.T.F - prev); }
    cap = Math.max(0, cap); Ftr.push(cap); out.push({ holes: rowsOf[r].length, Ft: cap, individual: ind.T.F });
  }
  return { rows: out, total: Ftr.reduce((a, b) => a + b, 0) };
}
/** T-stub תחת N ו-M (מישור הברגים): חלוקת כוחות בין שורות — שני כיוונים אפשריים (ציר סיבוב בשורה הרחוקה/הקרובה לריתוך) ומקסימום; כל שורה מול Ftr של חלוקת הכוח.
 *  שיווי משקל: סיבוב סביב שורת הקצה: f_i=f0·d_i, f0=(M+N·dc)/Σ h_i d_i²; לחלופין אלסטי סביב מרכז הקבוצה (כשכל הברגים במתיחה). N,M ב-N, N·mm (לכל הפלטה). */
export function tStubMoment(info: RowInfo[], steel: SteelName, tbp: number, Np: number, Mp: number): { maxUtil: number; boltMax: number; rows: { F: number; cap: number; orient: 'A' | 'B' }[] } | null {
  const rowsOf0 = rowsByDistance(info); if (rowsOf0.length < 2 || !(Mp > 0)) return null; const out: { F: number; cap: number; orient: 'A' | 'B' }[] = []; let boltMax = 0;
  for (const orient of ['A', 'B'] as const) {
    const rowsOf = orient === 'A' ? rowsOf0 : [...rowsOf0].reverse().map((q) => q.map((x) => ({ ...x, mRaw: -x.mRaw }))), ds = tStubDistribution(rowsOf.flat(), steel, tbp); if (!ds) return null;
    const y = rowsOf.map((q) => q[0].mRaw), h = rowsOf.map((q) => q.length), yNA = y[y.length - 1], d = y.map((v) => yNA - v), nb = h.reduce((a, b) => a + b, 0), yc = y.reduce((a, v, i) => a + v * h[i], 0) / nb;
    const sd2 = d.reduce((a, v, i) => a + h[i] * v * v, 0), f0 = (Mp + Np * (yNA - yc)) / sd2; const fA = d.map((v) => Math.max(0, f0 * v)); // לכל ברג
    const sc2 = y.reduce((a, v, i) => a + h[i] * (v - yc) ** 2, 0), fB = y.map((v) => Math.max(0, Np / nb + Mp * (yc - v) / sc2)); // אלסטי סביב מרכז
    rowsOf.forEach((_, i) => { const f = Math.max(fA[i], fB[i]); boltMax = Math.max(boltMax, f); out.push({ F: f * h[i], cap: ds.rows[i].Ft, orient }); });
  }
  return { maxUtil: Math.max(...out.map((r) => (r.cap > 0 ? r.F / r.cap : Infinity))), boltMax, rows: out };
}
export const weldFvwd = (steel: SteelName) => R.steel.grades[steel].fu / (Math.sqrt(3) * R.steel.grades[steel].betaW * gM2());

export function capacityCheck(b: BuildDTO, inp: CapacityInput): CapacityResult {
  const rows: CapRow[] = [], warnings: string[] = [];
  const V = Math.max(0, inp.V) * 1000, N = Math.max(0, inp.N) * 1000;
  const bolts = b.bolts.filter((x) => !x.anchor), n = bolts.length;
  const assumptions = [
    'חלוקה שווה של V ו-N בין כל הברגים; מומנט (אם הוזן) בשיטה וקטורית אלסטית עם סכום שמרני של גודלי הכוחות; ללא גמישות.',
    'כל ה-N נחשב מתיחה בברגים; כל ה-V גזירה במישור גזירה אחד, הברגה במישור הגזירה (שמרני).',
    'מעיכה: מרחק קצה ומרחק לקדח שכן הם המינימליים בפלטה (כיוון הכוח לא ידוע) — שמרני. פלדת הפלטות = הדרגה שנבחרה.',
    'ריתוך: שיטה פשוטה §4.5.3.3, כוח שקול F=√(V²+N²) מול סכום חוזקי כל התפרים (ללא קשיחות/אקסצנטריות).',
    `γM2=${gM2()}, γM3=${gM3()} (ערכים מומלצים של EN לפי החלטת המשתמש; הנספח הלאומי ת"י 1225 לא זמין ולא נבדק).`,
  ];
  const notChecked = [
    'מעיכה בחתכי פרופיל (עמוד/קורה/אלכסון) — מרחקי קצה בפרופיל לא מחושבים',
    'Block tearing באלמנטי הפרופיל (קורה/עמוד); כיוון הכוח מניח מקביל לציר הארוך של הקבוצה', 'T-stub: צלעות; מומנט — ציר סיבוב בשורת הקצה (ללא אזור דחיסה בפועל); α=4.45 (חסם תחתון); לוח גיבוי — רק אם הוזן עובי (אותה פלדה, אורכו לפי 6.2.4); כלל 1.9·Ft,Rd (§6.2.7.2(9)) לא מופעל',
    'אקסצנטריות בריתוך נבדקת רק אם הוזנו e/Mw; חלוקת עומס לא אחידה ביחס לקשיחות תפרים — לא', 'בדיקות אלמנט: עמוד/קורה (צוואר, ווב, אגף מקומי), ייצוב פלטות',
    'ביטון/עיגון בבסיסי עמודים (EN 1992-4)', 'קטגוריית ביצוע (EXC) ודרישות EN 1090-2', 'הנספח הלאומי ת"י 1225 (לא זמין — נעשה שימוש בערכים המומלצים של EN)',
  ];
  if (!n && !b.welds.length) warnings.push('אין ברגים וריתוכים לבדיקה');
  const geoms = holeGeometry(b), byBolt = new Map<string, typeof geoms>();
  for (const g of geoms) if (g.boltId) byBolt.set(g.boltId, [...(byBolt.get(g.boltId) ?? []), g]);
  // מומנט בקבוצת ברגים: שיטה וקטורית אלסטית, סכום שמרני של גודלי הכוחות
  const M = Math.max(0, inp.M ?? 0) * 1e6; let cx = 0, cy = 0, cz = 0;
  for (const x of bolts) { cx += x.head.x / (n || 1); cy += x.head.y / (n || 1); cz += x.head.z / (n || 1); }
  const rOf = (x: (typeof bolts)[number]) => Math.hypot(x.head.x - cx, x.head.y - cy, x.head.z - cz);
  const Ip = bolts.reduce((a, x) => a + rOf(x) ** 2, 0);
  if (M > 0 && !(Ip > 0)) warnings.push('מומנט הוגדר אך לקבוצת הברגים אין פיזור (Ip=0)');
  const fvOf = (x: (typeof bolts)[number]) => n ? V / n + (M > 0 && Ip > 0 ? M * rOf(x) / Ip : 0) : 0;
  const groups = new Map<string, typeof bolts>();
  for (const x of bolts) groups.set(`${x.d}|${x.grade}`, [...(groups.get(`${x.d}|${x.grade}`) ?? []), x]);
  for (const [, gb] of groups) {
    const { d, grade } = gb[0]; const lab = `M${d} ${grade} (${gb.length}×)`;
    if (!R.boltAs.values[d] || !R.bolts.grades[grade]) { warnings.push(`M${d} ${grade}: אין נתוני חוזק ב-rules.json`); continue; }
    const fv = Math.max(...gb.map(fvOf)), ft = N / n;
    // אורך מפרק
    let Lj = 0; for (const a of bolts) for (const c of bolts) Lj = Math.max(Lj, Math.hypot(a.head.x - c.head.x, a.head.y - c.head.y, a.head.z - c.head.z));
    const bLf = Lj > 15 * d ? Math.min(1, Math.max(R.longJoint.min, 1 - (Lj - 15 * d) / (200 * d))) : 1;
    const Fv = boltFv(d, grade) * bLf, Ft = boltFt(d, grade);
    rows.push({ id: `shear-${d}-${grade}`, label: `גזירה בבורג ${lab}${M > 0 ? ' (כולל מומנט)' : ''}`, ref: 'EN 1993-1-8 טבלה 3.4' + (bLf < 1 ? ' + §3.8 (βLf=' + bLf.toFixed(2) + ')' : ''), demand: kN(fv), capacity: kN(Fv), util: fv / Fv, unit: 'kN/bolt' });
    if (N > 0) {
      rows.push({ id: `tension-${d}-${grade}`, label: `מתיחה בבורג ${lab}`, ref: 'EN 1993-1-8 טבלה 3.4', demand: kN(ft), capacity: kN(Ft), util: ft / Ft, unit: 'kN/bolt' });
      rows.push({ id: `inter-${d}-${grade}`, label: `גזירה+מתיחה ${lab}`, ref: 'EN 1993-1-8 טבלה 3.4', demand: kN(fv), capacity: kN(Fv), util: fv / Fv + ft / (1.4 * Ft), unit: 'kN/bolt', note: 'Fv/Fv,Rd + Ft/(1.4Ft,Rd) ≤ 1' });
    }
    // מעיכה לכל בורג בשכבות פלטה
    let worst: CapRow | null = null;
    for (const x of gb) for (const gm of byBolt.get(x.id) ?? []) {
      const over = x.holeD - x.d > maxNormalClearance(x.d, true) + 1e-9;
      const Fb = boltFb(x.d, gm.d0, gm.t, gm.e, gm.p, x.grade, inp.steel, over ? R.bolts.bearingReduction.oversize : 1);
      const u = Fb > 0 ? fv / Fb : Infinity;
      if (!worst || u > worst.util) worst = { id: `bearing-${d}-${grade}`, label: `מעיכה ${lab} — פלטה ${gm.plate} (t=${gm.t}, e=${gm.e.toFixed(1)}${gm.p ? ', p=' + gm.p.toFixed(1) : ''})`, ref: 'EN 1993-1-8 טבלה 3.4' + (over ? ' (×0.8 קדח גדול)' : ''), demand: kN(fv), capacity: kN(Fb), util: u, unit: 'kN/bolt' };
    }
    if (worst) rows.push(worst);
    // החלקה
    if (inp.category !== 'A') {
      if (!['8.8', '10.9'].includes(grade)) warnings.push(`קטגוריה ${inp.category} דורשת 8.8/10.9 — ${lab} אינו מתאים`);
      else {
        const mu = R.slip.mu[inp.frictionClass ?? 'B'], over = gb.some((x) => x.holeD - x.d > maxNormalClearance(x.d, true));
        const ks = over ? R.slip.ks.oversizeOrShortSlotPerp : R.slip.ks.normal, planes = 1;
        const gm3 = inp.category === 'B' ? R.gamma.gM3ser : gM3();
        const Fs = ks * planes * mu * (boltFpC(d, grade) - 0.8 * ft) / gm3;
        rows.push({ id: `slip-${d}-${grade}`, label: `אי-החלקה (קטגוריה ${inp.category}) ${lab}`, ref: 'EN 1993-1-8 §3.9, משוואה 3.6/3.8, טבלאות 3.6, 3.7', demand: kN(fv), capacity: kN(Fs), util: Fs > 0 ? fv / Fs : Infinity, unit: 'kN/bolt', note: `μ=${mu} (משטח ${inp.frictionClass ?? 'B'}), ks=${ks}, Fp,C=${kN(boltFpC(d, grade))} kN${inp.category === 'B' ? '; העומס חייב להיות עומס שירות (SLS)' : ''}` });
      }
    }
  }
  // עקיצה Bp,Rd (רק כשיש מתיחה)
  if (N > 0) for (const [, gb] of groups) {
    const { d, grade } = gb[0]; const tp = Math.min(...gb.flatMap((x) => (byBolt.get(x.id) ?? []).map((g) => g.t)));
    if (!Number.isFinite(tp)) { notChecked.push(`Bp,Rd M${d}: אין פלטה מזוהה בברגים`); continue; }
    const Bp = boltBp(d, tp, inp.steel), ft = N / n;
    if (!Number.isFinite(Bp)) { warnings.push(`Bp,Rd: אין dm ל-M${d} ב-rules.json`); continue; }
    rows.push({ id: `punch-${d}-${grade}`, label: `עקיצה Bp,Rd M${d} (t=${tp})`, ref: 'EN 1993-1-8 טבלה 3.4', demand: kN(ft), capacity: kN(Bp), util: ft / Bp, unit: 'kN/bolt', note: 'dm מראש ISO 4014 (שמרני), ללא דסקית' });
  }
  // block tearing: פלטה עם כל הקדחים בשורה אחת (3.10.2, אקסצנטרי)
  const plates = new Map<string, typeof geoms>(); for (const g of geoms) plates.set(g.plateId, [...(plates.get(g.plateId) ?? []), g]);
  const gradeFy = R.steel.grades[inp.steel];
  for (const [, hs] of plates) {
    if (hs.length < 2 || V <= 0) continue;
    const pl = b.plates.find((x) => x.id === hs[0].plateId)!, t = hs[0].t, d0 = hs[0].d0;
    const us = hs.map((h) => h.u), vs = hs.map((h) => h.v), spanU = Math.max(...us) - Math.min(...us), spanV = Math.max(...vs) - Math.min(...vs);
    const axis = spanV >= spanU ? 'v' : 'u';
    if (Math.min(spanU, spanV) > 0.5) { // רב-שורתי: שני גושים אפשריים (מינימום) — §3.10.2 מש' 3.10 (אקסצנטרי, שמרני)
      const al = hs.map((h) => (axis === 'v' ? h.v : h.u)), pe = hs.map((h) => (axis === 'v' ? h.u : h.v)), pA = pl.poly.map((q) => (axis === 'v' ? q[1] : q[0])), pP = pl.poly.map((q) => (axis === 'v' ? q[0] : q[1]));
      const aLo = Math.min(...al), aHi = Math.max(...al), pLo = Math.min(...pe), pHi = Math.max(...pe), spanA = aHi - aLo, spanP = pHi - pLo;
      const cnt = (arr: number[], v: number) => arr.filter((x) => Math.abs(x - v) < 0.5).length, nLo = cnt(pe, pLo), nHi = cnt(pe, pHi);
      const eLoA = aLo - Math.min(...pA), eHiA = Math.max(...pA) - aHi, ePLo = pLo - Math.min(...pP), ePHi = Math.max(...pP) - pHi, cands: { Rd: number; d: string }[] = [];
      for (const [end, eEndA, endV] of [['נמוך', eLoA, aLo], ['גבוה', eHiA, aHi]] as const) {
        const nEnd = cnt(al, endV), Ls = spanA + eEndA, shear = (nL: number) => t * (Ls - (nL - 0.5) * d0);
        const AntA = t * (spanP - (nEnd - 1) * d0), AnvA = shear(nLo) + shear(nHi); // גוש סימטרי: שני פני גזירה
        if (AntA > 0 && AnvA > 0) cands.push({ Rd: blockTearingRd(AntA, AnvA, inp.steel, true), d: `קצה ${end}, 2 פני גזירה` });
        for (const [nL, eP, side] of [[nLo, ePHi, 'נמוך'], [nHi, ePLo, 'גבוה']] as const) { // פן גזירה אחד, מתיחה עד קצה הפלטה
          const Ant1 = t * (spanP + eP - (nEnd - 0.5) * d0), Anv1 = shear(nL); if (Ant1 > 0 && Anv1 > 0) cands.push({ Rd: blockTearingRd(Ant1, Anv1, inp.steel, true), d: `קצה ${end}, פן גזירה ${side}` });
        }
      }
      if (!cands.length) { warnings.push(`Block tearing ${pl.name}: שטח נטו ≤ 0`); continue; }
      const m = cands.reduce((a, c) => (c.Rd < a.Rd ? c : a)); rows.push({ id: `block-${pl.id}`, label: `Block tearing רב-שורתי — ${pl.name} (${hs.length} קדחים)`, ref: "EN 1993-1-8 §3.10.2 מש' 3.10", demand: kN(V), capacity: kN(m.Rd), util: V / m.Rd, unit: 'kN', note: `הקובע: ${m.d}; V מקביל לציר הארוך (הנחה), נבדקו שני קצוות וגושים` }); continue;
    }
    const along = hs.map((h) => (axis === 'v' ? h.v : h.u)), perp = (axis === 'v' ? us[0] : vs[0]);
    const pAll = pl.poly.map((q) => (axis === 'v' ? q[1] : q[0])), pPerp = pl.poly.map((q) => (axis === 'v' ? q[0] : q[1]));
    const eEnd = Math.min(Math.min(...along) - Math.min(...pAll), Math.max(...pAll) - Math.max(...along));
    const ePerp = Math.min(perp - Math.min(...pPerp), Math.max(...pPerp) - perp);
    const Ls = (Math.max(...along) - Math.min(...along)) + eEnd;
    const Anv = t * (Ls - (hs.length - 0.5) * d0), Ant = t * (ePerp - 0.5 * d0);
    if (Anv <= 0 || Ant <= 0) { warnings.push(`Block tearing ${pl.name}: שטח נטו ≤ 0`); continue; }
    const Vr = blockTearingRd(Ant, Anv, inp.steel, true);
    rows.push({ id: `block-${pl.id}`, label: `Block tearing — ${pl.name} (${hs.length} קדחים)`, ref: 'EN 1993-1-8 §3.10.2 מש\' 3.10', demand: kN(V), capacity: kN(Vr), util: V / Vr, unit: 'kN', note: `Anv=${Anv.toFixed(0)}, Ant=${Ant.toFixed(0)} מ"מ²; V מקביל לשורה (הנחה)` });
  }
  // T-stub: פלטה מתכופפת תחת מתיחה
  if (inp.plateBending && (N > 0 || (inp.M ?? 0) > 0)) {
    let any = false;
    for (const [pid, hs] of plates) {
      const pl = b.plates.find((x) => x.id === pid)!, ws = b.welds.filter((w) => w.between.includes(pl.memberId));
      if (!ws.length) { notChecked.push(`T-stub בפלטה ${pl.name}: אין ריתוך מזוהה למדידת m`); continue; }
      const us = pl.poly.map((q) => q[0]), vs = pl.poly.map((q) => q[1]), bp = Math.min(Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs));
      const proj = (P: { x: number; y: number; z: number }) => { const r = { x: P.x - pl.center.x, y: P.y - pl.center.y, z: P.z - pl.center.z }; return [r.x * pl.X.x + r.y * pl.X.y + r.z * pl.X.z, r.x * pl.Y.x + r.y * pl.Y.y + r.z * pl.Y.z] as [number, number]; };
      const segs: { a: [number, number]; b: [number, number]; aw: number }[] = ws.flatMap((w) => w.lines.map((l) => ({ a: proj(l.a), b: proj(l.b), aw: w.a })));
      const dSeg = (p: [number, number], a: [number, number], c: [number, number]) => { const dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
      let worst: CapRow | null = null; const Bt = boltFt; const info: { m: number; e: number; mRaw: number; Ft: number; t: number }[] = [];
      for (const h of hs) {
        const x = bolts.find((q) => q.id === h.boltId); if (!x || !R.bolts.grades[x.grade]) continue;
        let m = Infinity, aw = 0; for (const sg of segs) { const dd = dSeg([h.u, h.v], sg.a, sg.b); if (dd < m) { m = dd; aw = sg.aw; } }
        m -= 0.8 * aw * Math.SQRT2;
        // e: מרחק לקצה חופשי (קצוות הצמודים לריתוך לא נספרים)
        let e = Infinity; const P = pl.poly;
        for (let i = 0; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length], mid: [number, number] = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
          if (segs.some((sg) => dSeg(mid, sg.a, sg.b) < 3)) continue; e = Math.min(e, dSeg([h.u, h.v], A, B)); }
        if (!(m > 0) || !Number.isFinite(m) || !Number.isFinite(e)) { notChecked.push(`T-stub ${h.holeId}: m/e לא ניתנים לחישוב`); continue; }
        const w = h.p ?? Infinity, cp = Math.min(2 * Math.PI * m, Math.PI * m + w, Math.PI * m + 2 * e), nc = Math.min(4 * m + 1.25 * e, e + 2 * m + 0.625 * e, 0.5 * bp);
        const leff2 = 0.5 * nc, leff1 = 0.5 * Math.min(nc, cp); info.push({ m, e, mRaw: m + 0.8 * aw * Math.SQRT2, Ft: Bt(x.d, x.grade), t: h.t });
        const T = tStubRd(leff1, leff2, m, e, h.t, inp.steel, Bt(x.d, x.grade), inp.backingPlateT ?? 0), ft = N / n;
        const row: CapRow = { id: `tstub-${h.holeId}`, label: `T-stub (כיפוף פלטה) — ${pl.name}: מצב ${T.mode}`, ref: 'EN 1993-1-8 §6.2.4, טבלאות 6.2 ו-6.6', demand: kN(ft), capacity: kN(T.F), util: ft / T.F, unit: 'kN/bolt', note: `m=${m.toFixed(1)}, e=${e.toFixed(1)}, leff1=${leff1.toFixed(0)}, leff2=${leff2.toFixed(0)} מ"מ (חסם תחתון)` };
        if (!worst || row.util > worst.util) worst = row;
      }
      if (worst) { rows.push(worst); any = true; }
      const tbp = inp.backingPlateT ?? 0, gr = tStubGroups(info, inp.steel, tbp); if (gr) { const ft = N / n * gr.holes; rows.push({ id: `tstub-group-${pid}`, label: `T-stub אפקט קבוצת שורות — ${pl.name}: שורות ${gr.from + 1}–${gr.to + 1}, מצב ${gr.T.mode}`, ref: 'EN 1993-1-8 §6.2.7.2, טבלה 6.6 (קבוצה)', demand: kN(ft), capacity: kN(gr.T.F), util: ft / gr.T.F, unit: 'kN', note: `${gr.holes} ברגים; Σleff1=${gr.l1.toFixed(0)}, Σleff2=${gr.l2.toFixed(0)}; m=${gr.m.toFixed(1)} (מקס'), e=${gr.e.toFixed(1)} (מינ'); α=4.45 (חסם תחתון מאיור 6.11)` }); }
      const ds = tStubDistribution(info, inp.steel, tbp); if (ds && ds.rows.length > 1) { const dm = N / n * info.length; rows.push({ id: `tstub-dist-${pid}`, label: `T-stub חלוקת כוח בין שורות — ${pl.name}`, ref: 'EN 1993-1-8 §6.2.7.2(7), טבלה 6.6', demand: kN(dm), capacity: kN(ds.total), util: dm / ds.total, unit: 'kN', note: `Ftr לפי שורה: ${ds.rows.map((q) => kN(q.Ft)).join(' / ')} kN (בודד: ${ds.rows.map((q) => kN(q.individual)).join(' / ')}); מקטין לכל שורה את חלק הקבוצה שכבר נוצל; כלל 1.9·Ft,Rd (§6.2.7.2(9)) לא מופעל` }); }
      if ((inp.M ?? 0) > 0) { const mm = tStubMoment(info, inp.steel, tbp, N / n * info.length, (inp.M ?? 0) * 1e6 * info.length / n); if (mm) { const w = mm.rows.reduce((a, r) => ((r.cap > 0 ? r.F / r.cap : Infinity) > (a.cap > 0 ? a.F / a.cap : Infinity) ? r : a)); const bx = bolts.find((q) => R.bolts.grades[q.grade]); const Fb = bx ? boltFt(bx.d, bx.grade) : NaN;
        rows.push({ id: `tstub-mom-${pid}`, label: `T-stub תחת N+M — ${pl.name}: שורה קובעת`, ref: 'EN 1993-1-8 §6.2.7.2, טבלה 6.6', demand: kN(w.F), capacity: kN(w.cap), util: w.cap > 0 ? w.F / w.cap : Infinity, unit: 'kN', note: `כיוון ${w.orient}; ציר סיבוב בשורת הקצה (שני הכיוונים נבדקו), ללא אזור דחיסה בפועל (הנחה); מ"ג מרכז: אלסטי; מקסימום מהשניים` });
        if (Number.isFinite(Fb)) rows.push({ id: `tstub-mom-bolt-${pid}`, label: `ברגים במתיחה תחת N+M — ${pl.name}`, ref: 'EN 1993-1-8 טבלה 3.4', demand: kN(mm.boltMax), capacity: kN(Fb), util: mm.boltMax / Fb, unit: 'kN/bolt', note: 'ללא כוח פריינג (Q) — T-stub מצבים 1–2 כוללים אותו במשתמע' }); } }
    }
    if (!any) warnings.push('T-stub הופעל אך לא חושב באף פלטה');
  }
  void gradeFy;
  // ריתוכים
  if (b.welds.length) {
    let cap = 0, short = 0;
    for (const w of b.welds) { const le = w.length - 2 * w.a; if (le >= Math.max(30, 6 * w.a)) cap += weldFvwd(inp.steel) * w.a * le; else short++; }
    const F = Math.hypot(V, N);
    rows.push({ id: 'weld-total', label: `ריתוכי פינה (${b.welds.length}) — ${inp.steel}`, ref: 'EN 1993-1-8 §4.5.3.3, §4.5.1', demand: kN(F), capacity: kN(cap), util: cap > 0 ? F / cap : Infinity, unit: 'kN', note: short ? `${short} תפרים קצרים מ-max(30,6a) לא נספרו` : undefined });
  }
  // אקסצנטריות ריתוך: שיטה אלסטית פולרית (EN 1993-1-8 §4.5.3.3 פשוטה): τ = F/Σ(aL) + M·rmax/Ip, סכום סקלרי (חסם עליון)
  if (b.welds.length && inp.weldEcc && (inp.weldEcc.e > 0 || (inp.weldEcc.Mw ?? 0) > 0)) {
    const seg: { a: number; L: number; m: [number, number, number]; p: [number, number, number][] }[] = [];
    for (const w of b.welds) { const le = Math.max(0, w.length - 2 * w.a) / Math.max(w.length, 1e-9); for (const l of w.lines) { const L = Math.hypot(l.a.x - l.b.x, l.a.y - l.b.y, l.a.z - l.b.z) * le; if (L > 0) seg.push({ a: w.a, L, m: [(l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, (l.a.z + l.b.z) / 2], p: [[l.a.x, l.a.y, l.a.z], [l.b.x, l.b.y, l.b.z]] }); } }
    const A = seg.reduce((q, x) => q + x.a * x.L, 0);
    if (A > 0) {
      const c = [0, 1, 2].map((k) => seg.reduce((q, x) => q + x.a * x.L * x.m[k], 0) / A), d2 = (p: number[]) => (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
      const Ip = seg.reduce((q, x) => q + x.a * x.L * (d2(x.m) + x.L * x.L / 12), 0), rmax = Math.sqrt(Math.max(...seg.flatMap((x) => x.p.map(d2)))), Mt = V * inp.weldEcc.e + (inp.weldEcc.Mw ?? 0) * 1e6;
      const tau = Math.hypot(V, N) / A + Mt * rmax / Ip, fv = weldFvwd(inp.steel);
      rows.push({ id: 'weld-ecc', label: 'ריתוכים באקסצנטריות (אלסטי-פולרי)', ref: 'EN 1993-1-8 §4.5.3.3, שיטה אלסטית', demand: Math.round(tau * 10) / 10, capacity: Math.round(fv * 10) / 10, util: tau / fv, unit: 'MPa', note: `ΣaL=${A.toFixed(0)}, Ip=${Ip.toExponential(2)}, rmax=${rmax.toFixed(1)}, M=${(Mt / 1e6).toFixed(2)} kN·m (e=${inp.weldEcc.e}); חיבור סקלרי של ישיר+פיתול (שמרני), ללא הפחתת עקבה ש.ר.` });
    }
  }
  // עייפות EN 1993-1-9 (8.2): γFf·Δ/(Δc/γMf) ≤ 1; טווחים שקולים ל-2·10^6 (המשתמש מספק; ספקטרום/ספירת מחזורים לא מחושבים)
  if (inp.fatigue && (inp.fatigue.dV > 0 || inp.fatigue.dN > 0)) {
    const { dV, dN } = inp.fatigue, gMf = inp.fatigue.gammaMf ?? 1.15, gFf = inp.fatigue.gammaFf ?? 1, fy = R.steel.grades[inp.steel].fy;
    const add = (id: string, label: string, ref: string, d: number, dc: number, lim: number, note: string) => rows.push({ id, label, ref, demand: Math.round(d * 10) / 10, capacity: Math.round(dc / gMf * 10) / 10, util: Math.max(gFf * d / (dc / gMf), d > lim ? Infinity : 0), unit: 'MPa', note: `Δ${dc === 100 || dc === 80 ? 'τ' : 'σ'}c=${dc}, γMf=${gMf}, γFf=${gFf}; ${note}` });
    const fat = R.fatigue; const byD = new Map<number, number>(); for (const x of bolts) byD.set(x.d, (byD.get(x.d) ?? 0) + 1);
    for (const [d, cnt] of byD) {
      const As = R.boltAs.values[d]; if (!As) continue;
      if (dV > 0) add(`fat-bolt-shear-${d}`, `עייפות ברגים בגזירה M${d}`, 'EN 1993-1-9 טבלה 8.1 פרט 15', dV * 1000 / (cnt * Math.PI * d * d / 4), fat.boltShear.dc, 1.5 * fy / Math.sqrt(3), 'שטח שוק, מישור גזירה אחד לכל בורג (שמרני), תבריג מחוץ למישור הגזירה');
      if (dN > 0) { const ks = d > 30 ? (30 / d) ** 0.25 : 1; add(`fat-bolt-tens-${d}`, `עייפות ברגים במתיחה M${d}`, 'EN 1993-1-9 טבלה 8.1 פרט 14', dN * 1000 / (cnt * As), fat.boltTension.dc * ks, 1.5 * fy, `As; ללא כוחות פריינג/כיפוף (חובה להוסיף); ks=${ks.toFixed(2)}`); }
    }
    if (b.welds.length) {
      let aL = 0; for (const w of b.welds) { const le = w.length - 2 * w.a; if (le > 0) aL += w.a * le; }
      if (aL > 0 && dV > 0) add('fat-weld-shear', 'עייפות ריתוכי פינה (גזירה בצוואר)', 'EN 1993-1-9 טבלה 8.5 פרטים 8/9', dV * 1000 / aL, fat.weldShear.dc, 1.5 * fy / Math.sqrt(3), 'חלוקה אחידה על כל התפרים (ללא אקסצנטריות/ריכוזי מאמץ בקצות תפר)');
      if (aL > 0 && dN > 0) add('fat-weld-root', 'עייפות ריתוכי פינה (כשל שורש, מתיחה)', 'EN 1993-1-9 טבלה 8.5 פרט 3 (36*)', dN * 1000 / aL, fat.weldRoot.dc, 1.5 * fy, 'שמרני: כל N כמאמץ צוואר');
    }
    if (dN > 0 && inp.fatigue.joint) { // פלטות: טבלה 8.1 פרטים 8/10/13 — חתך נטו/ברוטו בקו קדחים
      const cat = { preloaded2: { dc: 112, gross: true, d: 8 }, preloaded1: { dc: 90, gross: true, d: 10 }, bearing: { dc: 50, gross: false, d: 13 } }[inp.fatigue.joint];
      for (const [pid2, hs2] of plates) { const pl2 = b.plates.find((x) => x.id === pid2)!, t2 = hs2[0].t, d02 = hs2[0].d0; let worst: { sig: number; ax: string } | null = null;
        for (const ax of ['u', 'v'] as const) { const pc = pl2.poly.map((q) => (ax === 'u' ? q[1] : q[0])), ext = Math.max(...pc) - Math.min(...pc), along = hs2.map((q) => (ax === 'u' ? q.u : q.v)); let nmax = 0; for (const a0 of along) nmax = Math.max(nmax, along.filter((x) => Math.abs(x - a0) < 0.5).length);
          const Aeff = t2 * (ext - (cat.gross ? 0 : nmax * d02)); if (Aeff > 0) { const sig = dN * 1000 / Aeff; if (!worst || sig > worst.sig) worst = { sig, ax }; } }
        if (worst) add(`fat-plate-${pid2}`, `עייפות פלטה ${pl2.name} (${cat.gross ? 'חתך ברוטו' : 'חתך נטו'})`, `EN 1993-1-9 טבלה 8.1 פרט ${cat.d}`, worst.sig, cat.dc, 1.5 * fy, `ΔN בלבד בציר ${worst.ax === 'u' ? 'v' : 'u'}; ללא כיפוף/אקסצנטריות; ${cat.gross ? '' : 'ללא היפוך כוחות (פרט 13)'}`); }
    }
    notChecked.push('עייפות: פרופילים (קורה/עמוד/אלכסון) וריכוזי מאמץ בקצות תפר לא נבדקו; פלטות — רק ΔN, לפי סוג חיבור שהוזן; טווחים שקולים 2·10^6 מוזנים ידנית (λ ו-Palmgren-Miner לא מחושבים)');
  } else notChecked.push('עייפות (EN 1993-1-9) לא נבדקה: לא הוזנו טווחי עומס');
  const maxUtil = rows.reduce((m, r) => Math.max(m, r.util), 0);
  return { rows, maxUtil, ok: rows.length > 0 && maxUtil <= 1 && !warnings.length, assumptions, notChecked, warnings, verifiedRules: true };
}
