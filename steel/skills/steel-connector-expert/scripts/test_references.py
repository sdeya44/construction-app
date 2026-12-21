#!/usr/bin/env python3
"""test_references.py - comparison with PUBLISHED worked examples, not with numbers produced by this code.
Source: F. Wald, 'Bolts, welds, column base', chapter 2 of the JRC Science and Policy Report 'Eurocode 3: Design of steel buildings
with worked examples' (Veljkovic et al., JRC96658, 2015, https://publications.jrc.ec.europa.eu/repository/bitstream/JRC96658/jrc_steel_report_2015_07_22.pdf),
sections 2.2.7 (header plate), 2.2.8 (fin plate) and 2.3.6 (simple column base). The expected values below were copied from the
document's printed results BEFORE running the code. Where the document itself is wrong (arithmetic slip) this is recorded and the
formula value is asserted, with the reason. python3 -B test_references.py"""
import math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import calc
import ec3_checks as C
import steel_data as SD

kN = 1000.0


def close(a, b, rel):
    return abs(a - b) <= rel * abs(b)


class Published(unittest.TestCase):
    def test_2_2_7_header_plate_M16_4_6(self):
        # printed: Fv,Rd = 30.1 kN ; Fb,Rd (4 bolts) = 261.3 kN with k1=2.188, alpha_b=0.648 ; weld a=3, L=130, 2 welds: 162.1 kN
        self.assertTrue(close(calc.Fv_Rd(16, '4.6'), 30.1 * kN, 0.003))
        fb = calc.Fb_Rd_full(16, 18, 10, 35, 60, 25, None, '4.6', 'S235')
        self.assertTrue(close(4 * fb, 261.3 * kN, 0.003))
        r = C.bolt_bearing(16, '4.6', 10, 360, 35, 60, 25, None, d0=18)
        self.assertAlmostEqual(r['k1'], 2.188, places=2)   # 2.8*25/18-1.7 = 2.1889 (the document truncates)
        self.assertAlmostEqual(r['alpha_b'], 0.648, places=3)
        # the document uses the full length 130 (no end-crater reduction); this skill uses L-2a (EN 1993-1-8 4.5.1/4.5.4): result must be
        # within the known 2a/L = 4.6 % conservative gap of the document value, never above it
        w = C.fillet_weld_simplified(3, 360, 0.8, 130)
        two = 2 * w['Fw_Rd']
        self.assertLessEqual(two, 162.1 * kN * 1.0005)
        self.assertTrue(close(two, 162.1 * kN * (124 / 130), 0.003))
        self.assertTrue(close(w['fvw_d'], 207.8, 0.002))

    def test_2_2_8_fin_plate_M20_5_6(self):
        # printed: Fv,Rd = 58.8 kN ; web bearing 53.1 kN (k1=2.5, alpha_b=0.659) ; V_Rd = 2*min(58.8, 109.1, 53.1) = 106.2 kN
        self.assertTrue(close(calc.Fv_Rd(20, '5.6'), 58.8 * kN, 0.002))
        web = calc.Fb_Rd_full(20, 22, 5.6, 65, 60, None, None, '5.6', 'S235')
        self.assertTrue(close(web, 53.1 * kN, 0.003))
        self.assertAlmostEqual(C.bolt_bearing(20, '5.6', 5.6, 360, 65, 60, None, None, d0=22)['alpha_b'], 0.659, places=3)
        self.assertTrue(close(2 * min(calc.Fv_Rd(20, '5.6'), web), 106.2 * kN, 0.003))

    def test_2_2_8_printed_value_with_arithmetic_slip(self):
        # The document prints Fb,Rd(plate) = 109.1 kN for k1=2.5, alpha_b=0.606, d=20, t=10, fu=360, gM2=1.25.
        # 2.5*0.606*20*10*360/1.25 = 87.3 kN: the printed 109.1 omits the division by gM2 (109.1/87.3 = 1.25). The web value in the
        # same example (53.1 kN) does divide by gM2. The formula value is therefore asserted; the min() of the example is unaffected.
        by_hand = 2.5 * 0.606 * 20 * 10 * 360 / 1.25
        self.assertAlmostEqual(by_hand / kN, 87.3, places=1)
        self.assertTrue(close(calc.Fb_Rd_full(20, 22, 10, 40, 60, None, None, '5.6', 'S235'), by_hand, 0.002))
        self.assertTrue(close(109.1 * kN / by_hand, 1.25, 0.001))

    def test_2_2_8_fin_plate_weld_and_block_tearing(self):
        # printed: sigma_w = 57.4 MPa, sigma_perp = tau_perp = 40.6, tau_par = 26.8, sqrt(s2+3(t2+t2)) = 93.5 MPa < 360/(0.8*1.25)
        M, a, L, V = 30e3 * 50.0, 4.0, 140.0, 30e3
        W = 2 * a * L ** 2 / 6
        sig = M / W
        self.assertTrue(close(sig, 57.4, 0.002))
        sp = sig / math.sqrt(2)
        tpar = V / (2 * a * L)
        self.assertTrue(close(tpar, 26.8, 0.003))
        d = C.fillet_weld_directional(sp, sp, tpar, 360, 0.8)
        self.assertTrue(close(d['vm'], 93.5, 0.003))
        # block tearing printed: Ant=290, Anv=670 -> Veff2,Rd = 132.7 kN ; beam web: Ant=162.4, Anv=515.2 -> 93.3 kN ; Vpl = 189.9 kN
        self.assertTrue(close(C.block_tearing(290, 670, 235, 360, True)['Veff_Rd'], 132.7 * kN, 0.002))
        self.assertTrue(close(C.block_tearing(162.4, 515.2, 235, 360, True)['Veff_Rd'], 93.3 * kN, 0.002))
        self.assertTrue(close(10 * 140 * 235 / math.sqrt(3), 189.9 * kN, 0.002))

    def test_2_3_6_simple_column_base(self):
        # printed: c = 43.5 mm, Aeff = 66 516 mm2, fjd = 13.4 MPa, NRd = 891 kN (HEB200, plate 340x340x18 S235, C12/15, kj = 2.5)
        self.assertTrue(close(C.base_plate_c(18, 235, 13.4), 43.5, 0.002))
        col = SD.i_section('HEB', 200)
        r = C.base_plate_axial(col, 340, 340, 18, 235, 13.4)
        self.assertTrue(close(r['Aeff'], 66516, 0.003))
        self.assertTrue(close(r['Nj_Rd'], 891e3, 0.003))


if __name__ == '__main__':
    unittest.main(verbosity=1)
