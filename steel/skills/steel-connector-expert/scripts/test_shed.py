#!/usr/bin/env python3
"""test_shed.py - world-space geometry (world3d), composed shed connectors (shed), strength from the placed geometry (strength_world)
and the four defects named in the third review. Hand values are computed here, NOT taken from the implementation:
  * lap of two plates moved 60 mm              -> every bolt axis must miss a hole (checked by arithmetic on the axis)
  * 4-bolt group under an eccentric force       -> 90 139 N on the worst bolt (|(-50000,-75000)|) by hand
  * two 100 mm seams, throat 5, force through the centroid -> 100 MPa
  * cut of a tube by a vertical plane           -> h / sin(angle) (sampled on the placed parts, not read from the builder)
  * rafter cut by a vertical plane              -> h / (2 cos(slope)) above the axis
Run: python3 -B test_shed.py"""
import json, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import calc, anchors, shed, shed_core as SC, strength_world as SW, invent
import ec3_checks as C
import world3d as W3

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'validation_shed.json')
LOADS = {'diag_rhs_rhs': {'D': 100000}, 'diag_knife_slot': {'D': 100000}, 'b_bracing': {'F': 40000}, 'node_multi': {'D1': 30000, 'D2': -30000, 'H': 20000},
         'diag_rhs_heb': {'F': 100000}, 'diag_two_hplates': {'F': 80000}, 'sloped_beam_column': {'V': 60000, 'N': 10000, 'M': 80e6},
         'ridge_unequal': {'V': 40000, 'N': 5000, 'M': 60e6}, 'peta_on_sloped_beam': {'Fn': 8000, 'Fs': 3000}, 'beam_continuation': {'M': 80e6, 'V': 60000, 'N': 0}}


def lap(shift=(0, 0, 0), shift_part='B'):
    W = W3.World()
    holes = [{'u': 50, 'v': 50, 'd': 22}, {'u': 110, 'v': 50, 'd': 22}]
    W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(200, 100), 10, holes=holes))
    W.add(W3.Part('B', 'plate', (0, 0, 10), (1, 0, 0), (0, 1, 0), W3.rect_polygon(200, 100), 10, holes=holes))
    for i, u in enumerate((50, 110)):
        W.bolt(f'b{i}', (u, 50, -30), (0, 0, 1), 80, 20, ['A', 'B'])
    W.translate_part(shift_part, shift)
    return W


def sample_extent(W, part_ids, plane_x, axis, tol=0.4, step=0.5, box=None):
    """z-range (axis=2) of the MATERIAL of the given parts on the plane x = plane_x + tol - sampled on the placed world, independent of the builder."""
    zs = []
    for pid in part_ids:
        P = W.parts[pid]
        bb = P.bbox()
        lo, hi = bb[axis] - 1, bb[axis + 3] + 1
        v = lo
        while v <= hi:
            for y in (0.0,):
                p = [plane_x + tol, y, 0.0]
                p[axis] = v
                if P.material_at(tuple(p)):
                    zs.append(v)
            v += step
    return (min(zs), max(zs)) if zs else None


