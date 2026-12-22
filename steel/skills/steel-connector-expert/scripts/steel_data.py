"""
steel_data.py - material, bolt-hardware and section data for steel connection design.

Units: mm, N, MPa (N/mm2), kg/m. Section areas/inertias in mm2/mm4.

Data sources (nominal values, verify against the supplier's current catalogue before
fabrication): EN 10025-2 (plates/sections), EN 10219-2 (cold-formed hollow sections),
EN 10365 / Euronorm 19-57 (IPE/HE dims), ISO 4014/4017/4032/7089, EN 14399-4 (HV sets),
EN 1993-1-8 Table 3.1 (bolt grades), EN 1090-2 Table 11 (hole clearances).

Section properties (A, Iy, Iz, Wel, Wpl, mass) are COMPUTED from the stored geometric
dimensions (h, b, tw, tf, r ...) rather than memorised, so a single dimension table is
the only data that has to be trusted. Root radii are included in A, I and Wpl.
"""
from __future__ import annotations
import math

STEEL_DENSITY = 7850e-9  # kg/mm3

# ---------------------------------------------------------------- materials
# EN 10025-2 hot-rolled; fy/fu by nominal thickness band (t<=40, 40<t<=80)
STEEL_GRADES = {
    "S235": {"fy": (235, 215), "fu": (360, 360), "beta_w": 0.80},
    "S275": {"fy": (275, 255), "fu": (430, 410), "beta_w": 0.85},
    "S355": {"fy": (355, 335), "fu": (490, 470), "beta_w": 0.90},
    "S420": {"fy": (420, 390), "fu": (520, 520), "beta_w": 1.00},
    "S460": {"fy": (460, 430), "fu": (540, 540), "beta_w": 1.00},
}


def steel(grade: str, t: float = 16.0) -> dict:
    """Return fy, fu, beta_w for a grade at element thickness t (mm)."""
    if not isinstance(grade, str) or grade.upper() not in STEEL_GRADES:
        raise ValueError(f"steel grade {grade!r} is not one of {sorted(STEEL_GRADES)}")
    if isinstance(t, bool) or not isinstance(t, (int, float)) or not (t == t) or t in (float('inf'), float('-inf')) or t <= 0:
        raise ValueError(f"thickness {t!r} must be a finite number > 0")
    g = STEEL_GRADES[grade.upper()]
    i = 0 if t <= 40 else 1
    if t > 80:
        raise ValueError("t > 80 mm: take fy/fu from EN 10025 directly")
    return {"grade": grade.upper(), "fy": g["fy"][i], "fu": g["fu"][i], "beta_w": g["beta_w"], "t": t}


# EN 1993-1-8 Table 3.1
BOLT_GRADES = {
    "4.6": {"fyb": 240, "fub": 400},
    "4.8": {"fyb": 320, "fub": 400},
    "5.6": {"fyb": 300, "fub": 500},
    "5.8": {"fyb": 400, "fub": 500},
    "6.8": {"fyb": 480, "fub": 600},
    "8.8": {"fyb": 640, "fub": 800},
    "10.9": {"fyb": 900, "fub": 1000},
}

# Partial factors - EN 1993-1-8 recommended values. ת"י 1225 / national annex may differ:
# change here if the project's NA requires it.
GAMMA = {"M0": 1.00, "M1": 1.00, "M2": 1.25, "M3": 1.25, "M3_ser": 1.10, "M5": 1.00, "M7": 1.10, "c": 1.50}

