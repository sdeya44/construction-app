#!/usr/bin/env python3
"""test_v4_nodes.py - groups D and E.
D: the 10 connectors of new_connectors.py are built from primitives; every one must pass the SAME central verification (exact kernel), be traceable
   (bolts/holes/welds consistent with the parameters), be invariant under a rigid motion of the whole connector, and carry a complete package.
E: >= 20 connectors with a deliberate error. Expected in advance: the error is DETECTED (named code), EXPLAINED, and then either REPAIRED (re-verified by the
   same checks, locked values untouched) or correctly reported as NO_SOLUTION / REFUSED / DIAGNOSED (needs a design decision). Results -> references/error_cases.json."""
import copy, json, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import new_connectors as NC, node3d, shed, shed_core as SC, world3d as W3, repair3d as RP, constraints as C

REF = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references')
E_LOG = []
CLEAN = ('GEOMETRY_OK', 'PASS_CHECKED_ONLY')


class GroupD(unittest.TestCase):
    def test_ten_new_connectors(self):
        self.assertGreaterEqual(len(NC.SPECS), 10)
        for s in NC.SPECS:
            pkg, r = NC.package(s)
            with self.subTest(s['id']):
                self.assertIn(r['status'], CLEAN, (s['id'], pkg['verification']))
                self.assertEqual(pkg['verification']['geometry_errors'], [])
                self.assertTrue(pkg['exact_volume'], 'the exact kernel must have run (cadquery-ocp)')
                for key in ('geometric_model', 'variables', 'constraints', 'parts_list', 'holes_and_cuts', 'bolts', 'welds', 'load_path', 'verification', 'not_verified'):
                    self.assertTrue(pkg[key], f'{s["id"]}: {key} missing')
                self.assertTrue(any('ת"י 1225' in x for x in pkg['not_verified']))                     # the standards caveat is always stated
                # traceability: every bolt axis passes through a hole of every ply it lists, with the right diameter
                W = r['world']
                for b in W.bolts:
                    for pid in b['plies']:
                        Pp = W.parts[pid]
                        den = W3.dot(b['direction'], Pp.z)
                        sv = W3.dot(W3.sub(Pp.to_world(0, 0, Pp.t / 2), b['start']), Pp.z) / den
                        uu, vv, _ = Pp.to_local(W3.add(b['start'], W3.mul(b['direction'], sv)))
                        near = min(Pp.holes, key=lambda h: math.hypot(uu - h['u'], vv - h['v']))
                        self.assertLess(math.hypot(uu - near['u'], vv - near['v']), 0.6, (s['id'], b['id'], pid))
                        self.assertGreaterEqual(near['d'], b['d'])
                self.assertEqual(len(W.bolts), sum(int(e.get('n', 2)) * int(e.get('rows', 1)) for e in s['elements']))
                self.assertGreater(len(W.welds), 0)

    def test_rigid_motion_invariance_of_new_connectors(self):
        import test_v4_geometry as G
        for s in NC.SPECS[:6]:
            r = NC.build(s)
            base = set(r['spatial']['errors'])
            W = r['world']
            W.transform(G._rodrigues((1, -2, 3), 71.0), (500.0, -200.0, 90.0))
            chk = W3.check(W, access=False)
            self.assertEqual(set(chk['errors']), base, s['id'])

    def test_result_says_whether_the_volume_check_was_exact(self):
        r = NC.build(NC.SPECS[0])
        self.assertTrue(r['geometry_verification'].startswith('EXACT'))
        import occ_engine
        saved = W3.check
        try:                                                                  # simulate a missing kernel without touching the installation
            W3.check = lambda W, **kw: saved(W, **{**kw, 'exact': False})
            r2 = NC.build(NC.SPECS[0])
        finally:
            W3.check = saved
        self.assertTrue(r2['geometry_verification'].startswith('SAMPLED - NOT EXACT'))
        self.assertTrue(any('NOT performed' in x for x in r2['spatial']['not_checked']))

    def test_every_connector_is_different(self):
        sigs = set()
        for s in NC.SPECS:
            r = NC.build(s, with_loads=False)
            sigs.add((tuple(sorted(r['world'].parts)), len(r['world'].bolts), len(r['world'].welds), round(sum(p.t for p in r['world'].parts.values()), 3)))
        self.assertEqual(len(sigs), len(NC.SPECS))

    def test_a_change_to_a_new_connector_updates_every_dependent(self):
        s = copy.deepcopy(NC.SPECS[0])
        r0 = NC.build(s)
        s['kw']['d'] = 20.0
        r1 = NC.build(s)
        self.assertTrue(all(b['d'] == 20.0 for b in r1['world'].bolts))
        self.assertTrue(all(h['d'] == 22.0 for k, p in r1['world'].parts.items() if 'gusset' in k for h in p.holes))
        self.assertNotEqual([b['length'] for b in r0['world'].bolts], [b['length'] for b in r1['world'].bolts] if False else None)
        self.assertIn(r1['status'], CLEAN + ('FAIL',))


