# תוכנית יישום: סבב תיקוני ביקורת (T111–T122)

**Feature**: `002-audit-fixes` | **תאריך**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**מסמכים נלווים**: [research.md](./research.md) (החלטות) · [data-model.md](./data-model.md) (מודל ומיגרציה) ·
[contracts/ui-messages.md](./contracts/ui-messages.md) · [contracts/export-outputs.md](./contracts/export-outputs.md) ·
[quickstart.md](./quickstart.md) (אימות)

## תקציר

12 תיקונים באפליקציה הקיימת ב-`steel/` (TypeScript / React / three.js), מגרסה 1.117.0. לכל תיקון: בדיקה אדומה שמוכיחה
את הפער, תיקון, בדיקת מודול, commit. השינוי היחיד בסכמה הוא T111 (גרסה 8 → 9, עם מיגרציה).

## הקשר טכני

| נושא | ערך |
|---|---|
| שפה ותלויות | TypeScript 5.6, React 18, Vite 6, three.js 0.170, pdf-lib |
| אחסון | IndexedDB, קובץ JSON מקושר (File System Access API), `localStorage` |
| בדיקות | Vitest 4 (`tests/`), Playwright (`e2e/`), `npm run test:mod` |
| פלטפורמה | דפדפן, קובץ HTML יחיד, ללא שרת |
| כלים חיצוניים במחשב זה | `KAYAN_PY` מוגדר (`ezdxf` 1.4.5, `openpyxl` 3.1.5) · `pdftotext` קיים · **`pdfinfo` חסר** |
| ביצועים | דחיית ערך חריג ופתיחת קובץ בתוך שניות; אין תקיעות |

אין סעיפי NEEDS CLARIFICATION. ההחלטות העדכניות מ-14.12 (T117, T122) משולבות. נושאים פתוחים: ראו "פתוח לאישור".

## בדיקת החוקה (לפני ואחרי העיצוב)

| עיקרון | מצב | הערה |
|---|---|---|
| I עברית ו-RTL | עובר | כל המחרוזות החדשות ב-`contracts/ui-messages.md` |
| II בלי נתונים רגישים | עובר | קבצי הבדיקה נבנים בקוד מ-`newProject` / `defaultBuilding` |
| III הגנה על הליבה | עובר | ה-spec הוא בקשה מפורשת לשינוי ב-`geometry/`, `drawing/`, `fab/`, `model/types.ts`; מיגרציה ב-`model/migrate.ts`; כל שינוי עם בדיקה |
| IV דיוק ויחידות | עובר | הכל במ"מ; אין טענה לבדיקת חוזק; אורך חריץ מוגדר במפורש |
| V בדיקות | עובר, עם חריג מדווח | ראו "מעקב חריגות" |
| VI מפת קוד ומיפוי | עובר | קבצים חדשים מפורטים למטה |
| VII גרסה ומסירה | עובר | בסוף הסבב: 1.118.0 |

## סדר ביצוע

T115 → T111 → T112 → T113 → T114 → T118 → T116 → T117 → T119 → T120 → T121 → T122 (החלטת בעלים)

- T115 ראשון: שאר האימותים נשענים עליו.
- T118 אחרי T114: טקסט החריצים החדש חייב לעמוד בסף 2.5 מ"מ (`textheight.test.ts`).

כל הפקודות רצות מתוך `steel/`. "אדום" = מה שנכשל היום.

---

## T115 — בדיקות שאינן "עוברות" בלי לבדוק (P1)

**מיקום**: `tests/drawings.test.ts:23-24,171,185`, `tests/export.test.ts:12,31`, `e2e/m4m5.spec.ts:6`, `e2e/truss.spec.ts:181`, `vite.config.ts` (מקטע `test`).

**הפער**: `PY` הוא נתיב `/tmp/...` קבוע שאינו קיים, ו-`command -v` נכשל ב-Windows. הבדיקות מגיעות ל-`return` ומדווחות "עבר".

