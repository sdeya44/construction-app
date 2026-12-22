#!/usr/bin/env python3
"""test_v41_loads.py - V4.1 load matching (highest priority defect). Reported V4 defect: D01 with loads={'D1':50000,'D-2':400000} returned PASS_CHECKED_ONLY
max_util 0.511 because the 400 kN load on the (non-existent) element 'D-2' was silently ignored and D2 silently got 0. Expected values are derived from the
specification (BLOCKED when a load cannot be matched / a required load is missing) or from the same connector with the correct ids, never from the code under test."""
import copy, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import loadmatch as LM
import new_connectors as N
import node3d, shed, shed_strength as SS, strength

SPEC = {s['id']: s for s in N.SPECS}


def d(spec_id, loads, mutate=None):
    s = copy.deepcopy(SPEC[spec_id])
    s['loads'] = loads
    if mutate:
        mutate(s)
    return N.build(s)


def codes(r):
    return [i['code'] for i in (r.get('load_matching') or {}).get('issues', [])]


class ReportedDefect(unittest.TestCase):
    def test_D01_correct_ids_fails_with_the_real_utilisation(self):
        r = d('D01', {'D1': 50000, 'D2': 400000})
        self.assertEqual(r['status'], 'FAIL')
        self.assertEqual(r['engineering_status'], 'FAIL')
        self.assertAlmostEqual(r['strength']['max_util'], 4.09, 1)

    def test_D01_wrong_id_is_blocked_not_passed(self):
        r = d('D01', {'D1': 50000, 'D-2': 400000})
        self.assertNotEqual(r['status'], 'PASS_CHECKED_ONLY')
        self.assertEqual(r['strength']['status'], 'BLOCKED')
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        self.assertIsNone(r['strength']['max_util'])
        self.assertEqual(r['load_matching']['unknown'], ['D-2'])
        self.assertEqual(r['load_matching']['missing'], ['D2'])
        self.assertIn("did you mean 'D2'", r['strength']['error'])
        self.assertEqual(r['geometry_status'], 'GEOMETRY_OK')                      # geometry is reported separately and stays valid
        self.assertEqual(r['spatial']['errors'], [])