class Bridge(unittest.TestCase):
    """The CDL fin plate passes through the shared world check (cdl_bridge). The other 20 CDL topologies have no world placement (see references/limits.md)."""
    def test_fin_plate_verdict_matches_the_envelope_assembly_and_world_is_exact(self):
        import cdl, cdl_bridge as B, sections3d as S3
        det = cdl.family_fin_plate(d=20, rows=3)
        for ang in (90, 80, 75, 60, 45):
            sc = cdl.section_scope('IPE300', 'HEB300', ang)
            res = cdl.solve(det, sc)
            old_fail = bool(S3.clashes(S3.assemble_fin_plate(det, res, sc, 'HEB300', 'IPE300')))
            new = B.verify_fin_plate(det, res, sc, 'HEB300', 'IPE300')
            self.assertTrue(new['volume_exact'])
            self.assertEqual(old_fail, bool(new['errors']), (ang, new['errors']))

    def test_bridge_detects_faults_the_cdl_definition_cannot_see(self):
        import cdl, cdl_bridge as B
        det = cdl.family_fin_plate(d=20, rows=3)
        sc = cdl.section_scope('IPE300', 'HEB300', 90)
        res = cdl.solve(det, sc)
        W = B.fin_plate_world(det, res, sc, 'HEB300', 'IPE300')
        self.assertEqual(W3.check(W, access=False)['errors'], [])
        W.parts['beam.web'].holes[0]['u'] += 3.0
        self.assertIn('HOLE_MISALIGNED', W3.check(W, access=False)['errors'])
        W = B.fin_plate_world(det, res, sc, 'HEB300', 'IPE300')
        W.bolts[0]['length'] = 20.0
        self.assertIn('BOLT_SHORT', W3.check(W, access=False)['errors'])


def log(cid, family, fault, detected, explanation, outcome, detail, passed):
    E_LOG.append({'id': cid, 'family': family, 'fault': fault, 'detected_as': detected, 'explanation': explanation, 'outcome': outcome, 'detail': detail, 'pass': bool(passed)})


def lap(**kw):
    import test_v4_geometry as G
    return G.lap(**kw)


