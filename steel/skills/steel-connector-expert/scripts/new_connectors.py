#!/usr/bin/env python3
"""new_connectors.py - group D: connectors that exist in NO template. Each spec is DATA (host, elements, parameters, loads); the geometry is produced by
node3d.build_node3d / shed.build_free_node from primitives (member solids, gusset from compose_gusset, holes by the bolt group, welds as paths).
`package(spec)` builds it and returns the full deliverable: geometric model, variables and constraints, parts, holes and cuts, bolts, welds, load path,
verification results and the limits that were NOT verified. Run `python3 -B new_connectors.py` to (re)write references/new_connectors/*.json."""
from __future__ import annotations
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import node3d, shed, world3d as W3

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'new_connectors')


def u(*v):
    n = math.sqrt(sum(c * c for c in v))
    return tuple(c / n for c in v)


def H(sec, face, length=4000):
    return {'section': sec, 'face': face, 'origin': (0, 0, 0), 'axis': (1, 0, 0), 'y_dir': (0, 1, 0), 'length': length}


SPECS = [
    {'id': 'D01', 'title': 'HEB300 flange, two non-coplanar diagonals (separate lugs, FL80x10)', 'kind': 'node3d', 'host': H('HEB300', 'fl+z'), 'kw': dict(d=16.0, t=12.0, a=5.0, wb=120.0),
     'elements': [{'id': 'D1', 'section': 'FL80x10', 'axis': u(0.5, 0, 0.866), 'n': 2, 'at': (-120, 0)}, {'id': 'D2', 'section': 'FL80x10', 'axis': u(0, 0.6, 0.8), 'n': 2, 'at': (60, 0)}], 'loads': {'D1': 50000.0, 'D2': -40000.0}},
    {'id': 'D02', 'title': 'HEB300 flange, three elements fanned in 3D (A and B diverge in x, C leans in y)', 'kind': 'node3d', 'host': H('HEB300', 'fl+z'), 'kw': dict(d=16.0, t=12.0, a=5.0, wb=140.0),
     'elements': [{'id': 'A', 'section': 'FL80x10', 'axis': u(0.6, 0, 0.8), 'n': 2, 'at': (-150, 0)}, {'id': 'B', 'section': 'FL80x10', 'axis': u(-0.6, 0, 0.8), 'n': 2, 'at': (150, 0)}, {'id': 'C', 'section': 'FL60x8', 'axis': u(0, 0.5, 0.8), 'n': 2, 'at': (0, 0)}],
     'loads': {'A': 45000.0, 'B': -45000.0, 'C': 20000.0}},
    {'id': 'D03', 'title': 'HEA400 web, IPE200 + L100x75x8 (mixed families, lugs 1.6 m apart along the beam)', 'kind': 'node3d', 'host': H('HEA400', 'web+y'), 'kw': dict(d=16.0, t=12.0, a=5.0, wb=80.0),
     'elements': [{'id': 'A', 'section': 'IPE200', 'axis': u(0.8, 0.5, 0), 'n': 2, 'at': (-800, 0)}, {'id': 'B', 'section': 'L100x75x8', 'axis': u(-0.8, 0.5, 0), 'n': 2, 'at': (800, 0)}], 'loads': {'A': 40000.0, 'B': -30000.0}},
    {'id': 'D04', 'title': 'IPE400 flange, cold-formed C150x65x20x2.5 and Z200x70x20x2.0 braces (thin walls)', 'kind': 'node3d', 'host': H('IPE400', 'fl+z'), 'kw': dict(d=12.0, t=8.0, a=4.0, wb=140.0),
     'elements': [{'id': 'A', 'section': 'C150x65x20x2.5', 'axis': u(0.5, 0, 0.866), 'n': 2, 'at': (-200, 0)}, {'id': 'B', 'section': 'Z200x70x20x2.0', 'axis': u(-0.5, 0.3, 0.8), 'n': 2, 'at': (200, 0)}], 'loads': {'A': 8000.0, 'B': -8000.0}},
    {'id': 'D05', 'title': 'RHS300x200x10 top face, CHS139.7x5 diagonal (tessellated tube)', 'kind': 'node3d', 'host': H('RHS300x200x10', 'w+z'), 'kw': dict(d=16.0, t=10.0, a=5.0, wb=60.0),
     'elements': [{'id': 'A', 'section': 'CHS139.7x5', 'axis': u(0.5, 0, 0.866), 'n': 3}], 'loads': {'A': 60000.0}},
    {'id': 'D07', 'title': 'HEB300 flange, shallow 15 degree diagonal with three bolts (unusual angle)', 'kind': 'node3d', 'host': H('HEB300', 'fl+z'), 'kw': dict(d=16.0, t=12.0, a=5.0, wb=140.0),
     'elements': [{'id': 'A', 'section': 'FL80x10', 'axis': u(0.97, 0, 0.26), 'n': 3}], 'loads': {'A': 40000.0}},
    {'id': 'D08', 'title': 'RHS300x200x10 underside, two CHS139.7x5 legs (V-shaped, 1 m apart)', 'kind': 'node3d', 'host': H('RHS300x200x10', 'w-z'), 'kw': dict(d=16.0, t=10.0, a=5.0, wb=60.0),
     'elements': [{'id': 'A', 'section': 'CHS139.7x5', 'axis': u(0.5, 0, -0.866), 'n': 3, 'at': (-500, 0)}, {'id': 'B', 'section': 'CHS139.7x5', 'axis': u(-0.5, 0, -0.866), 'n': 3, 'at': (500, 0)}],
     'loads': {'A': 50000.0, 'B': 50000.0}},
    {'id': 'D09', 'title': 'IPE500 underside free node (2D), UPN200 + L100x75x8 + FL80x10, three families on one beam', 'kind': 'free_node', 'host': {'face': 'beam_bottom', 'section': 'IPE500'}, 'kw': dict(d=16.0, t=12.0, a=5.0, wb=140.0),
     'elements': [{'id': 'A', 'section': 'UPN200x75x8.5x11.5', 'dir': -45, 'n': 2, 'side': '+'}, {'id': 'B', 'section': 'L100x75x8', 'dir': -90, 'n': 2, 'side': '-'}, {'id': 'C', 'section': 'FL80x10', 'dir': -135, 'n': 2, 'side': '+'}],
     'loads': {'A': 40000.0, 'B': 30000.0, 'C': -35000.0}},
    {'id': 'D10', 'title': 'RHS300x200x10 side face, UPN200 + L100x75x8 on separate lugs (spatial, not coplanar)', 'kind': 'node3d', 'host': H('RHS300x200x10', 'w+y'), 'kw': dict(d=16.0, t=12.0, a=5.0, wb=60.0),
     'elements': [{'id': 'A', 'section': 'UPN200x75x8.5x11.5', 'axis': u(0.5, 0.866, 0), 'n': 2, 'at': (0, -60)}, {'id': 'B', 'section': 'L100x75x8', 'axis': u(-0.5, 0.5, 0.7), 'n': 2, 'at': (0, 60)}], 'loads': {'A': 40000.0, 'B': 25000.0}},
    {'id': 'D11', 'title': 'HEB300 underside flange, FL80x10 + UPN200 hanging braces (mixed, tilted in y)', 'kind': 'node3d', 'host': H('HEB300', 'fl-z'), 'kw': dict(d=16.0, t=12.0, a=5.0, wb=120.0),
     'elements': [{'id': 'A', 'section': 'FL80x10', 'axis': u(0.6, 0, -0.8), 'n': 2, 'at': (-300, 0)}, {'id': 'B', 'section': 'UPN200x75x8.5x11.5', 'axis': u(-0.5, 0.4, -0.77), 'n': 2, 'at': (300, 0)}],
     'loads': {'A': 40000.0, 'B': 40000.0}},
]


