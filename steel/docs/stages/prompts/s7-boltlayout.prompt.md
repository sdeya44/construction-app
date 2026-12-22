# חבילת שלב — S7 — boltLayout: יצירת מערך ברגים (שורות, עמודות, זווית, חריץ, מערך חופשי)

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
פונקציה טהורה שמייצרת את מרכזי הברגים של קבוצה במישור הפלטה: רשת של שורות ועמודות עם מרווחים, נקודת אפס (ראשון/מרכז), סיבוב הקבוצה, היקף בלבד, הסרת ברגים לפי אינדקס, חריץ אובלי, או מערך חופשי של נקודות. כן תחום הקבוצה.

## מחוץ לתחום (אסור לממש)
בדיקת מרחקי שפה ומרכזים (שלב S1); קדיחה בחלקים; קוטר חור; ציור; כיוון הכנסת הבורג.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/boltLayout.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Result, Vec2 } from '../kernel';

export interface SlotSpec { length: number; angle: number }  // זווית במעלות, מקומית לקבוצה (לפני הסיבוב)
export interface LayoutHole { p: Vec2; slot?: { length: number; angle: number } }  // angle אחרי הסיבוב, בטווח [0,360)

export type LayoutInput =
  | {
      kind: 'grid';
      rows: number; cols: number;
      px: number;                 // מרווח בין עמודות (חובה >0 כש-cols>1)
      py: number;                 // מרווח בין שורות (חובה >0 כש-rows>1)
      anchor: 'first' | 'center'; // first: הבורג הראשון (שורה 0, עמודה 0) בראשית; center: מרכז הקבוצה בראשית
      origin: Vec2;               // היסט הראשית במישור הפלטה
      angle: number;              // סיבוב הקבוצה סביב הראשית, מעלות, נגד כיוון השעון
      ring?: boolean;             // רק ברגי ההיקף
      removed?: readonly (readonly [number, number])[]; // [עמודה, שורה] להסרה
      slot?: SlotSpec;
    }
  | {
      kind: 'free';
      pts: readonly Vec2[];       // נקודות מקומיות
      origin: Vec2;
      angle: number;
      slot?: SlotSpec;
    };

export function boltLayout(i: LayoutInput): Result<LayoutHole[]>;
export function layoutBounds(h: readonly LayoutHole[]): { min: Vec2; max: Vec2; width: number; height: number };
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
סדר הפלט ברשת: שורה 0 תחילה (עמודות בסדר עולה), אחר כך שורה 1 וכן הלאה (לפני הסיבוב: עמודה i בנקודה `x=i·px`, שורה j בנקודה `y=j·py`). הסיבוב והיסט הראשית מחושבים אחרי קביעת הנקודות המקומיות ביחס ל-`anchor`: `p = origin + R(angle)·local`. כל קואורדינטה בפלט מעוגלת ל-9 ספרות אחרי הנקודה (`Math.round(x*1e9)/1e9`) ו-`-0` מומר ל-`0`.
1. `grid rows 2, cols 3, px 60, py 80, anchor 'first', origin (50,40), angle 0` ⇒ `(50,40),(110,40),(170,40),(50,120),(110,120),(170,120)`.
2. אותו דבר עם `anchor 'center', origin (100,75)` ⇒ `(40,35),(100,35),(160,35),(40,115),(100,115),(160,115)`.
3. `rows 1, cols 3, px 50, py 0, anchor 'center', origin (0,0), angle 90` ⇒ `(0,-50),(0,0),(0,50)` (בדיוק, אחרי העיגול). `py` בלתי רלוונטי כש-`rows=1`.
4. `rows 3, cols 3, px 50, py 50, anchor 'center', origin (0,0), angle 0, ring true` ⇒ 8 חורים: `(-50,-50),(0,-50),(50,-50),(-50,0),(50,0),(-50,50),(0,50),(50,50)`.
5. `rows 2, cols 2, px 40, py 40, anchor 'first', origin (0,0), angle 0, removed [[1,1]]` ⇒ `(0,0),(40,0),(0,40)`.
6. `rows 1, cols 2, px 60, py 0, anchor 'first', origin (0,0), angle 90, slot {length 30, angle 0}` ⇒ `(0,0)` ו-`(0,60)`, ולכל חור `slot {length:30, angle:90}`.
7. `free pts [(0,0),(30,10)], origin (100,100), angle 0` ⇒ `(100,100),(130,110)`; עם `angle 180` ⇒ `(100,100),(70,90)`.
8. `layoutBounds` של תוצאת דוגמה 1 ⇒ `min (50,40)`, `max (170,120)`, `width 120`, `height 80`. מערך ריק ⇒ `min (0,0)`, `max (0,0)`, `width 0`, `height 0`. התחום מתייחס למרכזי החורים בלבד.
9. שגיאות (`ok:false`), בסדר הבדיקה: ערך לא סופי בכל שדה ⇒ `S7-NUM`; `rows` או `cols` שאינם מספר שלם בין 1 ל-500, או רשת מעל 5,000 חורים, או `free` ריק או מעל 5,000 ⇒ `S7-COUNT`; `px<=0` כש-`cols>1` או `py<=0` כש-`rows>1` ⇒ `S7-PITCH`; `slot.length<=0` ⇒ `S7-SLOT`; אינדקס ב-`removed` מחוץ לטווח או לא שלם ⇒ `S7-REMOVED`; לא נשאר אף חור אחרי `ring`/`removed` ⇒ `S7-EMPTY`; במערך חופשי שני חורים במרחק קטן מ-0.01 מ"מ זה מזה ⇒ `S7-DUP`.

## כללים נוספים לשלב
- זווית החריץ בפלט = `(slot.angle + angle)` מנורמלת לטווח `[0,360)`.
- `ring` ו-`removed` יחד: קודם ההיקף, אחר כך ההסרה (אינדקס שמצביע לחור שכבר לא בהיקף מותר ולא משפיע).
- הקלט לא משתנה; פלט חדש; בלי `Math.random`/`Date`.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S7-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/boltLayout.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-boltLayout.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S7-01`, `S7-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות (השוואה מדויקת לערכים המעוגלים), ועוד: רשת 70×70, סיבוב 37° (מרחקי שמירה: המרחק בין שכנים נשמר עד 1e-6), חריץ בסיבוב 270°. `tsc --noEmit` נקי.
