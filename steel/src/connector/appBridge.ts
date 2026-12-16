/**
 * גשר בין שלבי פלטפורמת המחברים (`src/connector/stages/`) לבין האפליקציה — המקום היחיד שמחבר ביניהם.
 * כלל: אין כאן ייבוא של `geometry/detail` (מניעת מעגליות — `detail.ts` מייבא את הגשר).
 *   S1 `checkBoltGroup` + S2 `isSimple/polyArea` ← `boltRuleIssues` (נקרא מ-`buildDetail`)
 *   S11 `summarize`                              ← `issuesToQa` / `qaOfIssues` (כרטיס בעורך החיבור)
 *   S9 `validateTemplate/validateLibrary`        ← `templatesFromDetails` / `detailsFromTemplates` (`detailLibrary.ts`)
 */
import type { CustomDetail, ValidationIssue } from '../model/types';
import { polyOf } from './kernel';
import { BOLT_TABLE } from './boltTable';
import { checkBoltGroup } from './stages/boltRules';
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
  PROFILE: 'QA-PROFILE-CHANGED', BOLT_ACCESS: 'QA-ACCESS', CD_MISSING: 'QA-REF-LOST',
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
