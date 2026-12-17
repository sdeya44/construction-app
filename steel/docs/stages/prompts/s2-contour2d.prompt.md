# חבילת שלב — S2 — contour2d: מתאר פלטה חופשי (קשתות, קיטום, עיגול פינות, היסט)

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
פעולות דו־ממדיות על מתאר סגור (`Poly`) עם קטעים ישרים וקשתות (bulge בסגנון DXF): יצירת מלבן ועיגול, שטח והיקף (כולל קשתות), תחום מלבני (bounding box מדויק), קיטום פינות, עיגול פינות (רדיוס), היסט פנימה/החוצה, ובדיקת פשטות (אי־חיתוך עצמי).

## מחוץ לתחום (אסור לממש)
חיבור/חיסור/חיתוך בין מתארים (בוליאני); מתאר עם חורים פנימיים; היסט של מתאר עם קשתות (שגיאה); עקומות שאינן קשתות מעגל; ציור או תצוגה.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/contour2d.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Poly, Result, Vec2 } from '../kernel';

/** מלבן w×h, פינה שמאלית־תחתונה ב-(0,0), כיוון נגד השעון */
export function rectPoly(w: number, h: number): Result<Poly>;
/** עיגול ברדיוס r סביב (0,0): שתי קשתות — pts [(-r,0),(r,0)], bulge [1,1] */
export function circlePoly(r: number): Result<Poly>;

/** שטח עם סימן: חיובי = נגד כיוון השעון. כולל שטח מקטעי קשתות. */
export function polyArea(p: Poly): number;
export function polyPerimeter(p: Poly): number;
/** תחום מדויק, כולל קצוות קשתות (לא רק קודקודים) */
export function polyBounds(p: Poly): { min: Vec2; max: Vec2 };
/** אין חיתוך בין קטעים לא סמוכים; ישר־קטעים בלבד (עם קשתות ⇒ ok:false, S2-ARC) */
export function isSimple(p: Poly): Result<boolean>;

/** קיטום: ch[i] = אורך הקיטום בכל רגל בקודקוד i (0 = בלי). מתאר ישר־קטעים נגד השעון בלבד */
export function chamferCorners(p: Poly, ch: readonly number[]): Result<Poly>;
/** עיגול פינות: r[i] = רדיוס בקודקוד i (0 = בלי). מתאר ישר־קטעים נגד השעון בלבד */
export function filletCorners(p: Poly, r: readonly number[]): Result<Poly>;
/** היסט במרחק d: חיובי = החוצה, שלילי = פנימה; פינות חדות (mitre). ישר־קטעים, נגד השעון */
export function offsetPoly(p: Poly, d: number): Result<Poly>;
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
1. `rectPoly(100,50)` ⇒ `pts [(0,0),(100,0),(100,50),(0,50)]`, `bulge [0,0,0,0]`; `polyArea=5000`, `polyPerimeter=300`, `polyBounds ⇒ min(0,0) max(100,50)`. `rectPoly(0,5)` או `NaN` ⇒ `ok:false`, קוד `S2-DIM`.
2. `circlePoly(10)`: `polyArea≈314.1592654`, `polyPerimeter≈62.83185307`, `polyBounds ⇒ min(-10,-10) max(10,10)`.
3. `chamferCorners(rect 100×50, [0,0,10,0])` ⇒ `pts [(0,0),(100,0),(100,40),(90,50),(0,50)]`, `bulge` כולו 0; שטח `4950`; היקף `300-20+10√2 ≈ 294.1421356`.
4. `filletCorners(rect 100×50, [0,0,10,0])` ⇒ `pts [(0,0),(100,0),(100,40),(90,50),(0,50)]`, `bulge [0,0,0.41421356,0,0]` (=tan(22.5°), חיובי: פינה קמורה במתאר נגד השעון); שטח `5000-(100-25π) ≈ 4978.5398163`; היקף `300-20+5π ≈ 295.7079633`.
5. קיטום/עיגול גדול מדי — קודקוד שבו הרגל המבוקשת ארוכה מהקטע הסמוך, או שני קודקודים סמוכים שסכום רגליהם עולה על אורך הקטע ביניהם ⇒ `ok:false`, קוד `S2-TOO-BIG`, ההודעה כוללת את מספר הקודקוד. מערך באורך שונה ממספר הקודקודים ⇒ `S2-LEN`. מתאר בכיוון השעון (שטח שלילי) ⇒ `S2-ORIENT`. מתאר עם קשתות ⇒ `S2-ARC`.
6. `offsetPoly(rect 100×50, +5)` ⇒ `pts [(-5,-5),(105,-5),(105,55),(-5,55)]`; `offsetPoly(rect, -5)` ⇒ `pts [(5,5),(95,5),(95,45),(5,45)]`; `offsetPoly(rect, -30)` ⇒ `ok:false`, `S2-COLLAPSE` (המתאר קורס או מתהפך).
7. `isSimple` של `[(0,0),(10,10),(10,0),(0,10)]` (פרפר) ⇒ `ok:true, value:false`; של מלבן ⇒ `value:true`.
8. פרמטר "לא סופי" בכל פונקציה שמחזירה `Result` ⇒ `ok:false` (קוד `S2-NUM`), לא חריגה.

## כללים נוספים לשלב
- נוסחת שטח: שטח נעלי־שרוך (shoelace) על הקודקודים + סכום שטחי קטעי הקשתות. לקשת עם bulge b: θ=4·atan(b) (עם סימן), r=chord/(2·|sin(θ/2)|), שטח הקטע המסומן = (r²/2)(θ−sinθ). אורך קשת = r·|θ|.
- `polyBounds`: אם הקשת עוברת דרך ציר מקסימום/מינימום (0°,90°,180°,270° סביב המרכז) — לכלול אותו.
- הנקודות החדשות בקיטום/עיגול נכנסות במקום הקודקוד, לפי סדר המתאר: קודם נקודת המשיק על הקטע הנכנס, אחריה על הקטע היוצא; ה-bulge של הקשת הוא על הקטע הראשון משני הקודקודים החדשים. קודקוד שצריך עיגול במתאר שבו הקודקוד קעור (פנימי) ⇒ bulge שלילי.
- אין לשנות את הקלט; להחזיר אובייקטים חדשים.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S2-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/contour2d.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-contour2d.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S2-01`, `S2-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את הבדיקות שלך ובדיקות משלי עם הדוגמאות לעיל ועוד (משולש, מתאר L קעור, עיגול פינה קעורה, קיטום כל 4 הפינות). אימות מספרי עד 1e-6; `tsc --noEmit` נקי.
