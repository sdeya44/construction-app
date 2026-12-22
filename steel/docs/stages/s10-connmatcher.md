# S10 — connMatcher: התאמת מחבר למפגש + הסבר "למה לא"
קובץ: connMatcher

## מטרה
פונקציה טהורה שמקבלת תיאור של מפגש בין שני אלמנטים (סוגי חתך, סוג המפגש, זווית, מרווח, גובה קורה) וקטלוג כללי התאמה של מחברים, ומחזירה את **כל** המחברים — קודם המתאימים בסדר דירוג, אחריהם הנדחים — ולכל נדחה את רשימת הסיבות. משמשת להצעת מחבר באשף ולהסבר למשתמש מדוע מחבר מסוים לא מוצע.

## מחוץ לתחום
בדיקות חוזק; בחירת גודל בורג/ריתוך; שליפת הקטלוג מהאפליקציה; ציור; ממשק משתמש; חישוב הזווית והמרווח מהגאומטריה (מקבלים אותם כמספרים).

## חתימה מחייבת
```ts
import type { Result } from '../kernel';

export type SectionKind = 'I' | 'H' | 'RHS' | 'CHS' | 'L' | 'C' | 'PL';
export type JointKind = 'beam-web' | 'beam-flange' | 'beam-end' | 'splice' | 'cross' | 'base';

export interface Encounter {
  kind: JointKind;
  support: SectionKind;        // האלמנט התומך
  beam: SectionKind;           // האלמנט הנתמך
  angle: number;               // הזווית בין צירי האלמנטים במעלות, בטווח [0,180]
  gap: number;                 // מרווח בין האלמנטים, מ"מ, ≥ 0
  beamDepth?: number;          // גובה חתך הקורה, מ"מ, > 0 (אופציונלי)
}

export interface Rule {
  id: string;                  // ייחודי בקטלוג
  nameHe: string;
  kinds: readonly JointKind[];         // לא ריק
  supports: readonly SectionKind[];    // לא ריק
  beams: readonly SectionKind[];       // לא ריק
  angleMin: number; angleMax: number;  // 0 ≤ angleMin ≤ angleMax ≤ 180
  gapMax: number;                      // ≥ 0
  minBeamDepth?: number; maxBeamDepth?: number;   // אם שניהם קיימים: min ≤ max
  priority: number;                    // סופי, כרגיל 0..100
}

export type WhyCode = 'S10-KIND' | 'S10-SUPPORT' | 'S10-BEAM' | 'S10-ANGLE' | 'S10-GAP' | 'S10-DEPTH-MIN' | 'S10-DEPTH-MAX';
export interface Why { code: WhyCode; textHe: string; got: string | number; want: string }

export interface Match {
  id: string;
  ok: boolean;                 // true רק כשאין אף סיבה
  score: number;               // מעוגל ל-6 ספרות; 0 לנדחה
  reasons: Why[];              // לפי הסדר הקבוע שלמעלה (KIND, SUPPORT, BEAM, ANGLE, GAP, DEPTH-MIN, DEPTH-MAX)
  notes: string[];             // כרגע רק 'S10-DEPTH-UNKNOWN' (ראה כללים)
}

export function matchConnectors(e: Encounter, rules: readonly Rule[]): Result<Match[]>;
```

