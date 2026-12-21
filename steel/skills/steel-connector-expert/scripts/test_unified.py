#!/usr/bin/env python3
"""test_unified.py - tests of the unified steel-connector-expert skill (python3 -B test_unified.py from scripts/).
Groups: AUD (audit regressions of formulas/inputs, hand calculations), PAR (two independent implementations agree),
CDL (neutral definition: lint, solve, review, conflicts, revision), NOV (new connectors/novel geometry),
SEL (alternative selection). Hand values are written independently of the code under test; they are the author's
calculations, not published worked examples."""
import math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import calc, cdl, select_conn, sections3d as S3
import ec3_checks as C
import steel_data as SD
import joints as J

near = lambda a, b, tol=1e-6: abs(a - b) <= tol * max(1.0, abs(b))


class Audit(unittest.TestCase):
    def test_A1_bearing_keeps_e1_e2_separate(self):
        # M20 8.8, t=10 S275 (fu=430), d0=22: e1=40 p1=70 e2=25 -> k1=2.8*25/22-1.7=1.4818, ad=40/66=0.6061
        hand = 1.4818181818 * (40 / 66) * 430 * 20 * 10 / 1.25
        self.assertTrue(near(calc.Fb_Rd_full(20, 22, 10, 40, 70, 25, None, '8.8', 'S275'), hand, 1e-6))
        self.assertTrue(near(C.bolt_bearing(20, '8.8', 10, 430, 40, 70, 25, None, d0=22)['Fb_Rd'], hand, 1e-6))
        # the legacy symmetric form conflates the two: 25 for both -> much lower (shows why it was wrong)
        self.assertLess(calc.Fb_Rd(20, 22, 10, 25, 70, '8.8', 'S275'), hand * 0.7)

    def test_A1_bearing_domain(self):
        # alpha_b capped by fub/fu: 10.9 bolt, S235 plate (fu 360): alpha_b = min(ad, 1000/360, 1)
        v = calc.Fb_Rd_full(16, 18, 10, 60, 80, 60, 80, '10.9', 'S235')
        self.assertTrue(near(v, 2.5 * 1.0 * 360 * 16 * 10 / 1.25, 1e-9))
        for bad in ((16, 18, -1, 40, 70, 40, 70), (16, 18, 10, 0, 70, 40, 70)):
            with self.assertRaises(ValueError):
                calc.Fb_Rd_full(*bad, '8.8', 'S275')
        with self.assertRaises(ValueError):
            calc.Fb_Rd_full(16, 18, 10, None, None, 40, 70, '8.8', 'S275')
        # distance below 1.2 d0 -> formula gives k1<=0 -> zero resistance, never negative
        self.assertEqual(calc.Fb_Rd_full(20, 22, 10, 40, 70, 12, None, '8.8', 'S275'), 0.0)

    def test_A2_omega_table_6_3(self):
        beff, tw, Av = 200.0, 8.0, 2000.0
        x = (beff * tw / Av) ** 2
        w1, w2 = 1 / math.sqrt(1 + 1.3 * x), 1 / math.sqrt(1 + 5.2 * x)
        self.assertEqual(C.omega_table_6_3(0.4, beff, tw, Av), 1.0)
        self.assertTrue(near(C.omega_table_6_3(0.75, beff, tw, Av), w1 + 2 * (1 - 0.75) * (1 - w1)))
        self.assertTrue(near(C.omega_table_6_3(1.0, beff, tw, Av), w1))
        self.assertTrue(near(C.omega_table_6_3(1.5, beff, tw, Av), w1 + 0.5 * (w2 - w1)))
        self.assertTrue(near(C.omega_table_6_3(2.0, beff, tw, Av), w2))
        self.assertTrue(near(calc.omega(0.75, beff * tw, Av), C.omega_table_6_3(0.75, beff, tw, Av)))   # two implementations agree
        with self.assertRaises(ValueError):
            C.omega_table_6_3(2.5, beff, tw, Av)
        col = SD.i_section('HEA', 200)
        t = C.column_web_tension(col, 180.0, 275.0, beta=1.5)['Ft_wc_Rd']
        self.assertLess(t, C.column_web_tension(col, 180.0, 275.0, beta=1.0)['Ft_wc_Rd'])   # v3 gave equal values (unsafe)

    def test_A3_rhs_longitudinal_plate_table_7_13(self):
        # N1 = fy0 t0^2 (2 h1/b0 + 4 sqrt(1 - t1/b0)) / gM5 ; b0=150 t0=8 fy0=355 t1=10 h1=120, n<=0 -> kn=1
        hand = 355 * 64 * (2 * 120 / 150 + 4 * math.sqrt(1 - 10 / 150)) / 1.0
        self.assertTrue(near(C.rhs_longitudinal_plate(150, 8, 355, 10, 120)['N1_Rd'], hand))
        self.assertTrue(near(C.rhs_longitudinal_plate(150, 8, 355, 10, 120, n=0.5)['N1_Rd'], hand * 1.3 * 0.5))
        with self.assertRaises(ValueError):
            C.rhs_longitudinal_plate(150, 8, 355, 40, 120)      # t1/b0 > 0.2
        with self.assertRaises(ValueError):
            C.rhs_longitudinal_plate(300, 8, 355, 10, 120)      # b0/t0 > 30

    def test_A4_base_shear_domain_and_oversize(self):
        with self.assertRaises(ValueError):
            calc.base_shear(1e5, 20, '10.9', 4, True)           # alpha_b valid for 235<=fyb<=640 only
        with self.assertRaises(ValueError):
            C.anchor_shear(20, '10.9')
        r = calc.base_shear(100e3, 20, '8.8', 4, True)
        self.assertTrue(near(r['Ff'], 20000))
        F2 = (0.44 - 0.0003 * 640) * 800 * 245 / 1.25
        self.assertTrue(near(r['Fvb'], min(0.6 * 800 * 245 / 1.25, F2)))
        self.assertTrue(near(r['total'], 20000 + 4 * F2))
        self.assertEqual(calc.base_shear(100e3, 20, '8.8', 4, False)['total'], 20000)       # oversized holes: friction only

    def test_A5_pinned_base_does_not_add_anchors_in_oversized_holes(self):
        r = J.base_plate_pinned('HEA200', N_Ed=100, V_Ed=30)
        row = [c for c in r['checks'] if 'compression case shear' in c['name']][0]
        self.assertIn('friction 0.2N only', row['name'])
        self.assertTrue(near(row['Rd'], 20.0))                                               # kN, 0.2*100
        r2 = J.base_plate_pinned('HEA200', N_Ed=100, V_Ed=30, holes_not_oversized=True)
        row2 = [c for c in r2['checks'] if 'compression case shear' in c['name']][0]
        self.assertGreater(row2['Rd'], 100)

    def test_A6_tstub_prying_Lb_star_uses_bolt_rows(self):
        # one bolt row = 2 bolts: nb = 1 -> Lb* = 8.8 m^3 As nb / (leff1 tf^3)
        As, m, leff, tf = 245.0, 40.0, 150.0, 15.0
        r = C.tstub(150, 150, tf, 275, m, 30, 141120, n_bolts=2, As=As, Lb=60.0)
        self.assertTrue(near(r['Lb_star'], round(8.8 * m ** 3 * As * 1 / (leff * tf ** 3), 1), 1e-3))

    def test_A7_punching_uses_smallest_dm(self):
        for d, dm in ((12, 18.5), (16, 23.2), (20, 29.2), (24, 35.0), (30, 45.0)):
            self.assertTrue(near(C.punching_shear(d, 10, 430)['dm'], dm, 1e-9))
            self.assertTrue(near(calc.Bp_Rd(d, 10, 'S275'), 0.6 * math.pi * dm * 10 * 430 / 1.25, 1e-6))
        self.assertTrue(near(C.punching_shear(22, 10, 430)['dm'], 35.15, 3e-3))    # rules.json value is the smaller one at M22

    def test_A8_anchor_hand_calculations(self):
        s = calc.anchor_tension(20, '8.8', [(0, 0)], 100, 1000, True, 25, dh=40)
        self.assertTrue(near(s['steel'], 245 * 800 / 1.5))                                   # gMs = 1.2*800/640 = 1.5
        self.assertTrue(near(s['cone'], 8.9 * 5 * 1000 / 1.5, 1e-9))                          # N0 = 8.9 sqrt(25) 100^1.5, Ac=A0
        self.assertTrue(near(s['pullout'], 7.5 * math.pi / 4 * (40 ** 2 - 20 ** 2) * 25 / 1.5))
        # 10.9: gMs tension = max(1.2*1000/900, 1.4) = 1.4 (Table 4.1: 1.2 fuk/fyk >= 1.4, no extra branch)
        self.assertTrue(near(calc.anchor_tension(20, '10.9', [(0, 0)], 100, 1000, True, 25)['steel'], 245 * 1000 / 1.4))
        sh = calc.anchor_shear(20, '8.8', 4, 100, 25, True, 50000)
        self.assertTrue(near(sh['steel'], 0.8 * 0.5 * 245 * 800 / 1.25 * 4))                  # k7=0.8 (assumed), k6=0.5, gMs=1.25
        self.assertTrue(near(sh['pryout'], 2 * 2 * 50000))                                    # 2 sides x k8(=2 for hef>=60) x Nc
        # single anchor: k7=1
        self.assertTrue(near(calc.anchor_shear(20, '8.8', 1, 100, 25, True, 50000)['steel'], 0.5 * 245 * 800 / 1.25))

    def test_A9_anchor_shear_grout_and_low_strength_limits(self):
        r = calc.anchor_shear(20, '8.8', 4, 100, 25, True, 50000, t_grout=30)               # 30 > d/2 = 10
        self.assertIsNone(r['steel'])
        self.assertTrue(r['needs_lever_arm'])
        ok = calc.anchor_shear(20, '8.8', 4, 100, 25, True, 50000, t_grout=10)
        self.assertFalse(ok['needs_lever_arm'])
        low = calc.anchor_shear(20, '8.8', 4, 90, 16, True, 50000)                           # hef/d=4.5 <5 and < C20/25
        self.assertTrue(near(low['steel'], 0.8 * ok['steel']))
        self.assertEqual(low['f08'], 0.8)

    def test_A10_input_validation(self):
        for f, args in ((calc.anchor_tension, (20, '8.8', [(0, 0)], 10, 100, True, 25)),          # hef below 40
                        (calc.anchor_tension, (20, '99.9', [(0, 0)], 100, 100, True, 25)),        # unknown grade
                        (calc.anchor_tension, (20, '8.8', [(0, 0)], 100, 100, True, 500)),        # fck out of range
                        (calc.anchor_shear, (20, '8.8', 0, 100, 25, True, 1)),
                        (calc.fatigue, ('weld_shear', -5)), (calc.fatigue, ('nonsense', 5)),
                        (C.bolt_bearing_checked if hasattr(C, 'bolt_bearing_checked') else calc.Fb_Rd_full, (20, 22, 0, 40, 70, 40, 70, '8.8', 'S275'))):
            with self.assertRaises(ValueError, msg=str(args)):
                f(*args)
        with self.assertRaises(ValueError):
            from inputs import need
            need('x', float('nan'))
        r = J.fin_plate('IPE300', -5)                                                           # joints guard blocks negative actions
        self.assertEqual(r['status'], 'BLOCKED')

    def test_A11_dm_hole_table_agree_with_en1090(self):
        for d in (12, 14, 16, 20, 22, 24, 27, 30, 36):
            self.assertEqual(calc.hole_clearance(d), SD.hole_diameter(d) - d, msg=f'M{d}')


