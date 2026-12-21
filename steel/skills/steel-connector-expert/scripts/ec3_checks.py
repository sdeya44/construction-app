"""
ec3_checks.py - component resistances per EN 1993-1-8:2005 (+AC:2009) and EN 1993-1-1.

Units: N, mm, MPa. Every function returns a dict with the resistance, the governing
inputs and a 'ref' clause, so results can be traced in the report.

Israeli practice: ת"י 1225 follows the Eurocode 3 methodology; partial factors and any
national choices are in steel_data.GAMMA - set them to the project's national annex.
These checks are for preliminary / design-stage verification by the responsible engineer.
"""
from __future__ import annotations
import math
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from steel_data import GAMMA, BOLTS, BOLT_GRADES, hole_diameter, steel

SQ3 = math.sqrt(3)


def _r(x, n=1):
    return round(x, n)


# ============================================================ spacing (Table 3.3)
def spacing_limits(d: int, t_min: float, d0: float | None = None, exposed: bool = False,
                   slotted: bool = False) -> dict:
    """Min/max end, edge and pitch distances, EN 1993-1-8 Table 3.3.
    t_min = thinnest outer connected part. Max values: for members not exposed to weather
    the 'exposed' formulas do not apply except pitch for compression buckling (14t, 200)."""
    d0 = d0 or hole_diameter(d)
    out = {
        "d0": d0,
        "e1_min": 1.2 * d0, "e2_min": 1.2 * d0,
        "p1_min": 2.2 * d0, "p2_min": 2.4 * d0,
        "p1_max": min(14 * t_min, 200.0), "p2_max": min(14 * t_min, 200.0),
        "e_max": (4 * t_min + 40) if exposed else None,
        "ref": "EN 1993-1-8 Table 3.3",
        "recommended_practice": {"e1": round(1.5 * d0 + 0.49), "e2": round(1.5 * d0 + 0.49),
                                 "p1": round(3.0 * d0 + 0.49), "p2": round(3.0 * d0 + 0.49),
                                 "note": "values giving near-full bearing (alpha_d~1) - not mandatory"},
    }
    if slotted:
        out["e3_min"] = 1.5 * d0
        out["e4_min"] = 1.5 * d0
    return out


def check_spacing(d, t_min, e1=None, e2=None, p1=None, p2=None, exposed=False, d0=None) -> dict:
    L = spacing_limits(d, t_min, d0=d0, exposed=exposed)
    res, ok = {}, True
    for key, val in (("e1", e1), ("e2", e2), ("p1", p1), ("p2", p2)):
        if val is None:
            continue
        mn = L[f"{key}_min"]
        mx = L.get(f"{key}_max") if key.startswith("p") else L["e_max"]
        passed = val >= mn - 1e-9 and (mx is None or val <= mx + 1e-9)
        ok &= passed
        res[key] = {"value": val, "min": _r(mn), "max": None if mx is None else _r(mx),
                    "status": "PASS" if passed else "FAIL"}
    return {"checks": res, "status": "PASS" if ok else "FAIL", "ref": L["ref"]}


# ============================================================ bolts (Table 3.4)
def bolt_shear(d: int, grade: str, threads_in_shear_plane: bool = True, n_planes: int = 1,
               beta_Lf: float = 1.0, beta_p: float = 1.0) -> dict:
    fub = BOLT_GRADES[grade]["fub"]
    if threads_in_shear_plane:
        A = BOLTS[d]["As"]
        alpha_v = 0.6 if grade in ("4.6", "5.6", "8.8") else 0.5
    else:
        A = math.pi * d * d / 4
        alpha_v = 0.6
    F = alpha_v * fub * A / GAMMA["M2"] * n_planes * beta_Lf * beta_p
    return {"Fv_Rd": F, "alpha_v": alpha_v, "A": _r(A), "n_planes": n_planes,
            "beta_Lf": beta_Lf, "beta_p": beta_p, "ref": "EN 1993-1-8 Table 3.4"}


def bolt_bearing(d: int, grade: str, t: float, fu: float, e1: float | None, p1: float | None,
                 e2: float | None, p2: float | None, d0: float | None = None,
                 hole: str = "normal", position: str = "auto", single_lap_single_bolt=False) -> dict:
    """Bearing per bolt in one ply (EN 1993-1-8:2005 Table 3.4).
    e1/p1 measured in load direction, e2/p2 perpendicular. Pass None if not applicable
    (e.g. p1=None for single row in load direction). position: 'end'|'inner'|'auto' (min of both).
    """
    d0 = d0 or hole_diameter(d)
    fub = BOLT_GRADES[grade]["fub"]
    ad = []
    if e1 is not None:
        ad.append(e1 / (3 * d0))
    if p1 is not None:
        ad.append(p1 / (3 * d0) - 0.25)
    alpha_d = min(ad) if ad else 1.0
    if position == "end" and e1 is not None:
        alpha_d = e1 / (3 * d0)
    if position == "inner" and p1 is not None:
        alpha_d = p1 / (3 * d0) - 0.25
    alpha_b = min(alpha_d, fub / fu, 1.0)
    kk = [2.5]
    if e2 is not None:
        kk.append(2.8 * e2 / d0 - 1.7)
    if p2 is not None:
        kk.append(1.4 * p2 / d0 - 1.7)
    k1 = max(min(kk), 0.0)
    F = k1 * alpha_b * fu * d * t / GAMMA["M2"]
    red = {"normal": 1.0, "oversize": 0.8, "slot_perp": 0.6, "slot_parallel": 1.0}[hole]
    F *= red
    if single_lap_single_bolt:
        F = min(F, 1.5 * fu * d * t / GAMMA["M2"])
    return {"Fb_Rd": F, "k1": _r(k1, 3), "alpha_b": _r(alpha_b, 3), "alpha_d": _r(alpha_d, 3),
            "t": t, "fu": fu, "d0": d0, "hole_factor": red, "ref": "EN 1993-1-8 Table 3.4"}


