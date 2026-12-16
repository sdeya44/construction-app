# חבילת שלב — S9 — templateSchema: סכמת תבנית מחבר מגורסנת (אימות, מיגרציה, חתימה)

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
פורמט קובץ יחיד וקבוע לתבנית מחבר ולספריית מחברים, לייבוא וייצוא בין פרויקטים: אימות מלא עם כל השגיאות (לא רק הראשונה), מיגרציה מפורמט ישן (אובייקט "חשוף" ללא שדה schema) לפורמט 1, JSON קנוני דטרמיניסטי וחתימה (hash) יציבה לזיהוי זהות/שינוי.

## מחוץ לתחום (אסור לממש)
אימות עומק של פעולות הגיאומטריה (`ops`) — כל פעולה נבדקת רק בשדות `k` ו-`id`; הערכת ביטויים; שמירה לקובץ; ממשק.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/templateSchema.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Result } from '../kernel';

export const CURRENT_FORMAT = 1;

export interface TemplateVar { name: string; expr: string; note?: string }
export interface TemplateParam {
  name: string; label: string; kind: 'number' | 'select' | 'toggle';
  unit?: string; min?: number; max?: number;
  options?: { value: number; label: string }[];
  group?: string; show?: boolean; hint?: string;
}
export interface TemplateOp { k: string; id: string; [key: string]: unknown }
export interface TemplateDetail {
  id: string; name: string; note?: string;
  vars: TemplateVar[];
  params?: TemplateParam[];
  ops: TemplateOp[];
  family?: string; category?: string; version?: number;
  match?: { member?: string[]; host?: string[]; angMin?: number; angMax?: number };
  provenance?: { url?: string; path?: string; basis?: string; commit?: string };
  [key: string]: unknown; // שדות לא מוכרים נשמרים (תאימות קדימה)
}
export interface ConnectorTemplate { schema: 'kayan-connector'; format: 1; detail: TemplateDetail }
export interface ConnectorLibrary { schema: 'kayan-connector-library'; format: 1; items: ConnectorTemplate[] }

export function validateTemplate(raw: unknown): Result<ConnectorTemplate>;
export function migrateTemplate(raw: unknown): Result<ConnectorTemplate>;
export function validateLibrary(raw: unknown): Result<ConnectorLibrary>;
/** JSON קנוני: מפתחות ממוינים רקורסיבית, בלי רווחים, undefined מושמט, סדר מערכים נשמר; מספר לא סופי ⇒ ok:false (EXT-NUM) */
export function canonicalJson(v: unknown): Result<string>;
/** FNV-1a 32 סיביות על בתי UTF-8 של ה-JSON הקנוני, 8 תווי hex קטנים */
export function templateHash(t: ConnectorTemplate): Result<string>;
```

## טיפוסי הליבה (מועתקים מילולית מ-`src/connector/kernel.ts`; אסור לשנות)
ייבא אותם כך: `import { ... } from '../kernel';` (בקובץ הבדיקות: `'../src/connector/kernel'`). אל תעתיק ואל תגדיר אותם מחדש.

```ts
/**
 * ליבת טיפוסים של פלטפורמת המחברים — עצמאית לחלוטין (אין ייבוא מהאפליקציה).
 * שלבים חיצוניים (`stages/*.ts`) נכתבים מעל הקובץ הזה בלבד, ולכן אפשר לפתח אותם בלי הריפו.
 * החיבור למודל האמיתי נעשה רק ב-`adapters.ts`. תיעוד: docs/connector-platform.md.
 *
 * מוסכמות: אורכים במ"מ, זוויות במעלות, צירים ימניים. שגיאות והודעות בעברית.
 */

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

/** סבולות השוואה דיגיטליות מוצעות — לא סבולות ייצור בשטח */
export const TOL = { len: 0.1, ang: 0.01 } as const;
export const nearLen = (a: number, b: number, tol: number = TOL.len): boolean => Math.abs(a - b) <= tol;
export const nearAng = (a: number, b: number, tol: number = TOL.ang): boolean => Math.abs(a - b) <= tol;

/** מערכת צירים מקומית: ראשית + שלושה צירי יחידה ימניים */
export interface Frame { o: Vec3; x: Vec3; y: Vec3; z: Vec3 }

/**
 * מתאר סגור במישור. `bulge[i]` — קשת בין `pts[i]` ל-`pts[(i+1)%n]` בסגנון DXF:
 * tan(זווית הקשת/4); 0 = קטע ישר; חיובי = נגד כיוון השעון. אורך `bulge` שווה לאורך `pts`.
 */
export interface Poly { pts: readonly Vec2[]; bulge: readonly number[] }

/** הודעה למשתמש: קוד יציב (לבדיקות) + טקסט בעברית */
export interface Msg { code: string; text: string }

export type Result<T> =
  | { ok: true; value: T; warnings: Msg[] }
  | { ok: false; errors: Msg[] };

export const ok = <T>(value: T, warnings: Msg[] = []): Result<T> => ({ ok: true, value, warnings });
export const fail = <T = never>(code: string, text: string, more: Msg[] = []): Result<T> => ({ ok: false, errors: [{ code, text }, ...more] });

/** מקור של כלל תקני — חובה לכל ערך מספרי שנגזר מתקן (בלי מקור ⇒ אסור להשתמש בערך) */
export interface RuleSource { standard: string; edition: string; clause: string }

/** מצולע ישר־קטעים מרשימת נקודות */
export const polyOf = (pts: readonly Vec2[]): Poly => ({ pts, bulge: pts.map(() => 0) });

