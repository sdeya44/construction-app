# חבילת שלב — S14 — cis2Reader: קורא קובצי STEP Part 21 (CIS/2) לצורכי בדיקות והשוואה

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
קורא טהור (מחרוזת ← מבנה) לפורמט ISO 10303-21 ("STEP Part 21", הפורמט של קובצי CIS/2 כמו קובצי הדוגמה של NIST): מפרק כותרת ויישויות לערכים טיפוסיים, ומספק שלוש שאילתות מוכנות — ספירת יישויות לפי סוג, רשימת חתכי פרופיל, ונקודות קרטזיות — כדי להשוות מודל של האפליקציה לקובץ חיצוני. **קורא בלבד** — אין כתיבה, ואין פירוש סכמה (STRUCTURAL_FRAME_SCHEMA).

## מחוץ לתחום (אסור לממש)
כתיבת Part 21; פירוש סמנטי של יישויות (חברי מבנה, חיבורים, אורך/יחידות); מעקב אחרי הפניות מעבר לבדיקת קיום; קבצי XML (ISO 10303-28); ערכי בינארי (`"…"`); פענוח רצפי הבריחה `\X\` / `\S\` (נשמרים כפי שהם); ממשק; קבצי דוגמה של צד שלישי (אסורים בריפו — הבדיקות משתמשות בטקסטים סינתטיים קצרים בלבד).

## חתימה מחייבת
קובץ יעד: `src/connector/stages/cis2Reader.ts`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

```ts
import type { Result } from '../kernel';

export type P21Value =
  | null                                   // $
  | number                                 // מספר שלם או ממשי (אין הבחנה: 0. ⇒ 0)
  | string                                 // 'טקסט'
  | P21Value[]                             // ( ... )
  | { ref: number }                        // #12
  | { enum: string }                       // .T.  .F.  .NAME.
  | { derived: true }                      // *
  | { type: string; args: P21Value[] };    // LENGTH_MEASURE(3.5)

export interface P21Part { type: string; args: P21Value[] }          // type באותיות גדולות
export interface P21Entity { id: number; parts: P21Part[] }          // יישות פשוטה: חלק אחד; מורכבת #4=(A(..)B(..)): כמה חלקים
export interface P21File { header: P21Part[]; entities: P21Entity[] }