# ---------------------------------------------------------------- bolts
# d: nominal, P: thread pitch, As: tensile stress area,
# s: across-flats ISO 4014/4017 (s_hv: EN 14399-4 HV), e: across corners (ISO),
# k: head height, m: nut height ISO 4032 (m_hv: EN 14399-4), washer ISO 7089 (dw outer, tw thick)
BOLTS = {
    12: dict(P=1.75, As=84.3, s=18, s_hv=22, e=20.0, k=7.5, m=10.8, m_hv=10, dw_out=24, t_wsh=2.5),
    14: dict(P=2.0, As=115, s=21, s_hv=None, e=23.4, k=8.8, m=12.8, m_hv=None, dw_out=28, t_wsh=2.5),
    16: dict(P=2.0, As=157, s=24, s_hv=27, e=26.8, k=10, m=14.8, m_hv=13, dw_out=30, t_wsh=3.0),
    20: dict(P=2.5, As=245, s=30, s_hv=32, e=33.5, k=12.5, m=18.0, m_hv=16, dw_out=37, t_wsh=3.0),
    22: dict(P=2.5, As=303, s=34, s_hv=36, e=37.7, k=14, m=19.4, m_hv=18, dw_out=39, t_wsh=3.0),
    24: dict(P=3.0, As=353, s=36, s_hv=41, e=39.6, k=15, m=21.5, m_hv=20, dw_out=44, t_wsh=4.0),
    27: dict(P=3.0, As=459, s=41, s_hv=46, e=45.2, k=17, m=23.8, m_hv=22, dw_out=50, t_wsh=4.0),
    30: dict(P=3.5, As=561, s=46, s_hv=50, e=50.9, k=18.7, m=25.6, m_hv=24, dw_out=56, t_wsh=4.0),
    36: dict(P=4.0, As=817, s=55, s_hv=60, e=60.8, k=22.5, m=31.0, m_hv=29, dw_out=66, t_wsh=5.0),
}

# Standard bolt lengths commonly stocked (ISO 4014/4017), mm
BOLT_LENGTHS = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 110, 120,
                130, 140, 150, 160, 170, 180, 190, 200, 220, 240, 260, 280, 300]


def hole_diameter(d: int, kind: str = "normal") -> float:
    """EN 1090-2 Table 11 nominal clearances. kind: normal | oversize."""
    if kind == "normal":
        c = 1 if d <= 14 else (2 if d <= 24 else 3)
    elif kind == "oversize":
        c = 3 if d <= 12 else (4 if d <= 22 else (6 if d == 24 else 8))
    else:
        raise ValueError(kind)
    return d + c


def slot_length(d: int, kind: str = "short") -> float:
    """Slot length (width = normal hole). short: EN 1090-2 Table 11; long: 1.5 d over hole."""
    d0 = hole_diameter(d)
    if kind == "short":
        c = 4 if d <= 14 else (6 if d <= 22 else (8 if d == 24 else 10))
        return d + c
    if kind == "long":
        return d0 + 1.5 * d
    raise ValueError(kind)


def bolt_length(d: int, grip: float, washers: int = 1, hv: bool = False, extra: float = 0.0) -> dict:
    """Required bolt length = grip + washers + nut + protrusion (>= 2 thread pitches)
    rounded up to the next stock length. Head washer counts in `washers` if used.
    """
    b = BOLTS[d]
    m = b["m_hv"] if (hv and b["m_hv"]) else b["m"]
    req = grip + washers * b["t_wsh"] + m + 2 * b["P"] + extra
    stock = next((L for L in BOLT_LENGTHS if L >= req), None)
    return {"grip": grip, "required": round(req, 1), "stock_length": stock,
            "note": "verify thread length so no thread in shear plane if shank assumed"}


def wrench_clearance(d: int, hv: bool = False) -> dict:
    """Rule-of-thumb clearances (PRELIMINARY - verify with tool/site data):
    min distance bolt axis -> adjacent obstruction for socket ~ 0.5*socket_OD + 3,
    socket_OD ~ 1.45*s + 6. Hand ring spanner swing needs ~ 2*s free arc.
    """
    s = BOLTS[d]["s_hv"] if (hv and BOLTS[d]["s_hv"]) else BOLTS[d]["s"]
    socket_od = 1.45 * s + 6
    return {"s": s, "socket_OD_est": round(socket_od, 1),
            "min_axis_to_wall": round(0.5 * socket_od + 3, 1),
            "min_axis_to_wall_washer": round(0.5 * BOLTS[d]["dw_out"] + 2, 1),
            "status": "PRELIMINARY rule of thumb"}


