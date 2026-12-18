/**
 * גשר בין שלבי פלטפורמת המחברים (`src/connector/stages/`) לבין האפליקציה — המקום היחיד שמחבר ביניהם.
 * כלל: אין כאן ייבוא של `geometry/detail` (מניעת מעגליות — `detail.ts` מייבא את הגשר).
 *   S1 `checkBoltGroup` + S2 `isSimple/polyArea` ← `boltRuleIssues` (נקרא מ-`buildDetail`)
 *   S11 `summarize`                              ← `issuesToQa` / `qaOfIssues` (כרטיס בעורך החיבור)
 *   S9 `validateTemplate/validateLibrary`        ← `templatesFromDetails` / `detailsFromTemplates` (`detailLibrary.ts`)
 *   S8 `planWelds`                               ← `weldStitch` (ריתוך לסירוגין בפעולת `weld`, נקרא מ-`buildDetail`)
 *   S7 `boltLayout`                              ← `gridHoles` (הסרת חורים מרשת בפעולת holes)
 *   S3 `copeProfile`                             ← `copeCheck` (אימות מידות קיטום קצה בפעולת cope)
 *   S4 `stiffenerOutline`                        ← `stiffenerPoly` (צורת הפלטה `stiff` — צלע חיזוק לווב בעמוד/קורת I)
 *   S10 `matchConnectors`                        ← `rankStudioFit` (דירוג פרטי סטודיו באשף, `connRegistry.candidates`)
 */
import type { CustomDetail, ValidationIssue } from '../model/types';
import { polyOf } from './kernel';
import { BOLT_TABLE } from './boltTable';
import { checkBoltGroup } from './stages/boltRules';
import { matchConnectors, type JointKind, type Rule, type SectionKind } from './stages/connMatcher';
import { planWelds } from './stages/weldPlan';
import { boltLayout } from './stages/boltLayout';
import { copeProfile } from './stages/cope';
import { baseRibOutline, stiffenerLevels, stiffenerOutline } from './stages/stiffener';
import { isSimple, polyArea } from './stages/contour2d';
import { summarize, type QaFact, type QaInput, type QaSummary } from './stages/qaStatus';
import { canonicalJson, CURRENT_FORMAT, migrateTemplate, validateLibrary, type ConnectorLibrary, type ConnectorTemplate } from './stages/templateSchema';

export interface PlateBolt { x: number; y: number; d: number; d0: number }

/** סף התעלמות מעיגול (כמו `edgeChecks` הקיים): חריגה קטנה מזה אינה אזהרה */
const SLACK = 0.01;

/**
 * S1+S2 על פלטה אחת: מרווחי ברגים (p1/p2 מינימום) וחור מחוץ למתאר.
 * מרחק שפה מינימלי **לא** מדווח כאן — הוא כבר מדווח כ-`CD_EDGE` (עם תיקון בלחיצה).
 * מקסימומים (S1-EDGE-MAX, S1-PITCH-MAX) לא מדווחים: תלויים בחשיפה לתנאי סביבה ובסוג הכוח (דחיסה/מתיחה), שהאפליקציה אינה יודעת.
 */
