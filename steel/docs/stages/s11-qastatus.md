# S11 — qaStatus: סטטוס איכות למחבר (רמזור), צבירה ושער שחרור
קובץ: qaStatus

## מטרה
מ"ממצאים" (עובדות שנאספו על מחבר) לסטטוס: ירוק / צהוב / אדום / אפור; סיכום (ספירות, הממצא הראשון, הסבר בעברית); צבירת סטטוס לקבוצת מחברים; ושער שחרור לייצור שחוסם כשיש שגיאות קריטיות.

## מחוץ לתחום
איסוף הממצאים עצמו (בדיקות גיאומטריה) — מגיע כקלט; ממשק; שמירה.

## חתימה מחייבת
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

## דוגמאות מספריות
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

## כללים נוספים
- הכל טהור ודטרמיניסטי; בלי שינוי הקלט (להחזיר עותקים).
- `codes` — מפה מקוד לספירה, מכל סוגי החומרה.
- אל תמציא קודים נוספים בקטלוג.

## קריטריון קבלה
אריץ את הבדיקות שלך ואת הדוגמאות לעיל, ובדיקות נוספות של סדר ועמידות (קלט מוקפא `Object.freeze`, 5,000 מחברים בשער השחרור בפחות משנייה). `tsc --noEmit` נקי.