**בדיקה אדומה** — קובץ חדש `tests/tools.test.ts`:
- TOOL-01: `resolvePython('ezdxf')` — `KAYAN_PY` שגוי ⇒ `{ ok:false, reason }` שמציין את הסיבה, בלי נפילה ל-`PATH`; לא מוגדר ⇒ חיפוש ב-`PATH`.
- TOOL-02: סריקה סטטית של `tests/` ו-`e2e/`: אין `/tmp/claude` ואין `command -v`. (אדום היום.)

**תיקון**:
- קובץ עזר `tests/tools.ts`: `resolvePython(lib)` ו-`hasTool(name)`, ב-`execFileSync` עם מערך ארגומנטים (בלי shell — נתיבים עם רווחים ועברית).
- כל בדיקה תלוית-כלי מפוצלת: החלק שלא צריך כלי נשאר בדיקה רגילה; החלק התלוי קורא `ctx.skip(reason)`.
- `pdfinfo` ו-`pdftotext` נבדקים בנפרד, כך שחילוץ הטקסט ירוץ גם כש-`pdfinfo` חסר.
- ב-e2e: `test.skip(!tool.ok, tool.reason)`.
- `vite.config.ts`: `testTimeout: 60_000`, `hookTimeout: 60_000`. מגבלות מפורשות גדולות יותר נשארות.

**מודול**: `npm run test:mod -- drawing fab` · e2e: `npm run test:mod -- fab truss --e2e`.
**מיפוי**: `tests/tools.test.ts` ל-`drawing` ול-`fab`.
**סיכון**: אימותי ה-DXF/XLSX ירוצו כאן בפועל לראשונה. כשל שיתגלה הוא באג אמיתי — מדווחים ומתקנים, לא מדלגים.

## T122 — דחיית אורך חומר גלם לא סביר (P1)

**מיקום**: `commands/commands.ts:92-105` (`setSettings`), `model/migrate.ts` (`migrate`), `ui/fields.tsx:12` (`LenField`), `ui/StructurePanel.tsx:148`, `ui/ProductionView.tsx:90-94`. לולאות החלוקה: `geometry/autoSplice.ts:68-85`.

**בדיקה אדומה** — קובץ חדש `tests/stocklength.test.ts`:
- STOCK-01: `setSettings({ stockLength: v })` ל-`v ∈ {0, -1, NaN, Infinity, 5, 499}` זורק `CommandError` שמציין 500; המודל לא משתנה. אותו דבר ל-`stockLengths` עם ערך אחד פסול או רשימה ריקה.
- STOCK-02: `migrate` של קובץ עם `stockLength: 5` / `null` ⇒ ברירת המחדל + הודעת טעינה. **לא קוראים ל-`generate` לפני התיקון** (תוקע את ההרצה).
- STOCK-03: ב-500 בדיוק, `generate` מסתיים ב-`spliceMode: 'stock'` וב-`'equal'`, בשני ערכי `spliceJoint`, ובמבנה עם מסבכים וקורה נושאת.
- STOCK-04: ערך גדול מאוד מתקבל.
- `e2e/stock-length.spec.ts`: הקלדת `5`, ריק וטקסט בשני השדות ⇒ הודעה, והשדה חוזר לערך הקודם.

**תיקון**:
- `MIN_STOCK = 500` (החלטת בעלים 14.12) ופונקציה `isValidStock` ב-`model/validate.ts`; משמשות את `setSettings` ואת הטעינה.
- ניקוי בטעינה ב-`migrate`, לפני `assertProject`, לכל גרסת קובץ: `stockLength` → 12000, `stockLengths` → `[6000, 12000]`.
- `LenField`: מאפיין אופציונלי `onInvalid` — הודעה והחזרת הטקסט לערך השמור (היום רק מסמן באדום). שדה אורך חומר הגלם משתמש בו.
- שדה "אורכי מלאי": בדחייה מחזירים את הטקסט לערך הקודם.