class MatchingCases(unittest.TestCase):
    def test_missing_load_blocks(self):
        r = d('D01', {'D1': 50000})
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        self.assertEqual(r['load_matching']['missing'], ['D2'])
        self.assertIn('MISSING_LOAD', codes(r))

    def test_explicit_zero_is_accepted_and_reported_not_checked(self):
        r = d('D01', {'D1': 50000, 'D2': 0})
        self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY')
        self.assertEqual(r['load_matching']['explicit_zero'], ['D2'])
        self.assertTrue(any('D2' in x and 'explicit zero' in x for x in r['strength']['not_checked']))
        self.assertEqual(r['strength']['load_trace']['D2'], [])
        self.assertTrue(all(not c['id'].startswith('D2') for c in r['strength']['checks']))

    def test_missing_is_not_the_same_as_explicit_zero(self):
        a, b = d('D01', {'D1': 50000}), d('D01', {'D1': 50000, 'D2': 0})
        self.assertEqual(a['engineering_status'], 'BLOCKED')
        self.assertEqual(b['engineering_status'], 'PASS_CHECKED_ONLY')

    def test_near_miss_ids(self):
        for bad in ('d2', ' D2', 'D2 ', 'D_2', 'D-2', 'D02', 'd-2'):
            with self.subTest(bad=bad):
                r = d('D01', {'D1': 50000, bad: 400000})
                self.assertEqual(r['engineering_status'], 'BLOCKED')
                self.assertEqual(r['load_matching']['unknown'], [bad])
                self.assertIn('UNKNOWN_LOAD_ID', codes(r))

    def test_extra_unknown_load_blocks_even_when_all_required_present(self):
        r = d('D01', {'D1': 50000, 'D2': 20000, 'D3': 400000})
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        self.assertEqual(r['load_matching']['unknown'], ['D3'])

    def test_units(self):
        a = d('D01', {'D1': 50000, 'D2': 400000})
        b = d('D01', {'D1': {'value': 50, 'unit': 'kN'}, 'D2': {'value': 400, 'unit': 'kN'}})
        self.assertAlmostEqual(a['strength']['max_util'], b['strength']['max_util'], 9)
        for bad in ({'value': 400, 'unit': 'tonne'}, {'value': 400, 'unit': 'kg'}, {'value': 400, 'unit': ''}, {'value': 400, 'unit': 'kNm'}, {'value': 400, 'unit': None}):
            with self.subTest(bad=bad):
                r = d('D01', {'D1': 50000, 'D2': bad})
                self.assertEqual(r['engineering_status'], 'BLOCKED')
                self.assertIn('INVALID_UNIT', codes(r))

    def test_small_load_warning_for_probable_kN_given_as_N(self):
        r = d('D01', {'D1': 50, 'D2': 40})
        self.assertIn('SMALL_LOAD', codes(r))
        self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY')                       # warning only: the number is taken as N as documented

    def test_non_numbers_are_blocked(self):
        for bad in (float('nan'), float('inf'), -float('inf'), None, True, '50000', [1], {'value': 'x'}, {'value': float('nan')}, {'valeu': 5}):
            with self.subTest(bad=repr(bad)):
                r = d('D01', {'D1': 50000, 'D2': bad})
                self.assertEqual(r['engineering_status'], 'BLOCKED')
                self.assertIn('LOAD_NOT_A_NUMBER', codes(r))

    def test_loads_container(self):
        for bad in ([('D1', 5)], 'D1=5', 5, set()):
            r = shed.build('diag_rhs_rhs', loads=bad)
            self.assertEqual(r['engineering_status'], 'BLOCKED')
            self.assertIn('LOADS_NOT_A_DICT', codes(r))
        self.assertEqual(shed.build('diag_rhs_rhs', loads={})['engineering_status'], 'BLOCKED')

    def test_no_loads_given_is_not_requested_not_success(self):
        r = d('D01', None)
        self.assertEqual(r['engineering_status'], 'NOT_REQUESTED')
        self.assertEqual(r['strength']['status'], 'GEOMETRY_ONLY')
        self.assertNotEqual(r['status'], 'PASS_CHECKED_ONLY')

    def test_direction_and_sign(self):
        t = d('D01', {'D1': {'value': 50, 'unit': 'kN', 'direction': 'tension'}, 'D2': 20000})
        c = d('D01', {'D1': {'value': 50, 'unit': 'kN', 'direction': 'compression'}, 'D2': 20000})
        s = d('D01', {'D1': -50000, 'D2': 20000})
        self.assertEqual(t['load_matching']['blocked'], False)
        self.assertTrue(any(x['id'] == 'D1:whitmore' for x in t['strength']['checks']))              # tension: net section + Whitmore examined
        self.assertFalse(any(x['id'] == 'D1:whitmore' for x in c['strength']['checks']))
        self.assertTrue(any('compression' in x and 'D1' in x for x in c['strength']['not_checked']))   # compression: buckling declared NOT examined
        self.assertEqual([x['id'] for x in c['strength']['checks']], [x['id'] for x in s['strength']['checks']])   # -50 kN == compression 50 kN
        bad = d('D01', {'D1': {'value': -50, 'unit': 'kN', 'direction': 'tension'}, 'D2': 20000})
        self.assertIn('SIGN_CONFLICT', codes(bad))
        self.assertEqual(bad['engineering_status'], 'BLOCKED')
        self.assertIn('INVALID_DIRECTION', codes(d('D01', {'D1': {'value': 5, 'unit': 'kN', 'direction': 'up'}, 'D2': 20000})))

    def test_force_direction_change_changes_the_result(self):
        a = d('D01', {'D1': 50000, 'D2': 40000})
        b = d('D01', {'D1': -50000, 'D2': -40000})
        self.assertNotEqual([c['id'] for c in a['strength']['checks']], [c['id'] for c in b['strength']['checks']])

    def test_high_load_is_a_real_failure(self):
        r = d('D01', {'D1': 50000, 'D2': 900000})
        self.assertEqual((r['status'], r['engineering_status']), ('FAIL', 'FAIL'))
        self.assertGreater(r['strength']['max_util'], 1.0)

    def test_element_renamed_after_creation(self):
        def rename(s):
            s['elements'] = [{**e, 'id': {'D1': 'X1', 'D2': 'X2'}[e['id']]} for e in s['elements']]
        r = d('D01', {'D1': 50000, 'D2': 40000}, rename)                                    # loads still use the old ids
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        self.assertEqual(sorted(r['load_matching']['unknown']), ['D1', 'D2'])
        self.assertEqual(sorted(r['load_matching']['missing']), ['X1', 'X2'])
        ok = d('D01', {'X1': 50000, 'X2': 40000}, rename)
        self.assertEqual(ok['engineering_status'], 'PASS_CHECKED_ONLY')
        ref = d('D01', {'D1': 50000, 'D2': 40000})
        self.assertAlmostEqual(ok['strength']['max_util'], ref['strength']['max_util'], 9)      # renaming changes nothing physical

    def test_add_and_remove_element(self):
        def add(s):
            s['elements'] = s['elements'] + [{'id': 'D3', 'section': 'FL80x10', 'axis': N.u(0.3, 0.4, 0.86), 'n': 2, 'at': (200, 0)}]
        r = d('D01', {'D1': 50000, 'D2': 40000}, add)
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        self.assertEqual(r['load_matching']['missing'], ['D3'])
        self.assertEqual(d('D01', {'D1': 50000, 'D2': 40000, 'D3': 30000}, add)['engineering_status'], 'PASS_CHECKED_ONLY')

        def drop(s):
            s['elements'] = s['elements'][:1]
        r = d('D01', {'D1': 50000, 'D2': 40000}, drop)
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        self.assertEqual(r['load_matching']['unknown'], ['D2'])
        self.assertEqual(d('D01', {'D1': 50000}, drop)['engineering_status'], 'PASS_CHECKED_ONLY')

    def test_multi_element_node(self):
        full = {'A': 45000.0, 'B': -45000.0, 'C': 20000.0}
        r = d('D02', full)
        self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY')
        self.assertEqual(sorted(r['strength']['load_trace']), ['A', 'B', 'C'])
        for k in 'ABC':
            self.assertTrue(r['strength']['load_trace'][k], k)
        for drop in 'ABC':
            with self.subTest(drop=drop):
                self.assertEqual(d('D02', {k: v for k, v in full.items() if k != drop})['engineering_status'], 'BLOCKED')
        self.assertEqual(d('D02', {**full, 'E': 1000.0})['engineering_status'], 'BLOCKED')

    def test_traceability_names_the_checks_each_load_influenced(self):
        r = d('D01', {'D1': 50000, 'D2': 40000})
        tr = r['strength']['load_trace']
        self.assertTrue(all(c.startswith('D1') or 'host-weld' in c for c in tr['D1']), tr)
        self.assertTrue(any(c.startswith('D1:') for c in tr['D1']) and any(c.startswith('D2:') for c in tr['D2']))
        self.assertFalse(set(c for c in tr['D1'] if c.startswith('D')) & set(c for c in tr['D2'] if c.startswith('D')))
        self.assertTrue(r['strength']['bound_to']['signature'])

    def test_geometry_failure_still_reports_the_load_problem(self):
        def clash(s):                                        # two lugs 10 mm apart: real EXACT_CLASH
            s['elements'][0]['at'], s['elements'][1]['at'] = (0, 0), (10, 0)
        r = d('D01', {'D1': 50000, 'D-2': 40000}, clash)
        self.assertEqual(r['geometry_status'], 'FAIL')
        self.assertEqual(r['status'], 'FAIL')
        self.assertEqual(r['engineering_status'], 'NOT_RUN_GEOMETRY_FAILED')              # no engineering result is produced on a failed geometry ...
        self.assertEqual(r['load_matching']['unknown'], ['D-2'])                          # ... but the wrong id is still reported

    def test_stale_result_is_detected(self):
        r = d('D01', {'D1': 50000, 'D2': 40000})
        self.assertTrue(LM.is_current(r))
        r['params'] = dict(r['params'], t=20.0)
        self.assertFalse(LM.is_current(r))
        r2 = d('D01', {'D1': 50000, 'D2': 40000})
        r2['info']['elements']['D1']['section'] = 'FL80x16'
        self.assertFalse(LM.is_current(r2))