# ---------------------------------------------------------------- I sections (h, b, tw, tf, r)
IPE = {
    80: (80, 46, 3.8, 5.2, 5), 100: (100, 55, 4.1, 5.7, 7), 120: (120, 64, 4.4, 6.3, 7),
    140: (140, 73, 4.7, 6.9, 7), 160: (160, 82, 5.0, 7.4, 9), 180: (180, 91, 5.3, 8.0, 9),
    200: (200, 100, 5.6, 8.5, 12), 220: (220, 110, 5.9, 9.2, 12), 240: (240, 120, 6.2, 9.8, 15),
    270: (270, 135, 6.6, 10.2, 15), 300: (300, 150, 7.1, 10.7, 15), 330: (330, 160, 7.5, 11.5, 18),
    360: (360, 170, 8.0, 12.7, 18), 400: (400, 180, 8.6, 13.5, 21), 450: (450, 190, 9.4, 14.6, 21),
    500: (500, 200, 10.2, 16.0, 21), 550: (550, 210, 11.1, 17.2, 24), 600: (600, 220, 12.0, 19.0, 24),
}
HEA = {
    100: (96, 100, 5.0, 8.0, 12), 120: (114, 120, 5.0, 8.0, 12), 140: (133, 140, 5.5, 8.5, 12),
    160: (152, 160, 6.0, 9.0, 15), 180: (171, 180, 6.0, 9.5, 15), 200: (190, 200, 6.5, 10.0, 18),
    220: (210, 220, 7.0, 11.0, 18), 240: (230, 240, 7.5, 12.0, 21), 260: (250, 260, 7.5, 12.5, 24),
    280: (270, 280, 8.0, 13.0, 24), 300: (290, 300, 8.5, 14.0, 27), 320: (310, 300, 9.0, 15.5, 27),
    340: (330, 300, 9.5, 16.5, 27), 360: (350, 300, 10.0, 17.5, 27), 400: (390, 300, 11.0, 19.0, 27),
    450: (440, 300, 11.5, 21.0, 27), 500: (490, 300, 12.0, 23.0, 27), 550: (540, 300, 12.5, 24.0, 27),
    600: (590, 300, 13.0, 25.0, 27),
}
HEB = {
    100: (100, 100, 6.0, 10.0, 12), 120: (120, 120, 6.5, 11.0, 12), 140: (140, 140, 7.0, 12.0, 12),
    160: (160, 160, 8.0, 13.0, 15), 180: (180, 180, 8.5, 14.0, 15), 200: (200, 200, 9.0, 15.0, 18),
    220: (220, 220, 9.5, 16.0, 18), 240: (240, 240, 10.0, 17.0, 21), 260: (260, 260, 10.0, 17.5, 24),
    280: (280, 280, 10.5, 18.0, 24), 300: (300, 300, 11.0, 19.0, 27), 320: (320, 300, 11.5, 20.5, 27),
    340: (340, 300, 12.0, 21.5, 27), 360: (360, 300, 12.5, 22.5, 27), 400: (400, 300, 13.5, 24.0, 27),
    450: (450, 300, 14.0, 26.0, 27), 500: (500, 300, 14.5, 28.0, 27), 550: (550, 300, 15.0, 29.0, 27),
    600: (600, 300, 15.5, 30.0, 27),
}
# Reference masses kg/m (catalogue) used only by self_test() to validate the dimension table
_REF_MASS = {
    ("IPE", 200): 22.4, ("IPE", 300): 42.2, ("IPE", 400): 66.3, ("IPE", 600): 122.4,
    ("HEA", 200): 42.3, ("HEA", 300): 88.3, ("HEA", 500): 155.1,
    ("HEB", 200): 61.3, ("HEB", 300): 117.0, ("HEB", 500): 187.3,
}

