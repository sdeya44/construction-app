#!/usr/bin/env python3
"""test_v41_kernel.py - V4.1 CAD environment: start-up self-check, behaviour with the Open CASCADE kernel, WITHOUT it (subprocess with OCP blocked),
and with a FAULTY kernel (a failing / lying boolean). Invariant: volume_exact is True only when every required kernel operation completed and the kernel
passed its known-result self-test; a failed operation is reported as COMPUTATION_FAILED, never as exact."""
import json, os, subprocess, sys, textwrap, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import occ_engine as OCC
import world3d as W3
import envcheck

HERE = os.path.dirname(os.path.abspath(__file__))
needs_kernel = unittest.skipUnless(OCC.available(), 'Open CASCADE (cadquery-ocp) not installed in this environment')


def clash_world(shift=5.0):
    W = W3.World()
    W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
    W.add(W3.Part('B', 'plate', (shift, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
    return W


def hole_world(dh):
    W = W3.World()
    W.add(W3.Part('P', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10, holes=[{'u': 20, 'v': 20, 'd': dh}]))
    W.bolt('b', (20, 20, -10), (0, 0, 1), 30, 16, ['P'])
    W.fit_bolts()
    return W


def run_without_kernel(code):
    """Run python code in a fresh interpreter in which `import OCP` fails (a machine without cadquery-ocp)."""
    prog = "import sys; sys.modules['OCP'] = None; sys.path.insert(0, %r)\n%s" % (HERE, textwrap.dedent(code))
    p = subprocess.run([sys.executable, '-B', '-c', prog], capture_output=True, text=True, timeout=300)
    if p.returncode not in (0, 1, 2):
        raise AssertionError(p.stderr[-800:])
    return p.returncode, p.stdout, p.stderr


class SelfCheck(unittest.TestCase):
    @needs_kernel
    def test_full_mode_with_kernel(self):
        r = envcheck.self_check()
        self.assertEqual(r['mode'], 'FULL', r['problems'])
        self.assertTrue(r['kernel']['self_test_ok'])
        self.assertTrue(r['kernel']['version'])
        self.assertGreaterEqual(len(r['kernel']['tests']), 5)
        self.assertTrue(all(t['ok'] for t in r['kernel']['tests']))
        self.assertTrue(r['capabilities']['exact_volumetric_verification_of_represented_solids'])
        self.assertFalse(r['capabilities']['real_rolled_section_fillets'])               # declared limits are part of the report
        self.assertEqual(r['problems'], [])

    def test_known_results_are_analytic(self):
        import math
        if not OCC.available():
            self.skipTest('no kernel')
        t = {x['name']: x for x in OCC.self_test(force=True)['tests']}
        self.assertAlmostEqual(t['plate with a through hole: volume']['expected'], 4000 - math.pi * 250, 6)
        self.assertEqual(t['boolean common of two overlapping cubes']['expected'], 500.0)

    def test_limited_mode_without_kernel(self):
        code, out, err = run_without_kernel("""
            import envcheck, json
            r = envcheck.self_check()
            print(json.dumps({k: r[k] for k in ('mode', 'kernel', 'capabilities', 'problems', 'statement')}))
            sys.exit(1)""")
        r = json.loads(out)
        self.assertEqual(r['mode'], 'LIMITED_NO_KERNEL')
        self.assertFalse(r['kernel']['available'])
        self.assertFalse(r['capabilities']['exact_volumetric_verification_of_represented_solids'])
        self.assertTrue(r['capabilities']['sampled_clash_check_6mm'])                        # the limited mode still works
        self.assertEqual(r['problems'], [])
        self.assertIn('LIMITED', r['statement'])

    def test_cli_exit_codes_and_json(self):
        p = subprocess.run([sys.executable, '-B', os.path.join(HERE, 'envcheck.py')], capture_output=True, text=True, timeout=300)
        self.assertIn(p.returncode, (0, 1))
        self.assertIn(json.loads(p.stdout)['mode'], ('FULL', 'LIMITED_NO_KERNEL'))


class WithoutKernel(unittest.TestCase):
    def test_check_is_declared_sampled_and_exact_is_blocked(self):
        code, out, err = run_without_kernel("""
            import world3d as W3, json
            def hw(dh):
                W = W3.World()
                W.add(W3.Part('P', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10, holes=[{'u': 20, 'v': 20, 'd': dh}]))
                W.bolt('b', (20, 20, -10), (0, 0, 1), 30, 16, ['P']); W.fit_bolts(); return W
            r = W3.check(hw(12))
            blocked = False
            try:
                W3.check(hw(18), exact=True)
            except RuntimeError as e:
                blocked = str(e)
            print(json.dumps({'status': r['status'], 'errors': r['errors'], 'volume_exact': r['volume_exact'], 'level': r['verification_level'], 'engine': r['engine'],
                              'nc': r['not_checked'][0], 'blocked': blocked, 'env': r['environment'], 'section_model': r['section_model']}))""")
        r = json.loads(out)
        self.assertFalse(r['volume_exact'])
        self.assertEqual(r['level'], 'SAMPLED')
        self.assertIn('HOLE_SMALLER_THAN_BOLT', r['errors'])                                # the rule-based checks work without a kernel
        self.assertIn('NOT performed', r['nc'])
        self.assertIn('no CAD kernel', r['nc'])
        self.assertTrue(r['blocked'] and 'exact volume check requested' in r['blocked'])    # exact verification required -> BLOCKED, not silently sampled
        self.assertFalse(r['env']['kernel_available'])
        self.assertIn('APPROXIMATED', r['section_model'])

    def test_connector_result_says_sampled_not_exact(self):
        code, out, err = run_without_kernel("""
            import shed, json
            r = shed.build('diag_rhs_rhs')
            print(json.dumps({'gv': r['geometry_verification'], 'exact': r['spatial']['volume_exact'], 'status': r['status']}))""")
        r = json.loads(out)
        self.assertIn('SAMPLED - NOT EXACT', r['gv'])
        self.assertFalse(r['exact'])

    def test_a_big_clash_is_still_found_by_sampling(self):
        code, out, err = run_without_kernel("""
            import world3d as W3, json
            W = W3.World()
            W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
            W.add(W3.Part('B', 'plate', (5, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
            print(json.dumps(W3.check(W)['errors']))""")
        self.assertIn('VOLUME_CLASH', json.loads(out))


@needs_kernel
class WithKernel(unittest.TestCase):
    def setUp(self):
        OCC._SELF.clear()

    def test_exact_is_reported_only_when_everything_completed(self):
        r = W3.check(clash_world())
        self.assertTrue(r['volume_exact'])
        self.assertEqual(r['verification_level'], 'EXACT_SOLIDS')
        self.assertIn('EXACT_CLASH', r['errors'])
        self.assertTrue(r['engine_stats']['completed'])
        self.assertTrue(r['environment']['kernel_self_test_ok'])
        self.assertTrue(r['environment']['kernel_version'])
        self.assertEqual(W3.check(clash_world(shift=40.0))['errors'], [])                  # touching/separate: no false clash
        self.assertNotIn('EXACT_CLASH', W3.check(clash_world(shift=39.9999))['errors'])    # 0.0001 mm overlap < 1 mm3 tolerance

    def test_empty_part_is_declared_not_a_failure(self):
        W = clash_world()
        W.add(W3.Part('C', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(10, 10), 5, notches=[(-1, -1, 11, 11)]))
        r = W3.check(W)
        self.assertTrue(r['volume_exact'])
        self.assertEqual(r['engine_stats']['empty_parts'], ['C'])

    def test_kernel_that_fails_booleans_at_start_up_is_rejected_by_the_self_test(self):
        class Dead:
            def __init__(self, *a): pass
            def IsDone(self): return False
        orig = OCC.BRepAlgoAPI_Common
        OCC.BRepAlgoAPI_Common = Dead
        try:
            OCC._SELF.clear()
            r = W3.check(clash_world())
            self.assertEqual((r['volume_exact'], r['verification_level']), (False, 'SAMPLED'))
            self.assertIn('self-test', r['engine'])
            with self.assertRaises(RuntimeError):
                W3.check(clash_world(), exact=True)
        finally:
            OCC.BRepAlgoAPI_Common = orig
            OCC._SELF.clear()

    def test_failed_boolean_is_never_reported_exact(self):
        class Dead:
            def __init__(self, *a): pass
            def IsDone(self): return False
            def Shape(self): raise RuntimeError('no shape')
        self.assertTrue(OCC.self_test(force=True)['ok'])                                   # the kernel passes its start-up self-test ...
        orig = OCC.BRepAlgoAPI_Common
        OCC.BRepAlgoAPI_Common = Dead                                                      # ... and then a boolean fails DURING the real check
        try:
            r = W3.check(clash_world())                                                    # auto: sampled fallback, declared
            self.assertFalse(r['volume_exact'])
            self.assertEqual(r['verification_level'], 'COMPUTATION_FAILED')
            self.assertIn('EXACT_COMPUTATION_FAILED', [i['code'] for i in r['issues']])
            self.assertIn('FAILED', r['not_checked'][0])
            self.assertIn('VOLUME_CLASH', r['errors'])                                      # the sampled fallback still finds the 35 mm overlap
            r = W3.check(clash_world(), exact=True)                                        # required exact: fail closed
            self.assertEqual(r['status'], 'FAIL')
            self.assertIn('EXACT_COMPUTATION_FAILED', r['errors'])
            self.assertFalse(r['volume_exact'])
        finally:
            OCC.BRepAlgoAPI_Common = orig

    def test_connector_geometry_verification_text_on_failure(self):
        import shed
        orig = OCC.BRepAlgoAPI_Common

        class Dead:
            def __init__(self, *a): pass
            def IsDone(self): return False
        self.assertTrue(OCC.self_test(force=True)['ok'])
        OCC.BRepAlgoAPI_Common = Dead
        try:
            r = shed.build('diag_rhs_rhs')
            self.assertTrue(r['geometry_verification'].startswith('COMPUTATION FAILED'))
            self.assertFalse(r['spatial']['volume_exact'])
        finally:
            OCC.BRepAlgoAPI_Common = orig

    def test_non_finite_volume_is_a_failure(self):
        orig = OCC._vol
        OCC._vol = lambda shape: float('nan')
        try:
            OCC._SELF.clear()
            self.assertFalse(OCC.self_test(force=True)['ok'])                              # the self-test itself notices
        finally:
            OCC._vol = orig
            OCC._SELF.clear()

    def test_lying_kernel_fails_the_self_test_and_is_not_used(self):
        orig = OCC._vol
        OCC._vol = lambda shape: 1.0                                                       # imports fine, computes wrongly
        try:
            OCC._SELF.clear()
            r = W3.check(clash_world())
            self.assertFalse(r['volume_exact'])
            self.assertEqual(r['verification_level'], 'SAMPLED')
            self.assertFalse(r['environment']['kernel_self_test_ok'])
            self.assertIn('self-test', r['engine'])
            self.assertIn('failed its self-test', r['not_checked'][0])
            with self.assertRaises(RuntimeError):
                W3.check(clash_world(), exact=True)
            self.assertEqual(envcheck.self_check()['mode'], 'KERNEL_FAULTY')
        finally:
            OCC._vol = orig
            OCC._SELF.clear()

    def test_exact_flag_false_means_sampled(self):
        r = W3.check(hole_world(18), exact=False)
        self.assertFalse(r['volume_exact'])
        self.assertEqual(r['verification_level'], 'SAMPLED')

    def test_hole_clearance_and_interference(self):
        good, bad = W3.check(hole_world(18)), W3.check(hole_world(12))
        self.assertNotIn('EXACT_BOLT_INTERFERENCE', good['errors'])
        self.assertIn('EXACT_BOLT_INTERFERENCE', bad['errors'])
        iv = [i for i in bad['issues'] if i['code'] == 'EXACT_BOLT_INTERFERENCE'][0]
        import math
        self.assertAlmostEqual(iv['volume_mm3'], math.pi * (8 ** 2 - 6 ** 2) * 10, delta=1.0)      # analytic shared volume

    def test_occ_volume_failure_is_none_not_zero(self):
        orig = OCC.part_solid
        OCC.part_solid = lambda P: (_ for _ in ()).throw(RuntimeError('boom'))
        try:
            self.assertIsNone(OCC.volume(clash_world(), 'A'))
        finally:
            OCC.part_solid = orig


if __name__ == '__main__':
    unittest.main(verbosity=1)
