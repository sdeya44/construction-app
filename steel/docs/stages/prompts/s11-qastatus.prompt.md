# חבילת שלב — S11 — qaStatus: סטטוס איכות למחבר (רמזור), צבירה ושער שחרור

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
מ"ממצאים" (עובדות שנאספו על מחבר) לסטטוס: ירוק / צהוב / אדום / אפור; סיכום (ספירות, הממצא הראשון, הסבר בעברית); צבירת סטטוס לקבוצת מחברים; ושער שחרור לייצור שחוסם כשיש שגיאות קריטיות.

## מחוץ לתחום (אסור לממש)
איסוף הממצאים עצמו (בדיקות גיאומטריה) — מגיע כקלט; ממשק; שמירה.

## חתימה מחייבת
קובץ יעד: `src/connector/stages/qaStatus.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
export type QaSeverity = 'error' | 'warning' | 'info';
export type QaStatus = 'green' | 'yellow' | 'red' | 'gray';

export interface QaFact { code: string; severity: QaSeverity; where?: string; text?: string; needsDecision?: boolean }
export interface QaInput { checked: boolean; facts: readonly QaFact[] }
export interface QaSummary {
  status: QaStatus;
  counts: { error: number; warning: number; info: number };
  codes: Record<string, number>;
  first?: QaFact;
  reasonHe: string;
}
export interface QaCatalogEntry { code: string; group: string; labelHe: string; critical: boolean }

export const QA_CATALOG: readonly QaCatalogEntry[];
/** שם בעברית לקוד; קוד לא מוכר ⇒ מחזיר את הקוד עצמו */
export function labelOf(code: string): string;
export function summarize(input: QaInput): QaSummary;
export function aggregate(items: readonly QaSummary[]): QaSummary;

export interface GateBlocker { id: string; code: string; text: string }
export function releaseGate(
  items: readonly { id: string; input: QaInput }[],
  opts?: { blockUnchecked?: boolean },
): { allowed: boolean; blockers: GateBlocker[] };
```
(ללא ייבוא מ-`../kernel` — השלב לא זקוק לו.)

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
`QA_CATALOG` — חובה להטמיע בדיוק את הרשימה הזאת (קוד · קבוצה · שם בעברית · קריטי):
| code | group | labelHe | critical |
|---|---|---|---|
| QA-CLASH | התנגשות | התנגשות בלתי רצויה | כן |
| QA-HOLE-OUT | חורים וברגים | קדח מחוץ לחלק | כן |
| QA-BOLT-MISS | חורים וברגים | בורג שאינו עובר בחלקים המיועדים | כן |
| QA-HOLE-DUP | חורים וברגים | חורים כפולים או חופפים | לא |
| QA-PLATE-FREE | חיבור | פלטה שאינה מחוברת | כן |
| QA-WELD-NOCONTACT | חיבור | ריתוך ללא מגע מתאים | כן |
| QA-CONSTRAINT | אילוצים | אילוצים סותרים | כן |
| QA-CUT-MISSING | חיתוך | חיתוך חסר | כן |
| QA-GEOM-INVALID | גאומטריה | גאומטריה לא חוקית | כן |
| QA-ACCESS | גישה | גישה פיזית לברגים | לא |
| QA-PROFILE-CHANGED | עדכניות | שיבוש בעקבות שינוי פרופיל | לא |
| QA-REF-LOST | אילוצים | מחבר שאיבד את הייחוס שלו | כן |
| QA-DRAWING-STALE | עדכניות | שרטוט שאינו מעודכן | לא |

1. `summarize({checked:false, facts:[]})` ⇒ `status 'gray'`, `counts {0,0,0}`, `reasonHe 'טרם נבדק'` (גם אם יש `facts` — כש-`checked=false` הם מתעלמים).
2. `summarize({checked:true, facts:[]})` ⇒ `'green'`, `reasonHe 'עבר את הבדיקות הגאומטריות'`.
3. `facts [{code:'QA-HOLE-DUP', severity:'warning'}]` ⇒ `'yellow'`, `counts.warning 1`, `reasonHe 'דורש בדיקה או החלטה'`, `first` = אותו ממצא.
4. `facts [{code:'QA-CLASH',severity:'error',where:'M1/M2'},{code:'QA-HOLE-DUP',severity:'warning'}]` ⇒ `'red'`, `first.code 'QA-CLASH'`, `codes {'QA-CLASH':1,'QA-HOLE-DUP':1}`, `reasonHe 'שגיאה המחייבת טיפול'`.
5. `facts [{code:'QA-ACCESS',severity:'info',needsDecision:true}]` ⇒ `'yellow'`. `info` בלי `needsDecision` ⇒ `'green'`, והוא נספר ב-`counts.info`.
6. `first`: השגיאה הראשונה לפי סדר הקלט; אם אין — האזהרה הראשונה; אם אין — הראשון עם `needsDecision`.
7. `aggregate`: סדר חומרה אדום > צהוב > אפור > ירוק. `[green,yellow,gray]` ⇒ `'yellow'`; `[green,gray]` ⇒ `'gray'`; `[]` ⇒ `'gray'` (reasonHe 'טרם נבדק'); `[green,green]` ⇒ `'green'`. הספירות והקודים מסוכמים; `first` = ה-`first` של הפריט הראשון בסטטוס החמור ביותר.
8. `releaseGate`: פריטים `C1 {QA-CLASH error where 'M1'}`, `C2 {QA-HOLE-DUP error}`, `C3 {QA-X error}` (כולם `checked:true`) ⇒ `allowed:false`, `blockers [{id:'C1',code:'QA-CLASH',text:'התנגשות בלתי רצויה — M1'},{id:'C3',code:'QA-X',text:'QA-X'}]` (C2 — קוד לא קריטי ⇒ אינו חוסם; C3 — קוד לא מוכר ⇒ נחשב קריטי). אזהרות לעולם לא חוסמות.
9. `blockUnchecked:true` ופריט `checked:false` ⇒ חוסם עם `{code:'QA-UNCHECKED', text:'טרם נבדק'}`. ברירת מחדל — לא חוסם. רשימה ריקה ⇒ `allowed:true`.
10. סדר `blockers`: לפי סדר הפריטים, ובתוכו סדר הממצאים בקלט. פורמט `text`: `labelOf(code)` ואם יש `where` — ` — ` ואחריו `where`.

## כללים נוספים לשלב
- הכל טהור ודטרמיניסטי; בלי שינוי הקלט (להחזיר עותקים).
- `codes` — מפה מקוד לספירה, מכל סוגי החומרה.
- אל תמציא קודים נוספים בקטלוג.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S11-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/qaStatus.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-qaStatus.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S11-01`, `S11-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את הבדיקות שלך ואת הדוגמאות לעיל, ובדיקות נוספות של סדר ועמידות (קלט מוקפא `Object.freeze`, 5,000 מחברים בשער השחרור בפחות משנייה). `tsc --noEmit` נקי.
