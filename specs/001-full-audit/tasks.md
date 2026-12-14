---
description: "משימות ביקורת: אימות KAYAN STEEL PRO 1.117.0"
---

# Tasks: ביקורת KAYAN STEEL PRO 1.117.0 (`full-audit`)

**Input**: `specs/001-full-audit/` — [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/export-outputs.md](./contracts/export-outputs.md), [quickstart.md](./quickstart.md)

**Tests**: זו ביקורת. לא נכתבות בדיקות חדשות בקוד; כל `NT-xx` הוא **טיוטת מפרט בדיקה** בתוך `specs/001-full-audit/nt/`.

## כללי ברזל (חלים על כל משימה)

- כתיבה **רק** בתוך `specs/001-full-audit/`. אין לשנות קוד, בדיקות, `CLAUDE.md`, `steel/docs` או כל קובץ אחר. אין `npm install`, אין `release`, אין commit בלי בקשה.
- הרצת בדיקות כותבת ל-`steel/dist/` ול-`steel/e2e-results/` (מחוץ ל-`specs/`, ב-`.gitignore`). לכן היא מותנית באישור מפורש (T004).
- ריפו ציבורי: בלי מחירון דקל, נתוני לקוחות, קבצי ספק או נתיבי משתמש (`C:\Users\...`) בתוך קבצי הראיה.
- כישלון נרשם כממצא. אין לתקן.

## נוהל לפי סוג משימה

| סוג | מה עושים | מה רושמים |
|---|---|---|
| `RUN` | קוראים את גוף הבדיקה, מוודאים שיש assertion על הקריטריון עצמו, ומאתרים את תוצאתה ב-`specs/001-full-audit/runs/index.md` | `pass` / `fail` / `skipped` / `blocked`. בדיקה שחזרה מוקדם = `skipped`. assertion חסרה = הסטטוס לא משתנה, עם ציון מה חסר |
| `NT` | כותבים טיוטת מפרט: נתוני פתיחה סינתטיים, פעולות, assertions עם סטייה מספרית, קובץ בדיקה ומודול מוצעים ב-`steel/tests/modules.mjs` | `blocked` (ממתין לאישור כתיבת הבדיקה) + ממצא מקריאת קוד, אם יש. קריאת קוד אינה `pass` |
| `M` | מכינים דף בדיקה לפי [contracts](./contracts/export-outputs.md); מבצעים אם הכלים זמינים, אחרת הבעלים מבצע | `pass` / `fail` עם `env`, או `blocked` |
| `DEC` | מוסיפים ל-`specs/001-full-audit/decisions.md`: שאלה, חלופות, המלצה, מה חסום | תשובת הבעלים בלבד; אין להניח תשובה |

כל רשומה כוללת את השדות של `EvidenceRecord` מ-[data-model.md](./data-model.md). "שורה ב-plan" = הטבלה ב-[plan.md](./plan.md) תחת "תוכנית אימות לפי סיכון".

## Format: `[ID] [P?] [Story] Description`

- **[P]**: כותבת לקובץ נפרד ואינה תלויה במשימה שטרם הושלמה.
- **[USx]**: תרחיש המשתמש ב-[spec.md](./spec.md).


---

## Phase 1: Setup

- [ ] T001 ליצור `specs/001-full-audit/evidence/README.md` עם תבנית טבלה לפי `EvidenceRecord` (`ac, method, ref, version, commit, date, result, evidence, env, note`) וכללי המעברים מ-`specs/001-full-audit/data-model.md`
- [ ] T002 לתעד ב-`specs/001-full-audit/runs/baseline.md`: ‏commit (`git rev-parse HEAD`), גרסה מ-`steel/src/ui/App.tsx` (צפוי 1.117.0), ופלט `git status --porcelain` לפני כל הרצה
- [ ] T003 [P] לתעד ב-`specs/001-full-audit/runs/env.md` (קריאה בלבד, בלי התקנה): Node, ‏Chromium של Playwright, ‏`pdfinfo`, ‏`pdftotext`, ‏Python עם `ezdxf`/`openpyxl`, ופורט 4173 (שרת פתוח מ-worktree אחר ייבדק במקום הקוד הזה)

---

## Phase 2: Foundational — הרצת בסיס (חוסמת את כל משימות `RUN`)

**⚠️** בלי אישור ב-T004: משימות T005–T008 ומשימות `RUN` נרשמות `blocked`. משימות `NT`, ‏`DEC` וקריאת קוד ממשיכות כרגיל.

- [ ] T004 לבקש מהמשתמש אישור להרצה מלאה (כולל כתיבה ל-`steel/dist/` ו-`steel/e2e-results/`) ולרשום את התשובה ב-`specs/001-full-audit/decisions.md`
- [ ] T005 להריץ מתוך `steel/`, כל שלב בנפרד גם אם הקודם נכשל: `npm run typecheck`, ואז `npx vitest run --reporter=verbose`; לשמור פלט ל-`specs/001-full-audit/runs/vitest.log`
- [ ] T006 להריץ `npx vite build` ואז `npx playwright test --trace off --reporter=list` (כל קובצי `steel/e2e`, כולל אלה שאינם ממופים – F-07); לשמור ל-`specs/001-full-audit/runs/e2e.log`
- [ ] T007 לנקות נתיבי משתמש מהלוגים ב-`specs/001-full-audit/runs/`, ולכתוב `specs/001-full-audit/runs/index.md`: ספירת עברו/נכשלו/דולגו, ותוצאה לכל בדיקה ש-`specs/001-full-audit/plan.md` מפנה אליה
- [ ] T008 לתעד ב-`specs/001-full-audit/runs/skips.md` את כל הבדיקות שדילגו או חזרו מוקדם (לאמת F-03 ב-`steel/tests/drawings.test.ts`, ‏`steel/tests/export.test.ts`, ‏`steel/e2e/m4m5.spec.ts`) ואת התוצאה של `DRAW-01` ו-`TPLAN-PDF` (F-04); להשוות `git status --porcelain` ל-`runs/baseline.md`