def bolt_tension(d: int, grade: str, countersunk: bool = False) -> dict:
    fub = BOLT_GRADES[grade]["fub"]
    k2 = 0.63 if countersunk else 0.9
    return {"Ft_Rd": k2 * fub * BOLTS[d]["As"] / GAMMA["M2"], "k2": k2, "ref": "EN 1993-1-8 Table 3.4"}


# dm values used by ArcelorMittal/SCI bolt tables (conservative vs (s+e)/2 of ISO 4014:2011 heads)
_DM_TABLE = {12: 18.5, 16: 23.2, 20: 29.2, 24: 35.0, 30: 45.0}


def _rules_dm() -> dict:
    """dm values from references/rules.json (ISO 4014 minimum s and e: dm=(s_min+e_min)/2)."""
    import json
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "references", "rules.json")
    try:
        with open(p, encoding="utf-8") as fh:
            return {int(k): float(v) for k, v in json.load(fh)["punching"]["dm"]["values"].items()}
    except (OSError, KeyError, ValueError):
        return {}


def punching_shear(d: int, tp: float, fu: float, hv: bool = False) -> dict:
    """Bp,Rd = 0.6 pi dm tp fu / gM2 (Table 3.4). dm = mean of across-points and across-flats of head or nut, whichever
    is smaller. Two sources disagree by up to 7% (audit A7): nominal (s+e)/2 capped by the ArcelorMittal table, and
    ISO 4014 minimum dimensions in rules.json. The SMALLEST of all available values is used (conservative); the nut
    (ISO 4032) dimension was not read from the standard, so the value stays 'assumed conservative'."""
    if d not in BOLTS:
        raise ValueError(f"bolt M{d} not in table")
    if not (tp > 0 and fu > 0):
        raise ValueError("tp and fu must be > 0")
    b = BOLTS[d]
    s = b["s_hv"] if (hv and b["s_hv"]) else b["s"]
    cands = [(s + b["e"]) / 2]
    if d in _DM_TABLE:
        cands.append(_DM_TABLE[d])
    if d in _rules_dm():
        cands.append(_rules_dm()[d])
    dm = min(cands)
    return {"Bp_Rd": 0.6 * math.pi * dm * tp * fu / GAMMA["M2"], "dm": _r(dm), "dm_candidates": [round(c, 2) for c in cands], "ref": "EN 1993-1-8 Tab 3.4"}


def combined_shear_tension(Fv_Ed, Fv_Rd, Ft_Ed, Ft_Rd) -> dict:
    u = Fv_Ed / Fv_Rd + Ft_Ed / (1.4 * Ft_Rd)
    return {"utilisation": _r(u, 3), "also_Ft": _r(Ft_Ed / Ft_Rd, 3),
            "status": "PASS" if u <= 1.0 and Ft_Ed <= Ft_Rd else "FAIL", "ref": "EN 1993-1-8 Table 3.4"}


def slip_resistance(d: int, grade: str, mu: float, n_surfaces: int = 1, hole: str = "normal",
                    Ft_Ed: float = 0.0, sls: bool = False) -> dict:
    """EN 1993-1-8 3.9. mu: class A 0.5, B 0.4, C 0.3, D 0.2. grade 8.8/10.9 preloaded only."""
    ks = {"normal": 1.0, "oversize": 0.85, "short_slot_perp": 0.85, "long_slot_perp": 0.7,
          "short_slot_par": 0.76, "long_slot_par": 0.63}[hole]
    Fp = 0.7 * BOLT_GRADES[grade]["fub"] * BOLTS[d]["As"]
    g = GAMMA["M3_ser"] if sls else GAMMA["M3"]
    F = ks * n_surfaces * mu * (Fp - 0.8 * Ft_Ed) / g
    return {"Fs_Rd": F, "Fp_C": _r(Fp), "ks": ks, "mu": mu, "ref": "EN 1993-1-8 3.9.1-3.9.2"}


def long_joint_factor(Lj: float, d: float) -> float:
    """beta_Lf, EN 1993-1-8 3.8 (Lj = distance between centres of end fasteners)."""
    if Lj <= 15 * d:
        return 1.0
    return max(0.75, min(1.0, 1 - (Lj - 15 * d) / (200 * d)))


def packing_factor(tp: float, d: float) -> float:
    """beta_p for packing > d/3 (EN 1993-1-8 3.6.1(12))."""
    return 1.0 if tp <= d / 3 else min(1.0, 9 * d / (8 * d + 3 * tp))