class Parity(unittest.TestCase):
    """calc.py (rules.json) and ec3_checks.py (steel_data) were written independently: they must agree."""

    def test_component_parity(self):
        for d in (12, 16, 20, 24, 30):
            for g in ('4.6', '5.6', '8.8', '10.9'):
                self.assertTrue(near(calc.Fv_Rd(d, g), C.bolt_shear(d, g)['Fv_Rd']), (d, g))
                self.assertTrue(near(calc.Ft_Rd(d, g), C.bolt_tension(d, g)['Ft_Rd']), (d, g))
        for g in ('8.8', '10.9'):
            self.assertTrue(near(calc.Fs_Rd(20, g, 'B'), C.slip_resistance(20, g, 0.4)['Fs_Rd']))
        self.assertTrue(near(calc.Fb_Rd_full(20, 22, 10, 40, 70, 35, 60, '8.8', 'S275'), C.bolt_bearing(20, '8.8', 10, 430, 40, 70, 35, 60, d0=22)['Fb_Rd']))
        self.assertTrue(near(calc.weld_fvwd('S275') * 5, C.fillet_weld_simplified(5, 430, 0.85)['Fw_Rd_per_mm']))
        self.assertTrue(near(calc.block_tearing(600, 1500, 'S275', True), C.block_tearing(600, 1500, 275, 430, True)['Veff_Rd']))
        self.assertTrue(near(calc.t_stub(150, 150, 40, 30, 15, 'S275', 2 * 141120)[1], C.tstub(150, 150, 15, 275, 40, 30, 141120)['FT_Rd']))
        self.assertEqual(round(calc.beta_Lf(500, 20), 6), round(C.long_joint_factor(500, 20), 6))