---

## Phase 3: User Story 12 - תוצרי ייצור ומסחר (Priority: P1 🎯 MVP)

**Goal**: לאמת AC-FAB-02, 04, 06, 07, 08, 11, 12, 13.

**Independent Test**: להשוות BOM/הזמנה למודל, ולטעון NC1/DXF/IFC בתוכנות היעד.

- [ ] T009 [US12] לאמת F-02 בקריאת `steel/src/fab/` (‏`dstvZip`, ‏`partToNc1`) ובממשק: האם הערת `** SLOT` מגיעה לקובץ מיוצא כלשהו (AC-FAB-04) → `specs/001-full-audit/evidence/US12.md`
- [ ] T010 [P] [US12] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-02.md`: AC-FAB-04 — ייצוא מלא של מודל עם חריץ RHS, וחיפוש `SLOT` בכל קובץ שיוצא
- [ ] T011 [US12] `DEC` להוסיף את DEC-03 ל-`specs/001-full-audit/decisions.md`: חריצי RHS: שרטוט חלק מספיק, או נדרש קובץ/דוח למסגריה? (FAB-04)
- [ ] T012 [US12] `RUN` AC-FAB-02 (`steel/tests/order.test.ts` ORD-01), ‏FAB-11 (`steel/tests/erection.test.ts`, ‏`steel/e2e/v136.spec.ts` V136-01, ‏`steel/tests/v137.test.ts` סדר הקמה), ‏FAB-12 (`steel/tests/unify.test.ts`) → `specs/001-full-audit/evidence/US12.md`
- [ ] T013 [US12] `RUN` AC-FAB-07 (`steel/tests/cladding.test.ts` IFC-01, ‏`steel/e2e/sizing.spec.ts` CLAD-01), ‏FAB-13 (`steel/tests/sizing.test.ts` Q-01, ‏`cladding.test.ts` QC-01, ‏e2e QUOTE-01; לוודא שאין מחירון דקל בנתוני הבדיקה), ‏FAB-06 החלק האוטומטי (`dstv`, ‏`nesting`) → `specs/001-full-audit/evidence/US12.md`
- [ ] T014 [P] [US12] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-09.md`: AC-FAB-02 — "ארוך מהמלאי" מסומן בהזמנת החומר
- [ ] T015 [P] [US12] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-10.md`: AC-FAB-12 — אורך בורג מאוחד זהה בגיליון וב-BOM ואינו קצר מהנדרש
- [ ] T016 [P] [US12] `M` M-01 ב-`specs/001-full-audit/manual/M-01.md`: DSTV ו-DXF ניסטינג מול מכונה, סטייה ≤ 1 מ"מ (AC-FAB-06)
- [ ] T017 [P] [US12] `M` M-06 ב-`specs/001-full-audit/manual/M-06.md`: IFC4 בצופה: ספירה, יחידות, מיקום (AC-FAB-08)
- [ ] T018 [P] [US12] `M` M-04 ב-`specs/001-full-audit/manual/M-04.md`: XLSX/CSV ב-Excel: ‏RTL, עברית, סכום משקל (AC-FAB-01, משלים ל-F-03)
- [ ] T019 [US12] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US12.md`: רשומה אחת לפחות לכל קריטריון של US12 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 4: User Story 11 - שרטוטים: גיליונות, PDF, DXF (Priority: P1)

**Goal**: לאמת AC-DRW-06, 08, 09, 10 ואת החלקיות של DRW-07.

**Independent Test**: סט מלא ל-PDF ו-DXF, פתיחה בכלי חיצוני והדפסה.