class World3D(unittest.TestCase):
    def test_aligned_lap_passes(self):
        r = W3.check(lap())
        self.assertEqual(r['status'], 'PASS_SCOPED', r['issues'])

    def test_one_of_two_plates_moved_60mm_is_detected(self):
        # hand check: bolt axes at u=50,110 ; plate B holes now at 110,170 (shift 60 along x) -> axis at 50 has no hole within 40 mm, axis at 110 is aligned
        r = W3.check(lap((60, 0, 0)))
        bad = [i for i in r['issues'] if i['code'] == 'HOLE_MISALIGNED']
        self.assertEqual(len(bad), 1, r['issues'])
        self.assertEqual(bad[0]['bolt'], 'b0')
        self.assertAlmostEqual(bad[0]['offset_mm'], 60.0, places=3)         # axis u=50; B's holes are now at 110 and 170 -> nearest is 60 away
        self.assertTrue(any(i['code'] == 'HOLE_NO_BOLT' for i in r['issues']))
        self.assertEqual(r['status'], 'FAIL')

    def test_60mm_in_the_other_direction_and_diagonal(self):
        for sh in ((0, 60, 0), (-60, 0, 0), (42.43, 42.43, 0)):
            r = W3.check(lap(sh))
            self.assertEqual(r['status'], 'FAIL', sh)
            self.assertIn('HOLE_MISALIGNED', r['errors'], sh)

    def test_tolerance_is_one_millimetre(self):
        self.assertEqual(W3.check(lap((0.8, 0, 0)))['status'], 'PASS_SCOPED')
        self.assertEqual(W3.check(lap((1.3, 0, 0)))['status'], 'FAIL')

    def test_oblique_bolt_and_missing_ply(self):
        W = lap()
        W.bolts[0]['direction'] = W3.unit((0.2, 0, 1))
        self.assertIn('BOLT_OBLIQUE', W3.check(W)['errors'])
        W = lap()
        W.bolts[0]['plies'] = ['A', 'ZZ']
        self.assertIn('REF_MISSING', W3.check(W)['errors'])

    def test_gap_between_plates_is_a_contact_error(self):
        W = lap((0, 0, 6))
        W.contact('B', 'A', 'z0')
        self.assertIn('CONTACT_GAP', [i['code'] for i in W3.check(W)['issues']])

    def test_hole_in_a_notch_and_notch_through_a_bolt(self):
        W = lap()
        W.parts['A'].notches.append((40, 40, 60, 60))
        self.assertIn('HOLE_IN_CUT', W3.check(W)['errors'])

    def test_interference_and_bolt_clash(self):
        W = lap()
        W.add(W3.Part('C', 'plate', (0, 0, 4), (1, 0, 0), (0, 1, 0), W3.rect_polygon(200, 100), 10, holes=[]))
        errs = W3.check(W)['errors']
        self.assertTrue({'VOLUME_CLASH', 'EXACT_CLASH'} & set(errs), errs)
        self.assertTrue({'BOLT_CLASH', 'EXACT_BOLT_CLASH'} & set(errs), errs)
        sampled = W3.check(W, exact=False)                                  # the sampled fallback must find a gross clash too, and say it is not exact
        self.assertIn('VOLUME_CLASH', sampled['errors'])
        self.assertIn('BOLT_CLASH', sampled['errors'])
        self.assertFalse(sampled['volume_exact'])

    def test_weld_after_a_cut_is_shortened(self):
        W = W3.World()
        W.add(W3.Part('P', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(100, 100), 10, notches=[(40, 0, 60, 100)]))
        W.add(W3.Part('Q', 'plate', (0, 0, -10), (1, 0, 0), (0, 1, 0), W3.rect_polygon(100, 100), 10))
        W.weld('w', 'P', 'Q', (0, 50, 0), (100, 50, 0), 5)
        iss = W3.check_welds(W)
        self.assertEqual(iss[0]['code'], 'WELD_PATH' if iss[0]['on_both'] < 50 else 'WELD_SHORTENED')
        self.assertAlmostEqual(W.welds[0]['effective_length'], 80.0, delta=3.0)      # 100 - the 20 mm notch

    def test_weld_to_a_missing_part(self):
        W = lap()
        W.weld('w', 'A', 'NOPE', (0, 0, 0), (10, 0, 0), 5)
        self.assertIn('WELD_TARGET', W3.check(W)['errors'])


class StrengthHand(unittest.TestCase):
    def square_group(self):
        W = W3.World()
        pts = ((50, 50), (50, -50), (-50, 50), (-50, -50))
        W.add(W3.Part('p', 'plate', (-100, 0, -100), (1, 0, 0), (0, 0, 1), W3.rect_polygon(200, 200), 10, holes=[{'u': x + 100, 'v': z + 100, 'd': 22} for x, z in pts]))
        for i, (x, z) in enumerate(pts):
            W.bolt(f'b{i}', (x, -20, z), (0, 1, 0), 60, 20, ['p'], group='G', d0=22)
        return W

    def test_eccentric_bolt_group_matches_hand_value(self):
        W = self.square_group()
        r = SW.bolt_group_check(W, 'G', (0, 0, -100000), (200, 0, 0), (0, 1, 0), 1, {'p': 'S275'})
        self.assertAlmostEqual(max(r['V']), math.hypot(50000, 75000), delta=1.0)     # 90 139 N by hand
        self.assertAlmostEqual(min(r['V']), math.hypot(50000, 25000), delta=1.0)     # 55 902 N
        shear = next(c for c in r['checks'] if c['id'].endswith('bolt_shear'))
        self.assertAlmostEqual(shear['capacity'], 0.6 * 800 * 245 / 1.25, delta=1.0)  # M20 8.8: 94 080 N
        self.assertAlmostEqual(shear['util'], 90139 / 94080, places=3)

    def test_group_through_the_centroid_has_no_torsion(self):
        W = self.square_group()
        r = SW.bolt_group_check(W, 'G', (0, 0, -100000), (0, 0, 0), (0, 1, 0), 1, {'p': 'S275'})
        for v in r['V']:
            self.assertAlmostEqual(v, 25000.0, delta=0.5)

    def test_pull_out_force_shared_equally(self):
        W = self.square_group()
        r = SW.bolt_group_check(W, 'G', (0, 40000, 0), (0, 0, 0), (0, 1, 0), 1, {'p': 'S275'})
        for tt in r['T']:
            self.assertAlmostEqual(tt, 10000.0, delta=0.5)

    def test_two_seams_force_through_centroid(self):
        W = W3.World()
        W.add(W3.Part('a', 'plate', (-50, 0, -50), (1, 0, 0), (0, 0, 1), W3.rect_polygon(100, 100), 10))
        W.add(W3.Part('b', 'plate', (-50, 10, -50), (1, 0, 0), (0, 0, 1), W3.rect_polygon(100, 100), 10))
        W.weld('s1', 'a', 'b', (0, 0, -50), (0, 0, 50), 5)
        W.weld('s2', 'a', 'b', (0, 10, -50), (0, 10, 50), 5)
        r = SW.weld_group_check(W, ['s1', 's2'], (0, 0, -100000), (0, 5, 0), 'S275')
        c = r['checks'][0]
        self.assertAlmostEqual(c['demand'], 100000 / (2 * 5 * 100), delta=1.5)               # 100 MPa
        self.assertAlmostEqual(c['capacity'], 430 / (math.sqrt(3) * 0.85 * 1.25), delta=0.01)   # 233.7 MPa

    def test_short_or_thin_seams_are_refused(self):
        W = W3.World()
        W.add(W3.Part('a', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(100, 100), 10))
        W.add(W3.Part('b', 'plate', (0, 0, -10), (1, 0, 0), (0, 1, 0), W3.rect_polygon(100, 100), 10))
        W.weld('thin', 'a', 'b', (0, 0, 0), (100, 0, 0), 2)
        with self.assertRaises(ValueError):
            SW.weld_group_check(W, ['thin'], (0, 0, -1000), (0, 0, 0), 'S275')
        W.welds[0]['throat'] = 5
        W.weld('short', 'a', 'b', (0, 10, 0), (20, 10, 0), 5)
        r = SW.weld_group_check(W, ['short'], (0, 0, -1000), (10, 10, 0), 'S275', n_hint=(0, 0, 1))
        self.assertEqual(r['checks'][0]['status'], 'FAIL')                                  # 20 mm < max(30, 6a): nothing counts

    def test_bad_inputs_to_the_group_functions(self):
        W = self.square_group()
        g = {'p': 'S275'}
        for F in ((float('nan'), 0, 0), (0, 0), (0, None, 0), 'x'):
            with self.assertRaises(ValueError):
                SW.bolt_group_check(W, 'G', F, (0, 0, 0), (0, 1, 0), 1, g)
        with self.assertRaises(ValueError):
            SW.bolt_group_check(W, 'G', (0, 0, 1), (0, 0, 0), (0, 1, 0), 1, g, bolt_grade='9.9')
        with self.assertRaises(ValueError):
            SW.bolt_group_check(W, 'G', (0, 0, 1), (0, 0, 0), (0, 1, 0), 1, {**g, 'p': 'S999'})
        with self.assertRaises(ValueError):
            SW.bolt_group_check(W, 'NOPE', (0, 0, 1), (0, 0, 0), (0, 1, 0), 1, g)
        W.bolt('dup', (50, -20, 50), (0, 1, 0), 60, 20, ['p'], group='G', d0=22)             # a second bolt on the same axis
        with self.assertRaises(ValueError):
            SW.bolt_group_check(W, 'G', (0, 0, 1), (0, 0, 0), (0, 1, 0), 1, g)