class CdlTests(unittest.TestCase):
    def sc(self, m='IPE300', h='HEB200', a=90):
        return cdl.section_scope(m, h, a)

    def test_C1_lint_catches_defects(self):
        det = cdl.family_fin_plate(20, 3)
        self.assertEqual([i for i in cdl.validate(det) if i['severity'] == 'error'], [])
        bad = cdl.family_fin_plate(20, 3)
        bad['vars'].append({'name': 'x', 'expr': 'y+1'}); bad['vars'].append({'name': 'y', 'expr': 'x+1'})      # cycle
        bad['vars'].append({'name': 'z', 'expr': 'nothere*2'})                                                  # undefined
        bad['ops'].append({'k': 'bolts', 'id': 'B9', 'holes': 'H404', 'd': 'd'})                                # dangling ref
        bad['vars'].append({'name': 'd', 'expr': '16'})                                                         # duplicate
        codes = {i['code'] for i in cdl.validate(bad)}
        self.assertTrue({'VAR_CYCLE', 'VAR_UNDEF', 'OP_REF', 'VAR_DUP'} <= codes, codes)
        self.assertEqual(cdl.solve(bad, self.sc())['status'], 'BLOCKED')
        nocon = cdl.family_fin_plate(20, 3); nocon['constraints'] = []
        self.assertIn('NO_CONSTRAINTS', {i['code'] for i in cdl.validate(nocon)})
        self.assertIn('MAGIC_NUMBER', {i['code'] for i in cdl.validate({**nocon, 'vars': nocon['vars'] + [{'name': 'py2', 'expr': '46'}]})})

    def test_C2_fin_plate_hand_values_and_sweep(self):
        r = cdl.solve(cdl.family_fin_plate(20, 3), self.sc())
        v = r['values']                       # M20: d0=22, py=r5(55)=55, e1=r5(33)=35, h=2*55+70=180, u0=10+35, w=u0+35
        self.assertEqual((v['d0'], v['py'], v['e1'], v['h'], v['w']), (22, 55, 35, 180, 80))
        for d in (12, 16, 20, 22, 24, 27, 30):
            for rows in (2, 3, 4, 5):
                rr = cdl.solve(cdl.family_fin_plate(d, rows), self.sc('IPE600', 'HEB600'))
                self.assertIn(rr['status'], ('CONSISTENT', 'WARNINGS'), (d, rows, [c['id'] for c in rr['constraints'] if not c['ok']]))
                rv = cdl.review(cdl.family_fin_plate(d, rows), rr, self.sc('IPE600', 'HEB600'))
                self.assertNotEqual(rv['status'], 'DEFECTS', (d, rows, rv['findings']))
        # M27 hole clearance is +3 (EN 1090-2 Table 11): the v3/TS formula d+if(d<=14,1,2) gave +2
        self.assertEqual(cdl.solve(cdl.family_fin_plate(27, 3), self.sc('IPE450'))['values']['d0'], 30)

    def test_C3_end_plate_flush_extended_sweep(self):
        for ext in (False, True):
            for d in (16, 20, 24, 30):
                for beam in ('IPE240', 'IPE360', 'IPE500'):
                    det = cdl.family_end_plate(d, ext)
                    sc = self.sc(beam, 'HEB240')
                    r = cdl.solve(det, sc)
                    self.assertIn(r['status'], ('CONSISTENT', 'WARNINGS'), (ext, d, beam, [c['id'] for c in r['constraints'] if not c['ok']]))
                    rv = cdl.review(det, r, sc)
                    self.assertNotEqual(rv['status'], 'DEFECTS', (ext, d, beam, rv['findings']))
        r = cdl.solve(cdl.family_end_plate(20, True), self.sc('IPE300'))
        v = r['values']   # hand IPE300 (tf 10.7, tw 7.1): af=min(8,floor(7.49))=7, aw=min(6,floor(4.97))=4, dw=37
        #   pf=r5(7*1.4143+18.5+2=30.4)=35 ; gmin=max(52.8, 7.1+2*4*1.4143+37+4=59.4)=59.4 -> g=60
        self.assertEqual((v['af'], v['aw'], v['pf'], v['pfi'], v['g']), (7, 4, 35, 35, 60))
        self.assertEqual(v['h'], v['xb'] + 300 + 35 + v['e1o'])

    def test_C4_independent_review_finds_what_declared_constraints_miss(self):
        det = cdl.family_fin_plate(20, 3)
        det['constraints'] = [c for c in det['constraints'] if c['id'] not in ('K2', 'K3')]        # author forgot the edge rules
        det['vars'] = [dict(v, expr='20') if v['name'] == 'e1' else v for v in det['vars']]         # and e1 is too small: 20 < 1.2*22
        sc = self.sc('IPE300', 'HEB400')
        r = cdl.solve(det, sc)
        self.assertTrue(all(c['ok'] for c in r['constraints'] if c['severity'] == 'error'))       # declared: all pass
        rv = cdl.review(det, r, sc)
        codes = {f['code'] for f in rv['findings']}
        self.assertIn('SPACING_E1', codes)
        self.assertIn('DECLARED_PASS_INDEPENDENT_FAIL', codes)
        self.assertEqual(rv['status'], 'DEFECTS')

    def test_C5_conflicting_constraints_minimal_set(self):
        det = cdl.family_fin_plate(20, 3)
        # extra, contradictory rule: plate must be <= 120 mm tall, and the user insists on >= 4 rows
        det['constraints'] += [{'id': 'U1', 'label': 'plate height <= 120', 'expr': 'P1_h <= 120', 'severity': 'error'},
                               {'id': 'U2', 'label': 'at least 4 rows', 'expr': 'rows >= 4', 'severity': 'error'}]
        rng = {'rows': [2, 3, 4, 5, 6], 'd': [12, 16, 20, 24]}
        res = cdl.find_conflicts(det, self.sc('IPE450', 'HEB600'), rng)
        self.assertEqual(res['status'], 'CONFLICT', res)
        self.assertIn('U2', res['conflict_set'])
        # minimal: the set alone is infeasible, and every proper subset obtained by dropping one member is feasible
        keep = [c for c in det['constraints'] if c['id'] in res['conflict_set']]
        self.assertEqual(cdl.find_conflicts(dict(det, constraints=keep), self.sc('IPE450', 'HEB600'), rng)['status'], 'CONFLICT')
        for i in res['conflict_set']:
            d2 = dict(det, constraints=[c for c in keep if c['id'] != i])
            self.assertEqual(cdl.find_conflicts(d2, self.sc('IPE450', 'HEB600'), rng)['status'], 'FEASIBLE', i)
        self.assertGreaterEqual(len(res['conflict_set']), 2)
        ok = cdl.find_conflicts(cdl.family_fin_plate(20, 3), self.sc('IPE450', 'HEB600'), rng)
        self.assertEqual(ok['status'], 'FEASIBLE')
        # logical contradiction with a dependent variable
        det3 = {'schema': cdl.SCHEMA, 'id': 'x', 'vars': [{'name': 'a', 'expr': '10'}, {'name': 'b', 'expr': 'a*2'}],
                'params': [{'name': 'a'}], 'ops': [], 'constraints': [{'id': 'C1', 'expr': 'b >= 30', 'severity': 'error'}, {'id': 'C2', 'expr': 'a <= 10', 'severity': 'error'},
                                                                     {'id': 'C3', 'expr': 'b >= 0', 'severity': 'error'}]}
        res3 = cdl.find_conflicts(det3, {}, {'a': [5, 10, 15, 20]})
        self.assertEqual(res3['status'], 'CONFLICT')
        self.assertEqual(set(res3['conflict_set']), {'C1', 'C2'})        # C3 is innocent and must not be reported

    def test_C6_revision_profile_and_angle(self):
        det = cdl.family_fin_plate(20, 3)
        ch = cdl.revise(det, self.sc('IPE300', 'HEB200', 90), self.sc('IPE300', 'HEB200', 75))
        self.assertGreater(ch['var_changes']['gapx'][1], ch['var_changes']['gapx'][0])           # skew -> larger gap (flange tips)
        self.assertIn('plate.P1', ch['feature_changes'])
        self.assertIn('holes.H1', ch['feature_changes'])
        self.assertEqual(ch['feature_changes']['plate.P1'][0][1], 180.0)                          # height unchanged
        self.assertGreater(ch['feature_changes']['plate.P1'][1][0], ch['feature_changes']['plate.P1'][0][0])   # width grows
        # profile change that no longer fits: beam IPE160 (straight web 124) vs 180 mm fin
        small = cdl.revise(det, self.sc('IPE300'), self.sc('IPE160'))
        self.assertIn('K5', small['newly_violated'])
        self.assertEqual(small['new_status'], 'VIOLATED')
        fixes = cdl.suggest_fixes(det, self.sc('IPE160'), {'rows': [2, 3, 4], 'd': [12, 16, 20]})
        self.assertTrue(any(f['param'] == 'd' and 12 in f['try_values'] for f in fixes), fixes)
        # a skew beyond the fillet-weld limit
        self.assertEqual(cdl.solve(det, self.sc('IPE300', 'HEB200', 50))['status'], 'VIOLATED')
        # features independent of the changed input stay untouched
        same = cdl.revise(det, self.sc('IPE300', 'HEB200'), self.sc('IPE360', 'HEB200'))
        self.assertIn('plate.P1', same['unchanged_features'])

    def test_C7_export_is_neutral_and_complete(self):
        det = cdl.family_end_plate(20, True)
        sc = self.sc('IPE300')
        r = cdl.solve(det, sc)
        sp = cdl.export_spec(det, r, sc)
        self.assertEqual(sp['schema'], 'connector-spec/1')
        self.assertEqual(len(sp['holes'][0]['positions_uv']), 6)
        self.assertEqual(sp['bolts'][0]['count'], 6)
        self.assertIn('not_checked', sp)
        self.assertEqual(sp['approval'], 'preliminary - requires engineer review')
        import json
        json.dumps(sp)                                                                     # plain JSON, no engine objects

    def test_C8_wrench_access_warns_near_flange(self):
        det = cdl.family_fin_plate(24, 6)                       # 6 rows M24: top/bottom bolts crowd the host flanges
        sc = self.sc('IPE500', 'HEA200')
        r = cdl.solve(det, sc)
        rv = cdl.review(det, r, sc)
        codes = {f['code'] for f in rv['findings']}
        self.assertTrue({'WRENCH_ACCESS', 'BOLT_OUTSIDE_WEB'} & codes, rv['findings'])

    def test_C9_wrong_hole_clearance_and_short_weld_are_caught(self):
        det = cdl.family_fin_plate(20, 3)
        det['vars'] = [dict(v, expr='d+1') if v['name'] == 'd0' else v for v in det['vars']]     # M20 hole must be d+2 (EN 1090-2 Table 11)
        sc = self.sc('IPE300', 'HEB400')
        r = cdl.solve(det, sc)
        self.assertEqual(r['status'], 'VIOLATED')
        self.assertIn('K4', [c['id'] for c in r['constraints'] if not c['ok']])
        det['constraints'] = [c for c in det['constraints'] if c['id'] != 'K4']                  # even if the author forgot K4 ...
        rv = cdl.review(det, cdl.solve(det, sc), sc)
        self.assertIn('HOLE_CLEARANCE', {f['code'] for f in rv['findings']})                      # ... the independent review recomputes it
        short = cdl.family_fin_plate(12, 2, t=8, a=8)                                            # h = 35+2*20 = 75; a=8 -> Leff 59 >= 48 ok
        short['vars'] = [dict(v, expr='40') if v['name'] == 'h' else v for v in short['vars']]   # force a 40 mm weld: Leff = 24 < max(30, 6a)
        rv2 = cdl.review(short, cdl.solve(short, self.sc('IPE300', 'HEB400')), self.sc('IPE300', 'HEB400'))
        self.assertIn('WELD_SHORT', {f['code'] for f in rv2['findings']})

    def test_C10_end_plate_mirror_both_sides_extended(self):
        det = cdl.family_end_plate(24, True, mirror=True)
        sc = self.sc('IPE400', 'HEB300')
        r = cdl.solve(det, sc)
        self.assertIn(r['status'], ('CONSISTENT', 'WARNINGS'), [c['id'] for c in r['constraints'] if not c['ok']])
        self.assertEqual(len(r['model']['holes']['H1']['points']), 8)                    # 2 columns x (outer+inner) x 2 flanges
        v = r['values']
        self.assertEqual(v['xb'], v['xo'])                                               # lower extension = upper extension
        self.assertEqual(cdl.review(det, r, sc)['status'] in ('NO_DEFECT_FOUND', 'WARNINGS'), True)
        pts = sorted({round(p[1], 3) for p in r['model']['holes']['H1']['points']})
        self.assertEqual(len(pts), 4)
        self.assertAlmostEqual(pts[0], v['xb'] - v['pf'], places=6)                      # bottom outer row below the lower flange