export function boltRuleIssues(o: { detName: string; elementId: string; label: string; outline: readonly (readonly [number, number])[]; t: number; bolts: readonly PlateBolt[] }): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  if (o.outline.length < 3 || o.bolts.length === 0 || !(o.t > 0)) return out;
  let poly = polyOf(o.outline.map(([x, y]) => [x, y] as const));
  const simple = isSimple(poly); // Result<boolean>: מתאר פגום (נקודות כפולות/לא סופי) נחשב גם הוא בלתי תקין
  if (!simple.ok || !simple.value) {
    out.push({ code: 'CD_OUTLINE', severity: 'warning', elementId: o.elementId, message: `פרט ${o.detName}: ${o.label} — מתאר הפלטה חותך את עצמו` });
    return out;
  }
  if (polyArea(poly) < 0) poly = polyOf([...o.outline].reverse().map(([x, y]) => [x, y] as const));
  // קבוצות לפי קוטר בורג וחור (מרווחים נבדקים בתוך קבוצה אחת)
  const groups = new Map<string, PlateBolt[]>();
  for (const b of o.bolts) { const k = `${b.d}/${b.d0}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(b); }
  const seen = new Set<string>();
  for (const g of groups.values()) {
    const r = checkBoltGroup({ d: g[0]!.d, d0: g[0]!.d0, t: o.t, exposed: false, holes: g.map((b) => [b.x, b.y] as const), outline: poly, table: BOLT_TABLE });
    if (!r.ok) continue; // קלט שהשלב דוחה (למשל d0<d) — לא מדווחים; בדיקות אחרות של האפליקציה אחראיות לכך
    for (const v of r.value) {
      if (v.code === 'S1-EDGE-MIN' || v.code === 'S1-EDGE-MAX' || v.code === 'S1-PITCH-MAX') continue;
      if ((v.code === 'S1-PITCH1-MIN' || v.code === 'S1-PITCH2-MIN') && v.measured >= v.limit - SLACK) continue;
      if (seen.has(v.code)) continue; // הודעה אחת לכל סוג, לא לכל זוג
      seen.add(v.code);
      const code = v.code === 'S1-OUTSIDE' ? 'BOLT_OUTSIDE' : 'BOLT_RULE';
      out.push({ code, severity: 'warning', elementId: o.elementId, message: `פרט ${o.detName}: ${o.label} — ${v.text} (מינימום מקובל, אינו בדיקת חוזק)` });
    }
  }
  return out;
}

/** קודי מנוע ← קודי QA של S11; קוד שאינו ממופה נשמר כמות שהוא */
const QA_OF: Record<string, string> = {
  CLASH: 'QA-CLASH', BOLT_OUTSIDE: 'QA-HOLE-OUT', CD_BOLT: 'QA-BOLT-MISS', CD_EXPR: 'QA-GEOM-INVALID', CD_OUTLINE: 'QA-GEOM-INVALID',
  PROFILE: 'QA-PROFILE-CHANGED', BOLT_ACCESS: 'QA-ACCESS', CD_MISSING: 'QA-REF-LOST', CD_OWNER: 'QA-REF-LOST',
};

export function issuesToQa(issues: readonly ValidationIssue[], checked = true): QaInput {
  const facts: QaFact[] = issues.map((i) => ({ code: QA_OF[i.code] ?? i.code, severity: i.severity, ...(i.elementId ? { where: i.elementId } : {}), text: i.message }));
  return { checked, facts };
}
export const qaOfIssues = (issues: readonly ValidationIssue[]): QaSummary => summarize(issuesToQa(issues));

/** פרטי האפליקציה ← ספריית תבניות קנונית (S9). נכשל עם הודעת השגיאה הראשונה (עברית) */
export function templatesFromDetails(details: readonly CustomDetail[]): ConnectorLibrary {
  return { schema: 'kayan-connector-library', format: CURRENT_FORMAT, items: details.map((d) => ({ schema: 'kayan-connector', format: CURRENT_FORMAT, detail: structuredClone(d) as unknown as ConnectorTemplate['detail'] })) };
}
export function exportTemplates(details: readonly CustomDetail[]): string {
  const lib = templatesFromDetails(details);
  const v = validateLibrary(lib);
  if (!v.ok) throw new Error(`הפרטים אינם עומדים בסכמת התבניות: ${v.errors[0]!.text}`);
  const j = canonicalJson(v.value);
  if (!j.ok) throw new Error(j.errors[0]!.text);
  return JSON.stringify(JSON.parse(j.value), null, 1);
}

/** קובץ בסכמת S9 (ספרייה או תבנית בודדת, כולל פורמטים ישנים דרך migrate) ← פרטים. מחזיר null אם הקובץ אינו בסכמה זו */
export function detailsFromTemplates(raw: unknown): CustomDetail[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = (raw as { schema?: unknown }).schema;
  if (s === 'kayan-connector-library') {
    const v = validateLibrary(raw);
    if (!v.ok) throw new Error(`קובץ תבניות לא תקין: ${v.errors[0]!.text}`);
    return v.value.items.map((t) => t.detail as unknown as CustomDetail);
  }
  if (s === 'kayan-connector') {
    const v = migrateTemplate(raw);
    if (!v.ok) throw new Error(`תבנית לא תקינה: ${v.errors[0]!.text}`);
    return [v.value.detail as unknown as CustomDetail];
  }
  return null;
}

/**
 * S8 על קו ריתוך בודד: ריתוך לסירוגין (קטעים באורך `len` ומרווח `gap`, המרווח מותאם לפיזור שווה).
 * קו קצר מ-2·len+gap ⇒ רציף (S8-W-CONTINUOUS). מחזיר את האורך האפקטיבי (סך הקטעים) — זה האורך שנספר בכתב הכמויות.
 */
export function weldStitch(length: number, len: number, gap: number): { effective: number; n: number; gap: number; continuous: boolean; warning?: string } | null {
  if (!(length > 0) || !(len > 0) || !(gap >= 0)) return null;
  const r = planWelds([{ a: 0, b: 1, p0: [0, 0], p1: [length, 0], length }], { pattern: { kind: 'intermittent', len, gap }, sides: 1, size: 1 });
  if (!r.ok) return null;
  const continuous = r.warnings.some((w) => w.code === 'S8-W-CONTINUOUS');
  const n = r.value.segments.length;
  const eff = r.value.totalLength;
  const g = n > 1 ? (length - n * len) / (n - 1) : 0;
  return { effective: eff, n, gap: continuous ? 0 : Math.round(g * 100) / 100, continuous, warning: r.warnings.find((w) => w.code === 'S8-W-CONTINUOUS')?.text };
}

/** משפחת חתך באפליקציה ← סוג חתך של S10 (לא ממופה ⇒ undefined) */
const KIND_OF: Record<string, SectionKind> = { IPE: 'I', INP: 'I', HEA: 'H', HEB: 'H', HEM: 'H', RHS: 'RHS', SHS: 'RHS', CHS: 'CHS', L: 'L', UPN: 'C', UPE: 'C', C: 'C', Z: 'C', PL: 'PL' };
const ALL_KINDS: SectionKind[] = ['I', 'H', 'RHS', 'CHS', 'L', 'C', 'PL'];
const ALL_JOINTS: JointKind[] = ['beam-web', 'beam-flange', 'beam-end', 'splice', 'cross', 'base'];
export interface StudioFitScore { score: number; ok: boolean; why: string }

/**
 * S10 על פרטי סטודיו: כל פרט הופך לכלל (מתנאי ההתאמה שלו) והאתר לפגישה; הציון קובע סדר בתוך אותה רמת התאמה.
 * ⚠ נוסחת הציון (קרבה לאמצע טווח הזווית) היא היוריסטיקה של הפלטפורמה, לא תקן.
 * אתר שחתכיו אינם ממופים ל-S10 ⇒ null (אין דירוג, הסדר הקיים נשמר).
 */
export function rankStudioFit(site: { mainFam: string; hostFam: string; ang: number }, dets: readonly { id: string; match?: { member?: string[]; host?: string[]; angMin?: number; angMax?: number } }[]): Map<string, StudioFitScore> | null {
  const beam = KIND_OF[site.mainFam], support = KIND_OF[site.hostFam];
  if (!beam || !support || !Number.isFinite(site.ang) || dets.length === 0) return null;
  const kinds = (fs?: string[]) => { const k = (fs ?? []).map((f) => KIND_OF[f]).filter((x): x is SectionKind => !!x); return k.length ? [...new Set(k)] : ALL_KINDS; };
  const rules: Rule[] = dets.map((d) => ({
    id: d.id, nameHe: d.id, kinds: ALL_JOINTS, supports: kinds(d.match?.host), beams: kinds(d.match?.member),
    angleMin: Math.max(0, Math.min(180, d.match?.angMin ?? 0)), angleMax: Math.max(0, Math.min(180, d.match?.angMax ?? 180)), gapMax: 1e6, priority: 0,
  })).filter((r) => r.angleMin <= r.angleMax);
  const r = matchConnectors({ kind: 'beam-end', support, beam, angle: Math.max(0, Math.min(180, site.ang)), gap: 0 }, rules);
  if (!r.ok) return null;
  return new Map(r.value.map((m) => [m.id, { score: m.score, ok: m.ok, why: m.reasons[0]?.textHe ?? '' }]));
}

/**
 * S7: פריסת חורים — רשת ממורכזת (כמו פעולת `holes` הקיימת) עם הסרת חורים נבחרים, או מערך חופשי של נקודות, ובשני המקרים סיבוב.
 * `removed` = "עמודה,שורה" מופרדים בנקודה-פסיק (אינדקס מ-0, עמודה לפי px, שורה לפי py). `free` = "רוחב,אורך" לכל נקודה (מ"מ ביחס למרכז).
 * `angle` = סיבוב כל הפריסה במעלות, נגד כיוון השעון במערכת (רוחב, אורך).
 * מחזיר נקודות [across, along] ביחס למרכז הרשת, באותו סדר של הלולאה הקיימת; או הודעת שגיאה בעברית.
 */
export function gridHoles(o: { rows: number; cols: number; px: number; py: number; ring?: boolean; removed?: string; free?: string; angle?: number }): { pts: [number, number][] } | { error: string } {
  const parts = (txt: string) => txt.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
  const angle = o.angle ?? 0;
  if (o.free && o.free.trim()) {
    const pts: [number, number][] = [];
    for (const part of parts(o.free)) {
      const m = /^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/.exec(part);
      if (!m) return { error: `מערך חופשי: "${part}" אינו בפורמט רוחב,אורך` };
      pts.push([Number(m[1]), Number(m[2])]);
    }
    const r = boltLayout({ kind: 'free', pts, origin: [0, 0], angle });
    if (!r.ok) return { error: r.errors[0]?.text ?? 'מערך החורים אינו תקין' };
    return { pts: r.value.map((h) => [h.p[0], h.p[1]] as [number, number]) };
  }
  const removed: [number, number][] = [];
  for (const part of parts(o.removed ?? '')) {
    const m = /^(\d+)\s*[,\s]\s*(\d+)$/.exec(part);
    if (!m) return { error: `הסרת חורים: "${part}" אינו בפורמט עמודה,שורה` };
    removed.push([Number(m[1]), Number(m[2])]);
  }
  const r = boltLayout({ kind: 'grid', rows: o.rows, cols: o.cols, px: o.px, py: o.py, anchor: 'center', origin: [0, 0], angle, ring: o.ring, removed });
  if (!r.ok) return { error: r.errors[0]?.text ?? 'פריסת חורים לא תקינה' };
  return { pts: r.value.map((h) => [h.p[0], h.p[1]] as [number, number]) };
}

/** S3: אימות מידות קיטום קצה קורת I (גובה h, עובי אגף tf, אורך קטע L) — הודעות בעברית; בלי קיטום ⇒ תקין */
export function copeCheck(o: { h: number; tf: number; L: number; r: number; top?: { c: number; d: number }; bottom?: { c: number; d: number } }): { errors: string[]; warnings: string[] } {
  if (!o.top && !o.bottom) return { errors: [], warnings: [] };
  const r = copeProfile({ h: o.h, L: o.L, top: o.top, bottom: o.bottom, r: o.r, tf: o.tf });
  return r.ok ? { errors: [], warnings: r.warnings.map((w) => w.text) } : { errors: r.errors.map((e) => e.text), warnings: [] };
}

/** S4: מתאר צלע חיזוק לווב (חצי אחד, מפני הווב לקצה האגף). מחזיר נקודות [x לאורך האגף, y לאורך הווב] ומידות w, H — או הודעה בעברית */
export function stiffenerPoly(o: { h: number; bf: number; tf: number; tw: number; inset: number; gap: number; clipWeb: number; clipTip: number }): { pts: [number, number][]; w: number; H: number } | { error: string } {
  if (!(o.h > 0 && o.bf > 0 && o.tf > 0 && o.tw > 0)) return { error: 'צלע חיזוק נתמכת רק בפרופיל I עם אגפים וווב' };
  const r = stiffenerOutline(o);
  if (!r.ok) return { error: r.errors[0]?.text ?? 'מידות צלע החיזוק אינן תקינות' };
  return { pts: r.value.pts.map((p) => [p[0], p[1]] as [number, number]), w: (o.bf - o.tw) / 2 - o.inset, H: o.h - 2 * o.tf - 2 * o.gap };
}

/** S4: מרכזי אגפי קורה (מרחק מציר הקורה, חיובי מעלה) — למיקום צלעות חיזוק בעמוד מול אגפי הקורה הנכנסת; חתך לא תקין ⇒ null */
export function flangeLevels(h: number, tf: number): { top: number; bottom: number } | null {
  const r = stiffenerLevels({ top: h / 2, bottom: -h / 2, tf });
  if (!r.ok) return null;
  return { top: r.value.find((l) => l.flange === 'top')!.y, bottom: r.value.find((l) => l.flange === 'bottom')!.y };
}

/** S4: מתאר צלע בסיס (טרפז/משולש) — נקודות [x מפני העמוד, y מפני פלטת הבסיס] או הודעה בעברית */
export function baseRibPoly(o: { w: number; hRib: number; hOuter: number; clip: number }): { pts: [number, number][] } | { error: string } {
  const r = baseRibOutline(o);
  if (!r.ok) return { error: r.errors[0]?.text ?? 'מידות צלע הבסיס אינן תקינות' };
  return { pts: r.value.pts.map((p) => [p[0], p[1]] as [number, number]) };
}
