# Tasks: סבב תיקוני ביקורת — KAYAN STEEL PRO (002-audit-fixes)

**Input**: [plan.md](./plan.md) · [spec.md](./spec.md) · [research.md](./research.md) · [data-model.md](./data-model.md) · [contracts/](./contracts/) · [quickstart.md](./quickstart.md)

**בדיקות**: חובה (FR-022) — לכל תיקון בדיקה שנכשלת לפני התיקון ועוברת אחריו.

**מספור**: `T001`… הם מזהי המשימות בקובץ זה. מזהי הביקורת מסומנים "ביקורת T1xx".

**נתיבים**: יחסיים לשורש הריפו. פקודות `npm` / `npx` רצות מתוך `steel/`.

## החלטות בעלים (14.12, 19:58) — גוברות על spec.md ו-plan.md

1. **סדר ביצוע**: T115 → T111 → T112 → T113 → T114 → T118 → T116 → T117 → T119 → T120 → T121 → T122 → סיום.
2. **ביקורת T122**: מינימום אורך חומר גלם ואורך מלאי — **500 מ"מ**.
3. **ביקורת T117**: תפר אוטומטי באזור אסור **מוזז** אוטומטית למיקום החוקי הקרוב, עם אזהרה "מ-X ל-Y". אין מיקום חוקי — אזהרה בלי הזזה.
4. **ביקורת T111**: פלטת קצה מוברגת; מהדורה מאושרת שההמרה נוגעת בה נפתחת כמהדורה חדשה בטיוטה, ורשומת האישור נשמרת.
5. **ביקורת T112**: גם **שחזור גרסה שמורה** אינו מסיר אישור בשקט — רשומות האישור נשמרות.
6. **ביקורת T118**: רדיוס קצה = חצי רוחב, מעבר לעומק; המידות בשרטוט החלק, ב-PDF וב-DXF; NC1 לפלטות בלבד.

## כללי עבודה לכל שלב (CLAUDE.md + החוקה)

- לקרוא את `steel/docs/code-map.md` לפני חיפוש; בקבצים גדולים — grep ואז רק הטווח הרלוונטי.
- בדיקה אדומה → תיקון → `npm run test:mod -- <מודול>` ירוק → commit. ‏e2e רק כשיש שינוי בממשק (אחרי `npx vite build`).
- קובץ בדיקה חדש נרשם ב-`steel/tests/modules.mjs` **באותה משימה** (MOD-01).
- לא מוחקים, לא משביתים ולא מחלישים בדיקה. דילוג רק על כלי חסר, ומדווח.
- שינוי בליבה (`geometry/`, `drawing/`, `fab/`, `model/`) רק בתחולת המשימה. כל טקסט למשתמש — בעברית, RTL. בלי נתוני לקוחות או מחירון.

---

## Phase 1: Setup

- [X] T001 ליישר את `specs/002-audit-fixes/` להחלטות הבעלים: ב-`spec.md` לעדכן את ניסוח US7 ותרחישיו (הזזה + אזהרה) ואת US2 / FR-004 / Edge Cases (שחזור גרסה שומר רשומות אישור); ב-`plan.md` את סדר הביצוע, את הפער בשחזור ואת "פתוח לאישור"; ב-`contracts/ui-messages.md` להוסיף את הודעת השחזור מ-T022; ואז commit למסמכי התכנון
- [X] T002 להריץ ב-`steel/` את `npm install` ו-`npx tsc --noEmit`, ולרשום זמינות `KAYAN_PY` (`ezdxf`, `openpyxl`), `pdfinfo` ו-`pdftotext` לדוח הסיום (ראו `specs/002-audit-fixes/quickstart.md`)

---

## Phase 2: Foundational — US5: בדיקות שאינן "עוברות" בלי לבדוק (ביקורת T115, P1)

**Goal**: בדיקה תלוית-כלי מתבצעת בפועל או מדווחת "דולגה" עם סיבה. **חוסם את כל השלבים הבאים.**

**Independent Test**: `KAYAN_PY` שגוי ⇒ הבדיקות התלויות "דולגו"; `KAYAN_PY` תקין ⇒ מתבצעות.