# ---- novel connectors, written by hand from primitives (no library family)
def gusset_to_rhs(n=3, d=20):
    """Inclined two-line bolt group in a gusset welded to an RHS column face. Brace angle `ang_b` from the u axis."""
    pts = []
    for i in range(n):
        for j in (0, 1):
            pts.append({'u': f'Cu+{i}*p*cos(ang_b)-({j}-0.5)*g*sin(ang_b)', 'v': f'Cv+{i}*p*sin(ang_b)+({j}-0.5)*g*cos(ang_b)'})
    return {'schema': cdl.SCHEMA, 'id': 'gusset-rhs', 'name': 'inclined gusset on RHS', 'family': 'novel',
            'vars': [{'name': 'd', 'expr': str(d)}, {'name': 'd0', 'expr': cdl.D0}, {'name': 't', 'expr': '12'}, {'name': 'ang_b', 'expr': '45'},
                     {'name': 'p', 'expr': 'r5(3*d0)'}, {'name': 'g', 'expr': 'r5(3*d0)'}, {'name': 'e', 'expr': 'r5(1.5*d0)'},
                     {'name': 'Cu', 'expr': 'e+0.5*g*sin(ang_b)'}, {'name': 'Cv', 'expr': 'e+0.5*g*cos(ang_b)'},
                     {'name': 'w', 'expr': f'Cu+{n - 1}*p*cos(ang_b)+0.5*g*sin(ang_b)+e'}, {'name': 'h', 'expr': f'Cv+{n - 1}*p*sin(ang_b)+0.5*g*cos(ang_b)+e'},
                     {'name': 'a', 'expr': '5'}],
            'params': [{'name': 'ang_b', 'min': 20, 'max': 70}, {'name': 'd'}],
            'ops': [{'k': 'plate', 'id': 'G1', 'w': 'w', 'h': 'h', 't': 't', 'role': 'gusset', 'ref': {'on': 'host', 'face': 'wall', 'along': '0', 'across': '0'}},
                    {'k': 'holes', 'id': 'H1', 'on': 'G1', 'points': pts, 'd0': 'd0', 'load_dir': 'any'},
                    {'k': 'bolts', 'id': 'B1', 'holes': 'H1', 'd': 'd', 'grade': '8.8', 'site': True},
                    {'k': 'weld', 'id': 'W1', 'part': 'G1', 'to': 'host', 'edges': ['left'], 'sides': 2, 'a': 'a'},
                    {'k': 'notch', 'id': 'N1', 'part': 'G1', 'u': '0', 'v': 'h-10', 'w': '10', 'h': '10', 'r': '0'}],
            'constraints': [{'id': 'G1', 'label': 'RHS wall slenderness b0/t0 <= 30 (Table 7.13 validity)', 'expr': 'hb/ht <= 30', 'severity': 'error', 'ref': 'EN 1993-1-8 Table 7.13'},
                            {'id': 'G2', 'label': 'brace angle 20..70', 'expr': '(ang_b >= 20)*(ang_b <= 70)', 'severity': 'error'},
                            {'id': 'G3', 'label': 'gusset width fits RHS face', 'expr': 'w <= hb', 'severity': 'warning'},
                            {'id': 'G4', 'label': 'weld throat 3<=a<=0.7t', 'expr': '(a>=3)*(a<=0.7*t)', 'severity': 'error'}]}