**מודול**: `npm run test:mod -- core` ו-`-- purlins` · e2e: `npx playwright test e2e/stock-length.spec.ts`.
**מיפוי**: שני הקבצים ל-`core`.
**לתשומת לב**: מתחת ל-12 חלקים בלבד נבנית חלוקת קורה נושאת (`generate.ts:291`). בערך זעיר היא לא תחולק ותופיע `PART_STOCK`; STOCK-03 מוודא שאין קריסה.

## T112 — אישור מהדורה אינו ניתן לביטול (P1)

**מיקום**: `commands/history.ts`, `store.ts:137-143`, `commands/commands.ts:542` (`approveRevision`).

**בדיקה אדומה** — ב-`tests/history-tx.test.ts`:
- TX-02: שינוי → `approveRevision` → 200 × `undo()`: `locked` נשאר `true` והרשומה קיימת; `redo()` לא משנה.
- TX-03: `openNewRevision` → שינויים → ביטול עד הסוף: עוצר במצב המאושר והנעול; הרשומה קיימת בכל צעד.
- TX-04: `txBegin` → שינוי → אישור → `txCancel()`: האישור והנעילה נשארים.
- TX-05: לפני אישור ראשון הביטול עובד כרגיל.

**תיקון**: ב-`History.exec`, כשהפקודה מעבירה מ"לא נעול" ל"נעול": `past = []`, `future = []`, ו-`txMark = 0` אם יש טרנזקציה. מוסיפים getter `undoBlocked` (אין מה לבטל והמהדורה נעולה). `store.undo()` מציג את ההודעה במקרה זה. אין שינוי בפקודות עצמן.

**שחזור גרסה** (החלטת בעלים): `keepApprovals` ב-`model/revision.ts` — אם בגרסה המשוחזרת חסרות רשומות `approved`, היומן הנוכחי נשמר ונפתחת מהדורה חדשה בטיוטה.

**מודול**: `npm run test:mod -- core`.

## T113 — אזהרה מוסתרת בדוח החיבורים (P1)

**מיקום**: `fab/connReport.ts:20-45`. המקור: `geometry/generate.ts:354-358` (`hiddenIssues` נפרד מ-`issues`).

**בדיקה אדומה** — ב-`tests/connreport.test.ts`:
- CRPT-02: חיבור עם אזהרה אחת ב-`hiddenIssues` ⇒ השורה כוללת "אזהרה (מוסתרת)", ספירת אזהרות 1, תוצאה "יש אזהרות — לבדיקה". (היום: "אין ממצאים".)
- CRPT-03: הסתרה לפי סוג (`dismissedIssues: ['קוד|*']`) ⇒ כל חיבור נוגע מסומן.
- CRPT-04: חיבור בלי אזהרות — ללא שינוי; `d.issues` (רשימת הממשק) לא משתנה.

**תיקון**: הדוח מאחד את `d.issues` ואת `d.hiddenIssues` (מסומנים), וההודעות המוסתרות נספרות כאזהרות. שאר המערכת לא משתנה.

**מודול**: `npm run test:mod -- connections`.

## T111 — תמוכה בין קורות בחיבור מוברג בלבד (P1) — כולל מיגרציה

**מיקום**:
| קובץ | שינוי |
|---|---|
| `model/types.ts:6,155,162` | `SCHEMA_VERSION = 9`; `RafterStrutDetail = 'endplate' \| 'fin'` |
| `model/migrate.ts` | מיגרציה 8 → 9, הודעות טעינה |
| `geometry/rafterStruts.ts:7,16,55,106-110` | הסרת ענף `weld` |
| `geometry/convRecipes.ts:14,30,33,148-165` | הסרת `strutWeldRecipe` |
| `model/connRegistry.ts:71,347` | הסרת `strut.weld` |
| `ui/StructurePanel.tsx:560-576` | הסרת האריח וההסבר |
| `ui/ConnWizard.tsx:187`, `geometry/detailLibrary.ts`, `persist/shopStandard.ts:43` | המרה בייבוא ובתקן שמור |
| `store.ts`, `ui/App.tsx` | הצגת הודעת הטעינה |