- [X] T003 [US5] בדיקה אדומה בקובץ חדש `steel/tests/tools.test.ts` (TOOL-01: `resolvePython` עם `KAYAN_PY` שגוי / לא מוגדר; TOOL-02: אין `/tmp/claude` ואין `command -v` ב-`steel/tests` וב-`steel/e2e`, בלי לכלול את קובץ הסריקה עצמו); מיפוי ל-`drawing` ול-`fab` ב-`steel/tests/modules.mjs`
- [X] T004 [US5] קובץ חדש `steel/tests/tools.ts`: `resolvePython(lib)` ו-`hasTool(name)` עם `execFileSync` ומערך ארגומנטים, בלי shell (research.md R1; FR-010, FR-012)
- [X] T005 [P] [US5] ב-`steel/tests/drawings.test.ts`: להשתמש ב-`tools.ts`, לפצל את החלק התלוי בכלי ולדלג עם `ctx.skip(reason)`; `pdfinfo` ו-`pdftotext` נבדקים בנפרד
- [X] T006 [P] [US5] אותו טיפול ב-`steel/tests/export.test.ts` (אימות XLSX עם `openpyxl`)
- [X] T007 [P] [US5] ב-`steel/e2e/m4m5.spec.ts` ו-`steel/e2e/truss.spec.ts`: `tools.ts` + `test.skip(!ok, reason)` רק לחלק התלוי בכלי
- [X] T008 [US5] ב-`steel/vite.config.ts` (מקטע `test`): `testTimeout: 60_000`, `hookTimeout: 60_000`; מגבלות גדולות יותר נשארות
- [X] T009 [US5] `npm run test:mod -- drawing fab` ו-`npm run test:mod -- fab truss --e2e`, ובדיקה ידנית עם `KAYAN_PY` שגוי; כשל DXF/XLSX שמתגלה הוא באג — לתקן ולדווח; `steel/docs/code-map.md` ל-`tests/tools.ts`; commit

**Checkpoint**: דיווח הבדיקות אמין.

---

## Phase 3: US1 — תמוכה בין קורות בחיבור מוברג (ביקורת T111, P1) 🎯 MVP

**Goal**: אין ריתוך שטח בתמוכות; קבצים ישנים מומרים פעם אחת עם הודעה.

**Independent Test**: פתיחת קובץ v8 עם `weld` — נטען, מומר, באנר; שמירה ופתיחה חוזרת — בלי באנר.