# ============================================================ welds (4.5)
def fillet_weld_simplified(a: float, fu: float, beta_w: float, L: float | None = None) -> dict:
    """Simplified method 4.5.3.3: Fw,Rd per mm = fvw,d * a."""
    fvw = fu / SQ3 / (beta_w * GAMMA["M2"])
    out = {"fvw_d": _r(fvw), "Fw_Rd_per_mm": fvw * a, "a": a, "ref": "EN 1993-1-8 4.5.3.3"}
    if L is not None:
        Leff = L - 2 * a  # unless continued full length round corners
        out["L_eff"] = Leff
        out["Fw_Rd"] = fvw * a * Leff
        out["length_ok"] = Leff >= max(30, 6 * a)
    return out


def fillet_weld_directional(sigma_perp, tau_perp, tau_par, fu, beta_w) -> dict:
    """Directional method 4.5.3.2 - stresses on the throat plane (MPa)."""
    vm = math.sqrt(sigma_perp**2 + 3 * (tau_perp**2 + tau_par**2))
    lim1 = fu / (beta_w * GAMMA["M2"])
    lim2 = 0.9 * fu / GAMMA["M2"]
    u = max(vm / lim1, abs(sigma_perp) / lim2)
    return {"vm": _r(vm), "limit": _r(lim1), "sigma_limit": _r(lim2), "utilisation": _r(u, 3),
            "status": "PASS" if u <= 1 else "FAIL", "ref": "EN 1993-1-8 4.5.3.2"}


def fillet_transverse_force_per_mm(a, fu, beta_w, theta_deg=90.0) -> dict:
    """Resistance per mm for a fillet loaded in the plane at angle theta to the weld axis
    (90 = transverse). Uses directional method: K = sqrt(3/(1+2cos^2... )) -> 1.225 at 90 deg."""
    th = math.radians(theta_deg)
    # force F per mm at angle theta: transverse comp Ft=F sin th, longitudinal Fl=F cos th
    # throat at 45 deg: sigma=tau_perp=Ft/(a*sqrt2), tau_par=Fl/a
    # vm = sqrt( (Ft/a)^2*(1/2+3/2) + 3 (Fl/a)^2 ) = (F/a) sqrt(2 sin^2 + 3 cos^2)
    k = math.sqrt(2 * math.sin(th) ** 2 + 3 * math.cos(th) ** 2)
    F = a * fu / (beta_w * GAMMA["M2"]) / k
    return {"Fw_Rd_per_mm": F, "K_vs_simplified": _r(math.sqrt(3) / k, 3), "ref": "EN 1993-1-8 4.5.3.2"}


def full_strength_fillet(t: float, grade: str, double_sided: bool = True) -> dict:
    """Throat a so that transverse double fillet matches plate yield fy*t/gM0 (directional)."""
    m = steel(grade, t)
    F = m["fy"] * t / GAMMA["M0"]
    per = F / 2 if double_sided else F
    a = per * m["beta_w"] * GAMMA["M2"] * math.sqrt(2) / m["fu"]
    return {"a_req": _r(a, 2), "ratio_a_t": _r(a / t, 3), "leg_z": _r(a * math.sqrt(2), 1),
            "basis": "transverse fillet(s), directional method", "ref": "EN 1993-1-8 4.5.3.2"}


def min_fillet_practical(t_thicker: float) -> dict:
    """EC3 minimum throat 3 mm. Practical minimum by thicker part to avoid cracking
    (AISC 360 Table J2.4 converted to throat; use as workmanship guidance only)."""
    leg = 3 if t_thicker <= 6 else (5 if t_thicker <= 13 else (6 if t_thicker <= 19 else 8))
    return {"a_min_EC3": 3.0, "leg_min_practice": leg, "a_min_practice": _r(max(3.0, leg / math.sqrt(2)), 1),
            "a_max_practice": "<= 0.7 * t_thinner", "ref": "EN 1993-1-8 4.5.2(2); AISC J2.4 practice"}


def butt_weld_full_pen(t, grade) -> dict:
    m = steel(grade, t)
    return {"note": "Full penetration butt weld = strength of weaker part joined (4.7.1); requires "
                    "matching electrode and qualified WPS/NDT", "fy": m["fy"], "ref": "EN 1993-1-8 4.7.1"}


# ============================================================ plates / members
def plate_tension(A_gross, A_net, fy, fu) -> dict:
    Npl = A_gross * fy / GAMMA["M0"]
    Nu = 0.9 * A_net * fu / GAMMA["M2"]
    return {"Npl_Rd": Npl, "Nu_Rd": Nu, "Nt_Rd": min(Npl, Nu), "ref": "EN 1993-1-1 6.2.3"}


def plate_shear_gross(h, t, fy, fin_plate_factor=False) -> dict:
    """Gross shear yield. fin_plate_factor applies 1.27 (SCI P358) for bending interaction."""
    f = 1.27 if fin_plate_factor else 1.0
    return {"V_Rd": h * t * fy / (SQ3 * GAMMA["M0"] * f), "ref": "EN 1993-1-1 6.2.6 (SCI P358 1.27 if flagged)"}


def plate_shear_net(h, t, n_holes, d0, fu) -> dict:
    Anv = (h - n_holes * d0) * t
    return {"V_Rd": Anv * fu / (SQ3 * GAMMA["M2"]), "Anv": Anv, "ref": "EN 1993-1-8 / SCI P358"}


