"""
joints.py (v3) - check sets for common steel connection families, EN 1993-1-8:2005 rules
(the basis of SI 1225-1.8:2023) and SCI P358/P398 practice for simple and moment joints.

Each designer returns {"family","inputs","geometry","checks":[...],"max_util","status","open"}.
Check status: PASS / FAIL / NOT_TESTED. Overall status:
  FAIL       - at least one evaluated check fails
  PARTIAL    - all evaluated checks pass but some required checks are NOT_TESTED (missing input
               or outside the scripted scope) - list in r["open"]
  BLOCKED    - invalid/insufficient input for component evaluation
  PARTIAL is not code compliance or fabrication approval.
Forces in kN / kNm (non-negative magnitudes of the stated mode). Internally N, mm.

CLI:  python joints.py input.json [--json]      python joints.py --demo
Preliminary design aid. The responsible engineer reviews and approves.
"""
from __future__ import annotations
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ec3_checks as C
import geometry as G
from steel_data import (BOLTS, GAMMA, BOLT_GRADES, hole_diameter, i_section, i_props, steel, angle,
                        hollow_rect, hollow_circ, bolt_length, wrench_clearance, flange_gauge_limits)

kN = 1e3
INF = float("inf")


class Report:
    def __init__(self, family, inputs):
        inputs = {k: v for k, v in inputs.items() if k not in ("rep",)}
        self.r = {"family": family, "inputs": inputs, "geometry": {}, "checks": [], "notes": [], "open": []}

    def add(self, name, Ed, Rd, ref, unit="kN", note=""):
        ok_num = all(isinstance(x, (int, float)) and math.isfinite(x) for x in (Ed, Rd)) and Ed >= 0 and Rd > 0
        u = Ed / Rd if ok_num else INF
        f = 1e6 if unit == "kNm" else (kN if unit == "kN" else 1.0)
        self.r["checks"].append({"name": name, "Ed": round(Ed / f, 3) if math.isfinite(Ed) else None,
                                 "Rd": round(Rd / f, 3) if math.isfinite(Rd) else None, "unit": unit,
                                 "util": round(u, 3) if math.isfinite(u) else None,
                                 "status": "PASS" if u <= 1.0 + 1e-9 else "FAIL", "ref": ref, "note": note})

    def rule(self, name, ok, detail, ref):
        self.r["checks"].append({"name": name, "Ed": None, "Rd": None, "unit": "", "util": None,
                                 "status": "PASS" if ok else "FAIL", "ref": ref, "note": detail})

    def open(self, name, why):
        self.r["checks"].append({"name": name, "Ed": None, "Rd": None, "unit": "", "util": None,
                                 "status": "NOT_TESTED", "ref": "", "note": why})
        self.r["open"].append(f"{name}: {why}")

    def scope(self, *items):
        for it in items:
            self.r["open"].append(f"out of scope: {it}")

    def done(self):
        ch = self.r["checks"]
        utils = [c["util"] for c in ch if c["util"] is not None]
        self.r["max_util"] = round(max(utils), 3) if utils else None
        if any(c["status"] == "FAIL" for c in ch):
            self.r["status"] = "FAIL"
        elif any(c["status"] == "NOT_TESTED" for c in ch):
            self.r["status"] = "PARTIAL"
        else:
            self.r["status"] = "PARTIAL"
            self.r["open"].append("Independent full-joint review, code applicability and geometry/assembly not demonstrated by this calculation set.")
        gov = max((c for c in ch if c["util"] is not None), key=lambda c: c["util"], default=None)
        self.r["governing"] = gov["name"] if gov else None
        return self.r


def _sec(spec):
    """'IPE300' / 'HEB200' / 'HEA240' or dict(h,b,tw,tf,r[,name])."""
    if isinstance(spec, dict):
        return i_props(spec["h"], spec["b"], spec["tw"], spec["tf"], spec["r"], spec.get("name", "I"))
    s = spec.upper().replace(" ", "")
    for fam in ("IPE", "HEA", "HEB"):
        if s.startswith(fam):
            return i_section(fam, int(s[len(fam):]))
    raise ValueError(f"unknown section {spec}")


def _spacing_rule(rep, d, t_min, **kw):
    sp = C.check_spacing(d, t_min, **{k: v for k, v in kw.items() if v is not None})
    txt = "; ".join(f"{k}={v['value']} (min {v['min']}{', max ' + str(v['max']) if v['max'] else ''})"
                    for k, v in sp["checks"].items())
    rep.rule("spacing EN 1993-1-8 Tab 3.3", sp["status"] == "PASS", txt, sp["ref"])


# =============================================================== F05 fin plate (SCI P358 ch.5)
def fin_plate(beam, V_Ed, n_rows=3, d=20, grade="8.8", tp=10, plate_grade="S275", beam_grade="S275",
              p1=70, e1=40, e2_plate=50, e2_beam=50, gap=None, n_cols=1, p2=60,
              support_t=None, support_grade="S275", a_weld=None, N_tie=0.0, laterally_restrained=True):
    """Fin plate welded to support, beam web bolted. x from support face; bolt line 1 at
    zp = gap + e2_beam. support_t = thickness of supporting column flange/web or primary beam web."""
    b = _sec(beam)
    rep = Report("F05 fin plate", locals())
    d0 = hole_diameter(d)
    gap = gap if gap is not None else (10 if b["h"] <= 610 else 20)
    hp = 2 * e1 + (n_rows - 1) * p1
    zp = gap + e2_beam
    z = zp + (n_cols - 1) * p2 / 2
    bp = zp + (n_cols - 1) * p2 + e2_plate
    mp, mb = steel(plate_grade, tp), steel(beam_grade, b["tw"])
    V = V_Ed * kN
    rep.r["geometry"] = {"plate": f"PL{tp} {hp}x{bp:g}", "hp": hp, "bp": bp, "tp": tp, "d0": d0, "gap": gap,
                         "zp_first_bolt_line": zp, "z_centroid": z, "bolts": n_rows * n_cols,
                         "bolt_length": bolt_length(d, tp + b["tw"])["stock_length"]}
    # Check 1 - recommended detailing (SCI P358 5.3)
    lim = 0.42 if plate_grade.upper() == "S355" else 0.50
    rep.rule("tp <= 0.50d (S275) / 0.42d (S355) - ductility", tp <= lim * d, f"tp={tp}, limit={lim*d:.1f}", "SCI P358 5.3")
    rep.rule("beam web tw <= 0.50d / 0.42d - ductility", b["tw"] <= (0.42 if beam_grade.upper() == "S355" else 0.5) * d,
             f"tw={b['tw']}", "SCI P358 5.3")
    rep.rule("hp >= 0.6 hb", hp >= 0.6 * b["h"] - 1e-9, f"hp={hp}, 0.6hb={0.6*b['h']:.0f}", "SCI P358 5.3")
    rep.rule("hp within beam straight web", hp <= b["d_web"] + 1e-9, f"hp={hp}, d_web={b['d_web']:.0f}", "geometry")
    rep.rule("end/edge distances >= 2d (plate and beam web)", min(e1, e2_plate, e2_beam) >= 2 * d - 1e-9,
             f"min={min(e1, e2_plate, e2_beam)}, 2d={2*d}", "SCI P358 5.3")
    _spacing_rule(rep, d, min(tp, b["tw"]), e1=e1, e2=min(e2_plate, e2_beam),
                  p1=p1 if n_rows > 1 else None, p2=p2 if n_cols > 1 else None)
    short = tp / zp >= 0.15
    if not short and not laterally_restrained:
        rep.rule("long fin plate with unrestrained beam", False, "SCI: not without test evidence", "SCI P358 5.2")
    # Check 2 - bolt group (elastic, eccentricity z)
    bolts = G.bolt_grid(n_rows, n_cols, p1, p2)
    grp = G.bolt_group_elastic(bolts, Vy=-V, M=-V * z)
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    rep.add("bolt shear (eccentric group)", grp["F_max"], Fv, "EN 1993-1-8 Tab 3.4 + elastic group")
    crit = max(grp["bolts"], key=lambda r: r["F"])
    for ply, t, fu, e2x in (("fin plate", tp, mp["fu"], e2_plate), ("beam web", b["tw"], mb["fu"], e2_beam)):
        Fbv = C.bolt_bearing(d, grade, t, fu, e1 if ply == "fin plate" else None, p1 if n_rows > 1 else None,
                             e2x, p2 if n_cols > 1 else None)["Fb_Rd"]
        Fbh = C.bolt_bearing(d, grade, t, fu, e2x, p2 if n_cols > 1 else None,
                             e1 if ply == "fin plate" else None, p1 if n_rows > 1 else None)["Fb_Rd"]
        u = math.hypot(crit["Fy"] / Fbv, crit["Fx"] / Fbh)
        rep.add(f"bearing {ply} (vertical/horizontal interaction)", u, 1.0, "EN 1993-1-8 Tab 3.4; SCI P358 Check 2", unit="-")
    # Check 3 - fin plate
    rep.add("fin plate shear gross", V, C.plate_shear_gross(hp, tp, mp["fy"], fin_plate_factor=True)["V_Rd"], "SCI P358 Check 3 (1.27)")
    rep.add("fin plate shear net", V, C.plate_shear_net(hp, tp, n_rows, d0, mp["fu"])["V_Rd"], "SCI P358 Check 3")
    blk = C.block_tearing_rect_group(n_rows, n_cols, p1, p2, e1, e2_plate, d0, tp, mp["fy"], mp["fu"], eccentric=True)
    rep.add("fin plate block tearing", V, blk["Veff_Rd"], blk["ref"])
    if hp >= 2.73 * z:
        rep.rule("fin plate bending (hp >= 2.73z -> not critical)", True, f"hp={hp}, 2.73z={2.73*z:.0f}", "SCI P358 Check 3")
    else:
        rep.add("fin plate bending V*z", V * z, C.plate_bending_elastic(tp, hp, mp["fy"])["M_Rd"], "SCI P358 Check 3", unit="kNm")
    if not short:
        rep.open("fin plate lateral-torsional buckling (long plate tp/zp < 0.15)", "compute chi_LT per SCI P358 Check 3 / EN 1993-1-1 6.3.2")
    # Check 4 - beam web
    rep.add("beam web shear gross (Avz)", V, b["Avz"] * mb["fy"] / (math.sqrt(3) * GAMMA["M0"]), "EN 1993-1-1 6.2.6")
    rep.add("beam web shear net at bolt line (local, hp)", V, C.plate_shear_net(hp, b["tw"], n_rows, d0, mb["fu"])["V_Rd"],
            "SCI P358 Check 4 (conservative local depth)")
    # Check 8 - welds: a >= 0.5tp (S275) / 0.6tp (S355), both sides
    a_req = (0.6 if plate_grade.upper() == "S355" else 0.5) * tp
    a = a_weld or math.ceil(a_req)
    rep.rule("fin plate welds both sides a >= 0.5tp (S275) / 0.6tp (S355)", a >= a_req - 1e-9,
             f"a={a}, required {a_req:.1f} (leg {a*math.sqrt(2):.1f})", "SCI P358 Check 8")
    rep.r["geometry"]["weld"] = f"2 x a{a} fillets, length {hp} mm"
    # Check 10 - supporting element
    if support_t:
        ms = steel(support_grade, support_t)
        rep.add("support local shear (hp x t_support)", V, hp * support_t * ms["fy"] / (math.sqrt(3) * GAMMA["M0"]), "SCI P358 Check 10")
        tmax = support_t * ms["fu"] * GAMMA["M0"] / (mp["fy"] * GAMMA["M2"])
        rep.rule("support punching: tp <= t_s fu,s gM0/(fy,p gM2)", tp <= tmax, f"tp={tp}, limit={tmax:.1f}",
                 "SCI P358 Check 10 (conservative form; SCI uses gM2 per NA)")
    else:
        rep.open("supporting element (local shear / punching)", "give support_t and support_grade")
    # Tying (Checks 11-16) - only if a tie force is given
    if N_tie:
        T = N_tie * kN
        gu = 1.1
        rep.add("tying: bolt shear", T / (n_rows * n_cols), Fv, "SCI P358 Check 11")
        rep.add("tying: fin plate net tension", T, (hp - n_rows * d0) * tp * mp["fu"] / gu, "SCI P358 Check 11 (gM,u=1.1)")
        rep.add("tying: beam web net tension", T, (hp - n_rows * d0) * b["tw"] * mb["fu"] / gu, "SCI P358 Check 12")
    else:
        rep.open("structural integrity / tying", "give N_tie if robustness ties are required")
    return rep.done()