- [X] T010 [US1] בדיקה אדומה בקובץ חדש `steel/tests/strutmigrate.test.ts` (MIG-01…MIG-05 לפי `plan.md` § T111; נתונים סינתטיים מ-`newProject`); מיפוי ל-`struts` ול-`core` ב-`steel/tests/modules.mjs`
- [X] T011 [US1] ב-`steel/src/model/types.ts`: `SCHEMA_VERSION = 9` ו-`RafterStrutDetail = 'endplate' | 'fin'` (`data-model.md` `building.bracing.rafterStruts.detail`, `rows[].detail`); קובץ חדש `steel/src/model/revision.ts` עם `nextRev` שעובר מ-`steel/src/commands/commands.ts`; עדכון `steel/docs/code-map.md` ו-`core.src` ב-`steel/tests/modules.mjs`
- [X] T012 [US1] `MIGRATIONS[8]` ב-`steel/src/model/migrate.ts`, שלבים 1–5 ב-`plan.md` § "תוכנית המיגרציה": `data-model.md` `rows[].detail`, `connLibrary[].detail`, `detailAssign` / `detailParams`, `connectionOverrides["C.RS<n>.*"].status`, `revision`; רשומת אישור ו-`snapshot` נשארים כלשונם; הודעה ב-`WeakMap` (`data-model.md` `LoadNotice`)
- [X] T013 [US1] להסיר את ענף `weld`: `steel/src/geometry/rafterStruts.ts`, `steel/src/geometry/convRecipes.ts` (`strutWeldRecipe`), `steel/src/model/connRegistry.ts` (`strut.weld`), האריח וההסבר ב-`steel/src/ui/StructurePanel.tsx`; לאמת ב-grep ש-`steel/src/ui/ConnectionEditor.tsx` ועורך השורה אינם מחזיקים רשימה נפרדת
- [X] T014 [US1] המרה בייבוא ובתקן שמור: `steel/src/persist/shopStandard.ts`, `steel/src/geometry/detailLibrary.ts`, `steel/src/ui/ConnWizard.tsx`
- [X] T015 [US1] הודעות טעינה: `notices` ב-`steel/src/store.ts` (`data-model.md` `store.notices`, `LoadNotice`), ספירת החיבורים מהמודל הגזור, `dirty` לשמירת ההמרה, ובאנר ב-`steel/src/ui/App.tsx` בנוסח `contracts/ui-messages.md` (T111)
- [X] T016 [US1] לעדכן בדיקות שההתנהגות שלהן הוסרה, בלי להחליש אחרות: `steel/tests/rafterstruts.test.ts` (RS-5, מקטע `weld`), `steel/tests/strutfin-compare.test.ts` (`WELD_CFGS`, STRUT-04), `steel/tests/cad-oracle.test.ts` (CAD-06), ציפיות `schemaVersion` ב-`steel/tests/purlins.test.ts` וב-`steel/tests/trussnode.test.ts`; לתעד כל שינוי לדוח הסיום
- [X] T017 [US1] ב-`steel/e2e/rafter-struts.spec.ts`: אין אריח "ריתוך ישיר"; טעינת קובץ ישן מציגה באנר
- [X] T018 [US1] לעדכן את `steel/docs/user-guide.md` במקומות שמתארים "ריתוך ישיר" (FR-026); `npm run test:mod -- struts connections core`, `npx playwright test e2e/rafter-struts.spec.ts`; commit

---

## Phase 4: US2 — אישור מהדורה אינו ניתן לביטול (ביקורת T112, P1)

**Goal**: ביטול, בצע-שוב, ביטול אשף ושחזור גרסה אינם מוחקים אישור.

**Independent Test**: אישור → 200 × ביטול — נעול והרשומה קיימת; שחזור גרסה שקדמה לאישור — הרשומה קיימת ונפתחת טיוטה חדשה.

- [X] T019 [US2] בדיקה אדומה ב-`steel/tests/history-tx.test.ts`: TX-02…TX-05 (`plan.md` § T112); TX-06: `keepApprovals` — גרסה שחסרות בה רשומות `approved` מקבלת את כל ה-`log` ונפתחת כטיוטה חדשה; גרסה שיש בה את כולן חוזרת ללא שינוי
- [X] T020 [US2] ב-`steel/src/commands/history.ts`: כשפקודה נועלת — `past = []`, `future = []`, `txMark = 0` אם יש טרנזקציה; getter `undoBlocked` (`data-model.md` "היסטוריה (T112)")
- [X] T021 [US2] ב-`steel/src/store.ts` (`undo`): כש-`undoBlocked` — ההודעה מ-`contracts/ui-messages.md` (T112)
- [X] T022 [US2] שחזור גרסה: `keepApprovals(currentRevision, restored)` ב-`steel/src/model/revision.ts` (`data-model.md` `revision`): אם חסרה רשומת `approved` ⇒ `log` הנוכחי + רשומת `draft` "שוחזרה גרסה שמורה", `current = nextRev`, `locked: false`. מקור ה-`revision` הנוכחי: הפרויקט הפתוח אם המזהה זהה, אחרת הרשומה השמורה ב-`steel/src/persist/idb.ts` בלי `migrate` (ואם אינה קריאה — הגרסה השמורה החדשה ביותר שקריאה). חיבור ב-`steel/src/ui/Dialogs.tsx` (כפתור "שחזור") עם ההודעה "הגרסה שוחזרה. **רשומות האישור נשמרו** — נפתחה מהדורה X בטיוטה."
- [X] T023 [US2] ב-`steel/e2e/restore.spec.ts`: אישור → `Ctrl+Z` (הודעה, נעול) → שחזור גרסה מלפני האישור → הרשומה מופיעה בטבלת המהדורות
- [X] T024 [US2] `npm run test:mod -- core` ו-`npx playwright test e2e/restore.spec.ts`; commit