- [ ] T020 [US11] `RUN` AC-DRW-06 (`steel/e2e/sizing.spec.ts` QUOTE-01, ‏`steel/e2e/m4m5.spec.ts` DRAW-01), ‏DRW-07/08 ה-round-trip ב-`steel/tests/drawings.test.ts`, ‏DRW-09 (`drawings.test.ts` A4, ‏`steel/tests/layout.test.ts`) → `specs/001-full-audit/evidence/US11.md`
- [ ] T021 [P] [US11] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-04.md`: AC-DRW-06 — מספר עמודי ה-PDF = מספר הגיליונות; אין עמוד ריק או חתוך
- [ ] T022 [P] [US11] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-11.md`: AC-DRW-09 — טקסט ≥ 2.5 מ"מ, עוביי ISO 128, שדות ISO 7200, מעבר ל-A3
- [ ] T023 [P] [US11] `M` M-02 ב-`specs/001-full-audit/manual/M-02.md`: DXF בתוכנת CAD חיצונית: mm, ‏3 מידות, שכבות, עברית (AC-DRW-08)
- [ ] T024 [P] [US11] `M` M-03 ב-`specs/001-full-audit/manual/M-03.md`: סט PDF מלא עמוד-עמוד (AC-DRW-06)
- [ ] T025 [P] [US11] `M` M-05 ב-`specs/001-full-audit/manual/M-05.md`: הדפסה A4 ו-A3 ב-100%, סטיית קנה מידה ≤ 1% (AC-DRW-10)
- [ ] T026 [US11] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US11.md`: רשומה אחת לפחות לכל קריטריון של US11 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 5: User Story 7 - מנוע החיבורים (Priority: P1)

**Goal**: לאמת AC-CON-04, 06, 07, 08.

**Independent Test**: לכל משפחה: בנייה, בדיקת `location` לכל בורג וריתוך, ואזהרת ריתוך בשטח.

- [ ] T027 [US7] לאמת F-01 בקריאה בלבד: `rafterStruts.ts` (‏`location:'site'`), לולאת `SITE_WELD` ב-`connections.ts` (כ-`:676`) והחרגת `CD_SITE_WELD` ב-`detail.ts` (כ-`:525`) תחת `steel/src/`; לרשום קובץ:שורה (AC-CON-08) → `specs/001-full-audit/evidence/US7.md`
- [ ] T028 [P] [US7] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-01.md`: AC-CON-08 — תמוכה בריתוך ישיר: כל ריתוך `site` שאינו בסיס מבוטן מייצר אזהרה
- [ ] T029 [US7] `DEC` להוסיף את DEC-01 ל-`specs/001-full-audit/decisions.md`: ריתוך ישיר לתמוכה בשטח: חריג מאושר, אזהרה, או ביטול הפרט?
- [ ] T030 [US7] `RUN` AC-CON-04 (`steel/e2e/cleat-types.spec.ts` CT-02, ‏`rafter-struts.spec.ts` RS-02, ‏`g9-recipe.spec.ts`), ‏CON-06 (`steel/tests/bolt-washer.test.ts` WASH-01), ‏CON-07 (`steel/tests/connections.test.ts`), ‏CON-08 (`steel/tests/rafterstruts.test.ts` RS-5) → `specs/001-full-audit/evidence/US7.md`
- [ ] T031 [P] [US7] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-05.md`: AC-CON-07 — לכל `weld` ו-`bolt` בכל המשפחות יש `location`, והוא מופיע בגיליון
- [ ] T032 [P] [US7] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-20.md`: AC-CON-04 — כל תיבת "בנה ממתכון" כבויה כברירת מחדל והפיכה
- [ ] T033 [US7] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US7.md`: רשומה אחת לפחות לכל קריטריון של US7 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 6: User Story 10 - חיבורי המשך וחלקי ייצור (Priority: P1)

**Goal**: לאמת AC-SPL-02, 03, 05, 08.

**Independent Test**: מבנה ארוך מ-12 מ': אורכי חלקים, מיקום תפרים וסימונים.

- [ ] T034 [US10] לאמת F-05 בקריאה: `views.ts` (כ-`:482`) מול `parts.ts` (כ-`:52-54`) תחת `steel/src/`; לרשום קובץ:שורה (AC-SPL-05) → `specs/001-full-audit/evidence/US10.md`
- [ ] T035 [P] [US10] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-03.md`: AC-SPL-05 — סטטוס התפר זהה במודל, בהודעה ובשרטוט
- [ ] T036 [US10] `DEC` להוסיף את DEC-02 ל-`specs/001-full-audit/decisions.md`: תפר עם פלטות: "דורש תכנון" או "מוברג"?
- [ ] T037 [US10] `RUN` AC-SPL-02 (`steel/tests/v137.test.ts` "1.39.1", ‏`autosplice.test.ts`), ‏SPL-03 (`splice.test.ts`, ‏`purlins.test.ts`), ‏SPL-05 (`splice`, ‏`autosplice`), ‏SPL-08 (`v137.test.ts` "סבולת מספור") → `specs/001-full-audit/evidence/US10.md`
- [ ] T038 [P] [US10] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-06.md`: AC-SPL-03 — בכל התבניות: אין תפר על תושבת, ראש עמוד או משולש רכס; ≥ 500 מ"מ מקצה
- [ ] T039 [P] [US10] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-07.md`: AC-SPL-08 — חלקים שונים בחורים או בחריצים אינם מתאחדים בסבולת
- [ ] T040 [US10] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US10.md`: רשומה אחת לפחות לכל קריטריון של US10 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 7: User Story 3 - מסגרות, עמודים וקורות (Priority: P1)

**Goal**: לאמת AC-FRM-05, 06, 08, 09, 10, 11.

**Independent Test**: החלפת חתך בשלושת ההיקפים; אורכים, התנגשויות ו-BOM.

- [ ] T041 [US3] `RUN` AC-FRM-05 (`steel/tests/v137.test.ts` "1.38.2", ‏`detail.test.ts` MX-02, ‏`generate.test.ts` "ראש העמוד חתוך"), ‏FRM-08 (`orphan.test.ts` DEL-01/02, ‏`steel/e2e/restore.spec.ts`), ‏FRM-10 (`catalog.test.ts`, ‏`e2e/catalog.spec.ts`), ‏FRM-06 (`e2e/v137.spec.ts` V138-01/V139-01, ‏`audit.test.ts`), ‏FRM-09 (`e2e/m1.spec.ts` "עריכה") → `specs/001-full-audit/evidence/US3.md`
- [ ] T042 [P] [US3] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-08.md`: AC-FRM-06 — לכל חלק: ייחוס ± רכיבים = אורך BOM בסטייה ≤ 0.5 מ"מ
- [ ] T043 [P] [US3] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-23.md`: AC-FRM-09 — ‏Move/Copy/Rotate/Mirror: קואורדינטות, חורים וסימון; Mirror לא סימטרי מקבל סימון שונה
- [ ] T044 [P] [US3] `M` M-07 ב-`specs/001-full-audit/manual/M-07.md`: חתכים מול טבלת יצרן (מהבעלים, נשמרת מחוץ לריפו): מידות זהות, ‏A ומשקל ≤ 2%; להריץ-לאמת גם `steel/tests/builtin.test.ts` ו-SIM-00 (AC-FRM-11)
- [ ] T045 [US3] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US3.md`: רשומה אחת לפחות לכל קריטריון של US3 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 8: User Story 5 - חיזוקים (Priority: P1)

