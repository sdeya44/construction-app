/**
 * מפת מודולים לבדיקות — אילו קבצי מקור שייכים לכל מודול ואילו בדיקות מכסות אותו.
 * משמשת את `npm run test:mod` (scripts/test-mod.mjs).
 *
 * src   — תחיליות נתיב (יחסית ל-steel/) של קבצי המודול
 * tests — קבצי vitest; מחרוזת = כל הקובץ, { file, t } = רק בדיקות ששמן מכיל t
 * e2e   — בדיקות דפדפן שרלוונטיות (רצות רק עם --e2e)
 *
 * כלל: כל קובץ בדיקה חייב להופיע לפחות במודול אחד או ב-HEAVY (בדיקת MOD-01 אוכפת זאת).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** בדיקות שלבי פלטפורמת המחברים (`tests/stage-*.test.ts`) — נאספות אוטומטית */
const STAGE_TESTS = fs.readdirSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '.')).filter((f) => /^stage-.*\.test\.ts$/.test(f)).map((f) => `tests/${f}`);

/** בדיקות כבדות — רק בהרצה מלאה (npm run test:full) */
export const HEAVY = ['tests/sim-all.test.ts', 'tests/catalog50.test.ts', 'tests/perf.test.ts', 'tests/audit.test.ts', 'tests/cad-oracle.test.ts'];

/** בדיקת עשן — בסוף כל סבב */
export const SMOKE = ['tests/smoke.test.ts', 'tests/modules.test.ts'];

const cad = (t) => ({ file: 'tests/cad-oracle.test.ts', t });

