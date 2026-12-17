# S9 — templateSchema: סכמת תבנית מחבר מגורסנת (אימות, מיגרציה, חתימה)
קובץ: templateSchema

## מטרה
פורמט קובץ יחיד וקבוע לתבנית מחבר ולספריית מחברים, לייבוא וייצוא בין פרויקטים: אימות מלא עם כל השגיאות (לא רק הראשונה), מיגרציה מפורמט ישן (אובייקט "חשוף" ללא שדה schema) לפורמט 1, JSON קנוני דטרמיניסטי וחתימה (hash) יציבה לזיהוי זהות/שינוי.

## מחוץ לתחום
אימות עומק של פעולות הגיאומטריה (`ops`) — כל פעולה נבדקת רק בשדות `k` ו-`id`; הערכת ביטויים; שמירה לקובץ; ממשק.

## חתימה מחייבת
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

## דוגמאות מספריות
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

## כללים נוספים
- `validateTemplate`/`migrateTemplate` מחזירים עותק עמוק (JSON־בטוח); לא משנים את הקלט. שדות לא מוכרים ב-`detail` ובפעולות נשמרים כפי שהם.
- `warnings`: שדה `detail.version` שאינו מספר שלם חיובי ⇒ אזהרה `TPL-VERSION` (לא שגיאה).
- הכל דטרמיניסטי; בלי `JSON.stringify` על קלט שעלול להכיל מחזורים (זהה ומחזיר `EXT-CYCLE` על אובייקט מעגלי ב-`canonicalJson`).
- קידוד UTF-8 לחתימה: אפשר `new TextEncoder()`.

## קריטריון קבלה
אריץ את הבדיקות שלך ואת הדוגמאות לעיל כולל ה-hash המדויק, מחרוזות עבריות בשמות, ותבנית עם 500 פעולות (פחות משנייה). `tsc --noEmit` נקי.
