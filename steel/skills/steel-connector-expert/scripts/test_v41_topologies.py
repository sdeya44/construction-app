#!/usr/bin/env python3
"""test_v41_topologies.py - V4.1 section 2: ALL 21 CDL topologies are placed in the shared 3D world (cdl_world) and verified by the CENTRAL mechanism
(world3d.check). For every topology: coverage, >= 1 valid case, profile / angle variants where relevant, >= 3 deliberate failure cases (each with a passing
CONTROL that proves the failure is caused by the injected physical change, not by the test set-up), and the old double_fin defect (plate P2 displaced 60 mm
through ref.along) detected through the old interface (adapt.verify) AND through the central mechanism.
Results of every case are collected in RESULTS (used by TOPOLOGY-COVERAGE.md)."""
import copy, json, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl, adapt, topologies as T, cdl_world as CW, world3d as W3

CAT = T.catalogue()
RESULTS = []
PARTIAL = {'gusset_rhs', 'truss_node', 'base_plate', 'cap_plate'}          # not fully placeable from the definition (reasons asserted below)


def build(name, member=None, host='DEF', ang=90, overrides=None, kw=None):
    b, k0, m0, h0 = CAT[name]
    m = member or m0
    h = h0 if host == 'DEF' else host
    det = b(**{**k0, **(kw or {})})
    sc = cdl.section_scope(m, h or m, ang)
    res = cdl.solve(det, sc, overrides)
    return det, res, sc, m, h


def run(name, mut=None, member=None, host='DEF', ang=90, overrides=None, kw=None, exact='auto', **opts):
    det, res, sc, m, h = build(name, member, host, ang, overrides, kw)
    res = copy.deepcopy(res)
    if mut:
        mut(res)
    return CW.verify(name, det, res, sc, m, h, exact=exact, **opts)


def pl(r):
    return list(r['model']['plates'])


def first_hole(r):
    return list(r['model']['holes'])[0]


def last_hole(r):
    return list(r['model']['holes'])[-1]


def shift_first(dz=60.0):
    return lambda r: r['model']['plates'][pl(r)[0]]['ref'].__setitem__('along', r['model']['plates'][pl(r)[0]]['ref']['along'] + dz)


def shift_last(dz=60.0):
    return lambda r: r['model']['plates'][pl(r)[-1]]['ref'].__setitem__('along', r['model']['plates'][pl(r)[-1]]['ref']['along'] + dz)


def across_first(dk=25.0):
    return lambda r: r['model']['plates'][pl(r)[0]]['ref'].__setitem__('across', r['model']['plates'][pl(r)[0]]['ref']['across'] + dk)


def bolt_big(r):
    for b in r['model']['bolts'].values():
        b['d'] = r['model']['holes'][b['holes']]['d0'] + 4


def hole_small(r):
    for h in r['model']['holes'].values():
        h['d0'] = 12.0


def hole_out(r):
    h = r['model']['holes'][first_hole(r)]
    h['points'] = [(-8.0, h['points'][0][1])] + list(h['points'][1:])


def hole_move_first(du=25.0):
    def f(r):
        h = r['model']['holes'][first_hole(r)]
        h['points'] = [(p[0] + du, p[1]) for p in h['points']]
    return f


def drop_last_hole(r):
    r['model']['holes'][last_hole(r)]['points'].pop()


def gap_neg(v=-25.0):
    def f(r):
        for k in ('gapx', 'gap', 'gs'):
            if k in r['values']:
                r['values'][k] = v
    return f


