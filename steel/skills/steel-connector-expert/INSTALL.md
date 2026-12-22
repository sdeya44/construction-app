# התקנה ושימוש — STEEL CONNECTOR EXPERT V4.1

## 1. דרישות
| רכיב | חובה? | מה קורה בלעדיו |
|---|---|---|
| Python ≥ 3.10 (ספרייה סטנדרטית בלבד) | חובה | — |
| `cadquery-ocp` (Open CASCADE, מודול `OCP`) | **מומלץ** | בדיקות נפח מדויקות (התנגשות חלקים, בורג מול חומר) **לא רצות**. `world3d.check` חוזר לדגימה ומחזיר `volume_exact=False` + פריט ב-`not_checked`. בדיקות הדורשות את הקרנל (`test_v4_*`, `test_shed` חלקית) ייכשלו במפורש — לא יעברו בשקט. |

התקנה: `pip install cadquery-ocp`  (אם `pip` חסום לרשת: `pip download cadquery-ocp --no-deps -d /tmp/ocpdl && pip install /tmp/ocpdl/cadquery_ocp-*.whl`).
בדיקה: `python3 -c "import OCP; print('kernel OK')"`.

## 2. הפעלה
```bash
unzip STEEL-CONNECTOR-EXPERT-V4.1.zip && cd steel-connector-expert/scripts
python3 -B envcheck.py                 # קודם: FULL / LIMITED_NO_KERNEL / KERNEL_FAULTY (קוד יציאה 0/1/2)
python3 -B run_all_tests.py            # 21 סוויטות; "ALL PASS" רק אם כולן עברו
python3 -B v41_differential.py <V4_scripts> .   # הוכחת לפני/אחרי מול V4 (דורש עותק של V4)
python3 -B mutation_check.py           # בדיקת חוזק הבדיקות (הזרקת פגמים); ~30 דקות. ארגומנט: V = רק מוטציות v4
python3 -B new_connectors.py           # מחברים חדשים -> ../references/new_connectors/*.json
```
תיקיות ההרצה: להריץ **מתוך `scripts/`**; הבדיקות כותבות דוחות JSON ל-`../references/`.

## 3. שימוש מהיר
```python
import sys; sys.path.insert(0, "<skill>/scripts")
import node3d, shed, world3d as W3, repair3d as RP, constraints as C

# מחבר מרחבי חדש מאלמנטים (בלי תבנית)
host = {'section': 'HEB300', 'face': 'fl+z', 'origin': (0,0,0), 'axis': (1,0,0), 'y_dir': (0,1,0), 'length': 4000}
els  = [{'id': 'A', 'section': 'FL80x10', 'axis': (0.5, 0, 0.866), 'n': 2, 'at': (-120, 0)},
        {'id': 'B', 'section': 'C150x65x20x2.5', 'axis': (0, 0.6, 0.8), 'n': 2, 'at': (200, 0)}]
r = node3d.build_node3d(host, els, d=16, t=12, a=5, wb=120, loads={'A': 50000, 'B': 8000})
print(r['status'], r['spatial']['errors'], r['spatial']['volume_exact'], r['strength']['status'])

# בדיקה מרכזית של כל מודל World (גם חיצוני)
chk = W3.check(r['world'])          # errors, issues, volume_exact, engine, not_checked

# תיקון עצמי
rep = RP.repair(build_fn, params, locked={'d': 16.0})     # REPAIRED | NO_SOLUTION | STOPPED | REJECTED_INPUT
rep = RP.repair_world(world)                                # הזזה / חור חסר / חור קטן / בורג קצר; השאר מאובחן

# מנוע אילוצים (נתונים בלבד)
res = C.solve(problem); C.repair(problem); C.change(problem, 'd', 20)
```
סטטוסים: `GEOMETRY_OK` (גאומטריה נקייה), `PASS_CHECKED_ONLY` (גם חוזק של מה שנבדק עבר), `FAIL`, `BLOCKED`. **אין "אושר".**

## 4. בדיקת שיחה נקייה (קבוצה G — `PENDING_EXTERNAL_TEST`, לא בוצעה; התסריט ב-`G_ACCEPTANCE_TEST.md`, הקריטריונים ב-`G_ACCEPTANCE_CRITERIA.md`)
1. פתח שיחה חדשה ללא היסטוריה; טען את הסקיל מ-ZIP.
2. בקש: "תכנן מחבר בין שני אלכסוני FL80x10 לכנף עליונה של HEB300, זוויות 30° ו-50° במרחב, ואמת אותו."
3. קריטריונים: המודל בונה בלי תבנית; מציין `volume_exact`; מציג `not_checked`; מזכיר את ת"י 1225; לא כותב "אושר".
4. שנה זווית ובקש תיקון; ודא שערך נעול לא משתנה; הכנס בעיה סותרת (a=14, t=6 נעולים) וודא "אין פתרון" ולא מחבר שגוי.

## 5. מצבי סביבה (V4.1)
| מצב `envcheck` | משמעות |
|---|---|
| FULL | גרעין Open CASCADE עבר את בדיקת הידועים: אימות נפח מדויק זמין |
| LIMITED_NO_KERNEL | אין `cadquery-ocp`: דגימה בלבד (`volume_exact=False`), `exact=True` נחסם |
| KERNEL_FAULTY | הגרעין קיים אך נכשל בבדיקה: מטופל כבלתי זמין, לא סומכים על תוצאותיו |
| BROKEN | חסר רכיב חובה |