# UPN (tapered flanges; tf = mean). Values: h, b, tw, tf, r, A_catalogue[mm2], mass
UPN = {
    80: (80, 45, 6.0, 8.0, 8.0, 1100, 8.64), 100: (100, 50, 6.0, 8.5, 8.5, 1350, 10.6),
    120: (120, 55, 7.0, 9.0, 9.0, 1700, 13.4), 140: (140, 60, 7.0, 10.0, 10.0, 2040, 16.0),
    160: (160, 65, 7.5, 10.5, 10.5, 2400, 18.8), 180: (180, 70, 8.0, 11.0, 11.0, 2800, 22.0),
    200: (200, 75, 8.5, 11.5, 11.5, 3220, 25.3), 220: (220, 80, 9.0, 12.5, 12.5, 3740, 29.4),
    240: (240, 85, 9.5, 13.0, 13.0, 4230, 33.2), 260: (260, 90, 10.0, 14.0, 14.0, 4830, 37.9),
    280: (280, 95, 10.0, 15.0, 15.0, 5330, 41.8), 300: (300, 100, 10.0, 16.0, 16.0, 5880, 46.2),
}

# Equal angles: (b, t, r1)
ANGLES = {
    "L40x4": (40, 4, 6), "L45x5": (45, 5, 7), "L50x5": (50, 5, 7), "L50x6": (50, 6, 7),
    "L60x6": (60, 6, 8), "L65x7": (65, 7, 9), "L70x7": (70, 7, 9), "L75x8": (75, 8, 9),
    "L80x8": (80, 8, 10), "L90x9": (90, 9, 11), "L100x10": (100, 10, 12), "L120x10": (120, 10, 13),
    "L120x12": (120, 12, 13), "L150x12": (150, 12, 16), "L150x15": (150, 15, 16), "L200x20": (200, 20, 18),
}


def i_section(family: str, size: int) -> dict:
    """Geometric and computed properties of an IPE/HEA/HEB section (strong axis y-y)."""
    tbl = {"IPE": IPE, "HEA": HEA, "HEB": HEB}[family.upper()]
    h, b, tw, tf, r = tbl[size]
    return i_props(h, b, tw, tf, r, name=f"{family.upper()}{size}")


def i_props(h, b, tw, tf, r, name="I") -> dict:
    hw = h - 2 * tf
    # four root fillets: area each (1 - pi/4) r^2, centroid at distance r*(10-3pi)/(12-3pi) from corner
    af = (1 - math.pi / 4) * r * r
    cf = r * (10 - 3 * math.pi) / (12 - 3 * math.pi)
    A = 2 * b * tf + hw * tw + 4 * af
    yf = hw / 2 - cf  # fillet centroid from neutral axis (y-y)
    Iy = (b * h**3 - (b - tw) * hw**3) / 12 + 4 * af * yf**2
    Iz = 2 * tf * b**3 / 12 + hw * tw**3 / 12 + 4 * af * (tw / 2 + cf) ** 2
    Wply = b * tf * (h - tf) + tw * hw**2 / 4 + 4 * af * yf
    Wplz = 2 * tf * b**2 / 4 + hw * tw**2 / 4 + 4 * af * (tw / 2 + cf)
    Avz = max(A - 2 * b * tf + (tw + 2 * r) * tf, hw * tw)  # EN 1993-1-1 6.2.6(3)a, eta=1
    d_web = h - 2 * tf - 2 * r  # straight web depth
    return dict(name=name, h=h, b=b, tw=tw, tf=tf, r=r, A=A, Iy=Iy, Iz=Iz,
                Wely=Iy / (h / 2), Welz=Iz / (b / 2), Wply=Wply, Wplz=Wplz, Avz=Avz,
                d_web=d_web, mass=A * STEEL_DENSITY * 1000)