**Goal**: לאמת AC-BRC-02, 09, 10.

**Independent Test**: הוספת כל סוג, שינוי מידה קובעת, 0 התנגשויות.

- [ ] T046 [US5] `RUN` AC-BRC-02 (`steel/tests/kneegrid.test.ts` KB-U1/U2, ‏`transfer.test.ts` KB-SIDE, ‏`steel/e2e/knee-sides.spec.ts`), ‏BRC-09 (`newshapes.test.ts` מכפל, ‏`reinf.test.ts`, ‏`e2e/ux.spec.ts` BR-02), ‏BRC-10 (`v137.test.ts` "1.37") → `specs/001-full-audit/evidence/US5.md`
- [ ] T047 [US5] `DEC` להוסיף את DEC-04 ל-`specs/001-full-audit/decisions.md`: אישור מתכנן לפרט חלוקת מפתח > 9 מ', ואישור `WELD_GAP_MAX = 2` (BRC-10, ‏CON-02)
- [ ] T048 [US5] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US5.md`: רשומה אחת לפחות לכל קריטריון של US5 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 9: User Story 4 - גג, פטות, חיפוי ומזחלות (Priority: P1)

**Goal**: לאמת AC-ROOF-03 עד 09.

**Independent Test**: פריסה אוטומטית וידנית, החלפת תושבת, בדיקת כמויות.

- [ ] T049 [US4] `RUN` AC-ROOF-03 (`steel/tests/connections.test.ts` CLEAT-03, ‏`steel/e2e/m3.spec.ts`; לוודא שגם האזהרה נטענת), ‏ROOF-04 (`detail.test.ts` PU-01, ‏`purlins.test.ts`, ‏`e2e/ux.spec.ts` PURL-FIX), ‏ROOF-05 (`detail.test.ts` PU-02) → `specs/001-full-audit/evidence/US4.md`
- [ ] T050 [US4] `RUN` AC-ROOF-06 (`extras141.test.ts` SR/FB, ‏`e2e/v141.spec.ts` V141-01), ‏ROOF-07 (`cladding.test.ts` CL-01/02/04), ‏ROOF-08 (CL-03), ‏ROOF-09 (`detail.test.ts` GU-01, ‏`rodx.test.ts`, ‏`e2e/v129.spec.ts` V130-01) → `specs/001-full-audit/evidence/US4.md`
- [ ] T051 [P] [US4] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-16.md`: AC-ROOF-06 — דילוג עם הודעה במיקום מתנגש; מוטות Ø8–16
- [ ] T052 [P] [US4] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-17.md`: AC-ROOF-08 — ערך מחושב ידנית לכל שורת כמות, כולל ברגים ומרזבים
- [ ] T053 [US4] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US4.md`: רשומה אחת לפחות לכל קריטריון של US4 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 10: User Story 9 - התנגשויות ותקינות (Priority: P1)

**Goal**: לאמת AC-VAL-03 עד 07.

**Independent Test**: הזרקת תקלה ידועה ובדיקה שהיא מדווחת עם הפעולה הנדרשת.

- [ ] T054 [US9] `RUN` AC-VAL-03 (`steel/tests/portal.test.ts` PB-SHS), ‏VAL-04 (`issues.test.ts`, ‏`purlins.test.ts`, ‏`steel/e2e/usability.spec.ts` USE-05, ‏`ux.spec.ts` PURL-FIX), ‏VAL-05 (`ux154.spec.ts` UX154-02), ‏VAL-07 (`sizing.test.ts` SZ-01..03, ‏e2e SIZE-01; כולל "לא תכן סטטי"), ‏VAL-06 (`audit`, ‏`cad-oracle`, ‏`sim-all`, ‏`catalog50`) → `specs/001-full-audit/evidence/US9.md`
- [ ] T055 [P] [US9] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-13.md`: AC-VAL-06 — הזרקת חדירה, בורג מחוץ לחומר וריתוך באוויר; 100% מדווחים (אינה הוכחה כללית)
- [ ] T056 [P] [US9] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-14.md`: AC-VAL-04 — לכל קוד עם "תיקון": הממצא נעלם ואין ממצא חדש
- [ ] T057 [P] [US9] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-15.md`: AC-VAL-05 — לחיצה על שורה בוחרת את האלמנט
- [ ] T058 [US9] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US9.md`: רשומה אחת לפחות לכל קריטריון של US9 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 11: User Story 13 - שמירה, טעינה ומהדורות (Priority: P1)

**Goal**: לאמת AC-SAV-03, 06, 07, 08, 09.

