#!/usr/bin/env python3
"""test_v4_reference.py - group F: engineering verification that does NOT reuse the implementation under test.

LAYER 1 (independent SOURCE): test_references.py compares with the published worked examples of Wald, JRC96658 (Eurocode 3 worked examples) - printed numbers.
LAYER 2 (this file, independent RE-DERIVATION): every expected value below is written here as plain arithmetic from the formula of the cited clause, with the
constants of EN 1993-1-8:2005 / EN 1993-1-1:2005 typed in by hand (fub, fu, As, gammas, beta_w ...) - not read from the implementation's tables. This catches
implementation slips (wrong constant, wrong area, wrong formula); it is NOT an independent source of the standard's values: a wrong reading of the standard
made here would be repeated in both. The Israeli annex to ת"י 1225 is not available: EN recommended values are used; an engineer must verify against it.
Each case records source, edition, assumptions, expected value, tolerance, result -> references/engineering_verification.json."""
import json, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ec3_checks as E
import new_connectors as NC

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'engineering_verification.json')
LOG = []
GM0, GM1, GM2, GM3 = 1.0, 1.0, 1.25, 1.25                       # EN recommended partial factors (NA not available)


def rec(cid, quantity, expected, got, tol, source, edition, assumptions):
    ok = abs(got - expected) <= tol * max(1.0, abs(expected))
    LOG.append({'id': cid, 'quantity': quantity, 'expected': round(expected, 3), 'got': round(got, 3), 'tolerance_rel': tol, 'source': source, 'edition': edition, 'assumptions': assumptions, 'pass': ok})
    return ok


