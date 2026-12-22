#!/usr/bin/env python3
"""strength_world.py - strength checks computed from the PLACED world geometry (world3d.World), not from a template.
The load is a world-space force vector F (N) applied at a world point Pf (+ optional extra moment M, N*mm). Everything else is taken
from the geometry: bolt axes/positions of a group, ply thicknesses and edge/end distances measured on each ply polygon in its own
frame, seam segments (after cuts, effective length) and their plane.
  bolt_group_check   : elastic distribution of F and M_load = (Pf-c) x F + M over the bolts (shear from the in-plane part and the twist,
                       tension from the axial part and the tilting moment, or about a given pivot for end plates); bolt shear, tension,
                       shear+tension interaction (EN 1993-1-8 Table 3.4), bearing per bolt and ply with true e1,e2,p1,p2.
  weld_group_check   : planar seam group, elastic: shear + torsion + bending stress per element, simplified method 4.5.3.3.
  net_section        : flat bar / tube net section tension at a bolt line, gusset Whitmore width.
Results: {'checks': [...], 'not_checked': [...], 'assumptions': [...], 'status': 'PASS_CHECKED_ONLY'|'FAIL'}. Never an approval.
Units N, mm, MPa. EN 1993-1-8 values from calc.py (rules.json)."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import calc
import ec3_checks as C
import world3d as W3
from world3d import add, sub, mul, dot, cross, unit, norm
from inputs import need

GRADES_BOLT = ('4.6', '5.6', '8.8', '10.9')
KNOWN_STEEL = ('S235', 'S275', 'S355', 'S420', 'S460')


def _vec(name, v):
    if not (isinstance(v, (tuple, list)) and len(v) == 3):
        raise ValueError(f'{name}: 3-vector required')
    return tuple(float(need(f'{name}[{i}]', x)) for i, x in enumerate(v))


def _perp_basis(a):
    ref = (1.0, 0.0, 0.0) if abs(a[0]) < 0.9 else (0.0, 1.0, 0.0)
    e1 = unit(cross(a, ref))
    return e1, cross(a, e1)


def _ply_distances(P, point, vdir):
    """e1 (end, along vdir), e2 (edge, perpendicular) of a bolt centre in the ply polygon (in the ply's own frame) and the in-plane dir used."""
    u, v, _ = P.to_local(point)
    d = (dot(vdir, P.x), dot(vdir, P.y))
    n = math.hypot(*d)
    if n < 1e-9:
        d, n = (1.0, 0.0), 1.0
    d = (d[0] / n, d[1] / n)

    def ray(dd):
        best = float('inf')
        for (a, b) in P.edges:
            ex, ey = b[0] - a[0], b[1] - a[1]
            den = dd[0] * ey - dd[1] * ex
            if abs(den) < 1e-12:
                continue
            tt = ((a[0] - u) * ey - (a[1] - v) * ex) / den
            ss = ((a[0] - u) * dd[1] - (a[1] - v) * dd[0]) / den
            if tt > 1e-9 and -1e-9 <= ss <= 1 + 1e-9:
                best = min(best, tt)
        return best
    e1 = ray(d)
    e2 = min(ray((-d[1], d[0])), ray((d[1], -d[0])))
    return e1, e2, d


def _spacings(P, point, d, d0):
    """Pitch along the force direction (p1) and perpendicular (p2) to the nearest other hole of the same ply."""
    u, v, _ = P.to_local(point)
    p1 = p2 = None
    n = (-d[1], d[0])
    for h in P.holes:
        dx, dy = h['u'] - u, h['v'] - v
        if math.hypot(dx, dy) < 1.0:
            continue
        a_, b_ = abs(dx * d[0] + dy * d[1]), abs(dx * n[0] + dy * n[1])
        if b_ < 1.0:
            p1 = a_ if p1 is None else min(p1, a_)
        if a_ < 1.0:
            p2 = b_ if p2 is None else min(p2, b_)
    return p1, p2


def bolt_group_check(W, group, F, Pf, n_s, planes, grades, bolt_grade='8.8', M_extra=(0.0, 0.0, 0.0), pivot=None, lever_dir=None, threads=True, id=None, support_ply=None, skip_bearing=()):
    """F (N) world force on the loaded side, applied at Pf. n_s: unit vector from the support to the loaded side (pull-out direction).
    planes: number of shear planes per bolt. grades: {ply part id: steel grade}. pivot/lever_dir: end-plate style rotation about a compression centre."""
    F, Pf, M_extra, n_s = _vec('F', F), _vec('Pf', Pf), _vec('M_extra', M_extra), unit(_vec('n_s', n_s))
    need('planes', planes, choices=(1, 2, 3, 4))
    if bolt_grade not in GRADES_BOLT:
        raise ValueError(f'unknown bolt grade {bolt_grade!r}')
    bolts = [b for b in W.bolts if b['group'] == group]
    if not bolts:
        raise ValueError(f'no bolts in group {group!r}')
    keys = {tuple(round(x, 3) for x in b['start']) + tuple(round(x, 3) for x in b['direction']) for b in bolts}
    if len(keys) != len(bolts):
        raise ValueError(f'group {group!r}: duplicate bolts (two bolts on the same axis)')
    d = bolts[0]['d']
    d0 = bolts[0].get('d0') or d + 2
    if any(abs(b['d'] - d) > 1e-9 for b in bolts):
        raise ValueError('mixed bolt diameters in one group')
    need('d', d, positive=True)
    if abs(d - round(d)) > 1e-9 or str(int(round(d))) not in calc.R['boltAs']['values']:
        raise ValueError(f'bolt diameter M{d:g} has no tabulated stress area')
    for k, g in grades.items():
        if g not in KNOWN_STEEL:
            raise ValueError(f'unknown steel grade {g!r} for {k}')
    # bolt reference points: where each axis meets the mid-plane of the support ply (or the mean of all plies of the grip when none is named)
    pts = []
    for b in bolts:
        mids = []
        for pid in ([support_ply] if support_ply else b['plies']):
            P0 = W.parts[pid]
            mid = P0.to_world(0, 0, P0.t / 2)
            den = dot(b['direction'], P0.z)
            s = dot(sub(mid, b['start']), P0.z) / den if abs(den) > 1e-9 else b['length'] / 2
            mids.append(add(b['start'], mul(b['direction'], s)))
        pts.append(mul((sum(m[0] for m in mids), sum(m[1] for m in mids), sum(m[2] for m in mids)), 1.0 / len(mids)))
    n = len(pts)
    c = mul((sum(p[0] for p in pts), sum(p[1] for p in pts), sum(p[2] for p in pts)), 1.0 / n)
    r = [sub(p, c) for p in pts]
    Fax = dot(F, n_s)
    Fs = sub(F, mul(n_s, Fax))
    M_load = add(cross(sub(Pf, c), F), M_extra)
    Mt = dot(M_load, n_s)
    rperp = [sub(x, mul(n_s, dot(x, n_s))) for x in r]
    Jp = sum(dot(x, x) for x in rperp)
    T = [Fax / n] * n
    assumptions = ['elastic distribution on rigid plies; no prying; bolts assumed to share the load equally in the axial direction']
    if pivot is not None:
        pivot, lever_dir = _vec('pivot', pivot), unit(_vec('lever_dir', lever_dir))
        l = [dot(sub(p, pivot), lever_dir) for p in pts]
        Mp = dot(cross(sub(Pf, pivot), F), cross(n_s, lever_dir)) + dot(M_extra, cross(n_s, lever_dir))
        lt = [x for x in l if x > 0]
        S = sum(x * x for x in lt)
        T = [(Fax / max(1, len(lt)) if x > 0 else 0.0) + (abs(Mp) * x / S if (x > 0 and S > 0) else 0.0) for x in l]
        assumptions.append('tension bolts only, rotation about the given pivot (compression centre) - end plate / T-stub style')
    else:
        q = [cross(x, n_s) for x in r]
        S = sum(dot(x, x) for x in q)
        if S > 1e-9:
            T = [Fax / n + dot(x, M_load) / S for x in q]
        elif abs(dot(M_load, M_load)) > 1e-6 and norm(M_load) - abs(Mt) > 1e-6 * norm(M_load):
            assumptions.append('group is collinear with the pull-out axis: tilting moment not resisted by a lever arm (result unreliable)')
    V = []
    for i in range(n):
        vi = mul(Fs, 1.0 / n)
        if Jp > 1e-9:
            vi = add(vi, mul(cross(n_s, rperp[i]), Mt / Jp))
        V.append(vi)
    A_ = calc.As(int(d))
    Fv = calc.Fv_Rd(int(d), bolt_grade) * planes if threads else 0.6 * calc.fu_b(bolt_grade) * 1.0 * A_ / calc.gM2 * planes
    Ft = calc.Ft_Rd(int(d), bolt_grade)
    out = []
    iv = max(range(n), key=lambda i: norm(V[i]))
    it = max(range(n), key=lambda i: T[i])
    vmax, tmax = norm(V[iv]), max(0.0, T[it])

    def add_check(cid, mode, dem, cap, basis):
        u = dem / cap if cap > 0 else float('inf')
        out.append({'id': cid, 'mode': mode, 'demand': dem, 'capacity': cap, 'util': u, 'status': 'PASS' if u <= 1 + 1e-9 else 'FAIL', 'basis': basis})
    p = (id or group) + ':'
    add_check(p + 'bolt_shear', f'bolt shear, {planes} plane(s) (bolt {iv + 1} of {n})', vmax, Fv, 'EN 1993-1-8 T3.4 alpha_v fu As/gM2 x planes')
    add_check(p + 'bolt_tension', f'bolt tension (bolt {it + 1})', tmax, Ft, 'EN 1993-1-8 T3.4 0.9 fu As/gM2; prying not included')
    inter = max((norm(V[i]) / Fv + max(0.0, T[i]) / (1.4 * Ft)) for i in range(n))
    add_check(p + 'shear_tension', 'shear + tension interaction (worst bolt)', inter, 1.0, 'EN 1993-1-8 T3.4: Fv/Fv,Rd + Ft/(1.4 Ft,Rd) <= 1')
    # bearing per ply per bolt, geometry from the ply polygon and hole list in the ply's own frame
    pl_ = bolts[0]['plies']
    shares = {}
    if planes == 2 and len(pl_) == 3:
        shares = {pl_[0]: 0.5, pl_[1]: 1.0, pl_[2]: 0.5}
    elif planes == 2 and len(pl_) == 4:
        shares = {x: 0.5 for x in pl_}
    if any(list(b['plies']) != list(bolts[0]['plies']) for b in bolts):
        raise ValueError(f'group {group!r}: bolts do not pass through the same plies - split them into separate groups')
    for pid in bolts[0]['plies']:
        if pid in skip_bearing:
            continue
        P = W.parts[pid]
        g = grades.get(pid, 'S275')
        wst = (0.0, None)
        for i, b in enumerate(bolts):
            vi = norm(V[i])
            if vi < 1e-9:
                continue
            dirv = unit(V[i])
            mid = P.to_world(0, 0, P.t / 2)
            den = dot(b['direction'], P.z)
            if abs(den) < 1e-9:
                continue
            ptw = add(b['start'], mul(b['direction'], dot(sub(mid, b['start']), P.z) / den))
            e1, e2, dd = _ply_distances(P, ptw, dirv)
            p1, p2 = _spacings(P, ptw, dd, d0)
            fb = calc.Fb_Rd_full(d, d0, P.t, e1 if math.isfinite(e1) else None, p1, e2 if math.isfinite(e2) else None, p2, bolt_grade, g)
            share = vi * shares.get(pid, 1.0)
            u = share / fb if fb > 0 else float('inf')
            if u >= wst[0]:
                wst = (u, dict(i=i, F=share, Fb=fb, e1=e1, e2=e2, p1=p1, p2=p2))
        if wst[1]:
            w_ = wst[1]
            add_check(p + 'bearing:' + pid, f'bearing on {pid} t={P.t:g} (bolt {w_["i"] + 1}: e1={w_["e1"]:.0f} e2={w_["e2"]:.0f} p1={w_["p1"]} p2={w_["p2"]})', w_['F'], w_['Fb'], 'EN 1993-1-8 T3.4 with distances measured on the placed ply')
    return {'checks': out, 'assumptions': assumptions, 'bolts': n, 'centroid': c, 'V': [norm(x) for x in V], 'T': T}


def weld_group_check(W, weld_ids, F, Pf, grade='S275', M_extra=(0.0, 0.0, 0.0), n_hint=None, id='weld'):
    """Seams (world segments, effective length after cuts) as ONE planar group. Elastic: stress per element = shear (force + torsion) and
    normal (force + bending) combined as sqrt(tau^2 + sigma^2) <= fvw (simplified method 4.5.3.3)."""
    F, Pf, M_extra = _vec('F', F), _vec('Pf', Pf), _vec('M_extra', M_extra)
    if grade not in KNOWN_STEEL:
        raise ValueError(f'unknown steel grade {grade!r}')
    ws = [w for w in W.welds if w['id'] in set(weld_ids)]
    if not ws:
        raise ValueError('no welds selected')
    pieces = []
    for w in ws:
        a = need('throat', w['throat'], positive=True)
        L = norm(sub(w['end'], w['start']))
        Le = w.get('effective_length', L)
        if a < 3.0 - 1e-9:
            raise ValueError(f"weld {w['id']}: throat {a} mm below 3 mm (outside the validity range)")
        if Le < max(30.0, 6 * a) - 1e-9:
            # EN 1993-1-8 4.5.1(2): shorter than 6a or 30 mm is not counted
            pieces_skipped = True
            continue
        Leff = max(0.0, Le - 2 * a) if Le >= L - 1e-6 and w.get('end_crater', True) is False else Le
        n = max(4, int(Leff / 4))
        for k in range(n):
            f = (k + 0.5) / n
            pieces.append((add(w['start'], mul(sub(w['end'], w['start']), f)), a * Leff / n, a))
    if not pieces:
        return {'checks': [{'id': id + ':weld_group', 'mode': 'weld group', 'demand': 0, 'capacity': 0, 'util': float('inf'), 'status': 'FAIL', 'basis': 'every seam is shorter than max(30 mm, 6a): none counts (EN 1993-1-8 4.5.1)'}], 'assumptions': []}
    A = sum(p[1] for p in pieces)
    c = mul(tuple(sum(p[0][i] * p[1] for p in pieces) for i in range(3)), 1.0 / A)
    # plane of the group
    dirs = [unit(sub(w['end'], w['start'])) for w in ws]
    nw = None
    for i in range(len(ws)):
        for j in range(i + 1, len(ws)):
            cr = cross(dirs[i], dirs[j])
            if norm(cr) > 0.2:
                nw = unit(cr)
            else:
                sep = sub(ws[j]['start'], ws[i]['start'])
                sp = sub(sep, mul(dirs[i], dot(sep, dirs[i])))
                if norm(sp) > 1.0:
                    nw = unit(cross(dirs[i], sp))
            if nw:
                break
        if nw:
            break
    if nw is None:
        nw = unit(_vec('n_hint', n_hint)) if n_hint else None
    if nw is None:
        raise ValueError('weld group has a single line and no plane hint')
    Fn = dot(F, nw)
    Fin = sub(F, mul(nw, Fn))
    M = add(cross(sub(Pf, c), F), M_extra)
    Mn = dot(M, nw)
    Mi = sub(M, mul(nw, Mn))
    e1 = unit(cross(nw, dirs[0])) if norm(cross(nw, dirs[0])) > 1e-6 else _perp_basis(nw)[0]
    e2 = cross(nw, e1)
    rin = [sub(p[0], c) for p in pieces]
    xs = [dot(x, e1) for x in rin]
    ys = [dot(x, e2) for x in rin]
    Jp = sum(p[1] * (x * x + y * y) for p, x, y in zip(pieces, xs, ys))
    I1 = sum(p[1] * y * y for p, y in zip(pieces, ys))      # about e1 axis
    I2 = sum(p[1] * x * x for p, x in zip(pieces, xs))      # about e2 axis
    M1, M2 = dot(Mi, e1), dot(Mi, e2)
    worst = 0.0
    bad = None
    for p, x, y in zip(pieces, xs, ys):
        tau = add(mul(Fin, 1.0 / A), mul(cross(nw, add(mul(e1, x), mul(e2, y))), Mn / Jp if Jp > 0 else 0.0))
        sig = Fn / A + (M1 * y / I1 if I1 > 1e-9 else 0.0) + (-M2 * x / I2 if I2 > 1e-9 else 0.0)
        s = math.hypot(norm(tau), sig)
        if s > worst:
            worst = s
    if (I1 <= 1e-9 and abs(M1) > 1e-6) or (I2 <= 1e-9 and abs(M2) > 1e-6):
        bad = 'moment about the line of a collinear seam group cannot be resisted'
    fvw = calc.weld_fvwd(grade)
    u = worst / fvw if not bad else float('inf')
    return {'checks': [{'id': id + ':weld_group', 'mode': f'weld group ({len(ws)} seams, A_throat={A:.0f} mm2)', 'demand': worst, 'capacity': fvw, 'util': u,
                        'status': 'PASS' if u <= 1 + 1e-9 else 'FAIL', 'basis': 'EN 1993-1-8 4.5.3.3 simplified method, elastic planar group on the placed seams (effective length after cuts)' + (' ; ' + bad if bad else '')}],
            'assumptions': ['seams shorter than max(30 mm, 6a) are not counted', 'end craters not deducted (full effective length used)', 'stress combined as sqrt(tau^2+sigma^2) (conservative)']}


def net_section(kind, section, rows, d0, N, grade='S275', id='net'):
    """Tension at the bolt line of the element: flat bar (w,t) or hollow section with `rows` holes through two walls. N tension (N)."""
    need('N', N)
    need('rows', rows, integer=True, lo=1)
    if grade not in KNOWN_STEEL:
        raise ValueError(f'unknown steel grade {grade!r}')
    st = calc.steel(grade)
    if kind == 'flat':
        w, t = section['b'], section['t']
        A, An = w * t, (w - rows * d0) * t
    elif kind == 'rhs':
        A, An = section['A'], section['A'] - 2 * rows * d0 * section['t']
    else:
        raise ValueError('net_section: flat or rhs')
    Npl = A * st['fy'] / calc.gM0
    Nu = 0.9 * An * st['fu'] / calc.gM2
    cap = min(Npl, Nu) if An > 0 else 0.0
    u = abs(N) / cap if cap > 0 else float('inf')
    return {'id': id, 'mode': 'element net-section tension at the bolt line', 'demand': abs(N), 'capacity': cap, 'util': u, 'status': 'PASS' if u <= 1 + 1e-9 else 'FAIL',
            'basis': 'EN 1993-1-1 6.2.3: min(A fy/gM0, 0.9 Anet fu/gM2); shear lag / block tearing of the element not included'}


def whitmore(plate_t, gv, rows, Lw, chord_w, d0, N, grade='S275', id='whitmore', e_edge=0.0):
    """Gusset tension at the last bolt row: Whitmore 30 deg width limited by the plate; compression buckling is NOT examined."""
    st = calc.steel(grade)
    width = min(chord_w, max((rows - 1) * gv + 2 * e_edge, (rows - 1) * gv + 2 * Lw * math.tan(math.radians(30))))
    A, An = width * plate_t, (width - rows * d0) * plate_t
    cap = min(A * st['fy'] / calc.gM0, 0.9 * An * st['fu'] / calc.gM2) if An > 0 else 0.0
    u = abs(N) / cap if cap > 0 else float('inf')
    return {'id': id, 'mode': f'gusset Whitmore section (width {width:.0f} mm)', 'demand': abs(N), 'capacity': cap, 'util': u, 'status': 'PASS' if u <= 1 + 1e-9 else 'FAIL',
            'basis': 'Whitmore 30 deg; tension EN 1993-1-1 6.2.3; gusset buckling in compression and block tearing not examined'}


def combine(parts, not_checked, assumptions=None, load_note=''):
    ck = [c for p in parts for c in p['checks']]
    ass = list(assumptions or [])
    for p in parts:
        ass += p.get('assumptions', [])
    st = 'FAIL' if any(c['status'] == 'FAIL' for c in ck) else 'PASS_CHECKED_ONLY'
    return {'status': st, 'checks': ck, 'max_util': max((c['util'] for c in ck), default=None), 'not_checked': not_checked,
            'assumptions': sorted(set(ass)), 'load': load_note,
            'statement': 'PASS_CHECKED_ONLY = the listed modes pass; every mode in not_checked was NOT examined. Not an engineering approval (verify against the national annex, ת"י 1225).'}
