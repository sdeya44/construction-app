#!/usr/bin/env python3
"""invent.py - understanding the geometry, proposing topologies, sizing and ranking (stdlib only, neutral).
 understand : what the two members offer (faces, clear dimensions, skew, contact zones) and what they forbid - from the section
              properties and the angle, not from a connector template.
 propose    : topologies (topologies.py, composed from primitives) whose geometric preconditions hold, each with the reasons it was
              kept or rejected; the requirement (pinned/rigid, loads) selects among them.
 design     : search the free parameters of one topology (and of any CDL definition you pass in) for variants that pass
              verify() = declared constraints + independent review (+ 3D assembly for fin plates) + strength where available.
 rank       : weight, part count, weld volume, site operations, access warnings, optional price table; Pareto front + weighted score.
Results state which modes were examined; 'GEOMETRY_ONLY' means no strength engine exists for that topology here."""
from __future__ import annotations
import itertools, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl, adapt, strength, topologies as T
import sections3d as S3

RHO = 7.85e-6   # kg/mm3


# --------------------------------------------------------------------------------------------------------------- 1. geometry
def understand(member, host=None, angle=90.0):
    """Faces, clear dimensions and spatial relations of a member (supported) / host (supporting) pair."""
    m = cdl.parse_section(member)
    out = {'member': {'section': m['name'], 'kind': m['kind'], 'faces': sorted(S3.section_faces(member)['faces'])}, 'angle': angle, 'relations': [], 'forbids': []}
    if m['kind'] == 'i':
        out['member'].update({'depth': m['h'], 'flange_width': m['b'], 'web_clear_depth': m['d_web'], 'straight_web_depth': m['d_web'] - 0.0,
                              'flange_tip_to_web': (m['b'] - m['tw']) / 2})
    else:
        out['member'].update({'depth': m['h'], 'width': m['b'], 'wall': m['t'], 'has_web': False})
    if host is not None:
        h = cdl.parse_section(host)
        out['host'] = {'section': h['name'], 'kind': h['kind'], 'faces': sorted(S3.section_faces(host)['faces'])}
        if h['kind'] == 'i':
            clear = h['h'] - 2 * h['tf'] - 2 * h['r']
            out['host'].update({'web_clear_depth': clear, 'flange_width': h['b'], 'web_thickness': h['tw'], 'flange_gap': (h['b'] - h['tw']) / 2})
            if m['kind'] == 'i':
                out['relations'].append({'face': 'host.web', 'accepts': f"fin up to {clear:.0f} mm tall; beam flange tips need {m['b'] / 2:.0f} mm each side of the web: the host flange gap is {(h['b'] - h['tw']) / 2:.0f} mm",
                                         'beam_flange_clear_between_host_flanges': m['b'] <= h['b'] - h['tw'] - 2 * h['r']})
                if abs(angle - 90) > 1e-6:
                    out['relations'].append({'skew': angle, 'extra_gap_for_flange_tip': abs(m['b'] / 2 / math.tan(math.radians(angle)))})
                if m['h'] > h['h'] - 2 * h['tf']:
                    out['forbids'].append('beam deeper than the host clear web: a web connection needs the beam to be coped or the fin to be short')
        else:
            out['host'].update({'wall': h['t'], 'has_web': False, 'flat_height': h['h'] - 3 * h['t']})
            out['forbids'].append("host is hollow: no 'web' face; plates attach to a wall face (face 'wall+y')")
        if m['kind'] == 'rhs':
            out['forbids'].append("member is hollow: no web to bolt to; use a slotted gusset or an end plate")
    return out


def propose(member, host=None, angle=90.0, requirement=None):
    """Which topologies are geometrically possible. requirement: {'rotation': 'pinned'|'rigid', 'tension': bool, 'both_sides': bool}."""
    req = requirement or {}
    u = understand(member, host, angle)
    m_kind = u['member']['kind']
    h_kind = u.get('host', {}).get('kind')
    cat = T.catalogue()
    out = []
    why = lambda name, ok, reason: out.append({'topology': name, 'applicable': ok, 'reason': reason})
    rigid = req.get('rotation') == 'rigid'
    for name in ('fin_web', 'fin_flange', 'fin_rhs', 'fin_coped', 'double_fin', 'cleat_pair', 'flex_endplate', 'seat', 'end_plate_ext', 'end_plate_flush', 'bracket'):
        if host is None:
            why(name, False, 'no host given')
        elif m_kind != 'i':
            why(name, False, 'member is hollow: web-bolted topologies need an I/H web')
        elif not rigid and name in ('end_plate_ext', 'end_plate_flush'):
            why(name, False, 'moment-resisting topology: not needed (and not detailed as flexible) for a pinned connection')
        elif rigid and name not in ('end_plate_ext', 'end_plate_flush'):
            why(name, False, 'a rigid connection needs a moment-transmitting topology (end plate)')
        elif name in ('fin_web', 'double_fin', 'cleat_pair', 'flex_endplate', 'fin_coped') and h_kind != 'i':
            why(name, False, 'host has no web face')
        elif name == 'fin_rhs' and h_kind != 'rhs':
            why(name, False, 'host is not hollow')
        elif name == 'fin_flange' and h_kind != 'i':
            why(name, False, 'host flange face needs an I/H host')
        elif name in ('double_fin', 'cleat_pair', 'flex_endplate', 'seat', 'bracket') and abs(angle - 90) > 5:
            why(name, False, f'topology is detailed for a square connection, angle {angle}')
        elif name == 'fin_web' and h_kind == 'i' and u['relations'] and not u['relations'][0].get('beam_flange_clear_between_host_flanges', True):
            why(name, True, 'beam flanges are wider than the clear host web gap: only with a cope (fin_coped) - kept for the review to confirm')
        else:
            why(name, True, 'geometric preconditions satisfied')
    if not rigid and 'tension' not in req:
        pass
    return {'understanding': u, 'topologies': out}


