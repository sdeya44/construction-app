# חבילת שלב — S12 — variantDiff: חתימה גאומטרית, הבדלים בין וריאנטים וקבוצות זהות

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
שלוש פונקציות טהורות שמשוות שני "וריאנטים" של פרט מחבר (אוסף חלקים: פלטות, ברגים, ריתוכים, כשכל חלק נושא מזהה יציב):
1. `diffVariants` — רשימה מדויקת של מה נוסף, מה הוסר, ומה השתנה (עם שם שדה, ערך ישן, ערך חדש, הפרש) — כדי להציג למשתמש "מה ישתנה" לפני "החל על מצבים זהים".
2. `groupIdentical` — חלוקה של רשימת וריאנטים לקבוצות של וריאנטים זהים (בסבולת), לפי סדר הקלט.
3. `signature` — מחרוזת קנונית דטרמיניסטית (מפתח מטמון) שאינה תלויה בסדר החלקים.

## מחוץ לתחום (אסור לממש)
חישוב הגאומטריה עצמה; השוואת חלקים לפי קרבה גאומטרית (ההתאמה היא אך ורק לפי מזהה חלק); סיבוב ושיקוף של מתאר פלטה; אחידות מערכות צירים; ממשק משתמש.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/variantDiff.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Poly, Result, Vec3 } from '../kernel';

export interface PlateSig { kind: 'plate'; id: string; t: number; origin: Vec3; x: Vec3; z: Vec3; poly: Poly }
export interface BoltSig  { kind: 'bolt';  id: string; d: number; grade: string; p: Vec3; axis: Vec3; length: number }
export interface WeldSig  { kind: 'weld';  id: string; type: 'fillet' | 'butt'; a: number; length: number; from: Vec3; to: Vec3 }
export type PartSig = PlateSig | BoltSig | WeldSig;

export interface VariantSig { id: string; parts: readonly PartSig[] }

export interface FieldDiff { path: string; a: string | number; b: string | number; delta?: number }  // delta רק למספרים: |b − a|
export interface PartDiff { id: string; kind: PartSig['kind']; changes: FieldDiff[] }                 // kind = הסוג ב-a
export interface VariantDiff { same: boolean; added: string[]; removed: string[]; changed: PartDiff[]; maxDelta: number }

export interface DiffOptions { tol?: number }   // סבולת אורכים, מ"מ; ברירת מחדל 0.1

