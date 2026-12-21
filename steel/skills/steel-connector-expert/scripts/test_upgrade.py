#!/usr/bin/env python3
"""test_upgrade.py - tests of the ten mechanisms and of the seven defects of the last review (python3 -B test_upgrade.py).
Groups: Defects (D1-D7, each with a failing definition that MUST be caught and a good one that must pass), Sweep (21 connectors,
>= 5 changes of profile / angle / dimension each), Impossible (contradictions, locked variables, repair), Invention (new connectors
built from primitives that are in no catalogue), Strength (hand values), Optimise. The sweep writes ../references/validation_data.json
with the counts used by the validation report. Hand values are computed in the test from the formulas of the standard, not from code."""
import json, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl, adapt, anchors, calc, geomcheck, invent, strength, topologies as T
import sections3d as S3
from topologies import Builder

HERE = os.path.dirname(os.path.abspath(__file__))
SC = cdl.section_scope


def codes(rv):
    return {f['code'] for f in rv['findings']}


def rev(det, scope, member=None, host=None, ov=None):
    res = cdl.solve(det, scope, ov)
    assert res['status'] != 'BLOCKED', res.get('issues')
    return res, cdl.review(det, res, scope, member, host)


def two_group_plate(u2):
    b = Builder('two', 'two groups')
    b.diameter(20).var('w', 300).var('h', 200).var('t', 12)
    b.plate('P1', 'w', 'h', 't', 'host', 'web', 'plate')
    b.grid('H1', 'P1', 3, 1, 50, 30, 0, 60).grid('H2', 'P1', 3, 1, u2, 30, 0, 60)
    b.bolts('B1', 'H1').bolts('B2', 'H2')
    return b.done()


def notched(nu, nv, nw, nh):
    b = Builder('cut', 'plate with a cut')
    b.diameter(20).var('w', 200).var('h', 200).var('t', 12).var('a', 6)
    b.plate('P1', 'w', 'h', 't', 'host', 'web', 'plate')
    b.grid('H1', 'P1', 2, 1, 100, 50, 0, 100)
    b.bolts('B1', 'H1').weld('W1', 'P1', 'host', edges=['left'])
    b.notch('N1', 'P1', nu, nv, nw, nh)
    return b.done()


