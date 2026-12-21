import math, calc as c
def near(a, b, tol=1e-3): assert abs(a - b) <= tol * max(1, abs(b)), (a, b)
near(c.Fv_Rd(20, '8.8'), 94080); near(c.Ft_Rd(20, '8.8'), 141120); near(c.Fp_C(20, '8.8'), 137200); near(c.Fv_Rd(16, '10.9'), .5 * 1000 * 157 / 1.25)
mode, F, _ = c.t_stub(100, 100, 40, 50, 20, 'S355', 2 * c.Ft_Rd(20, '8.8')); assert mode == 2; near(F, 235689.3, 1e-4)
near(c.block_tearing(300, 1500, 'S355', True), .5 * 490 * 300 / 1.25 + 355 * 1500 / math.sqrt(3))
near(c.Bp_Rd(20, 10, 'S355'), .6 * math.pi * 31.31 * 10 * 490 / 1.25); assert math.isnan(c.Bp_Rd(14, 10, 'S355'))
near(c.weld_fvwd('S355'), 490 / (math.sqrt(3) * .9 * 1.25)); assert c.weld_Rd(5, 39, "S355") == 0.0; assert c.weld_Rd(5, 40, "S355") > 0  # אורך אפקטיבי 29<30 לא נספר, 30 נספר

import json
assert abs(c.Avc_I(5380, 200, 10, 6.5, 18, 190) - 1805) < 1e-9
V, Fc, Ft, F = c.column_web(5380, 200, 10, 6.5, 18, 190, 'S355', 20, 191.5, 8.5, 5)
assert abs(V - .9 * 355 * 1805 / math.sqrt(3)) < 1e-6 and Ft is not None and Fc > 0
assert c.Fp_C_table(16, '8.8') == 88 and c.weld_quality(3) == 'B'

FT, FC, zT, zC = 100e3, 200e3, 150, 95
assert abs(c.base_moment_Rd(0, 1e6, FT, FC, zT, zC)[0] - 100e3 * 245) < 1e-6
MR, row = c.base_moment_Rd(50e3, 20e6, FT, FC, zT, zC); assert row == 1 and abs(MR - min(FT * 245 / (95 / 400 + 1), FC * 245 / (1 - 150 / 400))) < 1e-6
assert c.base_moment_Rd(50e3, 5e6, FT, FC, zT, zC)[1] == 2 and c.base_moment_Rd(-300e3, 20e6, FT, FC, zT, zC)[1] == 4
assert abs(c.fjd(25) - 2 / 3 * 25 / 1.5) < 1e-12
mode, F, _ = c.column_flange_bending(200, 6.5, 10, 18, 'S355', 100, c.Ft_Rd(20, '8.8')); assert mode in (1, 2, 3) and F > 0

r = c.anchor_tension(20, '8.8', [(0, 0)], 200, 1e6, True, 25)
assert abs(r['cone'] - 8.9 * 5 * 200 ** 1.5 / 1.5) < 1e-3 and abs(r['steel'] - 245 * 800 / 1.5) < 1e-3
assert abs(c.anchor_tension(20, '8.8', [(0, 0), (0, 200)], 150, 1e6, True, 25)['cone'] - 8.9 * 5 * 150 ** 1.5 * (450 + 200) * 450 / 450 ** 2 / 1.5) < 1e-3
r = c.anchor_shear(20, '8.8', 4, 200, 25, True, 1e5, c1=200, h=300, row=[0, 200])
assert abs(r['steel'] - 0.8 * .5 * 245 * 800 / 1.25 * 4) < 1e-6 and r['pryout'] == 4e5
V0 = 1.7 * 20 ** .1 * 200 ** (.1 * .1 ** .2) * 5 * 200 ** 1.5; assert abs(r['edge'] - V0 * 240000 / 180000 / 1.5) < 1e-3
assert abs(c.anchor_interaction(.6, .8, .5, .5)['steel'] - 1) < 1e-9 and abs(c.anchor_interaction(0, 0, .9, .3)['conc'] - min(.9 ** 1.5 + .3 ** 1.5, 1)) < 1e-9
_b = c.base_shear(1e5, 20, '8.8', 4, True); assert abs(_b['Ff'] - 2e4) < 1e-9 and abs(_b['total'] - (2e4 + 4 * min(.6 * 800 * 245 / 1.25, (.44 - .0003 * 640) * 800 * 245 / 1.25))) < 1e-6
assert c.anchor_blowout(20, 40, [0], 200, 120, 25, True) is None and abs(c.anchor_blowout(20, 40, [0], 200, 80, 25, True) - 8.7 * 80 * math.sqrt(math.pi / 4 * 1200) * 5 / 1.5) < 1e-3
assert abs(c.fatigue('bolt_shear', 50) - 50 / (100 / 1.15)) < 1e-9 and abs(c.fatigue('weld_root', 18, gMf=1.0) - .5) < 1e-9 and abs(c.fatigue('bolt_tension', 25, d=36) - 25 / (50 * (30 / 36) ** .25 / 1.15)) < 1e-9
import design_connector as dc
_d = dc.synth(16, 3); _v, _c = dc.evaluate(_d, {'mh': 300, 'mtf': 10})
assert (_v['d0'], _v['py'], _v['e1'], _v['h']) == (18, 45, 30, 150) and all(ok for _, sev, ok in _c if sev == 'error')
assert not [i for i in dc.lint(_d)[1] if i[0] == 'error']
_cy = dict(_d, vars=[dict(v, expr='py+1') if v['name'] == 'd0' else v for v in _d['vars']]); assert any(i[1] == 'VAR_CYCLE' for i in dc.lint(_cy)[1])
assert any(i[1] == 'VAR_UNDEF' for i in dc.lint(dict(_d, vars=_d['vars'] + [{'name': 'z', 'expr': 'q+1'}]))[1])
for _dd in (12, 16, 20, 24):
    for _r in range(2, 9): assert all(ok for _, sev, ok in dc.evaluate(dc.synth(_dd, _r), {'mh': 600, 'mtf': 10})[1] if sev == 'error'), (_dd, _r)
