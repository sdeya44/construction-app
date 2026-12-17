# S1 — boltRules: בדיקת גיאומטריית ברגים (מרחקי שפה ומרכזים, גודל חור)
קובץ: boltRules

## מטרה
מודול בדיקה טהור לקבוצת חורי ברגים בפלטה: (1) קוטר חור נומינלי מקוטר בורג לפי טבלת רווחים; (2) בדיקת מרחקי שפה מינימליים/מקסימליים ומרחקי מרכזים מינימליים/מקסימליים בין חורים, **לפי טבלת כללים שמועברת כקלט**.
המודול הוא מבוסס־נתונים: הוא לא מכיל שום ערך תקני קבוע. הטבלה (`BoltRuleTable`) מגיעה מהמתקשר, והערכים בדוגמאות למטה הם ערכי בדיקה בלבד.
בדיקה גיאומטרית בלבד — אינה בדיקת חוזק ואינה אישור הנדסי.

## מחוץ לתחום
בדיקות חוזק (גזירה, לחיצה, מתיחה); חורים אובליים וחורי גדול-מדי; מרחקי שפה לפי כיוון עומס; מעטפת כלי הידוק; דיסקיות; קשתות במתאר הפלטה (מחזירים שגיאה); שימוש בערכי תקן קבועים בקוד.

## חתימה מחייבת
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

## דוגמאות מספריות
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

## כללים נוספים
- מרחק שפה = המרחק המינימלי ממרכז החור לכל קטע של המתאר (מרחק נקודה מקטע, לא מהישר האינסופי).
- חור הוא "בתוך" המתאר לפי כלל זוגיות (even-odd). חור על השפה או מחוץ ⇒ `S1-OUTSIDE`.
- בדיקת e1Min ו-e2Min היא אותה בדיקה (מרחק שפה ≥ max(e1Min, e2Min)·d0), קוד אחד: `S1-EDGE-MIN`. `limit` = max(e1Min,e2Min)·d0.
- השוואות מול גבולות עם אפסילון 1e-9 (שוויון בדיוק = תקין).
- `text` בעברית, למשל: "חור 1: מרחק שפה 25 מ"מ קטן מהמינימום 26.4 מ"מ".
- אסור להכניס שום ערך מהטבלה T כקבוע בקוד המימוש. הוא מופיע רק בבדיקות.

## קריטריון קבלה
אריץ את קובץ הבדיקות שלך ואת קובץ בדיקות משלי הכולל את כל הדוגמאות לעיל וגם דוגמאות נוספות (פינות, חורים על קווי מתאר, מתאר בכיוון שעון). כל ההתאמות מספריות עד 1e-6. כמו כן `tsc --noEmit` נקי עם `strict`.
