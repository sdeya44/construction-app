#!/usr/bin/env python3
"""anchors.py - anchor groups of ANY layout (EN 1992-4 tension): exact projected cone area of the union of squares (not the
product of axis projections), eccentricity of the tension group, elastic load distribution for N + Mx + My, per-anchor steel
and the group concrete cone. Units N, mm, MPa. Stdlib only.
Scope/limits: cast-in headed or post-installed anchors treated by the same k1 as calc.py (rules.json); splitting, supplementary
reinforcement, edge/corner reductions of unusual boundaries and ETA-specific values are NOT covered."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inputs import need
import calc


def check_points(points, min_sep=1.0, name='anchors'):
    """Anchor coordinates must be finite pairs, at least one, and no two on the same spot (a duplicated anchor would be counted twice)."""
    if not isinstance(points, (list, tuple)) or not points:
        raise ValueError(f'{name}: at least one point required')
    for i, p in enumerate(points):
        if not isinstance(p, (list, tuple)) or len(p) != 2:
            raise ValueError(f'{name}[{i}]: (x, y) pair required')
        need(f'{name}[{i}].x', p[0])
        need(f'{name}[{i}].y', p[1])
    for i in range(len(points)):
        for j in range(i + 1, len(points)):
            if math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) < min_sep:
                raise ValueError(f'{name}: anchors {i + 1} and {j + 1} coincide (distance < {min_sep} mm) - duplicate anchor')
    return points


def union_area(squares):
    """Exact area of a union of axis-aligned rectangles [(x0,y0,x1,y1)] by coordinate compression."""
    if not squares:
        return 0.0
    xs = sorted({s[0] for s in squares} | {s[2] for s in squares})
    area = 0.0
    for a, b in zip(xs, xs[1:]):
        iv = sorted((s[1], s[3]) for s in squares if s[0] <= a + 1e-12 and s[2] >= b - 1e-12)
        L, cur, end = 0.0, None, None
        for lo, hi in iv:
            if cur is None:
                cur, end = lo, hi
            elif lo > end:
                L += end - cur
                cur, end = lo, hi
            else:
                end = max(end, hi)
        if cur is not None:
            L += end - cur
        area += L * (b - a)
    return area


def cone_area(points, ccr, bounds=None):
    check_points(points)
    need('ccr', ccr, positive=True)
    """Projected cone area Ac,N of the group: union of squares side 2*ccr around each anchor, clipped to the concrete bounds
    (xmin,ymin,xmax,ymax; None = unbounded on that side)."""
    bx = bounds or (None, None, None, None)
    sq = []
    for (x, y) in points:
        x0, y0, x1, y1 = x - ccr, y - ccr, x + ccr, y + ccr
        if bx[0] is not None: x0 = max(x0, bx[0])
        if bx[1] is not None: y0 = max(y0, bx[1])
        if bx[2] is not None: x1 = min(x1, bx[2])
        if bx[3] is not None: y1 = min(y1, bx[3])
        if x1 > x0 and y1 > y0:
            sq.append((x0, y0, x1, y1))
    return union_area(sq)


def distribute(points, N=0.0, Mx=0.0, My=0.0, tension_positive=True):
    check_points(points)
    for _n, _v in (('N', N), ('Mx', Mx), ('My', My)):
        need(_n, _v)
    """Elastic (rigid plate) force per anchor. N total axial (tension +), Mx moment about the x axis (tension at +y), My about y
    (tension at +x), through the group centroid; principal-axis coupling of unsymmetrical groups included.
    Anchors that come out in compression carry 0 (no compression through anchors) and the tension ones are re-solved on their own
    (iterated); flag 'compression_zone' = True means a bearing compression zone exists and the result is approximate."""
    need('n', len(points), lo=1)
    idx = list(range(len(points)))
    comp = False
    for _ in range(len(points)):
        P = [points[i] for i in idx]
        n = len(P)
        cx, cy = sum(p[0] for p in P) / n, sum(p[1] for p in P) / n
        sxx = sum((p[0] - cx) ** 2 for p in P); syy = sum((p[1] - cy) ** 2 for p in P); sxy = sum((p[0] - cx) * (p[1] - cy) for p in P)
        det = sxx * syy - sxy * sxy
        F = {}
        for i in idx:
            dx, dy = points[i][0] - cx, points[i][1] - cy
            f = N / n
            if abs(det) > 1e-9:
                # solve [sxx sxy; sxy syy][a;b] = [My; Mx]  ->  f += a*dx + b*dy
                a = (My * syy - Mx * sxy) / det
                b = (Mx * sxx - My * sxy) / det
                f += a * dx + b * dy
            else:                                           # collinear or single anchor
                if sxx > 1e-9: f += My * dx / sxx
                if syy > 1e-9: f += Mx * dy / syy
            F[i] = f
        neg = [i for i in idx if F[i] < -1e-9]
        if not neg or n == 1:
            break
        comp = True
        idx = [i for i in idx if i not in neg]
        if not idx:
            return {'forces': [0.0] * len(points), 'compression_zone': True, 'tension_anchors': [], 'note': 'every anchor in compression: no tension group'}
    forces = [max(0.0, F.get(i, 0.0)) if i in idx else 0.0 for i in range(len(points))]
    return {'forces': forces, 'compression_zone': comp, 'tension_anchors': idx,
            'note': 'with a compression zone the neutral axis is approximated by dropping compressed anchors and re-solving the rest at the same N, M (conservative for the tension side only if the plate is rigid)' if comp else ''}


def group_tension(d, grade, points, hef, cracked, fck, bounds=None, dh=None, N=0.0, Mx=0.0, My=0.0):
    """Tension resistance of an arbitrary anchor group (EN 1992-4 7.2.1): steel per anchor, group cone with exact Ac,N and psi_ec,N
    from the eccentricity of the tension anchors, pull-out per anchor. Returns resistances and the demand/utilisation per mode."""
    check_points(points)
    need('d', d, positive=True); need('grade', grade, choices=calc.R['bolts']['grades']); need('hef', hef, positive=True, lo=40)
    need('fck', fck, lo=12, hi=90)
    pts = [(float(p[0]), float(p[1])) for p in points]
    if len({(round(x, 6), round(y, 6)) for x, y in pts}) != len(pts):
        raise ValueError('duplicate anchor positions')
    dist = distribute(pts, N, Mx, My)
    tens = [pts[i] for i in dist['tension_anchors']] or pts
    F = [dist['forces'][i] for i in dist['tension_anchors']]
    ccr, scr = 1.5 * hef, 3 * hef
    ac = cone_area(tens, ccr, bounds)
    ac0 = scr * scr
    # smallest edge distance among tension anchors
    cmin = ccr
    if bounds:
        for (x, y) in tens:
            for v, lim, sgn in ((x, bounds[0], -1), (x, bounds[2], 1), (y, bounds[1], -1), (y, bounds[3], 1)):
                if lim is not None:
                    cmin = min(cmin, abs(lim - v))
    psi_s = min(1.0, 0.7 + 0.3 * cmin / ccr)
    psi_re = min(1.0, 0.5 + hef / 200) if hef < 100 else 1.0
    Ft = sum(F) if F else 0.0
    ex = ey = 0.0
    if Ft > 0 and F:
        gx = sum(f * p[0] for f, p in zip(F, tens)) / Ft; gy = sum(f * p[1] for f, p in zip(F, tens)) / Ft
        cx = sum(p[0] for p in tens) / len(tens); cy = sum(p[1] for p in tens) / len(tens)
        ex, ey = gx - cx, gy - cy
    psi_ec = (1 / (1 + 2 * abs(ex) / scr)) * (1 / (1 + 2 * abs(ey) / scr))
    fyk, fuk = calc.R['bolts']['grades'][grade]
    gMs = max(1.2 * fuk / fyk, 1.4)
    As = calc.As(int(d))
    k1 = 8.9 if cracked else 12.7
    N0 = k1 * math.sqrt(fck) * hef ** 1.5
    Nc = N0 * ac / ac0 * psi_s * psi_re * psi_ec / 1.5
    steel_each = As * fuk / gMs
    Np = None if not dh else (7.5 if cracked else 10.5) * math.pi / 4 * (dh * dh - d * d) * fck / 1.5
    out = {'n_anchors': len(pts), 'tension_anchors': len(tens), 'Ac': ac, 'Ac0': ac0, 'Ac_product_of_projections': None,
           'psi_s': psi_s, 'psi_re': psi_re, 'psi_ec': psi_ec, 'e_tension_group': (ex, ey), 'forces': dist['forces'],
           'compression_zone': dist['compression_zone'], 'steel_each': steel_each, 'N_Rd_cone_group': Nc,
           'N_Rd_pullout_each': Np, 'gMs': gMs, 'note': dist['note']}
    if Ft > 0:
        out['util'] = {'steel': max(F) / steel_each, 'cone': Ft / Nc if Nc > 0 else float('inf'), 'pullout': (max(F) / Np) if Np else None}
    # what the rectangular-grid shortcut would have given (shows the error removed)
    xs = [p[0] for p in tens]; ys = [p[1] for p in tens]
    if len(tens) > 1:
        out['Ac_product_of_projections'] = calc._union(xs, ccr, ccr) * calc._union(ys, ccr, ccr)
    out['not_checked'] = ['splitting', 'supplementary reinforcement', 'edge/corner effect other than psi_s', 'shear and interaction (use calc.anchor_shear / anchor_interaction)', 'ETA-specific coefficients']
    return out