ארבעת מקומות הבחירה (לוח, שורה, עורך החיבור, אשף) נשענים על `RafterStrutConnFields` ועל `connRegistry`. לאמת ב-grep ש-`ui/ConnectionEditor.tsx` ועורך השורה אינם מחזיקים רשימה נפרדת.

**תוכנית המיגרציה** (פירוט ב-[data-model.md](./data-model.md)):
1. `MIGRATIONS[8]`: `bracing.rafterStruts.detail` ו-`rows[].detail` — `'weld'` → `'endplate'`. שאר השדות לא נוגעים.
2. `connLibrary`: הגדרות `strut.weld` → `strut.endplate` (שם ומזהה נשמרים, כך ש-`connDefaults` נשאר תקף).
3. עותקים של פרט הריתוך ב-`customDetails` (לפי מזהה או מבנה) ששויכו לתמוכות: מסירים את השיוך ואת ערכי המופע ⇒ נבנית פלטת הקצה המובנית.
4. `connectionOverrides` של תמוכות שהומרו: מוחקים `status` (אישור לחיבור שהשתנה אינו תקף).
5. אם `revision.locked` והייתה המרה: הרשומה המאושרת (כולל `snapshot`) נשארת **כלשונה**; נפתחת מהדורה חדשה בטיוטה עם הסבר.
6. ההודעה נאספת ב-`WeakMap` ליד `migrate` (לא נשמרת בקובץ). `store.loadProject` סופר את החיבורים מתוך המודל הגזור, מציג באנר, ומסמן `dirty` כדי שההמרה תישמר ולא תחזור.

הנתיב מכסה פתיחת קובץ, IndexedDB ושחזור גרסה — כולם עוברים ב-`migrate`.

**בדיקה אדומה** — קובץ חדש `tests/strutmigrate.test.ts`:
- MIG-01: קובץ v8 עם `weld` בברירת מחדל ובשורה ⇒ v9, `endplate`; בחיבורי `C.RS<n>.` אין ריתוך `site`, יש פלטות וברגי `site`; `auditContacts` על חיבורים אלה ריק; אין `CLASH`.
- MIG-02: שמירה ופתיחה חוזרת — אין המרה ואין הודעה.
- MIG-03: מהדורה מאושרת ונעולה — רשומת האישור שווה בדיוק; `current` = B; לא נעול.
- MIG-04: `connLibrary` + `connDefaults`, פרט מועתק משויך, תקן שמור, ייבוא ספרייה.
- MIG-05: קובץ בלי `weld` — רק מספר הגרסה משתנה.
- `e2e/rafter-struts.spec.ts`: אין אריח "ריתוך ישיר"; טעינת קובץ ישן מציגה באנר.

**עדכון בדיקות קיימות** (ההתנהגות הוסרה): `tests/rafterstruts.test.ts` RS-5 (מקטע `weld`), `tests/strutfin-compare.test.ts` (`WELD_CFGS`, STRUT-04), `tests/cad-oracle.test.ts` CAD-06; ציפיות `schemaVersion` 8 ב-`tests/purlins.test.ts:244` וב-`tests/trussnode.test.ts:87`.

**תיעוד**: `docs/user-guide.md:633` ושורה 1.74.0 בהקשרה (FR-026).

**מודול**: `npm run test:mod -- struts connections core` · e2e: `npx playwright test e2e/rafter-struts.spec.ts`.
**מיפוי**: `tests/strutmigrate.test.ts` ל-`struts` ול-`core`.

## T116 — סטטוס נכון לתפרי המשך (P2)