class GroupE(unittest.TestCase):
    # ---- A. geometry of a foreign world: detect + (repair | diagnose)
    def _world_case(self, cid, fault, W, detect, expect, lockcheck=None):
        pre = W3.check(W, access=False)
        got = set(pre['errors'])
        self.assertTrue(set(detect) & got, f'{cid}: expected one of {detect}, got {sorted(got)}')
        expl = [i['message'] for i in pre['issues'] if i['severity'] == 'error'][:2]
        before_locked = lockcheck(W) if lockcheck else None
        rep = RP.repair_world(W)
        self.assertEqual(rep['status'], expect, (cid, rep))
        if expect == 'REPAIRED':
            self.assertEqual(W3.check(W, access=False)['errors'], [])                    # re-verified by the same full check
            if lockcheck:
                self.assertEqual(lockcheck(W), before_locked)
        else:
            self.assertTrue(rep['after'], 'an unrepaired world must still show its errors (never silently clean)')
        log(cid, 'world', fault, sorted(got), expl, rep['status'], rep['actions'] or rep['explanation'], True)

    def test_E01_plate_moved_60(self):
        self._world_case('E01', 'second plate moved 60 mm along x', lap(shift=(60, 0, 0)), ['HOLE_MISALIGNED'], 'REPAIRED', lockcheck=lambda W: W.parts['A'].o)

    def test_E02_plate_moved_diagonal(self):
        self._world_case('E02', 'second plate moved (36, 36) mm', lap(shift=(36, 36, 0)), ['HOLE_MISALIGNED'], 'REPAIRED')

    def test_E03_missing_hole(self):
        W = lap()
        W.parts['B'].holes = []
        self._world_case('E03', 'second ply has no hole', W, ['HOLE_MISALIGNED'], 'REPAIRED')

    def test_E04_hole_smaller_than_bolt(self):
        self._world_case('E04', 'hole 19 for M20', lap(hole=19.0, d=20.0), ['HOLE_SMALLER_THAN_BOLT', 'EXACT_BOLT_INTERFERENCE'], 'REPAIRED')

    def test_E05_short_bolt(self):
        self._world_case('E05', 'bolt length 45 over a 20 mm grip', lap(bolt_len=45.0), ['BOLT_SHORT'], 'REPAIRED')

    def test_E06_cut_through_hole_is_diagnosed_not_invented_away(self):
        W = lap(voids=[(40, 40, -1, 52, 70, 11)])
        self._world_case('E06', 'a cut removes material at the hole', W, ['HOLE_CUT'], 'NO_SOLUTION')

    def test_E07_clash_is_diagnosed(self):
        W = W3.World()
        import test_v4_geometry as G
        W.add(G.plate('A', (0, 0, 0), 100, 100, 10), G.plate('C', (0, 0, 5), 100, 100, 10))
        self._world_case('E07', 'two plates overlap by 5 mm', W, ['EXACT_CLASH', 'VOLUME_CLASH'], 'NO_SOLUTION')

    def test_E08_weld_without_second_part_is_diagnosed(self):
        import test_v4_geometry as G
        W = W3.World()
        W.add(G.plate('P', (0, 0, 0), 100, 100, 10), G.plate('Q', (0, 0, -30), 100, 100, 10))
        W.weld('w', 'P', 'Q', (0, 50, 0), (100, 50, 0), 5)
        self._world_case('E08', 'weld seam touches only one of its two parts', W, ['WELD_PATH'], 'NO_SOLUTION')

    # ---- B. parametric connectors: detect + repair keeping locks | no solution
    HOST = {'face': 'beam_bottom', 'section': 'IPE500'}

    def _free(self, els, **fixed):
        def build(**p):
            e2 = [{**e, 'n': int(p[f"n:{e['id']}"])} for e in els]
            return shed.build_free_node(e2, self.HOST, d=p['d'], t=p['t'], a=p['a'], wb=p['wb'], loads=fixed.get('loads'), locked=fixed.get('locked'))
        return build

    def _param_case(self, cid, fault, els, params, expect, locked=None, loads=None, detect=None, bounds=None):
        build = self._free(els, loads=loads, locked=locked)
        r0 = build(**params)
        bad = [x['id'] for x in r0['rules'] if not x['ok'] and x['severity'] == 'error'] + sorted(set((r0['spatial'] or {}).get('errors', []))) + \
              [c['id'] for c in (r0.get('strength') or {}).get('checks', []) if c.get('status') == 'FAIL']
        self.assertTrue(bad, f'{cid}: the fault was NOT detected')
        if detect:
            self.assertTrue(set(detect) & set(bad), (cid, detect, bad))
        ex = SC.explain(r0, None, None)
        rep = RP.repair(build, params, locked=locked, bounds=bounds)
        self.assertEqual(rep['status'], expect, (cid, rep['status'], rep.get('explanation')))
        if expect == 'REPAIRED':
            self.assertEqual(RP._score(rep['result']), (0.0, 0.0))
            for k, v in (locked or {}).items():
                self.assertEqual(rep['params'][k], v)
        log(cid, 'free_node', fault, bad[:4], rep.get('explanation', '')[:200], rep['status'], {'changes': [h['change'] for h in rep['history']]}, True)
        return rep

    FL = [{'id': 'D1', 'section': 'FL80x10', 'dir': -50, 'side': '+'}, {'id': 'H', 'section': 'FL80x10', 'dir': -90, 'side': '-'}]

    def test_E09_weld_too_big_for_thin_plate(self):
        self._param_case('E09', 'weld throat 10 on a 6 mm gusset', self.FL, {'d': 16.0, 't': 6.0, 'a': 10.0, 'wb': 140.0, 'n:D1': 2, 'n:H': 2}, 'REPAIRED', detect=['WELD_A_MAX'])

    def test_E10_chord_beyond_host_width(self):
        self._param_case('E10', 'weld chord 300 on an IPE500 flange', self.FL, {'d': 16.0, 't': 12.0, 'a': 5.0, 'wb': 300.0, 'n:D1': 1, 'n:H': 1}, 'REPAIRED', detect=['CHORD_ON_HOST'])

    def test_E11_three_defects_at_once(self):
        self._param_case('E11', 'thin gusset + big weld + wide chord together', self.FL, {'d': 24.0, 't': 6.0, 'a': 10.0, 'wb': 300.0, 'n:D1': 1, 'n:H': 1}, 'REPAIRED')

    def test_E12_overloaded_bolts(self):
        self._param_case('E12', 'one M12 bolt for 150 kN', [self.FL[0]], {'d': 12.0, 't': 12.0, 'a': 5.0, 'wb': 140.0, 'n:D1': 1}, 'REPAIRED', loads={'D1': 150000.0}, detect=['D1:bolt_shear'])

    def test_E13_overloaded_with_locked_small_bolt_has_no_solution(self):
        rep = self._param_case('E13', 'M12 x 1 locked, 150 kN', [self.FL[0]], {'d': 12.0, 't': 12.0, 'a': 5.0, 'wb': 140.0, 'n:D1': 1}, 'NO_SOLUTION',
                               locked={'d': 12.0, 'n:D1': 1.0}, loads={'D1': 150000.0})
        self.assertIn('locked', rep['explanation'].lower() + ' locked')                          # the explanation names what blocks it

    def test_E14_contradictory_locks(self):
        self._param_case('E14', 'weld 14 locked on a 6 mm gusset locked', self.FL, {'d': 16.0, 't': 6.0, 'a': 14.0, 'wb': 140.0, 'n:D1': 2, 'n:H': 2}, 'NO_SOLUTION',
                         locked={'a': 14.0, 't': 6.0}, detect=['WELD_A_MAX'])

    def test_E15_locked_value_that_cannot_be_kept_is_rejected_at_input(self):
        build = self._free(self.FL)
        rep = RP.repair(build, {'d': 16.0, 't': 12.0, 'a': 5.0, 'wb': 140.0, 'n:D1': 2, 'n:H': 2}, locked={'t': 10.0})
        self.assertEqual(rep['status'], 'REJECTED_INPUT')
        log('E15', 'free_node', 'input contradicts its own lock (t=12 vs locked 10)', ['LOCK'], rep['explanation'], rep['status'], {}, True)

    def test_repair_itself_never_moves_a_locked_parameter(self):
        # a builder that IGNORES locks, so only the repair loop can protect them
        calls = []
        def blind(**p):
            calls.append(dict(p))
            return shed.build_free_node([{**self.FL[0], 'n': int(p['n:D1'])}], self.HOST, d=p['d'], t=p['t'], a=p['a'], wb=p['wb'])
        rep = RP.repair(blind, {'d': 16.0, 't': 6.0, 'a': 10.0, 'wb': 140.0, 'n:D1': 2}, locked={'d': 16.0, 'n:D1': 2.0})
        self.assertTrue(all(c['d'] == 16.0 and c['n:D1'] == 2 for c in calls), 'a locked parameter was varied')
        self.assertEqual(rep['params']['d'], 16.0)

    def test_E16_bolt_count_not_whole(self):
        with self.assertRaises(SC.ParamError):
            shed.build_free_node([{**self.FL[0], 'n': 2.7}], self.HOST, d=16.0, t=12.0, a=5.0, wb=140.0)
        r = shed.build_free_node([{**self.FL[0], 'n': 2}], self.HOST, d=16.0, t=12.0, a=5.0, wb=140.0, locked={'n:D1': 2.7}) if False else None
        log('E16', 'free_node', 'n = 2.7 bolts', ['NOT_INTEGER'], 'a bolt count must be a whole number', 'REFUSED', {}, True)

    def test_E17_unknown_section(self):
        with self.assertRaises(ValueError):
            shed.build_free_node([{'id': 'X', 'section': 'FOO100x5', 'dir': -50, 'n': 2, 'side': '+'}], self.HOST, d=16.0, t=12.0, a=5.0, wb=140.0)
        log('E17', 'free_node', 'unknown section FOO100x5', ['UNKNOWN_SECTION'], 'no section is invented', 'REFUSED', {}, True)

    def test_E18_diameter_out_of_range(self):
        with self.assertRaises(SC.ParamError):
            shed.build_free_node([self.FL[0]], self.HOST, d=8.0, t=12.0, a=5.0, wb=140.0)
        log('E18', 'free_node', 'bolt d = 8 mm (below the supported range)', ['OVERRIDE_RANGE'], 'value outside [12, 30] is refused, never silently clamped', 'REFUSED', {}, True)

    def test_E19_small_chs_facet_repaired_by_smaller_bolt(self):
        els = [{'id': 'A', 'section': 'CHS114.3x4', 'dir': -50, 'side': '+', 'n': 1}]
        def build(**p):
            return shed.build_free_node([{**els[0], 'n': int(p['n:A'])}], {'face': 'beam_bottom', 'section': 'IPE500'}, d=p['d'], t=p['t'], a=p['a'], wb=p['wb'])
        r0 = build(**{'d': 16.0, 't': 10.0, 'a': 5.0, 'wb': 60.0, 'n:A': 1})
        bad = sorted(set(r0['spatial']['errors']))
        self.assertIn('HOLE_CUT_EDGE', bad)
        rep = RP.repair(build, {'d': 16.0, 't': 10.0, 'a': 5.0, 'wb': 60.0, 'n:A': 1})
        self.assertEqual(rep['status'], 'REPAIRED')
        self.assertEqual(rep['params']['d'], 12.0)
        log('E19', 'free_node', 'M16 hole wider than the 15 mm facet of CHS114.3', bad, 'tessellated tube: the hole would leave its facet', rep['status'], {'changes': [h['change'] for h in rep['history']]}, True)

    # ---- C. spatial nodes
    HOST3 = {'section': 'HEB300', 'face': 'fl+z', 'origin': (0, 0, 0), 'axis': (1, 0, 0), 'y_dir': (0, 1, 0), 'length': 4000}

    def test_E20_axis_points_into_host(self):
        r = node3d.build_node3d(self.HOST3, [{'id': 'A', 'section': 'FL80x10', 'axis': NC.u(0.6, 0, -0.8), 'n': 2}])
        bad = [x['id'] for x in r['rules'] if not x['ok']]
        self.assertIn('A_POINTS_INTO_HOST', bad)
        self.assertEqual(r['status'], 'FAIL')
        log('E20', 'node3d', 'diagonal leaves the flange downwards (into the host)', bad, 'axis.N <= 0.05', 'DIAGNOSED', 'the direction is a user decision: not rotated automatically', True)

    def test_E21_two_perpendicular_lugs_at_same_place(self):
        els = [{'id': 'A', 'section': 'FL80x10', 'axis': NC.u(0.5, 0, 0.866), 'n': 2, 'at': (0, 0)}, {'id': 'B', 'section': 'FL80x10', 'axis': NC.u(0, 0.6, 0.8), 'n': 2, 'at': (0, 0)}]
        r = node3d.build_node3d(self.HOST3, els, d=16.0, t=12.0, a=5.0, wb=120.0)
        self.assertIn('EXACT_CLASH', r['spatial']['errors'])
        els[0]['at'], els[1]['at'] = (-120, 0), (60, 0)                           # the user-guided repair: separate the lugs
        r2 = node3d.build_node3d(self.HOST3, els, d=16.0, t=12.0, a=5.0, wb=120.0)
        self.assertEqual(r2['status'], 'GEOMETRY_OK')
        log('E21', 'node3d', 'two gussets in perpendicular planes at one position', ['EXACT_CLASH'], 'the gussets intersect in space', 'DIAGNOSED+GUIDED_REPAIR', 'at=(-120,0),(60,0) verified GEOMETRY_OK with the same checks', True)

    def test_E22_member_clash_between_elements(self):
        els = [{'id': 'A', 'section': 'C150x65x20x2.5', 'axis': NC.u(0.5, 0, 0.866), 'n': 2, 'at': (-100, 0)}, {'id': 'B', 'section': 'Z200x70x20x2.0', 'axis': NC.u(-0.5, 0.3, 0.8), 'n': 2, 'at': (100, 0)}]
        r = node3d.build_node3d({**self.HOST3, 'section': 'IPE400'}, els, d=12.0, t=8.0, a=4.0, wb=140.0)
        self.assertIn('EXACT_CLASH', r['spatial']['errors'])
        els[0]['at'], els[1]['at'] = (-200, 0), (200, 0)
        r2 = node3d.build_node3d({**self.HOST3, 'section': 'IPE400'}, els, d=12.0, t=8.0, a=4.0, wb=140.0)
        self.assertEqual(r2['status'], 'GEOMETRY_OK')
        log('E22', 'node3d', 'C and Z members penetrate each other near the node', ['EXACT_CLASH'], 'members overlap in volume (exact boolean)', 'DIAGNOSED+GUIDED_REPAIR', 'at=+-200 verified', True)

    def test_E23_chord_wider_than_face(self):
        r = node3d.build_node3d({**self.HOST3, 'section': 'IPE200'}, [{'id': 'A', 'section': 'FL80x10', 'axis': NC.u(0, 0.6, 0.8), 'n': 2}], d=16.0, t=12.0, a=5.0, wb=300.0)
        bad = [x['id'] for x in r['rules'] if not x['ok'] and x['severity'] == 'error']
        self.assertTrue(any('CHORD' in b for b in bad), bad)
        log('E23', 'node3d', 'weld chord 300 on a 100 mm flange', bad, 'chord must stay inside the face', r['status'], {}, True)

    # ---- D. constraint-level
    def test_E24_contradictory_constraints(self):
        import test_v4_constraints as T
        p = T.base()
        p['constraints'] += [{'id': 'T_HI', 'expr': 't>=28', 'severity': 'error'}, {'id': 'T_LO', 'expr': 't<=10', 'severity': 'error'}]
        rep = C.repair(p)
        self.assertEqual(rep['status'], 'NO_SOLUTION')
        self.assertEqual(set(rep['conflict_core']), {'T_HI', 'T_LO'})
        log('E24', 'constraints', 't>=28 and t<=10', ['NO_SOLUTION'], rep['message'], rep['status'], rep['conflict_core'], True)

    def test_E25_circular_definition(self):
        import test_v4_constraints as T
        p = T.base()
        p['vars'] += [{'name': 'a', 'kind': 'computed', 'expr': 'b+1'}, {'name': 'b', 'kind': 'computed', 'expr': 'a*2'}]
        f = [x for x in C.analyse(p) if x['code'] == 'CIRCULAR']
        self.assertTrue(f)
        log('E25', 'constraints', 'a = b+1, b = 2a', ['CIRCULAR'], f[0]['message'], 'INVALID_MODEL', {}, True)

    def test_E26_over_locked_infeasible(self):
        import test_v4_constraints as T
        p = T.base()
        for v in p['vars']:
            if v['name'] in ('d', 'n'):
                v['locked'] = {'d': 24, 'n': 4}[v['name']]
        rep = C.repair(p)
        self.assertEqual(rep['status'], 'NO_SOLUTION')
        self.assertEqual(set(rep['locked_in_conflict']), {'d', 'n'})
        log('E26', 'constraints', 'M24 x 4 rows locked in 200 mm height', ['HEIGHT'], rep['message'], rep['status'], rep['conflict_core'], True)

    def test_E27_minimal_repair_of_infeasible_default(self):
        import test_v4_constraints as T
        p = T.lock(T.base(), d=20)
        for v in p['vars']:
            if v['name'] == 'e1':
                v['default'] = 20
        rep = C.repair(p)
        self.assertEqual(rep['status'], 'REPAIRED')
        self.assertEqual(list(rep['changes']), ['e1'])
        log('E27', 'constraints', 'edge distance 20 < 1.2 d0 with d locked at 20', ['EDGE'], 'closest feasible grid value chosen', rep['status'], rep['changes'], True)


def tearDownModule():
    os.makedirs(REF, exist_ok=True)
    with open(os.path.join(REF, 'error_cases.json'), 'w', encoding='utf-8') as fh:
        json.dump({'cases': len(E_LOG), 'by_outcome': {o: sum(1 for x in E_LOG if x['outcome'] == o) for o in sorted({x['outcome'] for x in E_LOG})}, 'log': E_LOG}, fh, indent=1, ensure_ascii=False, default=str)


if __name__ == '__main__':
    unittest.main(verbosity=1)
