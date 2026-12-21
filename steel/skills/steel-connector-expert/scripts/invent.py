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
    shed_list = []
    if host is not None or req.get('geometry') in ('continuation', 'ridge'):
        try:
            shed_list = propose_shed(member, host, angle, req, req.get('loads'))
        except (ValueError, KeyError) as e:
            shed_list = [{'topology': 'shed', 'applicable': False, 'reason': 'rejected input: ' + str(e)}]
    for e in shed_list:
        if e['applicable']:
            out.append({'topology': e['topology'], 'applicable': True, 'reason': e['reason'], 'engine': 'world3d', 'solution': e.get('solution'),
                        'solution_status': e.get('solution_status'), 'default_failures': e.get('default_failures')})
    return {'understanding': u, 'topologies': out, 'shed': shed_list}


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
    """Pareto front over (mass, parts, weld length, site bolts, access, max util) and a weighted score on min-max normalised metrics.
    TESTED and UNTESTED designs are NEVER mixed: a design whose strength was not examined has no utilisation (util is unknown, not zero),
    so it is ranked in its own list ('untested') on the geometric metrics only and cannot appear above - or be compared on utilisation with -
    a design whose modes were checked. prices (optional): {'steel_per_kg': x, 'bolt_each': {d: x}, 'weld_per_m': x}."""
    w = {'mass': 1.0, 'parts': 0.7, 'weld': 0.7, 'util': 0.5, 'site': 0.7, 'access': 1.0, **(weights or {})}
    if not designs:
        return {'ranked': [], 'untested': [], 'pareto': [], 'note': 'no feasible design'}
    rows = []
    for dsg in designs:
        mt = dsg['metrics']
        u = (dsg.get('strength') or {}).get('max_util')
        did = dsg.get('id') or dsg['definition']['id']
        tested = u is not None and dsg.get('status') == 'PASS_CHECKED_ONLY'
        row = {'id': did, 'mass': mt['mass_kg'], 'parts': mt['parts'], 'weld': mt['weld_length_m'], 'util': u if tested else None,
               'tested': tested, 'site': mt['site_bolts'], 'access': len([x for x in dsg.get('review_warnings', []) if 'WRENCH' in x or 'ACCESS' in x]), 'design': dsg}
        if prices and 'res' in dsg:
            row['cost'] = (mt['mass_kg'] * prices.get('steel_per_kg', 0) + sum(b['n'] * prices.get('bolt_each', {}).get(int(b['d']), 0) for b in dsg['res']['model']['bolts'].values())
                           + mt['weld_length_m'] * prices.get('weld_per_m', 0))
        rows.append(row)

    def score(group, keys):
        if not group:
            return []
        lo = {k: min(r[k] for r in group) for k in keys}
        hi = {k: max(r[k] for r in group) for k in keys}
        for r in group:
            r['score'] = sum(w[k] * ((r[k] - lo[k]) / (hi[k] - lo[k]) if hi[k] > lo[k] else 0.0) for k in keys)
        par = [r['id'] for r in group if not any(all(o[k] <= r[k] for k in keys) and any(o[k] < r[k] for k in keys) for o in group if o is not r)]
        return sorted(group, key=lambda r: r['score']), par
    tested = [r for r in rows if r['tested']]
    untested = [r for r in rows if not r['tested']]
    kt = ['mass', 'parts', 'weld', 'site', 'access', 'util']
    ku = ['mass', 'parts', 'weld', 'site', 'access']
    rt, pt = score(tested, kt) if tested else ([], [])
    ru, pu = score(untested, ku) if untested else ([], [])
    return {'ranked': rt, 'untested': ru, 'pareto': pt, 'pareto_untested': pu, 'criteria': kt, 'criteria_untested': ku,
            'cost_basis': 'price table supplied' if prices else 'no price table: no cost claimed',
            'note': 'lower is better. ranked = strength modes examined (util = governing utilisation of the EXAMINED modes only); untested = geometry only, '
                    'util unknown - never compared with the tested list'}