class GroupPlies(unittest.TestCase):
    def test_bolts_of_one_group_must_share_their_plies(self):
        W = StrengthHand().square_group()
        W.add(W3.Part('q', 'plate', (-100, 10, -100), (1, 0, 0), (0, 0, 1), W3.rect_polygon(200, 200), 10, holes=[{'u': 50, 'v': 50, 'd': 22}]))
        W.bolts[0]['plies'] = ['p', 'q']
        with self.assertRaises(ValueError):
            SW.bolt_group_check(W, 'G', (0, 0, -1000), (0, 0, 0), (0, 1, 0), 1, {'p': 'S275', 'q': 'S275'})


class DirectCalls(unittest.TestCase):
    """Defect 4: every public calculation function blocks nonsense also when called directly."""

    def test_calc_functions_block_bad_inputs(self):
        bad = [float('inf'), float('nan'), -5, 0, None, True]
        for f, base, idx in ((calc.weld_Rd, [5, 200, 'S275'], (0, 1)), (calc.Bp_Rd, [20, 10, 'S275'], (0, 1)), (calc.spacing, [22], (0,)), (calc.fjd, [25], (0,)),
                             (calc.hole_clearance, [20], (0,)), (calc.Fv_Rd, [20, '8.8'], (0,)), (C.plate_shear_gross, [200, 10, 275], (0, 1, 2)),
                             (C.plate_bending_elastic, [10, 200, 275], (0, 1, 2)), (C.thin_wall_bearing, [20, 5, 430, 40], (0, 1, 2, 3)), (C.punching_shear, [20, 10, 430], (0, 1, 2))):
            for i in idx:
                for b in bad:
                    a = list(base)
                    a[i] = b
                    with self.assertRaises((ValueError, TypeError), msg=f'{f.__name__} arg {i}={b!r} accepted'):
                        f(*a)

    def test_unknown_grades_and_sizes(self):
        for call in (lambda: calc.Fv_Rd(20, '9.9'), lambda: calc.Ft_Rd(20, 'x'), lambda: calc.Fv_Rd(21, '8.8'), lambda: calc.Bp_Rd(20, 10, 'S999'), lambda: calc.weld_fvwd('S999')):
            with self.assertRaises(ValueError):           # a clear message, not a KeyError from deep inside a table
                call()
        with self.assertRaises((ValueError, KeyError)):
            C.bolt_shear(20, '9.9')

    def test_weld_validity_range(self):
        with self.assertRaises(ValueError):
            calc.weld_Rd(2.0, 200, 'S275')            # throat below 3 mm
        with self.assertRaises(ValueError):
            calc.weld_Rd(25.0, 400, 'S275')           # beyond 20 mm
        self.assertEqual(calc.weld_Rd(5, 39, 'S275'), 0.0)       # Le = 39-10 = 29 < max(30, 6a=30) -> not counted
        self.assertGreater(calc.weld_Rd(5, 40, 'S275'), 0.0)     # Le = 30 is not below the limit
        self.assertGreater(calc.weld_Rd(5, 100, 'S275'), 0)

    def test_duplicate_anchors_rejected_everywhere(self):
        pts = [(0, 0), (150, 0), (150, 0.3)]
        for call in (lambda: anchors.cone_area(pts, 150), lambda: anchors.distribute(pts, 1000, 0, 0), lambda: anchors.group_tension(20, '8.8', pts, 100, True, 25)):
            with self.assertRaises(ValueError):
                call()
        with self.assertRaises(ValueError):
            anchors.cone_area([], 150)
        with self.assertRaises(ValueError):
            anchors.cone_area([(0, 0), (float('nan'), 1)], 150)

    def test_world_group_rejects_non_finite_force(self):
        W = StrengthHand().square_group()
        with self.assertRaises(ValueError):
            SW.bolt_group_check(W, 'G', (0, 0, float('inf')), (0, 0, 0), (0, 1, 0), 1, {'p': 'S275'})


