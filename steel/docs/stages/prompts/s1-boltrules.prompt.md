# חבילת שלב — S1 — boltRules: בדיקת גיאומטריית ברגים (מרחקי שפה ומרכזים, גודל חור)

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
מודול בדיקה טהור לקבוצת חורי ברגים בפלטה: (1) קוטר חור נומינלי מקוטר בורג לפי טבלת רווחים; (2) בדיקת מרחקי שפה מינימליים/מקסימליים ומרחקי מרכזים מינימליים/מקסימליים בין חורים, **לפי טבלת כללים שמועברת כקלט**.
המודול הוא מבוסס־נתונים: הוא לא מכיל שום ערך תקני קבוע. הטבלה (`BoltRuleTable`) מגיעה מהמתקשר, והערכים בדוגמאות למטה הם ערכי בדיקה בלבד.
בדיקה גיאומטרית בלבד — אינה בדיקת חוזק ואינה אישור הנדסי.

## מחוץ לתחום (אסור לממש)
בדיקות חוזק (גזירה, לחיצה, מתיחה); חורים אובליים וחורי גדול-מדי; מרחקי שפה לפי כיוון עומס; מעטפת כלי הידוק; דיסקיות; קשתות במתאר הפלטה (מחזירים שגיאה); שימוש בערכי תקן קבועים בקוד.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/boltRules.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Poly, Result, RuleSource, Vec2 } from '../kernel';

/** טבלת כללים. מקדמי "Min" מוכפלים ב-d0 (קוטר החור). */
export interface BoltRuleTable {
  source: RuleSource;
  e1Min: number; e2Min: number; p1Min: number; p2Min: number;
  /** מרחק שפה מרבי כשהחיבור חשוף: edgeMaxExposedK·t + edgeMaxExposedAdd */
  edgeMaxExposedK: number; edgeMaxExposedAdd: number;
  /** מרחק מרכזים מרבי (חשוף): min(pitchMaxK·t, pitchMaxAbs) */
  pitchMaxK: number; pitchMaxAbs: number;
  /** רווח חור לפי קוטר בורג: ממוין עולה לפי upTo; הרשומה הראשונה שבה d <= upTo קובעת */
  clearance: readonly { upTo: number; clearance: number }[];
}

export interface BoltGroupInput {
  d: number;            // קוטר בורג
  d0: number;           // קוטר חור
  t: number;            // עובי הפלטה הדקה ביותר שהבורג עובר בה
  exposed: boolean;     // חשוף לתנאי מזג אוויר ⇒ בודקים גם מקסימום
  holes: readonly Vec2[];   // מרכזי חורים, במישור הפלטה
  outline: Poly;        // מתאר הפלטה (ישר־קטעים בלבד, סגור)
  loadDir?: Vec2;       // כיוון עומס (וקטור יחידה, אופציונלי) — קובע p1 לעומת p2
  table: BoltRuleTable;
}

export type BoltViolationCode =
  | 'S1-EDGE-MIN' | 'S1-EDGE-MAX' | 'S1-PITCH1-MIN' | 'S1-PITCH2-MIN' | 'S1-PITCH-MAX' | 'S1-OUTSIDE';

export interface BoltViolation {
  code: BoltViolationCode;
  hole: number;        // אינדקס החור
  other?: number;      // אינדקס חור שני (בבדיקות בין חורים; תמיד hole < other)
  measured: number;    // הערך שנמדד (מ"מ)
  limit: number;       // הגבול שנחצה (מ"מ)
  text: string;        // הודעה בעברית עם המספרים
}

export function holeDiameter(d: number, table: BoltRuleTable): Result<number>;
/** ok:true עם רשימת חריגות (אפשר ריקה); ok:false רק לקלט פסול */
export function checkBoltGroup(input: BoltGroupInput): Result<BoltViolation[]>;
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
טבלת בדיקה `T`: `e1Min 1.2, e2Min 1.2, p1Min 2.2, p2Min 2.4, edgeMaxExposedK 4, edgeMaxExposedAdd 40, pitchMaxK 14, pitchMaxAbs 200, clearance [{upTo:14,clearance:1},{upTo:24,clearance:2},{upTo:1e9,clearance:3}]`, `source {standard:'TEST', edition:'0', clause:'0'}`.