def block_tearing(Ant: float, Anv: float, fy: float, fu: float, eccentric: bool = False) -> dict:
    """EN 1993-1-8:2005 3.10.2 (2)/(3). Ant net tension area, Anv net shear area."""
    k = 0.5 if eccentric else 1.0
    V = k * fu * Ant / GAMMA["M2"] + fy * Anv / (SQ3 * GAMMA["M0"])
    return {"Veff_Rd": V, "Ant": _r(Ant), "Anv": _r(Anv), "eccentric": eccentric,
            "ref": "EN 1993-1-8 3.10.2"}


def block_tearing_rect_group(n1, n2, p1, p2, e1, e2, d0, t, fy, fu, eccentric=True,
                             tension_edge="e2") -> dict:
    """Shear block for n1 rows (along load) x n2 columns. Shear plane runs from end e1
    along the bolt line; tension plane across the columns to edge e2."""
    Lv = e1 + (n1 - 1) * p1 - (n1 - 0.5) * d0
    Lt = e2 + (n2 - 1) * p2 - (n2 - 0.5) * d0
    return block_tearing(Lt * t, Lv * t, fy, fu, eccentric)


def angle_net_section(n_bolts_in_line, A_net, t, d0, e2, p1, fu) -> dict:
    """Angles connected by one leg, EN 1993-1-8 3.10.3."""
    if n_bolts_in_line == 1:
        N = 2.0 * (e2 - 0.5 * d0) * t * fu / GAMMA["M2"]
        return {"Nu_Rd": N, "ref": "EN 1993-1-8 3.10.3 (3.11)"}
    if n_bolts_in_line == 2:
        b = 0.4 if p1 <= 2.5 * d0 else (0.7 if p1 >= 5 * d0 else 0.4 + 0.3 * (p1 - 2.5 * d0) / (2.5 * d0))
    else:
        b = 0.5 if p1 <= 2.5 * d0 else (0.7 if p1 >= 5 * d0 else 0.5 + 0.2 * (p1 - 2.5 * d0) / (2.5 * d0))
    return {"Nu_Rd": b * A_net * fu / GAMMA["M2"], "beta": _r(b, 3), "ref": "EN 1993-1-8 3.10.3 Table 3.8"}


def plate_bending_elastic(t, h, fy) -> dict:
    W = t * h * h / 6
    return {"M_Rd": W * fy / GAMMA["M0"], "Wel": W, "ref": "EN 1993-1-1 6.2.5 (elastic)"}


def plate_bending_plastic(t, h, fy) -> dict:
    W = t * h * h / 4
    return {"M_Rd": W * fy / GAMMA["M0"], "Wpl": W, "ref": "EN 1993-1-1 6.2.5"}


def plate_lateral_torsional_fin(tp, hp, z, fy) -> dict:
    """SCI P358 fin plate LTB check simplification: long fin plate if z > tp/0.15.
    Short plate: Mrd = Wel fy. Long plate requires LTB per EN 1993-1-1 6.3.2 - flagged."""
    long_plate = z > tp / 0.15
    return {"long_plate": long_plate, "limit_z": _r(tp / 0.15),
            "action": "check LTB of plate (EN 1993-1-1 6.3.2)" if long_plate else "elastic bending sufficient",
            "ref": "SCI P358"}


def compression_plate_buckling(t, L_eff, b, fy, curve="c") -> dict:
    """Buckling of a plate strip in compression (e.g. gusset Whitmore section) - EN 1993-1-1 6.3.1."""
    A = b * t
    i = t / math.sqrt(12)
    lam1 = 93.9 * math.sqrt(235 / fy)
    lam = (L_eff / i) / lam1
    a = {"a0": 0.13, "a": 0.21, "b": 0.34, "c": 0.49, "d": 0.76}[curve]
    phi = 0.5 * (1 + a * (lam - 0.2) + lam * lam)
    chi = min(1.0, 1 / (phi + math.sqrt(max(phi * phi - lam * lam, 0))))
    return {"Nb_Rd": chi * A * fy / GAMMA["M1"], "lambda_bar": _r(lam, 3), "chi": _r(chi, 3),
            "ref": "EN 1993-1-1 6.3.1"}


def whitmore_width(L_conn: float, w_first_row: float = 0.0, angle_deg: float = 30.0) -> float:
    """Effective width spreading at 30 deg from first fastener/weld start to the last."""
    return w_first_row + 2 * L_conn * math.tan(math.radians(angle_deg))


# ============================================================ T-stub (6.2.4)
def tstub(leff_1: float, leff_2: float, tf: float, fy: float, m: float, e: float,
          Ft_Rd: float, n_bolts: int = 2, prying_possible: bool = True,
          backing_plate_t: float = 0.0, As: float | None = None, Lb: float | None = None) -> dict:
    """Equivalent T-stub in tension, EN 1993-1-8 Table 6.2 (method 1, no washers).
    leff_1 = min(cp, nc) for mode 1; leff_2 = nc for mode 2. Ft_Rd = per bolt.
    If As and Lb (bolt elongation length) given, prying check Lb* is made."""
    Mpl1 = 0.25 * leff_1 * tf * tf * fy / GAMMA["M0"]
    Mpl2 = 0.25 * leff_2 * tf * tf * fy / GAMMA["M0"]
    n = min(e, 1.25 * m)
    sumFt = n_bolts * Ft_Rd
    no_prying = False
    if As is not None and Lb is not None:
        Lb_star = 8.8 * m**3 * As * (n_bolts / 2) / (leff_1 * tf**3)  # nb = bolt rows (2 bolts/row), Table 6.2
        no_prying = Lb > Lb_star
    else:
        Lb_star = None
    if prying_possible and not no_prying:
        Mbp = 0.25 * leff_1 * backing_plate_t**2 * fy / GAMMA["M0"] if backing_plate_t else 0
        F1 = (4 * Mpl1 + 2 * Mbp) / m
        F2 = (2 * Mpl2 + n * sumFt) / (m + n)
        F3 = sumFt
        modes = {"mode1": F1, "mode2": F2, "mode3": F3}
    else:
        F12 = 2 * Mpl1 / m
        modes = {"mode1-2": F12, "mode3": sumFt}
    gov = min(modes, key=modes.get)
    return {"FT_Rd": modes[gov], "governing": gov, "modes": {k: _r(v / 1e3, 1) for k, v in modes.items()},
            "units_modes": "kN", "m": m, "n": _r(n, 1), "Lb_star": None if Lb_star is None else _r(Lb_star),
            "ref": "EN 1993-1-8 6.2.4 Table 6.2"}