export function diffVariants(a: VariantSig, b: VariantSig, o?: DiffOptions): Result<VariantDiff>;
export function groupIdentical(vs: readonly VariantSig[], o?: DiffOptions): Result<string[][]>;
export function signature(v: VariantSig): Result<string>;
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
כללי ההשוואה (חובה): חלקים מותאמים רק לפי `id`. `added` = מזהים שיש ב-`b` ואין ב-`a`; `removed` = להפך; שניהם ממוינים עולה בהשוואת מחרוזות רגילה (`<`). `changed` ממוין לפי `id` באותה השוואה, ומכיל רק חלקים שיש בהם לפחות שינוי אחד. אם לאותו `id` יש `kind` שונה — רשומת שינוי יחידה `{ path:'kind', a:<kind של a>, b:<kind של b> }` (בלי `delta`) ואין השוואת שדות נוספת. סדר השדות בתוך חלק קבוע: **plate:** `t`, `origin.x`, `origin.y`, `origin.z`, `x.x`, `x.y`, `x.z`, `z.x`, `z.y`, `z.z`, ואז המתאר: אם מספר הנקודות שונה — רשומה אחת `poly.n` (a,b = מספר הנקודות, `delta` = ההפרש המוחלט) ולא עוד שדות מתאר; אחרת לכל `i` בסדר עולה `poly.pts[i].x`, `poly.pts[i].y`, ואחריהם לכל `i` `poly.bulge[i]`. **bolt:** `d`, `grade`, `p.x`, `p.y`, `p.z`, `axis.x`, `axis.y`, `axis.z`, `length`. **weld:** `type`, `a`, `length`, `from.x`, `from.y`, `from.z`, `to.x`, `to.y`, `to.z`. סבולות (הפרש מוחלט ≤ הסבולת = זהה, כולל שוויון): כל אורך/מיקום/עובי/קוטר/גודל תפר/קואורדינטת נקודת מתאר — `tol` (ברירת מחדל 0.1); רכיבי וקטורי כיוון (`x`,`z`,`axis`) ו-`bulge` — `1e-4` קבוע; מחרוזות (`grade`,`type`) — שוויון מדויק. `maxDelta` = ה-`delta` הגדול ביותר מבין כל השינויים (0 אם אין). `same` = אין `added`, אין `removed`, אין `changed`.
בסיס לדוגמאות: `A = { id:'A', parts:[ P1, B1.1, W1 ] }` כש:
`P1 = { kind:'plate', id:'P1', t:12, origin:[0,0,0], x:[1,0,0], z:[0,0,1], poly: מלבן (0,0),(200,0),(200,150),(0,150) ללא קשתות }`,
`B1.1 = { kind:'bolt', id:'B1.1', d:16, grade:'8.8', p:[50,40,0], axis:[0,0,1], length:40 }`,
`W1 = { kind:'weld', id:'W1', type:'fillet', a:5, length:150, from:[0,0,0], to:[150,0,0] }`.
1. `B` = `A` אבל `P1.t=14`, `B1.1.d=20`, ויש חלק נוסף `B1.2` (עותק של `B1.1` עם `p:[150,40,0]`) ⇒ `diffVariants(A,B)` = `{ same:false, added:['B1.2'], removed:[], changed:[ { id:'B1.1', kind:'bolt', changes:[{path:'d', a:16, b:20, delta:4}] }, { id:'P1', kind:'plate', changes:[{path:'t', a:12, b:14, delta:2}] } ], maxDelta:4 }`. ההיפוך `diffVariants(B,A)`: `added:[]`, `removed:['B1.2']`, אותם שינויים עם `a`/`b` מוחלפים ואותם `delta`.
2. `P1.t = 12.05` ⇒ זהה (`same:true`, `changed:[]`, `maxDelta:0`). `P1.t = 12.11` ⇒ `changed` עם `{path:'t', a:12, b:12.11, delta:0.11}` (השוואת `delta` בסבולת `1e-9`). עם `{tol:0.2}` — `12.11` זהה.
3. `B1.1.axis = [0, 0.00005, 1]` ⇒ זהה; `[0, 0.0005, 1]` ⇒ `{path:'axis.y', a:0, b:0.0005, delta:0.0005}`.
4. סדר החלקים ב-`parts` לא משנה: `diffVariants(A, A עם parts בסדר הפוך).same === true`.
5. אותו `id` `'X1'` — בורג ב-`a`, ריתוך ב-`b` ⇒ `changed:[{id:'X1', kind:'bolt', changes:[{path:'kind', a:'bolt', b:'weld'}]}]`.
6. מתאר פלטה עם 4 נקודות מול 5 ⇒ רשומה `{path:'poly.n', a:4, b:5, delta:1}` (ואין `poly.pts[...]`). בשני מתארים עם 4 נקודות ונקודה אחת שונה ב-5 מ"מ ב-`x` ⇒ `{path:'poly.pts[2].x', a:200, b:205, delta:5}`.
7. `groupIdentical([A, A2, B])` כש-`A2` = `A` עם `P1.t=12.05` וחלקים בסדר הפוך (ו-`id:'A2'`), ו-`B` מדוגמה 1 (`id:'B'`) ⇒ `[['A','A2'],['B']]`. האלגוריתם: עוברים על הקלט בסדר; כל וריאנט מצטרף לקבוצה **הראשונה** שהנציג שלה (הוריאנט הראשון בקבוצה) זהה לו (`diffVariants(...).same`), אחרת פותח קבוצה חדשה. רשימה ריקה ⇒ `[]`.
8. `signature`: מחרוזת `JSON.stringify` של `{ parts:[ ... ] }`, כש-`parts` ממוין לפי `id` (השוואה רגילה), כל חלק כאובייקט עם המפתחות לפי הסדר הזה: `kind`, `id`, ואז שדות החלק לפי הסדר שבחתימה (plate: `t`,`origin`,`x`,`z`,`poly:{pts,bulge}`; bolt: `d`,`grade`,`p`,`axis`,`length`; weld: `type`,`a`,`length`,`from`,`to`); וקטורים כמערכי 3 מספרים, נקודות מתאר כמערכי 2; כל מספר מעוגל ל-3 ספרות אחרי הנקודה (`-0` ⇒ `0`). ה-`id` של הוריאנט אינו חלק מהחתימה. לדוגמה, וריאנט `{ id:'V', parts:[{kind:'bolt', id:'B1', d:16, grade:'8.8', p:[1,2,3], axis:[0,0,1], length:40}] }` ⇒ `{"parts":[{"kind":"bolt","id":"B1","d":16,"grade":"8.8","p":[1,2,3],"axis":[0,0,1],"length":40}]}`. סדר חלקים שונה ⇒ אותה חתימה; `P1.t=12.0004` ⇒ אותה חתימה כמו `12`; `12.0006` ⇒ חתימה שונה.
9. שגיאות (`ok:false`), בסדר הבדיקה: מספר לא סופי בכל שדה מספרי (כולל רכיבי וקטורים, נקודות מתאר, `bulge`) ⇒ `S12-NUM`; `tol` שאינו סופי או `≤ 0` ⇒ `S12-TOL`; שני חלקים עם אותו `id` באותו וריאנט ⇒ `S12-DUP`; מתאר פלטה עם פחות מ-2 נקודות, או ש-`bulge.length` שונה ממספר הנקודות ⇒ `S12-POLY`; ב-`groupIdentical` — שני וריאנטים עם אותו `id` ⇒ `S12-DUPV` (נבדק אחרי כל השאר).

## כללים נוספים לשלב
- `diffVariants` בודקת תקינות (NUM, TOL, DUP, POLY) של **שני** הוריאנטים לפני ההשוואה (a קודם).
- הקלט לא משתנה; פלט חדש (בלי הפניות לאובייקטים מהקלט); בלי `Math.random`/`Date`.
- ביצועים: וריאנטים של 500 חלקים כל אחד — `diffVariants` ב-`< 100ms`; `groupIdentical` של 200 וריאנטים בני 50 חלקים ב-`< 1 שנייה`.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S12-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/variantDiff.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-variantDiff.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S12-01`, `S12-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות (השוואה מדויקת), ועוד: סימטריה (`diff(a,b)` ו-`diff(b,a)` מחליפות `added`/`removed` ו-`a`/`b`); `groupIdentical` על 3 וריאנטים זהים ו-2 שונים; שוויון בדיוק על גבול הסבולת (`12.1` מול `12` עם `tol 0.1` — זהה); `tsc --noEmit` נקי.