def build(spec, with_loads=True):
    kw = dict(spec['kw'])
    ld = spec.get('loads') if with_loads else None
    if spec['kind'] == 'node3d':
        return node3d.build_node3d(spec['host'], spec['elements'], loads=ld, **kw)
    return shed.build_free_node(spec['elements'], spec['host'], loads=ld, **kw)


FAMILY_LIMITS = {
    'c': 'thin-walled lipped C: sharp corners, no fillets; distortional/local buckling and the effective-width method are NOT checked; bearing on a 2-3 mm wall is the governing, usually failing, check',
    'z': 'thin-walled Z: same limits as C; the rotated principal axes are not used (idealised as walls)',
    'upn': 'UPN idealised with PARALLEL flanges (tapered flanges, root radii ignored); only the lapped wall is checked in net section',
    'l': 'angle: sharp corner, only the lapped leg is checked; eccentric load path / shear lag NOT checked',
    'chs': 'tube is TESSELLATED into 24 flat facets: holes lie in one facet; a facet narrower than the hole (small tubes) is refused (HOLE_CUT_EDGE); bearing on the tube wall is NOT checked',
    'rhs': 'RHS as four walls; face punching / chord-face plastification of the HOST is NOT checked',
    'flat': 'flat bar: lapped on the gusset face, net section and bolt checks per EN 1993-1-8 Table 3.4',
    'i': 'I section lapped by its web: only the web is considered in net section; flange-to-gusset load transfer NOT considered',
}