# --------------------------------------------------------------------------------------------------------------- 4. shed connectors (world geometry)
SHED_GRID = {
    'diag_rhs_heb': dict(d=[16.0, 20.0, 24.0], t=[15.0, 20.0, 25.0], n=[1, 2, 3], a=[4.0, 5.0]),
    'diag_two_hplates': dict(d=[16.0, 20.0], t=[10.0, 15.0, 20.0], n=[1, 2, 3], a=[4.0, 5.0, 6.0]),
    'diag_rhs_rhs': dict(d=[16.0, 20.0], t=[8.0, 10.0, 12.0], n=[2, 3, 4], a=[4.0, 5.0], wb=[40.0, 60.0, 80.0]),
    'diag_knife_slot': dict(d=[16.0, 20.0], t=[8.0, 10.0, 12.0], n=[2, 3, 4], a=[4.0, 5.0], wb=[40.0, 60.0, 80.0]),
    'b_bracing': dict(d=[12.0, 16.0, 20.0], t=[8.0, 10.0, 12.0], n=[1, 2, 3], a=[4.0, 5.0], wb=[60.0, 80.0, 100.0]),
    'node_multi': dict(d=[12.0, 16.0, 20.0], t=[8.0, 10.0, 12.0], n=[1, 2, 3], a=[4.0, 5.0], wb=[60.0, 100.0]),
    'sloped_beam_column': dict(d=[16.0, 20.0, 24.0], t=[15.0, 20.0, 25.0], a=[4.0, 5.0], g=[100.0, 120.0, 140.0]),
    'ridge_unequal': dict(d=[16.0, 20.0, 24.0], t=[15.0, 20.0, 25.0], a=[4.0, 5.0], g=[100.0, 120.0, 140.0]),
    'peta_on_sloped_beam': dict(d=[12.0, 16.0, 20.0], t=[8.0, 10.0, 12.0], n=[1, 2], a=[4.0, 5.0]),
    'beam_continuation': dict(d=[16.0, 20.0, 24.0], nb=[2, 3, 4], nw=[2, 3], rw=[2, 3], t=[10.0, 12.0, 15.0], a=[4.0, 5.0]),
}


def _kind(s):
    s = str(s).upper()
    if s.startswith('FL'):
        return 'flat'
    return cdl.parse_section(s)['kind']


def shed_applicable(member, host=None, angle=45.0, requirement=None):
    """[(name, applies?, reason, base inputs)] for the shed connectors. The geometry hint requirement['geometry'] (diagonal | plan_diagonal |
    brace_flat | node | rafter_to_column | ridge | purlin | continuation) narrows the list; without it the kinds of the two members decide."""
    req = requirement or {}
    geo = req.get('geometry')
    mk = _kind(member)
    hk = _kind(host) if host else None
    out = []

    def add(name, ok, why, inputs=None):
        out.append((name, bool(ok), why, inputs or {}))
    add('diag_rhs_heb', mk == 'rhs' and hk == 'i' and geo in (None, 'diagonal') and 20 <= angle <= 70, 'hollow diagonal to an I/H column flange via a skew-cut end plate' if mk == 'rhs' and hk == 'i' else 'needs a hollow diagonal and an I/H column',
        dict(member=member, host=host, ang=angle))
    add('diag_two_hplates', mk == 'rhs' and hk == 'i' and geo in (None, 'plan_diagonal', 'diagonal') and 15 <= angle <= 60, 'hollow plan diagonal between two horizontal plates welded to the column flange' if mk == 'rhs' and hk == 'i' else 'needs a hollow diagonal and an I/H column',
        dict(member=member, host=host, ang=angle))
    add('diag_rhs_rhs', mk == 'rhs' and hk == 'rhs' and geo in (None, 'diagonal') and 20 <= angle <= 70, 'hollow diagonal straddling a gusset welded on a hollow column' if mk == 'rhs' and hk == 'rhs' else 'needs a hollow diagonal and a hollow column',
        dict(member=member, host=host, ang=angle))
    add('diag_knife_slot', mk == 'rhs' and hk == 'rhs' and geo in (None, 'diagonal', 'knife') and 20 <= angle <= 70, 'knife plate through a slot cut in the hollow column wall' if mk == 'rhs' and hk == 'rhs' else 'needs a hollow diagonal and a hollow column',
        dict(member=member, host=host, ang=angle))
    add('b_bracing', mk == 'flat' and hk == 'i' and geo in (None, 'brace_flat') and 20 <= angle <= 70, 'flat-bar bracing lapped on a gusset under the rafter flange' if mk == 'flat' else 'needs a flat bar and an I/H rafter',
        dict(member=member, host=host, ang=angle))
    add('node_multi', geo == 'node' and hk == 'i', 'three or more elements on one gusset: give requirement.geometry="node" (and use invent_free_node for any element list)',
        dict(member=member, host=host, ang=angle))
    add('sloped_beam_column', mk == 'i' and hk == 'i' and geo == 'rafter_to_column' and 0 <= angle <= 30, 'sloped rafter to a column with an extended end plate',
        dict(member=member, host=host, ang=angle))
    add('ridge_unequal', mk == 'i' and geo == 'ridge' and 0 <= angle <= 30, 'ridge between two rafters of different slopes', dict(member=member, third=req.get('third', member), ang=angle, ang2=req.get('ang2', angle)))
    add('peta_on_sloped_beam', mk == 'i' and hk == 'i' and geo == 'purlin' and 0 <= angle <= 30, 'purlin bolted to a peta plate welded on the sloped rafter', dict(member=member, host=host, ang=angle))
    add('beam_continuation', mk == 'i' and geo == 'continuation' and 0 <= angle <= 30, 'spliced beam continuation with flange cover plates and web plates', dict(member=member, ang=angle))
    return out