# =============================================================== F08 flexible partial-depth end plate
def flexible_end_plate(beam, V_Ed, d=20, grade="8.8", tp=10, hp=None, bp=150, gauge=90, p1=70, e1=None,
                       n_rows=None, plate_grade="S275", beam_grade="S275", a_web=None, support_t=None,
                       support_grade="S275"):
    b = _sec(beam)
    d0 = hole_diameter(d)
    if hp is None:
        hp = max(math.ceil(0.6 * b["h"] / 10) * 10, 80 + p1)
    if n_rows is None:
        n_rows = max(2, int((hp - 80) // p1) + 1)
    if e1 is None:
        e1 = (hp - (n_rows - 1) * p1) / 2
    rep = Report("F08 flexible end plate", dict(beam=beam, V_Ed=V_Ed, d=d, grade=grade, tp=tp, hp=hp, bp=bp,
                                                gauge=gauge, p1=p1, n_rows=n_rows, support_t=support_t))
    mp, mb = steel(plate_grade, tp), steel(beam_grade, b["tw"])
    e2 = (bp - gauge) / 2
    V = V_Ed * kN
    n = 2 * n_rows
    rep.r["geometry"] = {"plate": f"PL{tp} {bp}x{hp}", "e1": e1, "e2": e2, "gauge": gauge, "bolts": n,
                         "bolt_length": bolt_length(d, tp + (support_t or 0))["stock_length"] if support_t else "grip unknown"}
    rep.rule("hp >= 0.6 hb", hp >= 0.6 * b["h"] - 1e-9, f"{hp} vs {0.6*b['h']:.0f}", "SCI P358")
    rep.rule("plate within web straight depth", hp <= b["d_web"] + 1e-9, f"{hp} vs {b['d_web']:.0f}", "geometry")
    rc = C.rotation_capacity_tp(d, grade, mp["fy"])
    rep.rule("rotation capacity tp <= 0.36 d sqrt(fub/fy)", tp <= rc["t_max"], f"tp={tp}, max={rc['t_max']}", rc["ref"])
    rep.rule("gauge 90-140 mm (rotation, SCI)", 90 <= gauge <= 140, f"gauge={gauge}", "SCI P358")
    _spacing_rule(rep, d, tp, e1=e1, e2=e2, p1=p1, p2=gauge)
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    Fb = C.bolt_bearing(d, grade, tp, mp["fu"], e1, p1, e2, None)["Fb_Rd"]
    if support_t:
        Fb_s = C.bolt_bearing(d, grade, support_t, steel(support_grade, support_t)["fu"], None, p1, None, gauge)["Fb_Rd"]
    else:
        Fb_s = INF
        rep.open("bearing on supporting member / support local checks", "give support_t, support_grade")
    rep.add("bolt group shear/bearing (0.8 n Fmin)", V, 0.8 * n * min(Fv, Fb, Fb_s), "SCI P358 Check 6 (0.8 allows for tension)")
    rep.add("end plate shear gross (2 planes)", V, 2 * C.plate_shear_gross(hp, tp, mp["fy"], True)["V_Rd"], "SCI P358 Check 6")
    rep.add("end plate shear net (2 planes)", V, 2 * C.plate_shear_net(hp, tp, n_rows, d0, mp["fu"])["V_Rd"], "SCI P358 Check 6")
    blk = C.block_tearing_rect_group(n_rows, 1, p1, 0, e1, e2, d0, tp, mp["fy"], mp["fu"], eccentric=False)
    rep.add("end plate block tearing (2 planes)", V, 2 * blk["Veff_Rd"], blk["ref"])
    rep.add("beam web shear at end plate", V, hp * b["tw"] * mb["fy"] / (math.sqrt(3) * GAMMA["M0"]), "SCI P358 Check 7")
    fvw = C.fillet_weld_simplified(1, mb["fu"], mb["beta_w"])["fvw_d"]
    a_duct = (0.48 if beam_grade.upper() == "S355" else 0.40) * b["tw"]
    a = a_web or max(3, math.ceil(max(a_duct, V / (2 * (hp - 10) * fvw))))
    rep.add("web welds (2 fillets)", V, 2 * a * (hp - 2 * a) * fvw, "EN 1993-1-8 4.5.3.3")
    rep.rule("web weld a >= 0.40 tw (S275) / 0.48 tw (S355)", a >= a_duct - 1e-9, f"a={a}, req {a_duct:.1f}", "SCI P358 Check 2")
    rep.r["geometry"]["weld"] = f"2 x a{a} to beam web"
    rep.open("structural integrity / tying", "add tie force check if robustness ties are required (SCI Checks 8-13)")
    return rep.done()


# =============================================================== F09 double angle web cleats
def double_angle_cleat(beam, V_Ed, angle_name="L90x9", n_rows=3, d=20, grade="8.8", p1=70, e1=40,
                       g_beam=None, g_support=None, gap=10, angle_grade="S275", beam_grade="S275",
                       support_t=None, support_grade="S275", gauge_support=None):
    """Two angles bolted to beam web (double shear) and to support (single shear each side).
    g_beam: heel->bolt line on beam leg; g_support: heel->bolt line on support leg."""
    b, L = _sec(beam), angle(angle_name)
    t = L["t"]
    d0 = hole_diameter(d)
    g_beam = g_beam or L["gauge_single"]
    g_support = g_support or L["gauge_single"]
    hp = 2 * e1 + (n_rows - 1) * p1
    rep = Report("F09 double angle web cleats", dict(beam=beam, V_Ed=V_Ed, angle=angle_name, n_rows=n_rows, d=d))
    ma, mb = steel(angle_grade, t), steel(beam_grade, b["tw"])
    V = V_Ed * kN
    gauge_support = gauge_support or (2 * g_support + b["tw"])
    rep.r["geometry"] = {"cleats": f"2 x {angle_name} x {hp}", "g_beam": g_beam, "g_support": g_support,
                         "gauge_on_support": gauge_support, "bolts_beam": n_rows, "bolts_support": 2 * n_rows}
    rep.rule("cleat length >= 0.6 hb", hp >= 0.6 * b["h"] - 1e-9, f"{hp}", "SCI P358 ch.6")
    rep.rule("cleat within web straight depth", hp <= b["d_web"] + 1e-9, f"{hp} vs {b['d_web']:.0f}", "geometry")
    _spacing_rule(rep, d, t, e1=e1, e2=L["b"] - g_beam, p1=p1 if n_rows > 1 else None)
    # beam side: double shear, eccentricity = gap? lever from support face to beam bolt line ~ g_beam
    grp = G.bolt_group_elastic(G.bolt_grid(n_rows, 1, p1, 0), Vy=-V, M=-V * g_beam)
    Fv2 = C.bolt_shear(d, grade, n_planes=2)["Fv_Rd"]
    rep.add("beam-side bolts (double shear, eccentric)", grp["F_max"], Fv2, "EN 1993-1-8 Tab 3.4 + elastic group")
    crit = max(grp["bolts"], key=lambda r: r["F"])
    Fb_web = C.bolt_bearing(d, grade, b["tw"], mb["fu"], None, p1, None, None)["Fb_Rd"]
    Fb_ang = 2 * C.bolt_bearing(d, grade, t, ma["fu"], e1, p1, L["b"] - g_beam, None)["Fb_Rd"]
    rep.add("bearing beam web (resultant)", crit["F"], Fb_web, "EN 1993-1-8 Tab 3.4 (resultant vs vertical - approx)")
    rep.add("bearing both angles (resultant)", crit["F"], Fb_ang, "EN 1993-1-8 Tab 3.4")
    # support side: 2n bolts single shear
    Fv1 = C.bolt_shear(d, grade)["Fv_Rd"]
    Fb_as = C.bolt_bearing(d, grade, t, ma["fu"], e1, p1, L["b"] - g_support, None)["Fb_Rd"]
    rep.add("support-side bolts (single shear / angle bearing)", V / (2 * n_rows), min(Fv1, Fb_as), "EN 1993-1-8 Tab 3.4")
    # angle legs
    rep.add("angles shear gross (2)", V, 2 * hp * t * ma["fy"] / (math.sqrt(3) * GAMMA["M0"]), "EN 1993-1-1 6.2.6")
    rep.add("angles shear net (2)", V, 2 * C.plate_shear_net(hp, t, n_rows, d0, ma["fu"])["V_Rd"], "EN 1993-1-8")
    blk = C.block_tearing_rect_group(n_rows, 1, p1, 0, e1, L["b"] - g_beam, d0, t, ma["fy"], ma["fu"], eccentric=True)
    rep.add("angles block tearing beam leg (2)", V, 2 * blk["Veff_Rd"], blk["ref"])
    rep.add("beam web shear gross", V, b["Avz"] * mb["fy"] / (math.sqrt(3) * GAMMA["M0"]), "EN 1993-1-1 6.2.6")
    if support_t:
        Fb_s = C.bolt_bearing(d, grade, support_t, steel(support_grade, support_t)["fu"], None, p1, None, None)["Fb_Rd"]
        rep.add("bearing on support", V / (2 * n_rows), Fb_s, "EN 1993-1-8 Tab 3.4")
    else:
        rep.open("supporting member bearing / local", "give support_t")
    rep.r["notes"].append(f"wrench clearance at heel: {wrench_clearance(d)} - check g_support against it")
    return rep.done()


# =============================================================== moment end plate core (groups)
def _endplate_rows(b, rows_y, tp, bp, gauge, ex, fy_p, Ft_eff, af, aw, alpha, d, fy_b=None):
    """End-plate side + beam web tension resistances per row, individual and as groups.
    Returns list of dicts with individual and group-limited capacities (N)."""
    lever_top = b["h"] - b["tf"]  # compression centre at bottom flange centreline -> top flange centre
    e = (bp - gauge) / 2
    rows = []
    for i, y in enumerate(rows_y):
        ext = y > lever_top
        if ext:
            mx = y - lever_top - b["tf"] / 2 - 0.8 * af * math.sqrt(2)
            L = C.leff_endplate_extension(mx, ex, e, gauge, bp)
            m = mx
            ee = min(e, ex)
        else:
            m = (gauge - b["tw"]) / 2 - 0.8 * aw * math.sqrt(2)
            m2 = lever_top - b["tf"] / 2 - y - 0.8 * af * math.sqrt(2)
            first = not any(rows_y[j] <= lever_top for j in range(i))
            L = C.leff_row_adjacent_flange(m, m2, e, alpha) if first else C.leff_unstiffened_row(m, e)
            ee = e
        t = C.tstub(L["leff_1"], L["leff_2"], tp, fy_p, m, ee, Ft_eff)
        bwt = INF if ext else C.beam_web_tension(L["leff_1"], b["tw"], fy_b or fy_p)["Ft_wb_Rd"]
        rows.append({"y": y, "ext": ext, "m": m, "e": ee, "ind_ep": t["FT_Rd"], "ep_mode": t["governing"],
                     "ind_bwt": bwt, "alpha_flag": L.get("alpha_flag", "")})
    return rows


def _group_limit(rows, idx_chain, group_fn):
    """Apply group limits along a chain of consecutive row indices; group_fn(list_of_idx) -> N.
    Rows must already have 'F' (current capacity). Modifies in place (top-down)."""
    for k, r in enumerate(idx_chain):
        for s in range(0, k):
            grp = idx_chain[s:k + 1]
            cap = group_fn(grp) - sum(rows[j]["F"] for j in grp[:-1])
            rows[r]["F"] = max(0.0, min(rows[r]["F"], cap))


def end_plate_moment(beam, column, M_Ed, V_Ed, rows_y, d=24, grade="8.8", tp=20, bp=None, gauge=100,
                     ex=40, plate_grade="S275", beam_grade="S275", column_grade="S275", a_flange=None,
                     a_web=None, alpha=None, col_web_stiffened=False, n_shear_rows=1, p_shear=None):
    """Bolted end plate beam -> column flange, EN 1993-1-8 6.2.7 with bolt-ROW GROUPS
    (Tables 6.4/6.6). rows_y: tension rows, distance from centre of compression (beam bottom
    flange centreline), descending. Rows above the top flange = extended part.
    n_shear_rows: extra rows near the compression flange carrying shear only."""
    b, c = _sec(beam), _sec(column)
    bp = bp or b["b"]
    mp, mb, mc = steel(plate_grade, tp), steel(beam_grade, b["tf"]), steel(column_grade, c["tf"])
    rep = Report("F02 bolted end plate moment (beam-column flange)", dict(beam=beam, column=column, M_Ed=M_Ed,
                 V_Ed=V_Ed, rows_y=rows_y, d=d, grade=grade, tp=tp, bp=bp, gauge=gauge, n_shear_rows=n_shear_rows))
    d0 = hole_diameter(d)
    Ft = C.bolt_tension(d, grade)["Ft_Rd"]
    Bp = C.punching_shear(d, min(tp, c["tf"]), min(mp["fu"], mc["fu"]))["Bp_Rd"]
    Ft_eff = min(Ft, Bp)
    af = a_flange or math.ceil(C.full_strength_fillet(b["tf"], beam_grade)["a_req"])
    aw = a_web or math.ceil(C.full_strength_fillet(b["tw"], beam_grade)["a_req"])
    rows = _endplate_rows(b, rows_y, tp, bp, gauge, ex, mp["fy"], Ft_eff, af, aw, alpha, d, fy_b=mb["fy"])
    # column flange side (unstiffened): individual
    e_c = (c["b"] - gauge) / 2
    m_c = (gauge - c["tw"]) / 2 - 0.8 * c["r"]
    gl = flange_gauge_limits(c, d)
    rep.rule("gauge fits column flange (washer clear of root, e2 >= 1.2d0)", gl["w_min"] <= gauge <= gl["w_max"],
             f"gauge={gauge}, range {gl['w_min']}..{gl['w_max']}", "geometry / EN 1993-1-8 Tab 3.3")
    for r in rows:
        Lc = C.leff_unstiffened_row(m_c, e_c)
        r["ind_cf"] = C.tstub(Lc["leff_1"], Lc["leff_2"], c["tf"], mc["fy"], m_c, e_c, Ft_eff)["FT_Rd"]
        r["ind_cwt"] = INF if col_web_stiffened else C.column_web_tension(c, Lc["leff_1"], mc["fy"])["Ft_wc_Rd"]
        r["F"] = min(r["ind_ep"], r["ind_bwt"], r["ind_cf"], r["ind_cwt"])
        r["F_individual"] = r["F"]
    n = len(rows)
    ys = [r["y"] for r in rows]
    # ---- group effects
    # column flange: all rows consecutive (unstiffened)
    def cf_group(idx):
        if len(idx) < 2:
            return INF
        types = ["end"] + ["inner"] * (len(idx) - 2) + ["end"]
        ps = [ys[idx[k]] - ys[idx[k + 1]] for k in range(len(idx) - 1)]
        g = C.endplate_group_leff(types, [m_c] * len(idx), e_c, ps)
        T = C.tstub(g["sum_1"], g["sum_2"], c["tf"], mc["fy"], m_c, e_c, Ft_eff, n_bolts=2 * len(idx))["FT_Rd"]
        W = INF if col_web_stiffened else C.column_web_tension(c, g["sum_1"], mc["fy"])["Ft_wc_Rd"]
        return min(T, W)
    _group_limit(rows, list(range(n)), cf_group)
    # end plate: rows below the top flange form one chain
    below = [i for i, r in enumerate(rows) if not r["ext"]]
    if len(below) >= 2:
        def ep_group(idx):
            if len(idx) < 2:
                return INF
            first_is_flange_row = idx[0] == below[0]
            types = ["first_below_flange" if first_is_flange_row else "end"] + ["inner"] * (len(idx) - 2) + ["end"]
            ps = [ys[idx[k]] - ys[idx[k + 1]] for k in range(len(idx) - 1)]
            m = rows[idx[0]]["m"]
            g = C.endplate_group_leff(types, [m] * len(idx), rows[idx[0]]["e"], ps, alpha)
            T = C.tstub(g["sum_1"], g["sum_2"], tp, mp["fy"], m, rows[idx[0]]["e"], Ft_eff, n_bolts=2 * len(idx))["FT_Rd"]
            W = C.beam_web_tension(g["sum_1"], b["tw"], mb["fy"])["Ft_wb_Rd"]
            return min(T, W)
        _group_limit(rows, below, ep_group)
    # ---- compression / shear caps
    Mc_b = b["Wply"] * mb["fy"] / GAMMA["M0"]
    Fc_fb = C.beam_flange_compression(Mc_b, b["h"], b["tf"])["Fc_fb_Rd"]
    Fc_wc = INF if col_web_stiffened else C.column_web_compression(c, b["tf"], af, tp, mc["fy"])["Fc_wc_Rd"]
    Vwp = C.column_web_shear(c["Avz"], mc["fy"])["Vwp_Rd"]
    caps = {"beam flange compression": Fc_fb, "column web compression": Fc_wc, "column web panel shear": Vwp}
    cap = min(caps.values())
    tot = 0.0
    for r in rows:
        r["F"] = max(0.0, min(r["F"], cap - tot))
        tot += r["F"]
    # ---- 6.2.7.2(9): if a row exceeds 1.9 Ft,Rd, lower rows limited linearly
    for k, r in enumerate(rows):
        if r["F"] > 1.9 * Ft:
            for j in range(k + 1, n):
                rows[j]["F"] = min(rows[j]["F"], r["F"] * rows[j]["y"] / r["y"])
            rep.r["notes"].append(f"row {k} exceeds 1.9 Ft,Rd -> rows below limited triangularly (6.2.7.2(9))")
            break
    Mj = sum(r["F"] * r["y"] for r in rows)
    rep.add("moment resistance Mj,Rd (rows + groups + caps)", M_Ed * 1e6, Mj, "EN 1993-1-8 6.2.7.2", unit="kNm")
    if tot >= cap - 1:
        nm = min(caps, key=caps.get)
        rep.r["notes"].append(f"sum of row forces limited by {nm} ({cap/kN:.0f} kN) - "
                              + ("add web doubler (column_web_doubler) or diagonal stiffener" if "shear" in nm
                                 else "add compression stiffener" if "column" in nm else "beam flange/haunch governs"))
    # ---- shear: shear rows full, tension rows reduced by interaction
    tmin = min(tp, c["tf"])
    fu_min = min(mp["fu"], mc["fu"])
    p_s = p_shear or (min(ys[k] - ys[k + 1] for k in range(n - 1)) if n > 1 else 3 * d0)
    Fb = C.bolt_bearing(d, grade, tmin, fu_min, None, p_s, None, gauge)["Fb_Rd"]
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    Vrd = 2 * n_shear_rows * min(Fv, Fb)
    for r in rows:
        Vrd += 2 * min(Fb, C.shear_with_tension(Fv, r["F"] / 2, Ft))
    rep.add("vertical shear: bolts (tension rows reduced, Fv(1-Ft/1.4Ft,Rd))", V_Ed * kN, Vrd, "EN 1993-1-8 Tab 3.4")
    # ---- welds & ductility
    rep.rule("flange welds full strength (or designed for 1.4x force)", af >= C.full_strength_fillet(b["tf"], beam_grade)["a_req"],
             f"a_flange={af} mm, full-strength req {C.full_strength_fillet(b['tf'], beam_grade)['a_req']} mm/side", "EN 1993-1-8 6.2.3(4)")
    rc = C.rotation_capacity_tp(d, grade, mp["fy"])
    rep.r["notes"].append(f"end plate tp={tp}; plastic rotation capacity needs tp <= {rc['t_max']} mm ({rc['ref']}) - "
                          "needed only for plastic global analysis / ductility")
    rep.r["geometry"] = {"rows": [{"y": r["y"], "extended": r["ext"], "end_plate_ind": round(r["ind_ep"] / kN, 1),
                                   "ep_mode": r["ep_mode"], "col_flange_ind": round(r["ind_cf"] / kN, 1),
                                   "F_individual": round(r["F_individual"] / kN, 1), "Ftr_Rd": round(r["F"] / kN, 1),
                                   "alpha_flag": r["alpha_flag"]} for r in rows],
                         "caps_kN": {k: (round(v / kN, 1) if v != INF else "stiffened") for k, v in caps.items()},
                         "d0": d0, "bp": bp, "tp": tp, "gauge": gauge, "a_flange": af, "a_web": aw}
    rep.open("joint rotational stiffness Sj / classification", "compute per EN 1993-1-8 6.3 if frame analysis needs it")
    rep.scope("load reversal (hogging/sagging) - run again with rows measured from the other flange",
              "axial force N_Ed > 5% Npl,Rd of beam (6.2.7.1(2))", "seismic overstrength")
    return rep.done()


# =============================================================== F03 apex / splice end plate pair
def apex_end_plate(rafter, M_Ed, V_Ed, rows_y, d=24, grade="8.8", tp=20, bp=None, gauge=100, ex=40,
                   plate_grade="S275", rafter_grade="S275", a_flange=None, a_web=None, alpha=None,
                   n_shear_rows=1):
    """Two identical end plates bolted together (apex or beam end-plate splice). rows_y measured
    from centre of compression (for apex under gravity: compression at TOP flange, so give rows from
    top flange downward as distances). For haunched apex pass rafter as dict of the haunched depth."""
    b = _sec(rafter)
    bp = bp or b["b"]
    mp, mb = steel(plate_grade, tp), steel(rafter_grade, b["tf"])
    rep = Report("F03 apex / end-plate splice", dict(rafter=rafter, M_Ed=M_Ed, V_Ed=V_Ed, rows_y=rows_y, d=d, tp=tp))
    Ft = C.bolt_tension(d, grade)["Ft_Rd"]
    Ft_eff = min(Ft, C.punching_shear(d, tp, mp["fu"])["Bp_Rd"])
    af = a_flange or math.ceil(C.full_strength_fillet(b["tf"], rafter_grade)["a_req"])
    aw = a_web or math.ceil(C.full_strength_fillet(b["tw"], rafter_grade)["a_req"])
    rows = _endplate_rows(b, rows_y, tp, bp, gauge, ex, mp["fy"], Ft_eff, af, aw, alpha, d, fy_b=mb["fy"])
    for r in rows:
        r["F"] = min(r["ind_ep"], r["ind_bwt"])
    ys = [r["y"] for r in rows]
    below = [i for i, r in enumerate(rows) if not r["ext"]]
    if len(below) >= 2:
        def ep_group(idx):
            if len(idx) < 2:
                return INF
            types = ["first_below_flange" if idx[0] == below[0] else "end"] + ["inner"] * (len(idx) - 2) + ["end"]
            ps = [ys[idx[k]] - ys[idx[k + 1]] for k in range(len(idx) - 1)]
            m = rows[idx[0]]["m"]
            g = C.endplate_group_leff(types, [m] * len(idx), rows[idx[0]]["e"], ps, alpha)
            return min(C.tstub(g["sum_1"], g["sum_2"], tp, mp["fy"], m, rows[idx[0]]["e"], Ft_eff, n_bolts=2 * len(idx))["FT_Rd"],
                       C.beam_web_tension(g["sum_1"], b["tw"], mb["fy"])["Ft_wb_Rd"])
        _group_limit(rows, below, ep_group)
    Fc = C.beam_flange_compression(b["Wply"] * mb["fy"] / GAMMA["M0"], b["h"], b["tf"])["Fc_fb_Rd"]
    tot = 0.0
    for r in rows:
        r["F"] = max(0.0, min(r["F"], Fc - tot)); tot += r["F"]
    Mj = sum(r["F"] * r["y"] for r in rows)
    rep.add("moment resistance (end plates, groups, flange compression)", M_Ed * 1e6, Mj, "EN 1993-1-8 6.2.7", unit="kNm")
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    Fb = C.bolt_bearing(d, grade, tp, mp["fu"], None, 3 * hole_diameter(d), None, gauge)["Fb_Rd"]
    Vrd = 2 * n_shear_rows * min(Fv, Fb) + sum(2 * min(Fb, C.shear_with_tension(Fv, r["F"] / 2, Ft)) for r in rows)
    rep.add("vertical shear bolts", V_Ed * kN, Vrd, "EN 1993-1-8 Tab 3.4")
    rep.r["geometry"] = {"rows": [{"y": r["y"], "Ftr_Rd": round(r["F"] / kN, 1), "mode": r["ep_mode"]} for r in rows],
                         "a_flange": af, "a_web": aw}
    rep.open("load reversal (wind uplift)", "rerun with rows measured from the other flange")
    rep.open("haunch toe / flange compression stability", "check haunch flange and rafter at haunch end")
    return rep.done()


def bolted_lap(N_Ed, V_Ed=0.0, n_rows=2, n_cols=2, p1=70, p2=70, e1=40, e2=40, d=20, grade="8.8",
               t_inner=10, t_outer=8, n_outer=2, plate_grade="S275", width=None, threads_in_shear=True):
    """Generic bolted lap / cover-plate splice in tension (N along rows) with optional transverse V.
    n_outer=2 -> double cover (2 shear planes), 1 -> single lap."""
    rep = Report("lap / cover-plate splice", locals().copy())
    d0 = hole_diameter(d)
    width = width or 2 * e2 + (n_cols - 1) * p2
    n = n_rows * n_cols
    m_in, m_out = steel(plate_grade, t_inner), steel(plate_grade, t_outer)
    Lj = (n_rows - 1) * p1
    bLf = C.long_joint_factor(Lj, d)
    Fv = C.bolt_shear(d, grade, threads_in_shear, n_planes=n_outer, beta_Lf=bLf)["Fv_Rd"]
    F = math.hypot(N_Ed, V_Ed) * kN / n
    rep.add("bolt shear", F, Fv, "EN 1993-1-8 Tab 3.4 + 3.8")
    for nm, t, fu in (("inner plate", t_inner, m_in["fu"]), ("outer plate(s)", t_outer * n_outer, m_out["fu"])):
        Fb = C.bolt_bearing(d, grade, t, fu, e1, p1 if n_rows > 1 else None, e2, p2 if n_cols > 1 else None,
                            single_lap_single_bolt=(n_outer == 1 and n == 1))["Fb_Rd"]
        rep.add(f"bearing {nm}", F, Fb, "EN 1993-1-8 Tab 3.4")
    for nm, t, mm in (("inner plate", t_inner, m_in), ("outer plates", t_outer * n_outer, m_out)):
        tens = C.plate_tension(width * t, (width - n_cols * d0) * t, mm["fy"], mm["fu"])
        rep.add(f"tension {nm}", N_Ed * kN, tens["Nt_Rd"], tens["ref"])
        blk = C.block_tearing(((n_cols - 1) * p2 - (n_cols - 1) * d0) * t,
                              2 * (e1 + (n_rows - 1) * p1 - (n_rows - 0.5) * d0) * t, mm["fy"], mm["fu"])
        rep.add(f"block tearing {nm} (inner block)", N_Ed * kN, blk["Veff_Rd"], blk["ref"])
    sp = C.check_spacing(d, min(t_inner, t_outer), e1=e1, e2=e2, p1=p1 if n_rows > 1 else None, p2=p2 if n_cols > 1 else None)
    rep.rule("spacing Tab 3.3", sp["status"] == "PASS", json.dumps(sp["checks"]), sp["ref"])
    if n_outer == 1:
        rep.r["notes"].append("single lap: eccentricity - washers under head and nut required; one-bolt joints limit bearing 1.5 fu d t")
    rep.r["geometry"] = {"width": width, "bolts_each_side": n, "beta_Lf": round(bLf, 3), "d0": d0,
                         "bolt_length": bolt_length(d, t_inner + n_outer * t_outer)}
    return rep.done()


# =============================================================== F06 pinned base plate
def brace_gusset_slotted(brace, N_Ed, tg=10, gusset_grade="S355", brace_grade="S355", Lw=None, a=None,
                         gap_slot=2.0, d=20, grade="8.8", n_rows=3, p1=70, e1=40, e2=40, n_cols=1, p2=60,
                         gusset_bolted_to="column", compression=True, L_free=150):
    """Tube (CHS 'CHS114.3x5' or RHS 'RHS120x80x5' / dict) slotted onto gusset plate, 4 longitudinal
    fillets (or 2 for CHS both sides of slot -> 4 weld lines). Gusset bolted (n_rows x n_cols) to a
    cleat / host. Slot width = tg + gap_slot (total allowance)."""
    if isinstance(brace, str):
        s = brace.upper()
        if s.startswith("CHS"):
            D, t = map(float, s[3:].split("X"))
            sec = hollow_circ(D, t); kind = "CHS"; x_bar = D / math.pi; width = D
        else:
            h, bb, t = map(float, s[3:].split("X"))
            sec = hollow_rect(h, bb, t); kind = "RHS"; x_bar = (bb * bb + 2 * h * bb) / (4 * (h + bb)); width = bb
    else:
        sec, kind, x_bar, width, t = brace, brace.get("kind", "CHS"), brace["x_bar"], brace["width"], brace["t"]
    mb, mg = steel(brace_grade, t), steel(gusset_grade, tg)
    N = N_Ed * kN
    rep = Report("F01 slotted hollow-section brace to gusset", dict(brace=brace, N_Ed=N_Ed, tg=tg, Lw=Lw))
    fvw = C.fillet_weld_simplified(1, mb["fu"], mb["beta_w"])["fvw_d"]
    a = a or max(3, min(math.floor(0.7 * t * 2) / 2, 8))
    Lw_req = N / (4 * a * fvw) + 2 * a
    Lw = Lw or max(math.ceil(Lw_req / 10) * 10, math.ceil(1.0 * width / 10) * 10)
    rep.add("brace welds (4 lines)", N, 4 * a * (Lw - 2 * a) * fvw, "EN 1993-1-8 4.5.3.3")
    U = C.slotted_tube_shear_lag(Lw, x_bar)["U"]
    Anet = sec["A"] - 2 * (tg + gap_slot) * t
    rep.add("brace net section at slot end (with shear lag U)", N, U * 0.9 * Anet * mb["fu"] / GAMMA["M2"] if U < 1 else 0.9 * Anet * mb["fu"] / GAMMA["M2"],
            "EN 1993-1-1 6.2.3 + AISC D3 shear lag", note=f"U={U}, x_bar={x_bar:.1f}, recommend Lw >= 1.3 D for U~1")
    rep.add("brace weld base metal shear (tube wall, 4 planes)", N, 4 * Lw * t * mb["fy"] / (math.sqrt(3) * GAMMA["M0"]), "EN 1993-1-1 6.2.6")
    # gusset: Whitmore at end of weld
    bw = C.whitmore_width(Lw, width if kind == "RHS" else 0.0)
    rep.add("gusset tension Whitmore section", N, bw * tg * mg["fy"] / GAMMA["M0"], "Whitmore 30 deg (practice)")
    if compression:
        bk = C.compression_plate_buckling(tg, 0.65 * L_free * 2, bw, mg["fy"])
        rep.add("gusset compression buckling (Whitmore strip, K=0.65, Lfree)", N, bk["Nb_Rd"], bk["ref"],
                note="L_free = unbraced gusset length between brace end and host; 2L for sway gusset")
    # bolts gusset -> host
    n = n_rows * n_cols
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    Fb = C.bolt_bearing(d, grade, tg, mg["fu"], e1, p1 if n_rows > 1 else None, e2, p2 if n_cols > 1 else None)["Fb_Rd"]
    rep.add("bolts gusset->host shear/bearing", N / n, min(Fv, Fb), "EN 1993-1-8 Tab 3.4")
    d0 = hole_diameter(d)
    blk = C.block_tearing_rect_group(n_rows, n_cols, p1, p2, e1, e2, d0, tg, mg["fy"], mg["fu"], eccentric=False)
    rep.add("gusset block tearing at bolts", N, blk["Veff_Rd"], blk["ref"])
    _spacing_rule(rep, d, tg, e1=e1, e2=e2, p1=p1 if n_rows > 1 else None, p2=p2 if n_cols > 1 else None)
    rep.open("host and brace geometry/resistance", "actual host section and joint angle, slot/contact, compression member stability, verified design method")
    rep.r["geometry"] = {"slot_width": tg + gap_slot, "slot_length": Lw + 5, "Lw": Lw, "a": a,
                         "slot_end": "drill hole Ø(slot width) at slot end to stop crack; seal cap if exterior",
                         "whitmore_width": round(bw, 1)}
    rep.r["notes"].append("If brace is in compression, check the brace overall buckling with connection eccentricity; "
                          "gusset free edge unbraced length should satisfy L/t <= 0.75 sqrt(E/fy) (practice).")
    return rep.done()


# =============================================================== simple shear in a general bolt/weld group


# =============================================================== F06 pinned column base (2D anchors)
def base_plate_pinned(column, N_Ed, V_Ed=0.0, N_uplift=0.0, V_uplift_case=None, bp=None, hp=None, tp=20,
                      plate_grade="S275", fck=25.0, Ac1_over_Ac0=1.0, anchors=None, anchor_d=20,
                      anchor_grade="5.6", cut_threads=True, grout=30, column_grade="S275", a_weld=None,
                      holes_not_oversized=False):
    """Pinned base: compression N_Ed (+ concurrent shear V_Ed) case and an uplift case N_uplift
    (+ V_uplift_case shear, default V_Ed). anchors: list of (x, y) mm from column centre
    (x along h, y along b); default 4 anchors outside the flanges."""
    c = _sec(column)
    d0a = anchor_d + 6
    ca = max(45, wrench_clearance(anchor_d)["min_axis_to_wall"])
    e_edge = max(1.5 * d0a, 40)
    if anchors is None:
        y = max(c["b"] / 2 - 40, c["tw"] / 2 + c["r"] + 40)
        anchors = [(sx * (c["h"] / 2 + ca), sy * y) for sx in (1, -1) for sy in (1, -1)]
    xs, ysx = [abs(a[0]) for a in anchors], [abs(a[1]) for a in anchors]
    hp = hp or math.ceil((2 * max(max(xs) + e_edge, c["h"] / 2 + 20)) / 10) * 10
    bp = bp or math.ceil((2 * max(max(ysx) + e_edge, c["b"] / 2 + 20)) / 10) * 10
    m = steel(plate_grade, tp)
    mc = steel(column_grade, c["tf"])
    rep = Report("F06 pinned column base", dict(column=column, N_Ed=N_Ed, V_Ed=V_Ed, N_uplift=N_uplift, tp=tp,
                                                anchors=anchors, anchor_d=anchor_d, fck=fck))
    na = len(anchors)
    # geometry checks
    plate = G.rect_plate(bp, hp, -bp / 2, -hp / 2)
    v = G.validate_plate(plate, [(a[1], a[0], d0a) for a in anchors], e_min=1.2 * d0a)
    rep.rule("anchor holes inside plate, edge >= 1.2 d0", v["status"] == "PASS", "; ".join(v["issues"]) or "ok", "geometry / Tab 3.3")
    # Certain clashes with the rectangular web/flange cores of the actual I-section.
    # Root fillets, hardware access and tolerances still require independent geometry.
    def dist_rect(x,y,x1,x2,y1,y2):
        return math.hypot(max(x1-x,0,x-x2),max(y1-y,0,y-y2))
    h,b_,tf,tw=c["h"],c["b"],c["tf"],c["tw"]
    cores=[(-h/2,-h/2+tf,-b_/2,b_/2),(h/2-tf,h/2,-b_/2,b_/2),(-h/2+tf,h/2-tf,-tw/2,tw/2)]
    clash=[i for i,(x,y) in enumerate(anchors) if any(dist_rect(x,y,*r)<d0a/2 for r in cores)]
    rep.rule("anchor opening vs I-section rectangular material cores", not clash, f"clashing anchor indices {clash}; exact fillets/hardware independently verify", "scoped geometry")
    rep.open("actual base hardware and load distribution", "verify anchors, contact, concurrent compression, grout, load transfer and installation")
    # compression
    fj = C.base_plate_bearing(fck, Ac0=1.0, Ac1=Ac1_over_Ac0)
    bear = C.base_plate_axial(c, bp, hp, tp, m["fy"], fj["fjd"])
    rep.add("compression: bearing + plate bending (effective T-areas)", N_Ed * kN, bear["Nj_Rd"], bear["ref"],
            note=f"c={bear['c']} mm, fjd={fj['fjd']:.2f} MPa, plate {bp}x{hp}")
    Ff = C.base_shear_friction(N_Ed * kN)["Ff_Rd"]
    # EN 1993-1-8 6.2.2(7): anchor resistance = min(F1,vb,Rd (3.6.1 shear), F2,vb,Rd (alpha_b)).
    # Anchors may be added to friction ONLY if the base-plate holes are not oversized (here d0 = d+6 is
    # oversized unless the user declares matched holes + washer plates). v3 added anchors unconditionally
    # and used F2 only: corrected (audit A5).
    anc = C.anchor_shear(anchor_d, anchor_grade)["F2vb_Rd"]
    F1vb = C.bolt_shear(anchor_d, anchor_grade, threads_in_shear_plane=cut_threads)["Fv_Rd"]
    Fvb = min(F1vb, anc)
    if holes_not_oversized:
        rep.add("compression case shear: friction 0.2N + n*min(F1,F2)", V_Ed * kN, Ff + na * Fvb, "EN 1993-1-8 6.2.2(6-8)")
    else:
        rep.add("compression case shear: friction 0.2N only (oversized holes - anchors not counted)", V_Ed * kN, Ff, "EN 1993-1-8 6.2.2(6-8)",
                note=f"anchors would add {na*Fvb/1e3:.1f} kN only with holes_not_oversized=True (holes matched, plate washers welded)")
    # uplift
    if N_uplift:
        kt = 0.85 if cut_threads else 1.0
        Ft = kt * C.bolt_tension(anchor_d, anchor_grade)["Ft_Rd"]
        T = N_uplift * kN / na
        rep.add("uplift: anchor steel tension (per anchor)", T, Ft, "EN 1993-1-8 Tab 3.4 (x0.85 cut threads 3.6.1(3))")
        Vup = (V_uplift_case if V_uplift_case is not None else V_Ed) * kN / na
        cs = C.combined_shear_tension(Vup, Fvb, T, Ft)  # no friction in uplift: anchors carry V (after hole slip)
        rep.rule("uplift: anchor shear + tension interaction", cs["status"] == "PASS", f"u={cs['utilisation']}", cs["ref"])
        # base plate T-stub per anchor row (anchors outside flange) or per anchor (inside, from web)
        a = a_weld or 6
        worst = None
        rows_out = sorted({round(ax, 3) for ax, ay in anchors if abs(ax) > c["h"] / 2})
        for ax in rows_out:
            pair = [aa for aa in anchors if round(aa[0], 3) == ax]
            mx = abs(ax) - c["h"] / 2 - 0.8 * a * math.sqrt(2)
            ex_ = hp / 2 - abs(ax)
            w = max(abs(pair[0][1]) * 2, 1) if len(pair) > 1 else bp / 2
            L = C.leff_endplate_extension(mx, ex_, (bp - w) / 2, w, bp)
            Lb = 8 * anchor_d + grout + tp + BOLTS[anchor_d]["t_wsh"] + BOLTS[anchor_d]["m"] / 2
            ts = C.tstub(L["leff_1"], L["leff_2"], tp, m["fy"], mx, ex_, Ft, n_bolts=len(pair),
                         As=BOLTS[anchor_d]["As"], Lb=Lb)
            dem = T * len(pair)
            if worst is None or dem / ts["FT_Rd"] > worst[0]:
                worst = (dem / ts["FT_Rd"], dem, ts, L)
        inside = [aa for aa in anchors if abs(aa[0]) <= c["h"] / 2]
        for ax, ay in inside:
            mw = abs(ay) - c["tw"] / 2 - 0.8 * a * math.sqrt(2)
            ew = bp / 2 - abs(ay)
            L = C.leff_unstiffened_row(mw, ew)
            ts = C.tstub(L["leff_1"], L["leff_2"], tp, m["fy"], mw, ew, Ft, n_bolts=1,
                         As=BOLTS[anchor_d]["As"], Lb=8 * anchor_d + grout + tp)
            if worst is None or T / ts["FT_Rd"] > worst[0]:
                worst = (T / ts["FT_Rd"], T, ts, L)
        if worst:
            rep.add("uplift: base plate T-stub (prying check Lb*)", worst[1], worst[2]["FT_Rd"], "EN 1993-1-8 6.2.6.11 / Tab 6.2",
                    note=f"mode {worst[2]['governing']}, Lb*={worst[2]['Lb_star']}")
            beff = worst[3]["leff_1"]
            rep.add("uplift: column flange/web tension at weld", N_uplift * kN,
                    2 * min(beff, c["b"]) * c["tf"] * mc["fy"] / GAMMA["M0"] + (c["h"] - 2 * c["tf"]) * c["tw"] * mc["fy"] / GAMMA["M0"],
                    "EN 1993-1-8 6.2.6.12 (simplified)")
        fvw = C.fillet_weld_simplified(a, mc["fu"], mc["beta_w"])["fvw_d"]
        Lw = 2 * (2 * c["b"] - c["tw"]) + 2 * (c["h"] - 2 * c["tf"] - 2 * c["r"])
        rep.add("uplift: column-to-plate welds (all round)", N_uplift * kN, fvw * a * Lw, "EN 1993-1-8 4.5.3.3")
    else:
        rep.open("uplift case", "give N_uplift (wind suction on light roofs usually governs anchors)")
    rep.open("concrete: anchorage, breakout, pull-out, pry-out, edge, splitting", "EN 1992-4 / product ETA - outside this skill")
    rep.r["geometry"] = {"plate": f"PL{tp} {bp}x{hp}", "anchors": anchors, "anchor_hole_d0": d0a,
                         "plate_washers": f"PL{max(6, round(0.4*anchor_d))} {anchor_d*3}x{anchor_d*3}, hole d+2, weld on site after levelling",
                         "grout": f"{grout} mm non-shrink", "anchor_length_bolt_length_basis_Lb": 8 * anchor_d + grout + tp}
    return rep.done()


# =============================================================== F13 single angle brace bolted to gusset
def angle_brace(angle_name, N_Ed, n_bolts=2, d=16, grade="8.8", p1=None, e1=None, gauge=None, tg=10,
                angle_grade="S275", gusset_grade="S275", compression=False):
    L = angle(angle_name)
    t, bL = L["t"], L["b"]
    d0 = hole_diameter(d)
    p1 = p1 or math.ceil(2.5 * d0 / 5) * 5
    e1 = e1 or math.ceil(1.5 * d0 / 5) * 5
    gauge = gauge or L["gauge_single"]
    e2 = bL - gauge
    ma, mg = steel(angle_grade, t), steel(gusset_grade, tg)
    N = N_Ed * kN
    rep = Report("F13 single angle brace (one leg bolted)", dict(angle=angle_name, N_Ed=N_Ed, n_bolts=n_bolts, d=d, tg=tg))
    _spacing_rule(rep, d, min(t, tg), e1=e1, e2=e2, p1=p1 if n_bolts > 1 else None)
    rep.rule("gauge clears root radius + washer", gauge >= t + L["r"] + BOLTS[d]["dw_out"] / 2,
             f"gauge={gauge}", "geometry")
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    Fb_a = C.bolt_bearing(d, grade, t, ma["fu"], e1, p1 if n_bolts > 1 else None, e2, None,
                          single_lap_single_bolt=(n_bolts == 1))["Fb_Rd"]
    Fb_g = C.bolt_bearing(d, grade, tg, mg["fu"], e1, p1 if n_bolts > 1 else None, None, None)["Fb_Rd"]
    rep.add("bolts shear/bearing", N / n_bolts, min(Fv, Fb_a, Fb_g), "EN 1993-1-8 Tab 3.4")
    Anet = L["A"] - d0 * t
    ns = C.angle_net_section(n_bolts, Anet, t, d0, e2, p1, ma["fu"])
    rep.add("angle net section (one leg connected)", N, ns["Nu_Rd"], ns["ref"])
    rep.add("angle gross yield", N, L["A"] * ma["fy"] / GAMMA["M0"], "EN 1993-1-1 6.2.3")
    Lc = (n_bolts - 1) * p1
    blk = C.block_tearing(max(e2 - d0 / 2, 0) * t, (e1 + Lc - (n_bolts - 0.5) * d0) * t, ma["fy"], ma["fu"], eccentric=True)
    rep.add("angle block tearing", N, blk["Veff_Rd"], blk["ref"])
    bw = C.whitmore_width(Lc)
    rep.add("gusset Whitmore tension", N, max(bw, d0 * 2) * tg * mg["fy"] / GAMMA["M0"], "Whitmore 30 deg (practice)")
    if compression:
        rep.open("angle buckling with end eccentricity", "EN 1993-1-1 Annex BB.1.2 (effective slenderness for angles)")
    rep.r["geometry"] = {"e1": e1, "p1": p1, "gauge": gauge, "e2": e2, "d0": d0,
                         "bolt_length": bolt_length(d, t + tg)["stock_length"]}
    return rep.done()


# =============================================================== F07 purlin cleat (cold-formed or hot-rolled purlin)
def purlin_cleat(F_normal, F_slope, purlin_t, purlin_fu=390.0, n_bolts=2, d=12, grade="8.8", e1_purlin=30,
                 cleat_t=8, cleat_length=None, cleat_height=150, lever=None, cleat_grade="S275", a_weld=4,
                 rafter_flange_b=150):
    """Cleat (plate/angle leg) welded to rafter top flange, purlin web bolted.
    F_normal: load normal to roof per purlin support (gravity or uplift) kN; F_slope: down-slope kN.
    lever: height from rafter flange to bolt group centroid (default 0.6 cleat_height)."""
    cleat_length = cleat_length or rafter_flange_b
    lever = lever or 0.6 * cleat_height
    mc = steel(cleat_grade, cleat_t)
    rep = Report("F07 purlin cleat", dict(F_normal=F_normal, F_slope=F_slope, purlin_t=purlin_t, d=d, n_bolts=n_bolts, cleat_t=cleat_t))
    R = math.hypot(F_normal, F_slope) * kN
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    if purlin_t < 3:
        tb = C.thin_wall_bearing(d, purlin_t, purlin_fu, e1_purlin)
        rep.add("bearing in thin purlin web (EN 1993-1-3)", R / n_bolts, tb["Fb_Rd"], tb["ref"])
        rep.rule("ductility: Fv,Rd >= 1.2 Fb,Rd (thin wall)", Fv >= 1.2 * tb["Fb_Rd"], f"Fv={Fv/kN:.1f}, 1.2Fb={1.2*tb['Fb_Rd']/kN:.1f} kN", "EN 1993-1-3 8.4")
    else:
        rep.add("bearing in purlin web", R / n_bolts, C.bolt_bearing(d, grade, purlin_t, purlin_fu, e1_purlin, None, None, None)["Fb_Rd"], "EN 1993-1-8 Tab 3.4")
    rep.add("bolt shear", R / n_bolts, Fv, "EN 1993-1-8 Tab 3.4")
    rep.add("bearing in cleat", R / n_bolts, C.bolt_bearing(d, grade, cleat_t, mc["fu"], None, None, None, None)["Fb_Rd"], "EN 1993-1-8 Tab 3.4")
    # cleat bending: down-slope force bends cleat about weak axis (plate t over length)
    M = F_slope * kN * lever
    rep.add("cleat weak-axis bending from down-slope force", M, cleat_length * cleat_t**2 / 4 * mc["fy"] / GAMMA["M0"], "EN 1993-1-1 6.2.5 (plastic)", unit="kNm")
    seg = [((0, 0), (cleat_length, 0)), ((0, cleat_t), (cleat_length, cleat_t))]
    wg = G.weld_group_elastic(seg, Vx=F_slope * kN, N=F_normal * kN, Mx=F_slope * kN * lever)
    fvw = C.fillet_weld_simplified(a_weld, mc["fu"], mc["beta_w"])["fvw_d"]
    rep.add("cleat welds to rafter (2 lines, line method)", wg["f_max_N_per_mm"], fvw * a_weld, "line method + 4.5.3.3", unit="N/mm")
    rep.open("purlin system (laps, sleeves, anti-sag, hole pattern)", "use the purlin manufacturer's tested data")
    return rep.done()


# =============================================================== F11 beam over column cap
def beam_on_cap(beam, column, R_Ed, uplift=0.0, cap_t=15, ss=None, beam_grade="S275", n_bolts=4, d=16, grade="8.8"):
    """Beam bearing on column cap plate (interior support of continuous beam)."""
    b, c = _sec(beam), _sec(column)
    ss = ss or c["h"]
    mb = steel(beam_grade, b["tw"])
    rep = Report("F11 beam on column cap", dict(beam=beam, column=column, R_Ed=R_Ed, cap_t=cap_t, ss=ss))
    hw = b["h"] - 2 * b["tf"]
    wb = C.web_bearing_interior(b["tw"], b["tf"], b["b"], hw, ss + 2 * cap_t, mb["fy"])
    rep.add("beam web patch loading (EN 1993-1-5 6, type a)", R_Ed * kN, wb["F_Rd"], wb["ref"],
            note="if fails: add web stiffener pair over column flanges")
    if uplift:
        Ft = C.bolt_tension(d, grade)["Ft_Rd"]
        rep.add("uplift: bolts in tension", uplift * kN / n_bolts, Ft, "EN 1993-1-8 Tab 3.4")
        rep.open("uplift: flange/cap plate T-stub", "check beam flange & cap as T-stubs (Tab 6.2)")
    rep.open("cap plate footprint / supports", f"proposal only: cap >= {c['h']+30:g} x {c['b']+30:g}; actual geometry, bolt and weld fit not established")
    rep.open("lateral/torsional restraint of beam at support", "provide fly brace / web stiffeners as frame design requires")
    return rep.done()


def bracket(bolts, V_Ed, ecc, d=20, grade="8.8", t_plate=10, fu_plate=430, e1=40, p1=70, e2=40, p2=None):
    """Eccentrically loaded bolted bracket: bolts list of (x,y), load V (kN, -y) at x = ecc from centroid."""
    rep = Report("eccentric bracket", dict(V_Ed=V_Ed, ecc=ecc, n=len(bolts)))
    cx = sum(b[0] for b in bolts) / len(bolts); cy = sum(b[1] for b in bolts) / len(bolts)
    grp = G.bolt_group_elastic(bolts, Vy=-V_Ed * kN, load_point=(cx + ecc, cy))
    Fv = C.bolt_shear(d, grade)["Fv_Rd"]
    Fb = C.bolt_bearing(d, grade, t_plate, fu_plate, e1, p1, e2, p2)["Fb_Rd"]
    rep.add("critical bolt", grp["F_max"], min(Fv, Fb), "elastic group + Tab 3.4")
    rep.r["geometry"] = {"Ip": grp["Ip"], "critical": grp["critical"]}
    rep.open("bracket and supporting-member checks", "real plate and bolt layout, load path, support, welds, access")
    return rep.done()




FAMILIES = {"fin_plate": fin_plate, "flexible_end_plate": flexible_end_plate, "double_angle_cleat": double_angle_cleat,
            "end_plate_moment": end_plate_moment, "apex_end_plate": apex_end_plate, "bolted_lap": bolted_lap,
            "base_plate_pinned": base_plate_pinned, "brace_gusset_slotted": brace_gusset_slotted,
            "angle_brace": angle_brace, "purlin_cleat": purlin_cleat, "beam_on_cap": beam_on_cap, "bracket": bracket}


# Guarded preliminary entrypoints. No approval; defaults are explicit assumptions.
import inspect
import functools
def _blocked(family, reason):
    return {"family":family,"status":"BLOCKED","geometry":{},"checks":[],"notes":[],
            "open":[str(reason)],"max_util":None,"governing":None,"design_approved":False}
def _guard(fn):
    sig=inspect.signature(fn)
    @functools.wraps(fn)
    def call(*a,**kw):
        try:
            ba=sig.bind(*a,**kw)
            supplied=set(ba.arguments)
            ba.apply_defaults()
            for k,v in ba.arguments.items():
                if v is None: continue
                if k in ("anchors","bolts"):
                    if not isinstance(v,(list,tuple)) or not v or len(v)>1000 or any(not isinstance(p,(list,tuple)) or len(p)!=2 or any(isinstance(z,bool) or not isinstance(z,(float,int)) or not math.isfinite(z) for z in p) for p in v) or len(set(map(tuple,v)))!=len(v):
                        return _blocked(fn.__name__,"invalid/duplicate locations: "+k)
                elif k=="rows_y":
                    if not isinstance(v,(list,tuple)) or not v or len(v)>1000 or any(isinstance(z,bool) or not isinstance(z,(float,int)) or not math.isfinite(z) or z<=0 for z in v) or any(x<=y for x,y in zip(v,v[1:])):
                        return _blocked(fn.__name__,"rows_y must be positive descending unique")
                elif k=="gusset_bolted_to" and v not in ("column","beam","cleat"):
                    return _blocked(fn.__name__,"unknown intended host")
                elif k in ("n_outer",):
                    if type(v) is not int or v not in (1,2):return _blocked(fn.__name__,"invalid shear-plane count")
                elif k.startswith("n_"):
                    if type(v) is not int or v>1000 or v<(0 if k=="n_shear_rows" else 1):return _blocked(fn.__name__,"invalid count "+k)
                elif isinstance(v,(int,float)) and not isinstance(v,bool):
                    if not math.isfinite(v):return _blocked(fn.__name__,"nonfinite "+k)
                    # ecc can be signed; legacy applied-force modes use nonnegative magnitudes.
                    if k!="ecc" and v<0:return _blocked(fn.__name__,"negative input/magnitude "+k)
                    if v==0 and k in {"d","anchor_d","tp","tg","t_plate","t_inner","t_outer","cap_t","p1","p2","p_shear","purlin_t","support_t","fck","a","a_weld","a_flange","a_web","Lw","L_free","gauge","bp","hp","e1","e2"}:
                        return _blocked(fn.__name__,"nonpositive dimension "+k)
            r=fn(*a,**kw)
            r["design_approved"]=False
            r["assumed_defaults"]=sorted(set(sig.parameters)-supplied)
            r["status"]="PARTIAL" if r["status"]=="PASS_SCOPE" else r["status"]
            return r
        except (ValueError,TypeError,KeyError,ArithmeticError,AttributeError,IndexError) as ex:
            return _blocked(fn.__name__,type(ex).__name__+": "+str(ex))
    return call
for _name,_func in list(FAMILIES.items()):
    FAMILIES[_name]=_guard(_func)
    globals()[_name]=FAMILIES[_name]


def print_report(r):
    print(f"== {r['family']}  ->  {r['status']}  (max util {r['max_util']}, governing: {r['governing']})")
    print("geometry:", json.dumps(r["geometry"], ensure_ascii=False, default=str))
    for c in r["checks"]:
        if c["util"] is None:
            print(f"  [{c['status']}] {c['name']}: {c.get('note','')}")
        else:
            print(f"  [{c['status']}] {c['name']}: Ed={c['Ed']} Rd={c['Rd']} {c['unit']} u={c['util']}  ({c['ref']}) {c.get('note','')}")
    for n in r.get("notes", []):
        print("  note:", n)
    if r.get("assumed_defaults"): print("  ASSUMED DEFAULTS:", ", ".join(r["assumed_defaults"]))
    for o in r.get("open", []):
        print("  OPEN:", o)


def demo():
    print_report(fin_plate("IPE300", 120, support_t=11, support_grade="S275"))
    print_report(flexible_end_plate("IPE360", 180, support_t=17))
    print_report(double_angle_cleat("IPE400", 220))
    print_report(end_plate_moment("IPE360", "HEB240", 150, 120, rows_y=[402, 293, 223]))
    print_report(apex_end_plate("IPE360", 120, 40, rows_y=[402, 293, 223]))
    print_report(bolted_lap(300, n_rows=3, n_cols=2, t_inner=12, t_outer=8))
    print_report(base_plate_pinned("HEB200", 600, V_Ed=40, N_uplift=120))
    print_report(brace_gusset_slotted("CHS114.3x5", 250, tg=12))
    print_report(angle_brace("L70x7", 120, n_bolts=3))
    print_report(purlin_cleat(12, 4, purlin_t=2.0))
    print_report(beam_on_cap("IPE400", "HEB200", 250))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] != "--demo":
        spec = json.load(open(sys.argv[1], encoding="utf-8"))
        fam = spec.pop("family")
        r = FAMILIES[fam](**spec)
        print_report(r)
        if "--json" in sys.argv:
            print(json.dumps(r, ensure_ascii=False, indent=1, default=str))
    else:
        demo()