def coped_secondary(depth_expr='htf+hr+10'):
    return {'schema': cdl.SCHEMA, 'id': 'coped-fin', 'name': 'coped beam on fin, beam-to-beam', 'family': 'novel',
            'vars': [{'name': 'd', 'expr': '20'}, {'name': 'd0', 'expr': cdl.D0}, {'name': 'ct', 'expr': depth_expr}, {'name': 'cl', 'expr': '(hb-mtw)/2+10'},
                     {'name': 'rows', 'expr': '3'}, {'name': 'py', 'expr': 'r5(2.5*d0)'}, {'name': 'e1', 'expr': 'r5(1.5*d0)'}, {'name': 'h', 'expr': '(rows-1)*py+2*e1'},
                     {'name': 'w', 'expr': '110'}, {'name': 'u0', 'expr': '50'}, {'name': 'cr', 'expr': '12'}],
            'params': [{'name': 'rows', 'min': 2, 'max': 6}],
            'ops': [{'k': 'cope', 'id': 'C1', 'member': 'member', 'end': 'start', 'depth_top': 'ct', 'depth_bot': '0', 'length': 'cl', 'radius': 'cr'},
                    {'k': 'plate', 'id': 'P1', 'w': 'w', 'h': 'h', 't': '10', 'role': 'fin', 'ref': {'on': 'host', 'face': 'web', 'along': '0', 'across': '0'}},
                    {'k': 'holes', 'id': 'H1', 'on': 'P1', 'rows': 'rows', 'cols': '1', 'u0': 'u0', 'v0': 'e1', 'px': '0', 'py': 'py', 'd0': 'd0', 'load_dir': 'v'},
                    {'k': 'bolts', 'id': 'B1', 'holes': 'H1', 'd': 'd', 'grade': '8.8'},
                    {'k': 'weld', 'id': 'W1', 'part': 'P1', 'edges': ['left'], 'sides': 2, 'a': '6'}],
            'constraints': [{'id': 'C1', 'label': 'cope depth <= 0.2 mh (practice)', 'expr': 'ct <= 0.2*mh', 'severity': 'warning'},
                            {'id': 'C2', 'label': 'fin inside remaining web', 'expr': 'h <= mh-ct-mtf-mr', 'severity': 'error'},
                            {'id': 'C3', 'label': 'cope length leaves flange clear', 'expr': 'cl >= (hb-mtw)/2', 'severity': 'error'}]}