class MaterialKeys(unittest.TestCase):
    def test_grade_keys_are_not_loads_and_are_validated(self):
        r = d('D01', {'D1': 50000, 'D2': 40000, 'grade': 'S355', 'bolt_grade': '10.9'})
        self.assertEqual(r['load_matching']['unknown'], [])
        self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY')
        self.assertEqual(r['strength']['assumptions_defaults'], {})
        base = d('D01', {'D1': 50000, 'D2': 40000})
        self.assertEqual(base['strength']['assumptions_defaults'], {'grade': 'S275', 'bolt_grade': '8.8'})            # defaults are REPORTED, not hidden
        self.assertLess(r['strength']['max_util'], base['strength']['max_util'])
        for bad in ({'grade': 'S999'}, {'grade': None}, {'bolt_grade': '9.9'}, {'bolt_grade': 8.8}, {'grades': {'D1': 'zzz'}}, {'grades': 'S355'}):
            with self.subTest(bad=bad):
                rr = d('D01', {'D1': 50000, 'D2': 40000, **bad})
                self.assertEqual(rr['engineering_status'], 'BLOCKED')
                self.assertIn('UNKNOWN_GRADE', codes(rr))


class KeyModeConnectors(unittest.TestCase):
    OK = {'diag_rhs_rhs': {'D': 100000}, 'diag_knife_slot': {'D': 100000}, 'b_bracing': {'F': 40000}, 'node_multi': {'D1': 30000, 'D2': -30000, 'H': 20000},
          'diag_rhs_heb': {'F': 100000}, 'diag_two_hplates': {'F': 80000}, 'sloped_beam_column': {'V': 60000, 'N': 10000, 'M': 80e6},
          'ridge_unequal': {'V': 40000, 'N': 5000, 'M': 60e6}, 'peta_on_sloped_beam': {'Fn': 8000, 'Fs': 3000}, 'beam_continuation': {'M': 80e6, 'V': 60000, 'N': 0}}

    def test_all_ten_pass_with_complete_loads(self):
        for name, ld in self.OK.items():
            with self.subTest(name=name):
                r = shed.build(name, loads=ld)
                self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY', r['strength'].get('error'))
                self.assertEqual(r['load_matching']['unknown'], [])
                for k in r['strength']['load_trace']:
                    if ld[k] != 0:
                        self.assertTrue(r['strength']['load_trace'][k], (name, k))

    def test_every_supplied_load_that_is_renamed_blocks(self):
        """ZERO silently vanishing loads: for every connector and every load key, a misspelt key must be BLOCKED, never computed without it."""
        n = 0
        for name, ld in self.OK.items():
            for k in ld:
                with self.subTest(name=name, key=k):
                    bad = {(k + 'x' if kk == k else kk): v for kk, v in ld.items()}
                    r = shed.build(name, loads=bad)
                    n += 1
                    self.assertEqual(r['engineering_status'], 'BLOCKED', (name, k))
                    self.assertNotIn(r['status'], ('PASS_CHECKED_ONLY',))
                    self.assertIn(k + 'x', r['load_matching']['unknown'])
        self.assertGreaterEqual(n, 18)

    def test_every_required_load_removed_blocks(self):
        for name, ld in self.OK.items():
            for k in ld:
                with self.subTest(name=name, key=k):
                    r = shed.build(name, loads={kk: v for kk, v in ld.items() if kk != k})
                    self.assertEqual(r['engineering_status'], 'BLOCKED')
                    self.assertIn(k, r['load_matching']['missing'])

    def test_explicit_zero_moment_action_is_allowed_when_written(self):
        r = shed.build('beam_continuation', loads={'M': 80e6, 'V': 60000, 'N': 0})
        self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY')
        self.assertEqual(r['load_matching']['explicit_zero'], ['N'])
        self.assertEqual(shed.build('beam_continuation', loads={'M': 80e6, 'V': 60000})['engineering_status'], 'BLOCKED')   # N missing != N = 0

    def test_moment_units(self):
        a = shed.build('sloped_beam_column', loads={'V': 60000, 'N': 10000, 'M': 80e6})
        b = shed.build('sloped_beam_column', loads={'V': {'value': 60, 'unit': 'kN'}, 'N': 10000, 'M': {'value': 80, 'unit': 'kNm'}})
        self.assertAlmostEqual(a['strength']['max_util'], b['strength']['max_util'], 9)
        bad = shed.build('sloped_beam_column', loads={'V': 60000, 'N': 10000, 'M': {'value': 80, 'unit': 'kN'}})            # kN is not a moment unit
        self.assertEqual(bad['engineering_status'], 'BLOCKED')
        self.assertIn('INVALID_UNIT', codes(bad))

    def test_too_big_load_is_a_real_fail(self):
        r = shed.build('diag_rhs_rhs', loads={'D': 900000})
        self.assertEqual((r['status'], r['engineering_status']), ('FAIL', 'FAIL'))