GENERIC = [('bolt_wider_than_hole', bolt_big, {}), ('hole_smaller_than_bolt', hole_small, {}), ('hole_through_plate_edge', hole_out, {})]
# topology specific failure cases: (id, mutation, kwargs of build/run). Every case must be FAIL, its control (no mutation) must PASS.
SPECIFIC = {
    'fin_web': [('plate_displaced_60', shift_first(), {}), ('plate_shifted_across', across_first(), {}), ('beam_pushed_into_plate', gap_neg(), {}), ('host_too_small', None, {'host': 'HEA120'})],
    'fin_web_skew': [('angle_60_flange_clash', None, {'ang': 60}), ('angle_120_flange_clash', None, {'ang': 120}), ('plate_displaced_60', shift_first(), {'ang': 75}), ('beam_pushed_into_plate', gap_neg(), {'ang': 75})],
    'fin_flange': [('plate_displaced_60', shift_first(), {}), ('plate_shifted_across', across_first(), {}), ('beam_pushed_into_plate', gap_neg(), {})],
    'fin_rhs': [('plate_displaced_60', shift_first(), {}), ('plate_shifted_across', across_first(), {}), ('beam_pushed_into_plate', gap_neg(), {})],
    'fin_coped': [('plate_shifted_across', across_first(), {}), ('beam_pushed_into_plate', gap_neg(), {}), ('host_too_small', None, {'host': 'HEA120'})],
    'double_fin': [('plate_P2_displaced_60', shift_last(), {}), ('plate_P1_displaced_60', shift_first(), {}), ('plate_shifted_across', across_first(), {}), ('hole_missing_in_second_plate', drop_last_hole, {}), ('beam_pushed_into_plates', gap_neg(), {})],
    'cleat_pair': [('leg_A_displaced_60', shift_first(), {}), ('leg_shifted_across', across_first(), {}), ('beam_pushed_into_cleats', gap_neg(), {}), ('host_too_small', None, {'host': 'HEA120'})],
    'flex_endplate': [('holes_moved_off_host_pattern', hole_move_first(), {}), ('host_too_small', None, {'host': 'HEA120'})],
    'end_plate_ext': [('plate_displaced_60', shift_first(), {}), ('plate_shifted_across', across_first(), {})],
    'end_plate_flush': [('plate_displaced_60', shift_first(), {}), ('plate_shifted_across', across_first(), {})],
    'seat': [('beam_into_host_flange', None, {'beam_gap': -25.0})],
    'gusset_rhs': [('gusset_displaced_60', shift_first(), {}), ('tube_too_small_for_gusset', None, {'member': 'RHS120x80x6'}), ('gusset_shifted_into_tube_wall', across_first(45.0), {})],
    'truss_node': [('gusset_shifted_across', across_first(), {})],
    'brace_gusset': [('gusset_displaced_60', shift_first(), {}), ('gusset_shifted_across', across_first(), {}), ('brace_pushed_into_plate', None, {'ang': 60})],
    'beam_splice': [('web_cover_displaced_60', shift_last(), {}), ('hole_missing_in_cover', drop_last_hole, {}), ('members_pushed_into_covers', gap_neg(-40.0), {})],
    'butt_splice_i': [('hole_missing_in_second_plate', drop_last_hole, {}), ('holes_moved_off_pattern', hole_move_first(), {})],
    'butt_splice_rhs': [('hole_missing_in_second_plate', drop_last_hole, {}), ('holes_moved_off_pattern', hole_move_first(), {})],
    'base_plate': [('anchors_inside_column_footprint', None, {'overrides': {'c': 40.0}})],
    'bracket': [('plate_displaced_60', shift_first(), {}), ('plate_shifted_across', across_first(), {}), ('member_too_shallow_for_plate', None, {'member': 'IPE180'})],
    't_stub': [('flange_displaced_60', shift_first(), {}), ('flange_shifted_across', across_first(), {})],
    'cap_plate': [('bolts_off_slot_line', hole_move_first(60.0), {})],
}