**מיקום**: `geometry/parts.ts:50-60` (`buildParts`), `model/types.ts:935-943` (`SpliceInfo`), `geometry/connections.ts:458-461` (תושבת תפר), `geometry/detail.ts:686-726`, `drawing/views.ts:433-436,482` (תוכנית גג), `ui/PropertiesPanel.tsx:589`.

**הפער**: הסטטוס נבדק רק מול `C.PS.`; תפרי קורה (`C.RS.` / `C.WS.`) ותפר על תושבת תפר יוצאים "דורש תכנון". בתוכנית הגג המקרא קבוע לכל תפר, ותפרי קורה אינם מסומנים.

**בדיקה אדומה** — ב-`tests/splice.test.ts`:
- SPL-S1: קורה ארוכה עם פלטות קצה ⇒ `bolted`, ואין `SPLICE_DESIGN`.
- SPL-S2: `spliceJoint.beams = 'welded'` ⇒ `welded`.
- SPL-S3: תפר פטה על תושבת תפר ⇒ `bolted` (ב-`engine` ישן ובמתכון).
- SPL-S4: תפר בחתך בלי חיבור מתוכנן ⇒ `requires-design`.
- SPL-S5: תוכנית הגג — סימון ומקרא תואמים לסטטוסים שבמודל, כולל תפרי קורה.

**תיקון**:
- `SpliceInfo.status` מקבל גם `'welded'`.
- `buildParts` מחפש `C.PS.` / `C.RS.` / `C.WS.`, ולתושבת תפר — `Connection.spliceRef` (שדה חדש, מועבר גם כשמתכון מחליף את החיבור).
- תוכנית הגג: כל תפרי האגד העליון; סמל שונה לכל סטטוס; מקרא נבנה מהסטטוסים הקיימים בלבד.
- מילון אחד `SPLICE_STATUS_HE` לכל התצוגות.
- חישוב אורכי החלקים (`gap`) **לא משתנה**.

**מודול**: `npm run test:mod -- purlins drawing`.

## T117 — הזזת תפר אוטומטי מאזור אסור עם התראה (P2)

**החלטת בעלים 14.12** (גוברת על ניסוח הסיפור): תפר אוטומטי באזור אסור **מוזז** למיקום החוקי הקרוב, עם אזהרה "ממיקום → למיקום".
אם אין מיקום חוקי — אזהרה בלבד, בלי הזזה.

**מיקום**: `geometry/autoSplice.ts:23-90` (`effectiveSplices`), `geometry/generate.ts:226`, `model/issues.ts`.

**הפער**: ההזזה היום שקטה; כשלא נמצא מקום (`t - s < 1000`) התפר חוזר לאזור האסור בלי אזהרה; הזזה בגלל שארית קצרה אינה נבדקת מול האזורים.

**בדיקה אדומה** — ב-`tests/autosplice.test.ts`, על אלמנט ותמיכות סינתטיים:
- ASP-Z1: תושבת במיקום הנומינלי ⇒ התפר במיקום חוקי, ואזהרת `SPLICE_ZONE` עם "מ-X ל-Y" וסוג האזור.
- ASP-Z2: הזזה לאחור בגלל שארית קצרה אל תוך תושבת ⇒ ממשיך למיקום חוקי, עם אזהרה.
- ASP-Z3: אין מיקום חוקי ⇒ התפר נשאר כמו היום, אזהרה בלבד.
- ASP-Z4: ראש עמוד, משולש רכס, פחות מ-500 מ"מ מקצה.
- ASP-Z5: תפרים חוקיים — אין אזהרה, והמיקומים זהים ל-1.117.0 (ערכים שנרשמים לפני התיקון). תפרים ידניים לא נוגעים.
- ASP-Z6: בכל המקרים אף חלק אינו ארוך מחומר הגלם.

