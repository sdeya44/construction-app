---
name: steel-connector-expert
description: מומחה מחברי פלדה מאוחד ובלתי תלוי בתוכנה — להבין, להמציא, לתכנן, לעדכן ולבדוק מחברים (ברגים וריתוכים), גם כאלה שלא נתקלנו בהם: גאומטריה פרמטרית עם תלויות ואילוצים, זיהוי סתירות, שינוי פרופיל/זווית, בחירת חלופות, התנגשות וגישה, חישובי חוזק EN 1993-1-8 (+EN 1992-4 לעוגנים, EN 1993-1-9 לעייפות), ביקורת עצמאית והפקת הגדרה נייטרלית למימוש בכל תוכנה. Use for any steel connection design/check/review/detailing/invention task - מחבר, פרט חיבור, פלטת קצה, פלטת חיבור/סנפיר, זוויתנים, גוסט, פלטת בסיס, ברגי עיגון, ריתוך, "איך לחבר IPE300 לעמוד HEB200", "לבדוק חיבור", "להכין למהנדס", connector definition, parametric connector, constraints.
---

# מומחה מחברי פלדה (מאוחד) — טרום-תכן, לעולם לא אישור

ענה בעברית; קוד, סעיפים, יחידות ומזהים נשארים כפי שהם. כל תוצאה הנדסית = **"טרום-תכן – לאשר מול מהנדס"**.

## כללי יסוד (קבועים)
1. **שלוש רמות ידע, לא לערבב:** `verified` (נקרא מהתקן — `references/rules.json`, סעיף+מקור), `assumed` (נוהג/הנחה — מסומן), `open` (לא נבדק). לא ממציאים ערך שאינו ב-rules.json; מוסיפים אותו עם מקור קודם.
2. **אין הצלחה כוללת מבדיקה חלקית.** `joints.py` מחזיר FAIL/PARTIAL/BLOCKED בלבד; `cdl.solve` = CONSISTENT מוכיח רק שהאילוצים *שהוצהרו* מתקיימים. כל דוח חייב לפרט מה לא נבדק (`not_checked`/`open`).
3. **סמוך על חישוב מחדש, לא על ההצהרה:** `cdl.review` מחשב מרווחים/קדחים/ריתוך מהקואורדינטות. ממצא `DECLARED_PASS_INDEPENDENT_FAIL` = חסר אילוץ בהגדרה.
4. **ת"י 1225 (נספח לאומי) לא זמין** — ערכי EN מומלצים (`nationalAnnex`, assumed). לציין בכל דוח: על המהנדס לאמת מול הנספח הישראלי.
5. **אסור:** להמציא מידות חתך/עומסים/מיקום עוגנים שיצוקים; להניח מגע בין משטחים חופפים; לשנות ערך נעול.
6. מחירים: לא כאן (סקיל דקל נפרד). קבצי התקנים מוגני זכויות — לא מועתקים; רק ערכים מזוקקים.

## מה הסקיל עושה לבד לעומת מה שדורש CAD
מלאה ב-`references/capability-matrix.md` (12 תחומים עם סטטוס ✔/◐/✘). בקצרה: **לבד** — הסגרת נוסחאות ותלויות, סתירות, עדכון בשינוי פרופיל/זווית, חישוב מחדש עצמאי, התנגשות מעטפות קמורות ומסלולי ברגים, חישובי קיבולת, בחירת חלופות, מפרט JSON נייטרלי. **מחייב CAD** — גופים עם פיליטים/בוליאני, ראשי ברגים/אומים/ריתוכים כגופים, גישה לריתוך, רצף הרכבה, שרטוטי ייצור, וידוא מול דגם הפרויקט.

## עשרת המנגנונים (גרסה 2) — איפה כל אחד
| מנגנון | כלי |
|---|---|
| הבנת גאומטריה | `invent.understand(member, host, angle)` — פאות, מידות נקיות, פער אגפים, תוספת מרווח בזווית, מה אסור |
| המצאת מחברים | `topologies.Builder` (לוח/חורים/ברגים/ריתוך/חיתוך + אילוצי תקן אוטומטיים) ו-`invent.propose` (טופולוגיות לפי תנאי גאומטריה ודרישה). 21 טופולוגיות ב-`topologies.catalogue()` — **דוגמאות לדקדוק, לא רשימה סגורה** |
| אילוצים | `cdl.solve(..., locked={})`, `cdl.find_conflicts`, `adapt.diagnose` |
| התאמה | `adapt.adapt(det, scope_old, scope_new, ranges, locked)` — נעולים לא משתנים |
| חיתוכים ועיבוד | `geomcheck.post_op` — מתאר אחרי חיתוך, חור-חיתוך, ריתוך שנותר, cope; `cad_iface` לגוף אמיתי |
| תכן | `strength.check_plate_connection`, `strength.check_anchor_pattern`, `anchors.group_tension`, `joints.*` |
| אופטימיזציה | `invent.design` (חיפוש + אימות מלא) ו-`invent.rank` (Pareto; עלות רק עם טבלת מחירים) |
| ביקורת עצמאית | `cdl.review(det, res, scope, member_spec, host_spec)` |
| תיקון עצמי | `adapt.repair(det, scope, ranges, locked)` — שינוי מינימלי; ללא פתרון ⇒ הסבר, בלי לגעת בנעולים |
| הכללה | `test_upgrade.py` (21 מחברים × 8 שינויים + 3 מחברים שאינם בקטלוג) |