class Novel(unittest.TestCase):
    def test_N1_inclined_gusset_on_rhs(self):
        for ang in (25, 45, 60):
            for d in (16, 20, 24):
                det = gusset_to_rhs(3, d)
                det['vars'] = [dict(v, expr=str(ang)) if v['name'] == 'ang_b' else v for v in det['vars']]
                sc = cdl.section_scope('IPE200', 'RHS200x200x8', 90)
                self.assertEqual([i for i in cdl.validate(det) if i['severity'] == 'error'], [])
                r = cdl.solve(det, sc)
                self.assertIn(r['status'], ('CONSISTENT', 'WARNINGS'), (ang, d, r.get('issues'), [c['id'] for c in r.get('constraints', []) if not c['ok']]))
                rv = cdl.review(det, r, sc)
                self.assertNotEqual(rv['status'], 'DEFECTS', (ang, d, rv['findings']))
                pts = r['model']['holes']['H1']['points']
                dmin = min(math.dist(a, b) for i, a in enumerate(pts) for b in pts[i + 1:])
                self.assertGreaterEqual(dmin, 2.2 * r['values']['d0'] - 1e-6)
        # hand check at 45 deg, M20: d0=22 p=g=r5(66)=70 e=r5(33)=35: Cu = 35+35*sin45 = 59.75; w = Cu+2*70*cos45+35*sin45+35 = 218.5
        det = gusset_to_rhs(3, 20)
        r = cdl.solve(det, cdl.section_scope('IPE200', 'RHS200x200x8', 90))
        s2 = math.sqrt(0.5)
        self.assertTrue(near(r['values']['w'], 35 + 35 * s2 + 140 * s2 + 35 * s2 + 35, 1e-9))

    def test_N1b_slender_rhs_wall_is_rejected(self):
        det = gusset_to_rhs(3, 20)
        r = cdl.solve(det, cdl.section_scope('IPE200', 'RHS300x300x6', 90))             # b0/t0 = 50 > 30
        self.assertEqual(r['status'], 'VIOLATED')
        self.assertIn('G1', [c['id'] for c in r['constraints'] if not c['ok']])

    def test_N1c_review_catches_wrong_pattern_the_author_did_not_constrain(self):
        det = gusset_to_rhs(3, 20)
        det['vars'] = [dict(v, expr='r5(1.5*d0)') if v['name'] == 'p' else v for v in det['vars']]       # pitch 35 < 2.2 d0 = 48.4
        sc = cdl.section_scope('IPE200', 'RHS200x200x8', 90)
        r = cdl.solve(det, sc)
        self.assertEqual(r['status'], 'CONSISTENT')                                                       # the author declared no pitch rule
        rv = cdl.review(det, r, sc)
        self.assertIn('SPACING_ANY', {f['code'] for f in rv['findings']})
        self.assertEqual(rv['status'], 'DEFECTS')

    def test_N2_coped_beam_to_beam_and_profile_change(self):
        det = coped_secondary()
        a = cdl.solve(det, cdl.section_scope('IPE300', 'HEB300', 90))
        self.assertIn(a['status'], ('CONSISTENT', 'WARNINGS'), [c['id'] for c in a['constraints'] if not c['ok']])
        self.assertEqual(a['model']['cuts'][0]['depth_top'], 19 + 27 + 10)                              # htf+hr+10 (HEB300: tf=19, r=27)
        ch = cdl.revise(det, cdl.section_scope('IPE300', 'HEB300'), cdl.section_scope('IPE200', 'HEB400'))
        self.assertEqual(ch['new_status'], 'VIOLATED')                                                  # cope deeper than allowed, fin no longer fits
        self.assertTrue({'C2'} <= set(ch['newly_violated']))
        rv = cdl.review(det, a, cdl.section_scope('IPE300', 'HEB300'))
        self.assertNotIn('COPE_TOO_DEEP', {f['code'] for f in rv['findings']})
        sharp = coped_secondary(); sharp['vars'] = [dict(v, expr='0') if v['name'] == 'cr' else v for v in sharp['vars']]
        rv2 = cdl.review(sharp, cdl.solve(sharp, cdl.section_scope('IPE300', 'HEB300')), cdl.section_scope('IPE300', 'HEB300'))
        self.assertIn('COPE_SHARP', {f['code'] for f in rv2['findings']})

    def test_N3_contradiction_between_geometry_and_standard(self):
        # M30 bolts on a flange-gauge that cannot hold them: flange_gauge_limits says infeasible
        lim = SD.flange_gauge_limits(SD.i_section('IPE', 200), 30)
        self.assertFalse(lim['feasible'])
        lim2 = SD.flange_gauge_limits(SD.i_section('HEB', 300), 20)
        self.assertTrue(lim2['feasible'])