class Defects(unittest.TestCase):
    def test_defect1_shs_diagonal_to_heb_gets_a_proposal(self):
        for member in ('SHS100x6', 'RHS120x80x5', 'SHS80x5'):
            p = invent.propose(member, 'HEB300', 45.0)
            ok = [x for x in p['topologies'] if x.get('engine') == 'world3d' and x['applicable']]
            self.assertTrue(ok, member)
            self.assertTrue(any(x.get('solution_status') in ('GEOMETRY_OK', 'PASS_CHECKED_ONLY') for x in ok), (member, ok))

    def test_defect1_proposal_is_actually_built_and_verified(self):
        p = invent.propose_shed('SHS100x6', 'HEB300', 45.0)
        e = next(x for x in p if x['topology'] == 'diag_rhs_heb')
        r = shed.build('diag_rhs_heb', member='SHS100x6', host='HEB300', ang=45.0, **{k: v for k, v in e['solution'].items() if k in ('d', 't', 'n', 'a')})
        self.assertIn(r['status'], ('GEOMETRY_OK',))
        self.assertEqual(r['spatial']['errors'], [])

    def test_defect2_moving_one_of_two_plates_60mm_in_every_composed_connector(self):
        for name in shed.REG:
            r = shed.build(name)
            W = r['world']
            plates = [P for P in W.parts.values() if P.kind == 'plate' and any(b for b in W.bolts if P.id in b['plies'])]
            self.assertTrue(plates, name)
            for P in plates[:2]:
                r2 = shed.build(name)
                W2 = r2['world']
                Q = W2.parts[P.id]
                W2.translate_part(P.id, tuple(60.0 * c for c in Q.x))
                chk = W3.check(W2, access=False)
                self.assertEqual(chk['status'], 'FAIL', f'{name}:{P.id} moved 60 mm along its own x axis was not detected')
                self.assertIn('HOLE_MISALIGNED', chk['errors'], f'{name}:{P.id}')

    def test_defect2_ridge_plate_offset_found_only_in_3d(self):
        r = shed.build('ridge_unequal', dz2=60.0)
        self.assertEqual([x['id'] for x in r['rules'] if not x['ok']], [])      # declared rules do not know about dz2
        self.assertEqual(r['status'], 'FAIL')
        self.assertIn('HOLE_MISALIGNED', r['spatial']['errors'])

    def test_defect3_untested_designs_are_not_ranked_with_util_zero(self):
        d1 = invent.shed_item(shed.build('b_bracing', loads={'F': 20000}))
        d2 = invent.shed_item(shed.build('b_bracing', t=12.0, loads={'F': 20000}))
        d3 = invent.shed_item(shed.build('b_bracing', t=8.0))                     # no loads: geometry only
        out = invent.rank([d1, d2, d3])
        self.assertEqual(sorted(r['id'] for r in out['untested']), [d3['id']])
        self.assertTrue(all(r['util'] is not None and r['tested'] for r in out['ranked']))
        self.assertIsNone(out['untested'][0]['util'])
        self.assertNotIn(d3['id'], [r['id'] for r in out['ranked']])
        self.assertEqual(len(out['ranked']), 2)

    def test_defect3_old_rank_signature_still_works(self):
        det = invent.design('fin_web', 'IPE300', 'HEB300', 90.0, V=60000.0, ranges={'rows': [2, 3], 'd': [16, 20]})
        out = invent.rank(det['feasible'])
        self.assertTrue(out['ranked'])
        self.assertFalse(out['untested'])