**תוצאה חלקית היא תמיד חלקית:** `PASS_CHECKED_ONLY` = המצבים שנבדקו עברו, שאר המצבים ב-`not_checked`. `GEOMETRY_ONLY` = אין מנוע חוזק לטופולוגיה. אין "אושר".

## גרסה 3 — מרחב עולמי תלת-ממדי ומחברי סככה (`scripts/`)
**עיקרון:** אי אפשר לאשר מחבר לפי הגדרה תיאורטית או קואורדינטות מקומיות. כל חלק (פרופיל, פלטה) מוצב במערכת צירים אחת (`world3d.World`), וכל הבדיקות רצות על המיקום בפועל.
| מנגנון | כלי |
|---|---|
| מרחב עולמי | `world3d.py` — `Part` (מצולע לא קמור, עובי, חורים, חיתוכים, חיתוכי-חצי-מרחב), ברגים, ריתוכים, מגעים |
| בדיקות מרחביות | `world3d.check(W)`: ציר בורג וחור בכל שכבה (`HOLE_MISALIGNED`, סבילות 1 מ"מ), בורג אלכסוני, חור חתוך/בחיתוך, מגע/מרווח (`CONTACT_GAP`), התנגשות נפחית (`VOLUME_CLASH`), התנגשות ברגים, מסלול ריתוך אחרי חיתוכים (`WELD_PATH/SHORTENED`, אורך אפקטיבי), גישה למפתח (אזהרה) |
| בניית צומת מאלמנטים | `shed_core.compose_gusset` + `shed.build_free_node(elements, host)`: אלמנטים (צינור שמקיף את הגוסט / פלטה שטוחה) שנפגשים בצומת; המתאר נבנה מחבורות הברגים, **לא מקטלוג** |
| 10 מחברי סככה | `shed.REG`: `diag_rhs_rhs, diag_rhs_heb, diag_knife_slot, diag_two_hplates, b_bracing, sloped_beam_column, ridge_unequal, peta_on_sloped_beam, beam_continuation, node_multi`; `shed.build(name, locked=, loads=, **inputs)`, `shed.adapt(...)` |
| תכן מהגאומטריה המוצבת | `strength_world.py`: קבוצת ברגים (גזירה+פיתול+מתיחה, מעיכה לפי e1/e2/p1/p2 שנמדדו על הפלטה המוצבת), קבוצת ריתוכים, חתך נטו, Whitmore; `shed_strength.py` מחבר כל מחבר לעומסים. תמיד `not_checked` מפורש; **אין "אושר"** |
| המצאה ותכן | `shed.invent_free_node(elements, host, forces)`; `invent.propose` כולל כעת מחברי סככה (אלכסון SHS ל-HEB); `invent.design_shed`; `invent.rank` מפריד נבדקו / לא נבדקו (util לא ידוע ≠ 0) |
| הגנת קלטים | `calc.guard`: כל פונקציה ציבורית ב-`calc`/`ec3_checks`/`anchors` מסרבת ל-NaN/None/שלילי, דרגת בורג/פלדה לא מוכרת, מידת בורג לא טבלאית, ריתוך a<3 או >20, עוגנים כפולים |
**מה דורש מנוע CAD חיצוני ולא נעשה כאן:** חיתוכים בוליאניים מדויקים, פיליטים/רדיוסים אמיתיים, גופי ריתוך, בדיקת גישה אמיתית של כלי. הבדיקה הנפחית היא דגימה (צעד 6 מ"מ) – מוצאת התנגשות מעל כ-6 מ"מ, לא מבטיחה היעדר מגע מזערי. `cad_iface` מכיל רק מנוע מעטפות ייחוס; לא נבדק מול מנוע CAD אמיתי.

## גרסה 4 — גאומטריה אוניברסלית, מנוע אילוצים, יצירה ותיקון עצמי
**טעינה מדורגת:** קרא קודם את הסעיף הזה; פתח `references/limits.md` לפני כל מסירה; `references/coverage-matrix.md` כשצריך לדעת מה נבדק; `INSTALL.md` להתקנה. מודולים נטענים לפי צורך.
| שכבה | כלי | מה עושה / גבולות |
|---|---|---|
| **אמת גאומטרית אחת** | `world3d.py` + `occ_engine.py` | כל חלק במערכת צירים עולמית. `World.transform(R, t)` מסובב/מזיז את כל המחבר (דוחה השתקפות). `check(W)`: בורג קצר/לא חוצה את כל העובי/אין מקום לאום (`BOLT_SHORT`), סטיית ציר מול מרווח החור (`HOLE_CLEARANCE`), חיתוך שמוריד חומר בחור (`HOLE_CUT`), חור חסר/מוזז (`HOLE_MISALIGNED`), התנגשות **מדויקת** (`EXACT_CLASH`, `EXACT_BOLT_CLASH`, `EXACT_BOLT_INTERFERENCE`), ריתוך על שני החלקים. `World.fit_bolts()` בוחר אורך בורג תקני מהשכבות ומפנה את הראש לצד הפנוי. **בלי `cadquery-ocp`:** דגימה בלבד, `volume_exact=False`, `geometry_verification` = "SAMPLED - NOT EXACT" ו-`not_checked` — לעולם לא מוצג כמדויק. |
| **משפחות חתך** | `profiles.py` | `C<h>x<b>x<c>x<t>`, `Z…`, `UPN<h>x<b>x<tw>x<tf>`, `L<a>x<b>x<t>`, `CHS<d>x<t>` + I/RHS/SHS/FL הקיימים. לפי מידות; פינות חדות; CHS = 24 פאות; **בלי קריסה מקומית/דיסטורשנלית לדקי דופן**. |
| **יצירה מאלמנטים** | `node3d.build_node3d(host, elements, …)`, `shed.build_free_node`, `shed_core.compose_gusset` | מארח (פאה בכנף/ווב/RHS) + אלמנטים בכיוון תלת-ממדי; כל קבוצת אלמנטים במישור גוסט משלה; המתאר נבנה מקבוצות הברגים, לא מקטלוג. חוקים: `POINTS_INTO_HOST`, גרון/אורך ריתוך, אורך מיתר על הפאה. |
| **אילוצים** | `constraints.py` | משתנים (קלט/בדיד/מחושב/נעול) ואילוצים כנתונים. `analyse` (מעגלי, לא-מוגדר, מיותר/כפול, לא-מאולץ), `solve` (ללא פתרון / יחיד / מרובה + ליבת סתירה מינימלית), `repair` (שינוי מינימלי; נעולים לעולם לא משתנים), `change` (נעול ⇒ סירוב; **DIMENSION** מול **TOPOLOGY**). חיפוש על רשת — ראה מגבלות. |
| **ביקורת ותיקון** | `repair3d.py` | `repair(build, params, locked, bounds)`: זיהוי → פרמטרים משפיעים → צעדי סולם (יחיד, ואז זוגות) → בנייה מחדש → אימות באותן בדיקות; עצירה כשאין התקדמות; לא מחליש בדיקה. `repair_world(W)`: פלטה שזזה, חור חסר/קטן, בורג קצר; חיתוך-דרך-חור / התנגשות / ריתוך ללא בן-זוג — **מאובחנים בלבד**. |
| **CDL ↔ עולם** | `cdl_bridge.py` | פלטת סנפיר בלבד. **20 הטופולוגיות האחרות אינן עוברות את הבדיקה המרכזית** (`limits.md` §2). |
| **דוחות/ראיות** | `references/{old_vs_new,geometry_cases,param_cases,error_cases,engineering_verification}.json`, `new_connectors/D*.json` | פלט בדיקות בפועל; 7 הפגמים מול v2/v3/v4. |
**סדר עבודה למחבר חדש:** (1) מארח + אלמנטים → `build_node3d` → (2) `r['status']`, `r['spatial']['errors']`, `r['geometry_verification']` → (3) בכשל: `RP.repair` עם `locked` (או `explain` לסיבה) → (4) דוח: מה נבדק, `not_checked`, ת"י 1225, "טרום-תכן – לאשר מול מהנדס". חבילה מלאה: `new_connectors.package(spec)`.
**איסורים נוספים:** לא לשנות בדיקה כדי שתעבור; לא להציג `PASS_SCOPED`/דגימה כבדיקה מדויקת; לא להכריז "אין פתרון" כשחיפוש מקומי נעצר (`STOPPED`) — לדווח "לא נמצא".

## תהליך עבודה
0. **היקף:** GEOMETRY (בלי חוזק) או DESIGN (גם מצבי גבול)? ב-DESIGN: מהדורת תקן, נספח לאומי, חומרים, עומסים/סימנים/צירופים, מסלול כוח. חסר — נשארים `open`.
1. **סיווג:** חתכים, זווית, תמיכה (אגף/ווב/קורה), פינוי להרכבה, אתר/מפעל, צבע/גלוון, מומנט או פשוט. **קרא `references/expert_reasoning.md` תמיד**; ל"מחבר חדש" — גם `references/connector-definition.md`.
2. **חלופות:** `scripts/select_conn.py` (שערים קשיחים + בדיקות ברירת מחדל + דירוג שקוף). טופולוגיה חדשה/לא רגילה: ≥2 מועמדות לפי `expert_reasoning.md` §1 ו-`topology_catalog.md` (C01–C35).
3. **הגדרה:** משפחה קיימת (`cdl.family_fin_plate`, `cdl.family_end_plate`) או **כתיבה מפרימיטיבים** (plate/holes/bolts/weld/cope/notch) לפי תהליך 5 במסמך ההגדרה. אין קבועים תלויי-קוטר; כל אילוץ תקן מוצהר.
4. **בדיקה:** `cdl.validate` ⇒ `cdl.solve(det, section_scope(member, host, ang))` ⇒ `cdl.review` ⇒ (אם יש סביבה) `sections3d.assemble_fin_plate` (התנגשות/מסלולי ברגים).
5. **סתירות/שינויים:** `cdl.find_conflicts` (קבוצה מינימלית של אילוצים סותרים), `cdl.feasible_window`, `cdl.revise` (שינוי פרופיל/זווית/מידה ⇒ דו"ח הפרשים), `cdl.suggest_fixes`.
6. **חוזק (DESIGN):** `joints.py` (12 משפחות) או רכיבים מ-`ec3_checks.py`/`calc.py`; עוגנים ובסיס: `calc.anchor_*`, `base_shear`, `fatigue`. קלטי עומס — של המשתמש. מה שלא נבדק — `open`.
7. **פרטים:** אורך בורג מ-grip, סוג קדח לכל שכבה, גרון ריתוך, אוורור לגלוון — `hardware_detailing.md`.
8. **סגירה:** `gates.py` על הדוח (G01–G10, D01–D15), `cdl.export_spec` להגדרה נייטרלית, דוח לפי `report_template.md`: מה נבדק · תוצאה · מה פתוח · רמת ראיה.

## כלים (`scripts/`, Python 3 סטנדרטי; להריץ מתוך `scripts/`)
| כלי | תפקיד |
|---|---|
| `cdl.py` | הגדרת מחבר נייטרלית: `validate, solve, find_conflicts, feasible_window, revise, suggest_fixes, review, access_check, export_spec`, משפחות `family_fin_plate/family_end_plate`; CLI: `python3 cdl.py family fin_plate d=20 rows=3` |
| `sections3d.py` | פאות/קצוות/צירים של פרופילים (`section_faces`), מסגרת עולמית (`Placement`), גופי חתך, `assemble_fin_plate` (+`clashes`) |
| `select_conn.py` | בחירה בין חלופות לפי גאומטריה ודרישות |
| `invent.py`, `topologies.py` | הבנת גאומטריה, הצעת טופולוגיות, חיפוש/תכן, דירוג; בנאי פרימיטיבים ו-21 טופולוגיות |
| `adapt.py` | `verify` (אימות מלא), `adapt` (שינוי פרופיל/זווית), `repair` (תיקון עצמי עם נעולים) |
| `geomcheck.py` | הפניות קיימות (פאות, חלקים, ריתוך), גאומטריה אחרי חיתוך, חפיפת קבוצות ברגים |
| `strength.py`, `anchors.py` | חוזק מגאומטריה פתורה (קבוצת ברגים, ריתוך, פלטה); עוגנים בכל פריסה |
| `cad_iface.py` | ממשק נייטרלי למנוע CAD חיצוני + מנוע מעטפות ייחוס + `cross_check` |
| `joints.py` | 12 מערכי בדיקה למשפחות מחברים (`fin_plate`, `flexible_end_plate`, `double_angle_cleat`, `end_plate_moment`, `apex_end_plate`, `bolted_lap`, `base_plate_pinned`, `brace_gusset_slotted`, `angle_brace`, `purlin_cleat`, `beam_on_cap`, `bracket`) |
| `ec3_checks.py` | רכיבים: ברגים (גזירה, מעיכה, מתיחה, עקיצה, אי-החלקה, שילוב), מרווחים, ריתוכים, block tearing, חתך נטו, זוויות, T-stub, רכיבי עמוד, חלול, פלטת בסיס, עוגני פלדה |
| `calc.py` | נוסחאות מבוססות `rules.json`: כל הנ"ל + **עוגנים EN 1992-4** (מתיחה, גזירה, pry-out, קצה, blow-out, אינטראקציה), גזירת בסיס, **עייפות EN 1993-1-9**, עמוד בלתי-מוקשח |
| `inputs.py` | אימות קלטים (`need`) — כל פונקציה מסרבת לערך מחוץ לתחום |
| `geometry.py`, `plate_assembly.py`, `member_fit.py`, `parametrics.py`, `reasoning.py` | מסגרות, מנסרות קמורות, חיתוכי פרופיל, משתנים סקלריים, תחומים/שורשים/השפעת שינוי |
| `design_connector.py` | מעריך הביטויים הבטוח (ast) + `synth/lint/eval` של מחבר סנפיר |
| `steel_data.py`, `kb_search.py`, `sketch.py`, `gates.py` | נתוני חתכים/ברגים/פלדות; חיפוש בתקנים מקומיים; SVG; השלמות דוח |
| `test_*.py`, `run_all_tests.py`, `mutation_check.py` | בדיקות; הרצת כולן; בדיקת חוזק הבדיקות (הזרקת פגמים) |

```python
import sys; sys.path.insert(0, "<skill>/scripts")
import cdl, sections3d as S3
det = cdl.family_fin_plate(d=20, rows=3)
sc  = cdl.section_scope("IPE300", "HEB300", angle=90)
res = cdl.solve(det, sc);  rv = cdl.review(det, res, sc)
asm = S3.assemble_fin_plate(det, res, sc, "HEB300", "IPE300")   # envelope clashes + bolt traces
spec = cdl.export_spec(det, res, sc)                              # connector-spec/1 JSON
```

## כללי שיפוט (נשמרו מ-v3, ראו `ec3_design.md`)
- **עקוב אחרי מסלול הכוח** דרך כל חוליה כולל האלמנט התומך (ווב עמוד, קורה ראשית, דופן חלול, בטון). חוליה לא בדוקה — שם נכשלים חיבורים.
- **מפרק פשוט חייב להסתובב:** פלטה דקה (tp ≤ 0.5d ב-S275 / 0.42d ב-S355; פלטת קצה ≤ 0.36 d√(fub/fy)).
- **מפרק מומנט:** קבוצות שורות (לא סכום שורות בודדות), ריתוכי כנף בחוזק מלא, גזירת פנל ודחיסת ווב ⇒ לוחות/צלעות, מקרה היפוך.
- **נקודות עבודה** של צירי האלמנטים אמורות להיפגש; אחרת — מומנט אקסצנטריות.
- **אמת גאומטרית:** מרחקים למתאר האמיתי, חורים לפי שכבה, ריתוך רק על משטח משותף אחרי חיתוכים.
- **מחוץ להיקף כשלא סופק (ראה גם `references/limits.md`):** שיגור/פיצול עוגנים וזיון משלים, עייפות פרופילים וספקטרום, אש, סייסמי, קשיחות Sj, צלעות אלכסוניות, עמודי ארגז.

## קבצי ידע (`references/`)
`capability-matrix.md` (עשרת המנגנונים, חישוב/גאומטריה/CAD/חסר) · `examples/end_to_end.py` · `connector-definition.md` (CDL) · `audit-corrections.md` (פגמים שתוקנו) · `validation-report.md` (מה נבדק בפועל) · `expert_reasoning.md` (12 אופרטורים) · `families.md` (16 כרטיסי משפחה) · `topology_catalog.md` (C01–C35) · `design_check_matrix.md` (D01–D15) · `ec3_design.md` · `hardware_detailing.md` · `geometry_method.md` · `tools_geometry.md` · `report_template.md` · `research_map.md` · `sources.md` · `rules.json` (כללים מזוקקים: מקור/סעיף/סטטוס) · `original_056/` (ליבת חוקים, דקדוק, סגירת אילוצים, שער אימות) · `adapters/kayan-studio.md` (מימוש ב-KAYAN) · `history/` (גרסאות מקור).