# --------------------------------------------------------------------------------------------------------------- 2. sizing
STRENGTH = {'fin_web': 'single', 'fin_flange': 'single', 'fin_rhs': 'single', 'fin_coped': 'single', 'double_fin': 'double', 'cleat_pair': 'cleat', 'flex_endplate': 'flex'}


def _strength(kind, res, scope, V, grade='S275'):
    """Strength checks available for a topology. V in N. Returns (checks, not_checked, assumptions)."""
    mats = dict(plate_grade=grade, member_grade=grade)
    if kind == 'single':
        r = strength.check_plate_connection(res, scope, strength.fin_loads(V, res['values']['u0']), **mats)
        return r['checks'], r['not_checked'], r['assumptions']
    if kind == 'double':
        z = res['values']['u0']
        r = strength.check_plate_connection(res, scope, strength.fin_loads(V / 2, z), member_factor=2.0, **mats)
        return r['checks'], r['not_checked'] + ['two-fin load sharing assumed equal (V/2 each)'], r['assumptions']
    if kind == 'cleat':
        z = res['values']['gap'] + res['values']['eA']
        ra = strength.check_plate_connection(res, scope, strength.fin_loads(V / 2, z), plate='PA1', holes='HA1', bolts='BA', weld='none', member_factor=2.0, **mats)
        rb = strength.check_plate_connection(res, scope, strength.fin_loads(V / 2, res['values']['u0B']), plate='PB1', holes='HB1', bolts='BB1', weld='none', check_member_web=False, **mats)
        for c in rb['checks']:
            c['id'] = 'legB:' + c['id']
        return ra['checks'] + rb['checks'], ra['not_checked'] + ['leg/angle bending and prying of the cleat', 'host web bearing'], ra['assumptions']
    if kind == 'flex':
        r = strength.check_plate_connection(res, scope, {'V': V, 'M_bolt': 0.0, 'M_weld': 0.0, 'basis': 'pure shear on a symmetric 2-column group (no eccentricity)'}, weld='none', **mats)
        r['checks'].append(strength.check_seams_shear(res, 'W1', V, grade))
        return r['checks'], r['not_checked'] + ['plate bending / rotation capacity (flexible plate)', 'host bearing'], r['assumptions']
    return [], ['no strength engine for this topology'], []


def metrics(res, scope):
    m = res['model']
    plates = sum(p['w'] * p['h'] * p['t'] for p in m['plates'].values()) * RHO
    bolts = sum(b['n'] * (math.pi / 4 * b['d'] ** 2 * (b['plate_t'] + 30) * RHO + 0.05) for b in m['bolts'].values())
    wv = sum(s.get('L_after_cuts', s['L']) * s['a'] ** 2 / 2 * s.get('count', 1) for w in m['welds'] for s in w['seams']) * RHO
    wlen = sum(s.get('L_after_cuts', s['L']) * s.get('count', 1) for w in m['welds'] for s in w['seams']) / 1000.0
    nb = sum(b['n'] for b in m['bolts'].values())
    site_bolts = sum(b['n'] for b in m['bolts'].values() if b['site'])
    return {'mass_kg': plates + bolts + wv, 'plate_kg': plates, 'bolts': nb, 'site_bolts': site_bolts, 'parts': len(m['plates']) + nb, 'weld_length_m': wlen,
            'weld_kg': wv, 'distinct_ops': len(m['plates']) + len(m['holes']) + len(m['welds']) + len(m['cuts']) + len(m['notches'])}


