# חבילת שלב — S5 — solver2d: פותר אילוצים דו־ממדי (מרחק, אופקי, אנכי, חפיפה, מקביל, ניצב, שווה, זווית, נעילה)

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
פונקציה טהורה שמקבלת נקודות במישור (עם מיקום התחלתי) ורשימת אילוצים, ומחזירה את מיקומי הנקודות שמקיימים את האילוצים, יחד עם דרגות החופש שנותרו וסיווג המצב: מוגדר במלואו, חסר־אילוצים, עודף עקבי (אילוץ מיותר) או סתירה. הפתרון תמיד קרוב ככל האפשר למיקום ההתחלתי (המשתמש גורר נקודה ורוצה שהשאר יזוזו מעט).

## מחוץ לתחום (אסור לממש)
אילוצים תלת־ממדיים; קשתות ומעגלים; גרירה אינטראקטיבית ויחסי מגע; פרמטרים סימבוליים; ציור; שמירת האילוצים בתבנית.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/solver2d.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Result, Vec2 } from '../kernel';

export interface SPoint { id: string; x: number; y: number }       // מיקום התחלתי

export type Constraint =
  | { k: 'fix';      p: string; x: number; y: number }            // הנקודה בדיוק במקום
  | { k: 'dist';     a: string; b: string; d: number }            // מרחק |ab| = d  (d ≥ 0)
  | { k: 'horiz';    a: string; b: string }                       // b.y = a.y
  | { k: 'vert';     a: string; b: string }                       // b.x = a.x
  | { k: 'coinc';    a: string; b: string }                       // b = a
  | { k: 'parallel'; a1: string; a2: string; b1: string; b2: string }  // הקו a1→a2 מקביל לקו b1→b2
  | { k: 'perp';     a1: string; a2: string; b1: string; b2: string }  // ניצבים
  | { k: 'equal';    a1: string; a2: string; b1: string; b2: string }  // |a1a2| = |b1b2|
  | { k: 'angle';    a1: string; a2: string; b1: string; b2: string; deg: number }; // הזווית החתומה מהווקטור a1→a2 אל b1→b2 = deg (נגד כיוון השעון חיובי)

export type SolveStatus = 'ok' | 'under' | 'redundant' | 'conflict';

export interface SolveResult {
  points: Record<string, Vec2>;   // מעוגל ל-9 ספרות אחרי הנקודה, ‎-0 ⇒ 0
  dof: number;                    // דרגות חופש שנותרו = (2 × מספר הנקודות) − דרגת היעקוביאן
  status: SolveStatus;
  residual: number;               // הערך המוחלט הגדול ביותר של שארית משוואה בפתרון הסופי
  redundant: number[];            // אינדקסי אילוצים תלויים (עולה), רק כשהמצב redundant
  worst: number | null;           // אינדקס האילוץ בעל השארית הגדולה ביותר (השוויון: האינדקס הנמוך), רק כשהמצב conflict, אחרת null
  iterations: number;
}

