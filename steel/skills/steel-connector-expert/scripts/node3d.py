#!/usr/bin/env python3
"""node3d.py - SPATIAL node: any number of elements at any 3D directions on one host member face. Not a template.

Method (primitive operations combined):
  1. place the host member (any family with flat faces) in world space and pick the face the node is welded to -> point, normal N, face part;
  2. for every element the axis a (world unit vector) has a component along N and a tangential part t = a - (a.N)N. The plane spanned by N and t
     CONTAINS the axis, so a gusset ("lug") in that plane is always a valid carrier. Elements whose lug planes coincide (same face position,
     parallel t) share one lug; the others get their own lugs - so the elements need NOT be in one plane;
  3. every lug is composed in its own local frame by shed_core.compose_gusset (hull of the bolt groups, clipped by the face, every ply drilled from
     its own coordinates, welds to the face part) and moved into the world by a rigid transform;
  4. fit_bolts selects lengths from the plies, then world3d.check verifies everything in the shared frame, shed_strength checks the strength.
Elements: any family of sec(): flat bars (lapped), C/Z/UPN/L/I (lapped by web/leg), RHS/SHS/CHS (straddle the lug). Nothing here is a catalogue entry."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import world3d as W3
import shed_core as SC
from shed_core import R, sec, merge_params, compose_gusset, hole_clr, rules_bolt_pattern, finish, ParamError
from world3d import add, sub, mul, dot, cross, unit, norm

# face name -> (normal in section coords (y,z), offset from the section origin, part suffix, across-direction in section coords, extent function)
def _faces(s):
    k = s['kind']
    if k == 'i':
        hd = s['h'] - 2 * s['tf'] - 2 * s['r']
        return {'web+y': ((1, 0), s['tw'] / 2, '.web', (0, 1), hd), 'web-y': ((-1, 0), s['tw'] / 2, '.web', (0, 1), hd),
                'fl+z': ((0, 1), s['h'] / 2, '.fl+', (1, 0), s['b']), 'fl-z': ((0, -1), s['h'] / 2, '.fl-', (1, 0), s['b'])}
    if k == 'rhs':
        return {'w+y': ((1, 0), s['b'] / 2, '.w+y', (0, 1), s['flat_h']), 'w-y': ((-1, 0), s['b'] / 2, '.w-y', (0, 1), s['flat_h']),
                'w+z': ((0, 1), s['h'] / 2, '.w+z', (1, 0), s['flat_b']), 'w-z': ((0, -1), s['h'] / 2, '.w-z', (1, 0), s['flat_b'])}
    if k in ('c', 'upn'):
        tf = s.get('tf', s['t'])
        return {'web-y': ((-1, 0), s['b'] / 2, '.web', (0, 1), s['h'] - 2 * tf), 'fl+z': ((0, 1), s['h'] / 2, '.fl+', (1, 0), s['b']), 'fl-z': ((0, -1), s['h'] / 2, '.fl-', (1, 0), s['b'])}
    raise ValueError(f"host family {k!r}: no flat face list (supported hosts: I/H, RHS/SHS, C, UPN)")


def place_host(W, host):
    """host: {'section','origin','axis','y_dir','length','face','prefix'(default 'H'),'s','q'} -> face descriptor (world)."""
    pre = host.get('prefix', 'H')
    L = float(host.get('length', 3000.0))
    org = tuple(host.get('origin', (0.0, 0.0, 0.0)))
    ax = tuple(host.get('axis', (0.0, 0.0, 1.0)))
    yd = tuple(host.get('y_dir', (1.0, 0.0, 0.0)))
    s = cdl_section(host['section'])
    for q in W3.member_parts(pre, host['section'], org, ax, yd, L, s0=-L / 2):
        W.add(q)
    import sections3d as S3
    pl = S3.Placement(org, ax, yd)
    F = _faces(s)
    name = host['face']
    if name not in F:
        raise ValueError(f"face {name!r} not in {sorted(F)} for {host['section']}")
    (ny, nz), off, suf, (ay, az), ext = F[name]
    N = tuple(pl.ey[i] * ny + pl.ez[i] * nz for i in range(3))
    across = tuple(pl.ey[i] * ay + pl.ez[i] * az for i in range(3))
    sa = float(host.get('s', 0.0))
    qa = float(host.get('q', 0.0))
    p0 = tuple(pl.o[i] + N[i] * off + pl.es[i] * sa + across[i] * qa for i in range(3))
    return {'N': N, 'p0': p0, 'part': pre + suf, 'across': across, 'axis': pl.es, 'extent': ext, 'section': s, 'host_prefix': pre, 'placement': pl}


def cdl_section(spec):
    import cdl
    return cdl.parse_section(spec)


def _rot_cols(X, Y, Z):
    return [(X[0], Y[0], Z[0]), (X[1], Y[1], Z[1]), (X[2], Y[2], Z[2])]


def build_node3d(host, elements, d=16.0, t=12.0, a=5.0, wb=100.0, locked=None, loads=None, defer_spatial=False, exact='auto'):
    """elements: [{'id','section','axis':(x,y,z) world direction pointing AWAY from the host, 'n','rows','side','at':(s,q) lug position on the face}].
    Returns the standard shed result (params, rules, world, spatial, strength) plus info['groups']."""
    import inputcheck as IC
    IC.check_host(host, cdl_section)                                   # V4.1: strict validation, nothing is converted silently (rows=1.7 is refused, not made 1)
    from shed_core import sec as _sec
    IC.check_elements(elements, 'node3d', _sec)
    d, t, a, wb = IC.check_scalars(d, t, a, wb)
    ids = [e['id'] for e in elements]
    P0 = {'d': d, 't': t, 'a': a, 'wb': wb, **{f"n:{e['id']}": float(IC.count(f"element {e['id']}.n", e.get('n', 2), 1, 10)) for e in elements}}
    IC.check_locked(locked, set(P0))
    ranges = {'d': (12, 30), 't': (6, 30), 'a': (3, 14), 'wb': (30, 400), **{k: (1, 10) for k in P0 if k.startswith('n:')}}
    P, rej = merge_params(P0, ranges, {}, locked)
    W = W3.World()
    fc = place_host(W, host)
    N = unit(fc['N'])
    dd = P['d']
    d0 = dd + hole_clr(dd)
    rules, V = [], {'d0': d0}
    groups = {}
    for e in elements:
        a3 = unit(tuple(e['axis']))
        na = dot(a3, N)
        pos = tuple(e.get('at', (0.0, 0.0)))
        tt = sub(a3, mul(N, na))
        if na <= 0.05:
            rules.append(R(f"{e['id']}_POINTS_INTO_HOST", 'the element axis must leave the face (axis.N > 0.05)', False, na, 0.05, deps=['axis']))
            continue
        tn = norm(tt)
        key = None
        for k, g in groups.items():
            if abs(g['at'][0] - pos[0]) < 1.0 and abs(g['at'][1] - pos[1]) < 1.0 and (tn < 1e-6 or abs(abs(dot(unit(tt), g['T'])) - 1.0) < 1e-6 or g['Tfree']):
                key = k
                break
        if key is None:
            key = f'L{len(groups) + 1}'
            groups[key] = {'at': pos, 'T': unit(tt) if tn > 1e-6 else unit(cross(N, fc['axis'])), 'Tfree': tn < 1e-6, 'els': []}
        g = groups[key]
        if g['Tfree'] and tn > 1e-6:
            g['T'], g['Tfree'] = unit(tt), False
        g['els'].append((e, a3))
    if rules:
        return finish('node3d', P, V, rules, W, rej, locked=locked, info={'groups': {}})
    info = {'groups': {}, 'elements': {}, 'face': {'N': N, 'part': fc['part']}}
    for gid, g in groups.items():
        T = g['T']
        X, Z = N, T
        Y = cross(Z, X)
        Rm = _rot_cols(X, Y, Z)
        pt = tuple(fc['p0'][i] + fc['across'][i] * g['at'][1] + fc['axis'][i] * g['at'][0] - fc['across'][i] * 0.0 for i in range(3))
        pt = tuple(fc['p0'][i] + fc['axis'][i] * g['at'][0] + fc['across'][i] * g['at'][1] for i in range(3))
        # fc['p0'] already includes host s,q; 'at' is an offset from it
        Ws = W3.World()
        els = []
        for e, a3 in g['els']:
            th = math.degrees(math.atan2(dot(a3, T), dot(a3, N)))
            els.append({'id': e['id'], 'section': e['section'], 'dir': th, 'n': int(round(P[f"n:{e['id']}"])), 'rows': IC.count(f"element {e['id']}.rows", e.get('rows', 1), 1, 6), 'side': e.get('side', '+'),
                        'length': e.get('length', 500.0)})
        base = {'point': (0.0, 0.0), 'normal': (1.0, 0.0), 'host_part': fc['part'], 'wb': P['wb'], 'cl': 12.0}
        inf = compose_gusset(P, {}, Ws, els, base, P['t'], dd, d0, P['a'], tag=gid, gusset_id=f'{gid}.gusset')
        if 'error' in inf:
            rules.append(R(f'{gid}_POINTS_INTO_HOST', 'lug composition failed: element leaves the face badly', False, deps=['axis']))
            continue
        Ws.transform(Rm, pt)
        for pid_, part in Ws.parts.items():
            W.add(part)
        W.bolts += Ws.bolts
        W.welds += Ws.welds
        inf['R'], inf['origin'], inf['T'], inf['N'] = Rm, pt, T, N
        info['groups'][gid] = inf
        for e, a3 in g['els']:
            info['elements'][e['id']] = {**inf['elements'][e['id']], 'group': gid, 'axis3': a3}
            ie = inf['elements'][e['id']]
            sc = sec(e['section'])
            if sc['kind'] in ('rhs', 'chs'):
                if sc['kind'] == 'rhs':
                    ih, iw = sc['h'] - 2 * sc['t'], sc['b'] - 2 * sc['t']
                else:
                    ih = iw = 2 * (sc['ro'] * math.cos(math.pi / 24) - sc['t'])
                rules += [R(f"{e['id']}_IN_TUBE_H", 'lug fits the tube inner height', 2 * ie['qmax'] <= ih - 2, 2 * ie['qmax'], ih - 2, deps=['wb', 'd', f"n:{e['id']}"]),
                          R(f"{e['id']}_IN_TUBE_W", 'lug thickness fits the tube inner width', P['t'] <= iw - 2, P['t'], iw - 2, deps=['t'])]
                e2 = ih / 2 - max(abs(q) for q in ie['qs'])
            else:
                import profiles
                li = profiles.lap_info(sc) if sc['kind'] != 'flat' else {'width': sc['b']}
                e2 = li['width'] / 2 - max(abs(q) for q in ie['qs'])
            rules += rules_bolt_pattern(e['id'], d0, ie['e1t'], e2, ie['p1'] if ie['n'] > 1 else None, ie['gv'] if ie['rows'] > 1 else None, deps=['d', f"n:{e['id']}"])
        # the chord of the lug must lie on the face
        ch = inf['chord']
        Lc = math.dist(ch[0], ch[1]) if len(ch) == 2 else 0.0
        rules += [R(f'{gid}_WELD_A_MIN', 'weld throat >= 3', P['a'] >= 3, P['a'], 3, deps=['a']),
                  R(f'{gid}_WELD_A_MAX', 'weld throat <= 0.7 t', P['a'] <= 0.7 * P['t'] + 1e-9, P['a'], 0.7 * P['t'], deps=['a', 't']),
                  R(f'{gid}_WELD_LEN', 'chord >= max(30, 6a)', Lc >= max(30.0, 6 * P['a']), Lc, max(30.0, 6 * P['a']), deps=['wb', 'a'])]
        ends = [tuple(Ws.parts[f'{gid}.gusset'].to_world(0, 0, 0)) for _ in (0,)]
        for c_ in ch:
            wp = add(add(pt, mul(T, c_[1])), mul(N, c_[0]))
            sa = dot(sub(wp, fc['p0']), fc['axis'])
            qa = dot(sub(wp, fc['p0']), fc['across'])
            rules.append(R(f'{gid}_CHORD_ON_FACE', 'weld chord end inside the face width', abs(qa) <= fc['extent'] / 2 + 1e-6, abs(qa), fc['extent'] / 2, deps=['wb']))
    info['lugs'] = len(groups)
    V['lugs'] = len(groups)
    sfn = None
    if loads is not None:
        import shed_strength as SS
        sfn = SS.runner('node3d', loads)
    res = finish('node3d', P, V, rules, W, rej, strength_fn=sfn, locked=locked, info=info, defer_spatial=defer_spatial)
    if loads is None:
        res['strength'] = {'status': 'GEOMETRY_ONLY', 'checks': [], 'not_checked': ['no load given'], 'max_util': None}
    return res