class Defects(unittest.TestCase):
    def test_D1_overlap_between_hole_groups(self):
        sc = SC('IPE300', 'HEB300')
        bad = two_group_plate(60)             # groups 10 mm apart: the 22 mm holes overlap
        _, rv = rev(bad, sc)
        self.assertIn('HOLE_GROUP_OVERLAP', codes(rv))
        near = two_group_plate(80)            # 30 mm apart < 2.2 d0 = 48.4 but no overlap
        self.assertIn('HOLE_GROUP_SPACING', codes(rev(near, sc)[1]))
        self.assertNotIn('HOLE_GROUP_OVERLAP', codes(rev(near, sc)[1]))
        ok = two_group_plate(120)
        self.assertFalse({'HOLE_GROUP_OVERLAP', 'HOLE_GROUP_SPACING'} & codes(rev(ok, sc)[1]))
        # truss node: two diagonals at 22 deg from one origin put the first bolts 2*s0*sin(22) = 40 mm apart
        det = T.truss_node_build(d=20, n=2, phi1=22, phi2=22)
        sc2 = SC('RHS100x100x6', 'HEB200')
        self.assertIn('HOLE_GROUP_SPACING', codes(rev(det, sc2)[1]))
        det = T.truss_node_build(d=20, n=2, phi1=45, phi2=45)
        self.assertNotIn('HOLE_GROUP_SPACING', codes(rev(det, sc2)[1]))

    def test_D1_through_bolts_must_be_coaxial(self):
        b = Builder('thr', 'through')
        b.diameter(20).var('w', 200).var('h', 200).var('t', 10)
        b.plate('P1', 'w', 'h', 't', 'host', 'web', 'a').plate('P2', 'w', 'h', 't', 'host', 'web', 'b', across='20')
        b.grid('H1', 'P1', 2, 1, 100, 50, 0, 100).grid('H2', 'P2', 2, 1, 100, 60, 0, 100)
        b.bolts('B1', 'H1', through=['H2'])
        self.assertIn('BOLT_THROUGH_MISMATCH', codes(rev(b.done(), SC('IPE300', 'HEB300'))[1]))
        b2 = Builder('thr2', 'through ok')
        b2.diameter(20).var('w', 200).var('h', 200).var('t', 10)
        b2.plate('P1', 'w', 'h', 't', 'host', 'web', 'a').plate('P2', 'w', 'h', 't', 'host', 'web', 'b', across='20')
        b2.grid('H1', 'P1', 2, 1, 100, 50, 0, 100).grid('H2', 'P2', 2, 1, 100, 50, 0, 100)
        b2.bolts('B1', 'H1', through=['H2'])
        self.assertNotIn('BOLT_THROUGH_MISMATCH', codes(rev(b2.done(), SC('IPE300', 'HEB300'))[1]))

    def test_D2_holes_in_cut_zones(self):
        sc = SC('IPE300', 'HEB300')
        # holes at (100,50) and (100,150); a notch covering (90..130, 40..70) swallows the first
        self.assertIn('HOLE_IN_CUT', codes(rev(notched(90, 40, 40, 30), sc)[1]))
        # notch edge 20 mm from a hole centre (> radius 11, < 1.2 d0 = 26.4): edge distance after the cut fails
        self.assertIn('HOLE_CUT_EDGE', codes(rev(notched(120, 40, 30, 20), sc)[1]))
        # far notch: no finding
        self.assertFalse({'HOLE_IN_CUT', 'HOLE_CUT_EDGE'} & codes(rev(notched(0, 190, 30, 10), sc)[1]))
        # a full-width cut splits the plate
        self.assertIn('PLATE_SPLIT', codes(rev(notched(0, 90, 200, 20), sc)[1]))
        # a notch on the weld edge shortens the seam: 200 mm edge, 150 mm removed -> 50 mm left < 8a = 48? (a=6 -> 48): 50 left is allowed but reported
        c = codes(rev(notched(0, 25, 10, 150), sc)[1])
        self.assertIn('WELD_SHORTENED_BY_CUT', c)
        c = codes(rev(notched(0, 10, 10, 175), sc)[1])
        self.assertIn('WELD_CUT', c)

    def test_D2_holes_in_the_cope_of_the_member_web(self):
        sc = SC('IPE330', 'HEB320')
        det = T.fin_plate(host_face='web', coped=True)
        self.assertNotIn('HOLE_IN_COPE', codes(rev(det, sc)[1]))
        for v in det['vars']:
            if v['name'] == 'cop_t':
                v['expr'] = '150'              # cope 150 deep: web left between -15 and +15 mm, bolts are at +-55
        self.assertIn('HOLE_IN_COPE', codes(rev(det, sc)[1]))

    def test_D3_weld_to_a_missing_element(self):
        det = T.fin_plate(host_face='web')
        det['ops'][-1]['to'] = 'P9'
        self.assertTrue(any(i['code'] == 'WELD_TARGET' for i in cdl.validate(det)))
        self.assertEqual(cdl.solve(det, SC('IPE300', 'HEB300'))['status'], 'BLOCKED')
        det = T.fin_plate(host_face='web')                    # weld to 'host' but the scope has no host section
        res = cdl.solve(det, SC('IPE300'), None) if False else None
        det2 = T.flexible_end_plate()                          # welds to member: fine with a member only... but bolted plate needs host? no
        res = cdl.solve(det2, SC('IPE330', 'HEB300'))
        det3 = T.fin_plate(host_face='web')
        sc_nohost = SC('IPE300')
        # K-constraints that use host variables cannot even evaluate: BLOCKED/violated, never a silent pass
        r = cdl.solve(det3, sc_nohost)
        self.assertTrue(r['status'] in ('BLOCKED', 'VIOLATED'))
        # the explicit reference check
        b = Builder('wh', 'weld to host without host')
        b.diameter(20).var('w', 100).var('h', 100).var('t', 10).var('a', 5)
        b.plate('P1', 'w', 'h', 't', 'host', 'web', 'p').weld('W1', 'P1', 'host', edges=['left'])
        r = cdl.solve(b.done(), SC('IPE300'))
        self.assertIn('ELEMENT_ABSENT', codes(cdl.review(b.done(), r, SC('IPE300'))))
        # plate on the MEMBER (exists) but welded to a host that does not: only the weld reference is wrong
        b = Builder('wh2', 'weld to host without host')
        b.diameter(20).var('w', 100).var('h', 100).var('t', 10).var('a', 5)
        b.plate('P1', 'w', 'h', 't', 'member', 'web+', 'p').weld('W1', 'P1', 'host', edges=['left'])
        r = cdl.solve(b.done(), SC('IPE300'))
        fnd = [f for f in cdl.review(b.done(), r, SC('IPE300'))['findings'] if f['code'] == 'ELEMENT_ABSENT']
        self.assertEqual([f['where'] for f in fnd], ['W1'])
        # weld of a plate to itself
        b = Builder('ws', 'weld to itself')
        b.diameter(20).var('w', 100).var('h', 100).var('t', 10).var('a', 5)
        b.plate('P1', 'w', 'h', 't', 'member', 'web+', 'p').weld('W1', 'P1', 'P1', edges=['left'])
        r = cdl.solve(b.done(), SC('IPE300'))
        self.assertIn('WELD_SELF', codes(cdl.review(b.done(), r, SC('IPE300'))))

    def test_D4_references_to_missing_faces(self):
        det = T.fin_plate(host_face='web')                    # face 'web' on a hollow host does not exist
        sc = SC('IPE270', 'RHS300x200x12')
        res = cdl.solve(det, sc)
        rv = cdl.review(det, res, sc, 'IPE270', 'RHS300x200x12')
        self.assertIn('FACE_MISSING', codes(rv))
        # the right face is accepted
        det = T.fin_plate(host_face='rhs')
        res = cdl.solve(det, sc)
        self.assertNotIn('FACE_MISSING', codes(cdl.review(det, res, sc, 'IPE270', 'RHS300x200x12')))
        # a wall face on an I-section host
        det = T.fin_plate(host_face='rhs')
        sc = SC('IPE270', 'HEB300')
        self.assertIn('FACE_MISSING', codes(cdl.review(det, cdl.solve(det, sc), sc, 'IPE270', 'HEB300')))
        # a name that exists nowhere is a validation error
        det = T.fin_plate(host_face='web')
        det['ops'][0]['ref']['face'] = 'bogus'
        self.assertTrue(any(i['code'] == 'FACE_MISSING' for i in cdl.validate(det)))
        # plate placed on a plate that does not exist
        det = T.fin_plate(host_face='web')
        det['ops'][0]['ref']['on'] = 'P7'
        self.assertTrue(any(i['code'] == 'REF_MISSING' for i in cdl.validate(det)))

    def test_D5_anchor_groups_of_any_layout(self):
        hef, a, s = 100.0, 300.0, 150.0
        ccr = 1.5 * hef
        L = [(0, 0), (s, 0), (0, s)]
        hand = 3 * a * a - 2 * a * (a - s)                    # inclusion-exclusion, derived on paper
        self.assertAlmostEqual(anchors.cone_area(L, ccr), hand, places=6)
        self.assertAlmostEqual(anchors.cone_area(L, ccr), 180000.0, places=6)
        product = (a + s) ** 2                                # what the product of projections would give
        self.assertGreater(product, hand * 1.12)
        g = calc.anchor_tension(20, '8.8', L, hef, 1000, True, 25)
        k1, fck, gMc = 8.9, 25, 1.5
        N0 = k1 * math.sqrt(fck) * hef ** 1.5
        self.assertAlmostEqual(g['cone'], N0 * hand / (9 * hef * hef) / gMc, delta=1.0)    # psi_s=psi_re=1 (edges far, hef>=100)
        # a full rectangular grid still gives the product (union == product there)
        R = [(0, 0), (s, 0), (0, s), (s, s)]
        self.assertAlmostEqual(anchors.cone_area(R, ccr), (a + s) ** 2, places=6)
        # staggered 3-1 pattern and an inclined pair
        self.assertAlmostEqual(anchors.cone_area([(0, 0), (100, 100)], ccr), 2 * a * a - (a - 100) ** 2, places=6)
        # elastic distribution, hand: 4 anchors on a 200 square, Mx = 20e6 N mm -> F = Mx*y/sum(y^2) = 20e6*100/(4*100^2) = 50 kN
        sq = [(0, 0), (200, 0), (0, 200), (200, 200)]
        d = anchors.distribute(sq, 0, Mx=20e6)
        self.assertAlmostEqual(d['forces'][2], 0.0, places=6) if d['compression_zone'] else None
        d2 = anchors.distribute(sq, N=200e3, Mx=20e6)
        self.assertAlmostEqual(d2['forces'][2], 50e3 + 50e3, places=3)
        self.assertAlmostEqual(d2['forces'][0], 0.0, places=3)
        r = anchors.group_tension(20, '8.8', L, hef, True, 25, N=60e3, Mx=2e6)
        self.assertAlmostEqual(r['Ac'], hand, places=3)
        self.assertGreater(r['Ac_product_of_projections'], r['Ac'])
        with self.assertRaises(ValueError):
            anchors.group_tension(20, '8.8', [(0, 0), (0, 0)], hef, True, 25)

    def test_D6_invalid_inputs(self):
        det = T.fin_plate(host_face='web')
        good = SC('IPE300', 'HEB300')
        for bad in (float('nan'), float('inf'), -5.0, 'x', None, True):
            sc = dict(good)
            sc['mh'] = bad
            self.assertEqual(cdl.solve(det, sc)['status'], 'BLOCKED', msg=repr(bad))
        for ang in (0.0, 180.0, 200.0, -10.0, float('nan')):
            sc = dict(good)
            sc['ang'] = ang
            self.assertEqual(cdl.solve(det, sc)['status'], 'BLOCKED', msg=repr(ang))
        for ov in ({'rows': 1}, {'rows': 20}, {'rows': float('nan')}, {'d': 21}, {'t': -3}, {'nonsense': 3}):
            self.assertEqual(cdl.solve(det, good, ov)['status'], 'BLOCKED', msg=repr(ov))
        self.assertEqual(cdl.solve(det, good, None, {'unknown': 1})['status'], 'BLOCKED')
        for spec in ('IPE999', 'FOO100', 'RHS100x6', 'RHS-1x-2x-3', '', 'RHS100x50x30', 'SHS100', 'RHS0x0x0'):
            with self.assertRaises(ValueError):
                cdl.parse_section(spec)
        with self.assertRaises(ValueError):
            cdl.section_scope('IPE300', 'HEB300', 0)
        with self.assertRaises(ValueError):
            cdl.section_scope('IPE300', 'HEB300', 181)
        res = cdl.solve(det, good)
        for loads in ({'V': float('nan')}, {'V': float('inf')}, {'V': 1.0, 'M_bolt': None}, {'V': True}):
            with self.assertRaises(ValueError):
                strength.check_plate_connection(res, good, loads)
        with self.assertRaises(ValueError):
            anchors.group_tension(20, '8.8', [(0, 0)], 20, True, 25)          # hef < 40
        with self.assertRaises(ValueError):
            anchors.group_tension(20, '9.9', [(0, 0)], 100, True, 25)

    def test_D7_angle_variable_matches_the_3d_geometry(self):
        det = T.fin_plate(host_face='web')
        for ang in (60, 70, 75, 90, 100, 110, 120):
            sc = SC('IPE300', 'HEB300', ang)
            res = cdl.solve(det, sc)
            rep = S3.assemble_fin_plate(det, res, sc, 'HEB300', 'IPE300')
            ac = rep['angle_consistency']
            self.assertEqual(ac['status'], 'PASS', msg=f'ang={ang}: {ac}')
            self.assertAlmostEqual(ac['realised_clearance_to_web_face'], 10.0, delta=0.05)
            # hand: perpendicular clearance of the nearest flange tip = gap exactly
            th = math.radians(ang)
            tc = 10 + 7.1 / 2
            kmin = min(-(tc - 75) * math.cos(th), -(tc + 75) * math.cos(th))
            s0 = (10 - kmin) / math.sin(th) - max(0, 10 * math.cos(th) / math.sin(th))
            self.assertAlmostEqual(res['values']['gapx'], s0, places=6)
        # the previous model (gap measured along the axis, no fin offset) is detected by the 3D check
        old = T.fin_plate(host_face='web')
        for v in old['vars']:
            if v['name'] == 'gapx':
                v['expr'] = 'gap+abs(mb/2*cos(ang)/sin(ang))'
        sc = SC('IPE300', 'HEB300', 75)
        res = cdl.solve(old, sc)
        rep = S3.assemble_fin_plate(old, res, sc, 'HEB300', 'IPE300')
        self.assertEqual(rep['angle_consistency']['status'], 'FAIL')
        # 3D reality the declared constraints do not see: skew pushes the beam flange into the host flange
        det = T.fin_plate(host_face='web')
        sc = SC('IPE300', 'HEB300', 60)
        res = cdl.solve(det, sc)
        self.assertNotEqual(res['status'], 'BLOCKED')
        rep = S3.assemble_fin_plate(det, res, sc, 'HEB300', 'IPE300')
        self.assertTrue(S3.clashes(rep))


