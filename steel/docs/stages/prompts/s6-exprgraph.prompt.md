# חבילת שלב — S6 — exprGraph: גרף תלויות לנוסחאות פרמטריות

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
בהינתן רשימת הגדרות `name = expression` וערכים ידועים מבחוץ, לחלץ את התלויות, לזהות מעגליות ושמות לא מוגדרים, למיין טופולוגית ולחשב את הערכים בסדר הנכון באמצעות פונקציית חישוב שמועברת כקלט. כמו כן: אילו הגדרות מושפעות משינוי של שם נתון.

## מחוץ לתחום (אסור לממש)
מימוש מחשבון ביטויים (הוא מועבר כקלט `evalFn`); יחידות מידה; ממשק משתמש.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/exprGraph.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Result } from '../kernel';

export interface ExprDef { name: string; expr: string }
/** מחשב ביטוי עם ערכי משתנים; זורק Error עם הודעה בעברית אם נכשל */
export type EvalFn = (src: string, vars: Readonly<Record<string, number>>) => number;

export interface GraphResult {
  /** סדר חישוב: כל הגדרה אחרי כל ההגדרות שהיא תלויה בהן */
  order: string[];
  /** ערכי ההגדרות בלבד (בלי הערכים הידועים) */
  values: Record<string, number>;
  /** לכל הגדרה: כל המזהים שהופיעו בביטוי (הגדרות וידועים), לפי סדר הופעה ראשונה */
  deps: Record<string, string[]>;
}

/** מזהים בביטוי (ייחודיים, לפי סדר הופעה). שמות פונקציות (funcs) שאחריהם "(" לא נחשבים. */
export function identsOf(expr: string, funcs: readonly string[]): string[];
export function resolveGraph(defs: readonly ExprDef[], known: Readonly<Record<string, number>>, evalFn: EvalFn, funcs: readonly string[]): Result<GraphResult>;
/** כל ההגדרות שתלויות (ישירות או עקיפות) בשם נתון — ממוין אלפביתית, בלי השם עצמו */
export function dependentsOf(defs: readonly ExprDef[], name: string, funcs: readonly string[]): string[];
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
בבדיקות כתוב `evalFn` זעיר משלך שתומך רק בפעולות שבדוגמאות (`+ - * /` וסוגריים ומספרים ומשתנים).
1. `defs [a:'b+1', b:'c*2', c:'5']`, `known {}` ⇒ `order ['c','b','a']`, `values {c:5,b:10,a:11}`, `deps {a:['b'],b:['c'],c:[]}`.
2. `known {mh:100}`, `defs [w:'mh+20', h:'w/2']` ⇒ `order ['w','h']`, `values {w:120,h:60}`, `deps {w:['mh'],h:['w']}`.
3. `defs [a:'b', b:'a']` ⇒ `ok:false`, קוד `EXG-CYCLE`, הטקסט מכיל `a → b → a`. `defs [a:'a+1']` ⇒ `EXG-CYCLE`, טקסט מכיל `a → a`.
4. `defs [a:'zz+1']` ⇒ `EXG-UNDEF`, הטקסט מכיל `zz`. כמה שמות חסרים ⇒ כולם בטקסט אחד, לפי סדר הופעה.
5. הגדרה כפולה בשם ⇒ `EXG-DUP`. הגדרה ששמה מופיע גם ב-`known` ⇒ `EXG-SHADOW`.
6. `evalFn` שזורקת ⇒ `ok:false`, קוד `EXG-EVAL`, הטקסט מכיל את שם ההגדרה ואת הודעת השגיאה.
7. `identsOf('max(30, P1.w/2) + 2^3 + 1e3', ['max','min'])` ⇒ `['P1.w']`. `identsOf('if(x,a,b)', ['if'])` ⇒ `['x','a','b']`. `identsOf('max + 1', ['max'])` ⇒ `['max']` (שם פונקציה בלי "(" הוא משתנה). `identsOf('a+a*b', [])` ⇒ `['a','b']`.
8. `dependentsOf([a:'b+1', b:'c*2', c:'5', d:'9'], 'c', [])` ⇒ `['a','b']`. שם שלא קיים ⇒ `[]`.
9. מיון יציב: כשיש כמה סדרים תקינים — בחר את זה שמשמר את סדר ההגדרות המקורי ככל האפשר (Kahn עם תור לפי אינדקס).

## כללים נוספים לשלב
- מזהה: מתחיל באות לטינית/`_`/אות עברית (U+0590–U+05FF), ממשיך באותיות, ספרות, `_`, `.` ועברית (למשל `P1.w`, `גובה`). מספרים (`12`, `.5`, `1.5e3`) אינם מזהים.
- בגרף מופיעות רק קשתות בין הגדרות; מזהים שב-`known` הם עלים.
- מעגל: מסלול שמתחיל בהגדרה הראשונה (לפי סדר `defs`) שמשתתפת במעגל, עוקב אחרי `deps` בסדר הופעה, וחוזר אליה. פורמט הטקסט: `שם → שם → שם`.
- ערכי `evalFn` שאינם סופיים (NaN/Infinity) ⇒ `EXG-EVAL`.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S6-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/exprGraph.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-exprGraph.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S6-01`, `S6-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את הבדיקות שלך ובדיקות משלי: הדוגמאות, וגם גרף של 2,000 הגדרות בשרשרת (פחות משנייה, בלי רקורסיה עמוקה — אסור stack overflow), ולכידת מעגל בתוך גרף גדול. `tsc --noEmit` נקי.