**תיקון**:
- כל אזור ב-`zoneList` מקבל סוג.
- המיקום הנומינלי `c = s + step`. תחום חוקי: `[s + 500, min(s + stock + T, tMax − 500)]` בלי האזורים (קצות אזור מותרים).
- `c` חוקי ⇒ נשאר. אחרת ⇒ הנקודה החוקית הקרובה (מועמדים: קצות האזורים וגבולות התחום), עם אזהרה.
- אין נקודה חוקית ⇒ ההתנהגות הקיימת, עם אזהרה בלבד.
- `effectiveSplices` מחזיר גם `issues`; `generate` מוסיף אותן. תווית ב-`ISSUE_LABEL`.

**השפעה**: בחלוקת "מוט מלא" הנקודה הקרובה היא כמעט תמיד לפני הנומינלית, כמו היום. בחלוקה שווה התפר יכול לזוז גם קדימה,
ואז אורכי חלקים וסימונים משתנים. הזזות שהיום שקטות יציגו מעתה אזהרה.

**מודול**: `npm run test:mod -- purlins frame`.

## T121 — אזהרה לטרפז מעל 15° (P3)

**מיקום**: `geometry/plan.ts:32-73` (`planMap`, ענף `taper`), `model/issues.ts`.

**בדיקה אדומה** — ב-`tests/plan.test.ts`: טרפז ב-10°, 15°, 20° החוצה ופנימה; `PLAN_TAPER_ANGLE` רק ב-20°. מבנה בלי הסטה — אין.

**תיקון**: `deg = atan(|dEnd| / (y1 − y0))`; מעל 15° (עם סבולת עיגול) מוסיפים אזהרה עם הזווית ומה לבדוק (תושבות ופרטים בציר המשופע). הקוד `PLAN_TAPER` הקיים (עמוד חסר) לא משתנה.

**מודול**: `npm run test:mod -- frame`.

## T120 — התראה על כישלון כתיבה לקובץ המקושר (P2)

**מיקום**: `persist/fileLink.ts:19-47`, `store.ts:183-199` (`saveNow`), `ui/App.tsx:221,356-359`.

**הפער**: `writeLinked` מחזיר `false` גם כשאין קישור וגם כשהכתיבה נכשלה, ו-`saveNow` מתעלם.

**בדיקה אדומה**:
- קובץ חדש `tests/filelink.test.ts` עם ידית מדומה: אין הרשאה / `createWritable` זורק / `write` זורק ⇒ `'failed'`; הצלחה ⇒ `'ok'`; אין קישור ⇒ `'none'`.
- `e2e/file-link.spec.ts`: באנר עם שם הקובץ ו"גבה עכשיו"; נעלם אחרי הצלחה או גיבוי; כשל בקישור ראשון — אין חיווי הצלחה; השמירה בדפדפן הושלמה.

**תיקון**: `writeLinked` מחזיר `'ok' | 'failed' | 'none'`; `linkToFile` מחזיר שם ותוצאה. `store` מחזיק `linkError` (מתעלם מתוצאה של כתיבה ישנה שהסתיימה אחרי חדשה), ו-`App` מציג באנר קבוע. `needsBackup` לא משתנה.

**מודול**: `npm run test:mod -- core ui` · e2e: `npx playwright test e2e/file-link.spec.ts`.
**מיפוי**: שני הקבצים ל-`core`.

## T119 — הודעת שחזור בכל דרכי המחיקה (P3)

**מיקום** — הודעה קיימת רק במקש `Delete` (`ui/App.tsx:186`). חסרה ב:
`App.tsx:253` (לוח פקודות), `:319` (תפריט הקשר), `:437` (סרגל) · `StructurePanel.tsx:123` (מסגרת), `:613` (שורת תמוכה) · `CladdingPanel.tsx:121,166` · `WingPanel.tsx:54` · `SectionEditor.tsx:126,165` · `FrameSection.tsx:270` · `SpliceEditor.tsx:44` · `RoofPanel.tsx:261` · `ConnWizard.tsx:211` · `DetailLibrary.tsx:61` · `TracePanel.tsx:53` · `TransferPanel.tsx:257`.

