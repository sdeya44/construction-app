# חבילת שלב — S4 — stiffener: צלעות חיזוק לעמוד ולבסיס (קונטור וגובהים)

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
שלוש פונקציות טהורות לצלעות חיזוק:
1. `stiffenerOutline` — קונטור פלטת חיזוק (המשכיות) בעמוד I בין האגפים, עם קיטומי פינות.
2. `stiffenerLevels` — גבהי הצלעות בעמוד מול אגפי קורה נכנסת.
3. `baseRibOutline` — קונטור צלע משולשת/טרפזית בין פלטת בסיס לעמוד.
התוצאות הן מתאר סגור (`Poly`) נגד כיוון השעון בקואורדינטות מקומיות של הפלטה.

## מחוץ לתחום (אסור לממש)
עובי הצלעות (נקבע על ידי המשתמש — אין כלל תכן); חישובי חוזק או נוקשות; מיקום הצלעות בתלת־ממד; ריתוכים.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/stiffener.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Poly, Result } from '../kernel';

export interface StiffenerInput {
  h: number;        // גובה העמוד (חוץ־חוץ של האגפים)
  bf: number;       // רוחב אגף
  tf: number;       // עובי אגף
  tw: number;       // עובי ווב
  inset: number;    // נסיגה של קצה הצלע מקצה האגף (0 = עד הקצה)
  gap: number;      // מרווח בכל צד בין הצלע לאגף (למשל התאמה/ריתוך); 0 = בלי
  clipWeb: number;  // קיטום בשתי פינות הצד של הווב (0 = בלי)
  clipTip: number;  // קיטום בשתי פינות צד הקצה (0 = בלי)
}
/** מערכת צירים של הפלטה: x מפני הווב כלפי קצה האגף (0..w), y לאורך הווב (0..H). w=(bf−tw)/2−inset ; H=h−2·tf−2·gap */
export function stiffenerOutline(i: StiffenerInput): Result<Poly>;

export interface BeamFlanges { top: number; bottom: number; tf: number }
export interface StiffenerLevel { flange: 'top' | 'bottom'; y: number }
/** מרכזי הצלעות מול אגפי הקורה: top − tf/2 ו-bottom + tf/2 (גבהים בכל מערכת צירים אנכית) */
export function stiffenerLevels(b: BeamFlanges): Result<StiffenerLevel[]>;

export interface BaseRibInput {
  w: number;        // אורך הצלע לאורך פלטת הבסיס (מפני העמוד החוצה)
  hRib: number;     // גובה הצלע ליד העמוד
  hOuter: number;   // גובה הצלע בקצה החיצוני (0 = משולש)
  clip: number;     // קיטום פינה ליד מפגש עמוד/פלטה (למעבר ריתוך), 0 = בלי
}
/** מערכת צירים: x מפני העמוד החוצה (0..w), y מפני פלטת הבסיס כלפי מעלה (0..hRib) */
export function baseRibOutline(i: BaseRibInput): Result<Poly>;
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
כל ה-`bulge` אפסים (אין קשתות בשלב זה). שטח והיקף: שואלייס ואורכי קטעים. סדר קודקודים: נגד כיוון השעון, מתחילים בקודקוד התחתון שאחרי הפינה השמאלית־תחתונה.

**`stiffenerOutline`**:
1. `h=300, bf=150, tf=10, tw=8, inset=2, gap=0, clipWeb=12, clipTip=0` ⇒ `w=69`, `H=280`; `pts [(12,0),(69,0),(69,280),(12,280),(0,268),(0,12)]`; שטח `19176`; היקף `683.9411255`.
2. אותו קלט עם `clipTip=12` ⇒ `pts [(12,0),(57,0),(69,12),(69,268),(57,280),(12,280),(0,268),(0,12)]`; שטח `19032`; היקף `669.8822510`.
3. קלט 1 עם `gap=2` ⇒ `H=276`; `pts [(12,0),(69,0),(69,276),(12,276),(0,264),(0,12)]`; שטח `18900`; היקף `675.9411255`.
4. כשקיטום הוא 0 — הקודקוד לא מוכפל (בדוגמה 1 אין כפילות בפינות הקצה).
5. שגיאות: ערך לא סופי ⇒ `S4-NUM`; `h,bf,tf,tw <= 0` או `inset,gap,clipWeb,clipTip < 0` ⇒ `S4-DIM`; `w<=0` או `H<=0` (למשל `inset=71` בקלט 1, או `2tf+2gap >= h`) ⇒ `S4-WEB`; קטע שנשאר באורך `<=0` — בתחתית/עליון: `w−clipWeb−clipTip <= 0`, בצד הווב: `H−2·clipWeb <= 0`, בצד הקצה: `H−2·clipTip <= 0` ⇒ `S4-CLIP`. בדיקה לפי הסדר: NUM, DIM, WEB, CLIP.

**`stiffenerLevels`**:
6. `top 2700, bottom 2400, tf 12` ⇒ `[{flange:'top',y:2694},{flange:'bottom',y:2406}]`. `top<=bottom`, `tf<=0`, או `2·tf >= top−bottom` ⇒ `S4-BEAM`; ערך לא סופי ⇒ `S4-NUM`.

**`baseRibOutline`**:
7. `w=100, hRib=150, hOuter=20, clip=10` ⇒ `pts [(10,0),(100,0),(100,20),(0,150),(0,10)]`; שטח `8450`; היקף `428.1543303`.
8. `hOuter=0, clip=0` ⇒ `pts [(0,0),(100,0),(0,150)]`; שטח `7500`; היקף `430.2775638`.
9. `hOuter=0, clip=10` ⇒ `pts [(10,0),(100,0),(0,150),(0,10)]`; שטח `7450`; היקף `424.4196994`.
10. שגיאות: ערך לא סופי ⇒ `S4-NUM`; `w<=0`, `hRib<=0`, `hOuter<0`, `clip<0` ⇒ `S4-DIM`; `hOuter >= hRib` ⇒ `S4-SHAPE`; `clip >= w` או `clip >= hRib` ⇒ `S4-CLIP`.

## כללים נוספים לשלב
- הקלט לא משתנה; פלט חדש.
- אל תוסיפו שדות, חישובי עובי או כללי תקן.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S4-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/stiffener.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-stiffener.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S4-01`, `S4-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות ועוד (שוויון בגבולות הקיטום, ערכי קצה). אימות מספרי עד 1e-6; `tsc --noEmit` נקי.