def leff_unstiffened_row(m: float, e: float, p: float | None = None, position: str = "individual") -> dict:
    """Effective lengths for an unstiffened column flange / end plate bolt row away from
    stiffeners (Table 6.4/6.6). individual row: cp=2*pi*m, nc=4m+1.25e.
    As part of group (inner row): cp=2p, nc=p. End row of group: cp=pi*m+p, nc=2m+0.625e+0.5p."""
    if position == "individual":
        cp, nc = 2 * math.pi * m, 4 * m + 1.25 * e
    elif position == "inner_group":
        cp, nc = 2 * p, p
    elif position == "end_group":
        cp, nc = math.pi * m + p, 2 * m + 0.625 * e + 0.5 * p
    else:
        raise ValueError(position)
    return {"leff_cp": cp, "leff_nc": nc, "leff_1": min(cp, nc), "leff_2": nc, "ref": "EN 1993-1-8 Table 6.4/6.6"}


def leff_endplate_extension(mx: float, ex: float, e: float, w: float, bp: float) -> dict:
    """Bolt row in extended part of end plate (Table 6.6)."""
    cp = min(2 * math.pi * mx, math.pi * mx + w, math.pi * mx + 2 * e)
    nc = min(4 * mx + 1.25 * ex, e + 2 * mx + 0.625 * ex, 0.5 * bp, 0.5 * w + 2 * mx + 0.625 * ex)
    return {"leff_cp": cp, "leff_nc": nc, "leff_1": min(cp, nc), "leff_2": nc, "ref": "EN 1993-1-8 Table 6.6"}


def leff_row_adjacent_flange(m: float, m2: float, e: float, alpha: float | None = None) -> dict:
    """First row below beam tension flange (or next to a stiffener). alpha from Fig. 6.11
    (range 4.45..8). If alpha unknown, 4.45 is used (conservative lower bound) and flagged."""
    flagged = alpha is None
    a = 4.45 if alpha is None else alpha
    cp = 2 * math.pi * m
    nc = a * m
    return {"leff_cp": cp, "leff_nc": nc, "leff_1": min(cp, nc), "leff_2": nc, "alpha": a,
            "alpha_flag": "conservative alpha=4.45 used - read Fig 6.11 with lambda1/lambda2" if flagged else "",
            "ref": "EN 1993-1-8 Table 6.6 / Fig 6.11"}


# ============================================================ column web components (6.2.6)
def omega_table_6_3(beta: float, beff: float, twc: float, Avc: float) -> float:
    """Reduction factor omega, EN 1993-1-8 Table 6.3 (interaction with panel shear).
    omega1 = 1/sqrt(1+1.3 (beff twc/Avc)^2); omega2 = 1/sqrt(1+5.2 (beff twc/Avc)^2).
    beta<=0.5: 1; 0.5<beta<1: w1+2(1-beta)(1-w1); beta=1: w1; 1<beta<2: w1+(beta-1)(w2-w1); beta=2: w2.
    (v3 used w1 for the whole range beta>0.5: conservative for 0.5<beta<1, UNSAFE in tension for beta>1.)"""
    if not (0.0 <= beta <= 2.0):
        raise ValueError("beta must be in [0, 2] (EN 1993-1-8 5.3(7)/Table 5.4)")
    x = (beff * twc / Avc) ** 2
    w1 = 1 / math.sqrt(1 + 1.3 * x)
    w2 = 1 / math.sqrt(1 + 5.2 * x)
    if beta <= 0.5:
        return 1.0
    if beta < 1:
        return w1 + 2 * (1 - beta) * (1 - w1)
    if beta == 1:
        return w1
    return w1 + (beta - 1) * (w2 - w1)


def column_web_shear(Avc, fy) -> dict:
    return {"Vwp_Rd": 0.9 * fy * Avc / (SQ3 * GAMMA["M0"]), "ref": "EN 1993-1-8 6.2.6.1"}