**מחוץ לתחולה**: מחיקת פרויקט, הסרת קטלוג, פעולות פנימיות בסטודיו שאינן נכנסות להיסטוריית הפרויקט, איפוסים, ו"בטל עמודים" (יוצר קורה נושאת).

**בדיקה אדומה** — `e2e/delete-toast.spec.ts`: טבלת דרכי מחיקה; בכל אחת מופיעה הודעה עם `Ctrl+Z`. בלי בחירה ובמהדורה נעולה — אין הודעת "נמחק".

**תיקון**: מתודה אחת `store.execDelete(cmd, מה)` — מריצה, ומציגה הודעה רק אם המודל באמת השתנה. כל הנקודות למעלה עוברות דרכה. מוסיפים `data-testid` היכן שחסר.

**מודול**: `npm run test:mod -- ui` · e2e: `npx playwright test e2e/delete-toast.spec.ts`.
**מיפוי**: ל-`ui`.

## T118 — מידות מלאות לחריצים (P2)

**מיקום**: `fab/marks.ts:13,129-142,181-189` (`PartSlot`, `memberSlots`), `drawing/part.ts:105-197`, `fab/export.ts:11-22` (`bomTables`), `fab/bom.ts`.

**בדיקה אדומה** — ב-`tests/slot.test.ts`:
- SLOT-06: `slotSpecs(part)` מחזיר לכל קבוצה: אורך כולל, רוחב, רדיוס, מרחק מקצה, מרחק מצלע ייחוס, פאה, קצה, כמות.
- SLOT-07: גיליון החלק מכיל את כל שבעת הנתונים לכל קבוצה, קצה A/B וצלע ייחוס מסומנים; שני קצוות ושתי פאות נבדלים.
- SLOT-08: אותן מחרוזות בגיליון, ב-DXF ובטבלאות "חלקים" ו"חיתוך".
- SLOT-09: שני חלקים שנבדלים רק במידות החריץ ⇒ סימונים שונים (שמירה על התנהגות קיימת; צפוי ירוק).
- SLOT-10: המידות משחזרות את חיתוך המוצק (מאמת אילו פאות נחתכות).

**תיקון**: קובץ חדש `fab/slots.ts` — `slotSpecs` ו-`slotText`, מקור יחיד לשרטוט ולרשימות. בגיליון החלק: טבלת חריצים, סימון קצוות וצלע ייחוס, ציור קצה עגול. בטבלאות: עמודת "חריצים". **המוצק, החיבור, `SlotCut` והחתימה לא משתנים.** הנדסת הרדיוס — ראו R6 ב-`research.md`.

**מודול**: `npm run test:mod -- drawing fab knee struts`.
**מפה**: `fab/slots.ts` ל-`docs/code-map.md`.

## T114 — טקסט בגיליונות 2.5 מ"מ לפחות (P2)

**מיקום**: `drawing/sheet.ts` (כותרת, טבלת מהדורות, `TB_H`, `TB_COMPACT_H`), `views.ts`, `part.ts`, `assembly.ts`, `truss.ts`, `unit.ts`. הפלט: `pdf.ts:84`, `svg.ts:37`, `dxf.ts:52` — כולם גוזרים מ-`e.h`, בלי שינוי.

**בדיקה אדומה** — קובץ חדש `tests/textheight.test.ts`:
- TXT-01: לכל גיליון בקטלוג, במבנים: דו-שיפועי מלא, חד-שיפועי, כפול, L, מסבכים, אגד B, קורה נושאת, תמוכות, ניירות A4 ו-A3 — אין `text` עם `h < 2.5`. הפלט בכשל: גיליון, גובה, טקסט.
- TXT-02: ב-DXF כל `TEXT` בגובה `≥ 2.5 × scale`.
- TXT-03: בכל המבנים אין טקסט מחוץ למסגרת, ומספר החפיפות אינו עולה על המצב **שנמדד לפני התיקון** (נרשם ב-commit הבדיקה).

