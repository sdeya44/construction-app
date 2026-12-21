/**
 * עמוד I/H על פלטת בסיס (EN 1993-1-8 §6.2.5, 6.2.6.9–12, 6.2.8): קיבולת מומנט Mj,Rd לפי טבלה 6.7 מול N ו-M.
 * טרום-תכן: בטון — fjd מקלט משתמש (EN 1992-1-1 לא בקבצים); עוגנים — פלדה בלבד; ללא כשל בטון וללא גזירה.
 */
import rules from '../knowledge/rules.json';
import { tStubRd, boltFt, boltFv, type SteelName } from './capacity';
import type { IDims } from './column';
import type { BuildDTO } from './contract';
import { holeGeometry } from './audit';
import { omega } from './column';

const R = rules as any;
export interface BaseInput {
  col: IDims & { Wel: number }; steel: SteelName;
  tp: number; bp: number; hp: number; /** פלטה: עובי, רוחב (לאורך b), גובה (לאורך h) מ"מ */
  fck: number; kj?: number; /** MPa */
  anchors: { d: number; grade: string; nPerSide: number; zT: number; m: number; e: number }; /** זרוע עוגנים עד מרכז העמוד, m ו-e ל-T-stub */
  weldA: number; N: number; M: number; /** פוזיציות עוגני צד המתיחה (a לאורך העמוד, p לרוחב) */ tPos?: { a: number; p: number }[];
  concrete?: { hef: number; cEdge: number; cracked: boolean; dh?: number; /** גזירה: מרחק לקצה בכיוון הגזירה, עובי אלמנט הבטון, מרחק לקצים הצדדיים, k8 מ-ETA */ cV?: number; hC?: number; c2?: number; k8?: number; /** עובי מילוי/גראוט מתחת לפלטה, מ"מ (§7.2.2.3.1: מעל d/2 – אין חוזק פלדה ללא זרוע) */ tGrout?: number; /** גזירה עם זרוע: la מ"מ, M0Rk,s (N·mm, מ-ETA), αM */ la?: number; M0Rks?: number; alphaM?: number }; /** kN (מתיחה +), kN·m */
  V?: number; /** גזירה בבסיס, kN */ holesNotOversized?: boolean; /** חורי עוגנים לא מוגדלים: עוגנים נספרים בגזירת הבסיס (§6.2.2(5)) */
}
export interface BaseRow { id: string; label: string; ref: string; demand: number; capacity: number; util: number; note?: string }
export const fcdOf = (fck: number) => 1.0 * fck / 1.5;
export const fjdOf = (fck: number, kj = 1) => (2 / 3) * kj * fcdOf(fck);
/** טבלה 6.7 לשני צדדים זהים. N,M ב-N, N·mm (N>0 מתיחה, M>0 עם כיוון השעון). מחזיר Mj,Rd או null אם המצב אינו מכוסה */
export function baseMomentRd(N: number, M: number, FT: number, FC: number, zT: number, zC: number): { MRd: number; row: 1 | 2 | 3 | 4; z: number } {
  const e = N === 0 ? (M >= 0 ? Infinity : -Infinity) : M / N;
  const inv = (zz: number) => (Number.isFinite(e) ? zz / e : 0);
  let row: 1 | 2 | 3 | 4;
  if (N > 0) row = e > zT ? 1 : e <= -zT ? 3 : 2; else row = e <= -zC ? 1 : e > zC ? 3 : 4;
  if (N === 0) row = M >= 0 ? 1 : 3;
  if (row === 1) { const z = zT + zC; return { MRd: Math.min(FT * z / (inv(zC) + 1), -FC * z / (inv(zT) - 1)), row, z }; }
  if (row === 2) { const z = 2 * zT; return { MRd: Math.min(FT * z / (inv(zT) + 1), FT * z / (inv(zT) - 1)), row, z }; }
  if (row === 3) { const z = zC + zT; return { MRd: Math.min(-FC * z / (inv(zT) + 1), FT * z / (inv(zC) - 1)), row, z }; }
  const z = 2 * zC; return { MRd: Math.min(-FC * z / (inv(zC) + 1), -FC * z / (inv(zC) - 1)), row, z };
}
/** חיתוך קטעים: אורך האיחוד של [x±ccr] חתוך ל-[min-c, max+c] */
function unionLen(xs: number[], ccr: number, c: number) {
  const lo = Math.min(...xs) - c, hi = Math.max(...xs) + c, iv = xs.map((x) => [Math.max(x - ccr, lo), Math.min(x + ccr, hi)] as [number, number]).sort((a, b) => a[0] - b[0]);
  let len = 0, cur = iv[0][0], end = iv[0][1]; for (const [a, b] of iv.slice(1)) { if (a > end) { len += end - cur; cur = a; } end = Math.max(end, b); } return len + end - cur;
}
export interface AnchorRes { Nsteel: number; Ncone: number; Npull: number | null; Ac: number; Ac0: number; psi: { s: number; re: number }; gMs: number; gMc: number }
/** כשל עוגנים במתיחה: פלדה (EN 1992-4 7.2.1.3), חרוט בטון (7.2.1.4), שליפה (7.2.1.5). N ב-N */
export function anchorTensionRd(a: { d: number; grade: string; pos: { a: number; p: number }[]; hef: number; cEdge: number; cracked: boolean; fck: number; dh?: number; th?: number }): AnchorRes {
  const As = R.boltAs.values[a.d], [fyk, fuk] = R.bolts.grades[a.grade], gMs = Math.max(1.2 * fuk / fyk, 1.4), gMc = 1.5 * 1.0;
  const scr = 3 * a.hef, ccr = 1.5 * a.hef, Ac0 = scr * scr, k1 = a.cracked ? 8.9 : 12.7;
  const Ac = unionLen(a.pos.map((q) => q.a), ccr, a.cEdge) * unionLen(a.pos.map((q) => q.p), ccr, a.cEdge);
  const psiS = Math.min(1, 0.7 + 0.3 * Math.min(a.cEdge, ccr) / ccr), psiRe = a.hef < 100 ? Math.min(1, 0.5 + a.hef / 200) : 1;
  const N0 = k1 * Math.sqrt(a.fck) * a.hef ** 1.5, Nc = N0 * Ac / Ac0 * psiS * psiRe / gMc;
  let Np: number | null = null; if (a.dh) { const dh = Math.min(a.dh, 6 * (a.th ?? Infinity) + a.d), Ah = Math.PI / 4 * (dh * dh - a.d * a.d); Np = (a.cracked ? 7.5 : 10.5) * Ah * a.fck / gMc * a.pos.length; }
  return { Nsteel: As * fuk / gMs * a.pos.length, Ncone: Nc, Npull: Np, Ac, Ac0, psi: { s: psiS, re: psiRe }, gMs, gMc };
}
export interface ShearRes { Vsteel: number; needsLever?: boolean; k7note?: string; Vcp: number; Vedge: number | null; k6: number; k7: number; k8: number; gMs: number; V0c?: number; Ac?: number; Ac0?: number }
/** גזירת עוגנים EN 1992-4 §7.2.2: פלדה (7.2.2.3.1), pry-out (7.2.2.4), קצה בטון (7.2.2.5, אם cV ו-hC). V ב-N; nTot עוגנים בגזירה; Ncone/side = קיבולת חרוט (N) של קבוצת צד אחד */
export function anchorShearRd(a: { d: number; grade: string; nTot: number; hef: number; fck: number; cracked: boolean; NcSide: number; k8?: number; cV?: number; hC?: number; c2?: number; rowPos?: number[]; alphaV?: number; tGrout?: number }): ShearRes {
  const As = R.boltAs.values[a.d], [fyk, fuk] = R.bolts.grades[a.grade], gMs = fuk <= 800 && fyk / fuk <= 0.8 ? Math.max(fuk / fyk, 1.25) : 1.5;
  const k6 = fuk <= 500 ? 0.6 : 0.5, k7 = a.nTot > 1 ? 0.8 : 1, k8 = a.k8 || (a.hef >= 60 ? 2 : 1);
  const low = a.hef / a.d < 5 && a.fck < 20, needsLever = (a.tGrout ?? 0) > a.d / 2, Vs = needsLever ? 0 : (low ? 0.8 : 1) * k7 * k6 * As * fuk / gMs * a.nTot, gMc = 1.5, Vcp = 2 * k8 * a.NcSide;
  let Ve: number | null = null, V0c, Ac, Ac0;
  if (a.cV && a.hC) {
    const c1 = a.cV, c2 = a.c2 ?? 1e6, lf = Math.min(a.hef, a.d <= 24 ? 12 * a.d : Math.max(8 * a.d, 300)), k9 = a.cracked ? 1.7 : 2.4;
    const al = 0.1 * Math.sqrt(lf / c1), be = 0.1 * (a.d / c1) ** 0.2; V0c = k9 * a.d ** al * lf ** be * Math.sqrt(a.fck) * c1 ** 1.5;
    Ac0 = 4.5 * c1 * c1; const ps = a.rowPos?.length ? a.rowPos : [0], hh = Math.min(1.5 * c1, a.hC), c2c = Math.min(c2, 1.5 * c1);
    const lo = Math.min(...ps) - c2c, hi = Math.max(...ps) + c2c, iv = [...ps].sort((m, n) => m - n).map((x) => [Math.max(x - 1.5 * c1, lo), Math.min(x + 1.5 * c1, hi)]); let w = 0, cur = -Infinity; for (const [l, h] of iv) { w += Math.max(0, h - Math.max(l, cur)); cur = Math.max(cur, h); }
    Ac = w * hh; const psS = Math.min(1, 0.7 + 0.3 * c2 / (1.5 * c1)), psH = Math.max(1, Math.sqrt(1.5 * c1 / a.hC)), av = (a.alphaV ?? 0) * Math.PI / 180, psA = Math.max(1, 1 / Math.sqrt(Math.cos(av) ** 2 + (0.5 * Math.sin(av)) ** 2));
    Ve = V0c * Ac / Ac0 * psS * psH * psA / gMc;
  }
  return { Vsteel: Vs, needsLever, Vcp, Vedge: Ve, k6, k7, k8, gMs, V0c, Ac, Ac0 };
}
/** Blow-out (EN 1992-4 §7.2.1.8): עוגני ראש בקצה c1≤0.5hef. pos=מיקומי השורה לאורך הקצה (n עוגנים). מחזיר N או null אם לא נדרש/חסר dh */
export function anchorBlowOutRd(a: { d: number; dh?: number; th?: number; pos: number[]; hef: number; c1: number; c2?: number; fck: number; cracked: boolean; eN?: number }): number | null {
  if (!a.dh || a.c1 > 0.5 * a.hef) return null;
  const dh = Math.min(a.dh, 6 * (a.th ?? Infinity) + a.d), Ah = Math.PI / 4 * (dh * dh - a.d * a.d), c1 = a.c1, c2 = a.c2 ?? 1e6, n = a.pos.length;
  const N0 = (a.cracked ? 8.7 : 12.2) * c1 * Math.sqrt(Ah) * Math.sqrt(a.fck), c2c = Math.min(c2, 2 * c1), ps = [...a.pos].sort((m, k) => m - k), lo = ps[0] - c2c, hi = ps[n - 1] + c2c;
  let w = 0, cur = -Infinity; for (const x of ps) { const l = Math.max(x - 2 * c1, lo), h = Math.min(x + 2 * c1, hi); w += Math.max(0, h - Math.max(l, cur)); cur = Math.max(cur, h); }
  const s2 = n > 1 ? (ps[n - 1] - ps[0]) / (n - 1) : 0, psS = Math.min(1, 0.7 + 0.3 * c2 / (2 * c1)), psG = Math.max(1, Math.sqrt(n) + (1 - Math.sqrt(n)) * s2 / (4 * c1)), psE = 1 / (1 + 2 * (a.eN ?? 0) / (4 * c1));
  return N0 * (w * 4 * c1) / (16 * c1 * c1) * psS * psG * psE / 1.5;
}
/** חוזק גזירה בבסיס EN 1993-1-8 §6.2.2(5)–(8): Ff,Rd=Cf·Nc (Cf=0.2) + n·min(F1,F2) אם חורים לא מוגדלים. N ב-N */
export function baseShearRd(a: { Nc: number; d: number; grade: string; nTot: number; fits: boolean }): { Ff: number; Fvb: number; total: number } {
  const [fyb, fub] = R.bolts.grades[a.grade], As = R.boltAs.values[a.d], gM2 = R.gamma.gM2, Ff = 0.2 * Math.max(0, a.Nc);
  const F1 = boltFv(a.d, a.grade), F2 = (0.44 - 0.0003 * Math.min(Math.max(fyb, 235), 640)) * fub * As / gM2, Fvb = Math.min(F1, F2);
  return { Ff, Fvb, total: Ff + (a.fits ? a.nTot * Fvb : 0) };
}
/** אינטראקציה מתיחה+גזירה EN 1992-4 §7.2.3.1 טבלה 7.3: פלדה (7.54) ריבועי; בטון — (7.55) בחזקת 1.5 או (7.56) סכום ≤1.2. מחזיר ניצולות (≤1 עובר) */
export function anchorInteraction(nS: number, vS: number, nC: number, vC: number): { steel: number; conc: number; sum155: number; sum156: number } {
  const steel = nS * nS + vS * vS, sum155 = nC ** 1.5 + vC ** 1.5, sum156 = nC + vC;
  return { steel, conc: Math.min(sum155, sum156 / 1.2), sum155, sum156 };
}
export function basePlateChecks(i: BaseInput): { rows: BaseRow[]; notes: string[] } {
  const c = i.col, fy = R.steel.grades[i.steel].fy, g0 = R.gamma.gM0, fjd = fjdOf(i.fck, i.kj ?? 1), kN = (n: number) => Math.round(n / 10) / 100;
  const rows: BaseRow[] = [], notes: string[] = [];
  const cc = i.tp * Math.sqrt(fy / (3 * fjd * g0)), zC = (c.h - c.tf) / 2;
  const beff = Math.min(c.tf + 2 * cc, (i.hp - (c.h - 2 * c.tf)) / 2 + c.tf), leff = Math.min(c.b + 2 * cc, i.bp);
  const FCpl = fjd * beff * leff, FCfc = c.Wel * fy / g0 / (c.h - c.tf), FC = Math.min(FCpl, FCfc);
  // מתיחה: T-stub של פלטת הבסיס עם העוגנים + ווב עמוד במתיחה
  const A = i.anchors, Fa = boltFt(A.d, A.grade), lnc = Math.min(4 * A.m + 1.25 * A.e, 0.5 * i.bp) * A.nPerSide / 2, lcp = Math.min(2 * Math.PI * A.m, Math.PI * A.m + (i.bp / 2)) * A.nPerSide / 2;
  const T = tStubRd(Math.min(lnc, lcp), lnc, A.m, A.e, i.tp, i.steel, A.nPerSide * Fa), Avc = Math.max(c.A - 2 * c.b * c.tf + (c.tw + 2 * c.r) * c.tf, 1.2 * (c.h - 2 * c.tf) * c.tw);
  const beffT = Math.min(lnc, lcp) * 2 / 2, Fwc = omega(1, beffT * c.tw, Avc) * beffT * c.tw * fy / g0, FT = Math.min(T.F, Fwc);
  const N = i.N * 1000, M = i.M * 1e6, r = baseMomentRd(N, M, FT, FC, A.zT, zC), util = M === 0 ? 0 : Math.abs(M) / Math.abs(r.MRd);
  rows.push({ id: 'base-conc', label: 'בטון בלחיצה + פלטה בכיפוף (T-stub בלחיצה)', ref: 'EN 1993-1-8 §6.2.5 (6.4)–(6.5), §6.2.6.9–10', demand: kN(Math.max(0, -N / 2 + Math.abs(M) / (A.zT + zC))), capacity: kN(FCpl), util: Math.max(0, -N / 2 + Math.abs(M) / (A.zT + zC)) / FCpl, note: `fjd=${fjd.toFixed(2)} MPa, c=${cc.toFixed(1)}, beff=${beff.toFixed(1)}, leff=${leff.toFixed(1)}` });
  rows.push({ id: 'base-flange', label: 'אגף וווב עמוד בלחיצה', ref: 'EN 1993-1-8 §6.2.6.7', demand: kN(Math.max(0, -N / 2 + Math.abs(M) / (A.zT + zC))), capacity: kN(FCfc), util: Math.max(0, -N / 2 + Math.abs(M) / (A.zT + zC)) / FCfc, note: 'Wel (שמרני)' });
  rows.push({ id: 'base-tension', label: `מתיחה: עוגנים + פלטה בכיפוף (מצב ${T.mode}) + ווב עמוד`, ref: 'EN 1993-1-8 §6.2.6.3, 6.2.6.11–12, טבלה 6.2', demand: kN(Math.max(0, N / 2 + Math.abs(M) / (A.zT + zC))), capacity: kN(FT), util: Math.max(0, N / 2 + Math.abs(M) / (A.zT + zC)) / FT, note: `FT,pl=${kN(T.F)} kN, FT,wc=${kN(Fwc)} kN` });
  rows.push({ id: 'base-moment', label: `חוזק מומנט בסיס Mj,Rd (שורה ${r.row} בטבלה 6.7)`, ref: 'EN 1993-1-8 §6.2.8.3 טבלה 6.7', demand: Math.round(Math.abs(i.M) * 100) / 100, capacity: Math.round(Math.abs(r.MRd) / 1e4) / 100, util, note: `z=${r.z.toFixed(0)} מ"מ; יחידות kN·m` });
  const Ft = Math.max(0, N / 2 + Math.abs(M) / (A.zT + zC));
  if (i.concrete && i.tPos?.length) {
    const ar = anchorTensionRd({ d: A.d, grade: A.grade, pos: i.tPos, hef: i.concrete.hef, cEdge: i.concrete.cEdge, cracked: i.concrete.cracked, fck: i.fck, dh: i.concrete.dh });
    rows.push({ id: 'anchor-steel', label: 'עוגנים: כשל פלדה (קבוצת צד המתיחה)', ref: 'EN 1992-4 §7.2.1.3, טבלה 4.1', demand: kN(Ft), capacity: kN(ar.Nsteel), util: Ft / ar.Nsteel, note: `γMs=${ar.gMs.toFixed(2)}, NRk,s=As·fuk` });
    rows.push({ id: 'anchor-cone', label: 'עוגנים: חרוט בטון', ref: 'EN 1992-4 §7.2.1.4 (7.1)–(7.7)', demand: kN(Ft), capacity: kN(ar.Ncone), util: Ft / ar.Ncone, note: `hef=${i.concrete.hef}, Ac/Ac0=${(ar.Ac / ar.Ac0).toFixed(2)}, ψs=${ar.psi.s.toFixed(2)}, ψre=${ar.psi.re.toFixed(2)}, ${i.concrete.cracked ? 'סדוק' : 'לא סדוק'}, γMc=${ar.gMc}` });
    if (ar.Npull !== null) rows.push({ id: 'anchor-pull', label: 'עוגנים: שליפה (לחץ מתחת לראש)', ref: 'EN 1992-4 §7.2.1.5 (7.11)', demand: kN(Ft), capacity: kN(ar.Npull), util: Ft / ar.Npull, note: `dh=${i.concrete.dh}` });
    else notes.push('שליפה (pull-out) לא נבדקה: לא הוזן קוטר ראש dh');
    const bo = anchorBlowOutRd({ d: A.d, dh: i.concrete.dh, pos: i.tPos.map((q) => q.p), hef: i.concrete.hef, c1: i.concrete.cEdge, c2: i.concrete.c2, fck: i.fck, cracked: i.concrete.cracked });
    if (bo !== null) rows.push({ id: 'anchor-blowout', label: 'עוגנים: blow-out (פיצוץ קצה)', ref: 'EN 1992-4 §7.2.1.8 (7.25)–(7.29)', demand: kN(Ft), capacity: kN(bo), util: Ft / bo, note: `c1=${i.concrete.cEdge} ≤ 0.5·hef; עוגני ראש יצוקים; נוסחאות אומתו מול התקן` });
    else if (i.concrete.cEdge <= 0.5 * i.concrete.hef) notes.push('blow-out נדרש (c ≤ 0.5·hef) אך לא נבדק: לא הוזן dh');
    if (i.V !== undefined && i.V > 0) {
      const V = i.V * 1000, nTot = A.nPerSide * 2, sr = anchorShearRd({ d: A.d, grade: A.grade, nTot, hef: i.concrete.hef, fck: i.fck, cracked: i.concrete.cracked, NcSide: ar.Ncone, k8: i.concrete.k8, cV: i.concrete.cV, hC: i.concrete.hC, c2: i.concrete.c2, rowPos: i.tPos.map((q) => q.p), tGrout: i.concrete.tGrout });
      if (sr.needsLever) notes.push(`גזירת פלדה ללא זרוע אינה תקפה: עובי גראוט ${i.concrete.tGrout} > d/2 (EN 1992-4 §7.2.2.3.1) — נדרשת בדיקה עם זרוע (la, M0Rk,s מ-ETA)`);
      else rows.push({ id: 'anchor-vsteel', label: 'עוגנים: גזירה — כשל פלדה', ref: 'EN 1992-4 §7.2.2.3.1 (7.30), טבלה 4.1', demand: kN(V), capacity: kN(sr.Vsteel), util: V / sr.Vsteel, note: `k6=${sr.k6}, k7=${sr.k7} (קבוצה), γMs=${sr.gMs.toFixed(2)}, ${nTot} עוגנים; ללא זרוע (מישוק/גראוט)` });
      rows.push({ id: 'anchor-pryout', label: 'עוגנים: pry-out', ref: 'EN 1992-4 §7.2.2.4 (7.39a)', demand: kN(V), capacity: kN(sr.Vcp), util: V / sr.Vcp, note: `VRk,cp=k8·NRk,c; k8=${sr.k8}${i.concrete.k8 ? ' (קלט)' : ' (הנחה: 1 ל-hef<60, 2 ל-hef≥60; ETA קובע)'}; NRk,c = 2 צדדים` });
      if (sr.Vedge !== null) rows.push({ id: 'anchor-vedge', label: 'עוגנים: כשל קצה בטון בגזירה', ref: 'EN 1992-4 §7.2.2.5 (7.40)–(7.41), (7.48)', demand: kN(V), capacity: kN(sr.Vedge), util: V / sr.Vedge, note: `c1=${i.concrete.cV}, h=${i.concrete.hC}, Ac,V/A0c,V=${(sr.Ac! / sr.Ac0!).toFixed(2)}, ψre=1 (שמרני), ψα=1 (גזירה ניצבת לקצה), כל הגזירה על שורת הקצה` });
      else notes.push('קצה בטון בגזירה לא נבדק: לא הוזנו c1 ועובי אלמנט');
      if (i.concrete.la && i.concrete.M0Rks) {
        const NRds = ar.Nsteel, M = i.concrete.M0Rks * Math.max(0, 1 - Ft / NRds), VM = (i.concrete.alphaM ?? 2) * M / i.concrete.la / sr.gMs * nTot; // M0Rk,s מ-ETA לעוגן; γMs גזירה
        rows.push({ id: 'anchor-vlever', label: 'עוגנים: גזירה עם זרוע (פלדה)', ref: 'EN 1992-4 §7.2.2.3.2 (7.37)', demand: kN(V), capacity: kN(VM), util: V / VM, note: `la=${i.concrete.la}, αM=${i.concrete.alphaM ?? 2}, M0Rk,s=${i.concrete.M0Rks} N·mm (ETA), NEd/NRd,s=${(Ft / NRds).toFixed(2)}; γMs=${sr.gMs.toFixed(2)}` });
      }
      if (Ft > 0 && !sr.needsLever) {
        const nC = Math.max(Ft / ar.Ncone, ar.Npull ? Ft / ar.Npull : 0), vC = Math.max(V / sr.Vcp, sr.Vedge ? V / sr.Vedge : 0), it = anchorInteraction(Ft / ar.Nsteel, V / sr.Vsteel, nC, vC);
        rows.push({ id: 'anchor-inter-steel', label: 'עוגנים: אינטראקציה מתיחה+גזירה — פלדה', ref: 'EN 1992-4 §7.2.3.1 (7.54)', demand: Math.round(it.steel * 100) / 100, capacity: 1, util: it.steel, note: `(N/NRd,s)²+(V/VRd,s)²; N/NRd,s=${(Ft / ar.Nsteel).toFixed(2)}, V/VRd,s=${(V / sr.Vsteel).toFixed(2)}` });
        rows.push({ id: 'anchor-inter-conc', label: 'עוגנים: אינטראקציה מתיחה+גזירה — בטון', ref: 'EN 1992-4 §7.2.3.1 (7.55)/(7.56)', demand: Math.round(it.conc * 100) / 100, capacity: 1, util: nC <= 1 && vC <= 1 ? it.conc : Math.max(1.0001, it.conc), note: `max N/NRd,i=${nC.toFixed(2)}, max V/VRd,i=${vC.toFixed(2)}; (7.55) ${it.sum155.toFixed(2)} או (7.56) ${it.sum156.toFixed(2)}≤1.2 — מספיק אחד; מקסימום הניצולות מכל מצב כשל` });
      }
    } else notes.push('גזירת עוגנים (פלדה, pry-out, קצה) לא נבדקה: לא הוזנה גזירה בבסיס');
  } else notes.push('כשל בטון של עוגנים במתיחה לא נבדק: לא הוזנו hef/cEdge (EN 1992-4)');
  if (i.V !== undefined && i.V > 0) {
    const bs = baseShearRd({ Nc: Math.max(0, -i.N) * 1000, d: A.d, grade: A.grade, nTot: A.nPerSide * 2, fits: !!i.holesNotOversized }), V = i.V * 1000;
    rows.push({ id: 'base-shear', label: 'גזירה בבסיס: חיכוך' + (i.holesNotOversized ? ' + עוגנים' : ''), ref: 'EN 1993-1-8 §6.2.2(5)–(8), (6.1)–(6.3)', demand: kN(V), capacity: kN(bs.total), util: bs.total > 0 ? V / bs.total : Infinity, note: `Ff,Rd=0.2·Nc=${kN(bs.Ff)} kN (מלט-חול; 0 במתיחה)` + (i.holesNotOversized ? `; עוגנים ${A.nPerSide * 2}×${kN(bs.Fvb)} kN` : '; עוגנים לא נספרים (חורים מוגדלים — הנחה); ללא מחברי גזירה/שפה') });
  }
  notes.push('פיצול בטון (7.2.1.7) לא נבדק: דורש ccr,sp ו-N0Rk,sp מ-ETA או זיון; אינטראקציה עם זיון משלים (7.2.3.2); גזירה עם זרוע רק אם הוזנו la ו-M0Rk,s מ-ETA', 'מחברי גזירה/שפה בבסיס ומעיכתם בבטון (EN 1992-1-1) לא נבדקו', 'fjd: αcc=1.0, γc=1.5 מומלצים (EN 1992-1-1 לא בקבצים), kj=' + (i.kj ?? 1));
  return { rows, notes };
}