def column_web_compression(col: dict, tfb: float, ap: float, tp: float, fy: float,
                           beta: float = 1.0, sigma_com: float = 0.0) -> dict:
    """Unstiffened column web in transverse compression (bolted end plate), 6.2.6.2."""
    sp = 2 * tp  # >= tp, up to 2tp when dispersion through plate possible
    beff = tfb + 2 * math.sqrt(2) * ap + 5 * (col["tf"] + col["r"]) + sp
    twc = col["tw"]
    Avc = col["Avz"]
    w = omega_table_6_3(beta, beff, twc, Avc)
    kwc = 1.0 if sigma_com <= 0.7 * fy else 1.7 - sigma_com / fy
    dwc = col["h"] - 2 * (col["tf"] + col["r"])
    lam_p = 0.932 * math.sqrt(beff * dwc * fy / (210000 * twc * twc))
    rho = 1.0 if lam_p <= 0.72 else (lam_p - 0.2) / lam_p**2
    F = min(w * kwc * beff * twc * fy / GAMMA["M0"], w * kwc * rho * beff * twc * fy / GAMMA["M1"])
    return {"Fc_wc_Rd": F, "beff": _r(beff), "omega": _r(w, 3), "rho": _r(rho, 3), "lambda_p": _r(lam_p, 3),
            "ref": "EN 1993-1-8 6.2.6.2"}


def column_web_tension(col: dict, beff: float, fy: float, beta: float = 1.0) -> dict:
    twc, Avc = col["tw"], col["Avz"]
    w = omega_table_6_3(beta, beff, twc, Avc)
    return {"Ft_wc_Rd": w * beff * twc * fy / GAMMA["M0"], "ref": "EN 1993-1-8 6.2.6.3"}


def beam_flange_compression(Mc_Rd: float, h: float, tfb: float) -> dict:
    return {"Fc_fb_Rd": Mc_Rd / (h - tfb), "ref": "EN 1993-1-8 6.2.6.7"}


def beam_web_tension(beff, twb, fy) -> dict:
    return {"Ft_wb_Rd": beff * twb * fy / GAMMA["M0"], "ref": "EN 1993-1-8 6.2.6.8"}


# ============================================================ hollow sections (ch. 7)
def rhs_longitudinal_plate(b0, t0, fy0, t1, h1, n=0.0) -> dict:
    """Longitudinal plate on an RHS face, chord face failure, EN 1993-1-8 Table 7.13 (read from page image):
    N1,Rd = kn fy0 t0^2 (2 h1/b0 + 4 sqrt(1 - t1/b0)) / gM5,  validity t1/b0 <= 0.2, 0.5<=beta<=1 N/A here,
    b0/t0 <= 30. kn = 1.3(1-n) <= 1 for chord compression n>0, 1.0 for n<=0 (n = chord stress ratio).
    (v3 divided by (1-t1/b0), a factor that is NOT in the standard: up to +25% unsafe.)"""
    if t1 / b0 > 0.2 + 1e-12:
        raise ValueError("Table 7.13 longitudinal plate: t1/b0 must be <= 0.2")
    if b0 / t0 > 30:
        raise ValueError("Table 7.13: b0/t0 must be <= 30")
    kn = 1.0 if n <= 0 else min(1.0, 1.3 * (1 - n))
    N = kn * fy0 * t0 * t0 * (2 * h1 / b0 + 4 * math.sqrt(1 - t1 / b0)) / GAMMA["M5"]
    return {"N1_Rd": N, "kn": _r(kn, 3), "t1_b0": _r(t1 / b0, 3), "ref": "EN 1993-1-8 Table 7.13 (longitudinal plate, chord face failure)"}


def chs_longitudinal_plate(d0, t0, fy0, h1, kp=1.0) -> dict:
    """Longitudinal plate on CHS (Table 7.2): N1,Rd = 5 kp fy0 t0^2 (1+0.25 eta), eta=h1/d0."""
    eta = h1 / d0
    return {"N1_Rd": 5 * kp * fy0 * t0 * t0 * (1 + 0.25 * eta) / GAMMA["M5"], "eta": _r(eta, 3),
            "ref": "EN 1993-1-8 Table 7.2"}


def slotted_tube_shear_lag(L_weld: float, x_bar: float) -> dict:
    """Shear lag for slotted HSS with gusset (AISC 360 Table D3.1 case 5/6 approach,
    used because EC3 is silent): U = 1 - x_bar/L. Recommend L >= 1.3*D for CHS (U=1)."""
    U = max(0.0, 1 - x_bar / L_weld)
    return {"U": _r(U, 3), "ref": "AISC 360 D3 (practice - EC3 has no explicit rule)"}


# ============================================================ base plates (6.2.5, 6.2.8)
def base_plate_bearing(fck, Ac0=None, Ac1=None, beta_j=2 / 3, alpha_cc=1.0) -> dict:
    """fjd = beta_j * alpha * fcd, alpha = sqrt(Ac1/Ac0) <= 3 (EN 1992 6.7). Conservative alpha=1."""
    fcd = alpha_cc * fck / GAMMA["c"]
    a = 1.0 if not (Ac0 and Ac1) else min(3.0, math.sqrt(Ac1 / Ac0))
    return {"fjd": beta_j * a * fcd, "alpha": _r(a, 3), "fcd": _r(fcd, 2), "ref": "EN 1993-1-8 6.2.5"}


def base_plate_c(tp, fy, fjd) -> float:
    """Additional bearing width c = t sqrt(fy / (3 fjd gM0))."""
    return tp * math.sqrt(fy / (3 * fjd * GAMMA["M0"]))


