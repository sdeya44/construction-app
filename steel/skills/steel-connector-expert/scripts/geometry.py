"""
geometry.py - neutral connection geometry operators (from the 056 knowledge package,
sections A-B of 02_EXPERT_CORE_RULES and 13_MANDATORY_VALIDATION_GATE) plus bolt-group
and weld-group force distribution.

Pure python (no numpy needed). Vectors are tuples (x, y, z) or (x, y).
"""
from __future__ import annotations
import math

EPS = 1e-9


# ------------------------------------------------------------ vector helpers
def add(a, b): return tuple(x + y for x, y in zip(a, b))
def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def mul(a, s): return tuple(x * s for x in a)
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def norm(a): return math.sqrt(dot(a, a))


def unit(a):
    n = norm(a)
    if n < EPS:
        raise ValueError("zero-length vector")
    return mul(a, 1 / n)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


# ------------------------------------------------------------ frames and planes
def joint_frame(u, n_ref, origin=(0, 0, 0)):
    """e1 = member axis u; e2 = n_ref projected normal to u; e3 = e1 x e2.
    Raises if n_ref is (nearly) parallel to u - choose another declared reference."""
    e1 = unit(u)
    proj = sub(n_ref, mul(e1, dot(n_ref, e1)))
    if norm(proj) < 1e-6:
        raise ValueError("reference vector parallel to member axis: declare another reference")
    e2 = unit(proj)
    e3 = cross(e1, e2)
    return {"O": origin, "e1": e1, "e2": e2, "e3": e3}


def to_world(frame, x, y, z):
    return add(frame["O"], add(mul(frame["e1"], x), add(mul(frame["e2"], y), mul(frame["e3"], z))))


def to_local(frame, P):
    d = sub(P, frame["O"])
    return (dot(d, frame["e1"]), dot(d, frame["e2"]), dot(d, frame["e3"]))


def signed_distance(P, Q, n):
    return dot(unit(n), sub(P, Q))


def line_plane(P0, u, Q, n):
    """Intersection of line P0 + s u with plane through Q normal n.
    Returns (s, point) or ('parallel'|'coincident', None)."""
    den = dot(n, u)
    if abs(den) < EPS:
        return ("coincident" if abs(dot(n, sub(Q, P0))) < EPS else "parallel"), None
    s = dot(n, sub(Q, P0)) / den
    return s, add(P0, mul(u, s))


def signed_angle(a, b, n):
    """Signed angle a->b about axis n (radians), atan2(n.(a x b), a.b)."""
    return math.atan2(dot(n, cross(a, b)), dot(a, b))


def mitre_normal(u1, u2, interior=True):
    """Bisector cut-plane normal for two member axes pointing AWAY from the joint."""
    a, b = unit(u1), unit(u2)
    if norm(add(a, b)) < 1e-6 or norm(sub(a, b)) < 1e-6:
        raise ValueError("axes parallel/opposite - mitre undefined")
    return unit(sub(a, b)) if interior else unit(add(a, b))


def point_segment_distance(p, A, B):
    AB = sub(B, A)
    L2 = dot(AB, AB)
    t = 0.0 if L2 < EPS else max(0.0, min(1.0, dot(sub(p, A), AB) / L2))
    C = add(A, mul(AB, t))
    return norm(sub(p, C)), t


def plane_rank(rows, tol=1e-9):
    """Solvability of planes n_i . r = d_i : returns 'UNIQUE', 'UNDERDETERMINED' or 'BLOCKED'."""
    def rank(M):
        M = [list(r) for r in M]
        rk, cols = 0, len(M[0]) if M else 0
        for c in range(cols):
            piv = max(range(rk, len(M)), key=lambda i: abs(M[i][c]), default=None)
            if piv is None or abs(M[piv][c]) < tol:
                continue
            M[rk], M[piv] = M[piv], M[rk]
            for i in range(len(M)):
                if i != rk:
                    f = M[i][c] / M[rk][c]
                    M[i] = [x - f * y for x, y in zip(M[i], M[rk])]
            rk += 1
        return rk
    A = [r[:3] for r in rows]
    Ab = [r[:4] for r in rows]
    ra, rab = rank(A), rank(Ab)
    if ra < rab:
        return "BLOCKED"
    return "UNIQUE" if ra == 3 else "UNDERDETERMINED"


# ------------------------------------------------------------ 2D plate contours
def polygon_area(pts):
    return 0.5 * sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1]
                     for i in range(len(pts)))