class Selection(unittest.TestCase):
    def test_S1_pinned_beam_to_column_flange(self):
        r = select_conn.select_connection({'member': 'IPE300', 'host': 'HEB200', 'support': 'column_flange', 'V': 120})
        fam = {c['family']: c for c in r['candidates']}
        self.assertEqual(fam['end_plate_moment']['verdict'], 'REJECTED')
        self.assertIn(r['recommended'], ('fin_plate', 'flexible_end_plate', 'double_angle_cleat'))
        for c in r['candidates']:
            if c['check']:
                self.assertIn(c['check']['status'], ('FAIL', 'PARTIAL', 'BLOCKED'))                    # never a whole-joint PASS
                self.assertTrue(c['check']['open'] or c['check']['status'] != 'PARTIAL')

    def test_S2_moment_connection_selects_end_plate(self):
        r = select_conn.select_connection({'member': 'IPE360', 'host': 'HEB240', 'support': 'column_flange', 'V': 120, 'M': 150, 'moment': True})
        self.assertEqual(r['recommended'], 'end_plate_moment')
        self.assertTrue(all(c['verdict'] == 'REJECTED' for c in r['candidates'] if c['family'] != 'end_plate_moment'))

    def test_S3_geometry_gate_column_web_needs_cope(self):
        r = select_conn.select_connection({'member': 'IPE400', 'host': 'HEA200', 'support': 'column_web', 'V': 150})
        self.assertIsNone(r['recommended'])
        self.assertTrue(all('between column flanges' in ' '.join(c['reasons']) for c in r['candidates'] if c['family'] in select_conn.PINNED))
        r2 = select_conn.select_connection({'member': 'IPE400', 'host': 'HEA200', 'support': 'column_web', 'V': 150, 'allow_cope': True})
        self.assertIsNotNone(r2['recommended'])

    def test_S4_overload_reports_failure_not_success(self):
        r = select_conn.select_connection({'member': 'IPE300', 'host': 'HEB200', 'support': 'column_flange', 'V': 900})
        self.assertTrue(all(c['verdict'] in ('FAILS_AT_DEFAULTS', 'NOT_EVALUATED', 'REJECTED') for c in r['candidates']))
        self.assertIsNone(r['recommended'])


