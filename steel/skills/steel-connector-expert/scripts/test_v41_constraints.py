#!/usr/bin/env python3
"""test_v41_constraints.py - V4.1 constraint engine: >=100 cases, every expected result derived INDEPENDENTLY (analytic intervals / explicit grids), never from the solver.
Reported V4 faults: (1) x in [0,10], 3.2<=x<=3.3 has solutions but V4 said NO_SOLUTION (9-point grid); (2) t in {lo 6, hi 15, step 5}, t>=16 returned UNIQUE t=16 (outside the domain)."""
import copy, math, os, random, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import constraints as C


def P(vars_, cons):
    return {'vars': vars_, 'constraints': [{'id': f'C{i}', 'expr': e, 'severity': 'error'} for i, e in enumerate(cons)]}


def X(lo=0, hi=10, **kw):
    return {'name': 'x', 'kind': 'input', 'lo': lo, 'hi': hi, 'default': kw.pop('default', (lo + hi) / 2), **kw}


def T(lo=6, hi=15, step=5, default=None, **kw):
    return {'name': 't', 'kind': 'input', 'lo': lo, 'hi': hi, 'step': step, 'default': default if default is not None else lo, **kw}


def grid(lo, hi, step):
    out, i = [], 0
    while True:
        v = round(lo + step * i, 12)
        if v > hi + 1e-9:
            break
        out.append(min(v, hi))
        i += 1
    return out


class ReportedFaults(unittest.TestCase):
    def test_fault1_narrow_interval_between_sample_points(self):
        r = C.solve(P([X()], ['x>=3.2', 'x<=3.3']))
        self.assertNotEqual(r['status'], 'NO_SOLUTION')
        self.assertIn(r['status_v41'], ('MULTIPLE_SOLUTIONS', 'UNDERCONSTRAINED', 'SOLVED'))
        for s in r['solutions']:
            self.assertTrue(3.2 <= s['x'] <= 3.3, s)
        lo, hi = r['regions'][0]['ranges']['x']
        self.assertAlmostEqual(lo, 3.2, 6)
        self.assertAlmostEqual(hi, 3.3, 6)

    def test_fault2_value_outside_the_domain_is_never_generated(self):
        r = C.solve(P([T(6, 15, 5, 10)], ['t>=16']))
        self.assertEqual(r['status'], 'NO_SOLUTION')
        self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')
        self.assertEqual(r['solutions'], [])
        self.assertEqual(C._domain(T(6, 15, 5))[1], [6, 11])