`holeDiameter(d, T)`: 10⇒11 · 12⇒13 · 14⇒15 · 16⇒18 · 20⇒22 · 24⇒26 · 27⇒30 · 30⇒33. `d=0`, `d=NaN`, או `clearance` ריק ⇒ `ok:false` עם קוד `S1-D` / `S1-TABLE`.

`checkBoltGroup`, כשלא נאמר אחרת: `d=20, d0=22, t=10, exposed=false`, מתאר A = מלבן `(0,0)-(200,0)-(200,150)-(0,150)`:
1. A, חורים `[(30,30),(100,30)]` ⇒ `[]`.
2. A, חורים `[(25,75)]` ⇒ חריגה אחת: `S1-EDGE-MIN`, `hole 0`, `measured 25`, `limit 26.4` (=1.2·22).
3. A, חורים `[(100,40),(100,75)]`, `loadDir (1,0)` ⇒ חריגה אחת `S1-PITCH2-MIN`, `hole 0`, `other 1`, `measured 35`, `limit 52.8`. (הפרש לאורך `loadDir` = 0, קטן מ-0.5·d0=11 ⇒ "חוצה" ⇒ נבדק רכיב הניצב מול p2Min.)
4. אותם חורים של סעיף 3 **בלי** `loadDir` ⇒ `S1-PITCH1-MIN`, `measured 35`, `limit 48.4` (=2.2·22).
5. A, חורים `[(30,30),(60,30)]`, `loadDir (1,0)` ⇒ `S1-PITCH1-MIN`, `hole 0`, `other 1`, `measured 30`, `limit 48.4` (הפרש לאורך 30 ≥ 11 ⇒ "בשורה" ⇒ נבדק המרחק האוקלידי מול p1Min).
6. מתאר B = ריבוע `(0,0)-(300,0)-(300,300)-(0,300)`, `exposed=true`, חור `[(150,150)]` ⇒ `S1-EDGE-MAX`, `measured 150`, `limit 80` (=4·10+40). אותו קלט עם `exposed=false` ⇒ `[]`.
7. מתאר C = מלבן `(0,0)-(400,0)-(400,100)-(0,100)`, `exposed=true`, חורים `[(50,50),(350,50)]` ⇒ `S1-PITCH-MAX`, `hole 0`, `other 1`, `measured 300`, `limit 140` (=min(14·10, 200)). (מקסימום בודקים רק לזוג שכנים הקרובים ביותר: לכל חור — השכן הקרוב; כל זוג מדווח פעם אחת.)
8. A, חור `[(-5,10)]` ⇒ `S1-OUTSIDE`, `hole 0` (ולא עוד חריגות לאותו חור).
9. מתאר עם `bulge` שאינו 0 ⇒ `ok:false`, קוד `S1-ARC`. `t<=0` ⇒ `ok:false`, קוד `S1-T`. `holes` ריק ⇒ `ok:true` עם `[]`.
10. סדר הפלט: לפי `hole` עולה, ואז `code` אלפביתי, ואז `other`.

## כללים נוספים לשלב
- מרחק שפה = המרחק המינימלי ממרכז החור לכל קטע של המתאר (מרחק נקודה מקטע, לא מהישר האינסופי).
- חור הוא "בתוך" המתאר לפי כלל זוגיות (even-odd). חור על השפה או מחוץ ⇒ `S1-OUTSIDE`.
- בדיקת e1Min ו-e2Min היא אותה בדיקה (מרחק שפה ≥ max(e1Min, e2Min)·d0), קוד אחד: `S1-EDGE-MIN`. `limit` = max(e1Min,e2Min)·d0.
- השוואות מול גבולות עם אפסילון 1e-9 (שוויון בדיוק = תקין).
- `text` בעברית, למשל: "חור 1: מרחק שפה 25 מ"מ קטן מהמינימום 26.4 מ"מ".
- אסור להכניס שום ערך מהטבלה T כקבוע בקוד המימוש. הוא מופיע רק בבדיקות.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S1-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/boltRules.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-boltRules.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S1-01`, `S1-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את קובץ הבדיקות שלך ואת קובץ בדיקות משלי הכולל את כל הדוגמאות לעיל וגם דוגמאות נוספות (פינות, חורים על קווי מתאר, מתאר בכיוון שעון). כל ההתאמות מספריות עד 1e-6. כמו כן `tsc --noEmit` נקי עם `strict`.