---

## Phase 5: US3 — אזהרה מוסתרת בדוח החיבורים (ביקורת T113, P1)

**Goal**: אזהרה מוסתרת מופיעה בדוח, מסומנת, והחיבור אינו "תקין".

**Independent Test**: מסתירים אזהרה ומפיקים דוח.

- [X] T025 [US3] בדיקה אדומה ב-`steel/tests/connreport.test.ts`: CRPT-02…CRPT-04 (`plan.md` § T113)
- [X] T026 [US3] ב-`steel/src/fab/connReport.ts`: לאחד `d.issues` עם `d.hiddenIssues` ("אזהרה (מוסתרת)", נספרות כאזהרות); רשימת ההודעות בממשק לא משתנה
- [X] T027 [US3] `npm run test:mod -- connections`; commit

---

## Phase 6: US10 — טקסט בגיליונות 2.5 מ"מ לפחות (ביקורת T114, P2)

**Goal**: כל טקסט בכל גיליון ≥ 2.5 מ"מ על הנייר, בלי חפיפות חדשות ובלי חריגה מהמסגרת.

**Independent Test**: `textheight.test.ts` על כל גיליונות הקטלוג.

- [X] T028 [US10] בדיקה בקובץ חדש `steel/tests/textheight.test.ts`: TXT-01…TXT-03 (`plan.md` § T114), כולל מבנה עם חלקים מחורצים; **למדוד ולרשום בקובץ את מספר החפיפות הקיים לפני כל שינוי**; מיפוי ל-`drawing` ב-`steel/tests/modules.mjs`; commit של הבדיקה והבסיס
- [X] T029 [US10] `MIN_TEXT_H = 2.5` ב-`steel/src/drawing/sheet.ts` ופריסת הכותרת וטבלת המהדורות (`TB_H`, `TB_COMPACT_H`, כולל A4); commit
- [X] T030 [US10] גבהים, ריווח ופריסה ב-`steel/src/drawing/part.ts`; commit
- [X] T031 [US10] אותו דבר ב-`steel/src/drawing/assembly.ts`; commit
- [X] T032 [US10] אותו דבר ב-`steel/src/drawing/truss.ts` ו-`steel/src/drawing/unit.ts` (פיתוח החיתוך דורש פריסה מחדש — research.md R7); commit
- [X] T033 [US10] אותו דבר ב-`steel/src/drawing/views.ts` (grep קודם, טווחים בלבד); לפי הצורך קנה מידה / A3 / פיצול גיליון; אין הגדלה בשלב הפלט ואין העלאת תקרות ב-`steel/tests/layout.test.ts`
- [X] T034 [US10] `npm run test:mod -- drawing` ו-`npm run test:mod -- drawing --e2e`; commit

---

## Phase 7: US6 — מידות מלאות לחריצים (ביקורת T118, P2)

**Goal**: אפשר לסמן כל חריץ מהשרטוט בלבד; אותם נתונים ב-PDF, ב-DXF וברשימות.

**Independent Test**: שרטוט חלק ורשימות לפרופיל מחורץ.

- [X] T035 [US6] בדיקה אדומה ב-`steel/tests/slot.test.ts`: SLOT-06…SLOT-10 (`plan.md` § T118). SLOT-10 מאמת מול המוצק אילו פאות נחתכות (research.md R6)
- [X] T036 [US6] קובץ חדש `steel/src/fab/slots.ts`: `slotSpecs` ו-`slotText` (`data-model.md` `SlotSpec` — כל השדות; `radius = width/2`, `length = עומק + רדיוס`); `steel/docs/code-map.md`
- [X] T037 [US6] ב-`steel/src/drawing/part.ts`: טבלת חריצים, סימון "קצה A/B" ו"צלע ייחוס", ציור קצה עגול; טקסט ≥ `MIN_TEXT_H`; מוצק, `SlotCut`, חתימה ו-`fab/dstv.ts` לא משתנים
- [X] T038 [P] [US6] עמודה אחרונה "חריצים" בטבלאות "חלקים" ו"חיתוך" ב-`steel/src/fab/export.ts` (ולפי הצורך `steel/src/fab/bom.ts`), עם אותן מחרוזות (`contracts/export-outputs.md`)
- [X] T039 [US6] `npm run test:mod -- drawing fab knee struts` (כולל `textheight.test.ts` ירוק); commit