def _seg_intersect(p1, p2, p3, p4):
    def orient(a, b, c):
        v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        return 0 if abs(v) < EPS else (1 if v > 0 else -1)
    o1, o2, o3, o4 = orient(p1, p2, p3), orient(p1, p2, p4), orient(p3, p4, p1), orient(p3, p4, p2)
    return o1 != o2 and o3 != o4


def point_in_polygon(p, pts):
    x, y, inside = p[0], p[1], False
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        if (a[1] > y) != (b[1] > y):
            xi = a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
            if x < xi:
                inside = not inside
    return inside


def min_edge_distance(p, pts):
    return min(point_segment_distance(p, pts[i], pts[(i + 1) % len(pts)])[0] for i in range(len(pts)))


def interior_angles(pts):
    """Interior angle at each vertex (deg) for CCW polygon."""
    out = []
    n = len(pts)
    ccw = polygon_area(pts) > 0
    for i in range(n):
        a, b, c = pts[i - 1], pts[i], pts[(i + 1) % n]
        v1, v2 = sub(a, b), sub(c, b)
        ang = math.degrees(math.atan2(v1[0] * v2[1] - v1[1] * v2[0], dot(v1, v2)))
        ang = ang % 360
        out.append(ang if not ccw else 360 - ang if ang > 0 else ang)
    return out


def validate_plate(pts, holes, e_min=None):
    """pts: outline vertices (x,y). holes: list of (x, y, d0).
    Checks positive area, no self-intersection, holes inside, hole-centre edge distance and
    clear ligament between holes. e_min: required centre->edge distance (approved value)."""
    issues = []
    A = polygon_area(pts)
    if abs(A) < EPS:
        issues.append("zero area")
    n = len(pts)
    for i in range(n):
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            if _seg_intersect(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n]):
                issues.append(f"self-intersection edges {i},{j}")
    hole_rep = []
    for k, (x, y, d0) in enumerate(holes):
        inside = point_in_polygon((x, y), pts)
        e = min_edge_distance((x, y), pts)
        ok = inside and e - d0 / 2 > 0 and (e_min is None or e >= e_min - 1e-9)
        hole_rep.append({"hole": k, "centre_edge": round(e, 2), "clear_edge": round(e - d0 / 2, 2),
                         "status": "PASS" if ok else "FAIL"})
        if not ok:
            issues.append(f"hole {k} edge distance {e:.1f} (req {e_min})")
    for i in range(len(holes)):
        for j in range(i + 1, len(holes)):
            dx = holes[i][0] - holes[j][0]
            dy = holes[i][1] - holes[j][1]
            lig = math.hypot(dx, dy) - (holes[i][2] + holes[j][2]) / 2
            if lig <= 0:
                issues.append(f"holes {i},{j} overlap")
    return {"area": round(abs(A), 1), "holes": hole_rep, "issues": issues,
            "status": "PASS" if not issues else "FAIL"}


def rect_plate(w, h, x0=0.0, y0=0.0):
    return [(x0, y0), (x0 + w, y0), (x0 + w, y0 + h), (x0, y0 + h)]


# ------------------------------------------------------------ bolt groups
def bolt_grid(n_rows, n_cols, p1, p2, x0=0.0, y0=0.0):
    """Rows along y (pitch p1), columns along x (gauge p2). Returns list of (x, y)."""
    return [(x0 + j * p2, y0 + i * p1) for i in range(n_rows) for j in range(n_cols)]


def bolt_circle(n, R, phi0_deg=0.0, centre=(0.0, 0.0)):
    return [(centre[0] + R * math.cos(math.radians(phi0_deg) + 2 * math.pi * i / n),
             centre[1] + R * math.sin(math.radians(phi0_deg) + 2 * math.pi * i / n)) for i in range(n)]


def bolt_group_elastic(bolts, Vx=0.0, Vy=0.0, M=0.0, load_point=None):
    """Elastic (instantaneous-centre-free) distribution of in-plane forces on a bolt group.
    Vx, Vy act at load_point (default centroid); M additional moment (N.mm, CCW +).
    Returns per-bolt force and the maximum resultant."""
    n = len(bolts)
    cx = sum(b[0] for b in bolts) / n
    cy = sum(b[1] for b in bolts) / n
    if load_point is not None:
        ex, ey = load_point[0] - cx, load_point[1] - cy
        M = M + Vy * ex - Vx * ey
    Ip = sum((b[0] - cx) ** 2 + (b[1] - cy) ** 2 for b in bolts)
    out = []
    for b in bolts:
        dx, dy = b[0] - cx, b[1] - cy
        fx = Vx / n - (M * dy / Ip if Ip > EPS else 0)
        fy = Vy / n + (M * dx / Ip if Ip > EPS else 0)
        out.append({"x": b[0], "y": b[1], "Fx": fx, "Fy": fy, "F": math.hypot(fx, fy)})
    fmax = max(out, key=lambda r: r["F"])
    return {"centroid": (round(cx, 2), round(cy, 2)), "Ip": round(Ip, 1), "M_total": round(M, 1),
            "bolts": out, "F_max": fmax["F"], "critical": (fmax["x"], fmax["y"]),
            "method": "elastic vector analysis"}