export const MODULES = {
  frame: {
    title: 'מסגרות, צירים, חתך, גבהים, תוכנית',
    src: ['src/geometry/generate.ts', 'src/geometry/frame.ts', 'src/geometry/plan.ts', 'src/geometry/solid.ts', 'src/geometry/parts.ts', 'src/geometry/audit.ts', 'src/geometry/clash.ts', 'src/geometry/lengthWhy.ts', 'src/model/section.ts', 'src/model/defaults.ts', 'src/model/validate.ts', 'src/model/types.ts'],
    tests: ['tests/sim-mono-full.test.ts', 'tests/qa-resize.test.ts', 'tests/generate.test.ts', 'tests/section.test.ts', 'tests/framesection.test.ts', 'tests/plan.test.ts', 'tests/steep.test.ts', 'tests/v137.test.ts', 'tests/newshapes.test.ts', 'tests/cope.test.ts', 'tests/stiffener.test.ts'],
    e2e: ['e2e/m1.spec.ts', 'e2e/wizard-sheet.spec.ts'],
  },
  purlins: {
    title: 'פטות, תושבות, חיבורי המשך',
    src: ['src/geometry/purlins.ts', 'src/geometry/autoSplice.ts', 'src/geometry/spliceRecipes.ts'],
    tests: ['tests/purlins.test.ts', 'tests/cleat-compare.test.ts', 'tests/splice-compare.test.ts', 'tests/beamsplice-compare.test.ts', { file: 'tests/cad-oracle.test.ts', t: 'CAD-07' }, 'tests/splice.test.ts', 'tests/autosplice.test.ts', 'tests/steep.test.ts', cad('· beam-splice'), cad('· purlin-')],
    e2e: ['e2e/m2.spec.ts', 'e2e/m3.spec.ts', 'e2e/cleat-types.spec.ts', 'e2e/g9-recipe.spec.ts'],
  },
  bracing: {
    title: 'קושרות גג וקיר, אגד B, סבכה, חיזוק רכס',
    src: ['src/geometry/bracing.ts', 'src/geometry/hbrace.ts', 'src/geometry/portal.ts', 'src/geometry/crossRecipes.ts'],
    tests: ['tests/bracing.test.ts', 'tests/cross-compare.test.ts', 'tests/rodx.test.ts', 'tests/roofx136.test.ts', 'tests/reinf.test.ts', 'tests/portal.test.ts', 'tests/portal-geometry.test.ts', 'tests/elemscope.test.ts', 'tests/roofbrace-depth.test.ts', 'tests/sim-regress.test.ts', cad('· brace')],
    e2e: ['e2e/v129.spec.ts', 'e2e/sim-gable.spec.ts'],
  },
  knee: {
    title: 'אלכסוני עמוד-קורה ומכפלים',
    src: ['src/geometry/knee.ts', 'src/geometry/kneeSolve.ts', 'src/geometry/haunch.ts', 'src/geometry/finJoint.ts', 'src/geometry/convRecipes.ts'],
    tests: ['tests/kneegrid.test.ts', 'tests/kneesolve.test.ts', 'tests/kneefin-compare.test.ts', 'tests/slot.test.ts', { file: 'tests/cad-oracle.test.ts', t: 'CAD-04' }, { file: 'tests/newshapes.test.ts', t: 'מכפל' }, cad('· knee')],
    e2e: ['e2e/knee-sides.spec.ts', 'e2e/ux156.spec.ts'],
  },
  connections: {
    title: 'חיבורים: בסיס, ראש עמוד, רכס, פרטים מותאמים, אשף חיבורים',
    src: ['src/geometry/connections.ts', 'src/geometry/detail.ts', 'src/geometry/midSite.ts', 'src/geometry/detailLibrary.ts', 'src/geometry/templateFromParts.ts', 'src/geometry/data/', 'src/ui/DetailLibrary.tsx', 'src/ui/ConnTypePicker.tsx', 'src/ui/DetailStudio.tsx', 'src/geometry/eavePlate.ts', 'src/model/connRegistry.ts', 'src/ui/wizard/DetailParams.tsx', 'src/ui/ConnWizard.tsx', 'src/ui/studioNav.ts', 'src/ui/connFavs.ts', 'src/fab/connReport.ts'],
    tests: ['tests/studiocut.test.ts', 'tests/connquantities.test.ts', 'tests/connsheet.test.ts', 'tests/conncheck.test.ts', 'tests/studiopick5.test.ts', 'tests/weldcontact.test.ts', 'tests/weldseam.test.ts', 'tests/studio5-accept.test.ts', 'tests/slotcut.test.ts', 'tests/connections.test.ts', 'tests/uhost-compare.test.ts', 'tests/connwizard.test.ts', 'tests/resolveassign.test.ts', 'tests/connfavs.test.ts', 'tests/connreport.test.ts', 'tests/conn-review.test.ts', 'tests/detail.test.ts', 'tests/owner.test.ts', 'tests/studioContract.test.ts', 'tests/refplanes.test.ts', 'tests/plateplate.test.ts', 'tests/chamfer.test.ts', 'tests/mates.test.ts', 'tests/templatefromparts.test.ts', 'tests/studiofix.test.ts', 'tests/constraints.test.ts', 'tests/extras141.test.ts', 'tests/connlib.test.ts', 'tests/connadv.test.ts', 'tests/connsweep.test.ts', 'tests/detailparams.test.ts', 'tests/connperf.test.ts', 'tests/base-compare.test.ts', 'tests/g9-wizard.test.ts', 'tests/side-compare.test.ts', 'tests/eave-compare.test.ts', 'tests/bolt-washer.test.ts', 'tests/portal-compare.test.ts', 'tests/lock-compare.test.ts', { file: 'tests/cad-oracle.test.ts', t: 'CAD-11' }, { file: 'tests/cad-oracle.test.ts', t: 'CAD-12' }, { file: 'tests/cad-oracle.test.ts', t: 'CAD-13' }, { file: 'tests/cad-oracle.test.ts', t: 'CAD-10' }, { file: 'tests/cad-oracle.test.ts', t: 'CAD-09' }, { file: 'tests/cad-oracle.test.ts', t: 'CAD-08' }, { file: 'tests/cad-oracle.test.ts', t: 'CAD-03' }, cad('· base'), cad('· eave'), cad('· ridge'), { file: 'tests/cad-oracle.test.ts', t: 'CAD-02' }, 'tests/studio30.test.ts', 'tests/studio40.test.ts', 'tests/studio21.test.ts', 'tests/studio2.test.ts', 'tests/localEdge.test.ts'],
    e2e: ['e2e/detail-params.spec.ts', 'e2e/connwizard.spec.ts', 'e2e/conn-arch.spec.ts', 'e2e/conn-favs.spec.ts', 'e2e/conn-report.spec.ts', 'e2e/conn-review.spec.ts', 'e2e/detail-studio.spec.ts', 'e2e/studio-s3-s8.spec.ts', 'e2e/studio-canvas.spec.ts', 'e2e/studio-mates.spec.ts', 'e2e/studio5.spec.ts', 'e2e/studio5b.spec.ts', 'e2e/studio5-accept.spec.ts', 'e2e/studio-seam.spec.ts', 'e2e/studio6.spec.ts', 'e2e/studio6-matrix.spec.ts', 'e2e/make-template.spec.ts', 'e2e/chamfer.spec.ts', 'e2e/plate-wizard.spec.ts', 'e2e/v134.spec.ts', 'e2e/v167.spec.ts', 'e2e/library-names.spec.ts', 'e2e/conn-params.spec.ts'],
  },
  connector: {
    title: 'פלטפורמת מחברים: ליבת טיפוסים, מתאמים ושלבים חיצוניים (docs/connector-platform.md)',
    src: ['src/connector/'],
    tests: ['tests/connector-kernel.test.ts', 'tests/connector-intake.test.ts', 'tests/connector-wiring.test.ts', 'tests/connector-wiring2.test.ts', ...STAGE_TESTS],
    e2e: [],
  },
  wing: {
    title: 'סככת L (כנף) וכיסאות',
    src: ['src/geometry/wing.ts'],
    tests: [{ file: 'tests/detail.test.ts', t: 'כנף' }, cad('· rafter-side'), { file: 'tests/cad-oracle.test.ts', t: 'כיסא כנף' }],
    e2e: [],
  },
  transfer: {
    title: 'דילול עמודים — קורה נושאת',
    src: ['src/geometry/transfer.ts'],
    tests: ['tests/transfer.test.ts', cad('· tb-')],
    e2e: ['e2e/transfer.spec.ts'],
  },
  truss: {
    title: 'מסבכים ונעילה',
    src: ['src/geometry/truss.ts', 'src/geometry/lockTruss.ts'],
    tests: ['tests/truss.test.ts', 'tests/nodecheeks.test.ts', 'tests/trusschord.test.ts', 'tests/trussnode.test.ts', 'tests/connparams.test.ts', 'tests/locktruss.test.ts', cad('· truss'), { file: 'tests/cad-oracle.test.ts', t: 'מסבך גג רב-מפתחי' }],
    e2e: ['e2e/truss.spec.ts', 'e2e/truss-node.spec.ts'],
  },
  struts: {
    title: 'תמוכות בין הקורות',
    src: ['src/geometry/rafterStruts.ts'],
    tests: ['tests/rafterstruts.test.ts', 'tests/strutmigrate.test.ts', 'tests/strutfin-compare.test.ts', 'tests/slot.test.ts', { file: 'tests/cad-oracle.test.ts', t: 'CAD-05' }, { file: 'tests/cad-oracle.test.ts', t: 'CAD-06' }],
    e2e: ['e2e/rafter-struts.spec.ts'],
  },
  cladding: {
    title: 'חיפוי, מרזבים, תוספות גג',
    src: ['src/geometry/cladding.ts', 'src/geometry/gutter.ts', 'src/geometry/roofExtras.ts'],
    tests: ['tests/cladding.test.ts'],
    e2e: [],
  },
  fab: {
    title: 'ייצור: מספור, כמויות, DSTV, IFC, ניסטינג, הזמנה, האחדה, הרכבה, הצעת מחיר',
    src: ['src/fab/', 'src/model/sizing.ts'],
    tests: ['tests/fab.test.ts', 'tests/f5-defects.test.ts', 'tests/dstv.test.ts', 'tests/nc1gate.test.ts', 'tests/nesting.test.ts', 'tests/traceability.test.ts', 'tests/known-answer-portal.test.ts', 'tests/export.test.ts', 'tests/order.test.ts', 'tests/unify.test.ts', 'tests/erection.test.ts', 'tests/sizing.test.ts', 'tests/tools.test.ts'],
    e2e: ['e2e/m4m5.spec.ts', 'e2e/v136.spec.ts', 'e2e/sizing.spec.ts', 'e2e/nesting.spec.ts', 'e2e/traceability.spec.ts'],
  },
  drawing: {
    title: 'שרטוטים: גיליונות, חלק, מכלול, PDF/DXF/SVG',
    src: ['src/drawing/'],
    tests: ['tests/drawings.test.ts', 'tests/layout.test.ts', 'tests/unit.test.ts', 'tests/trussplan.test.ts', 'tests/tools.test.ts', 'tests/textheight.test.ts'],
    e2e: ['e2e/m4m5.spec.ts', 'e2e/schematics.spec.ts', 'e2e/v135.spec.ts'],
  },
  profiles: {
    title: 'ספריית חתכים וקטלוג',
    src: ['src/profiles/'],
    tests: ['tests/profiles.test.ts', 'tests/builtin.test.ts', 'tests/catalog.test.ts'],
    e2e: ['e2e/catalog.spec.ts'],
  },
  core: {
    title: 'ליבה: פקודות, היסטוריה, שמירה, יחידות, הודעות',
    src: ['src/core/', 'src/commands/', 'src/store.ts', 'src/persist/', 'src/model/migrate.ts', 'src/model/revision.ts', 'src/model/issues.ts'],
    tests: ['tests/units.test.ts', 'tests/strutmigrate.test.ts', 'tests/history-tx.test.ts', 'tests/issues.test.ts', 'tests/orphan.test.ts', 'tests/stocklength.test.ts', 'tests/filelink.test.ts'],
    e2e: ['e2e/restore.spec.ts', 'e2e/stock-length.spec.ts', 'e2e/file-link.spec.ts'],
  },
  view: {
    title: 'תלת-ממד ותמונות',
    src: ['src/view/', 'src/ui/LiveView3D.tsx', 'src/ui/RealPic.tsx', 'src/ui/LayersMenu.tsx'],
    tests: ['tests/realview.test.ts'],
    e2e: ['e2e/v166.spec.ts'],
  },
  ui: {
    title: 'ממשק: אשפים, שלבים, פאנלים',
    src: ['src/ui/'],
    tests: ['tests/steps.test.ts', 'tests/lockeddims.test.ts', 'tests/framesection.test.ts'],
    e2e: ['e2e/ux158.spec.ts', 'e2e/ux157.spec.ts', 'e2e/delete-toast.spec.ts'],
  },
  cad: {
    title: 'ביקורת CAD (OpenCascade)',
    src: ['src/cad/'],
    tests: [{ file: 'tests/cad-oracle.test.ts', t: 'CAD-02' }, cad('^CAD-01 דו-שיפועי ·')],
    e2e: [],
  },
};