---

## Phase 8: US8 — סטטוס נכון לתפרי המשך (ביקורת T116, P2)

**Goal**: הסטטוס נגזר מהחיבור שנבנה, וזהה במודל, בהודעות, בתוכנית וברשימות.

**Independent Test**: מבנה עם תפרי פטה, תפרי קורה ותפר בלי חיבור.

- [X] T040 [US8] בדיקה אדומה ב-`steel/tests/splice.test.ts`: SPL-S1…SPL-S5 (`plan.md` § T116)
- [X] T041 [US8] ב-`steel/src/model/types.ts`: `data-model.md` `SpliceInfo.status` (+`welded`) ו-`Connection.spliceRef`, ומילון `SPLICE_STATUS_HE`; מילוי `spliceRef` ב-`steel/src/geometry/connections.ts` ושמירתו כשמתכון מחליף חיבור (`steel/src/geometry/detail.ts`)
- [X] T042 [US8] ב-`steel/src/geometry/parts.ts` (`buildParts`): חיפוש `C.PS.` / `C.RS.` / `C.WS.` / `spliceRef`; חישוב `gap` לא משתנה
- [X] T043 [US8] תוכנית הגג ב-`steel/src/drawing/views.ts`: כל תפרי האגד העליון, סמל לפי סטטוס, מקרא מהסטטוסים הקיימים בלבד (`contracts/ui-messages.md`); תווית ב-`steel/src/ui/PropertiesPanel.tsx` מהמילון
- [X] T044 [US8] `npm run test:mod -- purlins drawing` ו-`npm run test:mod -- purlins --e2e`; commit

---

## Phase 9: US7 — הזזת תפר אוטומטי מאזור אסור עם התראה (ביקורת T117, P2)

**Goal**: תפר פסול מוזז למיקום החוקי הקרוב עם אזהרה "מ-X ל-Y"; אין מיקום — אזהרה בלי הזזה.

**Independent Test**: אלמנט ותמיכות סינתטיים שמכריחים תפר באזור אסור.

- [X] T045 [US7] ב-`steel/tests/autosplice.test.ts`: **לפני התיקון** לרשום את מיקומי התפרים החוקיים של 1.117.0 (ASP-Z5), ואז בדיקות אדומות ASP-Z1…ASP-Z6 (`plan.md` § T117)
- [X] T046 [US7] ב-`steel/src/geometry/autoSplice.ts`: סוג לכל אזור ב-`zoneList`; תחום חוקי `[s+500, min(s+stock+T, tMax−500)]` בלי האזורים; הנקודה החוקית הקרובה לנומינלית; `effectiveSplices` מחזיר `issues`; תפרים ידניים וקורה נושאת לא משתנים
- [X] T047 [US7] קוד `SPLICE_ZONE` (`data-model.md` `ValidationIssue`) ותווית ב-`steel/src/model/issues.ts`, הוספה ב-`steel/src/geometry/generate.ts`; שני הנוסחים מ-`contracts/ui-messages.md` (T117); לחיצה בוחרת את האלמנט
- [X] T048 [US7] `npm run test:mod -- purlins frame`; אם אורכי חלקים השתנו בבדיקה קיימת — לאמת שזה תפר שהיה פסול ולדווח; commit

---

## Phase 10: US12 — הודעת שחזור בכל דרכי המחיקה (ביקורת T119, P3)

**Goal**: כל מחיקת תוכן שניתנת לביטול מציגה הודעה עם `Ctrl+Z`.

**Independent Test**: מוחקים בכל דרך.