**Independent Test**: ייצוא, מחיקת נתוני דפדפן, ייבוא והשוואה.

- [ ] T059 [US13] `RUN` AC-SAV-03 (`steel/e2e/truss-node.spec.ts` TNODE-E2), ‏SAV-09 (`wizard-sheet.spec.ts` PS-01; לוודא סימון השורה ששונתה) → `specs/001-full-audit/evidence/US13.md`
- [ ] T060 [P] [US13] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-28.md`: AC-SAV-06 — שינוי בזמן שמירה מושהית נשאר "לא שמור"
- [ ] T061 [P] [US13] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-29.md`: AC-SAV-08 — ‏`steel/release/KAYAN-STEEL-PRO.html` הקיים (בלי build): 0 בקשות רשת מ-`file://`
- [ ] T062 [P] [US13] `M` M-08 ב-`specs/001-full-audit/manual/M-08.md`: Chrome אמיתי: שמירה לתיקייה, 3 שינויים, טעינה זהה, תזכורת גיבוי (AC-SAV-07)
- [ ] T063 [P] [US13] `M` M-09 ב-`specs/001-full-audit/manual/M-09.md`: לחיצה כפולה על קובץ ה-release בלי רשת (AC-SAV-08)
- [ ] T064 [US13] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US13.md`: רשומה אחת לפחות לכל קריטריון של US13 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 12: User Story 1 - הקמת פרויקט ורשת צירים (Priority: P1)

**Goal**: לאמת AC-SET-02, 07, 08, 09, 11, 12, 14.

**Independent Test**: שינוי מידה וחזרה נותנים מודל זהה.

- [ ] T065 [US1] `RUN` AC-SET-07 (`steel/tests/section.test.ts` "מידות גג", ‏`steel/e2e/usability.spec.ts` USE-06/06b), ‏SET-08 (`e2e/v137.spec.ts` V138-01), ‏SET-09 (`detail.test.ts` LB-01), ‏SET-11 (`section.test.ts` SEC-LBL, ‏`e2e/v141.spec.ts`), ‏SET-12 (`plan.test.ts`, ‏`e2e/v129.spec.ts` V129-04) → `specs/001-full-audit/evidence/US1.md`
- [ ] T066 [US1] `RUN` AC-SET-02 (`e2e/wizard-sheet.spec.ts` WZ-01), ‏SET-14 (`connparams.test.ts` CPAR-02, ‏`trussnode.test.ts` TNODE-04) → `specs/001-full-audit/evidence/US1.md`
- [ ] T067 [P] [US1] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-32.md`: AC-SET-02 — ספירה ומשקל בתקציר = המודל שנוצר
- [ ] T068 [P] [US1] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-24.md`: AC-SET-08 — ארבעת מפלסי הייחוס: תצוגה וקליטה, מודל זהה
- [ ] T069 [P] [US1] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-25.md`: AC-SET-09 — תחתית עמוד משפיעה גם על קושרות, פטות קיר, חיפוי ותוכנית עיגון
- [ ] T070 [P] [US1] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-26.md`: AC-SET-12 — מקבילית/טרפז ואזהרה מעל 15°
- [ ] T071 [P] [US1] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-27.md`: AC-SET-14 — ‏20 תמורות של עריכות מבנה; חתימה זהה
- [ ] T072 [US1] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US1.md`: רשומה אחת לפחות לכל קריטריון של US1 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 13: User Story 2 - תבניות מבנה ואשפים (Priority: P1)

**Goal**: לאמת AC-TPL-03, 06, 08.

**Independent Test**: יצירת כל 15 התבניות מהממשק.

- [ ] T073 [US2] `RUN` AC-TPL-03 (`steel/e2e/sim-ui.spec.ts`, ‏`sim-gable.spec.ts`; לספור בפועל את התבניות ולאשר F-06), ‏TPL-06 (`ux158.spec.ts` ST-02), ‏TPL-08 (`ux157.spec.ts` WZ-02; לוודא את מספר האלמנטים בהדגשה) → `specs/001-full-audit/evidence/US2.md`
- [ ] T074 [P] [US2] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-12.md`: AC-TPL-03 — ‏`monitor`, ‏`barn`, ‏`lean-to` מהאשף
- [ ] T075 [US2] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US2.md`: רשומה אחת לפחות לכל קריטריון של US2 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 14: User Story 14 - ביטול ושחזור (Priority: P1)

**Goal**: לאמת AC-UND-03, 04.

**Independent Test**: עשר פעולות, ביטול מלא ושחזור מלא.

- [ ] T076 [US14] `RUN` AC-UND-03 (`steel/e2e/m1.spec.ts` "עריכה", ‏`steel/tests/history-tx.test.ts`) → `specs/001-full-audit/evidence/US14.md`
- [ ] T077 [P] [US14] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-30.md`: AC-UND-03 — ‏10 פעולות שונות, undo/redo מלא, חתימה זהה בכל צעד
- [ ] T078 [P] [US14] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-31.md`: AC-UND-04 — אחרי מחיקה מופיעה הודעה עם Ctrl+Z
- [ ] T079 [US14] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US14.md`: רשומה אחת לפחות לכל קריטריון של US14 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 15: User Story 8 - אשף חיבורים, סטודיו וספרייה (Priority: P2)

**Goal**: לאמת AC-LIB-04, 08, 13.

**Independent Test**: יצירה → בדיקות → החלה → שמירה וטעינה.

