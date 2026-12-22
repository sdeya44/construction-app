#!/usr/bin/env python3
"""strength.py - strength checks RECOMPUTED FROM THE RESOLVED GEOMETRY of a CDL model (plate loaded in its own plane).
Bolt group by the elastic vector method on the true hole coordinates, per-bolt bearing with the true e1/p1/e2/p2 in the force
direction (plate AND member web), bolt shear, plate gross/net shear, block tearing of the actual pattern, plate bending from
the eccentricity, weld group by the polar line method on the true seams (after cuts). Units N, mm, MPa.
It never returns 'approved': it lists every failure mode it did NOT examine (not_checked) and overall is PASS_CHECKED_ONLY or FAIL.
Assumptions that are the engineer's to confirm are listed in 'assumptions'. EN 1993-1-8 / EN 1993-1-1 values from ec3_checks/calc."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import calc
import ec3_checks as C
import steel_data as SD
from inputs import need


def fin_loads(V, z, H=0.0):
    """Common practice eccentric loading of a fin plate: bolts V and V*z, weld V and V*z (z = support face to bolt line).
    ASSUMPTION - a statically determinate pinned-end model would give the weld no moment; this is the conservative envelope."""
    return {'V': V, 'H': H, 'M_bolt': V * z, 'M_weld': V * z, 'basis': 'M = V*z on bolts and weld (conservative, SCI P358 practice)'}


def bolt_forces(points, V, H, M):
    """Elastic vector method. points [(u,v)], V along +v, H along +u, M about the centroid (+ = counter-clockwise).
    Returns [(Fx,Fy)] per bolt in N and the centroid."""
    n = len(points)
    cx, cy = sum(p[0] for p in points) / n, sum(p[1] for p in points) / n
    J = sum((p[0] - cx) ** 2 + (p[1] - cy) ** 2 for p in points)
    out = []
    for (x, y) in points:
        fx, fy = H / n, V / n
        if J > 1e-9:
            fx += -M * (y - cy) / J
            fy += M * (x - cx) / J
        out.append((fx, fy))
    return out, (cx, cy)


def _ray(p, d, rect):
    """Distance from p along unit d to the boundary of the rectangle (x0,y0,x1,y1) (inf if it never leaves)."""
    x0, y0, x1, y1 = rect
    ts = []
    for k, (lo, hi) in enumerate(((x0, x1), (y0, y1))):
        if abs(d[k]) > 1e-12:
            ts.append(((hi if d[k] > 0 else lo) - p[k]) / d[k])
    return min(ts) if ts else float('inf')


def _spacing(i, pts, d):
    """Nearest neighbour spacing along direction d (neighbours roughly on the same line) and perpendicular (p1,p2)."""
    p1 = p2 = None
    n = (-d[1], d[0])
    for j, q in enumerate(pts):
        if j == i:
            continue
        dx, dy = q[0] - pts[i][0], q[1] - pts[i][1]
        a, b = abs(dx * d[0] + dy * d[1]), abs(dx * n[0] + dy * n[1])
        if b < 1.0:
            p1 = a if p1 is None else min(p1, a)
        if a < 1.0:
            p2 = b if p2 is None else min(p2, b)
    return p1, p2


def _mat(grade):
    return SD.steel(grade)


def check_plate_connection(res, scope, loads, plate='P1', holes='H1', bolts='B1', plate_grade='S275', member_grade='S275',
                           member_web_t=None, member_end_u=None, n_planes=1, threads_in_shear_plane=True, weld='W1',
                           check_member_web=True, member_factor=1.0):
    """Run all examined modes for one plate. Returns {'checks':[...], 'not_checked':[...], 'assumptions':[...], 'overall':...}."""
    m = res['model']
    pl, H, B = m['plates'][plate], m['holes'][holes], m['bolts'][bolts]
    # V4.1 load matching: V, H, M_bolt, M_weld must ALL be given (an explicit 0 is allowed, a missing one is NOT replaced by 0); unknown keys,
    # non-numbers and unknown units are refused. Units: plain numbers are N and N*mm; {'value','unit'} dicts are converted.
    import loadmatch as LM
    rep = LM.prepare('plate', None, {k: v for k, v in loads.items() if k != 'basis'}, quantities=LM.PLATE_KEYS)
    if rep['blocked']:
        raise ValueError('loads not matched: ' + ' | '.join(i['message'] for i in rep['issues'] if i['severity'] == 'error'))
    V, Hx, Mb, Mw = (float(rep['loads'][k]) for k in ('V', 'H', 'M_bolt', 'M_weld'))
    d, d0, t = B['d'], H['d0'], pl['t']
    need('d', d, positive=True)
    pts = H['points']
    sp, sm = _mat(plate_grade), _mat(member_grade)
    ck, ass = [], list(filter(None, [loads.get('basis')]))

    def add(i, mode, dem, cap, basis):
        u = (abs(dem) / cap) if cap > 0 else float('inf')
        ck.append({'id': i, 'mode': mode, 'demand': dem, 'capacity': cap, 'util': u, 'status': 'PASS' if u <= 1.0 + 1e-9 else 'FAIL', 'basis': basis})
    forces, cen = bolt_forces(pts, V, Hx, Mb)
    Fv = C.bolt_shear(int(d), B['grade'], threads_in_shear_plane, n_planes)['Fv_Rd']
    imax = max(range(len(pts)), key=lambda i: math.hypot(*forces[i]))
    add('bolt_shear', 'bolt shear (max bolt of the group)', math.hypot(*forces[imax]), Fv, 'EN 1993-1-8 T3.4; elastic vector method on true coordinates')
    # bearing per bolt, plate and member web
    wc = pl['h'] / 2 - pl['ref'].get('along', 0.0)
    end_u = member_end_u if member_end_u is not None else res['values'].get('gapx', 0.0)
    mw = {'t': member_web_t or scope.get('mtw'), 'rect': (end_u, wc - scope.get('md', 1e4) / 2, 1e6, wc + scope.get('md', 1e4) / 2)}
    prect = (0.0, 0.0, pl['w'], pl['h'])
    worst = {'plate': (0, None), 'web': (0, None)}
    for i, p in enumerate(pts):
        fm = math.hypot(*forces[i])
        if fm < 1e-9:
            continue
        dr = (forces[i][0] / fm, forces[i][1] / fm)
        p1, p2 = _spacing(i, pts, dr)
        for key, rect, tt, mat in (('plate', prect, t, sp), ('web', mw['rect'], mw['t'], sm)):
            if key == 'web' and (not check_member_web or not tt):
                continue
            e1 = _ray(p, dr, rect)
            e2 = min(_ray(p, (-dr[1], dr[0]), rect), _ray(p, (dr[1], -dr[0]), rect))
            fbr = calc.Fb_Rd_full(d, d0, tt, e1, p1, e2, p2, B['grade'], plate_grade if key == 'plate' else member_grade)
            fm_eff = fm * (member_factor if key == 'web' else 1.0)
            u = fm_eff / fbr if fbr > 0 else float('inf')
            if u >= worst[key][0]:
                worst[key] = (u, dict(i=i, F=fm_eff, Fb=fbr, e1=e1, e2=e2, p1=p1, p2=p2))
    for key in ('plate', 'web'):
        if worst[key][1]:
            w_ = worst[key][1]
            add('bearing_' + key, f'bearing on {key} (bolt {w_["i"] + 1}: e1={w_["e1"]:.0f} p1={w_["p1"]} e2={w_["e2"]:.0f} p2={w_["p2"]})', w_['F'], w_['Fb'], 'EN 1993-1-8 T3.4 with the true distances in the force direction')
    # plate shear at the bolt line / weld line
    hh = pl['h']
    Vv = abs(V)
    nrows = len({round(p[1], 3) for p in pts})
    add('plate_gross_shear', 'plate gross shear', Vv, C.plate_shear_gross(hh, t, sp['fy'], True)['V_Rd'], 'EN 1993-1-1 6.2.6 (x1.27 fin plate allowance: SCI P358) - verify the allowance applies')
    add('plate_net_shear', 'plate net shear at the bolt line', Vv, C.plate_shear_net(hh, t, nrows, d0, sp['fu'])['V_Rd'], 'EN 1993-1-8 / SCI P358')
    # block tearing for a rectangular pattern
    us = sorted({round(p[0], 3) for p in pts}); vs = sorted({round(p[1], 3) for p in pts})
    if len(us) * len(vs) == len(pts):
        nc, nr = len(us), len(vs)
        p2c = (us[-1] - us[0]) / (nc - 1) if nc > 1 else 0.0
        e2f = pl['w'] - us[-1]
        Ant = t * (e2f + (nc - 1) * p2c - (nc - 0.5) * d0)
        e1b = vs[0]
        Anv = t * (e1b + (nr - 1) * ((vs[-1] - vs[0]) / (nr - 1) if nr > 1 else 0) - (nr - 0.5) * d0) if V >= 0 else t * ((pl['h'] - vs[-1]) + (vs[-1] - vs[0]) - (nr - 0.5) * d0)
        if Ant > 0 and Anv > 0:
            add('block_tearing', 'block tearing of the plate', Vv, C.block_tearing(Ant, Anv, sp['fy'], sp['fu'], eccentric=(nc == 1 and False) or True)['Veff_Rd'],
                'EN 1993-1-8 3.10.2, Veff,2 (eccentric) used for all patterns (conservative for symmetric blocks)')
    else:
        ass.append('block tearing not examined: hole pattern is not a rectangular grid')
    # plate bending at the weld line
    if Mw:
        add('plate_bending', 'plate bending at the weld line (M_weld)', abs(Mw), C.plate_bending_elastic(t, hh, sp['fy'])['M_Rd'], 'elastic section modulus; V-M interaction and lateral-torsional buckling not combined')
    # weld group - polar line method on the actual edges (after cuts)
    w = next((x for x in m['welds'] if x['id'] == weld), None)
    if w is not None and all(s['edge'] in ('left', 'right', 'top', 'bottom') for s in w['seams']):
        segs = []
        for s in w['seams']:
            Leff = s.get('L_after_cuts', s['L'])
            e = s['edge']
            a = s.get('a', w['a'])
            cnt = s.get('count', 1)
            if e == 'left': segs.append(((0, 0), (0, Leff), a * cnt))
            elif e == 'right': segs.append(((pl['w'], 0), (pl['w'], Leff), a * cnt))
            elif e == 'bottom': segs.append(((0, 0), (Leff, 0), a * cnt))
            else: segs.append(((0, pl['h']), (Leff, pl['h']), a * cnt))
        # lines carry force per unit of 'throat*length'; use unit throat weights
        pieces = []
        for (p, q, ath) in segs:
            L = math.dist(p, q)
            n = max(2, int(L))
            for k in range(n):
                f = (k + 0.5) / n
                pieces.append((p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1]), L / n * ath))   # weight = throat area element
        A = sum(x[2] for x in pieces)
        cx = sum(x[0] * x[2] for x in pieces) / A; cy = sum(x[1] * x[2] for x in pieces) / A
        Jw = sum(x[2] * ((x[0] - cx) ** 2 + (x[1] - cy) ** 2) for x in pieces)
        fvw = calc.weld_fvwd(plate_grade)
        worst_s = 0.0
        ends = [(p[0], p[1], 0.0) for (p, q, _) in segs] + [(q[0], q[1], 0.0) for (p, q, _) in segs]
        for (x, y, wgt) in pieces + ends:
            sx, sy = Hx / A, V / A
            if Jw > 0:
                sx += -Mw * (y - cy) / Jw
                sy += Mw * (x - cx) / Jw
            worst_s = max(worst_s, math.hypot(sx, sy))
        add('weld_group', 'weld group (throat stress, simplified method)', worst_s, fvw, 'EN 1993-1-8 4.5.3.3; polar line method on the real seams; direction of force vs seam ignored (conservative)')
    elif w is not None:
        ass.append('weld group not examined: seams are not on plate edges (explicit seam names)')
    not_checked = ['supporting member: web/flange local bending, punching, column web checks',
                   'member web block tearing and net section (only bearing examined)', 'lateral-torsional buckling / buckling of a slender fin plate',
                   'bolt tension/prying (no tension examined)', 'fatigue', 'welds to the member, seam sequence and access', 'slip-resistance of preloaded bolts',
                   'stiffness/rotation capacity classification', 'bolts passing through more than the stated shear planes']
    status = 'FAIL' if any(c['status'] == 'FAIL' for c in ck) else 'PASS_CHECKED_ONLY'
    return {'overall': status, 'load_matching': LM.public(rep), 'checks': ck, 'not_checked': not_checked, 'assumptions': ass,
            'statement': 'PASS_CHECKED_ONLY = the listed modes pass; the modes in not_checked were not examined. Not an engineering approval.'}


def check_seams_shear(res, weld_id, V, plate_grade='S275'):
    """Explicit (named) seams loaded in shear parallel to the seam (e.g. web welds of an end plate): V / sum(count * a * Leff)."""
    w = next(x for x in res['model']['welds'] if x['id'] == weld_id)
    A = sum(s.get('count', 1) * s['a'] * max(0.0, s['L'] - 2 * s['a']) for s in w['seams'])
    fvw = calc.weld_fvwd(plate_grade)
    u = (abs(V) / A) / fvw if A > 0 else float('inf')
    return {'id': 'seam_shear:' + weld_id, 'mode': 'seam shear (parallel), simplified', 'demand': abs(V) / A if A else float('inf'), 'capacity': fvw, 'util': u,
            'status': 'PASS' if u <= 1 + 1e-9 else 'FAIL', 'basis': 'EN 1993-1-8 4.5.3.3, throat area sum(count*a*(L-2a))'}


def check_anchor_pattern(res, holes_id, N=0.0, Mx=0.0, My=0.0, hef=200.0, fck=25.0, cracked=True, bounds=None, dh=None, grade=None):
    """Anchors of ANY layout taken from the hole pattern of the model (exact cone area, eccentricity, elastic distribution). N,Mx,My in N, N*mm
    about the pattern centroid axes (tension +). Concrete bounds as (xmin,ymin,xmax,ymax) in plate coordinates or None."""
    import anchors
    h = res['model']['holes'][holes_id]
    b = next(x for x in res['model']['bolts'].values() if x['holes'] == holes_id)
    out = anchors.group_tension(b['d'], grade or b['grade'], h['points'], hef, cracked, fck, bounds, dh, N, Mx, My)
    out['modes_examined'] = ['anchor steel', 'concrete cone (group)', 'pull-out (if dh)']
    return out