class Reference(unittest.TestCase):
    def chk(self, *a):
        self.assertTrue(rec(*a), LOG[-1])

    def test_bolt_shear_all_sizes(self):
        As = {12: 84.3, 16: 157.0, 20: 245.0, 22: 303.0, 24: 353.0, 27: 459.0, 30: 561.0}
        for d, a in As.items():
            exp = 0.6 * 800.0 * a / GM2                                                      # 8.8: alpha_v = 0.6, fub = 800, thread in shear plane
            self.chk(f'F01_shear_M{d}_8.8', 'Fv,Rd [N]', exp, E.bolt_shear(d, '8.8')['Fv_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', 'class 8.8, threads in the shear plane, 1 plane')
        exp = 0.5 * 1000.0 * 157.0 / GM2                                                     # 10.9: alpha_v = 0.5
        self.chk('F02_shear_M16_10.9', 'Fv,Rd [N]', exp, E.bolt_shear(16, '10.9')['Fv_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', 'class 10.9, alpha_v = 0.5')
        exp = 0.6 * 800.0 * 157.0 / GM2 * 2
        self.chk('F03_shear_M16_two_planes', 'Fv,Rd [N]', exp, E.bolt_shear(16, '8.8', n_planes=2)['Fv_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', 'two shear planes')

    def test_bolt_tension(self):
        self.chk('F04_tension_M20_8.8', 'Ft,Rd [N]', 0.9 * 800.0 * 245.0 / GM2, E.bolt_tension(20, '8.8')['Ft_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', 'k2 = 0.9, not countersunk')

    def test_bearing(self):
        d, d0, t, fu, fub, e1, e2, p1, p2 = 20.0, 22.0, 10.0, 430.0, 800.0, 40.0, 40.0, 70.0, 70.0
        ad = e1 / (3 * d0)                                                                    # end bolt
        ab = min(ad, fub / fu, 1.0)
        k1 = min(2.8 * e2 / d0 - 1.7, 2.5)                                                    # edge bolt
        exp = k1 * ab * fu * d * t / GM2
        self.chk('F05_bearing_end_bolt_M20', 'Fb,Rd [N]', exp, E.bolt_bearing(20, '8.8', t, fu, e1, p1, e2, p2, d0)['Fb_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', 'edge+end bolt, S275 plate fu=430, normal round holes')
        e1, e2 = 60.0, 50.0
        k1 = min(2.8 * e2 / d0 - 1.7, 2.5)
        ab_end = min(e1 / (3 * d0), fub / fu, 1.0)                                            # end bolt: alpha_d = e1/(3 d0)
        ab_in = min(p1 / (3 * d0) - 0.25, fub / fu, 1.0)                                      # inner bolt: alpha_d = p1/(3 d0) - 1/4
        f = lambda ab: k1 * ab * fu * d * t / GM2
        self.chk('F06a_bearing_end_position', 'Fb,Rd [N]', f(ab_end), E.bolt_bearing(20, '8.8', t, fu, e1, p1, e2, p2, d0, position='end')['Fb_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', 'e1=60 e2=50, end bolt')
        self.chk('F06b_bearing_inner_position', 'Fb,Rd [N]', f(ab_in), E.bolt_bearing(20, '8.8', t, fu, e1, p1, e2, p2, d0, position='inner')['Fb_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', 'p1=70, inner bolt')
        self.chk('F06c_bearing_auto_is_the_conservative_one', 'Fb,Rd [N]', min(f(ab_end), f(ab_in)), E.bolt_bearing(20, '8.8', t, fu, e1, p1, e2, p2, d0)['Fb_Rd'], 0.003, 'EN 1993-1-8 Table 3.4', '2005', "position='auto' takes the smaller of end/inner")

    def test_fillet_weld(self):
        a, fu, bw, L = 5.0, 430.0, 0.85, 100.0
        fvw = fu / (math.sqrt(3) * bw * GM2)                                                  # simplified method 4.5.3.3
        self.chk('F07_fillet_per_mm', 'Fw,Rd [N/mm]', fvw * a, E.fillet_weld_simplified(a, fu, bw, L)['Fw_Rd_per_mm'], 0.003, 'EN 1993-1-8 4.5.3.3', '2005', 'S275 beta_w=0.85')
        self.chk('F08_fillet_total', 'Fw,Rd [N] (L_eff=L-2a)', fvw * a * (L - 2 * a), E.fillet_weld_simplified(a, fu, bw, L)['Fw_Rd'], 0.003, 'EN 1993-1-8 4.5.1', '2005', 'effective length = L - 2a')

    def test_plate(self):
        Ag, An, fy, fu = 1000.0, 800.0, 275.0, 430.0
        r = E.plate_tension(Ag, An, fy, fu)
        self.chk('F09_Npl', 'Npl,Rd [N]', Ag * fy / GM0, r['Npl_Rd'], 0.003, 'EN 1993-1-1 6.2.3', '2005', '')
        self.chk('F10_Nu', 'Nu,Rd [N]', 0.9 * An * fu / GM2, r['Nu_Rd'], 0.003, 'EN 1993-1-1 6.2.3', '2005', '')
        Ant, Anv = 500.0, 1200.0
        self.chk('F11_block_tearing', 'Veff,1,Rd [N]', fu * Ant / GM2 + fy * Anv / (math.sqrt(3) * GM0), E.block_tearing(Ant, Anv, fy, fu)['Veff_Rd'], 0.003, 'EN 1993-1-8 3.10.2', '2005', 'symmetric bolt group (eq. 3.9)')

    def test_slip(self):
        Fp = 0.7 * 800.0 * 245.0
        self.chk('F12_slip_M20', 'Fs,Rd [N]', 1.0 * 1 * 0.5 / GM3 * Fp, E.slip_resistance(20, '8.8', 0.5)['Fs_Rd'], 0.003, 'EN 1993-1-8 3.9.1', '2005', 'ks=1, mu=0.5, gM3=1.25, no tension')

    # --- from the placed 3D model: demands are the statics of the geometry, derived here without the strength code
    def test_node_statics_from_geometry(self):
        spec = next(s for s in NC.SPECS if s['id'] == 'D01')
        pkg, r = NC.package(spec)
        W = r['world']
        for e in spec['elements']:
            F = abs(spec['loads'][e['id']])
            n = int(e['n'])
            grp = [b for b in W.bolts if b['group'] == e['id']]
            self.assertEqual(len(grp), n)
            # the bolts are normal to the lug plane, the element force lies IN the lug plane: pure shear F/n per bolt for a centred group
            shear_checks = [c for c in r['strength']['checks'] if c['id'] == f"{e['id']}:bolt_shear"]
            self.assertEqual(len(shear_checks), 1)
            demand = shear_checks[0]['demand']
            LOG.append({'id': f"F13_node_shear_{e['id']}", 'quantity': 'bolt shear demand [N] = F/n (bolts normal to the lug plane)', 'expected': F / n, 'got': round(demand, 3), 'tolerance_rel': 0.2,
                        'source': 'statics of the placed geometry (hand), D01', 'edition': '-', 'assumptions': 'upper-bound is the governing bolt of an eccentric group: demand >= F/n and <= 1.2 F/n', 'pass': F / n * 0.999 <= demand <= 1.2 * F / n})
            self.assertGreaterEqual(demand, F / n * 0.999)
            self.assertLessEqual(demand, 1.2 * F / n)
            cap = shear_checks[0]['capacity']
            self.assertAlmostEqual(cap, 0.6 * 800.0 * 157.0 / GM2, delta=1.0)                      # M16 8.8 capacity used by the node check equals the hand value

    def test_zz_dump(self):
        pass


def tearDownModule():
    with open(OUT, 'w', encoding='utf-8') as fh:
        json.dump({'cases': len(LOG), 'passed': sum(1 for x in LOG if x['pass']), 'layer': 'independent re-derivation (hand arithmetic from the clause); published-example layer is test_references.py',
                   'caveat': 'EN recommended values; the Israeli annex to ת"י 1225 is not available - engineer must verify', 'results': LOG}, fh, indent=1, ensure_ascii=False)


if __name__ == '__main__':
    unittest.main(verbosity=1)