- [ ] T080 [US8] `RUN` AC-LIB-04 (`steel/tests/plateplate.test.ts` FIT-01/02, ‏`conn-review.test.ts`), ‏LIB-08 (`steel/e2e/detail-studio.spec.ts` DS-02; לוודא חסימת החלה), ‏LIB-13 (`cleat-types.spec.ts` ET-01) → `specs/001-full-audit/evidence/US8.md`
- [ ] T081 [P] [US8] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-21.md`: AC-LIB-04 — כל `lib-*` בכל אתר מוצע: 0 שגיאות, או שאינו מוצע
- [ ] T082 [P] [US8] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-22.md`: AC-LIB-08 — פרט עם שגיאה: כפתור ההחלה מושבת
- [ ] T083 [P] [US8] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-33.md`: AC-LIB-13 — שכפול ועריכה: מזהה חדש, המקור ללא שינוי
- [ ] T084 [P] [US8] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-38.md`: EC-03 — פרט מותאם ואז הוספת מסגרת; לתעד את ההתנהגות בפועל
- [ ] T085 [US8] `DEC` להוסיף את DEC-06 ל-`specs/001-full-audit/decisions.md`: האם מסגרת חדשה אמורה לקבל את הפרט המותאם? (EC-03)
- [ ] T086 [US8] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US8.md`: רשומה אחת לפחות לכל קריטריון של US8 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 16: User Story 6 - דילול עמודים, מסבכים, כנף (Priority: P2)

**Goal**: לאמת AC-SPC-02 עד 05.

**Independent Test**: ביטול שני עמודים רצופים → מסבך → גיליון.

- [ ] T087 [US6] `RUN` AC-SPC-02 (`steel/e2e/truss.spec.ts` TR-02, ‏`steel/tests/sim-regress.test.ts` SR-3, ‏`e2e/v137.spec.ts` V137-02), ‏SPC-03 (`transfer.test.ts` TB-U4, ‏`e2e/transfer.spec.ts` TB-01; לוודא חתימה זהה אחרי החזרה), ‏SPC-04 (`transfer.test.ts` TB-U1..U3, ‏`truss.test.ts` TR-U5), ‏SPC-05 (TR-U4, ‏TB-KNEE) → `specs/001-full-audit/evidence/US6.md`
- [ ] T088 [P] [US6] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-18.md`: AC-SPC-02 — תרחיש שלם בממשק, 0 שגיאות
- [ ] T089 [P] [US6] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-19.md`: AC-SPC-05 — ניצול ושקיעה מול חישוב ידני ≤ 1%, ‏L/300
- [ ] T090 [US6] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US6.md`: רשומה אחת לפחות לכל קריטריון של US6 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 17: User Story 15 - ביצועים (Priority: P2)

**Goal**: לאמת AC-PRF-02, 04, 05.

**Independent Test**: מדידה על מחשב מתועד.