- [X] T049 [US12] בדיקה אדומה בקובץ חדש `steel/e2e/delete-toast.spec.ts`: טבלת דרכי המחיקה מ-`plan.md` § T119, וגם "בלי בחירה" ו"מהדורה נעולה" בלי הודעת "נמחק"; מיפוי ל-`ui` ב-`steel/tests/modules.mjs`
- [X] T050 [US12] `store.execDelete(cmd, label)` ב-`steel/src/store.ts` — הודעה רק אם המודל השתנה (`contracts/ui-messages.md` T119)
- [X] T051 [US12] להעביר דרך `execDelete` את כל הנקודות ב-`steel/src/ui/`: `App.tsx` (מקש, לוח פקודות, תפריט הקשר, סרגל), `StructurePanel.tsx`, `CladdingPanel.tsx`, `WingPanel.tsx`, `SectionEditor.tsx`, `FrameSection.tsx`, `SpliceEditor.tsx`, `RoofPanel.tsx`, `ConnWizard.tsx`, `DetailLibrary.tsx`, `TracePanel.tsx`, `TransferPanel.tsx`; להוסיף `data-testid` היכן שחסר (שורות ב-`plan.md` — לאמת ב-grep)
- [X] T052 [US12] `npm run test:mod -- ui` ו-`npx playwright test e2e/delete-toast.spec.ts`; commit

---

## Phase 11: US9 — התראה על כישלון כתיבה לקובץ (ביקורת T120, P2)

**Goal**: כל כשל כתיבה מוצג בבאנר קבוע עם "גבה עכשיו".

**Independent Test**: ידית מדומה שנכשלת.

- [X] T053 [US9] בדיקות אדומות: `steel/tests/filelink.test.ts` (`'ok' | 'failed' | 'none'`) ו-`steel/e2e/file-link.spec.ts` (`plan.md` § T120); מיפוי שניהם ל-`core` ב-`steel/tests/modules.mjs`
- [X] T054 [US9] ב-`steel/src/persist/fileLink.ts`: `writeLinked` מחזיר את שלושת הערכים; `linkToFile` מחזיר שם ותוצאה
- [X] T055 [US9] `linkError` ב-`steel/src/store.ts` (`data-model.md` `store.linkError`; תוצאה של כתיבה ישנה אינה דורסת חדשה) ובאנר ב-`steel/src/ui/App.tsx` (`contracts/ui-messages.md` T120); `needsBackup` לא משתנה
- [X] T056 [US9] `npm run test:mod -- core ui` ו-`npx playwright test e2e/file-link.spec.ts`; commit

---

## Phase 12: US11 — אזהרה לטרפז מעל 15° (ביקורת T121, P3)

**Goal**: אזהרה מעל 15° בשני הכיוונים.

**Independent Test**: 10°, 15°, 20°.

- [X] T057 [US11] בדיקה אדומה ב-`steel/tests/plan.test.ts`: 10° / 15° / 20° החוצה ופנימה, ומבנה בלי הסטה
- [X] T058 [US11] `PLAN_TAPER_ANGLE` (`data-model.md` `ValidationIssue`) ב-`steel/src/geometry/plan.ts` (`planMap`, ענף `taper`) עם סבולת עיגול, ותווית ב-`steel/src/model/issues.ts`; `PLAN_TAPER` לא משתנה
- [X] T059 [US11] `npm run test:mod -- frame`; commit

---

## Phase 13: US4 — דחיית אורך חומר גלם לא סביר (ביקורת T122, P1)

**Goal**: ערך מתחת ל-500 מ"מ נדחה; אין תקיעות.

**Independent Test**: הקלדה וטעינה של ערכים חריגים.