def package(spec):
    r = build(spec)
    W = r['world']
    sp = r['spatial'] or {}
    fams = sorted({(e['section'], _kind(e['section'])) for e in spec['elements']})
    pkg = {
        'id': spec['id'], 'title': spec['title'], 'status': r['status'], 'engine': sp.get('engine'), 'exact_volume': sp.get('volume_exact'),
        'geometric_model': {'host': spec['host'], 'elements': spec['elements'], 'frame': 'world coordinates, mm; part frame o,x,y with z=x*y, material in 0<=z<=t',
                            'parts': {k: {'kind': p.kind, 'origin': [round(c, 3) for c in p.o], 'x': [round(c, 4) for c in p.x], 'y': [round(c, 4) for c in p.y], 't': p.t, 'polygon': [[round(a, 2), round(b, 2)] for a, b in p.poly]} for k, p in W.parts.items()}},
        'variables': {'inputs': spec['kw'], 'resolved': r['params'], 'derived': r.get('values'), 'locked': r.get('locked')},
        'constraints': [{'id': x['id'], 'text': x['label'], 'ok': x['ok'], 'value': x['value'], 'limit': x['limit'], 'severity': x['severity'], 'depends_on': x['deps']} for x in r['rules']],
        'parts_list': [{'id': k, 'kind': p.kind, 'thickness': p.t, 'holes': len(p.holes), 'notches': len(p.notches), 'voids': len(p.voids), 'clips': len(p.clips)} for k, p in W.parts.items()],
        'holes_and_cuts': {k: {'holes': [{'u': round(h['u'], 2), 'v': round(h['v'], 2), 'd': h['d']} for h in p.holes], 'notches': p.notches, 'voids': len(p.voids), 'clips': len(p.clips)} for k, p in W.parts.items() if p.holes or p.notches or p.voids or p.clips},
        'bolts': [{'id': b['id'], 'd': b['d'], 'grade': b.get('grade'), 'length': b['length'], 'grip': b.get('grip'), 'plies': b['plies'], 'start': [round(c, 2) for c in b['start']], 'direction': [round(c, 4) for c in b['direction']]} for b in W.bolts],
        'welds': [{'id': w['id'], 'between': [w['a'], w['b']], 'throat': w['throat'], 'length': round(math.dist(w['start'], w['end']), 1), 'effective_length': round(w.get('effective_length', 0.0), 1)} for w in W.welds],
        'load_path': _load_path(spec, r),
        'verification': {'geometry_errors': sorted(set(sp.get('errors', []))), 'spatial_issues_warning': [i['message'] for i in sp.get('issues', []) if i['severity'] == 'warning'][:6],
                         'strength': (r.get('strength') or {}).get('status'), 'max_util': _max_util(r), 'strength_checks': len((r.get('strength') or {}).get('checks', []))},
        'not_verified': list(sp.get('not_checked', [])) + list((r.get('strength') or {}).get('not_checked', [])) + [FAMILY_LIMITS[k] for _, k in fams if k in FAMILY_LIMITS] + [
            'standard: EN 1993-1-8 recommended values (NOT the Israeli annex to ת"י 1225): the engineer must verify against the Israeli annex',
            'host member (local web/flange/face resistance, punching) not checked', 'fatigue, fire, stability of the elements, erection sequence, tolerances: not checked',
            'result is PRELIMINARY DESIGN - to be approved by an engineer; it is never an approval'],
    }
    return pkg, r


def _kind(sec):
    import cdl
    try:
        return cdl.parse_section(sec)['kind']
    except Exception:
        return 'unknown'


def _max_util(r):
    c = [x.get('util') for x in (r.get('strength') or {}).get('checks', []) if isinstance(x.get('util'), (int, float)) and math.isfinite(x['util'])]
    return round(max(c), 3) if c else None


def _load_path(spec, r):
    out = []
    W = r['world']
    for e in spec['elements']:
        F = (spec.get('loads') or {}).get(e['id'])
        bolts = [b['id'] for b in W.bolts if b.get('group') == e['id']]
        gus = sorted({p for b in W.bolts if b.get('group') == e['id'] for p in b['plies'] if p != e['id']})
        wel = [w['id'] for w in W.welds if w['a'] in gus or w['b'] in gus]
        out.append({'element': e['id'], 'axial_force_N': F, 'path': [f"element {e['id']}", f"bolt group ({len(bolts)} bolts: {', '.join(bolts)}) in shear/tension by the inclination", 'gusset ' + ', '.join(gus), f"weld(s) {', '.join(wel)} to the host face", 'host member (NOT checked)']})
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for s in SPECS:
        pkg, _ = package(s)
        with open(os.path.join(OUT, s['id'] + '.json'), 'w', encoding='utf-8') as fh:
            json.dump(pkg, fh, indent=1, ensure_ascii=False, default=str)
        v = pkg['verification']
        rows.append((s['id'], pkg['status'], v['strength'], v['max_util'], len(pkg['bolts']), len(pkg['welds']), s['title'][:70]))
    for r in rows:
        print(*r, sep=' | ')


if __name__ == '__main__':
    main()