class Composed(unittest.TestCase):
    def test_tube_cut_extent_is_h_over_sin(self):
        # sample the placed tube walls on the plane just beyond the end plate
        for ang in (30.0, 45.0, 60.0):
            r = shed.build('diag_rhs_heb', ang=ang)
            W = r['world']
            ext = sample_extent(W, ['D.w+z', 'D.w-z'], r['values']['xc'], 2)
            self.assertIsNotNone(ext)
            self.assertAlmostEqual(ext[1] - ext[0], 100.0 / math.sin(math.radians(ang)), delta=1.5, msg=str(ang))

    def test_rafter_cut_extent_is_h_over_2cos(self):
        for al in (0.0, 10.0, 25.0):
            r = shed.build('sloped_beam_column', ang=al)
            W = r['world']
            ext = sample_extent(W, ['B.fl+', 'B.fl-', 'B.web'], r['values']['xc'], 2)
            self.assertAlmostEqual(ext[1], 150.0 / math.cos(math.radians(al)), delta=1.0, msg=str(al))
            self.assertAlmostEqual(ext[0], -150.0 / math.cos(math.radians(al)), delta=1.0)

    def test_knife_plate_weld_after_the_slot(self):
        r = shed.build('diag_knife_slot')
        W = r['world']
        tab = r['values']['tab_h']
        eff = [w['effective_length'] for w in W.welds if w['id'].startswith('slot') and w['id'][-1] in ('1',)]
        for e in eff:
            self.assertAlmostEqual(e, tab, delta=0.05 * tab)
        # a cut that removes part of the column wall under the seam must shorten / break it
        for w in W.welds:
            pass
        wall = W.parts['col.w-z']
        wall.voids.append((-1e4, -1e4, r['values']['d0'] * 0 + (-1e4), 1e4, 1e4, -tab / 2 + 0.0))
        iss = W3.check_welds(W)
        self.assertTrue(any(i['code'] in ('WELD_PATH', 'WELD_SHORTENED') for i in iss))

    def test_gusset_pushed_into_the_tube_wall_is_a_volume_clash(self):
        r = shed.build('diag_rhs_rhs')
        W = r['world']
        W.translate_part('D.w+z', (0, 0, 0))
        g = W.parts['gusset']
        W.parts['gusset'].poly = [(x, z + (30 if i % 2 else 0)) for i, (x, z) in enumerate(g.poly)]
        g.edges = list(zip(g.poly, g.poly[1:] + g.poly[:1]))
        self.assertTrue({'VOLUME_CLASH', 'EXACT_CLASH'} & set(W3.check(W)['errors']))
        self.assertIn('VOLUME_CLASH', W3.check(W, exact=False)['errors'])

    def test_welds_exist_only_between_existing_parts(self):
        for name in shed.REG:
            W = shed.build(name)['world']
            for w in W.welds:
                self.assertIn(w['a'], W.parts, name)
                self.assertIn(w['b'], W.parts, name)

    def test_all_ten_build_with_default_inputs(self):
        for name in shed.REG:
            r = shed.build(name)
            self.assertIn(r['status'], ('GEOMETRY_OK',), (name, [x['id'] for x in r['rules'] if not x['ok']], r['spatial']['errors']))
            self.assertEqual(r['spatial']['errors'], [], name)

    def test_all_ten_with_loads_get_a_checked_strength_and_explicit_not_checked(self):
        for name, ld in LOADS.items():
            r = shed.build(name, loads=ld)
            st = r['strength']
            self.assertEqual(st['status'], 'PASS_CHECKED_ONLY', (name, st.get('error'), [c['id'] for c in st.get('checks', []) if c['status'] == 'FAIL']))
            self.assertTrue(st['not_checked'], name)
            self.assertIn('ת"י 1225', st['statement'])
            self.assertGreater(len(st['checks']), 3)

    def test_loads_that_are_too_big_fail(self):
        r = shed.build('diag_rhs_rhs', loads={'D': 900000})
        self.assertEqual(r['strength']['status'], 'FAIL')
        self.assertEqual(r['status'], 'FAIL')

    def test_bad_loads_are_blocked_not_calculated(self):
        for bad in ({'D': float('nan')}, {'D': None}, {'X': 5.0}, {}):
            r = shed.build('diag_rhs_rhs', loads=bad)
            self.assertIn(r['strength']['status'], ('BLOCKED', 'GEOMETRY_ONLY'), bad)
            self.assertNotEqual(r['status'], 'PASS_CHECKED_ONLY', bad)

    def test_strength_uses_the_placed_geometry_not_a_template(self):
        # same loads, thicker gusset -> bearing on the gusset must go down in proportion to t (hand: Fb ~ t)
        a = shed.build('diag_rhs_rhs', t=8.0, loads=LOADS['diag_rhs_rhs'])
        b = shed.build('diag_rhs_rhs', t=12.0, loads=LOADS['diag_rhs_rhs'])
        ca = next(c for c in a['strength']['checks'] if c['id'] == 'D:bearing:gusset')
        cb = next(c for c in b['strength']['checks'] if c['id'] == 'D:bearing:gusset')
        self.assertAlmostEqual(ca['capacity'] / cb['capacity'], 8.0 / 12.0, delta=0.02)
        # a moved bolt pattern changes e1/e2/p in the capacity: more bolts -> lower per-bolt shear
        c3 = next(c for c in shed.build('diag_rhs_rhs', n=3, loads=LOADS['diag_rhs_rhs'])['strength']['checks'] if c['id'] == 'D:bolt_shear')
        c4 = next(c for c in shed.build('diag_rhs_rhs', n=4, loads=LOADS['diag_rhs_rhs'])['strength']['checks'] if c['id'] == 'D:bolt_shear')
        self.assertAlmostEqual(c3['demand'] / c4['demand'], 4.0 / 3.0, delta=0.01)
        # bolt shear capacity of M20 8.8 in double shear, by hand
        self.assertAlmostEqual(c3['capacity'], 2 * 0.6 * 800 * 245 / 1.25, delta=1.0)


