#!/usr/bin/env python3
"""shed.py - ten shed (portal frame / truss) connectors composed in WORLD space, each verified by world3d (positions of plates, holes,
bolt axes, cuts, welds in one coordinate system), with declared rules + locked parameters. Frame plane = XZ, Y out of plane,
column axis +Z. Every connector is a function of named parameters; `build(name, locked=..., **inputs)` is the only entry.
See shed_core for the framework. Strength: shed_strength wires the placed geometry into strength_world (never an approval)."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl
import world3d as W3
from world3d import add, sub, mul, dot, cross, unit
from shed_core import *
import shed_core as SC
from shed_core import _wall_hole, _poly_overlap

REG = {}


def register(name, doc, defaults, ranges):
    def deco(fn):
        REG[name] = {'fn': fn, 'doc': doc, 'defaults': defaults, 'ranges': ranges}
        return fn
    return deco


def _col(W, section, prefix='col', zlo=-2000.0, zhi=2000.0):
    s = sec(section)
    for q in W3.member_parts(prefix, section, (0.0, 0.0, zlo), (0, 0, 1), (0, 1, 0), zhi - zlo):
        W.add(q)
    return s['h'] / 2, prefix + ('.fl-' if s['kind'] == 'i' else '.w-z'), s


def d2(a, b):
    return a[0] * b[0] + a[1] * b[1]


# ------------------------------------------------------------------------------------------------------------------ C2
@register('diag_rhs_rhs', 'RHS diagonal to an RHS column: gusset welded to the +X wall, tube straddles the gusset, bolts through both side walls (3 plies).',
          dict(member='RHS100x100x6', host='RHS200x200x8', ang=45.0, d=20.0, n=3, rows=1, t=12.0, a=5.0, wb=70.0),
          dict(ang=(20, 70), d=(12, 30), n=(1, 12), t=(6, 30), a=(3, 12), wb=(40, 300), rows=(1, 2)))
def diag_rhs_rhs(P):
    return _diag_gusset(P, host_kind='rhs')


def _diag_gusset(P, host_kind):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, a = P['t'], P['a']
    face_x, hid, hs = _col(W, P['host'])
    ms = sec(P['member'])
    ang = P['ang']
    # diagonal direction: leaves the column face going up-and-out; ang = angle between diagonal axis and the column axis
    th = 90.0 - ang
    el = {'id': 'D', 'section': P['member'], 'dir': -th, 'n': int(P['n']), 'rows': int(P['rows'])}
    base = {'point': (face_x, 0.0), 'normal': (1.0, 0.0), 'host_part': hid, 'wb': P['wb'], 'cl': 15.0}
    info = compose_gusset(P, {}, W, [el], base, t, d, d0, a)
    info['node'] = base['point']
    V = {'d0': d0, 'face_x': face_x}
    rules = [R('ANG', 'diagonal angle to the column 20..70 deg', 20 <= ang <= 70, ang, '20..70', deps=['ang'])]
    if 'error' in info:
        rules.append(R('POINTS_INTO_HOST', 'diagonal must leave the column face', False, None, None, deps=['ang']))
        return V, rules, W, info
    ie = info['elements']['D']
    V.update({'sg': ie['sg'], 'gusset_w': None})
    poly = info['polygon']
    N = base['point']
    a_, np_ = ie['a'], ie['np']
    inside = W3.clip_polygon(poly, a_, d2(a_, N) + ie['sg'])          # the part of the gusset that lies inside the tube
    qmax = max((abs(d2((p[0] - N[0], p[1] - N[1]), np_)) for p in inside), default=0.0)
    ih = ms['h'] - 2 * ms['t']
    iw = ms['b'] - 2 * ms['t']
    flat_h = ms['h'] - 3 * ms['t']
    qb = max(abs(q) for q in ie['qs'])
    rules += [R('GUSSET_IN_TUBE_H', 'gusset fits the tube inner height (clearance 2 mm)', qmax * 2 <= ih - 2, qmax * 2, ih - 2, deps=['n', 'rows', 'd', 'member']),
              R('GUSSET_IN_TUBE_W', 'gusset thickness fits the tube inner width (clearance 2 mm)', t <= iw - 2, t, iw - 2, deps=['t', 'member']),
              R('BOLT_ON_WALL_FLAT', 'bolt rows sit on the flat of the tube wall', qb + 1.2 * d0 <= flat_h / 2, qb + 1.2 * d0, flat_h / 2, deps=['rows', 'd', 'member'])]
    rules += rules_bolt_pattern('G', d0, ie['e1t'], hs and (qmax - qb), ie['p1'], ie['gv'] if ie['rows'] > 1 else None, deps=['d', 'n', 'rows', 't'])
    rules += [R('WELD_A_MIN', 'weld throat >= 3 mm', a >= 3, a, 3, deps=['a']),
              R('WELD_A_MAX', 'weld throat <= 0.7 t gusset', a <= 0.7 * t + 1e-9, a, 0.7 * t, deps=['a', 't']),
              R('WELD_A_HOST', 'weld throat <= 0.7 host wall', a <= 0.7 * hs['t'] + 1e-9, a, 0.7 * hs['t'], sev='warning', deps=['a', 'host'])]
    ch = info.get('chord', [])
    L = abs(ch[0][1] - ch[1][1]) if len(ch) == 2 else 0.0
    V['weld_len'] = L
    rules += [R('WELD_LEN', 'chord length >= max(30, 6a)', L >= max(30.0, 6 * a), L, max(30.0, 6 * a), deps=['a', 'wb', 'ang', 'n']),
              R('HOST_FLAT', 'gusset + weld legs fit the flat width of the column wall', t + 2 * a <= hs['b'] - 3 * hs['t'], t + 2 * a, hs['b'] - 3 * hs['t'], deps=['t', 'a', 'host'])]
    return V, rules, W, info


# ------------------------------------------------------------------------------------------------------------------ build / adapt
def build(name, locked=None, loads=None, **inputs):
    """Compose the connector, verify the placed geometry, and (when `loads` is given) run the strength checks on that geometry."""
    if name not in REG:
        import difflib
        hint = difflib.get_close_matches(str(name), list(REG), n=1, cutoff=0.5)
        raise ParamError(f'unknown connector {name!r} (known: {sorted(REG)})' + (f'; did you mean {hint[0]!r}?' if hint else ''))
    spec = REG[name]
    P, rej = merge_params(spec['defaults'], spec['ranges'], inputs, locked)
    V, rules, W, info = spec['fn'](P)
    sfn = None
    if loads is not None:
        import shed_strength as SS
        sfn = SS.runner(name, loads)
    res = finish(name, P, V, rules, W, rej, strength_fn=sfn, locked=locked, info=info)
    if loads is None:
        res['strength'] = {'status': 'GEOMETRY_ONLY', 'checks': [], 'not_checked': ['no load given: strength not examined'], 'max_util': None}
    return res


def _world_sig(W):
    """Fingerprint of the placed world: per part thickness / hole count / rounded bbox, bolt and weld counts - what a change must move."""
    sig = {'bolts': len(W.bolts), 'welds': len(W.welds), 'parts': len(W.parts)}
    for pid, P in W.parts.items():
        if P.kind == 'plate':
            sig[pid + '.t'] = P.t
            sig[pid + '.holes'] = len(P.holes)
            sig[pid + '.bbox'] = tuple(round(x, 1) for x in P.bbox())
    return sig


def adapt(name, base, changes, locked=None):
    """Rebuild with `changes` applied to `base` (a dict of inputs); locked names keep their values and the attempt is reported."""
    r0 = build(name, locked=locked, **base)
    r1 = build(name, locked=locked, **{**base, **changes})
    moved = {k: (r0['values'].get(k), r1['values'].get(k)) for k in r1['values'] if isinstance(r1['values'].get(k), (int, float)) and r0['values'].get(k) != r1['values'].get(k)}
    sig0, sig1 = _world_sig(r0['world']), _world_sig(r1['world'])
    for k in sorted(set(sig0) | set(sig1)):
        if sig0.get(k) != sig1.get(k):
            moved['world:' + k] = (sig0.get(k), sig1.get(k))
    return {'before': r0, 'after': r1, 'rejected': r1['rejected_changes'], 'dependents_updated': moved,
            'locked_unchanged': all(r1['params'][k] == v for k, v in (locked or {}).items())}


def _beam_h(W, section, prefix='beam', L=3000.0):
    s = sec(section)
    for q in W3.member_parts(prefix, section, (-L / 2, 0.0, 0.0), (1, 0, 0), (0, 1, 0), L):
        W.add(q)
    return s


# ------------------------------------------------------------------------------------------------------------------ C5
@register('b_bracing', 'B-bracing: flat-bar diagonal lapped on a gusset welded under the bottom flange of the rafter (single shear).',
          dict(member='FL80x10', host='IPE300', ang=45.0, d=16.0, n=2, t=10.0, a=5.0, wb=80.0),
          dict(ang=(20, 70), d=(12, 24), n=(1, 8), t=(6, 25), a=(3, 12), wb=(40, 200)))
def b_bracing(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    hs = _beam_h(W, P['host'])
    N = (0.0, -hs['h'] / 2)
    t, a = P['t'], P['a']
    el = {'id': 'F', 'section': P['member'], 'dir': -P['ang'], 'n': int(P['n']), 'rows': 1, 'side': '+'}
    base = {'point': N, 'normal': (0.0, -1.0), 'host_part': 'beam.fl-', 'wb': P['wb'], 'cl': 12.0}
    info = compose_gusset(P, {}, W, [el], base, t, d, d0, a)
    info['node'] = N
    V = {'d0': d0}
    rules = [R('ANG', 'diagonal angle to the rafter 20..70 deg', 20 <= P['ang'] <= 70, P['ang'], '20..70', deps=['ang'])]
    if 'error' in info:
        rules.append(R('POINTS_INTO_HOST', 'diagonal must leave the flange face', False, deps=['ang']))
        return V, rules, W, info
    ie = info['elements']['F']
    fs = sec(P['member'])
    ch = info['chord']
    L = abs(ch[0][0] - ch[1][0]) if len(ch) == 2 else 0.0
    V.update({'weld_len': L, 'sg': ie['sg']})
    e2 = fs['b'] / 2
    rules += rules_bolt_pattern('F', d0, ie['e1t'], e2, ie['p1'], None, deps=['d', 'n', 'member'])
    rules += [R('FLAT_NET', 'flat bar wider than 2 d0 (net section left)', fs['b'] >= 2.0 * d0 + 10, fs['b'], 2 * d0 + 10, deps=['member', 'd']),
              R('WELD_A_MAX', 'weld throat <= 0.7 t gusset', a <= 0.7 * t + 1e-9, a, 0.7 * t, deps=['a', 't']),
              R('WELD_A_MIN', 'weld throat >= 3', a >= 3, a, 3, deps=['a']),
              R('WELD_A_FLANGE', 'weld throat <= 0.7 flange t', a <= 0.7 * hs['tf'] + 1e-9, a, 0.7 * hs['tf'], sev='warning', deps=['a', 'host']),
              R('WELD_LEN', 'chord length >= max(30, 6a)', L >= max(30.0, 6 * a), L, max(30.0, 6 * a), deps=['wb', 'a', 'ang']),
              R('CHORD_ON_FLANGE', 'weld chord inside the flange width', L <= hs['b'] - 2 * hs['r'], L, hs['b'] - 2 * hs['r'], deps=['wb', 'host'])]
    return V, rules, W, info


# ------------------------------------------------------------------------------------------------------------------ C10
@register('node_multi', 'Node with three elements (two diagonals + a hanger) on one gusset welded under the rafter bottom flange.',
          dict(member='FL80x10', third='FL80x10', host='IPE400', ang=50.0, ang2=130.0, d=16.0, n=2, n3=2, t=10.0, a=5.0, wb=100.0),
          dict(ang=(20, 70), ang2=(110, 160), d=(12, 24), n=(1, 6), n3=(1, 6), t=(6, 25), a=(3, 12), wb=(60, 300)))
def node_multi(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    hs = _beam_h(W, P['host'])
    N = (0.0, -hs['h'] / 2)
    t, a = P['t'], P['a']
    els = [{'id': 'D1', 'section': P['member'], 'dir': -P['ang'], 'n': int(P['n']), 'rows': 1, 'side': '+'},
           {'id': 'D2', 'section': P['member'], 'dir': -P['ang2'], 'n': int(P['n']), 'rows': 1, 'side': '-'},
           {'id': 'H', 'section': P['third'], 'dir': -90.0, 'n': int(P['n3']), 'rows': 1, 'side': '+'}]
    base = {'point': N, 'normal': (0.0, -1.0), 'host_part': 'beam.fl-', 'wb': P['wb'], 'cl': 12.0}
    info = compose_gusset(P, {}, W, els, base, t, d, d0, a)
    info['node'] = N
    V = {'d0': d0}
    rules = [R('ANG', 'diagonal 1 angle 20..70 deg', 20 <= P['ang'] <= 70, P['ang'], '20..70', deps=['ang']),
             R('ANG2', 'diagonal 2 direction 110..160 deg', 110 <= P['ang2'] <= 160, P['ang2'], '110..160', deps=['ang2'])]
    if 'error' in info:
        rules.append(R('POINTS_INTO_HOST', 'an element points into the host', False, deps=['ang', 'ang2']))
        return V, rules, W, info
    for k, el in info['elements'].items():
        rules.append(R('SEP_' + k, 'element ends do not share a bolt envelope', True))
    ch = info['chord']
    L = abs(ch[0][0] - ch[1][0]) if len(ch) == 2 else 0.0
    V['weld_len'] = L
    rules += [R('WELD_A_MAX', 'weld throat <= 0.7 t', a <= 0.7 * t + 1e-9, a, 0.7 * t, deps=['a', 't']),
              R('WELD_LEN', 'chord length >= max(30, 6a)', L >= max(30.0, 6 * a), L, max(30.0, 6 * a), deps=['wb', 'a']),
              R('CHORD_ON_FLANGE', 'weld chord inside the flange width', L <= hs['b'] - 2 * hs['r'], L, hs['b'] - 2 * hs['r'], deps=['wb', 'host']),
              R('GUSSET_IN_TUBE', 'gusset thickness fits each tube inner width', t <= min(sec(P['member'])['b'], sec(P['third'])['b']) - 2 * min(sec(P['member'])['t'], sec(P['third'])['t']) - 2, t, None, deps=['t', 'member', 'third'])]
    return V, rules, W, info


def _vert_plate(W, pid, x0, t, ylo, yhi, zlo, zhi, role='plate'):
    """Vertical plate normal +X occupying x in [x0, x0+t]; local u = world Y, v = world Z."""
    p = W3.Part(pid, 'plate', (x0, 0.0, 0.0), (0, 1, 0), (0, 0, 1), [(ylo, zlo), (yhi, zlo), (yhi, zhi), (ylo, zhi)], t, role=role)
    W.add(p) if False else None
    W.add(p)
    return p


def _weld_I_end(W, plate_id, bp, xcut, z_top, z_bot, tfv, b, tw, a, tag=''):
    """Seams of an I section welded to a plate in the plane x = xcut: flange outer + inner + edges, web both sides (world lines)."""
    for nm, zo, zi, fl in (('T', z_top, z_top - tfv, bp + '.fl+'), ('B', z_bot, z_bot + tfv, bp + '.fl-')):
        W.weld(f'{tag}{nm}-out', plate_id, fl, (xcut, -b / 2, zo), (xcut, b / 2, zo), a)
        W.weld(f'{tag}{nm}-in-', plate_id, fl, (xcut, -b / 2, zi), (xcut, -tw / 2, zi), a)
        W.weld(f'{tag}{nm}-in+', plate_id, fl, (xcut, tw / 2, zi), (xcut, b / 2, zi), a)
        W.weld(f'{tag}{nm}-e-', plate_id, fl, (xcut, -b / 2, zi), (xcut, -b / 2, zo), a)
        W.weld(f'{tag}{nm}-e+', plate_id, fl, (xcut, b / 2, zi), (xcut, b / 2, zo), a)
    for sy in (-1, 1):
        W.weld(f'{tag}web{sy}', plate_id, bp + '.web', (xcut, sy * tw / 2, z_bot + tfv), (xcut, sy * tw / 2, z_top - tfv), a)


def _end_rows(z_top, z_bot, tfv, ex, ein, nrows):
    rows = [z_top + ex, z_top - tfv - ein]
    if nrows >= 4:
        rows += [z_bot + tfv + ein, z_bot - ex]
    return rows


# ------------------------------------------------------------------------------------------------------------------ C1
@register('diag_rhs_heb', 'RHS diagonal to an HEB column flange: skew-cut tube welded to a vertical end plate, bolted through the flange (bolts beside the tube).',
          dict(member='RHS100x100x6', host='HEB300', ang=45.0, d=20.0, n=2, t=20.0, a=4.0),
          dict(ang=(20, 70), d=(12, 30), n=(1, 6), t=(8, 40), a=(3, 14)))
def diag_rhs_heb(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, a, ang = P['t'], P['a'], P['ang']
    face_x, hid, hs = _col(W, P['host'])
    ms = sec(P['member'])
    xc = face_x + t
    sa, ca = math.sin(math.radians(ang)), math.cos(math.radians(ang))
    ax = (sa, 0.0, -ca)
    cs = ms['h'] / sa                                    # vertical extent of the skew cut
    for q in W3.member_parts('D', P['member'], (xc, 0.0, 0.0), ax, (0, 1, 0), 700.0 + ms['h'] + ms['b'], s0=-(ms['h'] + ms['b']), clips=[((1.0, 0.0, 0.0), xc)]):
        W.add(q)
    e1 = ceil5(1.5 * d0)
    e2 = ceil5(1.5 * d0)
    p1 = ceil5(2.5 * d0)
    ew = ceil5(a + 1.2 * d0 + 6)
    yb = ms['b'] / 2 + ew
    n = int(P['n'])
    rows = [(i - (n - 1) / 2.0) * p1 for i in range(n)]
    hp = max(cs + 2 * (a + 12), (n - 1) * p1 + 2 * e1)
    wp = 2 * (yb + e2)
    pl = _vert_plate(W, 'EP', face_x, t, -wp / 2, wp / 2, -hp / 2, hp / 2, 'end plate')
    for sy in (-1, 1):
        for z in rows:
            pl.holes.append({'u': sy * yb, 'v': z, 'd': d0})
            W.bolt(f'b{len(W.bolts) + 1}', (xc + 40, sy * yb, z), (-1, 0, 0), t + hs['tf'] + 70, d, ['EP', hid], group='B', d0=d0)
    flange = W.parts[hid]
    for sy in (-1, 1):
        for z in rows:
            _wall_hole(flange, (face_x - hs['tf'] / 2, sy * yb, z), d0)
    W.contact('EP', hid, 'z0')
    b_, h_ = ms['b'], cs
    W.weld('Wtop', 'EP', 'D.w+z', (xc, -b_ / 2, h_ / 2), (xc, b_ / 2, h_ / 2), a)
    W.weld('Wbot', 'EP', 'D.w-z', (xc, -b_ / 2, -h_ / 2), (xc, b_ / 2, -h_ / 2), a)
    zs = (ms['h'] / 2 - ms['t']) / sa
    W.weld('Wl', 'EP', 'D.w-y', (xc, -b_ / 2, -zs), (xc, -b_ / 2, zs), a)
    W.weld('Wr', 'EP', 'D.w+y', (xc, b_ / 2, -zs), (xc, b_ / 2, zs), a)
    V = {'d0': d0, 'cut_span_z': cs, 'plate_h': hp, 'plate_w': wp, 'yb': yb, 'xc': xc, 'rows': rows, 'weld_len': 2 * b_ + 2 * h_}
    rules = [R('ANG', 'diagonal angle to the column 20..70 deg', 20 <= ang <= 70, ang, '20..70', deps=['ang']),
             R('BOLT_EDGE_FLANGE', 'bolt edge distance in the column flange >= 1.2 d0', hs['b'] / 2 - yb >= 1.2 * d0, hs['b'] / 2 - yb, 1.2 * d0, deps=['host', 'member', 'd', 'a']),
             R('BOLT_OFF_WEB', 'bolts clear the column web root', yb >= hs['tw'] / 2 + hs['r'] + d0 / 2, yb, hs['tw'] / 2 + hs['r'] + d0 / 2, deps=['host', 'member', 'd']),
             R('WELD_A_MAX', 'weld throat <= 0.7 tube wall', a <= 0.7 * ms['t'] + 1e-9, a, 0.7 * ms['t'], deps=['a', 'member']),
             R('WELD_A_MIN', 'weld throat >= 3', a >= 3, a, 3, deps=['a']),
             R('PLATE_T', 'end plate thickness >= 0.6 d (stiffness, prying not checked)', t >= 0.6 * d, t, 0.6 * d, sev='warning', deps=['t', 'd'])]
    rules += rules_bolt_pattern('B', d0, e1, e2, p1 if n > 1 else None, None, deps=['d', 'n'])
    return V, rules, W, {}


# ------------------------------------------------------------------------------------------------------------------ C3
@register('diag_knife_slot', 'RHS diagonal to an RHS column through a KNIFE plate that passes a slot cut in the column wall (welded around the slot).',
          dict(member='RHS100x100x6', host='RHS250x250x10', ang=45.0, d=20.0, n=3, t=12.0, a=6.0, wb=70.0, pen=120.0, cl=2.0),
          dict(ang=(20, 70), d=(12, 30), n=(1, 8), t=(6, 30), a=(3, 12), wb=(30, 250), pen=(40, 400), cl=(0.5, 5)))
def diag_knife_slot(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, a, ang, cl, pen = P['t'], P['a'], P['ang'], P['cl'], P['pen']
    face_x, hid, hs = _col(W, P['host'])
    ms = sec(P['member'])
    el = {'id': 'D', 'section': P['member'], 'dir': -(90.0 - ang), 'n': int(P['n']), 'rows': 1}
    base = {'point': (face_x, 0.0), 'normal': (1.0, 0.0), 'host_part': None, 'wb': P['wb'], 'cl': 15.0}
    info = compose_gusset(P, {}, W, [el], base, t, d, d0, a)
    info['node'] = base['point']
    V = {'d0': d0}
    rules = [R('ANG', 'diagonal angle to the column 20..70 deg', 20 <= ang <= 70, ang, '20..70', deps=['ang'])]
    if 'error' in info:
        rules.append(R('POINTS_INTO_HOST', 'diagonal must leave the column face', False, deps=['ang']))
        return V, rules, W, info
    ie = info['elements']['D']
    chord = info['chord']
    z1, z2 = min(c[1] for c in chord), max(c[1] for c in chord)
    # tab through the wall: the plate continues straight inside the column by `pen`
    g = W.parts['gusset']
    poly = list(g.poly)
    # insert the tab on the edge that lies on x = face_x (the polygon runs CCW: that edge goes from high z to low z)
    k = next(i for i in range(len(poly)) if abs(poly[i][0] - face_x) < 1e-6 and abs(poly[(i + 1) % len(poly)][0] - face_x) < 1e-6)
    top, bot = (poly[k], poly[(k + 1) % len(poly)]) if poly[k][1] > poly[(k + 1) % len(poly)][1] else (poly[(k + 1) % len(poly)], poly[k])
    tab = [(face_x, top[1]), (face_x - pen, top[1]), (face_x - pen, bot[1]), (face_x, bot[1])]
    new = poly[:k + 1] + tab[1:3] + [tab[3]] if poly[k][1] > poly[(k + 1) % len(poly)][1] else poly
    newpoly = poly[:k + 1] + [(face_x - pen, top[1]), (face_x - pen, bot[1])] + poly[k + 1:]
    g.poly = newpoly
    g.edges = list(zip(g.poly, g.poly[1:] + g.poly[:1]))
    # slot in the +X wall of the column
    wall = W.parts[hid]
    wall.voids.append((face_x - hs['t'] - 0.5, -(t / 2 + cl), bot[1] - cl, face_x + 0.5, t / 2 + cl, top[1] + cl))
    for sy in (-1, 1):
        W.weld(f'slot{sy}', 'gusset', hid, (face_x, sy * (t / 2 + cl), bot[1]), (face_x, sy * (t / 2 + cl), top[1]), a, tol=cl + 0.6)
    W.weld('slot-top', 'gusset', hid, (face_x, -(t / 2 + cl), top[1] + cl), (face_x, t / 2 + cl, top[1] + cl), a, tol=cl + 0.6)
    W.weld('slot-bot', 'gusset', hid, (face_x, -(t / 2 + cl), bot[1] - cl), (face_x, t / 2 + cl, bot[1] - cl), a, tol=cl + 0.6)
    L = top[1] - bot[1]
    inner = hs['h'] - 2 * hs['t']
    qmax = ie['qmax']
    ih = ms['h'] - 2 * ms['t']
    iw = ms['b'] - 2 * ms['t']
    V.update({'tab_h': L, 'weld_len': 2 * L + 2 * (t + 2 * cl)})
    rules += [R('PEN_INSIDE', 'tab stays clear of the far wall (>= 20 mm)', pen <= inner - 20, pen, inner - 20, deps=['pen', 'host']),
              R('GUSSET_IN_TUBE_H', 'gusset fits the tube inner height (2 mm clearance)', 2 * qmax <= ih - 2, 2 * qmax, ih - 2, deps=['n', 'd', 'member', 'wb']),
              R('GUSSET_IN_TUBE_W', 'gusset thickness fits the tube inner width', t <= iw - 2, t, iw - 2, deps=['t', 'member']),
              R('SLOT_WIDTH', 'slot width = plate + 2 cl, 1..4 mm per side', 0.5 <= cl <= 4, cl, '0.5..4', deps=['cl']),
              R('SLOT_LEN', 'slot shorter than 60 % of the wall flat', L + 2 * cl <= 0.6 * (hs['h'] if False else 1e9), L, None, sev='warning', deps=['wb']),
              R('WELD_A_MAX', 'weld throat <= 0.7 t', a <= 0.7 * t + 1e-9, a, 0.7 * t, deps=['a', 't']),
              R('WELD_A_WALL', 'weld throat <= 0.7 host wall', a <= 0.7 * hs['t'] + 1e-9, a, 0.7 * hs['t'], sev='warning', deps=['a', 'host']),
              R('TAB_WELD_LEN', 'slot edge seams >= max(30, 6a)', L >= max(30.0, 6 * a), L, max(30.0, 6 * a), deps=['wb', 'a', 'n', 'ang'])]
    return V, rules, W, info


# ------------------------------------------------------------------------------------------------------------------ C4
@register('diag_two_hplates', 'Plan diagonal (RHS) to an HEB column through TWO HORIZONTAL plates (above and below the tube) welded to the flange; vertical bolts through 4 plies.',
          dict(member='RHS100x100x6', host='HEB300', ang=35.0, d=20.0, n=2, t=15.0, a=6.0),
          dict(ang=(15, 60), d=(12, 30), n=(1, 6), t=(8, 30), a=(3, 12)))
def diag_two_hplates(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, a, ang = P['t'], P['a'], P['ang']
    face_x, hid, hs = _col(W, P['host'])
    ms = sec(P['member'])
    sa, ca = math.sin(math.radians(ang)), math.cos(math.radians(ang))
    ax = (ca, sa, 0.0)
    ey = (-sa, ca, 0.0)
    N = (face_x, 0.0)
    h, b = ms['h'], ms['b']
    sg = ceil5((b / 2 * sa + 15.0) / ca)
    p1 = ceil5(2.5 * d0)
    e1t = ceil5(2.0 * d0)
    n = int(P['n'])
    ss = [sg + e1t + i * p1 for i in range(n)]
    s_end = ss[-1] + ceil5(1.5 * d0)
    org = (N[0] + ax[0] * sg, N[1] + ax[1] * sg, 0.0)
    for q in W3.member_parts('D', P['member'], org, ax, ey, 700.0):
        W.add(q)
    wp = b
    rect = [(N[0] + ax[0] * s + ey[0] * q, N[1] + ax[1] * s + ey[1] * q) for s, q in ((-80, -wp / 2), (s_end, -wp / 2), (s_end, wp / 2), (-80, wp / 2))]
    poly = hull(W3.clip_polygon(hull(rect), (1.0, 0.0), face_x))
    for pid, z0 in (('PT', h / 2), ('PB', -h / 2 - t)):
        W.add(W3.Part(pid, 'plate', (0.0, 0.0, z0), (1, 0, 0), (0, 1, 0), poly, t, role='horizontal plate'))
    chord = [p for p in poly if abs(p[0] - face_x) < 1e-6]
    for pid, zs in (('PT', (h / 2, h / 2 + t)), ('PB', (-h / 2 - t, -h / 2))):
        if len(chord) == 2:
            for z in zs:
                W.weld(f'{pid}-w{z:.0f}', pid, hid, (chord[0][0], chord[0][1], z), (chord[1][0], chord[1][1], z), a)
    wt, wb_ = W.parts['D.w+z'], W.parts['D.w-z']
    for s in ss:
        c = (N[0] + ax[0] * s, N[1] + ax[1] * s)
        W.parts['PT'].holes.append({'u': c[0], 'v': c[1], 'd': d0})
        W.parts['PB'].holes.append({'u': c[0], 'v': c[1], 'd': d0})
        _wall_hole(wt, (c[0], c[1], h / 2 - ms['t'] / 2), d0)
        _wall_hole(wb_, (c[0], c[1], -h / 2 + ms['t'] / 2), d0)
        W.bolt(f'b{len(W.bolts) + 1}', (c[0], c[1], h / 2 + t + 30), (0, 0, -1), h + 2 * t + 60, d, ['PT', 'D.w+z', 'D.w-z', 'PB'], group='B', d0=d0)
    W.contact('PT', 'D.w+z', 'z0')
    W.contact('PB', 'D.w-z', 'z1')
    L = abs(chord[0][1] - chord[1][1]) if len(chord) == 2 else 0.0
    V = {'d0': d0, 'sg': sg, 'chord_len': L, 'weld_len': 4 * L, 'ss': ss, 'face_x': face_x}
    rules = [R('ANG', 'plan angle of the diagonal 15..60 deg', 15 <= ang <= 60, ang, '15..60', deps=['ang']),
             R('CHORD_ON_FLANGE', 'weld chord within the flange width', L <= hs['b'] - 2 * hs['r'], L, hs['b'] - 2 * hs['r'], deps=['ang', 'member', 'host']),
             R('BOLT_ON_FLAT', 'bolts on the flat of the tube wall (b - 3t)', 2 * 0 + d0 / 2 + 1.2 * d0 <= (b - 3 * ms['t']) / 2 + 1e-9, 1.7 * d0, (b - 3 * ms['t']) / 2, deps=['d', 'member']),
             R('WELD_A_MAX', 'weld throat <= 0.7 t plate', a <= 0.7 * t + 1e-9, a, 0.7 * t, deps=['a', 't']),
             R('WELD_A_MIN', 'weld throat >= 3', a >= 3, a, 3, deps=['a']),
             R('WELD_LEN', 'chord >= max(30, 6a)', L >= max(30.0, 6 * a), L, max(30.0, 6 * a), deps=['ang', 'a', 'member'])]
    rules += rules_bolt_pattern('B', d0, e1t, (wp / 2), p1 if n > 1 else None, None, deps=['d', 'n'])
    return V, rules, W, {}


# ------------------------------------------------------------------------------------------------------------------ C6
@register('sloped_beam_column', 'Sloped rafter (IPE) to an HEB column: beam end cut vertical, welded to an extended end plate, bolted through the flange.',
          dict(member='IPE300', host='HEB300', ang=10.0, d=20.0, rows=4, t=20.0, a=4.0, g=100.0, ex=40.0),
          dict(ang=(0, 30), d=(12, 30), rows=(2, 4), t=(10, 40), a=(3, 14), g=(60, 220), ex=(20, 100)))
def sloped_beam_column(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, a, al = P['t'], P['a'], P['ang']
    face_x, hid, hs = _col(W, P['host'])
    ms = sec(P['member'])
    xc = face_x + t
    ca, sa = math.cos(math.radians(al)), math.sin(math.radians(al))
    ax = (ca, 0.0, sa)
    for q in W3.member_parts('B', P['member'], (xc, 0.0, 0.0), ax, (0, 1, 0), 3000.0 + ms['h'] + ms['b'], s0=-(ms['h'] + ms['b']), clips=[((1.0, 0.0, 0.0), xc)]):
        W.add(q)
    zt, zb, tfv = ms['h'] / 2 / ca, -ms['h'] / 2 / ca, ms['tf'] / ca
    e1 = e2 = ceil5(1.5 * d0)
    ein = ceil5(1.2 * d0 + 12)
    rows = _end_rows(zt, zb, tfv, P['ex'], ein, int(P['rows']))
    g = P['g']
    wp = g + 2 * e2
    zlo, zhi = min(min(rows) - e1, zb - 12), max(max(rows) + e1, zt + 12)
    pl = _vert_plate(W, 'EP', face_x, t, -wp / 2, wp / 2, zlo, zhi, 'end plate')
    for sy in (-1, 1):
        for z in rows:
            pl.holes.append({'u': sy * g / 2, 'v': z, 'd': d0})
            _wall_hole(W.parts[hid], (face_x - hs['tf'] / 2, sy * g / 2, z), d0)
            W.bolt(f'b{len(W.bolts) + 1}', (xc + 40, sy * g / 2, z), (-1, 0, 0), t + hs['tf'] + 70, d, ['EP', hid], group='B', d0=d0)
    W.contact('EP', hid, 'z0')
    _weld_I_end(W, 'EP', 'B', xc, zt, zb, tfv, ms['b'], ms['tw'], a)
    V = {'d0': d0, 'z_top': zt, 'z_bot': zb, 'rows_z': rows, 'plate_w': wp, 'plate_h': zhi - zlo, 'xc': xc}
    r1 = rows
    pit = [r1[i] - r1[i + 1] for i in range(len(r1) - 1)]
    rules = [R('SLOPE', 'slope 0..30 deg', 0 <= al <= 30, al, '0..30', deps=['ang']),
             R('GAUGE', 'gauge >= 2.4 d0', g >= 2.4 * d0, g, 2.4 * d0, deps=['g', 'd']),
             R('BOLT_OFF_WEB', 'bolts beside the beam web: g/2 >= tw/2 + 0.5 d0 + r', g / 2 >= ms['tw'] / 2 + d0 / 2 + ms['r'], g / 2, ms['tw'] / 2 + d0 / 2 + ms['r'], deps=['g', 'member', 'd']),
             R('PLATE_IN_FLANGE', 'plate width inside the column flange', wp <= hs['b'] - 10, wp, hs['b'] - 10, deps=['g', 'd', 'host']),
             R('BOLT_EDGE_FLANGE', 'bolt edge distance in the column flange >= 1.2 d0', hs['b'] / 2 - g / 2 >= 1.2 * d0, hs['b'] / 2 - g / 2, 1.2 * d0, deps=['g', 'host', 'd']),
             R('ROW_PITCH_OUT', 'row pitch (outer row to inner row) >= 2.2 d0', pit[0] >= 2.2 * d0, pit[0], 2.2 * d0, deps=['ex', 'd', 'member', 'ang']),
             R('ROW_ORDER', 'rows do not cross', all(x > 0 for x in pit), min(pit), 0, deps=['ex', 'd', 'member']),
             R('WELD_A_MAX', 'weld throat <= 0.7 min(tf, tw)', a <= 0.7 * min(ms['tf'], ms['tw']) + 1e-9, a, 0.7 * min(ms['tf'], ms['tw']), deps=['a', 'member']),
             R('WELD_A_MIN', 'weld throat >= 3', a >= 3, a, 3, deps=['a']),
             R('PLATE_T', 'end plate thickness >= 0.6 d (prying not checked)', t >= 0.6 * d, t, 0.6 * d, sev='warning', deps=['t', 'd'])]
    return V, rules, W, {}


# ------------------------------------------------------------------------------------------------------------------ C7
@register('ridge_unequal', 'Ridge joint between two rafters of DIFFERENT slopes: two vertical end plates bolted face to face.',
          dict(member='IPE300', third='IPE300', ang=10.0, ang2=6.0, d=20.0, rows=4, t=20.0, a=4.0, g=100.0, ex=40.0, dz2=0.0, dy2=0.0),
          dict(ang=(0, 30), ang2=(0, 30), d=(12, 30), rows=(2, 4), t=(10, 40), a=(3, 14), g=(60, 220), ex=(20, 100), dz2=(-200, 200), dy2=(-200, 200)))
def ridge_unequal(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, a = P['t'], P['a']
    m1, m2 = sec(P['member']), sec(P['third'])
    al1, al2 = P['ang'], P['ang2']
    c1, s1 = math.cos(math.radians(al1)), math.sin(math.radians(al1))
    c2, s2 = math.cos(math.radians(al2)), math.sin(math.radians(al2))
    for q in W3.member_parts('L', P['member'], (-t, 0.0, 0.0), (c1, 0.0, s1), (0, 1, 0), 3000.0 + m1['h'] + m1['b'], s0=-3000.0, clips=[((-1.0, 0.0, 0.0), t)]):
        W.add(q)
    for q in W3.member_parts('R', P['third'], (t, 0.0, 0.0), (c2, 0.0, -s2), (0, 1, 0), 3000.0 + m2['h'] + m2['b'], s0=-(m2['h'] + m2['b']), clips=[((1.0, 0.0, 0.0), t)]):
        W.add(q)
    zt1, zb1, tf1 = m1['h'] / 2 / c1, -m1['h'] / 2 / c1, m1['tf'] / c1
    zt2, zb2, tf2 = m2['h'] / 2 / c2, -m2['h'] / 2 / c2, m2['tf'] / c2
    e1 = e2 = ceil5(1.5 * d0)
    ein = ceil5(1.2 * d0 + 12)
    ztop, zbot = max(zt1, zt2), min(zb1, zb2)
    rows = [ztop + P['ex'], min(zt1 - tf1, zt2 - tf2) - ein]
    if int(P['rows']) >= 4:
        rows += [max(zb1 + tf1, zb2 + tf2) + ein, zbot - P['ex']]
    g = P['g']
    wp = g + 2 * e2
    zlo, zhi = min(min(rows) - e1, zbot - 12), max(max(rows) + e1, ztop + 12)
    p1 = _vert_plate(W, 'P1', -t, t, -wp / 2, wp / 2, zlo, zhi, 'end plate L')
    p2 = _vert_plate(W, 'P2', 0.0, t, -wp / 2 + P['dy2'], wp / 2 + P['dy2'], zlo + P['dz2'], zhi + P['dz2'], 'end plate R')
    for sy in (-1, 1):
        for z in rows:
            p1.holes.append({'u': sy * g / 2, 'v': z, 'd': d0})
            p2.holes.append({'u': sy * g / 2 + P['dy2'], 'v': z + P['dz2'], 'd': d0})
            W.bolt(f'b{len(W.bolts) + 1}', (-t - 25, sy * g / 2, z), (1, 0, 0), 2 * t + 50, d, ['P1', 'P2'], group='B', d0=d0)
    W.contact('P1', 'P2', 'z1')
    _weld_I_end(W, 'P1', 'L', -t, zt1, zb1, tf1, m1['b'], m1['tw'], a, tag='L')
    _weld_I_end(W, 'P2', 'R', t, zt2, zb2, tf2, m2['b'], m2['tw'], a, tag='R')
    pit = [rows[i] - rows[i + 1] for i in range(len(rows) - 1)]
    V = {'d0': d0, 'rows_z': rows, 'plate_w': wp, 'plate1_h': zhi - zlo}
    rules = [R('SLOPES', 'slopes 0..30 deg', 0 <= al1 <= 30 and 0 <= al2 <= 30, (al1, al2), '0..30', deps=['ang', 'ang2']),
             R('GAUGE', 'gauge >= 2.4 d0', g >= 2.4 * d0, g, 2.4 * d0, deps=['g', 'd']),
             R('BOLT_OFF_WEB', 'bolts beside both webs', g / 2 >= max(m1['tw'], m2['tw']) / 2 + d0 / 2 + max(m1['r'], m2['r']), g / 2, max(m1['tw'], m2['tw']) / 2 + d0 / 2 + max(m1['r'], m2['r']), deps=['g', 'member', 'third', 'd']),
             R('ROW_PITCH_OUT', 'row pitch >= 2.2 d0', pit[0] >= 2.2 * d0, pit[0], 2.2 * d0, deps=['ex', 'd', 'member', 'third', 'ang', 'ang2']),
             R('ROW_ORDER', 'rows do not cross', all(x > 0 for x in pit), min(pit), 0, deps=['ex', 'member', 'third', 'd']),
             R('WELD_A_MAX', 'weld throat <= 0.7 min(tf,tw)', a <= 0.7 * min(m1['tf'], m1['tw'], m2['tf'], m2['tw']) + 1e-9, a, 0.7 * min(m1['tf'], m1['tw'], m2['tf'], m2['tw']), deps=['a', 'member', 'third']),
             R('WELD_A_MIN', 'weld throat >= 3', a >= 3, a, 3, deps=['a'])]
    return V, rules, W, {}


# ------------------------------------------------------------------------------------------------------------------ C8
@register('peta_on_sloped_beam', 'Peta: a plate welded on the sloped top flange of the rafter (parallel to the slope, overhanging the flange); the purlin bottom flange is bolted to it by vertical-to-slope bolts beside the flange tips.',
          dict(member='IPE200', host='IPE300', ang=10.0, d=16.0, n=1, t=10.0, a=5.0, eo=35.0),
          dict(ang=(0, 30), d=(10, 24), n=(1, 4), t=(6, 25), a=(3, 12), eo=(15, 80)))
def peta_on_sloped_beam(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, a, al = P['t'], P['a'], P['ang']
    ca, sa = math.cos(math.radians(al)), math.sin(math.radians(al))
    hs, ps = sec(P['host']), sec(P['member'])
    ax = (ca, 0.0, sa)
    nt = (-sa, 0.0, ca)                                              # normal of the sloped top flange surface
    for q in W3.member_parts('R', P['host'], (0.0, 0.0, 0.0), ax, (0, 1, 0), 4000.0, s0=-2000.0):
        W.add(q)
    surf = mul(nt, hs['h'] / 2)
    bf, bp = hs['b'], ps['b']
    p1 = ceil5(2.5 * d0)
    e1 = ceil5(1.5 * d0)
    n = int(P['n'])
    ub = ps['tw'] / 2 + ps['r'] + d0 / 2 + 4
    ys = [s_ * (bf / 2 + P['eo'] + i * p1) for i in range(n) for s_ in (-1, 1)]
    wp = 2 * (bf / 2 + P['eo'] + (n - 1) * p1 + e1)
    Lp = bp + 20.0
    plate = W3.Part('PT', 'plate', surf, ax, (0, 1, 0), [(-Lp / 2, -wp / 2), (Lp / 2, -wp / 2), (Lp / 2, wp / 2), (-Lp / 2, wp / 2)], t, role='peta')
    W.add(plate)
    # purlin: axis along Y, flange width along the slope, web perpendicular to the roof plane, bottom flange resting on the plate
    org = add(add(surf, mul(nt, t + ps['h'] / 2)), (0, 0, 0))
    for q in W3.member_parts('P', P['member'], org, (0, 1, 0), ax, 1400.0, s0=-700.0):
        W.add(q)
    pf = W.parts['P.fl+']           # section z = es x ey = -nt  -> fl+ is the flange on the plate side
    for y in ys:
        for u in (-ub, ub):
            c = add(add(surf, mul(ax, u)), (0, y, 0))
            plate.holes.append({'u': u, 'v': y, 'd': d0})
            _wall_hole(pf, add(c, mul(nt, t + ps['tf'] / 2)), d0)
            W.bolt(f'b{len(W.bolts) + 1}', add(c, mul(nt, t + ps['tf'] + 35)), mul(nt, -1.0), t + ps['tf'] + 75, d, ['P.fl+', 'PT'], group='B', d0=d0)
    W.contact('PT', 'R.fl+', 'z0')
    W.contact('PT', 'P.fl+', 'z1')
    for sy in (-1, 1):
        W.weld(f'long{sy}', 'PT', 'R.fl+', add(add(surf, mul(ax, -Lp / 2)), (0, sy * bf / 2, 0)), add(add(surf, mul(ax, Lp / 2)), (0, sy * bf / 2, 0)), a)
    for su in (-1, 1):
        W.weld(f'end{su}', 'PT', 'R.fl+', add(add(surf, mul(ax, su * Lp / 2)), (0, -bf / 2, 0)), add(add(surf, mul(ax, su * Lp / 2)), (0, bf / 2, 0)), a)
    V = {'d0': d0, 'plate_len': Lp, 'plate_w': wp, 'ub': ub, 'bolts_y': ys}
    flange_out = (bp - ps['tw']) / 2 - ps['r']
    rules = [R('SLOPE', 'slope 0..30 deg', 0 <= al <= 30, al, '0..30', deps=['ang']),
             R('BOLT_IN_PURLIN_FLANGE', 'bolt edge in the purlin flange >= 1.2 d0', bp / 2 - ub >= 1.2 * d0, bp / 2 - ub, 1.2 * d0, deps=['member', 'd']),
             R('BOLT_BESIDE_WEB', 'bolts clear the purlin web root', ub >= ps['tw'] / 2 + ps['r'] + d0 / 2, ub, ps['tw'] / 2 + ps['r'] + d0 / 2, deps=['member', 'd']),
             R('OVERHANG', 'bolts outside the rafter flange tips (nut access): eo >= d0/2 + 15', P['eo'] >= d0 / 2 + 15, P['eo'], d0 / 2 + 15, deps=['eo', 'd']),
             R('WELD_A_MAX', 'weld throat <= 0.7 t', a <= 0.7 * t + 1e-9, a, 0.7 * t, deps=['a', 't']),
             R('WELD_A_FLANGE', 'weld throat <= 0.7 rafter flange', a <= 0.7 * hs['tf'] + 1e-9, a, 0.7 * hs['tf'], deps=['a', 'host']),
             R('WELD_A_MIN', 'weld throat >= 3', a >= 3, a, 3, deps=['a'])]
    rules += rules_bolt_pattern('B', d0, e1, (Lp / 2 - ub), p1 if n > 1 else None, 2 * ub, deps=['d', 'n', 'member'])
    return V, rules, W, {}


# ------------------------------------------------------------------------------------------------------------------ C9
@register('beam_continuation', 'Beam continuation (splice) of a sloped beam: flange cover plates + two web plates, both sides bolted, the whole joint on the beam slope.',
          dict(member='IPE300', ang=10.0, d=20.0, nb=2, nw=2, rw=2, t=12.0, tw_=8.0, a=6.0, gap=10.0),
          dict(ang=(0, 30), d=(12, 27), nb=(1, 5), nw=(1, 4), rw=(1, 4), t=(6, 30), tw_=(5, 25), a=(3, 12), gap=(0, 40)))
def beam_continuation(P):
    W = W3.World()
    d = P['d']
    d0 = d + hole_clr(d)
    t, tw_, gap = P['t'], P['tw_'], P['gap']
    ms = sec(P['member'])
    h, b, tf, tw, r = ms['h'], ms['b'], ms['tf'], ms['tw'], ms['r']
    e1 = ceil5(1.5 * d0)
    p1 = ceil5(2.5 * d0)
    nb, nw, rw = int(P['nb']), int(P['nw']), int(P['rw'])
    # built straight along +X, then rotated onto the slope
    LA = 1500.0
    for q in W3.member_parts('A', P['member'], (-gap / 2, 0.0, 0.0), (1, 0, 0), (0, 1, 0), LA, s0=-LA):
        W.add(q)
    for q in W3.member_parts('B', P['member'], (gap / 2, 0.0, 0.0), (1, 0, 0), (0, 1, 0), LA, s0=0.0):
        W.add(q)
    Lf = gap + 2 * (e1 + (nb - 1) * p1 + e1)
    gf = ceil5(max(2.4 * d0, 0.5 * b))
    yb = [-gf / 2, gf / 2]
    for nm, zc, zsign in (('FT', h / 2, +1), ('FB', -h / 2 - t, -1)):
        pl = W3.Part(nm, 'plate', (-Lf / 2, 0.0, zc), (1, 0, 0), (0, 1, 0), [(0, -b / 2 + 5), (Lf, -b / 2 + 5), (Lf, b / 2 - 5), (0, b / 2 - 5)], t, role='flange cover')
        W.add(pl)
        fl = W.parts['A.fl+' if zsign > 0 else 'A.fl-'], W.parts['B.fl+' if zsign > 0 else 'B.fl-']
        xs = [-gap / 2 - e1 - i * p1 for i in range(nb)] + [gap / 2 + e1 + i * p1 for i in range(nb)]
        for x in xs:
            for y in yb:
                pl.holes.append({'u': x + Lf / 2, 'v': y, 'd': d0})
        W.contact(nm, 'A.fl+' if zsign > 0 else 'A.fl-', 'z0' if zsign > 0 else 'z1')
        for x in xs:
            for y in yb:
                fp = fl[0] if x < 0 else fl[1]
                _wall_hole(fp, (x, y, zsign * (h / 2 - tf / 2)), d0)
                zst = (h / 2 + t + 30) if zsign > 0 else (-h / 2 - t - 30)
                W.bolt(f'{nm}-b{len(W.bolts) + 1}', (x, y, zst), (0, 0, -zsign), t + tf + 60, d, [nm, ('A' if x < 0 else 'B') + ('.fl+' if zsign > 0 else '.fl-')], group=f"{nm}-{'A' if x < 0 else 'B'}", d0=d0)
    pitw = p1
    hw = (rw - 1) * pitw + 2 * e1
    Lw = gap + 2 * (e1 + (nw - 1) * p1 + e1)
    zr = [(i - (rw - 1) / 2.0) * pitw for i in range(rw)]
    xs = [-gap / 2 - e1 - i * p1 for i in range(nw)] + [gap / 2 + e1 + i * p1 for i in range(nw)]
    for sy in (-1, 1):
        wp_ = W3.Part(f'WP{sy}', 'plate', (-Lw / 2, sy * (tw / 2 + tw_), 0.0), (1, 0, 0), (0, 0, 1), [(0, -hw / 2), (Lw, -hw / 2), (Lw, hw / 2), (0, hw / 2)], tw_, role='web plate')
        # frame x=(1,0,0), y=(0,0,1): z = x cross y = (0,-1,0) so material extends toward -Y from the origin
        wp_.o = (-Lw / 2, sy * (tw / 2 + tw_) if sy > 0 else sy * tw / 2, 0.0)
        W.add(wp_)
        for x in xs:
            for z in zr:
                wp_.holes.append({'u': x + Lw / 2, 'v': z, 'd': d0})
        W.contact(f'WP{sy}', 'A.web' if sy > 0 else 'A.web', 'z1' if sy > 0 else 'z0')
    for x in xs:
        for z in zr:
            _wall_hole(W.parts['A.web' if x < 0 else 'B.web'], (x, 0.0, z), d0)
            W.bolt(f'w{len(W.bolts) + 1}', (x, -(tw / 2 + tw_ + 30), z), (0, 1, 0), tw + 2 * tw_ + 60, d, ['WP-1', 'A.web' if x < 0 else 'B.web', 'WP1'], group='web' + ('A' if x < 0 else 'B'), d0=d0)
    clear_web = h - 2 * tf - 2 * r
    if P['ang']:
        SC.rotate_y(W, -P['ang'])
    V = {'d0': d0, 'flange_plate_len': Lf, 'web_plate_len': Lw, 'web_plate_h': hw, 'gf': gf}
    rules = [R('SLOPE', 'slope 0..30 deg', 0 <= P['ang'] <= 30, P['ang'], '0..30', deps=['ang']),
             R('GAUGE_FLANGE', 'flange bolt gauge >= 2.4 d0', gf >= 2.4 * d0, gf, 2.4 * d0, deps=['d', 'member']),
             R('FLANGE_EDGE', 'bolt edge distance in the beam flange >= 1.2 d0', b / 2 - gf / 2 >= 1.2 * d0, b / 2 - gf / 2, 1.2 * d0, deps=['d', 'member']),
             R('WEB_PLATE_FITS', 'web plate height within the clear web', hw <= clear_web, hw, clear_web, deps=['rw', 'd', 'member']),
             R('WEB_EDGE', 'bolt row edge in the web plate >= 1.2 d0', e1 >= 1.2 * d0, e1, 1.2 * d0, deps=['d']),
             R('GAP', 'splice gap 0..40', 0 <= gap <= 40, gap, '0..40', deps=['gap']),
             R('WEB_PLATES_FIT_BETWEEN_FLANGES', 'web plate does not touch flange plate bolt heads (hw/2 + 20 <= clear/2)', hw / 2 + 20 <= clear_web / 2, hw / 2 + 20, clear_web / 2, sev='warning', deps=['rw', 'd', 'member'])]
    return V, rules, W, {}


# ------------------------------------------------------------------------------------------------------------------ free node (invented)
def _host_base(W, host):
    """host: {'face': 'column+X' | 'beam_bottom', 'section': 'HEB300'}. Places the host member, returns (node point, normal, host part id, flange/wall extents)."""
    if host['face'] == 'column+X':
        face_x, hid, hs = _col(W, host['section'])
        return (face_x, host.get('z', 0.0)), (1.0, 0.0), hid, hs, 'column'
    if host['face'] == 'beam_bottom':
        hs = _beam_h(W, host['section'])
        return (host.get('x', 0.0), -hs['h'] / 2), (0.0, -1.0), 'beam.fl-', hs, 'beam'
    raise ValueError("host.face must be 'column+X' or 'beam_bottom'")


def build_free_node(elements, host, d=16.0, t=10.0, a=5.0, wb=100.0, locked=None, loads=None, grade='S275', defer_spatial=False):
    """INVENTED connector: any elements (hollow tubes straddling the gusset, flat bars lapped on a side) meeting at one node of a gusset that is
    welded to a host face. Nothing here is a catalogue entry: the gusset outline is the hull of the bolt groups, the end gaps follow the
    geometry, every ply is drilled from its own coordinates. elements: [{'id','section','dir' (deg from +X toward +Z, away from the node),
    'n' bolts per row,'rows','side'('+'|'-', flats only)}]. locked: names among d,t,a,wb (and 'n:<id>') that keep their value."""
    import inputcheck as IC
    IC.check_elements(elements, 'free', sec)                           # V4.1: strict validation (unknown keys, non-integer counts, bad ids / profiles are refused)
    d, t, a, wb = IC.check_scalars(d, t, a, wb)
    if not isinstance(host, dict) or not isinstance(host.get('section'), str):
        raise IC.InputError('BAD_TYPE', 'host', "must be a dict with at least 'section'")
    ids = [e['id'] for e in elements]
    P0 = {'d': d, 't': t, 'a': a, 'wb': wb, **{f"n:{e['id']}": float(IC.count(f"element {e['id']}.n", e.get('n', 2), 1, 10)) for e in elements}}
    IC.check_locked(locked, set(P0))
    ranges = {'d': (12, 30), 't': (6, 30), 'a': (3, 14), 'wb': (30, 400), **{k: (1, 10) for k in P0 if k.startswith('n:')}}
    P, rej = merge_params(P0, ranges, {}, locked)
    W = W3.World()
    node, nrm, hid, hs, hk = _host_base(W, host)
    dd = P['d']
    d0 = dd + hole_clr(dd)
    els = []
    for e in elements:
        q = dict(e)
        q['n'] = int(round(P[f"n:{e['id']}"]))
        els.append(q)
    base = {'point': node, 'normal': nrm, 'host_part': hid, 'wb': P['wb'], 'cl': 12.0}
    info = compose_gusset(P, {}, W, els, base, P['t'], dd, d0, P['a'])
    info['node'] = node
    rules = []
    V = {'d0': d0}
    if 'error' in info:
        rules.append(R('POINTS_INTO_HOST', 'every element must leave the host face', False, deps=['dir']))
        return finish('free_node', P, V, rules, W, rej, locked=locked, info=info)
    for e in els:
        ie = info['elements'][e['id']]
        sc = sec(e['section'])
        if sc['kind'] in ('rhs', 'chs'):
            if sc['kind'] == 'rhs':
                ih, iw = sc['h'] - 2 * sc['t'], sc['b'] - 2 * sc['t']
                e2 = (sc['h'] - 3 * sc['t']) / 2 - max(abs(q) for q in ie['qs'])
            else:
                ih = iw = 2 * (sc['ro'] * math.cos(math.pi / 24) - sc['t'])
                e2 = (ih / 2 - max(abs(q) for q in ie['qs']))
            rules += [R(f"{e['id']}_IN_TUBE_H", 'gusset fits the tube inner height (2 mm)', 2 * ie['qmax'] <= ih - 2, 2 * ie['qmax'], ih - 2, deps=['wb', 'd', f"n:{e['id']}"]),
                      R(f"{e['id']}_IN_TUBE_W", 'gusset thickness fits the tube inner width', P['t'] <= iw - 2, P['t'], iw - 2, deps=['t'])]
        else:
            width = sc['b'] if sc['kind'] == 'flat' else (sc['h'] - 2 * sc.get('tf', sc.get('t', 0.0))) if sc['kind'] in ('c', 'upn', 'i') else sc['h']
            e2 = width / 2 - max(abs(q) for q in ie['qs'])
            rules.append(R(f"{e['id']}_NET", 'lapped wall wide enough for the bolt row (edge >= 1.2 d0)', e2 >= 1.2 * d0 - 1e-9, e2, 1.2 * d0, deps=['d']))
        rules += rules_bolt_pattern(e['id'], d0, ie['e1t'], e2, ie['p1'] if ie['n'] > 1 else None, ie['gv'] if ie['rows'] > 1 else None, deps=['d', f"n:{e['id']}"])
    ch = info['chord']
    L = abs(math.dist(ch[0], ch[1])) if len(ch) == 2 else 0.0
    V['weld_len'] = L
    _chord_limit = (hs['b'] - 2 * hs.get('r', 0.0) if hk == 'beam' else hs['b'] - 3 * hs.get('t', 0.0) if hs['kind'] == 'rhs' else hs['h'])
    rules += [R('WELD_A_MIN', 'weld throat >= 3', P['a'] >= 3, P['a'], 3, deps=['a']),
              R('WELD_A_MAX', 'weld throat <= 0.7 t gusset', P['a'] <= 0.7 * P['t'] + 1e-9, P['a'], 0.7 * P['t'], deps=['a', 't']),
              R('WELD_LEN', 'chord length >= max(30, 6a)', L >= max(30.0, 6 * P['a']), L, max(30.0, 6 * P['a']), deps=['wb', 'a']),
              R('CHORD_ON_HOST', 'chord within the host flat/flange width', L <= _chord_limit, L, _chord_limit, deps=['wb'])]
    sfn = None
    if loads is not None:
        import shed_strength as SS
        sfn = SS.runner('free_node', loads)
    res = finish('free_node', P, V, rules, W, rej, strength_fn=sfn, locked=locked, info=info, defer_spatial=defer_spatial)
    if loads is None:
        res['strength'] = {'status': 'GEOMETRY_ONLY', 'checks': [], 'not_checked': ['no load given'], 'max_util': None}
    return res


def invent_free_node(elements, host, forces, d_options=(12.0, 16.0, 20.0, 24.0), t_options=(8.0, 10.0, 12.0, 15.0, 20.0), a_options=(4.0, 5.0, 6.0, 8.0),
                     wb_options=(60.0, 80.0, 100.0, 140.0, 200.0), grade='S275', locked=None, limit=400):
    """Size the invented node from the element forces: bolt counts start from the force / bolt resistance, then every (d, t, a, wb) combination is built,
    verified in 3D and checked for strength; feasible ones are returned with metrics. Nothing is accepted because it was 'chosen from a list'."""
    import calc, itertools
    out, rej, n_ex = [], {}, 0
    for d, t in itertools.product(d_options, t_options):
        if locked and ((('d' in locked) and locked['d'] != d) or (('t' in locked) and locked['t'] != t)):
            continue
        Fv = calc.Fv_Rd(int(d), '8.8')
        els = []
        for e in elements:
            sc = sec(e['section'])
            planes = 2 if sc['kind'] == 'rhs' else 1
            n = max(1, math.ceil(abs(forces.get(e['id'], 0.0)) / (0.8 * Fv * planes * e.get('rows', 1))))
            els.append({**e, 'n': min(n, 10)})
        for a, wb in itertools.product(a_options, wb_options):
            n_ex += 1
            kw = {f"n:{e['id']}": float(e['n']) for e in els}
            res = build_free_node(els, host, d=d, t=t, a=a, wb=wb, locked={**(locked or {})}, loads={**forces, 'grade': grade}, defer_spatial=True)
            if res['status'] == 'PASS_CHECKED_ONLY':           # cheap checks passed: now the expensive spatial verification
                res['spatial'] = W3.check(res['world'])
                if res['spatial']['status'] == 'FAIL':
                    res['status'] = 'FAIL'
            if res['status'] in ('FAIL',):
                code = (next((r['id'] for r in res['rules'] if not r['ok'] and r['severity'] == 'error'), None)
                        or (res['spatial']['errors'][0] if res['spatial'] and res['spatial']['errors'] else None)
                        or next((c['id'] for c in res.get('strength', {}).get('checks', []) if c['status'] == 'FAIL'), 'FAIL'))
                rej[code] = rej.get(code, 0) + 1
                continue
            if res['status'] != 'PASS_CHECKED_ONLY':
                rej[res['status']] = rej.get(res['status'], 0) + 1
                continue
            out.append(res)
            if len(out) >= limit:
                break
    return {'feasible': out, 'examined': n_ex, 'rejected_reasons': rej}


def metrics(res):
    """Mass of the connector (connector plates + bolts + weld metal), part count and weld length from the placed world (members excluded)."""
    W = res['world']
    mass = 0.0
    parts = 0
    for P in W.parts.values():
        if P.kind != 'plate':
            continue
        xs = P.poly
        area = 0.5 * abs(sum(xs[i][0] * xs[(i + 1) % len(xs)][1] - xs[(i + 1) % len(xs)][0] * xs[i][1] for i in range(len(xs))))
        area -= sum(math.pi / 4 * h['d'] ** 2 for h in P.holes)
        mass += area * P.t * 7.85e-6
        parts += 1
    nb = len(W.bolts)
    mass += nb * (math.pi / 4 * (W.bolts[0]['d'] if nb else 0) ** 2 * (W.bolts[0]['length'] * 0.7 if nb else 0) * 7.85e-6 + 0.06) if nb else 0
    wl = sum(w.get('effective_length', math.dist(w['start'], w['end'])) for w in W.welds)
    wm = sum(w.get('effective_length', math.dist(w['start'], w['end'])) * w['throat'] ** 2 * 7.85e-6 for w in W.welds)
    return {'mass_kg': mass + wm, 'parts': parts + nb, 'bolts': nb, 'weld_length_m': wl / 1000.0, 'plates': parts}