class Coverage(unittest.TestCase):
    def test_all_21_topologies_are_wired(self):
        self.assertEqual(sorted(CW.ALL_TOPOLOGIES), sorted(CAT))
        self.assertEqual(len(CW.ALL_TOPOLOGIES), 21)
        self.assertEqual(sorted(CW.BUILDERS), sorted(CAT))

    def test_default_cases_place_and_pass(self):
        for n in CW.ALL_TOPOLOGIES:
            with self.subTest(n):
                v = run(n)
                self.assertIsNotNone(v['world'], v['missing'])
                self.assertEqual(v['errors'], [], v['errors'])
                W = v['world']
                self.assertTrue(any(p.kind == 'plate' for p in W.parts.values()))
                self.assertTrue(len(W.bolts) > 0)
                self.assertEqual(v['status'], 'PASS_PARTIAL' if n in PARTIAL else 'PASS_SCOPED')
                self.assertEqual(v['placement'], 'PLACED_PARTIAL' if n in PARTIAL else 'PLACED')
                self.assertEqual(v['geometry_verified'], n not in PARTIAL)
                self.assertTrue(v['not_checked'])                                          # every result states what was not checked
                if n in PARTIAL:
                    self.assertTrue(v['unplaced'])
                    self.assertTrue(any(x.startswith('NOT PLACED') for x in v['not_checked']))
                # every model hole and every model bolt hole is in the world, in all layers
                det, res, sc, m, h = build(n)
                nh = sum(len(x['points']) for x in res['model']['holes'].values())
                self.assertGreaterEqual(sum(len(p.holes) for p in W.parts.values() if p.kind == 'plate'), nh)
                self.assertEqual(sum(len(x['points']) for x in res['model']['bolts'].values() for x in [res['model']['holes'][x['holes']]]), len(W.bolts))
                RESULTS.append({'topology': n, 'case': 'default', 'expect': 'PASS', 'status': v['status'], 'placement': v['placement'], 'errors': v['errors'], 'parts': len(W.parts),
                                'bolts': len(W.bolts), 'welds': len(W.welds), 'exact': v['volume_exact']})

    def test_welds_are_placed_where_the_model_has_them(self):
        for n in CW.ALL_TOPOLOGIES:
            det, res, sc, m, h = build(n)
            v = run(n)
            if res['model'].get('welds') and n not in ('gusset_rhs',):
                self.assertGreater(len(v['world'].welds), 0, n)
        # unplaced slot weld is declared, not silently dropped
        self.assertTrue(any('slot-weld' in u for u in run('gusset_rhs')['unplaced']))

    def test_partial_topologies_never_claim_geometry_verified(self):
        for n in PARTIAL:
            v = run(n)
            self.assertFalse(v['geometry_verified'])
            self.assertEqual(v['status'], 'PASS_PARTIAL')

    def test_missing_information_is_a_status_not_a_pass(self):
        # an RHS member cannot be placed as an I-section web fin: proper missing-information status
        v = run('fin_web', member='RHS150x100x8')
        self.assertIn(v['placement'], ('MISSING_INFORMATION', 'BLOCKED'))                    # the definition refuses a hollow member for a web fin, or it cannot be placed
        self.assertTrue(v['status'].startswith('NOT_VERIFIED'))
        self.assertFalse(v['geometry_verified'])
        self.assertTrue(v['missing'])
        # square-only topologies refuse a skewed placement instead of placing it wrongly
        v = run('double_fin', ang=70)
        self.assertEqual(v['placement'], 'MISSING_INFORMATION')
        self.assertIn('ANGLE_NOT_PLACEABLE', [m['code'] for m in v['missing']])
        # an I/H host has no RHS wall face
        v = run('fin_rhs', host='HEB300')
        self.assertIn(v['placement'], ('MISSING_INFORMATION', 'BLOCKED'))                    # the definition itself may already refuse an I host for a wall-face fin
        self.assertFalse(v['geometry_verified'])
        # a broken (blocked) definition is not placed
        det, res, sc, m, h = build('fin_web')
        res = dict(res, status='BLOCKED')
        self.assertEqual(CW.place('fin_web', det, res, sc, m, h)['status'], 'BLOCKED')
        # unknown topology
        self.assertEqual(CW.place('nonsense', det, res, sc, m, h)['status'], 'MISSING_INFORMATION')
        # missing solved numbers
        det, res, sc, m, h = build('double_fin')
        res = copy.deepcopy(res)
        del res['values']['gapx']
        self.assertEqual(CW.place('double_fin', det, res, sc, m, h)['status'], 'MISSING_INFORMATION')