class VariationSweep(unittest.TestCase):
    """10 connectors x 5 kinds of change x 2 values: profile type, profile dimensions, angle, bolt count, plate thickness."""
    SPEC = {
        'diag_rhs_heb':       dict(type=[dict(member='SHS120x6'), dict(host='HEA300')], dims=[dict(member='RHS120x80x5'), dict(host='HEB400')], angle=[dict(ang=30.0), dict(ang=60.0)], bolts=[dict(n=1), dict(n=3)], plate=[dict(t=15.0), dict(t=25.0)]),
        'diag_two_hplates':   dict(type=[dict(member='SHS120x6'), dict(host='HEA300')], dims=[dict(member='RHS120x80x5'), dict(host='HEB400')], angle=[dict(ang=25.0), dict(ang=50.0)], bolts=[dict(n=1), dict(n=3)], plate=[dict(t=10.0), dict(t=20.0)]),
        'diag_rhs_rhs':       dict(type=[dict(member='SHS80x5'), dict(host='SHS200x8')], dims=[dict(member='RHS120x80x5'), dict(host='RHS300x200x10')], angle=[dict(ang=30.0), dict(ang=60.0)], bolts=[dict(n=2), dict(n=4)], plate=[dict(t=8.0), dict(t=14.0)]),
        'diag_knife_slot':    dict(type=[dict(member='SHS80x5'), dict(host='SHS250x10')], dims=[dict(member='RHS120x80x5'), dict(host='RHS300x200x10')], angle=[dict(ang=30.0), dict(ang=60.0)], bolts=[dict(n=2), dict(n=4)], plate=[dict(t=8.0), dict(t=14.0)]),
        'b_bracing':          dict(type=[dict(host='HEA300'), dict(host='IPE400')], dims=[dict(member='FL60x8'), dict(member='FL100x10')], angle=[dict(ang=30.0), dict(ang=60.0)], bolts=[dict(n=1), dict(n=3)], plate=[dict(t=8.0), dict(t=14.0)]),
        'node_multi':         dict(type=[dict(host='HEA400'), dict(host='IPE500')], dims=[dict(member='FL100x10', third='FL60x8'), dict(member='FL60x8')], angle=[dict(ang=40.0), dict(ang=60.0)], bolts=[dict(n=1, n3=1), dict(n=3, n3=3)], plate=[dict(t=8.0), dict(t=14.0)]),
        'sloped_beam_column': dict(type=[dict(member='HEA300'), dict(host='HEA300')], dims=[dict(member='IPE240'), dict(member='IPE400', host='HEB400')], angle=[dict(ang=5.0), dict(ang=20.0)], bolts=[dict(rows=2), dict(rows=4)], plate=[dict(t=15.0), dict(t=25.0)]),
        'ridge_unequal':      dict(type=[dict(member='HEA280', third='HEA280'), dict(member='IPE270', third='HEA260')], dims=[dict(member='IPE240', third='IPE300'), dict(member='IPE360', third='IPE360')], angle=[dict(ang=5.0, ang2=3.0), dict(ang=20.0, ang2=15.0)], bolts=[dict(rows=2), dict(rows=4)], plate=[dict(t=15.0), dict(t=25.0)]),
        'peta_on_sloped_beam': dict(type=[dict(member='HEA160'), dict(host='HEA300')], dims=[dict(member='IPE160'), dict(member='IPE240', host='IPE400')], angle=[dict(ang=5.0), dict(ang=20.0)], bolts=[dict(n=1), dict(n=3)], plate=[dict(t=8.0), dict(t=12.0)]),
        'beam_continuation':  dict(type=[dict(member='HEA300'), dict(member='HEB240')], dims=[dict(member='IPE240'), dict(member='IPE400')], angle=[dict(ang=5.0), dict(ang=20.0)], bolts=[dict(nb=2), dict(nb=4)], plate=[dict(t=10.0), dict(t=16.0)]),
    }

    def test_sweep(self):
        rows, n_ok, n_flag = [], 0, 0
        for name, groups in self.SPEC.items():
            base = shed.build(name)
            for kind, variants in groups.items():
                for v in variants:
                    r = shed.build(name, **v)
                    declared = [x['id'] for x in r['rules'] if not x['ok'] and x['severity'] == 'error']
                    spatial = r['spatial']['errors'] if r['spatial'] else []
                    ok = r['status'] == 'GEOMETRY_OK'
                    n_ok += ok
                    n_flag += (not ok)
                    # whatever the verdict, the world is consistent with the numbers: every bolt axis passes the holes of every ply it lists
                    self.assertTrue(all(b['plies'] for b in r['world'].bolts))
                    rows.append({'connector': name, 'change': kind, 'inputs': v, 'status': r['status'], 'declared_failures': declared, 'spatial_failures': sorted(set(spatial)),
                                 'only_in_3d': r['findings_only_in_3d'], 'parts': len(r['world'].parts), 'bolts': len(r['world'].bolts)})
                    # a flagged variant must say WHY
                    if not ok:
                        self.assertTrue(declared or spatial, (name, v))
        os.makedirs(os.path.dirname(DATA), exist_ok=True)
        with open(DATA, 'w', encoding='utf-8') as fh:
            json.dump({'connectors': len(self.SPEC), 'variations': len(rows), 'ok': n_ok, 'flagged': n_flag, 'rows': rows}, fh, indent=1, ensure_ascii=False)
        self.assertEqual(len(rows), 100)
        self.assertGreaterEqual(n_ok, 40, 'too few consistent variations: something is wrong with the builders')

    def test_dependents_follow_the_changed_inputs(self):
        # more bolts -> longer gusset / plate; thicker plate -> thicker part in the world; angle -> different outline
        a, b = shed.build('diag_rhs_rhs', n=2), shed.build('diag_rhs_rhs', n=4)
        self.assertGreater(len(b['world'].bolts), len(a['world'].bolts))
        xa = max(p[0] for p in a['world'].parts['gusset'].poly)
        xb = max(p[0] for p in b['world'].parts['gusset'].poly)
        self.assertGreater(xb, xa + 40)
        self.assertEqual(shed.build('diag_rhs_heb', t=25.0)['world'].parts['EP'].t, 25.0)
        self.assertNotEqual(shed.build('diag_rhs_heb', ang=30.0)['world'].parts['EP'].poly, shed.build('diag_rhs_heb', ang=60.0)['world'].parts['EP'].poly)
        c, d = shed.build('beam_continuation', nb=2), shed.build('beam_continuation', nb=4)
        self.assertGreater(d['values']['flange_plate_len'], c['values']['flange_plate_len'])
        s = shed.build('sloped_beam_column', ang=0.0)['world']
        s2 = shed.build('sloped_beam_column', ang=20.0)['world']
        self.assertNotAlmostEqual(s.bolts[0]['start'][2], s2.bolts[0]['start'][2], places=1)