def design_shed(name, inputs, loads=None, grid=None, locked=None, limit=60):
    """Search a small grid of the free parameters of one shed connector. Each variant is composed in world space, verified spatially and (with loads)
    checked for strength. Returns {'feasible': [...], 'examined': n, 'rejected_reasons': {...}} - never an approval."""
    import shed
    grid = grid or SHED_GRID.get(name, {})
    keys = list(grid)
    feas, rej, n = [], {}, 0
    for combo in itertools.product(*[grid[k] for k in keys]):
        kw = {**inputs, **dict(zip(keys, combo))}
        if locked:
            kw = {k: v for k, v in kw.items() if k not in locked}
        n += 1
        try:
            res = shed.build(name, locked=locked, loads=loads, **kw)
        except Exception as e:
            rej[type(e).__name__] = rej.get(type(e).__name__, 0) + 1
            continue
        if res['status'] in ('GEOMETRY_OK', 'PASS_CHECKED_ONLY'):
            feas.append(shed_item(res))
            if len(feas) >= limit:
                break
        else:
            code = (next((r['id'] for r in res['rules'] if not r['ok'] and r['severity'] == 'error'), None)
                    or (res['spatial']['errors'][0] if res['spatial'] and res['spatial']['errors'] else None)
                    or next((c['id'] for c in res['strength'].get('checks', []) if c['status'] == 'FAIL'), 'FAIL'))
            rej[code] = rej.get(code, 0) + 1
    return {'topology': name, 'examined': n, 'feasible': feas, 'rejected_reasons': rej}


def shed_item(res):
    import shed
    mt = shed.metrics(res)
    st = res.get('strength', {})
    return {'id': res['name'] + ''.join(f'-{k}{v:g}' for k, v in res['params'].items() if isinstance(v, (int, float)) and k in ('d', 't', 'n', 'a', 'wb', 'g', 'nb')),
            'res': res, 'params': res['params'], 'status': res['status'], 'metrics': {**mt, 'site_bolts': mt['bolts']}, 'strength': st,
            'review_warnings': sorted({i['code'] for i in (res['spatial'] or {}).get('issues', []) if i['severity'] == 'warning' and i['code'].startswith('ACCESS')}),
            'definition': {'id': res['name']}}


def propose_shed(member, host=None, angle=45.0, requirement=None, loads=None):
    """For every applicable shed connector: build it from the two sections and the angle, verify it in 3D, and when it fails search the grid for a
    variant that works. Each entry says what was found - an applicable connector with no feasible variant is reported, never hidden."""
    import shed
    out = []
    for name, ok, why, inputs in shed_applicable(member, host, angle, requirement):
        if not ok:
            out.append({'topology': name, 'applicable': False, 'reason': why})
            continue
        try:
            res = shed.build(name, loads=loads, **inputs)
        except (ValueError, KeyError) as e:
            out.append({'topology': name, 'applicable': True, 'reason': why, 'built': 'REJECTED INPUT: ' + str(e)})
            continue
        ent = {'topology': name, 'applicable': True, 'reason': why, 'default_status': res['status'],
               'default_failures': [r['id'] for r in res['rules'] if not r['ok'] and r['severity'] == 'error'] + (res['spatial']['errors'] if res['spatial'] else [])}
        if res['status'] in ('FAIL',):
            ds = design_shed(name, inputs, loads=loads, limit=1)
            ent['search'] = {'examined': ds['examined'], 'found': len(ds['feasible']), 'rejected_reasons': ds['rejected_reasons']}
            if ds['feasible']:
                ent['solution'] = {k: v for k, v in ds['feasible'][0]['params'].items() if isinstance(v, (int, float))}
                ent['solution_status'] = ds['feasible'][0]['status']
        else:
            ent['solution'] = {k: v for k, v in res['params'].items() if isinstance(v, (int, float))}
            ent['solution_status'] = res['status']
        out.append(ent)
    return out
