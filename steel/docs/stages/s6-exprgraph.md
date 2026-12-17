# S6 — exprGraph: גרף תלויות לנוסחאות פרמטריות
קובץ: exprGraph

## מטרה
בהינתן רשימת הגדרות `name = expression` וערכים ידועים מבחוץ, לחלץ את התלויות, לזהות מעגליות ושמות לא מוגדרים, למיין טופולוגית ולחשב את הערכים בסדר הנכון באמצעות פונקציית חישוב שמועברת כקלט. כמו כן: אילו הגדרות מושפעות משינוי של שם נתון.

## מחוץ לתחום
מימוש מחשבון ביטויים (הוא מועבר כקלט `evalFn`); יחידות מידה; ממשק משתמש.

## חתימה מחייבת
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

## דוגמאות מספריות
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

## כללים נוספים
- מזהה: מתחיל באות לטינית/`_`/אות עברית (U+0590–U+05FF), ממשיך באותיות, ספרות, `_`, `.` ועברית (למשל `P1.w`, `גובה`). מספרים (`12`, `.5`, `1.5e3`) אינם מזהים.
- בגרף מופיעות רק קשתות בין הגדרות; מזהים שב-`known` הם עלים.
- מעגל: מסלול שמתחיל בהגדרה הראשונה (לפי סדר `defs`) שמשתתפת במעגל, עוקב אחרי `deps` בסדר הופעה, וחוזר אליה. פורמט הטקסט: `שם → שם → שם`.
- ערכי `evalFn` שאינם סופיים (NaN/Infinity) ⇒ `EXG-EVAL`.

## קריטריון קבלה
אריץ את הבדיקות שלך ובדיקות משלי: הדוגמאות, וגם גרף של 2,000 הגדרות בשרשרת (פחות משנייה, בלי רקורסיה עמוקה — אסור stack overflow), ולכידת מעגל בתוך גרף גדול. `tsc --noEmit` נקי.