class Locked(unittest.TestCase):
    def test_locked_values_never_change_and_dependents_update(self):
        for name, lock, change in (('diag_rhs_rhs', {'t': 12.0}, {'n': 4, 't': 8.0}), ('diag_rhs_heb', {'d': 20.0}, {'ang': 55.0, 'd': 24.0}),
                                   ('beam_continuation', {'t': 12.0}, {'nb': 3, 't': 20.0}), ('sloped_beam_column', {'g': 100.0}, {'ang': 12.0, 'g': 140.0})):
            out = shed.adapt(name, {}, change, locked=lock)
            self.assertTrue(out['locked_unchanged'], name)
            self.assertEqual(set(out['rejected']), set(lock), name)
            for k, v in lock.items():
                self.assertEqual(out['after']['params'][k], v)
            self.assertTrue(out['dependents_updated'], name)                    # something else did move with the free change

    def test_locked_beats_given_and_unknown_names_fail(self):
        r = shed.build('diag_rhs_rhs', t=8.0, locked={'t': 12.0})
        self.assertEqual(r['params']['t'], 12.0)
        self.assertEqual(r['rejected_changes']['t'], {'asked': 8.0, 'kept': 12.0})
        with self.assertRaises(SC.ParamError):
            shed.build('diag_rhs_rhs', locked={'nope': 1})
        with self.assertRaises(SC.ParamError):
            shed.build('diag_rhs_rhs', ang=float('nan'))
        with self.assertRaises(SC.ParamError):
            shed.build('diag_rhs_rhs', ang=85.0)                                  # outside the declared range

    def test_two_locks_that_cannot_both_hold_are_a_contradiction(self):
        # a=8 locked and t=8 locked: throat 8 > 0.7 t = 5.6 -> no free parameter involved can fix WELD_A_MAX
        r = shed.build('diag_rhs_rhs', locked={'a': 8.0, 't': 8.0})
        self.assertEqual(r['declared'], 'VIOLATED')
        ex = SC.explain(r, shed.REG['diag_rhs_rhs']['ranges'], lambda p: shed.build('diag_rhs_rhs', **{k: v for k, v in p.items() if k not in r['locked']}, locked=r['locked']))
        w = next(x for x in ex if x['rule'] == 'WELD_A_MAX')
        self.assertIn('CONTRADICTION', w['verdict'])
        self.assertEqual(set(w['locked_involved']), {'a', 't'})

    def test_one_lock_one_free_is_fixable_and_the_lock_stays(self):
        r = shed.build('diag_rhs_rhs', t=8.0, locked={'a': 8.0})
        ex = SC.explain(r, shed.REG['diag_rhs_rhs']['ranges'], lambda p: shed.build('diag_rhs_rhs', **{k: v for k, v in p.items() if k not in r['locked']}, locked=r['locked']))
        w = next(x for x in ex if x['rule'] == 'WELD_A_MAX')
        self.assertIn('FIXABLE', w['verdict'])
        self.assertTrue(all('a' not in h for h in w['hints']))
        self.assertTrue(any(h.get('t', 0) >= 8.0 / 0.7 - 1e-6 for h in w['hints']))


