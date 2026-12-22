#!/usr/bin/env python3
"""test_v4_constraints.py - the constraint/variable engine: contradictory, missing, redundant, circular, multiple solutions, no solution, locks, change kinds."""
import copy, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import constraints as C


def base():
    return {'vars': [{'name': 'd', 'kind': 'discrete', 'values': [12, 16, 20, 24], 'default': 16},
                     {'name': 'n', 'kind': 'discrete', 'values': [1, 2, 3, 4], 'default': 2},
                     {'name': 't', 'kind': 'input', 'lo': 6, 'hi': 30, 'step': 2, 'default': 12},
                     {'name': 'e1', 'kind': 'input', 'lo': 20, 'hi': 80, 'step': 5, 'default': 40},
                     {'name': 'd0', 'kind': 'computed', 'expr': 'd+2'},
                     {'name': 'p1', 'kind': 'computed', 'expr': '3*d'}],
            'constraints': [{'id': 'EDGE', 'expr': 'e1>=1.2*d0', 'severity': 'error', 'kind': 'manufacturing'},
                            {'id': 'PLATE', 'expr': 't>=d/2', 'severity': 'error', 'kind': 'engineering'},
                            {'id': 'HEIGHT', 'expr': '2*e1+(n-1)*p1<=200', 'severity': 'error', 'kind': 'geometric'}],
            'topology': ['n>=2']}


def lock(p, **kw):
    q = copy.deepcopy(p)
    for v in q['vars']:
        if v['name'] in kw:
            v['locked'] = kw[v['name']]
    return q


