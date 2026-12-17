# S7 — boltLayout: יצירת מערך ברגים (שורות, עמודות, זווית, חריץ, מערך חופשי)
קובץ: boltLayout

## מטרה
פונקציה טהורה שמייצרת את מרכזי הברגים של קבוצה במישור הפלטה: רשת של שורות ועמודות עם מרווחים, נקודת אפס (ראשון/מרכז), סיבוב הקבוצה, היקף בלבד, הסרת ברגים לפי אינדקס, חריץ אובלי, או מערך חופשי של נקודות. כן תחום הקבוצה.

## מחוץ לתחום
בדיקת מרחקי שפה ומרכזים (שלב S1); קדיחה בחלקים; קוטר חור; ציור; כיוון הכנסת הבורג.

## חתימה מחייבת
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

## דוגמאות מספריות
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

## כללים נוספים
- זווית החריץ בפלט = `(slot.angle + angle)` מנורמלת לטווח `[0,360)`.
- `ring` ו-`removed` יחד: קודם ההיקף, אחר כך ההסרה (אינדקס שמצביע לחור שכבר לא בהיקף מותר ולא משפיע).
- הקלט לא משתנה; פלט חדש; בלי `Math.random`/`Date`.

## קריטריון קבלה
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות (השוואה מדויקת לערכים המעוגלים), ועוד: רשת 70×70, סיבוב 37° (מרחקי שמירה: המרחק בין שכנים נשמר עד 1e-6), חריץ בסיבוב 270°. `tsc --noEmit` נקי.