export function parseP21(text: string): Result<P21File>;
export function typeCounts(f: P21File): Record<string, number>;      // כל חלק (גם בתוך מורכבת) נספר לפי הסוג שלו; כותרת לא נספרת
export function sectionProfiles(f: P21File): { id: number; type: string; name: string }[];
export function cartesianPoints(f: P21File): Map<number, [number, number, number]>;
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
הדקדוק (חובה): הקובץ מתחיל (אחרי רווחים והערות) ב-`ISO-10303-21;`, אחריו `HEADER;` עם חלקים `NAME(args);` עד `ENDSEC;`, אחריו `DATA;` עם יישויות עד `ENDSEC;`, ולבסוף `END-ISO-10303-21;`. יישות: `#<מספר>=TYPE(args);` או מורכבת `#<מספר>=( TYPE1(args) TYPE2(args) … );`; רווחים לבנים (כולל שורות חדשות) מותרים בין כל שני אסימונים, והערות `/* … */` בכל מקום שמותר בו רווח (לא בתוך מחרוזת). מחרוזת: בין גרשיים בודדים, `''` בתוכה = גרש אחד, **ותו שורה חדשה (`\r` או `\n`) בתוך מחרוזת נמחק** (קבצי NIST שוברים מחרוזות ארוכות באמצע) — שאר התווים נשמרים כמו שהם. מספר: `[+-]?` ספרות, עם נקודה אופציונלית ומעריך `E` אופציונלי (`1.`, `.5`, `1.5E+2`, `-3`). `$` = `null`, `*` = `{derived:true}`, `.NAME.` = `{enum:'NAME'}`, `#12` = `{ref:12}`, `(…)` = מערך (גם ריק), `NAME(…)` בתוך ערכים = `{type:'NAME', args:[…]}`. שמות סוג מומרים לאותיות גדולות.
הקלט לדוגמאות 1–4:
```
ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('test'),'2;1');
FILE_NAME('a.stp','2003-02-11T13:21:32-06:00',('J'),(''),'pp','sys','');
FILE_SCHEMA(('STRUCTURAL_FRAME_SCHEMA'));
ENDSEC;
DATA;
#1=CARTESIAN_POINT('p1',(0.,0.,1.5E+2));
#2=CARTESIAN_POINT('it''s',(1,2,3));
/* c */ #3=SECTION_PROFILE_I_TYPE(0,'W12x26',$,.T.,#1,*,LENGTH_MEASURE(3.5));
#4=(
GEOMETRIC_REPRESENTATION_CONTEXT(3)
REPRESENTATION_CONTEXT('Line points','Cartesian points')
);
#5=ITEM('long
 name');
ENDSEC;
END-ISO-10303-21;
```
1. `parseP21` ⇒ `ok`; `header` בן 3 חלקים (`FILE_DESCRIPTION`, `FILE_NAME`, `FILE_SCHEMA`) כש-`header[2].args` = `[[ 'STRUCTURAL_FRAME_SCHEMA' ]]`; `entities.length === 5`, מזהים `1..5` לפי סדר הקובץ.
2. `#1` ⇒ `parts:[{type:'CARTESIAN_POINT', args:['p1',[0,0,150]]}]`; `#2` ⇒ `args:["it's",[1,2,3]]`; `#3` ⇒ `args:[0,'W12x26',null,{enum:'T'},{ref:1},{derived:true},{type:'LENGTH_MEASURE',args:[3.5]}]`; `#4` ⇒ שני חלקים: `GEOMETRIC_REPRESENTATION_CONTEXT` עם `args:[3]` ו-`REPRESENTATION_CONTEXT` עם `args:['Line points','Cartesian points']`; `#5` ⇒ `args:['long name']`.
3. `typeCounts` ⇒ `{ CARTESIAN_POINT:2, SECTION_PROFILE_I_TYPE:1, GEOMETRIC_REPRESENTATION_CONTEXT:1, REPRESENTATION_CONTEXT:1, ITEM:1 }`. `sectionProfiles` ⇒ `[{id:3, type:'SECTION_PROFILE_I_TYPE', name:'W12x26'}]` (יישויות פשוטות שסוגן מתחיל ב-`SECTION_PROFILE_`, `name` = הארגומנט השני אם הוא מחרוזת, אחרת `''`; ממוין לפי `id` עולה). `cartesianPoints` ⇒ מפה `1 → [0,0,150]`, `2 → [1,2,3]` (יישות פשוטה `CARTESIAN_POINT` שהארגומנט השני שלה רשימה של 3 מספרים; רשימה של 2 מספרים ⇒ `z=0`; כל מבנה אחר מדולג).
4. שגיאות `parseP21` (`ok:false`), בסדר הבדיקה: הקובץ אינו מתחיל ב-`ISO-10303-21;` או חסרים `HEADER;`/`DATA;`/`END-ISO-10303-21;` ⇒ `S14-HEADER`; תחביר פגום (סוגריים לא מאוזנים, שם בלי סוגריים בתוך ערך, מחרוזת שלא נסגרת, `;` חסר, הערה שלא נסגרת, ערך בינארי `"…"`) ⇒ `S14-SYNTAX` — **ההודעה בעברית חייבת לכלול את מספר השורה** (`שורה N`, ספירה מ-1 לפי התו שבו נכשל הניתוח); שני יישויות עם אותו מספר ⇒ `S14-DUPID`; הפניה `#n` לכל מקום (גם בתוך רשימה או ערך טיפוסי) ליישות שאינה בקובץ ⇒ `S14-REF` (הפניה קדימה ליישות מאוחרת מותרת). טקסט ריק ⇒ `S14-HEADER`.

## כללים נוספים לשלב
- מספרים בלתי תקינים (`1.2.3`, `--1`) ⇒ `S14-SYNTAX`. `NaN`/`Infinity` אינם נוצרים (`1E999` ⇒ `S14-SYNTAX`).
- הקלט לא משתנה; פלט חדש; בלי `Math.random`/`Date`.
- ביצועים: 60,000 יישויות (כ-5MB) ב-`< 3 שניות`; **הניתוח איטרטיבי ללא רקורסיה עמוקה** — רשימות מקוננות של עומק 1,000 לא מפילות את המחסנית (עומק מעל 2,000 ⇒ `S14-SYNTAX`).

## כללים קבועים לכל השלבים
- TypeScript במצב `strict`, בלי `any`, בלי `// @ts-ignore`, בלי `eval`/`Function`, בלי תלויות חיצוניות ובלי ייבוא מלבד `../kernel`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי `Date`/`Math.random`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ `fail` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (`S14-...`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-`console.log`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק `ts` ראשון, עם הכותרת `// FILE: src/connector/stages/cis2Reader.ts` — המימוש המלא.
2. בלוק `ts` שני, עם הכותרת `// FILE: tests/stage-cis2Reader.test.ts` — בדיקות vitest (`import { describe, expect, it } from 'vitest'`). מזהי בדיקות: `S14-01`, `S14-02`… בשם ה-`it`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
אריץ את בדיקותיכם ובדיקות משלי עם הדוגמאות לעיל, ועוד: **על 23 קובצי NIST אמיתיים (שמוחזקים אצלי מחוץ לריפו) — ניתוח מוצלח של כולם, מספר היישויות והספירות לפי סוג שווים לאלו של מנתח הייחוס שלי**; מחרוזת ארוכה שנשברה באמצע; קובץ של 60,000 יישויות סינתטיות בזמן; `tsc --noEmit` נקי.
