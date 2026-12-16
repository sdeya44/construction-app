# חבילת שלב — S8 — weldPlan: מגעי ריתוך בין שני מתארים ותכנית ריתוך (רציף/מקוטע)

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
שתי פונקציות טהורות במישור משותף:
1. `findContacts` — מוצאת בין שני מתארי פלטות (`Poly` עם קטעים ישרים) את קטעי המגע (קצוות מתלכדים בחפיפה של אורך חיובי), כך שאפשר להציע ריתוך לאורכם.
2. `planWelds` — ממירה רשימת מגעים לתכנית ריתוך: רציף או מקוטע (אורך קטע ומרווח), עם מספר צדדים, ומחזירה את הקטעים והאורך הכולל.

## מחוץ לתחום (אסור לממש)
חישוב חוזק; גודל תפר מינימלי/מקסימלי לפי תקן; סוג תפר (פינה/חדירה); סימון בשרטוט; מתארים עם קשתות; מגע בין מתארים במישורים שונים; ציור.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/weldPlan.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Poly, Result, Vec2 } from '../kernel';

export interface Contact {
  a: number;            // אינדקס הקצה במתאר A (קצה i הוא מ-pts[i] אל pts[(i+1)%n])
  b: number;            // אינדקס הקצה במתאר B
  p0: Vec2;             // תחילת המגע, על הקצה של A, בכיוון הקצה של A
  p1: Vec2;             // סוף המגע
  length: number;       // |p1−p0|
}

export function findContacts(A: Poly, B: Poly): Result<Contact[]>;

export type WeldPattern =
  | { kind: 'continuous' }
  | { kind: 'intermittent'; len: number; gap: number };

export interface WeldSegment { contact: number; p0: Vec2; p1: Vec2; length: number }  // contact = אינדקס ברשימת המגעים שהתקבלה

export interface WeldPlan {
  segments: WeldSegment[];   // לפי אינדקס מגע ואז לפי מיקום
  sides: 1 | 2;
  size: number;              // גודל התפר (מ"מ), מועבר כמו שהוא
  totalLength: number;       // סכום אורכי הקטעים × sides, מעוגל ל-9 ספרות
}

export function planWelds(
  contacts: readonly Contact[],
  o: { pattern: WeldPattern; sides: 1 | 2; size: number },
): Result<WeldPlan>;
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
כללי המגע: שני קצוות מגעים אם הם מקבילים (או נגד־כיוון) בסבולת זווית `1e-6` (ערך מוחלט של המכפלה הווקטורית של וקטורי היחידה), המרחק הניצב בין הישרים ≤ `0.1` מ"מ (`TOL.len` מהליבה), ואורך החפיפה של ההיטלים על הקצה של A גדול מ-`0.1` מ"מ. הקטע המוחזר מוטל על הקצה של A (`p0`,`p1` על הקצה של A, בכיוון הקצה של A). הרשימה ממוינת לפי `a` ואז לפי `b`. כל קואורדינטה ואורך מעוגלים ל-9 ספרות אחרי הנקודה (`-0 ⇒ 0`).
`A = [(0,0),(100,0),(100,50),(0,50)]` (נגד כיוון השעון; קצה 1 הוא `(100,0)→(100,50)`, קצה 2 הוא `(100,50)→(0,50)`).
1. `B = [(100,10),(160,10),(160,40),(100,40)]` ⇒ מגע אחד: `{a:1, b:3, p0:(100,10), p1:(100,40), length:30}`.
2. `B = [(100,30),(160,30),(160,80),(100,80)]` ⇒ `{a:1, b:3, p0:(100,30), p1:(100,50), length:20}`.
3. `B = [(100.2,10),(160,10),(160,40),(100.2,40)]` ⇒ `[]` (מרחק 0.2 > 0.1). עם `100.05` ⇒ מגע אחד באורך 30.
4. `B = [(100,50),(160,50),(160,80),(100,80)]` (נוגע רק בפינה) ⇒ `[]`.
5. `B = [(0,50),(100,50),(100,80),(0,80)]` ⇒ מגע אחד: `{a:2, b:0, p0:(100,50), p1:(0,50), length:100}`.
תכנית ריתוך: `continuous`: קטע אחד לכל מגע, באורך המגע. `intermittent` (`len`, `gap`) על מגע באורך `L`:
אם `L < 2·len + gap` ⇒ ריתוך רציף לכל האורך (קטע אחד) **ואזהרה** `S8-W-CONTINUOUS` (אחת לכל מגע כזה). אחרת `n = floor((L + gap) / (len + gap))` (תמיד ≥ 2), `gap' = (L − n·len)/(n − 1)` (תמיד ≥ gap), והקטעים באורך `len` במרחקים `k·(len+gap')` מההתחלה, `k=0…n−1` — הקטע הראשון והאחרון נוגעים בקצוות המגע.
6. מגע באורך 100, `intermittent len 30 gap 20` ⇒ `n=2`, `gap'=40`: קטעים `[0,30]` ו-`[70,100]` (ביחס לתחילת המגע), `totalLength 60` (sides 1).
7. מגע באורך 250, `len 50 gap 50` ⇒ `n=3`, `gap'=50`: `[0,50] [100,150] [200,250]`, `totalLength 150`.
8. מגע באורך 140, `len 30 gap 20` ⇒ `n=3`, `gap'=25`: `[0,30] [55,85] [110,140]`.
9. מגע באורך 60, `len 30 gap 20` ⇒ `60 < 80` ⇒ קטע רציף אחד באורך 60 + אזהרה `S8-W-CONTINUOUS`.
10. `continuous`, `sides 2`, מגע 30 (דוגמה 1) ⇒ קטע אחד `(100,10)→(100,40)`, `totalLength 60`.
11. שגיאות `findContacts` (`ok:false`), בסדר הבדיקה: ערך לא סופי בנקודה ⇒ `S8-NUM`; מתאר עם פחות מ-3 נקודות, או עם `bulge` שאינו 0 ⇒ `S8-POLY`. שגיאות `planWelds`, בסדר: ערך לא סופי ב-`len`/`gap`/`size`/אורך מגע/נקודה ⇒ `S8-NUM`; `sides` שאינו 1 או 2 ⇒ `S8-SIDES`; `size ≤ 0`, או `len ≤ 0`, או `gap < 0` ⇒ `S8-PARAM`. רשימת מגעים ריקה ⇒ הצלחה עם `segments []` ו-`totalLength 0`.

## כללים נוספים לשלב
- `findContacts` סימטרי בקבוצת הקצוות (החלפת A ו-B נותנת אותם מגעים עם `a`/`b` מוחלפים, והנקודות מוטלות על הקצה של B החדש).
- שני קצוות של אותו מתאר לא נבדקים זה מול זה.
- הקלט לא משתנה; פלט חדש; בלי `Math.random`/`Date`.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S8-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/weldPlan.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-weldPlan.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S8-01`, `S8-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות (השוואה מדויקת לערכים המעוגלים), ועוד: מגע על קצה באורך 1e-3 (מתחת ל-0.1) לא מוחזר; שני מגעים בו־זמנית (B רחב שמכסה שני קצוות של A); `intermittent` עם `L` בדיוק `2·len+gap` ⇒ `n=2`, `gap'=gap`; `tsc --noEmit` נקי.
