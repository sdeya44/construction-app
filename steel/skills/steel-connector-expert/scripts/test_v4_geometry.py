#!/usr/bin/env python3
"""test_v4_geometry.py - group B: at least 50 INDEPENDENT geometry cases. Each case builds its own small world with known geometry and states the
expected verdict in advance (from the arrangement, not from the checker). Volumes are compared with arithmetic done here.
Results are written to references/geometry_cases.json. Run: python3 -B test_v4_geometry.py"""
import json, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import world3d as W3
import shed

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'geometry_cases.json')
CLASH = {'VOLUME_CLASH', 'EXACT_CLASH'}
BCLASH = {'BOLT_CLASH', 'EXACT_BOLT_CLASH'}
INTERF = {'EXACT_BOLT_INTERFERENCE'}
RESULTS = []


def plate(pid, o, w=200, h=100, t=10, holes=(), **kw):
    return W3.Part(pid, 'plate', o, (1, 0, 0), (0, 1, 0), W3.rect_polygon(w, h), t, holes=[{'u': u, 'v': v, 'd': d} for u, v, d in holes], **kw)


def lap(bolt_len=80.0, hole=22.0, d=20.0, u=50.0, shift=(0, 0, 0), start=-30.0, **kw):
    W = W3.World()
    W.add(plate('A', (0, 0, 0), holes=[(50, 50, hole)], **kw), plate('B', (0, 0, 10), holes=[(50, 50, hole)]))
    W.bolt('b', (u, 50, start), (0, 0, 1), bolt_len, d, ['A', 'B'])
    W.translate_part('B', shift)
    return W


def codes(W, **kw):
    return set(W3.check(W, access=False, **kw)['errors'])