export function solve2d(points: readonly SPoint[], constraints: readonly Constraint[]): Result<SolveResult>;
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
כל אילוץ מתורגם למשוואות סקלריות (שארית = 0 כשהאילוץ מתקיים):
`fix` — שתיים: `x−x₀`, `y−y₀`; `dist` — `|ab|−d`; `horiz` — `b.y−a.y`; `vert` — `b.x−a.x`; `coinc` — שתיים: `b.x−a.x`, `b.y−a.y`;
`parallel` — `cross(u,v)/(|u||v|)`; `perp` — `dot(u,v)/(|u||v|)`; `equal` — `|u|−|v|`; `angle` — `atan2(cross(u,v),dot(u,v)) − deg·π/180` מנורמל ל-`(−π, π]` (רדיאנים); כש-`u=a1→a2`, `v=b1→b2`.
האלגוריתם (חובה, כדי שהתוצאה תהיה דטרמיניסטית): ניוטון משוכלל (Levenberg–Marquardt) עם צעד נורמה־מינימלית `dx = −Jᵀ (J Jᵀ + λI)⁻¹ f`; `λ` מתחיל ב-`1e-12`; אם הצעד לא מקטין את סכום ריבועי השאריות — מכפילים `λ` ב-10 (עד 60 ניסיונות) ; אם הצעד הצליח — מחלקים `λ` ב-10 (לא מתחת ל-`1e-12`). עוצרים כש-`max|f| ≤ 1e-10`, או אחרי 100 איטרציות, או כשאין צעד שמקטין. היעקוביאן — נגזרות מספריות מרכזיות (`h=1e-6`) או אנליטיות. ‎`dof` ו-`redundant`: מרכיבים את שורות היעקוביאן לפי סדר האילוצים (כל שורה שייכת לאילוץ שיצר אותה); שורה "תלויה" אם אחרי הורדת ההיטל שלה על השורות הבלתי־תלויות הקודמות (גרם־שמידט) נורמת השארית ≤ `1e-9·max(1, נורמת השורה)`; `dof = 2·n − (מספר השורות הבלתי־תלויות)`; `redundant` = אינדקסי האילוצים שיש להם לפחות שורה תלויה.
סיווג: `residual > 1e-6` ⇒ `conflict`; אחרת יש שורה תלויה ⇒ `redundant`; אחרת `dof > 0` ⇒ `under`; אחרת `ok`. (בהתאמה `worst` מוגדר רק ב-`conflict`.)
בבדיקות משווים קואורדינטות בסבולת `1e-6` (לא שוויון מדויק).
1. מלבן: נקודות `p0(0,0) p1(95,3) p2(98,48) p3(2,52)`; אילוצים (לפי סדר): `fix p0 (0,0)`, `horiz p0 p1`, `vert p1 p2`, `horiz p3 p2`, `vert p0 p3`, `dist p0 p1 100`, `dist p1 p2 50` ⇒ `p0(0,0) p1(100,0) p2(100,50) p3(0,50)`, `dof 0`, `status 'ok'`, `redundant []`, `worst null`.
2. חסר־אילוצים: נקודות `p0(0,0) p1(10,5)`; `fix p0 (0,0)`, `dist p0 p1 10` ⇒ `p1 = (8.94427191, 4.472135955)` (ההיטל הרדיאלי של המיקום ההתחלתי על המעגל), `dof 1`, `status 'under'`.
3. עודף עקבי: אותו דבר עם אילוץ שלישי `dist p0 p1 10` נוסף ⇒ אותה תוצאה, `status 'redundant'`, `redundant [2]`, `dof 1`.
4. סתירה: אותו דבר עם אילוץ שלישי `dist p0 p1 20` ⇒ `status 'conflict'`, `residual > 1e-6` (בערך 5), `worst` הוא אחד מהאינדקסים `1` או `2` (לא ניתן לדעת איזה; בדיקה: `worst !== null`).
5. זווית: `p0(0,0) p1(10,0) p2(6,6)`; `fix p0 (0,0)`, `fix p1 (10,0)`, `angle p0 p1 p0 p2 45`, `dist p0 p2 10` ⇒ `p2 = (7.071067812, 7.071067812)`, `dof 0`, `ok`.
6. מקביל: `p0(0,0) p1(10,0) p2(0,5) p3(9,6)`; `fix p0 (0,0)`, `fix p1 (10,0)`, `fix p2 (0,5)`, `parallel p0 p1 p2 p3`, `dist p2 p3 12` ⇒ `p3 = (12,5)`, `dof 0`, `ok`.
7. ניצב ושווה: `p0(0,0) p1(40,0) p2(38,35) p3(3,28)`; `fix p0 (0,0)`, `fix p1 (40,0)`, `perp p0 p1 p1 p2`, `dist p1 p2 30`, `perp p0 p1 p0 p3`, `equal p0 p3 p1 p2` ⇒ `p2 = (40,30)`, `p3 = (0,30)`, `dof 0`, `ok`.
8. חפיפה: `p0(0,0) p1(10,0) p2(11,3)`; `fix p0 (0,0)`, `fix p1 (10,0)`, `coinc p1 p2` ⇒ `p2 = (10,0)`, `dof 0`, `ok`.
9. שגיאות (`ok:false`), בסדר הבדיקה: כל ערך מספרי לא סופי (קואורדינטה, `d`, `deg`, `x`, `y`) ⇒ `S5-NUM`; יותר מ-200 נקודות או יותר מ-1000 אילוצים או אפס נקודות ⇒ `S5-COUNT`; מזהה נקודה כפול ⇒ `S5-DUP`; אילוץ שמפנה לנקודה שלא קיימת ⇒ `S5-REF`; `dist` עם `d<0` ⇒ `S5-PARAM`; `parallel`/`perp`/`angle` שבו אחד הקווים באורך 0 (`a1` ו-`a2` באותו מיקום התחלתי, או `b1` ו-`b2`) במיקום ההתחלתי ⇒ `S5-DEGEN`.

## כללים נוספים לשלב
- אילוץ שמכיל את אותה נקודה פעמיים בקו (`a1 = a2`) — מותר ל-`equal` (אורך 0), אסור ל-`parallel`/`perp`/`angle` (`S5-DEGEN`).
- אם הפתרון בדרך מגיע לקו באורך 0 ב-`parallel`/`perp`/`angle` (חילוק באפס) — מפסיקים את האיטרציות בנקודה האחרונה התקינה ומחזירים `conflict`, לא מחריגים.
- הסדר ב-`points` לפי סדר הקלט; הקלט לא משתנה; פלט חדש; בלי `Math.random`/`Date`; הפתרון לא תלוי במנוע (דטרמיניסטי).
- זמן: 200 נקודות ו-400 אילוצים מסוג `dist` ב-`< 2 שניות`.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S5-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/solver2d.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-solver2d.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S5-01`, `S5-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות (בסבולת 1e-6), ועוד: מלבן 20 נקודות על רשת עם אילוצי `horiz`/`vert`/`dist` שמגיע ל-`dof 0` בלי חריגה; פתרון מחדש מתוצאה קודמת מחזיר אותה תוצאה (`iterations ≤ 1`); `tsc --noEmit` נקי.
