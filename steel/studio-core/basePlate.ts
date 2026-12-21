/**
 * עמוד I/H על פלטת בסיס (EN 1993-1-8 §6.2.5, 6.2.6.9–12, 6.2.8): קיבולת מומנט Mj,Rd לפי טבלה 6.7 מול N ו-M.
 * טרום-תכן: בטון — fjd מקלט משתמש (EN 1992-1-1 לא בקבצים); עוגנים — פלדה בלבד; ללא כשל בטון וללא גזירה.
 */
import rules from '../knowledge/rules.json';
import { tStubRd, boltFt, type SteelName } from './capacity';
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
  concrete?: { hef: number; cEdge: number; cracked: boolean; dh?: number }; /** kN (מתיחה +), kN·m */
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
  } else notes.push('כשל בטון של עוגנים במתיחה לא נבדק: לא הוזנו hef/cEdge (EN 1992-4)');
  notes.push('גזירה, pry-out, קצה בטון, פיצול ו-blow-out בעוגנים (EN 1992-4 §7.2.2) לא נבדקו', 'גזירה בבסיס (חיכוך + עוגנים, §6.2.8.1(5)) לא נבדקה', 'fjd: αcc=1.0, γc=1.5 מומלצים (EN 1992-1-1 לא בקבצים), kj=' + (i.kj ?? 1));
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
