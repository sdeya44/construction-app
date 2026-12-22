# דוח אימות v4 — STEEL CONNECTOR EXPERT

> כל המספרים כאן הם פלט של הרצות בפועל בסביבה הזו (פירוט הקבצים בסוף). **טרום-תכן – לאשר מול מהנדס.** ערכי EN מומלצים; **ת"י 1225 לא זמין** — לאמת מול הנספח הישראלי. מה שלא נבדק: `limits.md`.

## 1. מצב כללי
| רכיב | תוצאה |
|---|---|
| A — רגרסיה: 10 הסוויטות הקיימות | **כולן עוברות** (`run_all_tests.py`: 16 סוויטות כולל v4, ALL PASS) |
| בדיקות לא שונו כדי לעבור | שני שינויים בבדיקות קיימות, **שניהם הרחבה לא החלשה**: `test_shed` מקבל כעת `EXACT_CLASH`/`EXACT_BOLT_CLASH` (הקרנל הדויק) *וגם* דורש שהנתיב הדגום (`exact=False`) ימשיך לתפוס אותן ויסמן `volume_exact=False` |
| גשר CDL | פלטת סנפיר בלבד; 20 טופולוגיות — **לא** |

## 1א. שינויים בקוד ובבדיקות קיימים (גילוי מלא)
| קובץ | שינוי | סיבה / הוכחה |
|---|---|---|
| `world3d.py` | כללי בורג/חור חדשים; `transform`; `fit_bolts` (אורך תקני + היפוך כיוון הבורג כשהראש חסום); `check(exact=)` | פגמים 1–4,7; הבורגים הקודמים הוארכו שרירותית 25–40 מ"מ ולא יכלו לעבור `BOLT_SHORT` |
| `shed_core.py` | `INTEGER_PARAMS`; `compose_gusset` ל-C/Z/UPN/L/CHS; **הוסרה הדילוג על אלמנטים בצדדים מנוגדים** בהפרדת ברגים | פגם 5/6. ההסרה: ראשי הברגים/אומים של צד אחד עומדים על הצד השני של הגוסט — שחזור: `EXACT_BOLT_CLASH` בצומת H/D1 לפני התיקון, נעלם אחריו |
| `cdl.py`, `shed.py`, `shed_strength.py`, `strength_world.py`, `sections3d.py` | בדיקת מספר שלם, חוקי CHS/חפיפה, `_node3d`, `skip_bearing` | פגם 5/6; מעיכת דופן CHS מושמטת ומסומנת `not_checked` |
| `test_shed.py` | 2 בדיקות שהיו מחפשות `VOLUME_CLASH` מקבלות עכשיו גם `EXACT_CLASH`, **ובנוסף** דורשות שהנתיב הדגום (`exact=False`) ימשיך לתפוס | הקרנל מחליף את קוד השגיאה; הבדיקה הורחבה, לא הוחלשה |
| `mutation_check.py` | המוטציה W2 הוסבה לנתיב הדגום (`check_volumes`/`check_bolt_clash`); נוספו 12 מוטציות v4 | המוטציה הישנה (צעד דגימה 1e9) לא רלוונטית עם קרנל |

