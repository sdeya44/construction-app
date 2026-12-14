# מדריך הרצה לאימות

המטרה: להפיק ראיות ל-[plan.md](./plan.md). הפקודות כאן **לא הורצו** בזמן התכנון.

## תנאים מוקדמים

- `cd steel`; התלויות כבר מותקנות (אין להריץ `npm install`).
- פורט 4173 פנוי. `playwright.config.ts` מגדיר `reuseExistingServer: true`, ולכן שרת פתוח מ-worktree אחר ייבדק במקום הקוד הזה.
- `pdfinfo` ב-`PATH` — בלעדיו `DRAW-01` ו-`TPLAN-PDF` צפויים להיכשל (F-04). ההתקנה דורשת אישור.
- ההרצות כותבות ל-`steel/dist/` ול-`steel/e2e-results/` (שניהם ב-`.gitignore`). אין כתיבה לקוד.

## שלב 0 — הרצה מלאה (רק לבקשתך)

```bash
npm run test:full
```

צפוי: typecheck, ‏vitest, ‏build ו-Playwright בלי כישלונות. לרשום את מספר העוברות, הנכשלות, המדולגות, ואת F-03.

## הרצה ממוקדת לפי סיכון

```bash
# R1
npm run test:mod -- fab drawing connections purlins
# R2
npm run test:mod -- frame bracing knee transfer truss cladding struts
# R3
npm run test:mod -- core
```

בדיקה בודדת:

```bash
npx vitest run tests/v137.test.ts -t "1.39.1"
```

דפדפן (נדרש build לפני):

```bash
npx vite build
npx playwright test --trace off e2e/truss-node.spec.ts -g "TNODE-E2"
```

קובצי e2e שאינם ממופים למודול, ויש להריץ בשמם:

```bash
npx playwright test --trace off e2e/sim-ui.spec.ts e2e/sim-regress.spec.ts e2e/elem-scope.spec.ts e2e/scope.spec.ts e2e/usability.spec.ts e2e/ux.spec.ts e2e/ux149.spec.ts e2e/ux154.spec.ts e2e/v137.spec.ts e2e/v141.spec.ts e2e/ux155.spec.ts e2e/journey.spec.ts e2e/perf.spec.ts e2e/mobile.spec.ts
```

## בדיקות ידניות

לפי [contracts/export-outputs.md](./contracts/export-outputs.md). קובצי פלט מהבדיקות: `steel/e2e-results/files/` ו-`steel/e2e-results/evidence/`.

## רישום

שורה לכל קריטריון ב-`specs/001-full-audit/evidence.md` לפי [data-model.md](./data-model.md).

## סיום

- לכל 76 הפריטים יש רשומה.
- 0 קריטריוני R1 בסטטוס `CODE` / `NOT-VERIFIED` / `FAILED` לפני מסירה לשטח (`SC-006`).