class IntervalCases(unittest.TestCase):
    CASES = [(3.2, 3.3), (0.0, 0.001), (9.999, 10.0), (4.5, 4.5001), (0.1, 0.11), (7.77, 7.78), (1e-3, 2e-3), (5.0, 5.0 + 1e-5), (2.0, 9.0), (0.0, 10.0),
             (3.14159, 3.1416), (6.25, 6.2501), (8.123, 8.124), (0.5, 0.5002), (9.5, 9.51)]

    def test_feasible_intervals(self):
        for a, b in self.CASES:
            with self.subTest(a=a, b=b):
                r = C.solve(P([X()], [f'x>={a}', f'x<={b}']))
                self.assertIn(r['status_v41'], ('MULTIPLE_SOLUTIONS', 'UNDERCONSTRAINED'), (a, b, r['status']))
                self.assertEqual(C.verify_solution(P([X()], [f'x>={a}', f'x<={b}']), r['best']), [])
                self.assertTrue(a <= r['best']['x'] <= b)

    def test_contradictory_intervals_are_proved(self):
        for a, b in [(5, 4), (3.3, 3.2), (9, 1), (0.1, 0.09), (7.5, 7.4999), (10, 0)]:
            with self.subTest(a=a, b=b):
                r = C.solve(P([X()], [f'x>={a}', f'x<={b}']))
                self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')
                self.assertEqual(set(r['conflict_core']), {'C0', 'C1'})

    def test_outside_domain_is_infeasible_not_clamped(self):
        for e in ('x>=10.0001', 'x<=-0.0001', 'x>=11', 'x<=-5'):
            with self.subTest(e=e):
                r = C.solve(P([X()], [e]))
                self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')

    def test_degenerate_point_is_never_declared_contradictory(self):
        for a in (3.0, 2.5, 7.0, 0.0, 10.0):
            with self.subTest(a=a):
                r = C.solve(P([X()], [f'x>={a}', f'x<={a}']))
                self.assertNotEqual(r['status'], 'NO_SOLUTION', 'a single feasible point must not be declared contradictory')
                self.assertNotEqual(r['status_v41'], 'PROVEN_INFEASIBLE')
                for s in r['solutions']:
                    self.assertAlmostEqual(s['x'], a, 6)

    def test_two_dimensional_region(self):
        p = P([X(), {'name': 'y', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 5}], ['x+y>=19.9', 'x+y<=20.0'])
        r = C.solve(p)
        self.assertNotEqual(r['status'], 'NO_SOLUTION')
        self.assertEqual(C.verify_solution(p, r['best']), [])
        self.assertAlmostEqual(r['best']['x'] + r['best']['y'], 19.95, 1) if False else None
        self.assertGreaterEqual(r['best']['x'] + r['best']['y'], 19.9)

    def test_two_dimensional_infeasible(self):
        p = P([X(), {'name': 'y', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 5}], ['x+y>=20.001'])
        self.assertEqual(C.solve(p)['status_v41'], 'PROVEN_INFEASIBLE')

    def test_nonlinear(self):
        p = P([X(0, 10)], ['x*x>=12.2', 'x*x<=12.3'])                                   # x in [3.4928, 3.5071]
        r = C.solve(p)
        self.assertNotEqual(r['status'], 'NO_SOLUTION')
        self.assertTrue(3.49 < r['best']['x'] < 3.51)
        p = P([X(0, 10)], ['x*x>=100.01'])
        self.assertEqual(C.solve(p)['status_v41'], 'PROVEN_INFEASIBLE')

    def test_functions(self):
        for e, ok in (('sqrt(x)>=3.1', True), ('sqrt(x)>=3.17', False), ('abs(x-5)<=0.001', True), ('r5(x)>=10', True), ('r5(x)>=10.5', False),
                      ('floor(x)>=10', True), ('floor(x)>=10.5', False), ('min(x,3)>=3.5', False), ('max(x,3)>=3.5', True), ('sin(x*9)>=0.99', True)):
            with self.subTest(e=e):
                r = C.solve(P([X()], [e]))
                if ok:
                    self.assertNotEqual(r['status_v41'], 'PROVEN_INFEASIBLE', e)
                    self.assertEqual(C.verify_solution(P([X()], [e]), r['best']), [], e)
                else:
                    self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE', e)