class Engine(unittest.TestCase):
    def test_multiple_solutions_and_best(self):
        r = C.solve(base())
        self.assertEqual(r['status'], 'MULTIPLE')
        self.assertGreater(r['count'], 100)
        # every returned solution satisfies every constraint (independent re-check)
        for s in r['solutions']:
            self.assertGreaterEqual(s['e1'], 1.2 * (s['d'] + 2))
            self.assertGreaterEqual(s['t'], s['d'] / 2)
            self.assertLessEqual(2 * s['e1'] + (s['n'] - 1) * 3 * s['d'], 200)
        r = C.solve(base(), prefer={'d': 20, 'n': 3, 't': 12, 'e1': 40})
        self.assertEqual((r['best']['d'], r['best']['n']), (20, 3))

    def test_unique(self):
        p = lock(base(), d=24, n=2, t=12)
        for v in p['vars']:
            if v['name'] == 'e1':
                v.update(lo=20, hi=80, step=5)
        p['constraints'].append({'id': 'PIN', 'expr': 'e1<=1.2*d0+0.001', 'severity': 'error'})        # e1 pinned to 31.2
        r = C.solve(p)
        self.assertEqual(r['status'], 'NO_SOLUTION')                                              # 31.2 is not on the 5 mm grid: honest, not a faked answer
        for v in p['vars']:
            if v['name'] == 'e1':
                v['values'] = None
                v['step'] = 0.2
        r = C.solve(p)
        self.assertIn(r['status'], ('UNIQUE', 'MULTIPLE'))

    def test_no_solution_and_conflict_core(self):
        p = lock(base(), d=24, n=4)
        r = C.solve(p)
        self.assertEqual(r['status'], 'NO_SOLUTION')
        self.assertEqual(r['conflict_core'], ['HEIGHT'])
        rep = C.repair(p)
        self.assertEqual(rep['status'], 'NO_SOLUTION')
        self.assertEqual(set(rep['locked_in_conflict']), {'d', 'n'})                              # d acts through the computed pitch p1
        # contradictory pair
        q = base()
        q['constraints'] += [{'id': 'T_HI', 'expr': 't>=28', 'severity': 'error'}, {'id': 'T_LO', 'expr': 't<=10', 'severity': 'error'}]
        r = C.solve(q)
        self.assertEqual(r['status'], 'NO_SOLUTION')
        self.assertEqual(set(r['conflict_core']), {'T_HI', 'T_LO'})

    def test_repair_keeps_locks_and_moves_minimally(self):
        p = lock(base(), d=20)
        for v in p['vars']:
            if v['name'] == 'e1':
                v['default'] = 20                                                                  # violates EDGE (needs >= 26.4)
        rep = C.repair(p)
        self.assertEqual(rep['status'], 'REPAIRED')
        self.assertEqual(rep['solution']['d'], 20)
        self.assertNotIn('d', rep['changes'])
        self.assertGreaterEqual(rep['solution']['e1'], 26.4)
        self.assertEqual(rep['changes']['e1'][1], 30)                                              # the closest grid value

    def test_circular(self):
        p = base()
        p['vars'] += [{'name': 'a', 'kind': 'computed', 'expr': 'b+1'}, {'name': 'b', 'kind': 'computed', 'expr': 'a*2'}]
        codes = [f['code'] for f in C.analyse(p)]
        self.assertIn('CIRCULAR', codes)
        self.assertEqual(C.solve(p)['status'], 'INVALID_MODEL')

    def test_undefined_and_missing(self):
        p = base()
        p['constraints'].append({'id': 'X', 'expr': 'zz>3', 'severity': 'error'})
        self.assertIn('UNDEFINED', [f['code'] for f in C.analyse(p)])
        p = base()
        p['vars'].append({'name': 'w', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 5})
        f = [x for x in C.analyse(p) if x['code'] == 'UNDER_CONSTRAINED']
        self.assertEqual([x['items'] for x in f], [['w']])                                          # w is free: arbitrary
        p = base()
        p['vars'][0]['values'] = []
        self.assertIn('EMPTY_DOMAIN', [f['code'] for f in C.analyse(p)])

    def test_redundant(self):
        p = base()
        p['constraints'].append({'id': 'EDGE2', 'expr': 'e1>=1.2*d0', 'severity': 'error'})        # identical text
        self.assertIn('REDUNDANT', [f['code'] for f in C.analyse(p)])
        p = base()
        p['constraints'].append({'id': 'LOOSE', 'expr': 'e1>=10', 'severity': 'error'})            # implied by e1 >= 20 (range) -> subsumed
        red = [f for f in C.analyse(p) if f['code'] == 'REDUNDANT']
        self.assertTrue(any('LOOSE' in f['items'] for f in red), red)

    def test_locks_and_change_kinds(self):
        p = lock(base(), d=20)
        r = C.change(p, 'd', 16)
        self.assertEqual(r['status'], 'REFUSED_LOCKED')
        self.assertEqual(r['problem'], p)                                                          # nothing was modified
        self.assertEqual(C.change(base(), 'd', 18)['status'], 'OUT_OF_DOMAIN')
        self.assertEqual(C.change(base(), 't', 99)['status'], 'OUT_OF_DOMAIN')
        self.assertEqual(C.change(base(), 'd0', 20)['status'], 'REFUSED_COMPUTED')
        self.assertEqual(C.change(base(), 't', 14)['kind'], 'DIMENSION')
        self.assertEqual(C.change(base(), 'e1', 55)['kind'], 'DIMENSION')
        self.assertEqual(C.change(base(), 'd', 20)['kind'], 'TOPOLOGY')                           # a different bolt size = a different construction
        r = C.change(base(), 'n', 1)
        self.assertEqual(r['kind'], 'TOPOLOGY')                                                    # n>=2 flips: a pitch no longer exists
        r = C.change(base(), 'd', 24)
        self.assertEqual(r['dependents']['d0'], [18, 26])                                          # dependents recomputed
        self.assertEqual(r['dependents']['p1'], [48, 72])
        self.assertEqual(r['violated'], [])                                                        # e1=40 >= 1.2*26=31.2: still feasible
        r2 = C.change(C.change(base(), 'e1', 25)['problem'], 'd', 24)
        self.assertEqual(r2['violated'], ['EDGE'])                                                 # e1=25 < 31.2 after the bolt grows

    def test_lock_out_of_domain(self):
        self.assertIn('LOCK_OUT_OF_DOMAIN', [f['code'] for f in C.analyse(lock(base(), d=18))])
        self.assertIn('LOCK_OUT_OF_DOMAIN', [f['code'] for f in C.analyse(lock(base(), t=99))])

    def test_too_large_is_reported_not_guessed(self):
        # V4.1 CORRECTION of the expectation (documented in DEFECTS-BEFORE-AFTER.json, defect C3): the V4 test used 8 CONTINUOUS variables and expected TOO_LARGE
        # because the V4 solver sampled a 9-point grid (9^8 points). That encoded the very grid artefact V4.1 removes: for continuous variables the constraint
        # x0+x1>=0 is provably true on the whole box [0,10]^8 and the V4.1 solver proves it in one interval box. The intent of the test (an oversize search is
        # REPORTED, not guessed) is kept with 8 DISCRETE variables x 10 values = 10^8 assignments, which really cannot be enumerated.
        p = {'vars': [{'name': f'x{i}', 'kind': 'discrete', 'values': list(range(10)), 'default': 1} for i in range(8)], 'constraints': [{'id': 'C', 'expr': 'x0+x1>=100', 'severity': 'error'}]}
        self.assertEqual(C.solve(p)['status'], 'TOO_LARGE')
        q = {'vars': [{'name': f'x{i}', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 1} for i in range(8)], 'constraints': [{'id': 'C', 'expr': 'x0+x1>=0', 'severity': 'error'}]}
        self.assertIn(C.solve(q)['status'], ('MULTIPLE', 'UNIQUE'))                                # proved feasible on the continuous box, not "too large"


if __name__ == '__main__':
    unittest.main(verbosity=1)