**תיקון**: קבוע `MIN_TEXT_H = 2.5` ב-`sheet.ts` והגדלת הגבהים **בקוד הבנייה של כל גיליון**, יחד עם ריווח השורות, רוחב העמודות, גובה הכותרת, ולפי הצורך קנה מידה / A3 / פיצול גיליון. לא מגדילים בשלב הפלט (גורם לחפיפות). התקרות ב-`tests/layout.test.ts` **לא עולות**.

סדר עבודה, commit לכל שלב: `sheet.ts` → `part.ts` → `assembly.ts` → `truss.ts` + `unit.ts` → `views.ts`.

**מודול**: `npm run test:mod -- drawing` · e2e: `npm run test:mod -- drawing --e2e`.
**מיפוי**: `tests/textheight.test.ts` ל-`drawing`.
**השפעה**: שרטוטים שכבר אושרו יוצגו "השתנה מאז האישור" (חתימת הגיליון משתנה). צפוי, ויצוין בדוח.

---

## סיום הסבב

1. `npm run test:smoke` ו-`npx tsc --noEmit`.
2. גרסה 1.118.0 ב-`src/ui/App.tsx` (`desk-only`), שורת סיכום ב-`docs/user-guide.md`.
3. `docs/code-map.md`, `tests/modules.mjs`.
4. `npm run release`, העתקה ל-`../out-1.29/`, `git add -f release/KAYAN-STEEL-PRO.html`, commit + push, שליחת הקובץ.
5. `npm run test:full` — רק אם המשתמש כותב "הרצה מלאה". CAD-06 ששונה ב-T111 מאומת במלואו רק שם או דרך `test:mod -- struts`.

## מבנה

```text
specs/002-audit-fixes/   plan.md, research.md, data-model.md, quickstart.md, contracts/
steel/src/               commands, core, drawing, fab, geometry, model, persist, ui
steel/tests/  steel/e2e/
```

קבצים חדשים: `src/fab/slots.ts`; `tests/tools.ts`; `tests/{tools,stocklength,strutmigrate,filelink,textheight}.test.ts`; `e2e/{stock-length,file-link,delete-toast}.spec.ts`.

## מעקב חריגות

| חריגה | למה נדרשת | חלופה שנדחתה |
|---|---|---|
| שינוי/הסרה של טענות בדיקה על "ריתוך ישיר" (RS-5, STRUT-04, CAD-06) | FR-001 מסיר את ההתנהגות עצמה | השארת ענף `weld` נסתר לבדיקות — משאיר ריתוך שטח בתוכנה. מוחלפות בבדיקות MIG ובדווח למשתמש |

## פתוח לאישור בעל המוצר

אין. כל ברירות המחדל אושרו בהחלטות הבעלים מ-14.12 (19:58): T111 פלטת קצה מוברגת; T118 רדיוס = חצי רוחב מעבר לעומק; T117 הזזה עם אזהרה; T122 מינימום 500 מ"מ; T112 כולל שחזור גרסה.

## נצפה בקריאת הקוד — מחוץ לתחולה, לא אומת בבדיקה

- בחיבור פלנץ לצינור הפלטה בעובי 20 (`autoSplice.ts:178`), אך החלקים מתקצרים לפי 12 (`parts.ts:41`, `BEAM_SPLICE_T`). ייתכן שאורך החיתוך ארוך ב-8 מ"מ לכל צד.
- אזהרות תמוכה (`RS_BOLTS`, `RS_DEEP`) נושאות `elementId` של השורה (`RS1`) ולכן אינן משויכות לחיבור בדוח החיבורים.
- בסטודיו אפשר להגדיר ריתוך שטח ידני בפרט מותאם; T111 מסיר רק את הפרט המובנה ועותקיו.
