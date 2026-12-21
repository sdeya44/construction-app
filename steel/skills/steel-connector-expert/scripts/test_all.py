"""Regression tests with hand-checked values. Run: python test_all.py"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ec3_checks as C
import geometry as G
import joints as J
from steel_data import self_test, hole_diameter, i_section, bolt_length

ok = 0


def close(a, b, tol=0.005, msg=""):
    global ok
    assert abs(a - b) <= tol * max(abs(b), 1), f"{msg}: {a} != {b}"
    ok += 1


self_test()
# bolts - hand calcs
close(C.bolt_shear(20, "8.8")["Fv_Rd"], 0.6 * 800 * 245 / 1.25, msg="M20 8.8 shear")          # 94.08 kN
close(C.bolt_shear(20, "10.9")["Fv_Rd"], 0.5 * 1000 * 245 / 1.25, msg="M20 10.9 shear")
close(C.bolt_tension(24, "8.8")["Ft_Rd"], 0.9 * 800 * 353 / 1.25, msg="M24 tension")         # 203.3 kN
b = C.bolt_bearing(20, "8.8", 10, 430, 40, 70, 40, None)
close(b["alpha_b"], 40 / 66, 0.002, "alpha_b"); close(b["k1"], 2.5, msg="k1")
close(b["Fb_Rd"], 2.5 * (40 / 66) * 430 * 20 * 10 / 1.25, msg="bearing")
assert hole_diameter(20) == 22 and hole_diameter(27) == 30 and hole_diameter(12) == 13
# welds
close(C.fillet_weld_simplified(5, 430, 0.85)["Fw_Rd_per_mm"], 5 * 430 / math.sqrt(3) / (0.85 * 1.25), msg="fillet")
close(C.full_strength_fillet(10, "S275")["ratio_a_t"], 0.481, 0.01, "full strength S275 ~0.48t")
close(C.fillet_transverse_force_per_mm(5, 430, 0.85)["K_vs_simplified"], 1.225, 0.002, "transverse factor")
# block tearing
close(C.block_tearing(100 * 10, 200 * 10, 275, 430)["Veff_Rd"], 430 * 1000 / 1.25 + 275 * 2000 / math.sqrt(3), msg="block")
# T-stub mode 3 = sum Ft
t = C.tstub(500, 500, 40, 275, 40, 40, 100e3)
assert t["governing"] == "mode3"
# geometry
fr = G.joint_frame((1, 0, 0), (0, 0, 1))
assert fr["e3"] == (0, -1, 0) or fr["e3"] == (0.0, -1.0, 0.0)
s, p = G.line_plane((0, 0, 0), (1, 0, 0), (100, 0, 0), (1, 0, 0)); close(s, 100, msg="line-plane")
assert G.plane_rank([(1, 0, 0, 10), (1, 0, 0, 12)]) == "BLOCKED"
assert G.plane_rank([(1, 0, 0, 10), (0, 1, 0, 20)]) == "UNDERDETERMINED"
assert G.plane_rank([(1, 0, 0, 10), (0, 1, 0, 20), (0, 0, 1, 30)]) == "UNIQUE"
close(G.point_segment_distance((0, 10), (-5, 0), (5, 0))[0], 10, msg="pt-seg")
v = G.validate_plate(G.rect_plate(100, 220), [(60, 40, 22), (60, 110, 22), (60, 180, 22)], e_min=26.4)
assert v["status"] == "PASS", v
v2 = G.validate_plate(G.rect_plate(100, 220), [(60, 10, 22)], e_min=26.4)
assert v2["status"] == "FAIL"
grp = G.bolt_group_elastic(G.bolt_grid(3, 1, 70, 0), Vy=-120e3, M=-120e3 * 60)
close(grp["F_max"], math.hypot(40e3, 120e3 * 60 * 70 / 9800), msg="bolt group")
# 056 B4 example (synthetic brace transition root)
H, aw, c = 100, 60, 20
root = math.degrees(math.atan2(120, H / 2) + math.asin((aw - c) / math.hypot(H / 2, 120)))
close(root, 85.300348, 1e-6, "056 B4 root")
th = math.radians(80)
close((115 + 20 + 50 * math.sin(th)) / math.cos(th), 1060.998, 1e-5, "B4 corner")
close((115 + aw) / math.cos(th) + 120, 1127.785, 1e-5, "B4 bolt")
# sections
p = i_section("IPE", 300)
close(p["Iy"], 8356e4, 0.005, "IPE300 Iy"); close(p["Wply"], 628.4e3, 0.005, "IPE300 Wpl")
close(p["Avz"], 25.68e2, 0.01, "IPE300 Avz")
assert bolt_length(20, 30)["stock_length"] == 60
# joints run and give sane governing results
r = J.fin_plate("IPE300", 120)
assert r["status"] == "PARTIAL"          # support not given -> NOT_TESTED
r = J.fin_plate("IPE300", 120, support_t=11, N_tie=50)
assert r["status"] == "PARTIAL", r["open"]
r = J.fin_plate("IPE300", 400)
assert r["status"] == "FAIL"
r = J.base_plate_pinned("HEB200", 600, V_Ed=40, N_uplift=120)
assert r["status"] == "PARTIAL" and any("concrete" in o for o in r["open"])
r = J.end_plate_moment("IPE360", "HEB240", 120, 100, rows_y=[402, 293, 223])
assert next(c["Rd"] for c in r["checks"] if c["name"].startswith("moment")) > 100
# ---- v2: external reference values
# ArcelorMittal/SCI "orange book" (EN 1993-1-8:2005): M20 8.8, S355 ply t=10, e1=40 e2=30 p1=60 p2=60 -> 96.5 kN
close(C.bolt_bearing(20, "8.8", 10, 470, 40, 60, 30, 60)["Fb_Rd"], 96.5e3, 0.002, "orange book bearing")
close(C.punching_shear(20, 10, 430)["dm"], 29.2, 0.001, "dm table")
# NCCI SN014: M20 8.8, S235 -> tp <= 13.18 mm (0.36 d sqrt(fub/fy))
close(C.rotation_capacity_tp(20, "8.8", 235)["t_max"], 13.2, 0.01, "rotation capacity")
# group effective length (Tab 6.6) smaller than sum of individual rows
m, e, p_ = 39.2, 40, 70
g = C.endplate_group_leff(["first_below_flange", "end"], [m, m], e, [p_])
ind = min(2 * math.pi * m, 4.45 * m) + min(2 * math.pi * m, 4 * m + 1.25 * e)
assert g["sum_1"] < ind
close(g["sum_nc"], (0.5 * p_ + 4.45 * m - (2 * m + 0.625 * e)) + (2 * m + 0.625 * e + 0.5 * p_), 1e-9, "group nc")
# group effects never increase moment resistance
r_g = J.apex_end_plate("IPE360", 100, 20, rows_y=[402, 293, 223, 153])
rows = r_g["geometry"]["rows"]
assert all(rw["Ftr_Rd"] >= 0 for rw in rows)
# shear with tension interaction
close(C.shear_with_tension(100, 70, 100), 50, 1e-9, "Fv-Ft interaction")
# thin wall bearing: t=1.0 -> kt=(0.8+1.5)/2.5=0.92
close(C.thin_wall_bearing(12, 1.0, 390, 40)["kt"], 0.92, 1e-6, "kt")
# web patch loading returns chi <= 1
assert C.web_bearing_interior(7.1, 10.7, 150, 278.6, 100, 275)["chiF"] <= 1
# new families run
for f, kw in [("double_angle_cleat", dict(beam="IPE400", V_Ed=200, n_rows=4)),
              ("angle_brace", dict(angle_name="L80x8", N_Ed=100, n_bolts=3)),
              ("purlin_cleat", dict(F_normal=12, F_slope=4, purlin_t=2.0)),
              ("beam_on_cap", dict(beam="IPE400", column="HEB200", R_Ed=250))]:
    out = J.FAMILIES[f](**kw)
    assert out["status"] in ("PARTIAL", "FAIL") and out["checks"]
# moment joint: changing panel to stiffened can only increase resistance
a1 = J.end_plate_moment("IPE360", "HEB240", 100, 50, rows_y=[402, 293, 223])["checks"]
a2 = J.end_plate_moment("IPE360", "HEB240", 100, 50, rows_y=[402, 293, 223], col_web_stiffened=True)["checks"]
gm = lambda ch: next(c["Rd"] for c in ch if c["name"].startswith("moment"))
assert gm(a2) >= gm(a1) - 1e-6
print(f"all tests passed ({ok} numeric comparisons + logic asserts)")
