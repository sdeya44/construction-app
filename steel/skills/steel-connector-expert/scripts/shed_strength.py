#!/usr/bin/env python3
"""shed_strength.py - wires the PLACED geometry of each shed connector (shed.py) into strength_world. One function per connector;
every force is a world vector applied at a world point, every geometric input is read from the world model. Never an approval."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import calc
import world3d as W3
import strength_world as SW
from world3d import add, sub, mul, dot, cross, unit, norm
from shed_core import sec

NC_COMMON = ['prying and bending of the connected plates (T-stub modes)', 'supporting member local effects (wall/flange bending, web crushing, punching)',
             'buckling of members and plates in compression', 'block tearing of plies', 'fatigue', 'weld fabrication access and sequence',
             'slip resistance / preloading', 'combined stiffness and rotation capacity', 'erection stability']


def _grades(loads, ids):
    g = loads.get('grade', 'S275')
    return {i: loads.get('grades', {}).get(i, g) for i in ids}


def _chord_width(poly, a, np_, N, s):
    cl = W3.clip_polygon(poly, a, a[0] * N[0] + a[1] * N[1] + s - 0.5)
    cl = W3.clip_polygon(cl, (-a[0], -a[1]), -(a[0] * N[0] + a[1] * N[1] + s + 0.5))
    qs = [(p[0] - N[0]) * np_[0] + (p[1] - N[1]) * np_[1] for p in cl]
    return (max(qs) - min(qs)) if qs else 0.0


def _lap_t(ie):
    import profiles
    s = sec(ie['section'])
    return s['t'] if s['kind'] == 'flat' else profiles.lap_info(s)['t']


def _gusset(name, res, loads):
    """Elements bolted to a gusset welded to a host face: F per element id along its axis (tension +)."""
    W, info, P, V = res['world'], res['info'], res['params'], res['values']
    d0 = V['d0']
    grade = loads.get('grade', 'S275')
    parts, Ftot, Mx = [], (0.0, 0.0, 0.0), (0.0, 0.0, 0.0)
    node = res['info']['node']
    nc = list(NC_COMMON)
    tload = ''
    for eid, ie in info['elements'].items():
        F = float(loads.get(eid, 0.0))
        if F == 0.0:
            continue
        a3 = (ie['a'][0], 0.0, ie['a'][1])
        Fv = mul(a3, F)
        ysd = 0.0
        lapped = ie['kind'] in ('flat', 'c', 'z', 'upn', 'l', 'i')
        if lapped:
            tb = _lap_t(ie)
            ysd = (P['t'] / 2 + tb / 2) * (1 if ie['side'] == '+' else -1)
        Pf = (node[0], ysd, node[1])
        ids = W.bolts and [b for b in W.bolts if b['group'] == eid][0]['plies']
        parts.append(SW.bolt_group_check(W, eid, Fv, Pf, (0, 1, 0), ie['planes'], _grades(loads, ids), bolt_grade=loads.get('bolt_grade', '8.8'), id=eid, support_ply='gusset' if lapped else None, skip_bearing=tuple(p for p in ids if ie['kind'] == 'chs' and p != 'gusset')))
        if ie['kind'] == 'chs':
            nc.append(f'{eid}: bearing on the CHS wall NOT examined - the tube is tessellated in the 3D model, edge distances measured on a facet are not those of the curved wall')
        sc = sec(ie['section'])
        if F > 0:
            if ie['kind'] in ('flat', 'rhs'):
                parts.append({'checks': [SW.net_section('flat' if ie['kind'] == 'flat' else 'rhs', sc, ie['rows'], d0, F, grade, id=eid + ':net')]})
            elif lapped:
                import profiles
                li = profiles.lap_info(sc)
                parts.append({'checks': [SW.net_section('flat', {'b': li['width'], 't': li['t'], 'h': li['t'], 'kind': 'flat'}, ie['rows'], d0, F, grade, id=eid + ':net-lapped-wall')]})
                nc.append(f"{eid}: net section of the LAPPED WALL only ({ie['kind']}); the other walls are ignored (conservative) and shear lag / thin-wall effects are not examined")
            else:
                nc.append(f"{eid}: net section of a {ie['kind']} element NOT examined")
            Lw = ie['ss'][-1] - ie['ss'][0]
            cw = _chord_width(info['polygon'], ie['a'], ie['np'], node, ie['ss'][0])
            parts.append({'checks': [SW.whitmore(P['t'], ie['gv'], ie['rows'], Lw, cw, d0, F, grade, id=eid + ':whitmore', e_edge=math.ceil(1.5 * d0 / 5.0) * 5.0)]})
        else:
            nc.append(f'{eid}: compression - buckling of the element and of the gusset (Whitmore) NOT examined')
        Ftot = add(Ftot, Fv)
        Mx = add(Mx, cross(sub(Pf, (node[0], 0.0, node[1])), Fv))
        tload += f'{eid}:{F:g} N '
    if not parts:
        raise ValueError('loads: give a non-zero force for at least one element id ' + str(list(info['elements'])))
    wids = [w['id'] for w in W.welds if w['id'].startswith('gusset-w') or w['id'].startswith('slot')]
    if wids:
        parts.append(SW.weld_group_check(W, wids, Ftot, (node[0], 0.0, node[1]), grade, M_extra=Mx, n_hint=(1, 0, 0) if abs(node[1]) < 1e-9 or True else None, id='host-weld'))
    return SW.combine(parts, nc, load_note=tload)


def _node3d(name, res, loads):
    """Spatial node: every element's bolt group is checked at its own world position and direction; every lug's weld group carries the vector sum of
    the forces of its elements (moment about the lug node point)."""
    W, info, P, V = res['world'], res['info'], res['params'], res['values']
    d0, grade = V['d0'], loads.get('grade', 'S275')
    parts, nc, tload = [], list(NC_COMMON), ''
    per_group = {}
    for eid, ie in info['elements'].items():
        F = float(loads.get(eid, 0.0))
        if F == 0.0:
            continue
        g = info['groups'][ie['group']]
        Rm, pt, Nn = g['R'], g['origin'], g['N']
        a3 = ie['axis3']
        Fv = mul(a3, F)
        lapped = ie['kind'] in ('flat', 'c', 'z', 'upn', 'l', 'i')
        ysd = 0.0
        if lapped:
            ysd = (P['t'] / 2 + _lap_t(ie) / 2) * (1 if ie['side'] == '+' else -1)
        Yw = tuple(Rm[i][1] for i in range(3))
        Pf = add(pt, mul(Yw, ysd))
        ids = [b for b in W.bolts if b['group'] == eid][0]['plies']
        gus = f"{ie['group']}.gusset"
        parts.append(SW.bolt_group_check(W, eid, Fv, Pf, Yw, ie['planes'], _grades(loads, ids), bolt_grade=loads.get('bolt_grade', '8.8'), id=eid,
                                         support_ply=gus if lapped else None, skip_bearing=tuple(p for p in ids if ie['kind'] == 'chs' and p != gus)))
        if ie['kind'] == 'chs':
            nc.append(f'{eid}: bearing on the CHS wall NOT examined (tessellated tube)')
        sc = sec(ie['section'])
        if F > 0:
            if ie['kind'] in ('flat', 'rhs'):
                parts.append({'checks': [SW.net_section('flat' if ie['kind'] == 'flat' else 'rhs', sc, ie['rows'], d0, F, grade, id=eid + ':net')]})
            elif lapped:
                import profiles
                li = profiles.lap_info(sc)
                parts.append({'checks': [SW.net_section('flat', {'b': li['width'], 't': li['t'], 'h': li['t'], 'kind': 'flat'}, ie['rows'], d0, F, grade, id=eid + ':net-lapped-wall')]})
                nc.append(f"{eid}: net section of the LAPPED WALL only ({ie['kind']}); other walls ignored (conservative); thin-wall effects not examined")
            else:
                nc.append(f"{eid}: net section of a {ie['kind']} element NOT examined")
            Lw = ie['ss'][-1] - ie['ss'][0]
            cw = _chord_width(g['polygon'], ie['a'], ie['np'], (0.0, 0.0), ie['ss'][0])
            parts.append({'checks': [SW.whitmore(P['t'], ie['gv'], ie['rows'], Lw, cw, d0, F, grade, id=eid + ':whitmore', e_edge=math.ceil(1.5 * d0 / 5.0) * 5.0)]})
        else:
            nc.append(f'{eid}: compression - buckling of the element and the lug NOT examined')
        pg = per_group.setdefault(ie['group'], {'F': (0.0, 0.0, 0.0), 'M': (0.0, 0.0, 0.0), 'pt': pt, 'N': Nn})
        pg['F'] = add(pg['F'], Fv)
        pg['M'] = add(pg['M'], cross(sub(Pf, pt), Fv))
        tload += f'{eid}:{F:g} N '
    if not parts:
        raise ValueError('loads: give a non-zero force for at least one element id ' + str(list(info['elements'])))
    for gid, pg in per_group.items():
        wids = [w['id'] for w in W.welds if w['id'].startswith(f'{gid}.gusset-w')]
        if wids:
            parts.append(SW.weld_group_check(W, wids, pg['F'], pg['pt'], grade, M_extra=pg['M'], n_hint=pg['N'], id=f'{gid}-host-weld'))
    return SW.combine(parts, nc, load_note=tload)


def _endplate_I(res, loads, plate, bp_list, n_s, group, Pf, F, M, pivot, grades, weld_prefix=None):
    pass


def _diag_endplate(name, res, loads):
    W, P, V = res['world'], res['params'], res['values']
    ang = P['ang']
    sa, ca = math.sin(math.radians(ang)), math.cos(math.radians(ang))
    F = float(loads['F'])
    Fv = mul((sa, 0.0, -ca), F)
    Pf = (V['xc'], 0.0, 0.0)
    g = _grades(loads, ['EP', 'col.fl-'])
    parts = [SW.bolt_group_check(W, 'B', Fv, Pf, (1, 0, 0), 1, g, bolt_grade=loads.get('bolt_grade', '8.8'), id='B', support_ply='col.fl-'),
             SW.weld_group_check(W, ['Wtop', 'Wbot', 'Wl', 'Wr'], Fv, Pf, loads.get('grade', 'S275'), id='tube-weld')]
    if F > 0:
        sc = sec(P['member'])
        parts.append({'checks': [SW.net_section('rhs', sc, 0 + 1, 0.0, F, loads.get('grade', 'S275'), id='tube:section')]})
    return SW.combine(parts, NC_COMMON + ['column flange bending under the bolt group and column web in shear'], load_note=f'F={F:g} N along the diagonal')


def _hplates(name, res, loads):
    W, P, V = res['world'], res['params'], res['values']
    ang = P['ang']
    ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
    F = float(loads['F'])
    Fv = mul((ca, sa, 0.0), F)
    Pf = (V['face_x'], 0.0, 0.0)
    g = _grades(loads, ['PT', 'PB', 'D.w+z', 'D.w-z'])
    parts = [SW.bolt_group_check(W, 'B', Fv, Pf, (0, 0, 1), 2, g, bolt_grade=loads.get('bolt_grade', '8.8'), id='B'),
             SW.weld_group_check(W, [w['id'] for w in W.welds], Fv, Pf, loads.get('grade', 'S275'), id='plate-weld', n_hint=(1, 0, 0))]
    return SW.combine(parts, NC_COMMON + ['tube wall bearing when the plates are narrower than the tube (distribution)'], load_note=f'F={F:g} N along the plan diagonal')


def _moment_end(name, res, loads, two=False):
    """Sloped beam to column (single plate group B) or ridge (two plates, bolts shared)."""
    W, P, V = res['world'], res['params'], res['values']
    Vs, Nx, M = float(loads.get('V', 0.0)), float(loads.get('N', 0.0)), float(loads.get('M', 0.0))
    grade = loads.get('grade', 'S275')
    al = P['ang']
    ax = (math.cos(math.radians(al)), 0.0, math.sin(math.radians(al)))
    F = add(mul(ax, Nx), (0.0, 0.0, -Vs))
    rows = V['rows_z']
    pf_x = V['xc'] if not two else 0.0
    Pf = (pf_x, 0.0, 0.0)
    hog = M >= 0
    zpiv = (min(rows) + 0.0) if hog else max(rows)
    # compression centre: bottom flange centre for hogging, top flange centre for sagging
    ms = sec(P['member'])
    zc = (V['z_bot'] + ms['tf'] / 2) if (hog and not two) else ((V['z_top'] - ms['tf'] / 2) if not two else (rows[-1] + 0 if hog else rows[0]))
    if two:
        ms2 = sec(P['third'])
        zc = (min(-ms['h'] / 2, -ms2['h'] / 2) + max(ms['tf'], ms2['tf']) / 2) if hog else (max(ms['h'], ms2['h']) / 2 - max(ms['tf'], ms2['tf']) / 2)
    pivot = (pf_x, 0.0, zc)
    Mv = (0.0, -M if hog else abs(M), 0.0)
    parts = [SW.bolt_group_check(W, 'B', F, Pf, (1, 0, 0), 1, _grades(loads, ['EP'] if not two else ['P1', 'P2']), bolt_grade=loads.get('bolt_grade', '8.8'), M_extra=Mv, pivot=pivot, lever_dir=(0, 0, 1), id='B', support_ply='col.fl-' if not two else None)]
    if not two:
        wids = [w['id'] for w in W.welds]
        parts.append(SW.weld_group_check(W, wids, F, Pf, grade, M_extra=Mv, n_hint=(1, 0, 0), id='beam-weld'))
    else:
        parts.append(SW.weld_group_check(W, [w['id'] for w in W.welds if w['id'].startswith('L') or w['id'].startswith('web') and False], F, (-V.get('t', 0.0), 0.0, 0.0), grade, M_extra=Mv, n_hint=(1, 0, 0), id='L-weld')) if False else None
        parts = [p for p in parts if p]
        lw = [w['id'] for w in W.welds if w['id'][0] == 'L']
        rw = [w['id'] for w in W.welds if w['id'][0] == 'R']
        parts.append(SW.weld_group_check(W, lw, F, (0.0, 0.0, 0.0), grade, M_extra=Mv, n_hint=(1, 0, 0), id='L-weld'))
        parts.append(SW.weld_group_check(W, rw, F, (0.0, 0.0, 0.0), grade, M_extra=Mv, n_hint=(1, 0, 0), id='R-weld'))
    nc = NC_COMMON + ['end plate bending (T-stub modes 1-3) and prying', 'column web: tension, compression, shear panel; column flange bending', 'beam web tension at the tension bolts']
    return SW.combine(parts, nc, assumptions=['tension bolts rotate about the compression flange centre; shear shared by all bolts'],
                      load_note=f'V={Vs:g} N, N={Nx:g} N, M={M:g} N*mm ({"hogging" if hog else "sagging"})')


def _peta(name, res, loads):
    W, P, V = res['world'], res['params'], res['values']
    al = P['ang']
    ca, sa = math.cos(math.radians(al)), math.sin(math.radians(al))
    nt, ax = (-sa, 0.0, ca), (ca, 0.0, sa)
    Fn, Fs = float(loads.get('Fn', 0.0)), float(loads.get('Fs', 0.0))
    F = add(mul(nt, Fn), mul(ax, Fs))
    hs = sec(P['host'])
    ps = sec(P['member'])
    surf = mul(nt, hs['h'] / 2)
    Pf = add(surf, mul(nt, P['t'] + ps['h'] / 2))
    parts = [SW.bolt_group_check(W, 'B', F, Pf, nt, 1, _grades(loads, ['P.fl+', 'PT']), bolt_grade=loads.get('bolt_grade', '8.8'), id='B', support_ply='PT'),
             SW.weld_group_check(W, [w['id'] for w in W.welds], F, Pf, loads.get('grade', 'S275'), id='peta-weld', n_hint=nt)]
    return SW.combine(parts, NC_COMMON + ['purlin web/flange local effects and lateral-torsional restraint'], load_note=f'Fn={Fn:g} N (pull-off +), Fs={Fs:g} N along the slope')


def _splice(name, res, loads):
    W, P, V = res['world'], res['params'], res['values']
    Mm, Vs, Nx = float(loads.get('M', 0.0)), float(loads.get('V', 0.0)), float(loads.get('N', 0.0))
    ms = sec(P['member'])
    grade = loads.get('grade', 'S275')
    al = P['ang']
    ax = (math.cos(math.radians(al)), 0.0, math.sin(math.radians(al)))
    nperp = (-math.sin(math.radians(al)), 0.0, math.cos(math.radians(al)))
    Ff = abs(Mm) / (ms['h'] - ms['tf']) + abs(Nx) / 2
    parts = []
    for nm in ('FT', 'FB'):
        for side in ('A', 'B'):
            gid = f'{nm}-{side}'
            ids = [b for b in W.bolts if b['group'] == gid][0]['plies']
            gb = [b for b in W.bolts if b['group'] == gid]
            cpt = mul((sum(b['start'][0] + b['direction'][0] * b['length'] / 2 for b in gb), sum(b['start'][1] for b in gb), sum(b['start'][2] + b['direction'][2] * b['length'] / 2 for b in gb)), 1.0 / len(gb))
            parts.append(SW.bolt_group_check(W, gid, mul(ax, Ff), cpt, gb[0]['direction'], 1, _grades(loads, ids), bolt_grade=loads.get('bolt_grade', '8.8'), id=gid))
        pl = W.parts[nm]
        pw = max(p[1] for p in pl.poly) - min(p[1] for p in pl.poly)
        parts.append({'checks': [SW.net_section('flat', {'b': pw, 't': pl.t}, 2, V['d0'], Ff, grade, id=nm + ':plate-net'), SW.net_section('flat', {'b': ms['b'], 't': ms['tf']}, 2, V['d0'], Ff, grade, id=nm + ':flange-net')]})
    for side in ('A', 'B'):
        gid = 'web' + side
        bl = [b for b in W.bolts if b['group'] == gid]
        ids = bl[0]['plies']
        c = mul((sum(b['start'][0] for b in bl), 0.0, sum(b['start'][2] for b in bl)), 1.0 / len(bl))
        Fw = add(mul(nperp, Vs), mul(ax, 0.0))
        parts.append(SW.bolt_group_check(W, gid, Fw, (0.0, 0.0, 0.0), (0, 1, 0), 2, _grades(loads, ids), bolt_grade=loads.get('bolt_grade', '8.8'), id=gid))
    nc = NC_COMMON + ['web plate gross/net shear and block tearing', 'stress at the beam net section where the gap is unsupported']
    return SW.combine(parts, nc, assumptions=['flange plates + bolts carry M/(h-tf) and N/2 per flange; web plates carry V only with the eccentricity to the bolt group'],
                      load_note=f'M={Mm:g} N*mm, V={Vs:g} N, N={Nx:g} N')


RUN = {'node3d': _node3d, 'free_node': _gusset, 'diag_rhs_rhs': _gusset, 'diag_knife_slot': _gusset, 'b_bracing': _gusset, 'node_multi': _gusset,
       'diag_rhs_heb': _diag_endplate, 'diag_two_hplates': _hplates, 'sloped_beam_column': lambda n, r, l: _moment_end(n, r, l, False),
       'ridge_unequal': lambda n, r, l: _moment_end(n, r, l, True), 'peta_on_sloped_beam': _peta, 'beam_continuation': _splice}


def run(name, res, loads):
    """Strength of one placed connector. V4.1: the loads are FIRST matched against the connector (loadmatch.prepare): an unknown id, a missing or malformed
    load blocks the engineering conclusion (BLOCKED + reasons) instead of being ignored or replaced by 0; afterwards every load is traced to the checks it
    influenced (loadmatch.attach)."""
    import loadmatch as LM
    if name not in RUN:
        return {'status': 'GEOMETRY_ONLY', 'engineering_status': 'GEOMETRY_ONLY', 'checks': [], 'not_checked': ['no strength wiring for ' + name], 'max_util': None}
    rep = LM.prepare(name, res, loads)
    if rep['blocked']:
        out = LM.blocked_result(rep, name)
    else:
        try:
            out = LM.attach(RUN[name](name, res, rep['loads']), rep, name)
        except (ValueError, KeyError, TypeError) as e:
            out = {'status': 'BLOCKED', 'engineering_status': 'BLOCKED', 'checks': [], 'error': f'{type(e).__name__}: {e}', 'not_checked': ['strength not examined: input rejected'],
                   'max_util': None, 'load_matching': LM.public(rep)}
    out['bound_to'] = {'signature': LM.signature(res), 'element_ids': rep['element_ids']}
    return out


class Runner:
    """Strength callable for shed_core.finish: runs the strength, or only the load matching when the geometry already failed."""

    def __init__(self, name, loads):
        self.name, self.loads = name, loads

    def __call__(self, res):
        return run(self.name, res, self.loads)

    def match_only(self, res):
        import loadmatch as LM
        return LM.public(LM.prepare(self.name, res, self.loads))


def runner(name, loads):
    return Runner(name, loads)
