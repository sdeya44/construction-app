import math, calc as c
def near(a, b, tol=1e-3): assert abs(a - b) <= tol * max(1, abs(b)), (a, b)
near(c.Fv_Rd(20, '8.8'), 94080); near(c.Ft_Rd(20, '8.8'), 141120); near(c.Fp_C(20, '8.8'), 137200); near(c.Fv_Rd(16, '10.9'), .5 * 1000 * 157 / 1.25)
mode, F, _ = c.t_stub(100, 100, 40, 50, 20, 'S355', 2 * c.Ft_Rd(20, '8.8')); assert mode == 2; near(F, 235689.3, 1e-4)
near(c.block_tearing(300, 1500, 'S355', True), .5 * 490 * 300 / 1.25 + 355 * 1500 / math.sqrt(3))
near(c.Bp_Rd(20, 10, 'S355'), .6 * math.pi * 31.31 * 10 * 490 / 1.25); assert math.isnan(c.Bp_Rd(14, 10, 'S355'))
near(c.weld_fvwd('S355'), 490 / (math.sqrt(3) * .9 * 1.25)); assert c.weld_Rd(5, 39, "S355") == 0.0; assert c.weld_Rd(5, 40, "S355") > 0  # אורך אפקטיבי 29<30 לא נספר, 30 נספר