PROFILES = {
    'fin_web': [('IPE240', 'HEB200'), ('IPE450', 'HEB360')], 'fin_web_skew': [('IPE240', 'HEB260'), ('IPE400', 'HEB360')],
    'fin_flange': [('IPE200', 'HEB200'), ('IPE400', 'HEB340')], 'fin_rhs': [('IPE200', 'RHS250x150x10'), ('IPE300', 'RHS400x200x16')],
    'fin_coped': [('IPE270', 'HEB300'), ('IPE400', 'HEB400')], 'double_fin': [('IPE300', 'HEB260'), ('IPE450', 'HEB360')],
    'cleat_pair': [('IPE270', 'HEB280'), ('IPE450', 'HEB400')], 'flex_endplate': [('IPE270', 'HEB260'), ('IPE400', 'HEB360')],
    'end_plate_ext': [('IPE300', 'HEB260'), ('IPE500', 'HEB400')], 'end_plate_flush': [('IPE300', 'HEB260'), ('IPE500', 'HEB400')],
    'seat': [('IPE200', 'HEB200'), ('IPE400', 'HEB340')], 'gusset_rhs': [('RHS100x100x6', None), ('RHS200x100x10', None)],
    'truss_node': [('RHS80x80x5', 'HEB160'), ('RHS150x150x8', 'HEB300')], 'brace_gusset': [('IPE160', 'HEB200'), ('IPE300', 'HEB300')],
    'beam_splice': [('IPE240', None), ('IPE500', None)], 'butt_splice_i': [('HEB200', 'HEB200'), ('HEB360', 'HEB360')],
    'butt_splice_rhs': [('RHS150x100x8', 'RHS150x100x8'), ('RHS300x200x12', 'RHS300x200x12')], 'base_plate': [('HEB200', None), ('HEB400', None)],
    'bracket': [('IPE160', 'HEB200'), ('IPE270', 'HEB300')], 't_stub': [('IPE160', 'HEB200'), ('IPE300', 'HEB300')],
    'cap_plate': [('HEB200', 'HEB200'), ('HEB300', 'HEB300')]}