## דוגמאות מספריות
בדיקת כל כלל נעשית במלואה (לא עוצרים בסיבה הראשונה): `KIND` — `e.kind` לא ב-`kinds`; `SUPPORT`; `BEAM`; `ANGLE` — `angle` מחוץ ל-`[angleMin, angleMax]` (כולל קצוות); `GAP` — `gap > gapMax`; `DEPTH-MIN` — `beamDepth` מוגדר, `minBeamDepth` מוגדר ו-`beamDepth < minBeamDepth`; `DEPTH-MAX` — בדומה, `beamDepth > maxBeamDepth`.
ציון למתאים: `score = priority − anglePenalty − gapPenalty`, כש-`anglePenalty = |angle − (angleMin+angleMax)/2| / (angleMax−angleMin) · 10` (אם `angleMax=angleMin` ⇒ 0) ו-`gapPenalty = gap / gapMax · 5` (אם `gapMax=0` ⇒ 0); מעגלים ל-6 ספרות אחרי הנקודה. למי שנדחה: `score 0`.
מיון: מתאימים לפני נדחים. מתאימים: `score` יורד, אחר כך `priority` יורד, אחר כך `id` עולה (השוואת מחרוזות רגילה). נדחים: מספר הסיבות עולה, אחר כך `priority` יורד, אחר כך `id` עולה.
קטלוג הבדיקה:
`shear`: kinds `[beam-web]`, supports `[I,H]`, beams `[I,H]`, angle 85..95, gapMax 20, minBeamDepth 150, priority 50.
`endpl`: kinds `[beam-web, beam-flange]`, supports `[I,H,RHS]`, beams `[I,H]`, angle 80..100, gapMax 30, priority 60.
`skew`: kinds `[beam-web]`, supports `[I,H]`, beams `[I,H,C]`, angle 30..150, gapMax 40, priority 30.
`gus`: kinds `[beam-end]`, supports `[RHS,CHS]`, beams `[RHS,CHS,L]`, angle 20..160, gapMax 10, priority 40.
1. `{kind beam-web, support I, beam I, angle 90, gap 10, beamDepth 300}` ⇒ סדר: `endpl` (score 58.333333), `shear` (47.5), `skew` (28.75), `gus` (נדחה: `S10-KIND`, `S10-SUPPORT`, `S10-BEAM`; score 0).
2. אותו מפגש עם `angle 60, gap 0` ⇒ סדר: `skew` (27.5) ok; נדחים: `endpl` (סיבה אחת `S10-ANGLE`), `shear` (`S10-ANGLE`), `gus` (שלוש סיבות). (`endpl` לפני `shear` כי priority 60 > 50.)
3. אותו מפגש עם `angle 90, gap 25, beamDepth 100` ⇒ סדר: `endpl` (55.833333), `skew` (26.875); נדחים: `shear` (`S10-GAP`, `S10-DEPTH-MIN` — שתי סיבות), `gus` (`S10-KIND`, `S10-SUPPORT`, `S10-BEAM`, `S10-GAP` — ארבע סיבות). לכל סיבה: `got` הערך שנמדד (למשל `25` ל-GAP) ו-`want` מחרוזת קצרה (למשל `'≤ 20'`).
4. `beamDepth` חסר ו-`shear` דורש `minBeamDepth` ⇒ אין סיבת עומק; ל-`shear` יש `notes ['S10-DEPTH-UNKNOWN']`.
5. שגיאות (`ok:false`), בסדר הבדיקה: ערך לא סופי ב-`angle`/`gap`/`beamDepth` או בשדה מספרי של כלל ⇒ `S10-NUM`; `angle` מחוץ ל-`[0,180]` ⇒ `S10-ANGLE-RANGE`; `gap<0` או `beamDepth≤0` ⇒ `S10-DIM`; `id` כפול בקטלוג ⇒ `S10-DUP`; כלל פגום (מערך ריק, `angleMin>angleMax`, זוויות מחוץ ל-0..180, `gapMax<0`, `minBeamDepth>maxBeamDepth`) ⇒ `S10-RULE`. קטלוג ריק ⇒ הצלחה עם `[]`.

## כללים נוספים
- `textHe` בעברית, לא ריק; הנוסח חופשי, אך זהה לאותה סיבה באותו קלט (דטרמיניסטי).
- שוויון בציון משווים במדויק אחרי העיגול ל-6 ספרות.
- הקלט לא משתנה; פלט חדש; בלי `Math.random`/`Date`.

## קריטריון קבלה
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות, ועוד: קטלוג של 1000 כללים ב-`< 100ms`; שוויון בציון ובעדיפות נפתר לפי `id`; `angle` על גבול הטווח מתקבל; `tsc --noEmit` נקי.
