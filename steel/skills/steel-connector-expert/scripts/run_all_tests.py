#!/usr/bin/env python3
"""run_all_tests.py - run every suite of the skill and print one table (exit code 0 only if all pass).
python3 -B run_all_tests.py [--mutation]"""
import os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SUITES = ['test_all', 'test_geometry_tools', 'test_reasoning', 'test_v3_guards', 'test_novel_cases', 'test_calc', 'test_unified', 'test_references', 'test_upgrade', 'test_shed', 'test_v4_geometry', 'test_v4_param', 'test_v4_constraints', 'test_v4_nodes', 'test_v4_reference', 'test_v4_defects', 'test_v41_constraints', 'test_v41_loads', 'test_v41_inputs', 'test_v41_kernel', 'test_v41_topologies']
rows, ok = [], True
for s in SUITES:
    r = subprocess.run([sys.executable, '-B', s + '.py'], cwd=HERE, capture_output=True, text=True)
    out = (r.stdout + r.stderr)
    m = re.search(r'Ran (\d+) tests?', out)
    n = m.group(1) if m else ('25+logic' if s == 'test_all' else '-')
    rows.append((s, 'PASS' if r.returncode == 0 else 'FAIL', n))
    if r.returncode != 0:
        ok = False
        print(out[-1500:])
for s, st, n in rows:
    print(f'{s:24s} {st:5s} tests: {n}')
if '--mutation' in sys.argv:
    r = subprocess.run([sys.executable, '-B', 'mutation_check.py'], cwd=HERE, capture_output=True, text=True)
    print(r.stdout.strip())
    ok = ok and r.returncode == 0
print('ALL PASS' if ok else 'FAILURES')
sys.exit(0 if ok else 1)