VALID_VARIANTS = {
    'fin_web': [('IPE270', 'HEB260', 90), ('IPE400', 'HEB360', 90), ('IPE200', 'HEB200', 90)],
    'fin_web_skew': [('IPE300', 'HEB300', 75), ('IPE300', 'HEB300', 105)],
    'fin_flange': [('IPE240', 'HEB240', 90), ('IPE400', 'HEB400', 90), ('IPE300', 'HEB300', 75)],
    'fin_rhs': [('IPE200', 'RHS250x150x10', 90), ('IPE270', 'RHS300x300x10', 90), ('IPE300', 'RHS300x200x12', 100)],
    'fin_coped': [('IPE270', 'HEB300', 90), ('IPE400', 'HEB400', 90), ('IPE300', 'HEB300', 80)],
    'double_fin': [('IPE300', 'HEB260', 90), ('IPE450', 'HEB360', 90), ('IPE240', 'HEB300', 90)],
    'cleat_pair': [('IPE300', 'HEB260', 90), ('IPE450', 'HEB360', 90), ('IPE240', 'HEB300', 90)],
    'flex_endplate': [('IPE300', 'HEB260', 90), ('IPE450', 'HEB360', 90)],
    'end_plate_ext': [('IPE300', 'HEB260', 90), ('IPE500', 'HEB400', 90)],
    'end_plate_flush': [('IPE300', 'HEB260', 90), ('IPE500', 'HEB400', 90)],
    'seat': [('IPE240', 'HEB240', 90), ('IPE400', 'HEB400', 90)],
    'gusset_rhs': [('RHS200x100x10', None, 90)],
    'truss_node': [('RHS80x80x5', 'HEB200', 90), ('RHS120x120x8', 'HEB300', 90)],
    'brace_gusset': [('IPE180', 'HEB260', 90), ('IPE240', 'HEB300', 90), ('IPE200', 'HEB300', 75)],
    'beam_splice': [('IPE300', None, 90), ('IPE500', None, 90)],
    'butt_splice_i': [('HEB200', 'HEB200', 90), ('HEB320', 'HEB320', 90)],
    'butt_splice_rhs': [('RHS150x150x8', 'RHS150x150x8', 90), ('RHS250x150x10', 'RHS250x150x10', 90)],
    'base_plate': [('HEB200', None, 90), ('HEB400', None, 90)],
    'bracket': [('IPE240', 'HEB300', 90)],
    't_stub': [('IPE160', 'HEB260', 90), ('IPE240', 'HEB300', 90)],
    'cap_plate': [('HEB200', 'HEB200', 90), ('HEB320', 'HEB320', 90)],
}


class ValidVariants(unittest.TestCase):
    def test_profile_and_angle_variants_pass(self):
        n_cases = 0
        for n, vs in VALID_VARIANTS.items():
            for (m, h, a) in vs:
                with self.subTest(f'{n} {m}/{h}/{a}'):
                    v = run(n, member=m, host=h, ang=a)
                    self.assertEqual(v['errors'], [], v['errors'])
                    self.assertIn(v['status'], ('PASS_SCOPED', 'PASS_PARTIAL'))
                    n_cases += 1
                    RESULTS.append({'topology': n, 'case': f'variant {m}/{h}/ang {a}', 'expect': 'PASS', 'status': v['status'], 'errors': v['errors']})
        self.assertGreaterEqual(n_cases, 40)

    def test_a_profile_change_changes_the_3d_model(self):
        a, b = run('fin_web', member='IPE270', host='HEB260'), run('fin_web', member='IPE400', host='HEB360')
        pa, pb = a['world'].parts['beam.web'], b['world'].parts['beam.web']
        self.assertNotAlmostEqual(pa.bbox()[5] - pa.bbox()[2], pb.bbox()[5] - pb.bbox()[2], delta=10)
        self.assertNotEqual(a['world'].parts['host.web'].bbox(), b['world'].parts['host.web'].bbox())

    def test_an_angle_change_changes_the_3d_model(self):
        a, b = run('fin_web_skew', ang=75), run('fin_web_skew', ang=105)
        ba, bb = a['world'].parts['beam.web'].bbox(), b['world'].parts['beam.web'].bbox()
        self.assertNotEqual([round(x, 1) for x in ba], [round(x, 1) for x in bb])
        c0 = run('fin_web_skew', ang=90)['world'].parts['beam.web'].bbox()
        self.assertNotEqual([round(x, 1) for x in c0], [round(x, 1) for x in ba])

    def test_geometric_consequences_the_2d_definition_cannot_see(self):
        # 3D-only findings: no 2D constraint is violated, the placed geometry clashes
        for n, kw in (('bracket', {'member': 'IPE180', 'host': 'HEB260'}), ('fin_web_skew', {'ang': 60}), ('fin_web_skew', {'ang': 120})):
            det, res, sc, m, h = build(n, **kw)
            v = run(n, **kw)
            self.assertEqual(v['status'], 'FAIL')
            self.assertIn('EXACT_CLASH', v['errors'])
            self.assertEqual([c['id'] for c in res['constraints'] if not c['ok'] and c['severity'] == 'error'], [], 'a 2D error exists: this would not be a 3D-only finding')
        # and where the 2D definition already knows (K22), 3D agrees
        det, res, sc, m, h = build('gusset_rhs', member='RHS120x80x6')
        self.assertIn('K22', [c['id'] for c in res['constraints'] if not c['ok']])
        self.assertEqual(run('gusset_rhs', member='RHS120x80x6')['status'], 'FAIL')