/** תקינות בסיסית של מתאר: ≥3 נקודות, אורך bulge תואם, ערכים סופיים */
export function checkPoly(p: Poly): Msg[] {
  const out: Msg[] = [];
  if (p.pts.length < 3) out.push({ code: 'POLY-N', text: 'מתאר דורש לפחות 3 נקודות' });
  if (p.bulge.length !== p.pts.length) out.push({ code: 'POLY-BULGE', text: 'מספר ערכי הקשת אינו תואם למספר הנקודות' });
  if (p.pts.some((q) => !Number.isFinite(q[0]) || !Number.isFinite(q[1])) || p.bulge.some((b) => !Number.isFinite(b))) out.push({ code: 'POLY-NUM', text: 'ערך לא סופי במתאר' });
  return out;
}
```

## דוגמאות מספריות (חובה שיעברו; הפכו אותן לבדיקות)
תבנית מינימלית `M` = `{schema:'kayan-connector', format:1, detail:{id:'t1', name:'Test', vars:[{name:'a', expr:'10'}], ops:[{k:'cut', id:'c1'}]}}`.
1. `canonicalJson(M)` ⇒ בדיוק `{"detail":{"id":"t1","name":"Test","ops":[{"id":"c1","k":"cut"}],"vars":[{"expr":"10","name":"a"}]},"format":1,"schema":"kayan-connector"}`.
2. `templateHash(M)` ⇒ `f0938714`. (בדיקת שפיות למימוש FNV-1a: מחרוזת ריקה ⇒ `811c9dc5`, `"a"` ⇒ `e40c292c`.)
3. `validateTemplate(M)` ⇒ `ok:true`. סדר מפתחות שונה באובייקט הקלט ⇒ אותו `templateHash`.
4. `migrateTemplate({id:'t1', name:'Test', vars:[{name:'a',expr:'10'}], ops:[{k:'cut',id:'c1'}]})` (פורמט ישן חשוף) ⇒ `ok:true`, ו-`templateHash` של התוצאה = `f0938714`. `migrateTemplate(M)` ⇒ אותו דבר. `format:2` ⇒ `ok:false`, `TPL-FUTURE`.
5. שגיאות (כולן נאספות, כל הודעה כוללת נתיב כמו `detail.vars[1].name`). אימות `validateTemplate` מחזיר את כל השגיאות יחד בתוך `errors`:
   - לא אובייקט ⇒ `TPL-TYPE`; `schema` שגוי ⇒ `TPL-SCHEMA`; `format` שאינו 1 ⇒ `TPL-FORMAT`.
   - `id`/`name` ריקים או לא מחרוזת ⇒ `TPL-ID` / `TPL-NAME`.
   - `vars` לא מערך ⇒ `TPL-VARS`; שם משתנה שאינו מזהה חוקי (`^[A-Za-z_֐-׿][A-Za-z0-9_֐-׿]*$` — בלי נקודה) ⇒ `TPL-VAR-NAME`; שם כפול ⇒ `TPL-VAR-DUP`; `expr` שאינו מחרוזת ⇒ `TPL-VAR-EXPR`.
   - `params`: `name` שאינו אחד ממשתני `vars` ⇒ `TPL-PARAM-NOVAR`; `kind` לא חוקי ⇒ `TPL-PARAM-KIND`; `min > max` ⇒ `TPL-PARAM-RANGE`; `kind:'select'` בלי `options` לא ריק ⇒ `TPL-PARAM-OPTIONS`; שם פרמטר כפול ⇒ `TPL-PARAM-DUP`.
   - `ops` לא מערך או ריק ⇒ `TPL-OPS`; פעולה בלי `k` מחרוזת לא ריקה ⇒ `TPL-OP-K`; בלי `id` ⇒ `TPL-OP-ID`; `id` כפול ⇒ `TPL-OP-DUP`.
6. `validateLibrary({schema:'kayan-connector-library', format:1, items:[M, M]})` ⇒ `ok:false`, `TPL-DUP-ID` (מזהה `t1` כפול). פריט פגום ⇒ שגיאות עם הקידומת `items[1].`. ספרייה תקינה עם 2 תבניות שונות ⇒ `ok:true`. פריטים בפורמט ישן בתוך `items` עוברים מיגרציה אוטומטית.
7. `canonicalJson({b:1, a:[2,{d:1,c:undefined}], e:NaN})` ⇒ `ok:false`, `EXT-NUM`. `canonicalJson({b:1, a:[2,{d:1,c:undefined}]})` ⇒ `{"a":[2,{"d":1}],"b":1}`.

## כללים נוספים לשלב
- `validateTemplate`/`migrateTemplate` מחזירים עותק עמוק (JSON־בטוח); לא משנים את הקלט. שדות לא מוכרים ב-`detail` ובפעולות נשמרים כפי שהם.
- `warnings`: שדה `detail.version` שאינו מספר שלם חיובי ⇒ אזהרה `TPL-VERSION` (לא שגיאה).
- הכל דטרמיניסטי; בלי `JSON.stringify` על קלט שעלול להכיל מחזורים (זהה ומחזיר `EXT-CYCLE` על אובייקט מעגלי ב-`canonicalJson`).
- קידוד UTF-8 לחתימה: אפשר `new TextEncoder()`.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S9-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/templateSchema.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-templateSchema.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S9-01`, `S9-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את הבדיקות שלך ואת הדוגמאות לעיל כולל ה-hash המדויק, מחרוזות עבריות בשמות, ותבנית עם 500 פעולות (פחות משנייה). `tsc --noEmit` נקי.
