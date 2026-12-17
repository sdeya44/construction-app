# חבילת שלב — S10 — connMatcher: התאמת מחבר למפגש + הסבר "למה לא"

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
פונקציה טהורה שמקבלת תיאור של מפגש בין שני אלמנטים (סוגי חתך, סוג המפגש, זווית, מרווח, גובה קורה) וקטלוג כללי התאמה של מחברים, ומחזירה את **כל** המחברים — קודם המתאימים בסדר דירוג, אחריהם הנדחים — ולכל נדחה את רשימת הסיבות. משמשת להצעת מחבר באשף ולהסבר למשתמש מדוע מחבר מסוים לא מוצע.

## מחוץ לתחום (אסור לממש)
בדיקות חוזק; בחירת גודל בורג/ריתוך; שליפת הקטלוג מהאפליקציה; ציור; ממשק משתמש; חישוב הזווית והמרווח מהגאומטריה (מקבלים אותם כמספרים).

## חתימה מחייבת
קובץ יעד: `src/connector/stages/connMatcher.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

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

## כללים נוספים לשלב
- `textHe` בעברית, לא ריק; הנוסח חופשי, אך זהה לאותה סיבה באותו קלט (דטרמיניסטי).
- שוויון בציון משווים במדויק אחרי העיגול ל-6 ספרות.
- הקלט לא משתנה; פלט חדש; בלי `Math.random`/`Date`.

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S10-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/connMatcher.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-connMatcher.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S10-01`, `S10-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את בדיקותיכם ובדיקות משלי עם כל הדוגמאות, ועוד: קטלוג של 1000 כללים ב-`< 100ms`; שוויון בציון ובעדיפות נפתר לפי `id`; `angle` על גבול הטווח מתקבל; `tsc --noEmit` נקי.