/** חילוץ קלט פלטת בסיס מבנייה: עוגנים, ריתוכי העמוד לפלטה (מגדירים את מיקום העמוד), מרווחים. מחזיר מחרוזת הסבר אם אי אפשר */
export function baseFromBuild(b: BuildDTO, col: BaseInput['col'], steel: SteelName, fck: number, N: number, M: number, kj = 1, concrete?: BaseInput['concrete']): BaseInput | string {
  const anch = new Set(b.bolts.filter((x) => x.anchor).map((x) => x.id)); if (!anch.size) return 'אין ברגי עוגן במחבר';
  const gs = holeGeometry(b).filter((g) => g.boltId && anch.has(g.boltId)); if (!gs.length) return 'לא אותרו קדחי עוגנים בפלטה';
  const pl = b.plates.find((p) => p.id === gs[0].plateId)!, ws = b.welds.filter((w) => w.between.includes(pl.memberId)); if (!ws.length) return 'אין ריתוך עמוד-פלטה לזיהוי מיקום העמוד';
  const proj = (P: { x: number; y: number; z: number }): [number, number] => { const r = { x: P.x - pl.center.x, y: P.y - pl.center.y, z: P.z - pl.center.z }; return [r.x * pl.X.x + r.y * pl.X.y + r.z * pl.X.z, r.x * pl.Y.x + r.y * pl.Y.y + r.z * pl.Y.z]; };
  const pts = ws.flatMap((w) => w.lines.flatMap((l) => [proj(l.a), proj(l.b)])), us = pts.map((q) => q[0]), vs = pts.map((q) => q[1]);
  const du = Math.max(...us) - Math.min(...us), dv = Math.max(...vs) - Math.min(...vs), ax = du >= dv ? 0 : 1, depth = ax === 0 ? du : dv;
  if (Math.abs(depth - col.h) > 0.2 * col.h) return `מידות ריתוך העמוד (${depth.toFixed(0)}) אינן תואמות לגובה העמוד (${col.h}) — זיהוי כיוון נכשל`;
  const ctr = ((ax === 0 ? Math.max(...us) + Math.min(...us) : Math.max(...vs) + Math.min(...vs))) / 2;
  const co = (g: { u: number; v: number }) => (ax === 0 ? g.u : g.v) - ctr, out = gs.filter((g) => Math.abs(co(g)) > col.h / 2);
  const pos = out.filter((g) => co(g) > 0), neg = out.filter((g) => co(g) < 0);
  if (!pos.length || pos.length !== neg.length) return 'עוגנים אינם סימטריים משני צדי העמוד (מחוץ לאגפים) — הבדיקה האוטומטית תומכת רק בפריסה סימטרית';
  const a = Math.min(...ws.map((w) => w.a)), zT = pos.reduce((x, g) => x + co(g), 0) / pos.length, m = pos.reduce((x, g) => x + (co(g) - col.h / 2), 0) / pos.length - 0.8 * a * Math.SQRT2;
  const ext = (k: 0 | 1) => { const v = pl.poly.map((q) => q[k]); return Math.max(...v) - Math.min(...v); }, bo = b.bolts.find((x) => anch.has(x.id))!;
  const e = Math.min(...pos.map((g) => g.e)); if (!(m > 0)) return 'm ≤ 0 (עוגן קרוב מדי לאגף העמוד)';
  return { col, steel, tp: pl.t, bp: ext(ax === 0 ? 1 : 0), hp: ext(ax === 0 ? 0 : 1), fck, kj, anchors: { d: bo.d, grade: bo.grade, nPerSide: pos.length, zT, m, e }, weldA: a, N, M, concrete, tPos: pos.map((g) => ({ a: ax === 0 ? g.u : g.v, p: ax === 0 ? g.v : g.u })) };
}