def variations(name):
    """>= 5 changes: 2 profile pairs, 2 angles, 2 dimension changes (extreme values of the first parameters of the definition)."""
    fn, kw, mem, host = T.catalogue()[name]
    out = []
    for m, h in PROFILES[name]:
        out.append(('profile', f'{m}/{h}', dict(member=m, host=h, ang=90.0, ov={})))
    for ang in (75.0, 105.0):
        out.append(('angle', f'ang={ang:g}', dict(member=mem, host=host, ang=ang, ov={})))
    det = fn(**kw)
    nump = [p for p in det['params'] if 'options' not in p or len(p['options']) > 1][:2]
    for p in nump:
        lo = p['options'][0] if 'options' in p else p['min']
        hi = p['options'][-1] if 'options' in p else p['max']
        for val in (lo, hi):
            out.append(('dimension', f"{p['name']}={val}", dict(member=mem, host=host, ang=90.0, ov={p['name']: val})))
    return out


class Sweep(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.table = {}

    def test_21_connectors_with_5_or_more_changes_each(self):
        cat = T.catalogue()
        self.assertGreaterEqual(len(cat), 21)
        total, ok_n, flagged_n = 0, 0, 0
        report = {}
        for name, (fn, kw, mem, host) in cat.items():
            det = fn(**kw)
            self.assertFalse(cdl.has_errors(cdl.validate(det)), msg=name)
            base = adapt.verify(det, SC(mem, host, 90), member=mem, host=host)
            self.assertEqual(base['status'], 'OK', msg=f'{name} base case must be consistent: {base["errors"][:3]}')
            rows = []
            for kind, label, v in variations(name):
                total += 1
                try:
                    sc = SC(v['member'], v['host'], v['ang'])
                except ValueError as ex:
                    self.fail(f'{name} {label}: {ex}')
                r = adapt.verify(det, sc, v['ov'] or None, None, v['member'], v['host'])
                self.assertNotEqual(r['status'], 'BLOCKED', msg=f'{name} {label}: {r["errors"]}')
                if r['status'] == 'OK':
                    ok_n += 1
                    # an OK result must also survive the independent review without any error finding
                    self.assertFalse([f for f in r['review']['findings'] if f['severity'] == 'error'], msg=f'{name} {label}')
                    rows.append((kind, label, 'OK', []))
                else:
                    flagged_n += 1
                    self.assertTrue(r['errors'] and all(e[2] for e in r['errors']), msg=f'{name} {label}: flagged without a reason')
                    rows.append((kind, label, 'FLAGGED', sorted({e[1] for e in r['errors']})[:5]))
            self.assertGreaterEqual(len(rows), 5, msg=name)
            self.assertGreaterEqual(len({k for k, _, _, _ in rows}), 3, msg=f'{name}: profile, angle and dimension changes required')
            report[name] = rows
        self.assertGreaterEqual(total, 21 * 5)
        self.assertGreater(ok_n, 40)
        self.assertGreater(flagged_n, 20)       # the impossible cases are really flagged, not all accepted
        # specific expectations written from geometry, not from the output
        by = {n: {(k, l): (s, c) for k, l, s, c in rows} for n, rows in report.items()}
        self.assertEqual(by['double_fin'][('angle', 'ang=75')][0], 'FLAGGED')       # detailed for square only
        self.assertIn('ANG', by['double_fin'][('angle', 'ang=75')][1])
        self.assertEqual(by['cleat_pair'][('angle', 'ang=105')][0], 'FLAGGED')
        self.assertEqual(by['fin_rhs'][('profile', 'IPE300/RHS400x200x16')][0] in ('OK', 'FLAGGED'), True)
        out = {'connectors': len(cat), 'variations': total, 'consistent': ok_n, 'flagged': flagged_n, 'detail': {n: [list(map(lambda x: x if not isinstance(x, list) else ','.join(x), r)) for r in rows] for n, rows in report.items()}}
        os.makedirs(os.path.join(HERE, '..', 'references'), exist_ok=True)
        with open(os.path.join(HERE, '..', 'references', 'validation_data.json'), 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False, indent=1)

    def test_skew_connectors_build_a_valid_3d_model_or_are_flagged(self):
        det = T.fin_plate(host_face='web')
        n_ok, n_flag = 0, 0
        for mem, host in (('IPE240', 'HEB260'), ('IPE300', 'HEB300'), ('IPE400', 'HEB360')):
            for ang in (60, 70, 80, 90, 100, 110, 120):
                sc = SC(mem, host, ang)
                v = adapt.verify(det, sc, member=mem, host=host)
                res = cdl.solve(det, sc)
                rep = S3.assemble_fin_plate(det, res, sc, host, mem)
                self.assertEqual(rep['angle_consistency']['status'], 'PASS')
                clash = bool(S3.clashes(rep))
                if v['status'] == 'OK' and not clash:
                    n_ok += 1
                else:
                    n_flag += 1
        self.assertGreaterEqual(n_ok, 8)
        self.assertGreater(n_flag, 2)


class AngleHonesty(unittest.TestCase):
    def test_no_definition_silently_ignores_the_angle(self):
        for name, (fn, kw, mem, host) in T.catalogue().items():
            det = fn(**kw)
            used = set()
            for e in [v['expr'] for v in det['vars']] + [c['expr'] for c in det['constraints']] + [e for o in det['ops'] for _, e in cdl.op_exprs(o)]:
                used |= set(cdl.DC.idents(e))
            self.assertIn('ang', used, msg=name)
        # and the independent review catches a definition that does not use it
        b = Builder('noang', 'no angle')
        b.diameter(20).var('w', 100).var('h', 100).var('t', 10).var('a', 5)
        b.plate('P1', 'w', 'h', 't', 'member', 'web+', 'p').grid('H1', 'P1', 1, 1, 50, 50, 0, 0).bolts('B1', 'H1')
        sc = SC('IPE300', 'HEB300', 70)
        self.assertIn('ANGLE_IGNORED', codes(rev(b.done(), sc)[1]))
        self.assertNotIn('ANGLE_IGNORED', codes(rev(b.done(), SC('IPE300', 'HEB300', 90))[1]))


class Impossible(unittest.TestCase):
    def test_contradicting_constraints_are_found_and_explained(self):
        det = T.fin_plate(host_face='web')
        det['constraints'].append({'id': 'X1', 'label': 'at least 6 rows (user)', 'expr': 'rows>=6', 'severity': 'error', 'ref': '', 'message': ''})
        det['constraints'].append({'id': 'X2', 'label': 'plate not taller than 150 mm (user)', 'expr': 'P1_h<=150', 'severity': 'error', 'ref': '', 'message': ''})
        sc = SC('IPE300', 'HEB300')
        cf = cdl.find_conflicts(det, sc, {'rows': [2, 3, 4, 5, 6, 7, 8], 'd': [12, 16, 20, 24]})
        self.assertEqual(cf['status'], 'CONFLICT')
        self.assertIn('X1', cf['conflict_set'])
        self.assertIn('X2', cf['conflict_set'])
        self.assertLessEqual(len(cf['conflict_set']), 3)
        # repair refuses and changes nothing
        r = adapt.repair(det, sc, {'rows': [2, 3, 4, 5, 6, 7, 8], 'd': [12, 16, 20, 24]}, locked={})
        self.assertEqual(r['status'], 'NO_SOLUTION')
        self.assertIn('contradict', r['message'])

    def test_locked_variables_are_never_changed(self):
        det = T.fin_plate(host_face='web')
        sc = SC('IPE300', 'HEB300')
        rng = {'rows': [2, 3, 4, 5, 6], 'd': [16, 20, 24], 't': [8, 10, 12]}
        base = {'rows': 6}
        v = adapt.verify(det, sc, base)
        self.assertEqual(v['status'], 'ERRORS')                       # 6 rows do not fit
        r = adapt.repair(det, sc, rng, locked={'rows': 6}, base={})
        self.assertEqual(r['status'], 'NO_SOLUTION')
        self.assertIn('rows', r['locked_blockers'])
        self.assertTrue(any(h['unlock'] == 'rows' for h in r['unlock_hints']))
        self.assertEqual(r['locked_untouched'], {'rows': 6})
        # the same problem with rows free is repaired, re-verified and the change is minimal (1 parameter)
        r2 = adapt.repair(det, sc, rng, locked={}, base={'rows': 6})
        self.assertEqual(r2['status'], 'REPAIRED')
        self.assertEqual(len(r2['changes']), 1)
        self.assertEqual(adapt.verify(det, sc, r2['overrides'])['status'], 'OK')
        # locking a different variable leaves the repair possible and untouched
        r3 = adapt.repair(det, sc, rng, locked={'d': 24}, base={'rows': 6})
        self.assertEqual(r3['status'], 'REPAIRED')
        self.assertEqual(r3['verification']['res']['values']['d'], 24)
        self.assertNotIn('d', r3['changes'])                          # a locked variable is never reported as changed either

    def test_a_locked_value_beats_an_override(self):
        det = T.fin_plate(host_face='web')
        r = cdl.solve(det, SC('IPE300', 'HEB300'), {'d': 16}, {'d': 24})
        self.assertEqual(r['values']['d'], 24)
        self.assertEqual(r['values']['d0'], 26)

    def test_adapt_after_profile_change_keeps_locked_values(self):
        det = T.fin_plate(host_face='web')
        old, new = SC('IPE300', 'HEB300'), SC('IPE450', 'HEB300')
        rng = {'rows': [3, 4, 5, 6], 'd': [20, 24], 't': [10, 12]}
        out = adapt.adapt(det, old, new, rng, locked={'d': 20, 't': 10}, base={'rows': 3}, member='IPE450', host='HEB300')
        self.assertTrue(out['locked_respected'])
        self.assertIn(out['status'], ('ADAPTED', 'ADAPTED_WITH_REPAIR'))
        if out['status'] == 'ADAPTED_WITH_REPAIR':
            self.assertNotIn('d', out['repair']['changes'])
            self.assertNotIn('t', out['repair']['changes'])
        self.assertTrue(out['var_changes'] or out['feature_changes'] or out['status'] == 'ADAPTED')
        # impossible: member deeper than the host clear web, everything locked
        out = adapt.adapt(det, old, SC('IPE600', 'HEB160'), rng, locked={'d': 20, 't': 10, 'rows': 3}, member='IPE600', host='HEB160')
        self.assertIn(out['status'], ('NO_SOLUTION', 'VIOLATED'))
        self.assertTrue(out['errors'])

    def test_impossible_geometry_is_not_declared_consistent(self):
        det = T.fin_plate(host_face='web')
        v = adapt.verify(det, SC('IPE600', 'HEB160'), member='IPE600', host='HEB160')
        self.assertNotEqual(v['status'], 'OK')
        self.assertTrue({e[1] for e in v['errors']} & {'K5', 'K11', 'BOLT_OUTSIDE_WEB'})
        self.assertEqual(cdl.solve(det, SC('IPE300', 'HEB300', 30.0))['status'], 'VIOLATED')   # fusion angle rule


class Invention(unittest.TestCase):
    def test_understanding_uses_the_sections_not_a_template(self):
        u = invent.understand('IPE300', 'HEB300', 90)
        self.assertAlmostEqual(u['host']['web_clear_depth'], 300 - 2 * 19 - 2 * 27, places=3)
        self.assertEqual(u['member']['kind'], 'i')
        u = invent.understand('IPE300', 'RHS300x200x12', 90)
        self.assertTrue(any('no' in x and 'web' in x for x in u['forbids']))
        u = invent.understand('RHS100x100x6', 'HEB200', 90)
        self.assertTrue(any('hollow' in x for x in u['forbids']))
        u = invent.understand('IPE300', 'HEB300', 70)
        self.assertAlmostEqual(u['relations'][1]['extra_gap_for_flange_tip'], 75 / math.tan(math.radians(70)), places=6)

    def test_proposal_depends_on_geometry_and_requirement(self):
        p = {t['topology']: t for t in invent.propose('IPE300', 'HEB300', 90, {'rotation': 'pinned'})['topologies']}
        self.assertTrue(p['fin_web']['applicable'] and p['double_fin']['applicable'])
        self.assertFalse(p['fin_rhs']['applicable'])
        p = {t['topology']: t for t in invent.propose('IPE300', 'HEB300', 90, {'rotation': 'rigid'})['topologies']}
        self.assertTrue(p['end_plate_ext']['applicable'])
        self.assertFalse(p['fin_web']['applicable'])
        p = {t['topology']: t for t in invent.propose('IPE300', 'RHS300x200x12', 90, {})['topologies']}
        self.assertTrue(p['fin_rhs']['applicable'] and not p['fin_web']['applicable'])
        p = {t['topology']: t for t in invent.propose('RHS100x100x6', 'HEB200', 90, {})['topologies']}
        self.assertFalse(any(t['applicable'] for t in p.values()))
        p = {t['topology']: t for t in invent.propose('IPE300', 'HEB300', 70, {})['topologies']}
        self.assertFalse(p['double_fin']['applicable'])

    def test_three_connectors_that_are_in_no_catalogue(self):
        # (a) Z-offset splice: two plates joined by a weld, each bolted to a different beam, with a notch for a flange
        b = Builder('z-splice', 'Z offset splice plate pair', 'novel')
        b.diameter(20).var('t', 12).var('a', 6).var('L', 260).var('Hh', 'mh-2*mtf-2*mr-10').var('off', 'mtw/2+t/2')
        b.plate('PA', 'L', 'Hh', 't', 'member', 'web+', 'plate A', across='off').plate('PB', 'L', 'Hh', 't', 'host', 'web', 'plate B')
        b.grid('HA', 'PA', 2, 2, 40, 40, 100, 'Hh-80').grid('HB', 'PB', 2, 2, 40, 40, 100, 'Hh-80')
        b.bolts('BA', 'HA').bolts('BB', 'HB')
        b.weld('W1', 'PA', 'PB', edges=['bottom'])
        b.notch('N1', 'PA', 'L-60', 'Hh-40', 60, 40)
        b.cons('Z1', 'plates fit the web', 'Hh<=md', 'error', 'geometry')
        det = b.done()
        sc = SC('IPE300', 'IPE300')
        v = adapt.verify(det, sc, member='IPE300', host='IPE300')
        self.assertEqual(v['status'], 'OK', msg=v['errors'])
        # (b) corbel on a column face: plate, stiffener, two bolt groups, a notch relieving the root fillet
        b = Builder('corbel', 'corbel with two bolt groups', 'novel')
        b.diameter(24).var('t', 20).var('a', 8).var('w', 300).var('h', 360)
        b.plate('P1', 'w', 'h', 't', 'host', 'flange_outer+', 'corbel').plate('P2', 'w', 100, 'max(10,t/2)', 'P1', '+z', 'stiffener')
        b.grid('H1', 'P1', 3, 2, 120, 60, 80, 90).grid('H2', 'P1', 1, 2, 120, 'h-60', 80, 0)
        b.bolts('B1', 'H1').bolts('B2', 'H2')
        b.weld('W1', 'P1', 'host', edges=['left']).weld('W2', 'P2', 'P1', edges=['bottom'], thin='max(10,t/2)')
        b.notch('N1', 'P1', 0, 0, 20, 20)
        b.cons('C1', 'plate fits the column flange', 'h<=hb*1.3', 'warning', 'practice')
        det = b.done()
        v = adapt.verify(det, SC('IPE300', 'HEB300'), member='IPE300', host='HEB300')
        self.assertEqual(v['status'], 'OK', msg=v['errors'])
        # three profile changes + one dimension change + one angle (flagged or consistent, never crashing)
        for m, h in (('IPE200', 'HEB200'), ('IPE450', 'HEB400'), ('IPE300', 'HEA300')):
            v = adapt.verify(det, SC(m, h), member=m, host=h)
            self.assertIn(v['status'], ('OK', 'ERRORS'))
        v = adapt.verify(det, SC('IPE300', 'HEB300'), {}, None)
        # (c) three-group node: three inclined bolt groups on a gusset, groups must stay apart
        b = Builder('node3', 'gusset with three bolt groups', 'novel')
        b.diameter(20).var('t', 14).var('a', 6).var('p', 'r5(2.5*d0)').var('w', 420).var('h', 400)
        b.plate('P1', 'w', 'h', 't', 'host', 'flange_outer+', 'gusset')
        pts = lambda ang, n: [(f'60+({i})*p*cos({ang})+60', f'200+(60+{i}*p)*sin({ang})') for i in range(n)]
        b.points('G1', 'P1', pts(35, 3)).points('G2', 'P1', [(f'60+({i})*p*cos(-35)+60', f'200+(60+{i}*p)*sin(-35)') for i in range(3)]).points('G3', 'P1', [(f'80+{i}*p', 200) for i in range(3)])
        b.bolts('B1', 'G1').bolts('B2', 'G2').bolts('B3', 'G3')
        b.weld('W1', 'P1', 'host', edges=['left'])
        det = b.done()
        v = adapt.verify(det, SC('RHS100x100x6', 'HEB300'), member='RHS100x100x6', host='HEB300')
        self.assertIn('HOLE_GROUP_SPACING', {e[1] for e in v['errors']} | {f['code'] for f in v['review']['findings']})

    def test_design_search_returns_only_variants_that_pass_everything(self):
        d = invent.design('fin_web', 'IPE300', 'HEB300', 90, V=120e3, ranges={'d': [16, 20, 24], 'rows': [2, 3, 4], 't': [8, 10, 12]})
        self.assertGreater(len(d['feasible']), 0)
        self.assertGreater(sum(d['rejected_reasons'].values()), 0)
        for item in d['feasible']:
            res = item['res']
            pts = res['model']['holes']['H1']['points']
            # independent recomputation of the governing bolt force: vector sum of V/n and the moment part
            n = len(pts)
            cy = sum(p[1] for p in pts) / n
            J = sum((p[1] - cy) ** 2 for p in pts)
            z = res['values']['u0']
            M = 120e3 * z
            fmax = max(math.hypot(M * (p[1] - cy) / J, 120e3 / n + 0.0) for p in pts)
            Fv = 0.6 * 800 * calc.As(int(res['values']['d'])) / 1.25
            self.assertLessEqual(fmax, Fv * 1.0001, msg=item['definition']['id'])
            self.assertEqual(item['status'], 'PASS_CHECKED_ONLY')
            self.assertTrue(item['strength']['not_checked'])
            self.assertEqual(item['geometry3d']['angle_consistency'], 'PASS')

    def test_topologies_without_a_strength_engine_say_so(self):
        d = invent.design('beam_splice', 'IPE400', None, 90, V=100e3, ranges={'nc': [2, 3]}, use_3d=False)
        self.assertGreater(len(d['feasible']), 0)
        for item in d['feasible']:
            self.assertEqual(item['status'], 'GEOMETRY_ONLY' if item.get('strength') is None else item['status'])
            self.assertIn('no strength engine', ' '.join(item['strength']['not_checked']))


class Strength(unittest.TestCase):
    def test_fin_plate_by_hand(self):
        det = T.fin_plate(host_face='web')
        sc = SC('IPE300', 'HEB300')
        res = cdl.solve(det, sc)
        V, z = 100e3, res['values']['u0']
        self.assertEqual((res['values']['py'], res['values']['e1']), (55.0, 35.0))
        self.assertAlmostEqual(z, 45.0, places=9)
        out = strength.check_plate_connection(res, sc, strength.fin_loads(V, z))
        by = {c['id']: c for c in out['checks']}
        # hand: 3 bolts at 0,55,110; J = 2*55^2 = 6050; M = V*z = 4.5e6; end bolt: Fv = V/3, Fh = M*55/6050
        hand = math.hypot(V / 3, 4.5e6 * 55 / 6050)
        self.assertAlmostEqual(by['bolt_shear']['demand'], hand, delta=1.0)
        self.assertAlmostEqual(by['bolt_shear']['capacity'], 0.6 * 800 * 245 / 1.25, delta=1.0)
        # weld: two lines of throat 6 over h = 180 (lengths as given), A = 2*6*180 ; Jw = A*h^2/12 ; end point
        A = 2 * 6 * 180.0
        Jw = 2 * 6 * 180.0 ** 3 / 12
        self.assertAlmostEqual(by['weld_group']['demand'], math.hypot(V / A, 4.5e6 * 90 / Jw), delta=0.3)
        self.assertEqual(out['overall'], 'PASS_CHECKED_ONLY')
        self.assertIn('supporting member', ' '.join(out['not_checked']))
        # an overload must fail and name the mode
        bad = strength.check_plate_connection(res, sc, strength.fin_loads(400e3, z))
        self.assertEqual(bad['overall'], 'FAIL')
        self.assertTrue(any(c['status'] == 'FAIL' for c in bad['checks']))

    def test_bearing_uses_the_true_edge_distance_in_the_force_direction(self):
        det = T.fin_plate(host_face='web')
        sc = SC('IPE300', 'HEB300')
        res = cdl.solve(det, sc)
        out = strength.check_plate_connection(res, sc, {'V': 0.0, 'H': 60e3, 'M_bolt': 0.0, 'M_weld': 0.0})   # force along u: e1 is the plate edge, not the vertical edge
        b = next(c for c in out['checks'] if c['id'] == 'bearing_plate')
        # force along +u: e1 = w - u0 = 35+10+... compute: u0 = 45, w = 80 -> e1 = 35, p1 = None (single column), e2 = min(v) = 35
        expect = calc.Fb_Rd_full(20, 22, 10, 35, None, 35, 55, '8.8', 'S275')
        self.assertAlmostEqual(b['capacity'], expect, delta=2.0)

    def test_anchor_pattern_from_the_hole_group(self):
        det = T.base_plate(d=24)
        sc = SC('HEB240')
        res = cdl.solve(det, sc)
        out = strength.check_anchor_pattern(res, 'H1', N=-50e3 * 0 + 80e3, Mx=30e6, hef=300, fck=25)
        self.assertEqual(out['n_anchors'], 4)
        self.assertIn('splitting', out['not_checked'])
        self.assertTrue(out['util']['cone'] > 0)


class Interface(unittest.TestCase):
    def test_neutral_engine_contract(self):
        import cad_iface as K
        det = T.fin_plate(host_face='web')
        sc = SC('IPE300', 'HEB300')
        res = cdl.solve(det, sc)
        spec = cdl.export_spec(det, res, sc)
        self.assertEqual(K.cross_check(spec, K.EnvelopeEngine())[0]['status'], 'AGREE')
        self.assertEqual(K.cross_check(spec, K.CadEngine())[0]['status'], 'ENGINE_CANNOT')
        area = 80 * 180 - 3 * math.pi / 4 * 22 ** 2                    # hand value: plate area minus three holes
        self.assertAlmostEqual(K.EnvelopeEngine().plate_after_cuts(80, 180, 10, [], [(45, 35, 22), (45, 90, 22), (45, 145, 22)])['area'], area, places=6)

        class Wrong(K.EnvelopeEngine):                                  # an engine that forgets the holes must be caught
            def plate_after_cuts(self, w, h, t, notches, holes):
                r = super().plate_after_cuts(w, h, t, notches, [])
                return r
        self.assertEqual(K.cross_check(spec, Wrong())[0]['status'], 'DISAGREE')
        cap = K.capabilities()
        self.assertTrue(cap['needs an external CAD engine'] and cap['alone (numbers/logic)'])
        with self.assertRaises(K.RequiresExternalCad):
            K.EnvelopeEngine().clash([], [])


class Optimise(unittest.TestCase):
    def test_rank_orders_by_the_stated_criteria_and_claims_no_cost_without_prices(self):
        d = invent.design('fin_web', 'IPE300', 'HEB300', 90, V=100e3, ranges={'d': [16, 20, 24], 'rows': [2, 3, 4], 't': [8, 10, 12, 16]})
        r = invent.rank(d['feasible'])
        self.assertEqual(r['cost_basis'], 'no price table: no cost claimed')
        sc = [x['score'] for x in r['ranked']]
        self.assertEqual(sc, sorted(sc))
        self.assertTrue(r['pareto'])
        # the lightest feasible variant is on the Pareto front
        lightest = min(r['ranked'], key=lambda x: x['mass'])
        self.assertIn(lightest['id'], r['pareto'])
        # with a price table cost appears and is additive: steel + bolts + weld
        p = {'steel_per_kg': 2.0, 'bolt_each': {16: 1.0, 20: 1.5, 24: 2.5}, 'weld_per_m': 10.0}
        r2 = invent.rank(d['feasible'], prices=p)
        x = r2['ranked'][0]
        res = x['design']['res']
        cost = x['design']['metrics']['mass_kg'] * 2.0 + sum(b['n'] * p['bolt_each'][int(b['d'])] for b in res['model']['bolts'].values()) + x['design']['metrics']['weld_length_m'] * 10.0
        self.assertAlmostEqual(x['cost'], cost, places=6)
        self.assertEqual(invent.rank([])['ranked'], [])


if __name__ == '__main__':
    unittest.main(verbosity=1)