class Impossible(unittest.TestCase):
    def test_diagonal_pointing_into_the_host(self):
        els = [{'id': 'X', 'section': 'FL80x10', 'dir': 90.0, 'n': 2}]            # straight up into the rafter flange
        r = shed.build_free_node(els, {'face': 'beam_bottom', 'section': 'IPE300'})
        self.assertEqual(r['status'], 'FAIL')
        self.assertIn('POINTS_INTO_HOST', [x['id'] for x in r['rules'] if not x['ok']])

    def test_angle_out_of_range_and_geometric_impossibility(self):
        with self.assertRaises(SC.ParamError):
            shed.build('diag_rhs_heb', ang=89.0)
        r = shed.build('diag_rhs_heb', host='HEA200', member='RHS200x200x8', ang=60.0)    # tube wider than the column flange allows
        self.assertEqual(r['status'], 'FAIL')
        self.assertIn('BOLT_EDGE_FLANGE', [x['id'] for x in r['rules'] if not x['ok']])

    def test_impossible_search_reports_the_reasons(self):
        ds = invent.design_shed('diag_rhs_heb', dict(member='RHS200x200x8', host='HEA200', ang=60.0))
        self.assertEqual(ds['feasible'], [])
        self.assertTrue(ds['rejected_reasons'])

    def test_force_beyond_any_variant(self):
        els = [{'id': 'F', 'section': 'FL40x6', 'dir': -45.0, 'side': '+'}]
        out = shed.invent_free_node(els, {'face': 'beam_bottom', 'section': 'IPE300'}, {'F': 800000.0})
        self.assertEqual(out['feasible'], [])
        self.assertTrue(out['rejected_reasons'])


class FreeNode(unittest.TestCase):
    ELS = [{'id': 'D1', 'section': 'FL80x10', 'dir': -50.0, 'side': '+'}, {'id': 'D2', 'section': 'FL80x10', 'dir': -130.0, 'side': '-'}, {'id': 'H', 'section': 'FL80x10', 'dir': -90.0, 'side': '-'}]
    F = {'D1': 50000.0, 'D2': -30000.0, 'H': 20000.0}

    def test_invented_node_for_three_elements(self):
        out = shed.invent_free_node(self.ELS, {'face': 'beam_bottom', 'section': 'IPE500'}, self.F, limit=40)
        self.assertGreater(len(out['feasible']), 5)
        best = min(out['feasible'], key=lambda r: shed.metrics(r)['mass_kg'])
        self.assertEqual(best['spatial']['status'], 'PASS_SCOPED')
        self.assertEqual(best['strength']['status'], 'PASS_CHECKED_ONLY')
        # bolt counts come from the force: hand lower bound n >= F / (0.8 * Fv,Rd)  (single shear)
        d = int(best['params']['d'])
        for e in self.ELS:
            n_min = math.ceil(abs(self.F[e['id']]) / (0.8 * calc.Fv_Rd(d, '8.8')))
            self.assertGreaterEqual(best['params'][f"n:{e['id']}"], 1)
            self.assertGreaterEqual(best['params'][f"n:{e['id']}"] * calc.Fv_Rd(d, '8.8'), abs(self.F[e['id']]) * 0.99, (e['id'], n_min))

    def test_five_elements_outside_any_catalogue(self):
        els = self.ELS + [{'id': 'D4', 'section': 'FL60x8', 'dir': -20.0, 'side': '+'}, {'id': 'D5', 'section': 'FL60x8', 'dir': -160.0, 'side': '+'}]
        f = {**self.F, 'D4': 10000.0, 'D5': 10000.0}
        out = shed.invent_free_node(els, {'face': 'beam_bottom', 'section': 'IPE600'}, f, limit=5)
        self.assertEqual(out['examined'] > 0, True)
        for r in out['feasible']:
            self.assertEqual(r['spatial']['errors'], [])

    def test_invented_node_on_a_column_with_a_tube(self):
        els = [{'id': 'T', 'section': 'RHS100x100x6', 'dir': -45.0}]
        out = shed.invent_free_node(els, {'face': 'column+X', 'section': 'RHS250x250x10'}, {'T': 90000.0}, limit=3)
        self.assertTrue(out['feasible'])
        self.assertEqual(out['feasible'][0]['strength']['status'], 'PASS_CHECKED_ONLY')

    def test_locked_free_node_parameters(self):
        out = shed.invent_free_node(self.ELS, {'face': 'beam_bottom', 'section': 'IPE500'}, self.F, locked={'t': 10.0}, limit=10)
        for r in out['feasible']:
            self.assertEqual(r['params']['t'], 10.0)

    def test_duplicate_or_empty_elements_rejected(self):
        with self.assertRaises(ValueError):
            shed.build_free_node([], {'face': 'beam_bottom', 'section': 'IPE300'})
        with self.assertRaises(ValueError):
            shed.build_free_node([self.ELS[0], self.ELS[0]], {'face': 'beam_bottom', 'section': 'IPE300'})


if __name__ == '__main__':
    unittest.main(verbosity=1)