def base_plate_axial(col: dict, bp: float, hp: float, tp: float, fy_p: float, fjd: float) -> dict:
    """Concentric axial compression on I-column base plate - effective T/H area method."""
    c = base_plate_c(tp, fy_p, fjd)
    h, b, tw, tf = col["h"], col["b"], col["tw"], col["tf"]
    # effective areas, limited by the plate edges (outstand beyond flange <= (hp-h)/2, (bp-b)/2)
    out_h = max((hp - h) / 2, 0.0)
    out_b = max((bp - b) / 2, 0.0)
    bfl = b + 2 * min(c, out_b)
    hi = (h - 2 * tf) / 2  # half clear depth between flanges
    overlap = c >= hi
    if overlap:
        # flange zones meet: one rectangle (b_eff x h_eff)
        Aeff = bfl * (h + 2 * min(c, out_h))
        Afl = Aw = None
    else:
        Afl = bfl * (tf + c + min(c, out_h))
        hweb = max(h - 2 * tf - 2 * c, 0)
        Aw = hweb * (tw + 2 * c)
        Aeff = 2 * Afl + Aw
    N = Aeff * fjd
    return {"Nj_Rd": N, "c": _r(c, 1), "Aeff": _r(Aeff), "overlap": overlap,
            "limited_by_plate": c > out_h or c > out_b,
            "note": "c limited by plate outstand where plate is small", "ref": "EN 1993-1-8 6.2.8.2"}


def tp_required_for_c(c_req, fy, fjd) -> float:
    return c_req / math.sqrt(fy / (3 * fjd * GAMMA["M0"]))


def base_shear_friction(Nc_Ed, Cf=0.20) -> dict:
    return {"Ff_Rd": Cf * Nc_Ed, "ref": "EN 1993-1-8 6.2.2(6)"}


def anchor_shear(d, grade, fub=None) -> dict:
    """Anchor bolt shear Fvb,Rd = alpha_b fub As / gM2, alpha_b = 0.44 - 0.0003 fyb (6.2.2(7))."""
    g = BOLT_GRADES[grade]
    if not (235 <= g["fyb"] <= 640):
        raise ValueError("alpha_b = 0.44-0.0003 fyb is valid for 235 <= fyb <= 640 MPa (EN 1993-1-8 6.2.2(7)); grade %s has fyb=%s" % (grade, g["fyb"]))
    ab = 0.44 - 0.0003 * g["fyb"]
    return {"F2vb_Rd": ab * g["fub"] * BOLTS[d]["As"] / GAMMA["M2"], "alpha_b": _r(ab, 3),
            "note": "concrete edge/pryout per EN 1992-4 NOT included", "ref": "EN 1993-1-8 6.2.2(7)"}


if __name__ == "__main__":
    print(bolt_shear(20, "8.8"))
    print(bolt_bearing(20, "8.8", 10, 430, 40, 70, 40, None))
    print(full_strength_fillet(10, "S275"))


# ============================================================ v2 additions
def shear_with_tension(Fv_Rd: float, Ft_Ed: float, Ft_Rd: float) -> float:
    """Shear left in a bolt that also carries tension: Fv <= Fv,Rd (1 - Ft,Ed/(1.4 Ft,Rd))."""
    return max(0.0, Fv_Rd * (1 - Ft_Ed / (1.4 * Ft_Rd)))


def bearing_2024_background(d, t, fu, fub, e1=None, p1=None, d0=None, steel_grade="S275") -> dict:
    """COMPARISON ONLY - bearing per the 2nd-generation approach as published in the background
    paper to prEN 1993-1-8:2021 (Moze et al., JCSR 187, 2021): Fb = km ab d t fu / gM2,
    ab = min(e1/d0, p1/d0 - 0.5, 3, bolt/plate cap), km = 0.9 for S460+ else 1.0; no e2/p2 term.
    The bolt-strength cap and deformation-limit factor of the FINAL EN 1993-1-8:2024 text must be
    taken from the standard - this function omits them, so never use it as the governing check.
    SI 1225-1.8 (2023) predates EN 1993-1-8:2024 -> use bolt_bearing() (2005 rules) by default."""
    d0 = d0 or hole_diameter(d)
    ab = [3.0]
    if e1 is not None:
        ab.append(e1 / d0)
    if p1 is not None:
        ab.append(p1 / d0 - 0.5)
    km = 0.9 if steel_grade.upper() in ("S460", "S500", "S550", "S620", "S690", "S700") else 1.0
    a = min(ab)
    return {"Fb_Rd_compare": km * a * d * t * fu / GAMMA["M2"], "alpha_b": _r(a, 3), "km": km,
            "status": "COMPARISON ONLY - verify against EN 1993-1-8:2024 text",
            "ref": "Moze, Yang, Veljkovic, JCSR 187 (2021) 106985 - background to prEN 1993-1-8"}


def thin_wall_bearing(d, t, fu, e1, d0=None) -> dict:
    """Cold-formed sheet/purlin bearing, EN 1993-1-3 Table 8.4 (0.75 <= t < 3 mm):
    Fb,Rd = 2.5 ab kt fu d t / gM2, ab = min(1, e1/(3d)), kt = (0.8t+1.5)/2.5 for t<=1.25 else 1.0.
    Also requires Fv,Rd >= 1.2 Fb,Rd (or 1.2 x net-section) for ductility."""
    ab = min(1.0, e1 / (3 * d))
    kt = (0.8 * t + 1.5) / 2.5 if t <= 1.25 else 1.0
    return {"Fb_Rd": 2.5 * ab * kt * fu * d * t / GAMMA["M2"], "alpha_b": _r(ab, 3), "kt": _r(kt, 3),
            "limits": "e1>=1.0d0, e2>=1.5d0, p1>=3d0, p2>=3d0; t>=3 mm -> use EN 1993-1-8",
            "ref": "EN 1993-1-3 8.4 Table 8.4 (verify edition)"}