- [ ] T091 [US15] `RUN` AC-PRF-02 (`steel/tests/perf.test.ts` – 10k בלבד), ‏PRF-05 (`steel/e2e/perf.spec.ts`, ‏`truss-node.spec.ts` TNODE-E3 – אבחון בלבד) → `specs/001-full-audit/evidence/US15.md`
- [ ] T092 [P] [US15] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-35.md`: AC-PRF-02 — ‏30,000 אלמנטים, מדידה עם מפרט מחשב
- [ ] T093 [P] [US15] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-36.md`: AC-PRF-04 — מעל 6,000 ברגים: מוסתרים עם הודעה, ונשארים ב-BOM
- [ ] T094 [P] [US15] `M` PRF-05 ב-`specs/001-full-audit/manual/PRF-05.md`: זמני זום, בחירה וסיבוב במודל עמוס על מחשב אמיתי
- [ ] T095 [US15] `DEC` להוסיף את DEC-05 ל-`specs/001-full-audit/decisions.md`: ספי ביצועים מחייבים ומחשב ייחוס
- [ ] T096 [US15] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US15.md`: רשומה אחת לפחות לכל קריטריון של US15 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 18: User Story 17 - ניווט, תצוגה ודרישות רוחביות (Priority: P2)

**Goal**: לאמת AC-UI-03, 04, 05, 07.

**Independent Test**: סריקת טקסט בממשק ובריפו.

- [ ] T097 [US17] `RUN` AC-UI-03 (`steel/e2e/ux.spec.ts` UX-03, ‏`ux149.spec.ts` UX149-02), ‏UI-04 (`v166.spec.ts` DIM-01, ‏`usability.spec.ts` USE-07) → `specs/001-full-audit/evidence/US17.md`
- [ ] T098 [P] [US17] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-34.md`: AC-UI-05 — סריקת טקסט גלוי במסכים ובגיליונות, עם רשימת חריגים
- [ ] T099 [P] [US17] `M` UI-04 ב-`specs/001-full-audit/manual/UI-04.md`: קריאות מידות תלת-ממד מכל זווית (מעבר ידני)
- [ ] T100 [P] [US17] `M` M-10 ב-`specs/001-full-audit/manual/M-10.md`: עברית ו-RTL: מסכים, הודעות, הדפסות (AC-UI-05)
- [ ] T101 [P] [US17] `M` M-11 ב-`specs/001-full-audit/manual/M-11.md`: סריקה לקריאה בלבד של קבצים, היסטוריית git ו-release; 0 שמות/כתובות/מחירים. לרשום מיקום בלבד, בלי להעתיק את הנתון (AC-UI-07)
- [ ] T102 [US17] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US17.md`: רשומה אחת לפחות לכל קריטריון של US17 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 19: User Story 16 - טלפון ומסך צר (Priority: P3)

**Goal**: לאמת AC-MOB-04.

**Independent Test**: Android ו-iOS אמיתיים: מודל → רכיב → שרטוטים → ייצור.

- [ ] T103 [P] [US16] `M` M-12 ב-`specs/001-full-audit/manual/M-12.md`: טלפון אמיתי: בחירה, סיבוב, שרטוטים, ייצור בלי גלישה (AC-MOB-04); `steel/e2e/mobile.spec.ts` MOB-01/02 הוא headless ואינו מחליף
- [ ] T104 [US16] לאגד את תוצאות `nt/`, ‏`manual/` והמשימות שלעיל ב-`specs/001-full-audit/evidence/US16.md`: רשומה אחת לפחות לכל קריטריון של US16 ברשימת ה-Goal, וסטטוס חדש לכל אחד

---

## Phase 20: Polish & Cross-Cutting

- [ ] T105 [P] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-37.md`: ‏EC-01 — ‏0/שלילי/ריק בכל שדה שמשפיע על ייצור: נדחה, המודל ללא שינוי, אין `NaN`
- [ ] T106 [P] `NT` טיוטה ב-`specs/001-full-audit/nt/NT-39.md`: ‏EC-04 — מספור מחדש אחרי ליטים נותן "ליט חסר"/"לא תואם", לא שיוך שגוי
- [ ] T107 `RUN` ‏EC-01 (`steel/e2e/conn-params.spec.ts`, ‏`truss-node.spec.ts` E1/E4), ‏EC-02 (`steel/tests/kneesolve.test.ts` KS-03, ‏`e2e/ux157.spec.ts` WZ-04), ‏EC-04 (`traceability.test.ts` TRACE-04) → `specs/001-full-audit/evidence/edge-cases.md`
- [ ] T108 לאחד את `specs/001-full-audit/evidence/*.md` ל-`specs/001-full-audit/evidence.md`: ‏76 פריטים (51 `CODE`, ‏21 `NOT-VERIFIED`, ‏4 מקרי קצה); לוודא בסקריפט קריאה שאף מזהה לא חסר
- [ ] T109 לכתוב `specs/001-full-audit/report.md`: טבלת קריטריון · סטטוס קודם · סטטוס חדש · ראיה; ממצאים (כולל F-01..F-07: אושר/הופרך); החלטות פתוחות; טיוטות `NT` שמחכות לאישור; עמידה ב-`SC-002`..`SC-007`
- [ ] T110 לוודא שאין שינוי מחוץ ל-`specs/001-full-audit/` (`git status --porcelain` מול `specs/001-full-audit/runs/baseline.md`) ושאין בקבצי הביקורת נתיבי משתמש או נתונים רגישים; לרשום ב-`specs/001-full-audit/report.md`

---

## Dependencies & Execution Order

- **Phase 1** → **Phase 2** → תרחישים → **Polish**.
- T004 (אישור) חוסם את T005–T008. ‏T008 חוסם את כל משימות ה-`RUN`. משימות `NT`, ‏`DEC`, ‏`M` וקריאת קוד תלויות רק ב-Phase 1.
- `M-03` ו-`M-04` משתמשות בקובצי הפלט מ-`steel/e2e-results/files/`, ולכן אחרי T006.
- התרחישים אינם תלויים זה בזה: לכל אחד קובץ ראיות נפרד. הסדר P1 → P2 → P3, ובתוך P1 לפי סיכון לתוצר: US12, US11, US7, US10, US3, US5, US4, US9, US13, US1, US2, US14.
- בתוך תרחיש: קריאת קוד → `DEC` → `RUN` → `NT`/`M` → איגוד (המשימה האחרונה).
- `DEC` שלא נענתה אינה חוסמת את הביקורת: הקריטריון נרשם "ממתין להחלטה".

## Parallel Opportunities

משימות `[P]` (טיוטות `NT` ודפי `M`) כותבות לקבצים נפרדים. תרחישים שונים יכולים לרוץ במקביל; משימות `DEC` כולן כותבות ל-`decisions.md` ולכן טוריות.

| תרחיש | דוגמה להרצה במקביל |
|---|---|
| US12 | T010, T014, T015, T016, T017, T018 |
| US11 | T021, T022, T023, T024, T025 |
| US7 | T028, T031, T032 |
| US10 | T035, T038, T039 |
| US3 | T042, T043, T044 |
| US5 | טורי בתוך התרחיש; במקביל לתרחישים אחרים |
| US4 | T051, T052 |
| US9 | T055, T056, T057 |
| US13 | T060, T061, T062, T063 |
| US1 | T067, T068, T069, T070, T071 |
| US2 | טורי בתוך התרחיש; במקביל לתרחישים אחרים |
| US14 | T077, T078 |
| US8 | T081, T082, T083, T084 |
| US6 | T088, T089 |
| US15 | T092, T093, T094 |
| US17 | T098, T099, T100, T101 |
| US16 | טורי בתוך התרחיש; במקביל לתרחישים אחרים |

## Implementation Strategy