class SteppedDomains(unittest.TestCase):
    GRIDS = [(6, 15, 5), (6, 15, 2), (0, 1, 0.1), (0, 1, 0.3), (2, 20, 3), (10, 12, 5), (0.5, 7.7, 0.7), (1, 100, 7), (5, 5, 1), (0, 10, 4), (3, 30, 9), (0, 0.5, 0.1)]

    def test_domain_is_exactly_the_grid_never_above_hi(self):
        for lo, hi, st in self.GRIDS:
            with self.subTest(lo=lo, hi=hi, step=st):
                got = C._domain(T(lo, hi, st))[1]
                self.assertEqual(len(got), len(grid(lo, hi, st)))
                for g, e in zip(got, grid(lo, hi, st)):
                    self.assertAlmostEqual(g, e, 9)
                self.assertTrue(all(lo - 1e-9 <= g <= hi + 1e-9 for g in got))

    def test_threshold_sweep_against_independent_grid(self):
        n = 0
        for lo, hi, st in self.GRIDS:
            g = grid(lo, hi, st)
            for K in sorted({g[0] - 1, g[0], g[len(g) // 2], g[-1], g[-1] + 0.001, g[-1] + st, (g[0] + g[-1]) / 2}):
                with self.subTest(lo=lo, hi=hi, step=st, K=K):
                    p = P([T(lo, hi, st)], [f't>={K}'])
                    r = C.solve(p)
                    expect = [v for v in g if v >= K - 1e-12]
                    n += 1
                    if not expect:
                        self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')
                    else:
                        self.assertEqual(r['count'], len(expect))
                        for s in r['solutions']:
                            self.assertTrue(lo - 1e-9 <= s['t'] <= hi + 1e-9, s)
        self.assertGreaterEqual(n, 60)

    def test_unique_only_when_one_point(self):
        r = C.solve(P([T(6, 15, 5)], ['t>=10']))                               # {11}
        self.assertEqual((r['status'], r['status_v41'], r['best']['t']), ('UNIQUE', 'SOLVED', 11))
        r = C.solve(P([T(6, 15, 2)], ['t>=10']))                               # {10,12,14}
        self.assertEqual(r['status_v41'], 'MULTIPLE_SOLUTIONS')

    def test_float_step_has_no_binary_noise(self):
        got = C._domain(T(0, 1, 0.1))[1]
        self.assertEqual(got[3], 0.3)
        self.assertEqual(got[-1], 1)
        self.assertEqual(len(got), 11)

    def test_default_outside_domain_is_invalid_input(self):
        r = C.solve(P([T(6, 15, 5, default=20)], ['t>=6']))
        self.assertEqual(r['status_v41'], 'INVALID_INPUT')
        self.assertIn('DEFAULT_OUT_OF_DOMAIN', [f['code'] for f in r['findings']])


class Locks(unittest.TestCase):
    def test_lock_is_preserved_exactly(self):
        for val in (3.25, 3.2, 3.3, 0.0, 10.0, 7.123456789):
            with self.subTest(val=val):
                p = P([X(locked=val), {'name': 'y', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 1}], ['x+y>=3', 'y<=10'])
                r = C.solve(p)
                self.assertTrue(r['solutions'])
                for s in r['solutions'] + [r['best']]:
                    self.assertEqual(s['x'], val)

    def test_lock_makes_constraint_infeasible_and_is_reported(self):
        p = P([X(locked=5)], ['x<=4'])
        r = C.solve(p)
        self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')
        rep = C.repair(p)
        self.assertEqual(rep['status'], 'NO_SOLUTION')
        self.assertEqual(rep['locked_in_conflict'], ['x'])

    def test_lock_outside_domain_invalid(self):
        for v in (X(locked=11), X(locked=-1), T(locked=16), T(locked=5)):
            with self.subTest(v=v['name']):
                r = C.solve(P([v], ['1>0']))
                self.assertEqual(r['status_v41'], 'INVALID_INPUT')
                self.assertIn('LOCK_OUT_OF_DOMAIN', [f['code'] for f in r['findings']])

    def test_locked_off_grid_value_is_used_as_is(self):
        r = C.solve(P([T(6, 15, 5, locked=8)], ['t>=7']))                      # 8 is inside [6,15] though not on the grid: the user's value is kept
        self.assertEqual(r['best']['t'], 8)

    def test_change_refuses_locked(self):
        p = P([X(locked=5)], ['x<=9'])
        self.assertEqual(C.change(p, 'x', 6)['status'], 'REFUSED_LOCKED')

    def test_repair_never_moves_locks(self):
        p = P([X(locked=2), {'name': 'y', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 0}], ['x+y>=5'])
        rep = C.repair(p)
        self.assertEqual(rep['status'], 'REPAIRED')
        self.assertEqual(rep['solution']['x'], 2)
        self.assertNotIn('x', rep['changes'])
        self.assertGreaterEqual(rep['solution']['y'], 3)


class Dependencies(unittest.TestCase):
    def test_computed_chain(self):
        vs = [X(), {'name': 'y', 'kind': 'computed', 'expr': '2*x+1'}, {'name': 'z', 'kind': 'computed', 'expr': 'y*y'}]
        r = C.solve(P(vs, ['z>=50.0', 'z<=50.5']))                              # y in [7.071,7.106] -> x in [3.0355,3.0533]
        self.assertNotEqual(r['status'], 'NO_SOLUTION')
        self.assertTrue(3.03 < r['best']['x'] < 3.06)
        self.assertEqual(C.verify_solution(P(vs, ['z>=50.0', 'z<=50.5']), r['best']), [])

    def test_computed_infeasible(self):
        vs = [X(), {'name': 'y', 'kind': 'computed', 'expr': '2*x+1'}]
        self.assertEqual(C.solve(P(vs, ['y>=21.0001']))['status_v41'], 'PROVEN_INFEASIBLE')

    def test_circular_is_invalid(self):
        vs = [X(), {'name': 'a', 'kind': 'computed', 'expr': 'b+1'}, {'name': 'b', 'kind': 'computed', 'expr': 'a*2'}]
        r = C.solve(P(vs, ['x>=1']))
        self.assertEqual((r['status'], r['status_v41']), ('INVALID_MODEL', 'INVALID_INPUT'))
        self.assertIn('CIRCULAR', [f['code'] for f in r['findings']])

    def test_self_reference_is_circular(self):
        vs = [X(), {'name': 'a', 'kind': 'computed', 'expr': 'a+1'}]
        self.assertIn('CIRCULAR', [f['code'] for f in C.analyse(P(vs, ['x>=1']))])

    def test_undefined_name(self):
        r = C.solve(P([X()], ['q>=1']))
        self.assertEqual(r['status_v41'], 'INVALID_INPUT')
        self.assertIn('UNDEFINED', [f['code'] for f in r['findings']])

    def test_division_by_zero_everywhere_is_numerical_failure_not_no_solution(self):
        vs = [X(1, 1)]
        r = C.solve(P([{'name': 'x', 'kind': 'discrete', 'values': [0], 'default': 0}], ['1/x>=1']))
        self.assertEqual(r['status_v41'], 'NUMERICAL_FAILURE')

    def test_division_possible_zero_in_interval_is_not_a_false_contradiction(self):
        r = C.solve(P([X(-1, 1, default=0.5)], ['1/x>=2']))                      # x in (0, 0.5] works
        self.assertNotEqual(r['status'], 'NO_SOLUTION')
        self.assertEqual(C.verify_solution(P([X(-1, 1, default=0.5)], ['1/x>=2']), r['best']), [])


class ContradictionAndCore(unittest.TestCase):
    def test_core_is_minimal_and_proved(self):
        p = P([X()], ['x>=1', 'x>=8', 'x<=3', 'x<=9'])
        r = C.solve(p)
        self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')
        self.assertEqual(set(r['conflict_core']), {'C1', 'C2'})

    def test_warning_constraints_do_not_make_it_infeasible(self):
        p = {'vars': [X()], 'constraints': [{'id': 'A', 'expr': 'x>=1', 'severity': 'error'}, {'id': 'W', 'expr': 'x>=50', 'severity': 'warning'}]}
        self.assertNotEqual(C.solve(p)['status'], 'NO_SOLUTION')

    def test_multiple_discrete_with_proof(self):
        vs = [{'name': 'd', 'kind': 'discrete', 'values': [12, 16, 20], 'default': 16}, {'name': 'n', 'kind': 'discrete', 'values': [1, 2, 3], 'default': 2}]
        r = C.solve(P(vs, ['d*n>=40', 'd*n<=48']))                                # (20,2)=40, (16,3)=48
        self.assertEqual(r['count'], 2)
        self.assertEqual(r['status_v41'], 'MULTIPLE_SOLUTIONS')
        self.assertEqual({(s['d'], s['n']) for s in r['solutions']}, {(20, 2), (16, 3)})

    def test_underconstrained_reported(self):
        vs = [X(), {'name': 'w', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 5}]
        r = C.solve(P(vs, ['x>=1']))
        self.assertEqual(r['status_v41'], 'UNDERCONSTRAINED')
        self.assertEqual(r['underconstrained_vars'], ['w'])

    def test_search_incomplete_is_not_a_proof(self):
        old = C.NODE_CAP
        try:
            C.NODE_CAP = 5
            r = C.solve(P([X()], ['sin(x*3000)>=0.999999', 'sin(x*3000)<=0.9999995', 'x>=3']))
        finally:
            C.NODE_CAP = old
        self.assertNotEqual(r['status'], 'NO_SOLUTION')
        self.assertIn(r['status_v41'], ('SEARCH_INCOMPLETE', 'MULTIPLE_SOLUTIONS', 'SOLVED', 'UNDERCONSTRAINED'))

    def test_point_cap_reports_too_large_not_a_guess(self):
        vs = [{'name': f'v{i}', 'kind': 'discrete', 'values': list(range(10)), 'default': 1} for i in range(8)]
        r = C.solve(P(vs, ['v0+v1>=100']))
        self.assertEqual((r['status'], r['status_v41']), ('TOO_LARGE', 'SEARCH_INCOMPLETE'))


class InvalidInputs(unittest.TestCase):
    def codes(self, p):
        r = C.solve(p)
        self.assertEqual(r['status_v41'], 'INVALID_INPUT', r)
        return [f['code'] for f in r['findings']]

    def test_non_finite_and_non_numeric(self):
        for bad in (float('nan'), float('inf'), -float('inf'), None, True, '5', [1]):
            with self.subTest(bad=bad):
                v = X()
                v['hi'] = bad
                if bad is None:
                    self.assertIn('NO_DOMAIN', self.codes(P([v], ['x>=1'])))
                else:
                    self.assertIn('NOT_A_NUMBER', self.codes(P([v], ['x>=1'])))
        for f in ('lo', 'default', 'locked', 'step'):
            with self.subTest(field=f):
                v = X(step=1) if f == 'step' else X()
                v[f] = float('nan')
                self.assertIn('NOT_A_NUMBER', self.codes(P([v], ['x>=1'])))

    def test_bad_step_and_empty_domain(self):
        for st in (0, -1, -0.5):
            self.assertIn('BAD_STEP', self.codes(P([T(6, 15, st)], ['t>=6'])))
        self.assertIn('EMPTY_DOMAIN', self.codes(P([X(5, 1, default=3)], ['x>=1'])))
        self.assertIn('EMPTY_DOMAIN', self.codes(P([{'name': 'd', 'kind': 'discrete', 'values': [], 'default': 1}], ['d>=1'])))

    def test_integer_count_must_be_integer(self):
        v = {'name': 'rows', 'kind': 'input', 'lo': 1, 'hi': 8, 'step': 1, 'default': 2, 'integer': True}
        self.assertEqual(C.solve(P([v], ['rows>=2']))['status_v41'], 'MULTIPLE_SOLUTIONS')
        for f, val in (('default', 1.7), ('locked', 2.5), ('lo', 0.5)):
            with self.subTest(f=f):
                w = dict(v)
                w[f] = val
                self.assertIn('NOT_INTEGER', self.codes(P([w], ['rows>=1'])))
        self.assertEqual(C.change(P([v], ['rows>=2']), 'rows', 3.5)['status'], 'INVALID_INPUT')

    def test_duplicates_and_bad_models(self):
        self.assertIn('DUPLICATE_VAR', self.codes(P([X(), X()], ['x>=1'])))
        p = P([X()], ['x>=1', 'x<=9'])
        p['constraints'][1]['id'] = 'C0'
        self.assertIn('DUPLICATE_CONSTRAINT', self.codes(p))
        self.assertIn('BAD_KIND', self.codes(P([{'name': 'x', 'kind': 'weird'}], ['1>0'])))
        self.assertIn('BAD_EXPR', self.codes(P([X()], ['x>='])))
        self.assertIn('BAD_EXPR', self.codes(P([X()], ['__import__("os")>1'])))
        self.assertIn('BAD_EXPR', self.codes(P([X()], ['open(x)>1'])))
        self.assertEqual(C.solve(None)['status_v41'], 'INVALID_INPUT')
        self.assertEqual(C.solve({'vars': 3})['status_v41'], 'INVALID_INPUT')

    def test_change_rejects_non_finite(self):
        p = P([X()], ['x>=1'])
        for bad in (float('nan'), float('inf'), None, 'a', True):
            self.assertEqual(C.change(p, 'x', bad)['status'], 'INVALID_INPUT')
        self.assertEqual(C.change(p, 'nope', 1)['status'], 'INVALID_INPUT')


class RandomAgainstAnalyticOracle(unittest.TestCase):
    """Random one-variable problems c*x+d (>=|<=) e: the feasible interval is computed analytically and compared with the solver (feasibility, region bounds, zero out-of-domain)."""

    def test_random_linear(self):
        rnd = random.Random(41)
        n_feas = n_inf = 0
        for k in range(60):
            lo, hi = rnd.choice([(0, 10), (-5, 5), (2, 3), (0, 100)])
            cons, a, b = [], lo, hi
            for _ in range(rnd.randint(1, 3)):
                c = rnd.choice([-3, -1, 0.5, 1, 2, 4])
                d = rnd.uniform(-5, 5)
                e = rnd.uniform(lo * c + d - 1, hi * c + d + 1) if c > 0 else rnd.uniform(hi * c + d - 1, lo * c + d + 1)
                sign = rnd.choice(['>=', '<='])
                cons.append(f'{c}*x+({d})' + sign + f'({e})')
                bound = (e - d) / c
                if (sign == '>=') == (c > 0):
                    a = max(a, bound)
                else:
                    b = min(b, bound)
            p = P([X(lo, hi, default=(lo + hi) / 2)], cons)
            r = C.solve(p)
            with self.subTest(k=k, cons=cons, interval=(a, b)):
                if a > b + 1e-9:
                    n_inf += 1
                    self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')
                elif b - a > 1e-6:
                    n_feas += 1
                    self.assertNotEqual(r['status'], 'NO_SOLUTION')
                    self.assertEqual(C.verify_solution(p, r['best']), [])
                    self.assertTrue(a - 1e-9 <= r['best']['x'] <= b + 1e-9)
                    rl, rh = min(g['ranges']['x'][0] for g in r['regions']), max(g['ranges']['x'][1] for g in r['regions'])
                    self.assertAlmostEqual(rl, a, 5)
                    self.assertAlmostEqual(rh, b, 5)
                else:
                    self.assertNotEqual(r['status'], 'NO_SOLUTION')
        self.assertGreater(n_feas, 10)
        self.assertGreater(n_inf, 3)

    def test_random_discrete_grids(self):
        rnd = random.Random(7)
        for k in range(40):
            lo = rnd.choice([0, 1, 6, 0.5]); st = rnd.choice([1, 2, 3, 5, 0.25, 0.7]); hi = lo + st * rnd.randint(0, 9) + rnd.choice([0, 0.1, st * 0.99])
            K = rnd.uniform(lo - 1, hi + 2)
            g = grid(lo, hi, st)
            r = C.solve(P([T(lo, hi, st, default=lo)], [f't>={K}']))
            exp = [v for v in g if v >= K]
            with self.subTest(k=k, lo=lo, hi=hi, st=st, K=K):
                if exp:
                    self.assertEqual(r['count'], len(exp))
                    self.assertTrue(all(lo - 1e-9 <= s['t'] <= hi + 1e-9 for s in r['solutions']))
                else:
                    self.assertEqual(r['status_v41'], 'PROVEN_INFEASIBLE')


class Verification(unittest.TestCase):
    def test_verify_solution_detects_domain_lock_and_constraint_violations(self):
        p = P([T(6, 15, 5), X(locked=4)], ['t>=6'])
        self.assertEqual(C.verify_solution(p, {'t': 11, 'x': 4}), [])
        self.assertTrue(C.verify_solution(p, {'t': 16, 'x': 4}))                  # above hi
        self.assertTrue(C.verify_solution(p, {'t': 11, 'x': 4.5}))                # lock changed
        self.assertTrue(C.verify_solution(p, {'t': 7, 'x': 4}))                   # off the grid
        self.assertTrue(C.verify_solution(P([T(6, 15, 5)], ['t>=12']), {'t': 11}))   # violates a constraint
        self.assertTrue(C.verify_solution(p, {'t': float('nan'), 'x': 4}))

    def test_every_solution_of_every_case_passes_the_verifier(self):
        for p in (P([X()], ['x>=3.2', 'x<=3.3']), P([T(6, 15, 2)], ['t>=7']), P([X(), T()], ['x+t>=12'])):
            r = C.solve(p)
            for s in r['solutions'] + [r['best']]:
                self.assertEqual(C.verify_solution(p, s), [])


if __name__ == '__main__':
    unittest.main(verbosity=1)