def endplate_group_leff(row_types, m_list, e, p_list, alpha=None):
    """Effective lengths for a GROUP of consecutive bolt rows (EN 1993-1-8 Table 6.6, end plate,
    rows below the tension flange; Table 6.4 same pattern for column flange when alpha=None and
    first row type is 'end').
    row_types: per row 'first_below_flange' | 'inner' | 'end' (last row of group).
    p_list: pitch to the next row in the group (len = n-1). Returns sum cp, sum nc for the group."""
    n = len(row_types)
    cp = nc = 0.0
    for i, (tp_, m) in enumerate(zip(row_types, m_list)):
        if n == 1:
            raise ValueError("group needs >= 2 rows")
        p_above = p_list[i - 1] if i > 0 else None
        p_below = p_list[i] if i < n - 1 else None
        if i == 0 or i == n - 1:
            p = p_below if i == 0 else p_above
            if tp_ == "first_below_flange":
                a = 4.45 if alpha is None else alpha
                cp += math.pi * m + p
                nc += 0.5 * p + a * m - (2 * m + 0.625 * e)
            else:  # end row of a group
                cp += math.pi * m + p
                nc += 2 * m + 0.625 * e + 0.5 * p
        else:  # inner row: p = (p_above + p_below)/2
            p = 0.5 * (p_above + p_below)
            cp += 2 * p
            nc += p
    return {"sum_cp": cp, "sum_nc": nc, "sum_1": min(cp, nc), "sum_2": nc}


def web_bearing_interior(tw, tf, bf, hw, ss, fyw, fyf=None, E=210000.0) -> dict:
    """Patch loading resistance, load applied through flange away from member end
    (EN 1993-1-5 6.1-6.5, type (a), kF = 6). ss = stiff bearing length."""
    fyf = fyf or fyw
    kF = 6.0
    Fcr = 0.9 * kF * E * tw**3 / hw
    m1 = fyf * bf / (fyw * tw)
    ly = ss + 2 * tf * (1 + math.sqrt(m1))
    lamF = math.sqrt(ly * tw * fyw / Fcr)
    if lamF > 0.5:
        m2 = 0.02 * (hw / tf) ** 2
        ly = ss + 2 * tf * (1 + math.sqrt(m1 + m2))
        lamF = math.sqrt(ly * tw * fyw / Fcr)
    chi = min(1.0, 0.5 / lamF)
    return {"F_Rd": chi * ly * tw * fyw / GAMMA["M1"], "ly": _r(ly), "chiF": _r(chi, 3), "lambdaF": _r(lamF, 3),
            "ref": "EN 1993-1-5 6.2-6.5 (type a)"}


def column_web_doubler(V_wp_Ed, col, fy, fy_s=None) -> dict:
    """Supplementary web plate thickness so that Vwp,Rd >= demand (EN 1993-1-8 6.2.6.1(6)):
    Avc increases by bs*twc; ts >= twc required; bs >= column web straight depth practice."""
    fy_s = fy_s or fy
    Vwp = 0.9 * fy * col["Avz"] / (SQ3 * GAMMA["M0"])
    if V_wp_Ed <= Vwp:
        return {"needed": False, "Vwp_Rd": Vwp}
    dA = (V_wp_Ed - Vwp) * SQ3 * GAMMA["M0"] / (0.9 * fy)
    bs = col["h"] - 2 * (col["tf"] + col["r"])
    ts = max(col["tw"], math.ceil(dA / bs))
    return {"needed": True, "Vwp_Rd": Vwp, "bs": _r(bs), "ts_min": ts,
            "note": "only one doubler counts for Avc increase (6.2.6.1(7)); weld per 6.2.6.1(9-13)",
            "ref": "EN 1993-1-8 6.2.6.1"}


def rotation_capacity_tp(d, grade, fy_plate) -> dict:
    """EN 1993-1-8 6.4.2(2): plastic rotation capacity if end plate / column flange
    t <= 0.36 d sqrt(fub/fy) (bolts not governing)."""
    fub = BOLT_GRADES[grade]["fub"]
    return {"t_max": _r(0.36 * d * math.sqrt(fub / fy_plate), 1), "ref": "EN 1993-1-8 6.4.2(2)"}


# ---------------------------------------------------------------------------------------------------------------------------------
# Input guards (audit A17), same rules as calc.py: nothing silently accepts NaN/inf/None/bool/zero/negative values.
from calc import guard as _guard
punching_shear = _guard(punching_shear, d='bolt_d', tp='pos', fu='pos')
packing_factor = _guard(packing_factor, tp='nonneg', d='pos')
plate_shear_gross = _guard(plate_shear_gross, h='pos', t='pos', fy='pos')
plate_bending_elastic = _guard(plate_bending_elastic, t='pos', h='pos', fy='pos')
plate_bending_plastic = _guard(plate_bending_plastic, t='pos', h='pos', fy='pos')
base_plate_bearing = _guard(base_plate_bearing, fck=('range', 12.0, 90.0), Ac0='optpos', Ac1='optpos')
thin_wall_bearing = _guard(thin_wall_bearing, d='pos', t='pos', fu='pos', e1='pos')