class FailureCases(unittest.TestCase):
    def test_at_least_three_relevant_failures_per_topology_each_with_a_passing_control(self):
        for n in CW.ALL_TOPOLOGIES:
            cases = [(cid, mut, {}) for cid, mut, kw in GENERIC] + [(cid, mut, kw) for cid, mut, kw in SPECIFIC.get(n, [])]
            self.assertGreaterEqual(len(cases), 3)
            codes_seen = set()
            for cid, mut, kw in cases:
                with self.subTest(f'{n}:{cid}'):
                    control = run(n, **{k: v for k, v in kw.items() if k not in ('overrides',)} if kw.get('member') is None and kw.get('host') is None and kw.get('ang') is None and not kw.get('beam_gap') else {})
                    self.assertEqual(control['errors'], [], f'control of {n} must be clean')
                    v = run(n, mut, **kw)
                    self.assertEqual(v['status'], 'FAIL', f'{n}:{cid} was NOT detected (status {v["status"]}, placement {v["placement"]}, missing {v["missing"]})')
                    self.assertTrue(v['errors'])
                    self.assertFalse(v['geometry_verified'])
                    codes_seen.update(v['errors'])
                    RESULTS.append({'topology': n, 'case': cid, 'expect': 'FAIL', 'status': v['status'], 'errors': v['errors']})
            self.assertGreaterEqual(len(codes_seen), 2, f'{n}: the failure cases all produce the same single code {codes_seen}')

    def test_each_generic_failure_reports_the_right_physical_code(self):
        for n in CW.ALL_TOPOLOGIES:
            self.assertIn('HOLE_SMALLER_THAN_BOLT', run(n, hole_small)['errors'], n)
            self.assertTrue({'HOLE_CUT_EDGE', 'HOLE_MISALIGNED'} & set(run(n, hole_out)['errors']), n)
            self.assertTrue({'HOLE_SMALLER_THAN_BOLT', 'EXACT_BOLT_INTERFERENCE'} & set(run(n, bolt_big)['errors']), n)

    def test_failure_is_detected_without_the_kernel_too(self):
        # sampled mode (exact=False): the rule based checks (bolt axes, holes, edges) still catch these physical faults
        for n in CW.ALL_TOPOLOGIES:
            for cid, mut, kw in GENERIC:
                v = run(n, mut, exact=False)
                self.assertEqual(v['status'], 'FAIL', f'{n}:{cid} sampled')
                self.assertFalse(v['volume_exact'])

    def test_wrong_physical_change_in_the_2d_model_is_not_hidden_by_a_consistent_edit(self):
        # control of the control: a CONSISTENT displacement of a single plate with its bolts is geometrically valid (no false alarm)
        v = run('flex_endplate', shift_first(20.0))
        self.assertEqual(v['errors'], [])