class OtherPaths(unittest.TestCase):
    def test_node3d_direct_and_free_node(self):
        host = SPEC['D01']['host']
        els = SPEC['D01']['elements']
        kw = SPEC['D01']['kw']
        r = node3d.build_node3d(host, els, loads={'D1': 50000, 'D2': 40000}, **kw)
        self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY')
        r = node3d.build_node3d(host, els, loads={'D1': 50000, 'D3': 40000}, **kw)
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        s9 = SPEC['D09']
        r = shed.build_free_node(s9['elements'], s9['host'], loads={**s9['loads'], 'Zed': 5000.0}, **s9['kw'])
        self.assertEqual(r['engineering_status'], 'BLOCKED')
        r = shed.build_free_node(s9['elements'], s9['host'], loads=s9['loads'], **s9['kw'])
        self.assertEqual(r['engineering_status'], 'PASS_CHECKED_ONLY')

    def test_every_D_connector_blocks_on_a_misspelt_load(self):
        n = 0
        for s in N.SPECS:
            k = next(iter(s['loads']))
            bad = {(k + '_' if kk == k else kk): v for kk, v in s['loads'].items()}
            with self.subTest(spec=s['id']):
                r = d(s['id'], bad)
                n += 1
                self.assertEqual(r['engineering_status'], 'BLOCKED', s['id'])
                self.assertNotEqual(r['status'], 'PASS_CHECKED_ONLY')
        self.assertGreaterEqual(n, 10)

    def test_plate_connection_requires_every_action(self):
        import cdl, topologies as T
        det = T.fin_plate(host_face='web')
        sc = cdl.section_scope('IPE300', 'HEB300', 90)
        res = cdl.solve(det, sc)
        full = strength.fin_loads(60000.0, 60.0)
        ok = strength.check_plate_connection(res, sc, full)
        self.assertEqual(ok['load_matching']['unknown'], [])
        for k in ('V', 'H', 'M_bolt', 'M_weld'):
            with self.subTest(missing=k):
                with self.assertRaises(ValueError):
                    strength.check_plate_connection(res, sc, {kk: v for kk, v in full.items() if kk != k})
        with self.assertRaises(ValueError):
            strength.check_plate_connection(res, sc, {**full, 'Mbolt': 5.0})
        zero = strength.check_plate_connection(res, sc, {'V': 0.0, 'H': 60e3, 'M_bolt': 0.0, 'M_weld': 0.0})
        self.assertEqual(zero['load_matching']['explicit_zero'], ['V', 'M_bolt', 'M_weld'])
        u = strength.check_plate_connection(res, sc, {'V': {'value': 60, 'unit': 'kN'}, 'H': 0, 'M_bolt': {'value': 3.6, 'unit': 'kNm'}, 'M_weld': {'value': 3.6, 'unit': 'kNm'}})
        v = strength.check_plate_connection(res, sc, {'V': 60000, 'H': 0, 'M_bolt': 3.6e6, 'M_weld': 3.6e6})
        self.assertEqual([c['demand'] for c in u['checks']], [c['demand'] for c in v['checks']])


if __name__ == '__main__':
    unittest.main(verbosity=1)
