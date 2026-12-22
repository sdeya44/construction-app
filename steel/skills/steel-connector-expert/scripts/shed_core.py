#!/usr/bin/env python3
"""shed_core.py - framework for connectors that are COMPOSED in world space (not picked from a template list).

 Param / locked model : every connector is a function of named numeric parameters. `locked` names keep their value in every
                        rebuild; asking to change a locked name is rejected (never silently applied) and reported.
 Rules                : {'id','label','ok','value','limit','severity','deps'}. deps = the parameter names the rule depends on, so a
                        failing rule can be explained (which locked names are in the way, what freeing them would allow).
 Result               : params, values, rules, world (world3d.World), spatial (world3d.check), strength (strength_world) when loads given.
 compose_gusset       : generic node: any number of elements (hollow tube straddling the plate, flat bar lapped on one side) meeting
                        in one point of a vertical plane; builds the gusset as the hull of the bolt groups + the base chord on a
                        host face, drills every ply from its own coordinates, adds welds. Used for diagonals, B-bracing, nodes, knife plates.
Neutral: no software, no catalogue of products. Units mm, N, degrees."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl
import world3d as W3
from world3d import add, sub, mul, dot, cross, unit


# ----------------------------------------------------------------------------------------------------------- numbers
def ceil5(x):
    return 5.0 * math.ceil(x / 5.0 - 1e-9)


def hole_clr(d):
    return 1.0 if d <= 14 else (2.0 if d <= 24 else 3.0)


def rules_bolt_pattern(prefix, d0, e1, e2, p1, p2=None, deps=()):
    """EN 1993-1-8 Table 3.3 minima as rules (e1,e2 >= 1.2 d0 ; p1 >= 2.2 d0 ; p2 >= 2.4 d0)."""
    out = [R(prefix + '_e1', 'end distance >= 1.2 d0', e1 >= 1.2 * d0 - 1e-9, e1, 1.2 * d0, deps=deps), R(prefix + '_e2', 'edge distance >= 1.2 d0', e2 >= 1.2 * d0 - 1e-9, e2, 1.2 * d0, deps=deps)]
    if p1 is not None:
        out.append(R(prefix + '_p1', 'pitch >= 2.2 d0', p1 >= 2.2 * d0 - 1e-9, p1, 2.2 * d0, deps=deps))
    if p2 is not None:
        out.append(R(prefix + '_p2', 'gauge >= 2.4 d0', p2 >= 2.4 * d0 - 1e-9, p2, 2.4 * d0, deps=deps))
    return out


def R(id, label, ok, value=None, limit=None, sev='error', deps=()):
    return {'id': id, 'label': label, 'ok': bool(ok), 'value': value, 'limit': limit, 'severity': sev, 'deps': list(deps)}


def sec(spec):
    """Section properties incl. flat bars 'FL<w>x<t>'."""
    s = str(spec).upper().replace(' ', '')
    if s.startswith('FL'):
        w, t = [float(x) for x in s[2:].split('X')]
        if not (w > 0 and t > 0):
            raise ValueError(f'flat {spec!r}')
        return {'kind': 'flat', 'b': w, 'h': t, 't': t, 'name': s}
    return cdl.parse_section(spec)


# ----------------------------------------------------------------------------------------------------------- geometry helpers
STRADDLE_KINDS = ('rhs', 'chs')                                      # hollow: the gusset enters the open end, two walls carry the bolts
LAP_KINDS = ('flat', 'c', 'z', 'upn', 'l', 'i')                      # one flat wall is bolted face to face on the gusset


def _hq(sc):
    """Half extent of an element in the plane of the gusset (perpendicular to its axis)."""
    k = sc['kind']
    return {'rhs': sc.get('h', 0) / 2, 'chs': sc.get('ro', 0), 'flat': sc.get('b', 0) / 2}.get(k, sc.get('h', 0) / 2)


def hull(points):
    pts = sorted(set((round(p[0], 6), round(p[1], 6)) for p in points))
    if len(pts) < 3:
        return pts

    def cr(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def _poly_overlap(A, B, tol=1.0):
    """Separating-axis test of two convex 2D polygons (true when they overlap by more than tol)."""
    for P in (A, B):
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            nx, ny = -(b[1] - a[1]), b[0] - a[0]
            L = math.hypot(nx, ny) or 1.0
            pa = [(p[0] * nx + p[1] * ny) / L for p in A]
            pb = [(p[0] * nx + p[1] * ny) / L for p in B]
            if max(pa) <= min(pb) + tol or max(pb) <= min(pa) + tol:
                return False
    return True


def around(points, r, n=8):
    """Each point replaced by a regular n-gon whose INSCRIBED radius is r (so the plate keeps >= r in every direction)."""
    R_ = r / math.cos(math.pi / n)
    out = []
    for (x, z) in points:
        for k in range(n):
            th = 2 * math.pi * (k + 0.5) / n
            out.append((x + R_ * math.cos(th), z + R_ * math.sin(th)))
    return out


def rotate_y(world, ang_deg, about=(0.0, 0.0, 0.0)):
    """Rotate every part/bolt/weld of a World about the world Y axis (right-handed: +ang takes +X toward -Z... ) - used to build a
    connector in its own straight frame and place it on a sloped member."""
    c, s = math.cos(math.radians(ang_deg)), math.sin(math.radians(ang_deg))

    def rot(v):
        return (c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2])

    def rp(p):
        q = sub(p, about)
        return add(rot(q), about)
    for P in world.parts.values():
        P.o = rp(P.o)
        P.x, P.y = rot(P.x), rot(P.y)
        P.z = cross(P.x, P.y)
        P.clips = [(rot(n), cc + (dot(rot(n), about) - dot(n, about))) for n, cc in P.clips]
    for b in world.bolts:
        b['start'], b['direction'] = rp(b['start']), rot(b['direction'])
    for w in world.welds:
        w['start'], w['end'] = rp(w['start']), rp(w['end'])
    return world


# ----------------------------------------------------------------------------------------------------------- param / lock machinery
from inputcheck import ParamError                                       # V4.1: the same class (InputError is a ParamError)


INTEGER_PARAMS = {'n', 'n3', 'rows', 'nb', 'nw', 'rw', 'nc', 'count'}


def merge_params(defaults, ranges, given, locked):
    """defaults <- given <- locked. Returns (params, rejected) where rejected lists attempts to change a locked name."""
    P = dict(defaults)
    rej = {}
    unknown = [k for k in list(given) + list(locked or {}) if k not in defaults]
    if unknown:
        raise ParamError(f'unknown parameters {unknown}')
    for k, v in given.items():
        if k in (locked or {}) and v != locked[k]:
            rej[k] = {'asked': v, 'kept': locked[k]}
            continue
        P[k] = v
    for k, v in (locked or {}).items():
        P[k] = v
    for k, v in P.items():
        if isinstance(defaults[k], str) and not isinstance(v, str):
            raise ParamError(f'{k}={v!r} must be text (a profile / option name)')
        if isinstance(defaults[k], (int, float)) and not isinstance(defaults[k], bool):
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                raise ParamError(f'{k}={v!r} is not a finite number')
            if (k in INTEGER_PARAMS or k.startswith('n:')):
                if abs(v - round(v)) > 1e-9:
                    raise ParamError(f'{k}={v} must be a whole number (a count of bolts/rows)')
                v = P[k] = int(round(v))                  # exact integer (V4.1: a later int() of 1.9999999999 must not truncate to 1)
            lo, hi = ranges.get(k, (None, None))
            if (lo is not None and v < lo - 1e-9) or (hi is not None and v > hi + 1e-9):
                raise ParamError(f'{k}={v} outside [{lo}, {hi}]')
    return P, rej


# ----------------------------------------------------------------------------------------------------------- compose: gusset node
def _wall_hole(part, world_pt, d):
    u, v, _ = part.to_local(world_pt)
    part.holes.append({'u': u, 'v': v, 'd': d})


def compose_gusset(P, V, W, elements, base, t, d, d0, a_weld, tag='G', gusset_id='gusset', y_center=0.0):
    """Build a vertical gusset (plane XZ, thickness t, centred on y=y_center) and attach elements.
    elements: [{'id','section','dir' (deg from +X toward +Z, pointing away from the node), 'n','rows','side' ('+'|'-' for flats),'gap' (clear end gap or None)}]
    base: {'point':(x,z) node, 'normal':(nx,nz) unit pointing from the host into the gusset, 'host_part': id, 'cl': clearance of element ends to the host}
    Returns info dict: gusset polygon, per-element placement, weld seams. The world gets: gusset, element parts, bolts, welds."""
    N = base['point']
    nrm = base['normal']
    e = ceil5(1.5 * d0)
    pts, info = [N], {'elements': {}}
    for el in elements:
        th = math.radians(el['dir'])
        a2 = (math.cos(th), math.sin(th))
        npp = (-a2[1], a2[0])                       # in-plane perpendicular (rotated +90)
        sc = sec(el['section'])
        p1 = ceil5(2.5 * d0)
        gv = ceil5(2.4 * d0)
        rows = int(el.get('rows', 1))
        n = int(el['n'])
        qs = [(j - (rows - 1) / 2.0) * gv for j in range(rows)]
        na = nrm[0] * a2[0] + nrm[1] * a2[1]
        # clear end gap so the element end (a square end, in-plane half height hq) clears the host face by cl
        hq = _hq(sc)
        if na <= 0.05:
            info['elements'][el['id']] = {'error': 'POINTS_INTO_HOST', 'na': na}
            continue
        need = (abs(nrm[0] * npp[0] + nrm[1] * npp[1]) * hq + base.get('cl', 15.0)) / na
        sg = max(el.get('gap') or 0.0, ceil5(need))
        # mutual clearance with the elements already placed: slide this element outwards until the 2D footprints are apart
        Lel = el.get('length', 600.0)
        def foot(sgv, a2=a2, npp=npp, hq=hq, Lel=Lel):
            c = [(sgv, -hq), (sgv + Lel, -hq), (sgv + Lel, hq), (sgv, hq)]
            return [(N[0] + a2[0] * s_ + npp[0] * q_, N[1] + a2[1] * s_ + npp[1] * q_) for s_, q_ in c]
        sides_ = el.get('side', '+') if sc['kind'] in LAP_KINDS else 'T'
        while sg < 800:
            fa = foot(sg)
            clash = False
            for oid, oe in info['elements'].items():
                if 'foot' not in oe:
                    continue
                # elements on OPPOSITE faces are separated as well: the bolt heads / nuts of one face stand on the other face of the gusset
                if _poly_overlap(fa, oe['foot']):
                    clash = True
                    break
            if not clash:
                break
            sg += 5.0
        e1t = ceil5(2.0 * d0) if sc['kind'] in STRADDLE_KINDS else ceil5(1.5 * d0)
        ss = [sg + e1t + i * p1 for i in range(n)]
        bp = [(N[0] + a2[0] * s + npp[0] * q, N[1] + a2[1] * s + npp[1] * q) for s in ss for q in qs]
        pts += bp
        info['elements'][el['id']] = {'foot': foot(sg), 'sides': sides_, 'hq': hq, 'a': a2, 'np': npp, 'sg': sg, 'ss': ss, 'qs': qs, 'bolt_pts': bp, 'p1': p1, 'gv': gv, 'e1t': e1t, 'section': el['section'],
                                      'kind': sc['kind'], 'rows': rows, 'n': n, 'side': el.get('side', '+')}
    if any('error' in v for v in info['elements'].values()):
        info['error'] = 'POINTS_INTO_HOST'
        return info
    # gusset outline: hull of the bolt points grown by the edge distance, cut by the host face
    ext = around(pts, e)
    tg = (-nrm[1], nrm[0])                            # tangent of the host face
    wb = base.get('wb', 0.0)
    anchors = [(N[0] - nrm[0] * 5 + s * wb / 2 * tg[0], N[1] - nrm[1] * 5 + s * wb / 2 * tg[1]) for s in (-1, 1)] if wb else [(N[0] - nrm[0] * 5, N[1] - nrm[1] * 5)]
    hl = hull(ext + anchors)
    c = nrm[0] * N[0] + nrm[1] * N[1]
    poly = W3.clip_polygon(hl, nrm, c)
    poly = hull(poly)
    info['polygon'] = poly
    for el in elements:
        ie = info['elements'][el['id']]
        inside = W3.clip_polygon(poly, ie['a'], ie['a'][0] * N[0] + ie['a'][1] * N[1] + ie['sg'])
        ie['qmax'] = max((abs((p[0] - N[0]) * ie['np'][0] + (p[1] - N[1]) * ie['np'][1]) for p in inside), default=0.0)
    gp = W3.Part(gusset_id, 'plate', (0.0, y_center + t / 2, 0.0), (1, 0, 0), (0, 0, 1), poly, t, role='gusset')
    W.add(gp)
    # chord on the host face
    chord = [p for p in poly if abs(nrm[0] * p[0] + nrm[1] * p[1] - c) < 1e-6]
    info['chord'] = chord
    # elements
    for el in elements:
        ie = info['elements'][el['id']]
        a2, npp, sg = ie['a'], ie['np'], ie['sg']
        sc = sec(el['section'])
        yw = y_center
        if sc['kind'] in STRADDLE_KINDS:
            org = (N[0] + a2[0] * sg, yw, N[1] + a2[1] * sg)
            ax = (a2[0], 0.0, a2[1])
            # section: y = world Y (wall normal across), z = axis x Y = in-plane perpendicular; h = in-plane height, b = across
            Lt = el.get('length', 600.0)
            parts = W3.member_parts(el['id'], el['section'], org, ax, (0.0, 1.0, 0.0), Lt)
            for q in parts:
                W.add(q)
            if sc['kind'] == 'rhs':
                wm, wp_ = W.parts[el['id'] + '.w-y'], W.parts[el['id'] + '.w+y']
                woff, tw_ = sc['b'] / 2 - sc['t'] / 2, sc['t']
                across = sc['b']
            else:                                           # CHS: facets centred on +y (c00) and -y (c12) are flat walls normal to Y
                import math as _m
                wm, wp_ = W.parts[el['id'] + '.c12'], W.parts[el['id'] + '.c00']
                woff, tw_ = sc['ro'] * _m.cos(_m.pi / 24) - sc['t'] / 2, sc['t']
                across = 2 * sc['ro'] * _m.cos(_m.pi / 24)
            for i, s_ in enumerate(ie['ss']):
                for j, q in enumerate(ie['qs']):
                    for wall, ysign in ((wm, -1), (wp_, 1)):
                        pw = (N[0] + a2[0] * s_ + npp[0] * q, yw + ysign * woff, N[1] + a2[1] * s_ + npp[1] * q)
                        _wall_hole(wall, pw, d0)
            for (x, z) in ie['bolt_pts']:
                gp.holes.append({'u': x, 'v': z, 'd': d0})
                W.bolt(f"{el['id']}-b{len(W.bolts) + 1}", (x, yw - (across / 2 + 25), z), (0, 1, 0), across + 50, d, [wm.id, gusset_id, wp_.id], group=el['id'], d0=d0)
            ie['planes'] = 2
        elif sc['kind'] == 'flat':
            tb = sc['t']
            side = el.get('side', '+')
            ysd = y_center + (t / 2 + tb if side == '+' else -t / 2)           # flat frame origin y: material from origin toward -Y
            wq = sc['b']
            Lt = el.get('length', 500.0)
            poly_f = [(ie['sg'], -wq / 2), (ie['sg'] + Lt, -wq / 2), (ie['sg'] + Lt, wq / 2), (ie['sg'], wq / 2)]
            # frame: x = axis, y = in-plane perpendicular, z = x cross y = -Y direction for (a, np) with np = rot90(a)
            fp = W3.Part(el['id'], 'member', (N[0], ysd, N[1]), (a2[0], 0, a2[1]), (npp[0], 0, npp[1]), poly_f, tb, role=el['id'])
            W.add(fp)
            for i, s_ in enumerate(ie['ss']):
                for j, q in enumerate(ie['qs']):
                    fp.holes.append({'u': s_, 'v': q, 'd': d0})
            plies = [gusset_id, el['id']] if side == '+' else [el['id'], gusset_id]
            ystart = (y_center - t / 2 - 25) if side == '+' else (y_center - t / 2 - tb - 25)
            for (x, z) in ie['bolt_pts']:
                gp.holes.append({'u': x, 'v': z, 'd': d0})
                W.bolt(f"{el['id']}-b{len(W.bolts) + 1}", (x, ystart, z), (0, 1, 0), t + tb + 50, d, plies, group=el['id'], d0=d0)
            ie['planes'] = 1
        elif sc['kind'] in LAP_KINDS:                     # c, z, upn, l, i : lapped by its web / leg
            import profiles
            li = profiles.lap_info(sc)
            side = el.get('side', '+')
            tl = li['t']
            if side == '+':
                yo, ydir = y_center + t / 2 - li['y_face'], (0.0, 1.0, 0.0)
                ymid = y_center + t / 2 + tl / 2
            else:
                yo, ydir = y_center - t / 2 + li['y_face'], (0.0, -1.0, 0.0)
                ymid = y_center - t / 2 - tl / 2
            org = (N[0] + a2[0] * sg, yo, N[1] + a2[1] * sg)
            Lt = el.get('length', 500.0)
            for q in W3.member_parts(el['id'], el['section'], org, (a2[0], 0.0, a2[1]), ydir, Lt):
                W.add(q)
            lapid = el['id'] + li['part']
            for (x, z) in ie['bolt_pts']:
                _wall_hole(W.parts[lapid], (x, ymid, z), d0)
                gp.holes.append({'u': x, 'v': z, 'd': d0})
            plies = [gusset_id, lapid] if side == '+' else [lapid, gusset_id]
            ystart = (y_center - t / 2 - 25) if side == '+' else (y_center - t / 2 - tl - 25)
            for (x, z) in ie['bolt_pts']:
                W.bolt(f"{el['id']}-b{len(W.bolts) + 1}", (x, ystart, z), (0, 1, 0), t + tl + 50, d, plies, group=el['id'], d0=d0)
            ie['planes'] = 1
            ie['lap_part'] = lapid
        else:
            raise ValueError('compose_gusset: unsupported element family ' + sc['kind'])
    # welds of the gusset to the host: both faces of the gusset along the chord
    if len(chord) == 2 and base.get('host_part'):
        for sy in (+1, -1):
            yy = y_center + sy * t / 2
            W.weld(f'{gusset_id}-w{sy}', gusset_id, base['host_part'], (chord[0][0], yy, chord[0][1]), (chord[1][0], yy, chord[1][1]), a_weld)
    info['t'] = t
    return info


# ----------------------------------------------------------------------------------------------------------- build / adapt / explain
def finish(name, P, V, rules, world, rej, loads_fn=None, strength_fn=None, locked=None, do_world=True, info=None, defer_spatial=False):
    """Common result assembly: rules -> status; spatial check on the world; strength when loads are given."""
    err = [r for r in rules if not r['ok'] and r['severity'] == 'error']
    warn = [r for r in rules if not r['ok'] and r['severity'] != 'error']
    if world is not None:
        world.fit_bolts()
    spatial = W3.check(world) if (world is not None and do_world and not defer_spatial) else None
    res = {'name': name, 'params': P, 'values': V, 'rules': rules, 'world': world, 'spatial': spatial, 'rejected_changes': rej,
           'declared': 'VIOLATED' if err else ('WARNINGS' if warn else 'CONSISTENT'),
           'locked': dict(locked or {}), 'info': info}
    sp_err = [i for i in (spatial or {}).get('issues', []) if i['severity'] == 'error']
    res['status'] = 'FAIL' if (err or sp_err) else 'GEOMETRY_OK'
    if spatial is not None:                                 # never let a sampled check read as an exact one
        lvl = spatial.get('verification_level')
        res['geometry_verification'] = ('EXACT (Open CASCADE boolean volumes)' if spatial.get('volume_exact') else
                                        ('COMPUTATION FAILED - NOT EXACT: ' + str(spatial.get('engine_stats', {}).get('failure')) + '; sampled fallback') if lvl == 'COMPUTATION_FAILED' else
                                        'SAMPLED - NOT EXACT: clashes smaller than ~6 mm may be missed; install cadquery-ocp for the exact check')
    res['findings_only_in_3d'] = sorted({i['code'] for i in sp_err} if not err else set())
    res['geometry_status'] = res['status']                 # geometry and engineering are reported separately (V4.1)
    if strength_fn is not None and not err and not sp_err:
        res['strength'] = strength_fn(res)
        res['engineering_status'] = res['strength'].get('engineering_status', res['strength'].get('status'))
        if res['strength'].get('load_matching') is not None:
            res['load_matching'] = res['strength']['load_matching']
        if res['strength'].get('status') == 'FAIL':
            res['status'] = 'FAIL'
        elif res['strength'].get('status') == 'PASS_CHECKED_ONLY':
            res['status'] = 'PASS_CHECKED_ONLY'
    elif strength_fn is not None:
        res['engineering_status'] = 'NOT_RUN_GEOMETRY_FAILED'
        if hasattr(strength_fn, 'match_only'):
            res['load_matching'] = strength_fn.match_only(res)    # the loads are still matched, so a wrong id is reported even when the geometry fails
    else:
        res['engineering_status'] = 'NOT_REQUESTED'
    return res


def explain(res, ranges=None, build=None, grid=12):
    """Why a result fails and what would make it work. For every failing error rule: the locked names it depends on, and, trying each
    free dependency over its range, whether the rule can then pass (with the other free values unchanged). If every dependency is
    locked the rule is a CONTRADICTION: nothing free can fix it."""
    out = []
    locked = set(res.get('locked', {}))
    for r in res['rules']:
        if r['ok'] or r['severity'] != 'error':
            continue
        deps = [x for x in r['deps'] if x in res['params']]
        free = [x for x in deps if x not in locked]
        item = {'rule': r['id'], 'label': r['label'], 'value': r['value'], 'limit': r['limit'], 'locked_involved': sorted(set(deps) & locked), 'free_candidates': free}
        if deps and not free:
            item['verdict'] = 'CONTRADICTION: every parameter this rule depends on is locked'
        elif build and ranges:
            hints = []
            for k in free:
                lo, hi = ranges.get(k, (None, None))
                if lo is None or hi is None:
                    continue
                for i in range(grid + 1):
                    v = lo + (hi - lo) * i / grid
                    if isinstance(res['params'][k], int):
                        v = int(round(v))
                    try:
                        r2 = build({**res['params'], k: v})
                    except Exception:
                        continue
                    if next((q for q in r2['rules'] if q['id'] == r['id']), {'ok': False})['ok']:
                        hints.append({k: v})
                        break
            item['hints'] = hints
            item['verdict'] = 'FIXABLE by freeing/changing a parameter' if hints else 'NO SINGLE-PARAMETER FIX found on the grid'
        else:
            item['verdict'] = 'depends on parameters outside the declared set'
        out.append(item)
    return out