class Geometry3D(unittest.TestCase):
    def test_G1_section_faces_and_axes(self):
        f = S3.section_faces('HEB200')       # h=200 b=200 tw=9 tf=15 r=18
        self.assertEqual(f['kind'], 'i')
        self.assertEqual(f['faces']['web+']['offset'], 4.5)
        self.assertEqual(f['faces']['flange_outer+']['offset'], 100)
        self.assertEqual(f['faces']['flange_inner+']['offset'], 85)
        self.assertEqual(f['clear_web_depth'], 200 - 30 - 36)
        self.assertEqual(f['edges']['tip_+z_+y'], (100, 100))
        self.assertEqual(S3.section_faces('RHS200x100x8')['faces']['wall+y']['offset'], 50)

    def test_G2_placement_is_orthonormal_right_handed(self):
        p = S3.Placement((10, 20, 30), (1, 1, 0), (0, 0, 1))
        for a, b in ((p.es, p.ey), (p.es, p.ez), (p.ey, p.ez)):
            self.assertAlmostEqual(sum(x * y for x, y in zip(a, b)), 0, places=12)
        self.assertAlmostEqual(sum(x * x for x in p.ez), 1, places=12)
        c = S3._cross(p.es, p.ey)
        self.assertTrue(all(abs(c[i] - p.ez[i]) < 1e-12 for i in range(3)))
        self.assertEqual(p.pt(0, 0, 0), (10.0, 20.0, 30.0))

    def test_G3_fin_assembly_detects_beam_flange_clash_with_column_flange(self):
        det = cdl.family_fin_plate(20, 2)                                   # 125 mm fin fits the HEB200 clear web (134)
        sc = cdl.section_scope('IPE300', 'HEB200', 90)
        r = cdl.solve(det, sc)
        self.assertFalse([c['id'] for c in r['constraints'] if c['severity'] == 'error' and not c['ok']])   # every declared ERROR constraint passes ...
        out = S3.assemble_fin_plate(det, r, sc, 'HEB200', 'IPE300')
        cl = S3.clashes(out)                                                # ... but the 3D envelope check finds the real clash
        self.assertEqual(out['status'], 'FAIL')
        self.assertEqual(sorted(cl), ['volume:host.fl+/beam.fl+', 'volume:host.fl+/beam.fl-'])
        # hand: beam flange tip y = t + tw/2 + b/2 = 10 + 3.55 + 75 = 88.55 > host flange inner face 85 -> 3.55 mm overlap
        pen = [c['detail']['projected_overlap_min_mm'] for c in out['checks'] if c['id'] == 'volume:host.fl+/beam.fl+'][0]
        self.assertAlmostEqual(pen, 10 + 7.1 / 2 + 75 - 85, places=6)
        sc2 = cdl.section_scope('IPE300', 'HEB260', 90)
        out2 = S3.assemble_fin_plate(det, cdl.solve(det, sc2), sc2, 'HEB260', 'IPE300')
        self.assertEqual(out2['status'], 'SCOPED_GEOMETRY_ONLY')

    def test_G4_bolt_traces_pass_through_both_plies_with_margins(self):
        det = cdl.family_fin_plate(20, 3)
        sc = cdl.section_scope('IPE240', 'HEB300', 90)
        r = cdl.solve(det, sc)
        out = S3.assemble_fin_plate(det, r, sc, 'HEB300', 'IPE240')
        self.assertEqual(out['status'], 'SCOPED_GEOMETRY_ONLY', [c for c in out['checks'] if c['status'] == 'FAIL'])
        plies = [c for c in out['checks'] if c['id'].startswith('plies:')]
        self.assertEqual(len(plies), 3)
        self.assertTrue(all(c['status'] == 'PASS' and c['detail']['actual'] == ['fin', 'beam.web'] for c in plies))
        self.assertTrue(any(c['id'].startswith('seam:') and c['status'] == 'PASS' for c in out['checks']))
        for b in out['geometry']['bolts'].values():
            self.assertAlmostEqual(b['material_mm'], 10 + 6.2, places=6)       # fin 10 + IPE240 web 6.2

    def test_G5_taller_fin_than_beam_web_clashes_with_beam_flanges(self):
        det = cdl.family_fin_plate(20, 5)                                   # 4*55+70 = 290 > IPE240 straight web
        sc = cdl.section_scope('IPE240', 'HEB500', 90)
        r = cdl.solve(det, sc)
        self.assertIn('K5', [c['id'] for c in r['constraints'] if not c['ok']])
        out = S3.assemble_fin_plate(det, r, sc, 'HEB500', 'IPE240')
        self.assertTrue(any(c.startswith('volume:fin/beam.fl') for c in S3.clashes(out)), S3.clashes(out))


if __name__ == '__main__':
    unittest.main(verbosity=1)