## 2. סעיף 7 — שבעת הפגמים, הוכחה מול הגרסאות הישנות
אותו קובץ (`defect_scenarios.py`) הורץ על v2 (`8b2dad8`), v3 (`7d086ad`) והעץ הנוכחי, בתהליך נפרד.
| פגם | v2 | v3 | v4 | פירוט ב-v4 |
|---|---|---|---|---|
| 1_short_bolt | **הוחמץ** | **הוחמץ** | נתפס | errors=['BOLT_SHORT', 'BOLT_SHORT'] |
| 2_hole13_bolt12_dev0.9 | **הוחמץ** | **הוחמץ** | נתפס | errors=['HOLE_CLEARANCE', 'HOLE_CLEARANCE', 'EXACT_BOLT_INTERFERENCE', |
| 3_cut_through_hole | **הוחמץ** | **הוחמץ** | נתפס | errors=['HOLE_CUT'] |
| 4_plate_shift_60 | **הוחמץ** | נתפס | נתפס | errors=['HOLE_MISALIGNED'] |
| 5_bolt_count_2.7 | **הוחמץ** | **הוחמץ** | נתפס | status=BLOCKED rows=2.7 |
| 6_C_Z_profiles | **הוחמץ** | **הוחמץ** | נתפס | C150x65x20x2.5->c; Z200x70x20x2.0->z; C150x65x20x2.5:5 parts; Z200x70x |
| 7a_clash_0.2mm_whole_face | **הוחמץ** | **הוחמץ** | נתפס | errors=['EXACT_CLASH'] |
| 7b_clash_4mm_lump | **הוחמץ** | **הוחמץ** | נתפס | errors=['EXACT_CLASH'] |

הערות: (4) ב-v2 מנגנון `plate_assembly` החזיר `SCOPED_GEOMETRY_ONLY` ללא כשל; מ-v3 המנגנון העולמי תופס. (6) נבדקה תמיכה (פרסור + בניית גוף) ולא חוזק קריסה מקומית. (7a/b) דורשים את הקרנל; בלעדיו נתפס רק מה שהדגימה מוצאת.

## 3. קבוצות הבדיקה
| קבוצה | נדרש | בוצע | תוצאה |
|---|---|---|---|
| B גאומטריה | ≥50 | **75** (`geometry_cases.json`) | 75/75 כצפוי מראש. כולל נפחים בחשבון יד (חור, חריץ, חיתוך אלכסוני = 50,000 מ"מ³), בורג קצר, ציר מוסט, חיתוך דרך חור, ריתוך, סיבוב כל המחבר ב-5 צירים (פסק-דין ונפח אינווריאנטיים), פלטות לא מקבילות, גישה |
| C שינויים | ≥100 | **114** (`param_cases.json`) | 83 תקפים, 31 נדחו/סומנו עם סיבה (זווית אל תוך המארח, קוטר מחוץ לטווח וכו'). בכל תקף נבדקה עקביות עקיבה: מספר ברגים, קוטר חור = d0, עובי, גרון, וכל ציר בורג עובר בחור בכל שכבה |
| D מחברים חדשים | ≥10 | **10** (`new_connectors/D*.json`) | כולם `PASS_CHECKED_ONLY` בקרנל מדויק; טבלה למטה |
| E תקלות | ≥20 | **27** (`error_cases.json`) | טבלה למטה; 11 תוקנו ואומתו מחדש, 7 "אין פתרון" |
| F אימות הנדסי | מקור עצמאי | 22 חישובי-יד + 5 דוגמאות מפורסמות | 22/22 · 5/5. **שכבה 2 אינה מקור עצמאי לערכי התקן** — ראה `limits.md` §5 |
| G שיחה נקייה | — | **לא בוצע** | להריץ לפי `INSTALL.md` §4 |

### D — המחברים החדשים (נבנו מפרימיטיבים, לא מתבנית)
| מזהה | תיאור | סטטוס | ברגים / ריתוכים | util מרבי | נפח מדויק |
|---|---|---|---|---|---|
| D01 | HEB300 flange, two non-coplanar diagonals (separate lugs, FL80x10) | PASS_CHECKED_ONLY | 4 / 4 | 0.511 | כן |
| D02 | HEB300 flange, three elements fanned in 3D (A and B diverge in x, C leans in y | PASS_CHECKED_ONLY | 6 / 6 | 0.46 | כן |
| D03 | HEA400 web, IPE200 + L100x75x8 (mixed families, lugs 1.6 m apart along the bea | PASS_CHECKED_ONLY | 4 / 4 | 0.445 | כן |
| D04 | IPE400 flange, cold-formed C150x65x20x2.5 and Z200x70x20x2.0 braces (thin wall | PASS_CHECKED_ONLY | 4 / 4 | 0.378 | כן |
| D05 | RHS300x200x10 top face, CHS139.7x5 diagonal (tessellated tube) | PASS_CHECKED_ONLY | 3 / 2 | 0.471 | כן |
| D07 | HEB300 flange, shallow 15 degree diagonal with three bolts (unusual angle) | PASS_CHECKED_ONLY | 3 / 2 | 0.26 | כן |
| D08 | RHS300x200x10 underside, two CHS139.7x5 legs (V-shaped, 1 m apart) | PASS_CHECKED_ONLY | 6 / 4 | 0.393 | כן |
| D09 | IPE500 underside free node (2D), UPN200 + L100x75x8 + FL80x10, three families  | PASS_CHECKED_ONLY | 6 / 2 | 0.404 | כן |
| D10 | RHS300x200x10 side face, UPN200 + L100x75x8 on separate lugs (spatial, not cop | PASS_CHECKED_ONLY | 4 / 4 | 0.688 | כן |
| D11 | HEB300 underside flange, FL80x10 + UPN200 hanging braces (mixed, tilted in y) | PASS_CHECKED_ONLY | 4 / 4 | 0.409 | כן |

לכל מחבר ב-`references/new_connectors/` יש: מודל גאומטרי, משתנים ואילוצים (עם תלויות), רשימת חלקים, חורים וחיתוכים, ברגים, ריתוכים, מסלול כוח, תוצאות ו-`not_verified`. מצאתי גם **כישלונות אמיתיים** שדווחו ולא הוסתרו: במיקומי ברירת-המחדל, אלמנטים נטויים שנחתכים (למשל C מול Z) נכשלו ב-`EXACT_CLASH`; הוזזו מיקומי הגוסטים (בדיקה E21/E22) ורק אז עברו.

### E — מחברים עם תקלה מכוונת
| מזהה | סוג | תקלה | זוהה כ- | תוצאה |
|---|---|---|---|---|
| E01 | world | second plate moved 60 mm along x | HOLE_MISALIGNED | **REPAIRED** |
| E02 | world | second plate moved (36, 36) mm | EXACT_BOLT_INTERFERENCE, HOLE_MISALIGNED | **REPAIRED** |
| E03 | world | second ply has no hole | EXACT_BOLT_INTERFERENCE, HOLE_MISALIGNED | **REPAIRED** |
| E04 | world | hole 19 for M20 | EXACT_BOLT_INTERFERENCE, HOLE_SMALLER_THAN_BOLT | **REPAIRED** |
| E05 | world | bolt length 45 over a 20 mm grip | BOLT_SHORT | **REPAIRED** |
| E06 | world | a cut removes material at the hole | HOLE_CUT | **NO_SOLUTION** |
| E07 | world | two plates overlap by 5 mm | EXACT_CLASH | **NO_SOLUTION** |
| E08 | world | weld seam touches only one of its two parts | WELD_PATH | **NO_SOLUTION** |
| E09 | free_node | weld throat 10 on a 6 mm gusset | WELD_A_MAX | **REPAIRED** |
| E10 | free_node | weld chord 300 on an IPE500 flange | CHORD_ON_HOST | **REPAIRED** |
| E11 | free_node | thin gusset + big weld + wide chord together | WELD_A_MAX, CHORD_ON_HOST | **REPAIRED** |
| E12 | free_node | one M12 bolt for 150 kN | D1:bolt_shear, D1:shear_tension | **REPAIRED** |
| E13 | free_node | M12 x 1 locked, 150 kN | D1:bolt_shear, D1:shear_tension | **NO_SOLUTION** |
| E14 | free_node | weld 14 locked on a 6 mm gusset locked | WELD_A_MAX | **NO_SOLUTION** |
| E15 | free_node | input contradicts its own lock (t=12 vs locked 10) | LOCK | **REJECTED_INPUT** |
| E16 | free_node | n = 2.7 bolts | NOT_INTEGER | **REFUSED** |
| E17 | free_node | unknown section FOO100x5 | UNKNOWN_SECTION | **REFUSED** |
| E18 | free_node | bolt d = 8 mm (below the supported range) | OVERRIDE_RANGE | **REFUSED** |
| E19 | free_node | M16 hole wider than the 15 mm facet of CHS114.3 | EXACT_BOLT_CLASH, HOLE_CUT_EDGE | **REPAIRED** |
| E20 | node3d | diagonal leaves the flange downwards (into the host) | A_POINTS_INTO_HOST | **DIAGNOSED** |
| E21 | node3d | two gussets in perpendicular planes at one position | EXACT_CLASH | **DIAGNOSED+GUIDED_REPAIR** |
| E22 | node3d | C and Z members penetrate each other near the node | EXACT_CLASH | **DIAGNOSED+GUIDED_REPAIR** |
| E23 | node3d | weld chord 300 on a 100 mm flange | L1_CHORD_ON_FACE, L1_CHORD_ON_FACE | **FAIL** |
| E24 | constraints | t>=28 and t<=10 | NO_SOLUTION | **NO_SOLUTION** |
| E25 | constraints | a = b+1, b = 2a | CIRCULAR | **INVALID_MODEL** |
| E26 | constraints | M24 x 4 rows locked in 200 mm height | HEIGHT | **NO_SOLUTION** |
| E27 | constraints | edge distance 20 < 1.2 d0 with d locked at 20 | EDGE | **REPAIRED** |

## 4. בדיקת חוזק הבדיקות (מוטציות)
הוזרקו **57 פגמים** (45 הקיימים + 12 חדשים: בורג קצר, חוסר מקום לאום, מרווח חור, חיתוך בחור, מספר שלם בבנאים וב-cdl, סף התנגשות מדויק, העתקת ההשתקפות, משפחת C, שינוי ערך נעול, ליבת סתירה, תיקון שנוגע בנעול). **נהרגו 57, שרדו 0.** בהרצה הראשונה 3 מוטציות חדשות שרדו (V3, V6, V12) — הוספתי בדיקות (`test_clearance_rule_independent_of_the_exact_kernel`, `test_cdl_integer_issue_has_its_own_code`, `test_repair_itself_never_moves_a_locked_parameter`) והן נהרגו. 16 הסוויטות: ALL PASS.

## 5. מה שלא נבדק / גבולות
ראה `limits.md`. עיקר: (א) 20 טופולוגיות CDL אינן ב-`world3d`; (ב) בלי `cadquery-ocp` הנפח דגום; (ג) CHS מקורב, דקי דופן בלי קריסה מקומית; (ד) חוזק מארח, עייפות, אש — לא נבדקו; (ה) קבוצה G לא בוצעה; (ו) אימות מול תוכנת תכן מסחרית לא בוצע.

## 6. קבצי ראיות
`geometry_cases.json` · `param_cases.json` · `error_cases.json` · `engineering_verification.json` · `old_vs_new.json` · `new_connectors/*.json` · פלט `run_all_tests.py` ב-`run-results.txt`.