def hollow_rect(h: float, b: float, t: float) -> dict:
    """EN 10219-2 cold-formed RHS/SHS with nominal outer corner radius
    ro = 2t (t<=6), 2.5t (6<t<=10), 3t (t>10)."""
    ro = 2 * t if t <= 6 else (2.5 * t if t <= 10 else 3 * t)
    ri = ro - t
    A = 2 * t * (h + b - 2 * t) - (4 - math.pi) * (ro**2 - ri**2)
    # inertia: outer rect minus inner rect, corrected approximately for corners (thin-wall exact enough)
    def rect_I(H, B, R):
        # rounded rectangle about axis parallel to B
        Ir = B * H**3 / 12
        ac = (1 - math.pi / 4) * R * R
        c = R * (10 - 3 * math.pi) / (12 - 3 * math.pi)
        yc = H / 2 - c
        return Ir - 4 * ac * yc**2, B * H - 4 * ac
    Io, _ = rect_I(h, b, ro)
    Ii, _ = rect_I(h - 2 * t, b - 2 * t, ri)
    Iy = Io - Ii
    Ioz, _ = rect_I(b, h, ro)
    Iiz, _ = rect_I(b - 2 * t, h - 2 * t, ri)
    Iz = Ioz - Iiz
    flat_h = h - 2 * ro
    flat_b = b - 2 * ro
    return dict(name=f"{'SHS' if h == b else 'RHS'}{h:g}x{b:g}x{t:g}", h=h, b=b, t=t, ro=ro, ri=ri,
                A=A, Iy=Iy, Iz=Iz, Wely=Iy / (h / 2), Welz=Iz / (b / 2),
                flat_h=flat_h, flat_b=flat_b, mass=A * STEEL_DENSITY * 1000,
                inner_h=h - 2 * t, inner_b=b - 2 * t)


def hollow_circ(D: float, t: float) -> dict:
    A = math.pi / 4 * (D**2 - (D - 2 * t) ** 2)
    I = math.pi / 64 * (D**4 - (D - 2 * t) ** 4)
    return dict(name=f"CHS{D:g}x{t:g}", D=D, t=t, A=A, I=I, Wel=I / (D / 2),
                Wpl=(D**3 - (D - 2 * t) ** 3) / 6, mass=A * STEEL_DENSITY * 1000)


def angle(name: str) -> dict:
    b, t, r = ANGLES[name]
    A = t * (2 * b - t) + (1 - math.pi / 4) * r * r
    return dict(name=name, b=b, t=t, r=r, A=A, mass=A * STEEL_DENSITY * 1000,
                gauge_single=round(0.55 * b), note="gauge_single is a practical estimate; confirm")


def flange_gauge_limits(sec: dict, d: int, e2_min: float | None = None) -> dict:
    """Feasible bolt gauge (cross-centres) range in an I-section flange.
    w_min: clear web + root radius by washer radius + 2 mm (geometric).
    w_max: b - 2*e2_min (EC3 e2 >= 1.2 d0 unless stricter project value).
    """
    d0 = hole_diameter(d)
    e2 = e2_min if e2_min is not None else 1.2 * d0
    w_min = sec["tw"] + 2 * sec["r"] + 2 * (BOLTS[d]["dw_out"] / 2 + 2)
    w_max = sec["b"] - 2 * e2
    return {"d": d, "d0": d0, "w_min": round(w_min, 1), "w_max": round(w_max, 1),
            "feasible": w_min <= w_max, "basis": "geometry + EC3 e2=1.2d0 (preliminary)"}


def self_test() -> list[str]:
    msgs = []
    for (fam, size), ref in _REF_MASS.items():
        m = i_section(fam, size)["mass"]
        err = abs(m - ref) / ref
        msgs.append(f"{fam}{size}: computed {m:.1f} kg/m vs catalogue {ref} ({err*100:.1f}%)")
        assert err < 0.02, msgs[-1]
    s = hollow_rect(100, 100, 5)
    assert abs(s["mass"] - 14.4) / 14.4 < 0.03, s["mass"]  # EN10219 SHS100x5 ~14.4 kg/m
    msgs.append(f"SHS100x5 computed {s['mass']:.2f} kg/m (catalogue ~14.4)")
    c = hollow_circ(114.3, 5)
    assert abs(c["mass"] - 13.5) < 0.2
    msgs.append(f"CHS114.3x5 computed {c['mass']:.2f} kg/m (catalogue 13.5)")
    for d in BOLTS:
        assert hole_diameter(d) > d
    return msgs


if __name__ == "__main__":
    for m in self_test():
        print(m)
    p = i_section("IPE", 300)
    print({k: round(v, 1) if isinstance(v, float) else v for k, v in p.items()})