def design(topology, member, host, angle, V=None, ranges=None, base_kwargs=None, grade='S275', use_3d=True, locked=None, limit=200):
    """Enumerate ranges {builder_kwarg: [values]} (rebuilds the definition) and keep the variants that pass everything available.
    V (N): shear to carry (None = geometry only). Returns {'feasible': [...], 'rejected': n, 'examined': n}."""
    builder, kw0, _, _ = T.catalogue()[topology]
    ranges = ranges or {}
    names = list(ranges)
    scope = cdl.section_scope(member, host, angle)
    feas, rej, n = [], {}, 0
    for combo in itertools.product(*[ranges[k] for k in names]):
        kw = {**kw0, **(base_kwargs or {}), **dict(zip(names, combo))}
        n += 1
        det = builder(**kw)
        det['id'] = det['id'] + ''.join(f'-{k}{v}' for k, v in zip(names, combo))
        v = adapt.verify(det, scope, None, locked, member, host)
        if v['status'] != 'OK':
            for e in v['errors'][:1]:
                rej[e[1]] = rej.get(e[1], 0) + 1
            continue
        res = v['res']
        item = {'kwargs': kw, 'definition': det, 'res': res, 'values': {k: res['values'][k] for k in ('d', 't') if k in res['values']}, 'metrics': metrics(res, scope),
                'review_warnings': [f['code'] for f in v['review']['findings'] if f['severity'] == 'warning']}
        if use_3d and topology in ('fin_web', 'fin_coped'):
            rep = S3.assemble_fin_plate(det, res, scope, host, member)
            bad = [c['id'] for c in rep.get('checks', []) if c['status'] == 'FAIL']
            ac = rep.get('angle_consistency', {})
            item['geometry3d'] = {'status': rep.get('status'), 'failed': bad, 'angle_consistency': ac.get('status')}
            if bad or ac.get('status') == 'FAIL' or rep.get('status') == 'BLOCKED':
                rej['3D:' + (bad[0] if bad else 'angle')] = rej.get('3D:' + (bad[0] if bad else 'angle'), 0) + 1
                continue
        kind = STRENGTH.get(topology)
        if V is not None and kind:
            checks, nc, ass = _strength(kind, res, scope, V, grade)
            item['strength'] = {'checks': checks, 'not_checked': nc, 'assumptions': ass, 'max_util': max((c['util'] for c in checks), default=None)}
            if any(c['status'] == 'FAIL' for c in checks):
                f = next(c for c in checks if c['status'] == 'FAIL')
                rej['strength:' + f['id']] = rej.get('strength:' + f['id'], 0) + 1
                continue
            item['status'] = 'PASS_CHECKED_ONLY'
        else:
            item['status'] = 'GEOMETRY_ONLY' if V is None or not kind else 'PASS_CHECKED_ONLY'
            if V is not None and not kind:
                item['strength'] = {'checks': [], 'not_checked': ['no strength engine for this topology: geometry only'], 'max_util': None}
        feas.append(item)
        if len(feas) >= limit:
            break
    return {'topology': topology, 'examined': n, 'feasible': feas, 'rejected_reasons': rej}


# --------------------------------------------------------------------------------------------------------------- 3. optimisation
def rank(designs, weights=None, prices=None):
    """Pareto front over (mass, parts, weld length, max util) and a weighted score on min-max normalised metrics.
    prices (optional): {'steel_per_kg': x, 'bolt_each': {d: x}, 'weld_per_m': x}; without it no cost is claimed."""
    w = {'mass': 1.0, 'parts': 0.7, 'weld': 0.7, 'util': 0.5, 'site': 0.7, 'access': 1.0, **(weights or {})}
    if not designs:
        return {'ranked': [], 'pareto': [], 'note': 'no feasible design'}
    rows = []
    for dsg in designs:
        mt = dsg['metrics']
        u = (dsg.get('strength') or {}).get('max_util')
        row = {'id': dsg['definition']['id'], 'mass': mt['mass_kg'], 'parts': mt['parts'], 'weld': mt['weld_length_m'], 'util': u if u is not None else 0.0,
               'site': mt['site_bolts'], 'access': len([x for x in dsg.get('review_warnings', []) if 'WRENCH' in x or 'ACCESS' in x]), 'design': dsg}
        if prices:
            row['cost'] = (mt['mass_kg'] * prices.get('steel_per_kg', 0) + sum(b['n'] * prices.get('bolt_each', {}).get(int(b['d']), 0) for b in dsg['res']['model']['bolts'].values())
                           + mt['weld_length_m'] * prices.get('weld_per_m', 0))
        rows.append(row)
    keys = ['mass', 'parts', 'weld', 'site', 'access'] + (['util'] if any(r['util'] for r in rows) else [])
    lo = {k: min(r[k] for r in rows) for k in keys}
    hi = {k: max(r[k] for r in rows) for k in keys}
    for r in rows:
        r['score'] = sum(w[k] * ((r[k] - lo[k]) / (hi[k] - lo[k]) if hi[k] > lo[k] else 0.0) for k in keys)
    pareto = [r for r in rows if not any(all(o[k] <= r[k] for k in keys) and any(o[k] < r[k] for k in keys) for o in rows if o is not r)]
    rows.sort(key=lambda r: r['score'])
    return {'ranked': rows, 'pareto': [r['id'] for r in pareto], 'criteria': keys, 'cost_basis': 'price table supplied' if prices else 'no price table: no cost claimed',
            'note': 'lower is better; util = governing utilisation of the examined modes only'}