class DoubleFinDefect(unittest.TestCase):
    """The old defect: plate P2 displaced by 60 mm through ref.along was accepted (2D envelope check). It must be detected by the old interface AND centrally."""

    def _det_shifted(self):
        b, kw, m, h = CAT['double_fin']
        det = b(**kw)
        for o in det['ops']:
            if o.get('id') == 'P2':
                o['ref']['along'] = '60'
        return det, cdl.section_scope(m, h, 90), m, h

    def test_old_interface_adapt_verify_detects_it(self):
        det, sc, m, h = self._det_shifted()
        ok = adapt.verify(CAT['double_fin'][0](**CAT['double_fin'][1]), sc, member=m, host=h)
        self.assertEqual(ok['status'], 'OK')                                                # control: the unshifted definition passes
        self.assertTrue(ok['geometry_verified'])
        v = adapt.verify(det, sc, member=m, host=h)
        self.assertEqual(v['status'], 'ERRORS')
        kinds = {(e[0], e[1]) for e in v['errors']}
        self.assertIn(('spatial', 'HOLE_MISALIGNED'), kinds)
        self.assertFalse(v['geometry_verified'])
        self.assertEqual(v['spatial']['status'], 'FAIL')

    def test_without_a_profile_the_old_interface_does_not_claim_verification(self):
        det, sc, m, h = self._det_shifted()
        v = adapt.verify(det, sc)                                                           # no member: cannot place -> must not claim geometry verified
        self.assertFalse(v['geometry_verified'])
        self.assertEqual(v['spatial']['status'], 'NOT_RUN')

    def test_central_mechanism_detects_it(self):
        v = run('double_fin', shift_last(60.0))
        self.assertEqual(v['status'], 'FAIL')
        self.assertIn('HOLE_MISALIGNED', v['errors'])
        for dz in (60.0, 30.0, -60.0, 12.0):                                                # any displacement larger than the 1 mm tolerance is found
            self.assertEqual(run('double_fin', shift_last(dz))['status'], 'FAIL', dz)
        self.assertEqual(run('double_fin', shift_last(0.4))['status'], 'PASS_SCOPED')       # inside the 1 mm tolerance: no false alarm

    def test_adapt_and_repair_see_it_too(self):
        det, sc, m, h = self._det_shifted()
        out = adapt.adapt(det, sc, sc, ranges=None, member=m, host=h, auto_repair=False)
        self.assertEqual(out['status'], 'VIOLATED')
        self.assertTrue(any(e[0] == 'spatial' for e in out['errors']))

    def test_all_old_interface_checks_still_run_for_every_topology(self):
        for n in CW.ALL_TOPOLOGIES:
            b, kw, m, h = CAT[n]
            det = b(**kw)
            v = adapt.verify(det, cdl.section_scope(m, h or m, 90), member=m, host=h)
            self.assertIn(v['status'], ('OK',), (n, v['errors']))
            self.assertEqual(v['geometry_verified'], n not in PARTIAL, n)


class Identification(unittest.TestCase):
    def test_every_builder_output_is_identified(self):
        for n in CW.ALL_TOPOLOGIES:
            b, kw, m, h = CAT[n]
            self.assertEqual(CW.identify(b(**kw)), n, n)
        # definitions built directly (not through the catalogue) are identified by their id / name
        self.assertEqual(CW.identify(T.double_fin()), 'double_fin')
        self.assertEqual(CW.identify(T.cap_plate()), 'cap_plate')
        self.assertEqual(CW.identify(cdl.family_end_plate(d=20, extended=True)), 'end_plate_ext')
        self.assertIsNone(CW.identify({'name': 'something novel'}))

    def test_unidentified_or_profile_less_definitions_are_not_verified(self):
        r = CW.verify_det({'name': 'novel'}, {}, {}, 'IPE300', 'HEB300')
        self.assertEqual(r['status'], 'NOT_VERIFIED_MISSING_INFORMATION')
        self.assertFalse(r['geometry_verified'])


class SlotAndKernel(unittest.TestCase):
    def test_slotted_hole_in_world(self):
        v = run('cap_plate')
        P = v['world'].parts['P1']
        self.assertTrue(all(h.get('sl') for h in P.holes))
        h0 = P.holes[0]
        e = (h0['sl'] - h0['d']) / 2
        self.assertTrue(e > 1.0)
        self.assertTrue(P.in_hole(h0['u'] + e + h0['d'] / 2 - 0.5, h0['v']))                  # inside the slot end, but OUTSIDE a round hole of the same diameter
        self.assertTrue(P.in_hole(h0['u'] - e - h0['d'] / 2 + 0.5, h0['v']))
        self.assertFalse(P.in_hole(h0['u'] + h0['sl'] / 2 + 1.0, h0['v']))                    # just outside the slot
        self.assertFalse(P.in_hole(h0['u'], h0['v'] + h0['d'] / 2 + 1.0))                     # slot is not wider than d
        self.assertEqual(v['errors'], [])

    def test_exact_kernel_and_sampled_agree_on_the_valid_cases(self):
        for n in ('fin_web', 'double_fin', 'end_plate_ext', 'butt_splice_i', 'cap_plate', 'cleat_pair'):
            self.assertEqual(run(n, exact=False)['errors'], run(n)['errors'], n)


if __name__ == '__main__':
    unittest.main(verbosity=1)