- [X] T060 [US4] בדיקות אדומות: `steel/tests/stocklength.test.ts` (STOCK-01…STOCK-04; **לא להריץ `generate` עם ערך זעיר לפני התיקון**) ו-`steel/e2e/stock-length.spec.ts`; מיפוי שניהם ל-`core` ב-`steel/tests/modules.mjs`
- [X] T061 [US4] `MIN_STOCK = 500` ו-`isValidStock` ב-`steel/src/model/validate.ts`; אכיפה ב-`setSettings` ב-`steel/src/commands/commands.ts` (`data-model.md` `settings.stockLength`, `settings.stockLengths`)
- [X] T062 [US4] ניקוי בטעינה ב-`steel/src/model/migrate.ts` לפני `assertProject`, לכל גרסה, עם `LoadNotice` `STOCK_LENGTH` (`data-model.md` `LoadNotice.code`); הבאנר הקיים מ-T015 ב-`steel/src/ui/App.tsx`
- [X] T063 [US4] `onInvalid` ב-`LenField` (`steel/src/ui/fields.tsx`), שימוש בשדה ב-`steel/src/ui/StructurePanel.tsx`, והחזרת הטקסט בשדה "אורכי מלאי" ב-`steel/src/ui/ProductionView.tsx` (`contracts/ui-messages.md` T122)
- [X] T064 [US4] `npm run test:mod -- core purlins` ו-`npx playwright test e2e/stock-length.spec.ts`; commit

---

## Phase 14: סיום הסבב

- [X] T065 `npm run test:smoke` ו-`npx tsc --noEmit` ב-`steel/`; כל כשל מתוקן (בלי לגעת בבדיקות כדי לעבור)
- [X] T066 לאמת את `steel/docs/code-map.md` ואת `steel/tests/modules.mjs` מול הקבצים החדשים, ולעבור על הבדיקות הידניות ב-`specs/002-audit-fixes/quickstart.md`
- [X] T067 גרסה 1.118.0 ב-`steel/src/ui/App.tsx` (`<small className="desk-only">`) ושורת סיכום ב-`steel/docs/user-guide.md`
- [X] T068 `npm run release`; העתקה ל-`out-1.29/KAYAN-STEEL-PRO-1.118.0.html`; `git add -f steel/release/KAYAN-STEEL-PRO.html`; commit + push; שליחת הקובץ למשתמש — **בלי push** (הוראת המשתמש)
- [X] T069 דוח קצר בטבלה: מה תוקן · איך נבדק (מודול/עשן, מספר בדיקות, **מה דולג ולמה**) · מה פתוח; כולל בדיקות שעודכנו ב-T016, שרטוטים מאושרים שיוצגו "השתנה מאז האישור", והממצאים ב-`plan.md` § "נצפה בקריאת הקוד". `npm run test:full` לא רץ בלי "הרצה מלאה"

---

## Dependencies & Execution Order

```text
Setup (T001–T002)
  └─ US5/T115 (T003–T009)   ← חוסם הכל
       └─ US1 (T111) → US2 (T112) → US3 (T113) → US10 (T114) → US6 (T118)
          → US8 (T116) → US7 (T117) → US12 (T119) → US9 (T120) → US11 (T121) → US4 (T122)
               └─ סיום הסבב (T065–T069)
```

הסדר הוא החלטת הבעלים; עובדים ברצף. תלויות אמיתיות:

- US2 משתמש ב-`steel/src/model/revision.ts` שנוצר ב-US1 (T011).
- US4 משתמש בתשתית הודעות הטעינה של US1 (T012, T015).
- US6 בא אחרי US10, ולכן הטקסט החדש חייב לעמוד ב-`textheight.test.ts`; גיליון החלק מסודר פעמיים.
- US4 אחרון אף שהוא P1: עד אליו ערך זעיר עדיין עלול לתקוע את התוכנה.

## Parallel Opportunities

מועטות, כי הסדר קבוע ורוב המשימות בתוך סיפור תלויות זו בזו:

- T005, T006, T007 — קבצי בדיקה נפרדים, אחרי T004.
- T038 — במקביל ל-T037, אחרי T036.

## Implementation Strategy

- **MVP**: Setup + US5 (בדיקות אמינות) + US1 (אין ריתוך שטח).
- **מסירה מצטברת**: commit אחרי כל סיפור, כל אחד ניתן לאימות לבדו; גרסה ו-release אחת בסוף (CLAUDE.md).