class Geometry(unittest.TestCase):
    def case(self, cid, W, expect_any=None, expect_none=None, expect_clean=False, note='', **kw):
        got = codes(W, **kw)
        ok = True
        if expect_any is not None:
            ok &= bool(set(expect_any) & got)
        if expect_none is not None:
            ok &= not (set(expect_none) & got)
        if expect_clean:
            ok &= not got
        RESULTS.append({'id': cid, 'expected': ('any of ' + ','.join(sorted(expect_any))) if expect_any else ('none of ' + ','.join(sorted(expect_none))) if expect_none else 'clean', 'got': sorted(got), 'pass': bool(ok), 'note': note})
        self.assertTrue(ok, f'{cid}: expected {expect_any or expect_none or "clean"}, got {sorted(got)}')

    # ---------------------------------------------------------------- small and large clashes (volumes by arithmetic)
    def test_clashes(self):
        for depth in (0.05, 0.2, 1.0, 5.0, 9.0):
            W = W3.World()
            W.add(plate('A', (0, 0, 0), 100, 100, 10), plate('C', (0, 0, 10 - depth), 100, 100, 10))
            self.case(f'B01_clash_depth_{depth}', W, expect_any=CLASH, note=f'{100 * 100 * depth:.0f} mm3 by arithmetic')
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10), plate('C', (0, 0, 10), 100, 100, 10))                        # exact contact
        self.case('B02_exact_contact_is_not_a_clash', W, expect_none=CLASH)
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10), plate('C', (0, 0, 10.5), 100, 100, 10))                      # 0.5 mm gap
        self.case('B03_small_gap_is_not_a_clash', W, expect_none=CLASH)
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10), plate('C', (47, 47, 3), 4, 4, 4))                              # 4x4x4 lump inside
        self.case('B04_lump_4mm', W, expect_any=CLASH)
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10), W3.Part('C', 'plate', (50, 0, -5), (0, 1, 0), (0, 0, 1), W3.rect_polygon(100, 20), 2, ))   # thin plate crossing A
        self.case('B05_crossing_thin_plate', W, expect_any=CLASH)
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10), plate('C', (200, 0, 0), 100, 100, 10))
        self.case('B06_far_apart', W, expect_none=CLASH)

    def test_exact_volume_arithmetic(self):
        import occ_engine as OCC
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10, holes=[(50, 50, 22)]))
        want = 100 * 100 * 10 - math.pi * 11 ** 2 * 10
        self.assertAlmostEqual(OCC.volume(W, 'A'), want, delta=1.0)
        RESULTS.append({'id': 'B07_volume_plate_with_hole', 'expected': f'{want:.1f} mm3', 'got': [round(OCC.volume(W, 'A'), 1)], 'pass': True, 'note': 'pi r^2 t'})
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10, notches=[(10, 10, 30, 40)]))
        want = 100 * 100 * 10 - 20 * 30 * 10
        self.assertAlmostEqual(OCC.volume(W, 'A'), want, delta=1.0)
        RESULTS.append({'id': 'B08_volume_plate_with_notch', 'expected': f'{want} mm3', 'got': [round(OCC.volume(W, 'A'), 1)], 'pass': True, 'note': 'rectangular notch'})
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10, clips=[((1.0, 0.0, 0.0), 50.0)]))                              # keep x >= 50
        self.assertAlmostEqual(OCC.volume(W, 'A'), 50 * 100 * 10, delta=1.0)
        RESULTS.append({'id': 'B09_volume_oblique_cut_half', 'expected': '50000 mm3', 'got': [round(OCC.volume(W, 'A'), 1)], 'pass': True, 'note': 'half-space cut'})
        s = 1 / math.sqrt(2)
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 100, 100, 10, clips=[((s, s, 0.0), 100 * s)]))                                 # keep x+y >= 100 : triangle with legs 100
        self.assertAlmostEqual(OCC.volume(W, 'A'), 0.5 * 100 * 100 * 10, delta=1.0)
        RESULTS.append({'id': 'B10_volume_diagonal_cut', 'expected': '50000 mm3', 'got': [round(OCC.volume(W, 'A'), 1)], 'pass': True, 'note': 'diagonal cut: triangle'})

    # ---------------------------------------------------------------- bolts too short
    def test_short_bolts(self):
        need = 20 + W3.nut_allowance(20.0)                                     # grip 20 + washer/nut/thread
        self.case('B11_bolt_exact_length_passes', lap(bolt_len=math.ceil(need / 5) * 5, start=0.0), expect_none={'BOLT_SHORT'})
        self.case('B12_bolt_one_mm_short', lap(bolt_len=need - 1.5, start=0.0), expect_any={'BOLT_SHORT'})
        self.case('B13_bolt_ends_inside_last_ply', lap(bolt_len=15.0, start=0.0), expect_any={'BOLT_SHORT'})
        self.case('B14_bolt_ends_in_first_ply', lap(bolt_len=5.0, start=0.0), expect_any={'BOLT_SHORT'})
        self.case('B15_bolt_starts_inside_first_ply', lap(bolt_len=80.0, start=5.0), expect_any={'BOLT_SHORT'})
        self.case('B16_bolt_flush_with_last_ply_no_nut_room', lap(bolt_len=20.0, start=0.0), expect_any={'BOLT_SHORT'})
        for d in (12.0, 16.0, 24.0):
            ok_len = math.ceil((20 + W3.nut_allowance(d)) / 5) * 5
            self.case(f'B17_bolt_M{d:g}_standard_length', lap(bolt_len=ok_len, d=d, hole=d + (1 if d <= 14 else 2 if d <= 24 else 3), start=0.0), expect_none={'BOLT_SHORT'})
        W = lap(bolt_len=10.0, start=0.0)
        W.fit_bolts()                                                             # choosing the length from the plies repairs it
        self.case('B18_fit_bolts_selects_a_sufficient_length', W, expect_none={'BOLT_SHORT'})

    # ---------------------------------------------------------------- holes and axes
    def test_hole_axes(self):
        self.case('B20_aligned', lap(), expect_clean=True)
        self.case('B21_offset_0.4_in_22_hole_for_20_bolt', lap(u=50.4), expect_none={'HOLE_MISALIGNED', 'HOLE_CLEARANCE'})
        self.case('B22_offset_0.9_in_22_hole_for_20_bolt_fits', lap(u=50.9), expect_clean=True, note='radial clearance (22-20)/2 = 1.0 mm >= 0.9 mm')
        self.case('B22b_offset_1.2_exceeds_the_1.0_clearance', lap(u=51.2), expect_any={'HOLE_CLEARANCE', 'EXACT_BOLT_INTERFERENCE'})
        self.case('B23_offset_1.4', lap(u=51.4), expect_any={'HOLE_MISALIGNED', 'HOLE_CLEARANCE', 'EXACT_BOLT_INTERFERENCE'})
        self.case('B24_hole13_bolt12_dev_0.9', lap(hole=13.0, d=12.0, u=50.9), expect_any={'HOLE_CLEARANCE', 'EXACT_BOLT_INTERFERENCE'})
        self.case('B25_hole13_bolt12_dev_0.4', lap(hole=13.0, d=12.0, u=50.4), expect_none={'HOLE_CLEARANCE', 'EXACT_BOLT_INTERFERENCE'})
        self.case('B26_hole_smaller_than_bolt', lap(hole=19.0, d=20.0), expect_any={'HOLE_SMALLER_THAN_BOLT', 'EXACT_BOLT_INTERFERENCE'})
        for sh in ((60, 0, 0), (0, 60, 0), (-60, 0, 0), (0, -30, 0), (36, 36, 0)):
            self.case(f'B27_plate_shift_{sh}', lap(shift=sh), expect_any={'HOLE_MISALIGNED'})
        self.case('B28_plate_moved_along_bolt_axis_is_a_gap_not_misalignment', lap(shift=(0, 0, 3.0)), expect_none={'HOLE_MISALIGNED'})
        W = lap()
        W.parts['B'].holes = []
        self.case('B29_missing_hole_in_second_ply', W, expect_any={'HOLE_MISALIGNED'})
        W = lap()
        W.bolts[0]['direction'] = W3.unit((math.sin(math.radians(5)), 0, math.cos(math.radians(5))))
        self.case('B30_bolt_tilted_5_degrees', W, expect_any={'BOLT_OBLIQUE'})
        W = lap()
        W.bolts[0]['direction'] = W3.unit((math.sin(math.radians(1.5)), 0, math.cos(math.radians(1.5))))
        self.case('B31_bolt_tilted_1.5_degrees_ok', W, expect_none={'BOLT_OBLIQUE'})

    # ---------------------------------------------------------------- holes damaged by cuts
    def test_cuts_through_holes(self):
        self.case('B32_aabb_void_through_hole', lap(void=[(40, 40, -1, 52, 70, 11)]) if False else _lap_void([(40, 40, -1, 52, 70, 11)]), expect_any={'HOLE_CUT', 'EXACT_BOLT_INTERFERENCE'})
        self.case('B33_void_far_from_hole', _lap_void([(120, 10, -1, 140, 30, 11)]), expect_clean=True)
        W = _lap_void([])
        W.parts['A'].voids = [{'c': (50.0, 50.0, 5.0), 'ax': ((math.cos(.5), math.sin(.5), 0), (-math.sin(.5), math.cos(.5), 0), (0, 0, 1)), 'h': (4.0, 30.0, 8.0)}]
        self.case('B34_oriented_void_through_hole', W, expect_any={'HOLE_CUT'})
        W = _lap_void([])
        W.parts['A'].clips = [((1.0, 0.0, 0.0), 55.0)]                                                   # cuts away x < 55 : through the hole at x=50
        self.case('B35_oblique_cut_through_hole', W, expect_any={'HOLE_CUT', 'HOLE_CUT_EDGE'})
        W = _lap_void([])
        W.parts['A'].notches = [(45, 45, 60, 60)]
        self.case('B36_notch_over_hole', W, expect_any={'HOLE_IN_CUT'})
        W = _lap_void([])
        W.parts['A'].holes = [{'u': 8.0, 'v': 50.0, 'd': 22.0}]
        W.bolts[0]['start'] = (8.0, 50.0, -30.0)
        self.case('B37_hole_breaks_plate_edge', W, expect_any={'HOLE_CUT_EDGE'})

    # ---------------------------------------------------------------- welds
    def test_welds(self):
        W = W3.World()
        W.add(plate('P', (0, 0, 0), 100, 100, 10), plate('Q', (0, 0, -10), 100, 100, 10))
        W.weld('w', 'P', 'Q', (0, 50, 0), (100, 50, 0), 5)
        self.case('B38_weld_on_both_parts', W, expect_clean=True)
        W = W3.World()
        W.add(plate('P', (0, 0, 0), 100, 100, 10), plate('Q', (0, 0, -30), 100, 100, 10))                     # Q 20 mm below P: the seam touches only P
        W.weld('w', 'P', 'Q', (0, 50, 0), (100, 50, 0), 5)
        self.case('B39_weld_without_contact_to_second_part', W, expect_any={'WELD_PATH'})
        W = W3.World()
        W.add(plate('P', (0, 0, 0), 100, 100, 10))
        W.weld('w', 'P', 'NOPE', (0, 50, 0), (100, 50, 0), 5)
        self.case('B40_weld_to_missing_part', W, expect_any={'WELD_TARGET'})
        W = W3.World()
        W.add(plate('P', (0, 0, 0), 100, 100, 10, notches=[(40, 0, 60, 100)]), plate('Q', (0, 0, -10), 100, 100, 10))
        W.weld('w', 'P', 'Q', (0, 50, 0), (100, 50, 0), 5)
        W3.check(W, access=False)
        self.assertAlmostEqual(W.welds[0]['effective_length'], 80.0, delta=3.0)
        RESULTS.append({'id': 'B41_weld_shortened_by_a_cut', 'expected': 'effective length 80 mm', 'got': [round(W.welds[0]['effective_length'], 1)], 'pass': True, 'note': '100 - 20 mm notch'})
        W = W3.World()
        W.add(plate('P', (0, 0, 0), 100, 100, 10, notches=[(0, 0, 100, 100)]), plate('Q', (0, 0, -10), 100, 100, 10))
        W.weld('w', 'P', 'Q', (0, 50, 0), (100, 50, 0), 5)
        self.case('B42_weld_entirely_cut_away', W, expect_any={'WELD_PATH'})
        W = W3.World()
        W.add(plate('P', (0, 0, 0), 100, 100, 10), plate('Q', (0, 0, -10), 100, 100, 10))
        W.weld('w', 'P', 'P', (0, 50, 0), (100, 50, 0), 5)
        self.case('B43_weld_of_a_part_to_itself', W, expect_any={'WELD_TARGET'})

    # ---------------------------------------------------------------- frames: rotation of the whole connector in space
    def test_rotation_invariance(self):
        import repair3d
        rots = []
        for ax, ang in (((0, 0, 1), 37.0), ((1, 0, 0), 90.0), ((0, 1, 0), 123.0), ((1, 1, 1), 61.0), ((1, -2, 3), 200.0)):
            rots.append(_rodrigues(ax, ang))
        for name in ('diag_rhs_rhs', 'diag_rhs_heb', 'sloped_beam_column', 'peta_on_sloped_beam', 'beam_continuation'):
            base = shed.build(name)
            base_codes = set(base['spatial']['errors'])
            vol0 = _total_volume(base['world'])
            for k, Rm in enumerate(rots[:2] if name != 'diag_rhs_rhs' else rots):
                r = shed.build(name)
                W = r['world']
                W.transform(Rm, (123.0, -456.0, 789.0))
                chk = W3.check(W, access=False)
                same = set(chk['errors']) == base_codes
                vol = _total_volume(W)
                ok = same and abs(vol - vol0) < 1e-3 * vol0
                RESULTS.append({'id': f'B44_rotate_{name}_{k}', 'expected': f'same verdict {sorted(base_codes)} and same volume', 'got': sorted(chk['errors']), 'pass': bool(ok), 'note': f'volume {vol0:.0f} -> {vol:.0f}'})
                self.assertTrue(ok, (name, k, chk['errors'], vol0, vol))

    def test_rotated_faulty_connector_is_still_faulty(self):
        r = shed.build('ridge_unequal', dz2=60.0)
        W = r['world']
        W.transform(_rodrigues((1, 2, 3), 77.0), (10.0, 20.0, 30.0))
        self.case('B50_rotated_ridge_with_plate_offset', W, expect_any={'HOLE_MISALIGNED'})
        with self.assertRaises(ValueError):
            W.transform([[1, 0, 0], [0, 1, 0], [0, 0, -1]])                  # a reflection is not a rotation
        with self.assertRaises(ValueError):
            W.transform([[2, 0, 0], [0, 1, 0], [0, 0, 1]])

    # ---------------------------------------------------------------- non-parallel plates
    def test_non_parallel_plates(self):
        for ang, ok in ((2.0, True), (10.0, False), (30.0, False), (60.0, False)):
            W = W3.World()
            th = math.radians(ang)
            W.add(plate('A', (0, 0, 0), 200, 100, 10, holes=[(50, 50, 22)]))
            B = W3.Part('B', 'plate', (0, 0, 10), (math.cos(th), 0, -math.sin(th)), (0, 1, 0), W3.rect_polygon(200, 100), 10, holes=[{'u': 50, 'v': 50, 'd': 22}])
            W.add(B)
            W.bolt('b', (50, 50, -30), (0, 0, 1), 85, 20, ['A', 'B'])
            self.case(f'B51_two_plates_{ang}_deg_apart', W, expect_none={'BOLT_OBLIQUE'} if ok else None, expect_any=None if ok else {'BOLT_OBLIQUE', 'HOLE_MISALIGNED', 'BOLT_SHORT'})

    # ---------------------------------------------------------------- access
    def test_access(self):
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 200, 100, 10, holes=[(50, 50, 22)]), plate('B', (0, 0, 10), 200, 100, 10, holes=[(50, 50, 22)]))
        W.bolt('b', (50, 50, 0), (0, 0, 1), 55, 20, ['A', 'B'])
        W.add(plate('K', (30, 30, 62), 40, 40, 10))                              # a plate just beyond the bolt end: the socket cannot fit
        iss = W3.check(W)['issues']
        got = {i['code'] for i in iss if i['severity'] == 'warning'}
        RESULTS.append({'id': 'B52_access_blocked_nut_side', 'expected': 'ACCESS_NUT or ACCESS_HEAD warning', 'got': sorted(got), 'pass': bool({'ACCESS_NUT', 'ACCESS_HEAD'} & got), 'note': 'tool envelope is generic'})
        self.assertTrue({'ACCESS_NUT', 'ACCESS_HEAD'} & got)
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 200, 100, 10, holes=[(50, 50, 22)]), plate('B', (0, 0, 10), 200, 100, 10, holes=[(50, 50, 22)]))
        W.bolt('b', (50, 50, 0), (0, 0, 1), 55, 20, ['A', 'B'])
        got = {i['code'] for i in W3.check(W)['issues']}
        self.assertFalse({'ACCESS_NUT', 'ACCESS_HEAD'} & got)
        RESULTS.append({'id': 'B53_access_free', 'expected': 'no access warning', 'got': sorted(got), 'pass': True, 'note': ''})

    def test_bolt_orientation_chosen_for_access(self):
        # head side blocked by plate K above: fit_bolts must flip the bolt so the head stands on the free side
        W = W3.World()
        W.add(plate('A', (0, 0, 0), 200, 100, 10, holes=[(50, 50, 22)]), plate('B', (0, 0, 10), 200, 100, 10, holes=[(50, 50, 22)]),
              plate('K', (30, 30, -24), 40, 40, 4))
        W.bolt('b', (50, 50, 40), (0, 0, -1), 80, 20, ['A', 'B'])
        W.fit_bolts()
        flipped = bool(W.bolts[0].get('flipped'))
        RESULTS.append({'id': 'B54_flip_bolt_to_clear_the_blocked_side', 'expected': 'flipped (head above is blocked)', 'got': [flipped], 'pass': flipped, 'note': 'head/nut zones sampled'})
        self.assertTrue(flipped)
        self.assertNotIn('EXACT_BOLT_CLASH', codes(W))

    def test_clearance_rule_independent_of_the_exact_kernel(self):
        # the sampled fallback has no boolean solids: only the explicit clearance rule can see a 0.9 mm offset in a 13 mm hole for a 12 mm bolt
        W = lap(hole=13.0, d=12.0, u=50.9)
        got = set(W3.check(W, access=False, exact=False)['errors'])
        RESULTS.append({'id': 'B55_clearance_rule_without_kernel', 'expected': 'HOLE_CLEARANCE', 'got': sorted(got), 'pass': 'HOLE_CLEARANCE' in got, 'note': 'sampled fallback'})
        self.assertIn('HOLE_CLEARANCE', got)
        self.assertNotIn('HOLE_CLEARANCE', set(W3.check(lap(hole=13.0, d=12.0, u=50.4), access=False, exact=False)['errors']))

    def test_zz_write_results(self):
        pass


def _lap_void(voids):
    W = W3.World()
    W.add(plate('A', (0, 0, 0), holes=[(50, 50, 22)], voids=voids), plate('B', (0, 0, 10), holes=[(50, 50, 22)]))
    W.bolt('b', (50, 50, 0), (0, 0, 1), 55, 20, ['A', 'B'])
    return W


def _rodrigues(axis, deg):
    k = W3.unit(axis)
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    K = [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]
    return [[(1.0 if i == j else 0.0) * c + (1 - c) * k[i] * k[j] + s * K[i][j] for j in range(3)] for i in range(3)]


def _total_volume(W):
    import occ_engine as OCC
    return sum(OCC.volume(W, pid) for pid in W.parts)


def tearDownModule():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as fh:
        json.dump({'cases': len(RESULTS), 'passed': sum(1 for r in RESULTS if r['pass']), 'results': RESULTS}, fh, indent=1, ensure_ascii=False)


if __name__ == '__main__':
    unittest.main(verbosity=1)