def bolt_group_tension_moment(rows_y, n_per_row, M, N=0.0, neutral_axis_y=None):
    """Bolt tensions from moment about compression point (end-plate style, plastic-free
    simplification): F_i = M * y_i / sum(n y^2) measured from rotation point (default lowest
    compression line y=0). N tension (+) shared equally."""
    ys = [y - (neutral_axis_y or 0.0) for y in rows_y]
    s = sum(n_per_row * y * y for y in ys if y > 0)
    res = [{"y": y, "F_bolt": (M * y / s if y > 0 else 0) + N / (n_per_row * len(rows_y))} for y in ys]
    return {"rows": res, "F_max": max(r["F_bolt"] for r in res), "method": "linear, rotation about compression line"}


# ------------------------------------------------------------ weld groups (line method)
def weld_group_elastic(segments, Vx=0.0, Vy=0.0, N=0.0, M=0.0, Mx=0.0, My=0.0, load_point=None):
    """Welds treated as lines of unit throat. segments: list of ((x1,y1),(x2,y2)).
    In-plane: Vx, Vy at load_point and torsion M. Out-of-plane: N (normal), bending Mx (about x),
    My (about y). Returns max resultant force per unit length (N/mm) at segment ends.
    Divide by throat a to get stress; compare with fvw,d (simplified) - conservative."""
    Ls = [norm(sub(b, a)) for a, b in segments]
    L = sum(Ls)
    cx = sum(l * (a[0] + b[0]) / 2 for l, (a, b) in zip(Ls, segments)) / L
    cy = sum(l * (a[1] + b[1]) / 2 for l, (a, b) in zip(Ls, segments)) / L
    Ixx = Iyy = 0.0
    for l, (a, b) in zip(Ls, segments):
        ya, yb = a[1] - cy, b[1] - cy
        xa, xb = a[0] - cx, b[0] - cx
        Ixx += l * (ya * ya + ya * yb + yb * yb) / 3
        Iyy += l * (xa * xa + xa * xb + xb * xb) / 3
    Ip = Ixx + Iyy
    if load_point is not None:
        M += Vy * (load_point[0] - cx) - Vx * (load_point[1] - cy)
    pts = [p for s in segments for p in s]
    worst = None
    for p in pts:
        dx, dy = p[0] - cx, p[1] - cy
        fx = Vx / L - (M * dy / Ip if Ip > EPS else 0)
        fy = Vy / L + (M * dx / Ip if Ip > EPS else 0)
        fz = N / L + (Mx * dy / Ixx if Ixx > EPS else 0) - (My * dx / Iyy if Iyy > EPS else 0)
        f = math.sqrt(fx * fx + fy * fy + fz * fz)
        if worst is None or f > worst["f"]:
            worst = {"point": p, "fx": fx, "fy": fy, "fz": fz, "f": f}
    return {"L_total": round(L, 1), "centroid": (round(cx, 2), round(cy, 2)), "Ixx": round(Ixx), "Iyy": round(Iyy),
            "worst": worst, "f_max_N_per_mm": worst["f"],
            "note": "vector sum per unit length; compare f_max <= fvw,d * a (simplified method, conservative)"}


# ------------------------------------------------------------ B4/B5 helpers from 056
def projected_station(X, d, a, u, n, delta=0.0, O_shift=0.0):
    """056 B2: s = (X - d*(a.n))/(a.u) - delta. Returns s and verify residual."""
    au, an = dot(a, u), dot(a, n)
    if abs(au) < EPS:
        raise ValueError("measured direction perpendicular to member axis")
    s = (X - O_shift - d * an) / au - delta
    resid = (s + delta) * au + d * an + O_shift - X
    return {"s": s, "residual": resid}


def apex_gap(s, h, alpha_deg):
    """056 B5 domain-limited: equal symmetric coplanar members, square ends."""
    a = math.radians(alpha_deg)
    return 2 * (s * math.sin(a / 2) - h / 2 * math.cos(a / 2))


if __name__ == "__main__":
    g = bolt_grid(3, 1, 70, 0)
    print(bolt_group_elastic(g, Vy=-100e3, load_point=(50, 70)))
