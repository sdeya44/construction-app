#!/usr/bin/env python3
"""v41_report.py - builds TOPOLOGY-COVERAGE.md (and its JSON) from REAL runs of test_v41_topologies (the RESULTS list).
python3 -B v41_report.py <out_dir>"""
import json, os, sys, unittest, collections
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import test_v41_topologies as T, cdl_world as CW

out = sys.argv[1] if len(sys.argv) > 1 else '.'
suite = unittest.defaultTestLoader.loadTestsFromModule(T)
res = unittest.TextTestRunner(stream=open(os.devnull, 'w'), verbosity=0).run(suite)
ok = res.wasSuccessful()
by = collections.defaultdict(list)
for r in T.RESULTS:
    by[r['topology']].append(r)
rows, js = [], {}
for n in CW.ALL_TOPOLOGIES:
    rs = by.get(n, [])
    d = [r for r in rs if r['case'] == 'default']
    valid = [r for r in rs if r['expect'] == 'PASS']
    fails = [r for r in rs if r['expect'] == 'FAIL']
    codes = sorted({c for r in fails for c in r['errors']})
    pl = d[0].get('placement') if d else '?'
    st = d[0]['status'] if d else '?'
    js[n] = {'placement': pl, 'default_status': st, 'valid_cases': len(valid), 'failure_cases': len(fails), 'detected_codes': codes,
             'failures_all_detected': all(r['status'] == 'FAIL' for r in fails), 'valid_all_pass': all(r['status'] in ('PASS_SCOPED', 'PASS_PARTIAL') for r in valid)}
    rows.append(f"| `{n}` | {pl} | {st} | {len(valid)} | {len(fails)} | {', '.join(codes)} |")
md = ['# TOPOLOGY-COVERAGE — כיסוי 21 הטופולוגיות ב-`world3d.check` (V4.1)', '',
      f"נוצר מהרצה אמיתית של `test_v41_topologies` ({res.testsRun} בדיקות, {'כולן עברו' if ok else 'יש כשלים!'}).",
      'עמודות: הצבה · סטטוס ברירת מחדל · מקרים תקינים (פרופיל/זווית) · מקרי כשל מכוונים (כולם חייבים FAIL) · קודי השגיאה שזוהו.', '',
      '| טופולוגיה | הצבה | סטטוס | תקינים | כשלים | קודים שזוהו |', '|---|---|---|---|---|---|'] + rows + ['',
      '`PLACED_PARTIAL` = חלק מהמחבר לא הוצב ⇒ `geometry_verified=False` (לא נטען אימות מלא). פרטי מה לא הוצב: `cdl_world.place(...)["unplaced"]`.',
      'ממצאים תלת-ממדיים שאינם נראים בבדיקה הדו-ממדית: `bracket` על IPE180/HEB260, `fin_web_skew` ב-60°/120°, `gusset_rhs` על RHS120x80x6.', '',
      'ליקוי `double_fin` (הזזת P2 ב-60 מ"מ דרך `ref.along`) מזוהה גם דרך `adapt.verify` (הממשק הישן) וגם דרך `cdl_world.verify` (המרכזי).']
os.makedirs(out, exist_ok=True)
open(os.path.join(out, 'TOPOLOGY-COVERAGE.md'), 'w', encoding='utf-8').write('\n'.join(md) + '\n')
json.dump({'tests_run': res.testsRun, 'all_ok': ok, 'topologies': js}, open(os.path.join(out, 'topology_coverage.json'), 'w'), indent=1, ensure_ascii=False)
bad = [n for n, v in js.items() if not (v['valid_cases'] >= 1 and v['failure_cases'] >= 3 and v['failures_all_detected'] and v['valid_all_pass'])]
print('topologies:', len(js), 'ok' if ok else 'FAIL', 'criteria violated:', bad)
sys.exit(0 if ok and not bad else 1)
