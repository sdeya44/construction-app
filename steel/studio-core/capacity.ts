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
  category: 'A' | 'B' | 'C'; frictionClass?: 'A' | 'B' | 'C' | 'D';
}
export interface CapRow { id: string; label: string; ref: string; demand: number; capacity: number; util: number; unit: 'kN' | 'kN/bolt'; note?: string }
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
export const weldFvwd = (steel: SteelName) => R.steel.grades[steel].fu / (Math.sqrt(3) * R.steel.grades[steel].betaW * gM2());

export function capacityCheck(b: BuildDTO, inp: CapacityInput): CapacityResult {
  const rows: CapRow[] = [], warnings: string[] = [];
  const V = Math.max(0, inp.V) * 1000, N = Math.max(0, inp.N) * 1000;
  const bolts = b.bolts.filter((x) => !x.anchor), n = bolts.length;
  const assumptions = [
    'חלוקה שווה של V ו-N בין כל הברגים (ללא מומנט/אקסצנטריות וללא גמישות).',
    'כל ה-N נחשב מתיחה בברגים; כל ה-V גזירה במישור גזירה אחד, הברגה במישור הגזירה (שמרני).',
    'מעיכה: מרחק קצה ומרחק לקדח שכן הם המינימליים בפלטה (כיוון הכוח לא ידוע) — שמרני. פלדת הפלטות = הדרגה שנבחרה.',
    'ריתוך: שיטה פשוטה §4.5.3.3, כוח שקול F=√(V²+N²) מול סכום חוזקי כל התפרים (ללא קשיחות/אקסצנטריות).',
    `γM2=${gM2()}, γM3=${gM3()} (ערכים מומלצים של EN; הנספח הלאומי הישראלי לא נבדק).`,
  ];
  const notChecked = [
    'מעיכה בחתכי פרופיל (עמוד/קורה/אלכסון) — מרחקי קצה בפרופיל לא מחושבים',
    'Bp,Rd (punching) — דורש dm של האום/הראש', 'Block tearing §3.10.2 ושחיקת שטח נטו (§3.10)', 'Prying ורכיבי T §6.2.4',
    'מומנט/אקסצנטריות בקבוצת ברגים וריתוכים', 'עייפות (EN 1993-1-9)', 'בדיקות אלמנט: עמוד/קורה (צוואר, ווב, אגף מקומי), ייצוב פלטות',
    'ביטון/עיגון בבסיסי עמודים (EN 1992-4)', 'קטגוריית ביצוע (EXC) ודרישות EN 1090-2', 'הנספח הלאומי ת"י 1225-1.8',
  ];
  if (!n && !b.welds.length) warnings.push('אין ברגים וריתוכים לבדיקה');
  const geoms = holeGeometry(b), byBolt = new Map<string, typeof geoms>();
  for (const g of geoms) if (g.boltId) byBolt.set(g.boltId, [...(byBolt.get(g.boltId) ?? []), g]);
  const groups = new Map<string, typeof bolts>();
  for (const x of bolts) groups.set(`${x.d}|${x.grade}`, [...(groups.get(`${x.d}|${x.grade}`) ?? []), x]);
  for (const [, gb] of groups) {
    const { d, grade } = gb[0]; const lab = `M${d} ${grade} (${gb.length}×)`;
    if (!R.boltAs.values[d] || !R.bolts.grades[grade]) { warnings.push(`M${d} ${grade}: אין נתוני חוזק ב-rules.json`); continue; }
    const fv = V / n, ft = N / n;
    // אורך מפרק
    let Lj = 0; for (const a of bolts) for (const c of bolts) Lj = Math.max(Lj, Math.hypot(a.head.x - c.head.x, a.head.y - c.head.y, a.head.z - c.head.z));
    const bLf = Lj > 15 * d ? Math.min(1, Math.max(R.longJoint.min, 1 - (Lj - 15 * d) / (200 * d))) : 1;
    const Fv = boltFv(d, grade) * bLf, Ft = boltFt(d, grade);
    rows.push({ id: `shear-${d}-${grade}`, label: `גזירה בבורג ${lab}`, ref: 'EN 1993-1-8 טבלה 3.4' + (bLf < 1 ? ' + §3.8 (βLf=' + bLf.toFixed(2) + ')' : ''), demand: kN(fv), capacity: kN(Fv), util: fv / Fv, unit: 'kN/bolt' });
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
  // ריתוכים
  if (b.welds.length) {
    let cap = 0, short = 0;
    for (const w of b.welds) { const le = w.length - 2 * w.a; if (le >= Math.max(30, 6 * w.a)) cap += weldFvwd(inp.steel) * w.a * le; else short++; }
    const F = Math.hypot(V, N);
    rows.push({ id: 'weld-total', label: `ריתוכי פינה (${b.welds.length}) — ${inp.steel}`, ref: 'EN 1993-1-8 §4.5.3.3, §4.5.1', demand: kN(F), capacity: kN(cap), util: cap > 0 ? F / cap : Infinity, unit: 'kN', note: short ? `${short} תפרים קצרים מ-max(30,6a) לא נספרו` : undefined });
  }
  const maxUtil = rows.reduce((m, r) => Math.max(m, r.util), 0);
  return { rows, maxUtil, ok: rows.length > 0 && maxUtil <= 1 && !warnings.length, assumptions, notChecked, warnings, verifiedRules: true };
}