1. **MVP**: ‏Phase 1, ‏Phase 2 ו-US12 (תוצרים למכונה). לעצור ולדווח.
2. **שער מסירה לשטח** (`SC-006`): US11, US7, US10 ו-`M-01`..`M-07`.
3. שאר P1, ואז P2, ‏P3 ו-Polish.
4. כתיבת בדיקות `NT` בקוד ותיקון ממצאים אינם חלק מהמשימות האלה; הם דורשים בקשה מפורשת.

## Phase 21: Convergence

פערים שנמצאו בקריאת קוד בלבד (גרסה 1.117.0, בלי הרצה). כל משימה היא **תיקון קוד**, ולכן חורגת מ"כללי ברזל" של הביקורת: **אין לבצע אותה בלי בקשה מפורשת** (עיקרון III). לפני כל תיקון נכתבת בדיקה שמוכיחה את הפער. נתיבים יחסית ל-`steel/`.

- [ ] T111 להוציא אזהרת `SITE_WELD` גם לריתוך שטח של תמוכה בין קורות בפרט `weld` (`src/geometry/rafterStruts.ts:109`; הלולאה ב-`src/geometry/connections.ts:676` רצה לפני שהתמוכות נבנות, ו-`src/geometry/detail.ts:525` מחריג מתכון מובנה), או לתעד חריג מאושר לפי DEC-01, per AC-CON-07 / AC-CON-08 (contradicts)
- [ ] T112 לחסום ביטול (`Ctrl+Z`) של אישור מהדורה: `History.undo` ב-`src/commands/history.ts:29` אינו בודק נעילה, ולכן ביטול אחרי `approveRevision` פותח את המהדורה המאושרת ומוחק את רשומת האישור בלי מהדורה חדשה, per AC-SAV-05 / US13/AC2 (contradicts)
- [ ] T113 להציג אזהרות מוסתרות בדוח ההתאמה לחיבורים: `src/geometry/generate.ts:356` מוציא אותן מ-`issues`, ולכן `src/fab/connReport.ts` כותב "אין ממצאים בבדיקות הגיאומטריה" לחיבור שאזהרתו הוסתרה, per FR-008 / Constitution IV (contradicts)
- [ ] T114 להביא את כל הטקסט בגיליונות ל-2.5 מ"מ לפחות (גבהים 1.5–2.4 ב-`src/drawing/part.ts`, `truss.ts`, `unit.ts`, `views.ts`, `sheet.ts`, למשל מידות ב-`part.ts:337`), או לעדכן את ההתחייבות ב-`docs/user-guide.md:45`, per AC-DRW-09 (contradicts)
- [ ] T115 לתקן את הבדיקות שעוברות בלי לבדוק כשהכלי חסר: `PY` קשיח ו-`return` מוקדם ב-`tests/drawings.test.ts:185`, ‏`tests/export.test.ts:31`, ‏`e2e/m4m5.spec.ts:38`, ו-`pdfinfo` ב-`tests/drawings.test.ts:171`; לקרוא את נתיב הכלי מהסביבה ולסמן דילוג גלוי, per AC-DRW-07 / AC-FAB-01 / Constitution V (partial)
- [ ] T116 להתאים את סטטוס תפרי ההמשך למה שנבנה: `src/drawing/views.ts:482` מדפיס "× חיבור המשך – דורש תכנון" ללא תנאי, ו-`src/geometry/parts.ts:52` מזהה רק `C.PS`, כך שתפרי קורה (`C.RS`) ותפרי פטה על "תושבת תפר" מסומנים `requires-design`; לפי DEC-02, per AC-SPL-05 (contradicts)
- [ ] T117 לבדוק מחדש אזורים אסורים בתפר אוטומטי ולהוציא אזהרה מפורשת כשאין מקום: `src/geometry/autoSplice.ts:78` משאיר תפר בתוך אזור אסור, ו-`:80` מזיז ל-`tMax - 500` בלי בדיקת אזורים, per AC-SPL-03 (partial)
- [ ] T118 להעביר את נתוני החריץ למסגריה גם בקובץ מיוצא, או לתקן את הקריטריון לשרטוט חלק בלבד: `dstvZip` ב-`src/fab/dstv.ts:63` מייצא פלטות בלבד, ושורות `** SLOT` שייכות לפרופילים; לפי DEC-03, per AC-FAB-04 (partial)
- [ ] T119 להציג הודעת שחזור בכל דרכי המחיקה: כיום רק מקש `Delete` (`src/ui/App.tsx:186`) מציג אותה, ולא לוח הפקודות, תפריט ההקשר וכפתור הסרגל (`App.tsx:253`, `:319`, `:437`), per AC-UND-04 (partial)
- [ ] T120 להתריע כשהשמירה לקובץ המקושר נכשלת או אין הרשאה: `writeLinked` ב-`src/persist/fileLink.ts:31` מחזיר `false` בשקט, `saveNow` מתעלם, ו-`needsBackup` מחזיר `false` כל עוד יש ידית, per AC-SAV-07 (partial)
- [ ] T121 להוסיף אזהרה גם לתוכנית טרפז מעל 15°: `PLAN_SKEW` ב-`src/geometry/plan.ts:29` קיים רק למקבילית, per AC-SET-12 (partial)
- [ ] T122 לדחות אורך חומר גלם לא סביר (`src/commands/commands.ts:100` מקבל כל ערך חיובי); ערך קטן מ-10 מ"מ במצב `equal` נותן צעד שלילי ב-`src/geometry/autoSplice.ts:69` וכנראה לולאה אינסופית בשורות קשירה (לא הורץ), per EC-01 (partial)
