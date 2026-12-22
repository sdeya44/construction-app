#!/usr/bin/env python3
"""sections3d.py - faces / edges / axes / reference planes of rolled profiles and placement of a CDL connector in 3D.

Convention (right-handed, mm): section coordinates y = flange-width direction, z = web-depth direction, origin at the
centroid; member axis = +x_axis (section normal). A member is placed with `placement(origin, axis, y_dir)`:
    e_axis = unit(axis); e_y = y_dir made orthogonal to e_axis; e_z = e_axis x e_y ... see Placement.
Rolled-profile fillets are NOT modelled: flanges and web are sharp rectangles (root radius only enters through
clear web depth). Results are SCOPED geometry (uncut convex envelopes): they find gross clashes (a beam flange hitting
a column flange, a fin taller than the web), not fillet/weld/bolt-head interference.

Functions
  section_faces(section)                         named faces/edges/axes of an I/H or hollow rectangular section (2D, section coords)
  Placement(origin, axis, y_dir)                 3D frame of a member; .pt(y,z,s) -> world point (s along the axis)
  member_solids(prefix, section, placement, L)   convex prisms (web, flanges / walls) for plate_assembly
  assemble_fin_plate(det, res, scope, host, beam, ...)  world model: host + beam + fin plate + bolts + welds -> plate_assembly.validate
"""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl
import plate_assembly as PA
import steel_data as SD


def _unit(v):
    n = math.sqrt(sum(x * x for x in v))
    if n < 1e-12:
        raise ValueError('zero vector')
    return tuple(x / n for x in v)


def _dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def section_faces(spec) -> dict:
    """Named reference geometry of a section in section coordinates (y, z), origin at the centroid.
    Each face: {'kind':'plane', 'normal':(ny,nz) outward, 'offset': distance from centroid along the normal, 'span': (lo, hi) along the tangent}.
    Also edges (flange tips, web-flange junction lines at the root-radius tangent points) and the principal axes."""
    s = cdl.parse_section(spec)
    if s['kind'] == 'i':
        h, b, tw, tf, r = s['h'], s['b'], s['tw'], s['tf'], s['r']
        hd = h - 2 * tf
        F = {
            'web+': {'normal': (1, 0), 'offset': tw / 2, 'span': (-(hd / 2 - r), hd / 2 - r), 'note': 'web face (+y) between root-radius tangent points'},
            'web-': {'normal': (-1, 0), 'offset': tw / 2, 'span': (-(hd / 2 - r), hd / 2 - r)},
            'flange_outer+': {'normal': (0, 1), 'offset': h / 2, 'span': (-b / 2, b / 2)},
            'flange_outer-': {'normal': (0, -1), 'offset': h / 2, 'span': (-b / 2, b / 2)},
            'flange_inner+': {'normal': (0, -1), 'offset': h / 2 - tf, 'span': (tw / 2 + r, b / 2), 'note': 'inner face of the +z flange, faces the web (outward normal of the void is -z)'},
            'flange_inner-': {'normal': (0, 1), 'offset': h / 2 - tf, 'span': (tw / 2 + r, b / 2)},
        }
        E = {'tip_+z_+y': (b / 2, h / 2), 'tip_+z_-y': (-b / 2, h / 2), 'tip_-z_+y': (b / 2, -h / 2), 'tip_-z_-y': (-b / 2, -h / 2),
             'root_+z_+y': (tw / 2 + r, h / 2 - tf), 'root_-z_+y': (tw / 2 + r, -(h / 2 - tf))}
        return {'kind': 'i', 'faces': F, 'edges': E, 'axes': {'y_y': 'horizontal through centroid (strong)', 'z_z': 'vertical through centroid (weak)'},
                'clear_web_depth': hd - 2 * r, 'flange_outstand': (b - tw) / 2 - r, 'section': s['name']}
    h, b, t = s['h'], s['b'], s['t']
    F = {'wall+y': {'normal': (1, 0), 'offset': b / 2, 'span': (-(h / 2 - s['ro']), h / 2 - s['ro'])}, 'wall-y': {'normal': (-1, 0), 'offset': b / 2, 'span': (-(h / 2 - s['ro']), h / 2 - s['ro'])},
         'wall+z': {'normal': (0, 1), 'offset': h / 2, 'span': (-(b / 2 - s['ro']), b / 2 - s['ro'])}, 'wall-z': {'normal': (0, -1), 'offset': h / 2, 'span': (-(b / 2 - s['ro']), b / 2 - s['ro'])}}
    return {'kind': 'rhs', 'faces': F, 'edges': {}, 'axes': {'y_y': 'through centroid', 'z_z': 'through centroid'}, 'flat_width_y': s['flat_b'], 'flat_width_z': s['flat_h'], 'section': s['name']}


class Placement:
    """3D frame of a member: e_s along the member axis, e_y flange-width direction, e_z = e_s x e_y."""

    def __init__(self, origin=(0.0, 0.0, 0.0), axis=(0.0, 0.0, 1.0), y_dir=(1.0, 0.0, 0.0)):
        self.o = tuple(float(x) for x in origin)
        self.es = _unit(axis)
        y = tuple(a - _dot(y_dir, self.es) * b for a, b in zip(y_dir, self.es))
        self.ey = _unit(y)
        self.ez = _cross(self.es, self.ey)

    def pt(self, y, z, s):
        return tuple(self.o[i] + self.ey[i] * y + self.ez[i] * z + self.es[i] * s for i in range(3))


def _box(pid, p, y0, y1, z0, z1, s0, s1, normal):
    """Prism occupying [y0,y1]x[z0,z1]x[s0,s1] in the member frame; `normal` in {'y','z'} = the thin direction."""
    if normal == 'y':       # plate normal = e_y: local x = e_s, local y = e_z, normal = e_s x e_z = -e_y -> flip: x=e_z, y=e_s gives e_z x e_s = e_y? check below
        o = p.pt(y0, z0, s0)
        x, yv = p.ez, p.es                      # x cross y = ez x es = ey  (normal +ey), thickness y1-y0
        poly = [[0, 0], [z1 - z0, 0], [z1 - z0, s1 - s0], [0, s1 - s0]]
        t = y1 - y0
    else:                   # normal = e_z: x = e_s, y = e_y -> es x ey = ez
        o = p.pt(y0, z0, s0)
        x, yv = p.es, p.ey
        poly = [[0, 0], [s1 - s0, 0], [s1 - s0, y1 - y0], [0, y1 - y0]]
        t = z1 - z0
    return {'id': pid, 'origin': list(o), 'x': list(x), 'y': list(yv), 'polygon': poly, 't': t}


def member_solids(prefix, spec, p: Placement, L, s0=0.0):
    """Convex prisms of an I/H member (web + two flanges) or of the four walls of an RHS, axial range [s0, s0+L].
    Ids: <prefix>.web, <prefix>.fl+ (z>0), <prefix>.fl-"""
    s = cdl.parse_section(spec)
    out = []
    if s['kind'] == 'i':
        h, b, tw, tf = s['h'], s['b'], s['tw'], s['tf']
        out.append(_box(prefix + '.web', p, -tw / 2, tw / 2, -(h / 2 - tf), h / 2 - tf, s0, s0 + L, 'y'))
        out.append(_box(prefix + '.fl+', p, -b / 2, b / 2, h / 2 - tf, h / 2, s0, s0 + L, 'z'))
        out.append(_box(prefix + '.fl-', p, -b / 2, b / 2, -h / 2, -(h / 2 - tf), s0, s0 + L, 'z'))
    elif s['kind'] in ('c', 'z', 'upn', 'l'):
        import profiles
        for suf, y0, y1, z0, z1, nrm in profiles.walls(s):
            out.append(_box(prefix + suf, p, y0, y1, z0, z1, s0, s0 + L, nrm))
    elif s['kind'] == 'chs':
        import profiles, math as _m
        for suf, phi, w, rin in profiles.chs_facets(s):
            rh = (_m.cos(phi), _m.sin(phi))                                   # radial direction in (y, z)
            th = (_m.sin(phi), -_m.cos(phi))                                  # tangent: es x th = radial (outward)
            c0 = p.pt(rin * rh[0], rin * rh[1], s0)
            tv = tuple(p.ey[i] * th[0] + p.ez[i] * th[1] for i in range(3))
            org = tuple(c0[i] - tv[i] * w / 2 for i in range(3))
            out.append({'id': prefix + suf, 'origin': list(org), 'x': list(p.es), 'y': list(tv), 'polygon': [[0, 0], [L, 0], [L, w], [0, w]], 't': s['t']})
    else:
        h, b, t = s['h'], s['b'], s['t']
        out.append(_box(prefix + '.w+y', p, b / 2 - t, b / 2, -h / 2 + t, h / 2 - t, s0, s0 + L, 'y'))
        out.append(_box(prefix + '.w-y', p, -b / 2, -b / 2 + t, -h / 2 + t, h / 2 - t, s0, s0 + L, 'y'))
        out.append(_box(prefix + '.w+z', p, -b / 2, b / 2, h / 2 - t, h / 2, s0, s0 + L, 'z'))
        out.append(_box(prefix + '.w-z', p, -b / 2, b / 2, -h / 2, -h / 2 + t, s0, s0 + L, 'z'))
    return out


def assemble_fin_plate(det, res, scope, host, beam, host_len=1500.0, beam_len=800.0, revision='r0', beam_z=0.0):
    """World model of a fin plate on the +X web face of a vertical I/H host (axis +Z, web mid-plane x=0, flanges at y=+-h/2) and a
    beam whose axis lies in the XY plane at angle scope['ang'] to the host web plane (axis = (sin ang, cos ang, 0); 90 = square).
    Built ONLY from resolved connector numbers + the scope angle, so a change of the angle variable changes the 3D model:
      fin   : starts at s_f = max(0, t*cot(ang)) so that no corner of the envelope enters the host web;
      beam  : starts at s_f + gapx along the axis (the number the definition computed);
      bolts : at the resolved hole positions, perpendicular to the fin plane.
    Checked with plate_assembly.validate (envelope clashes, bolt traces through plies, edge margins, ligaments, weld seam) PLUS
    angle_consistency: the realised perpendicular clearance of the beam end to the host web face must equal the declared 'gap'.
    Returns that report with 'model_summary' and 'angle_consistency'."""
    if res['status'] == 'BLOCKED':
        raise ValueError('definition blocked')
    pl = res['model']['plates']['P1']
    hs, bs = cdl.parse_section(host), cdl.parse_section(beam)
    if hs['kind'] != 'i' or bs['kind'] != 'i':
        raise ValueError('assemble_fin_plate: I/H host and beam only')
    ang = float(scope.get('ang', 90.0))
    if not 20.0 <= ang <= 160.0:
        raise ValueError(f'ang={ang} outside 20..160 deg')
    th = math.radians(ang)
    sn, cs = math.sin(th), (0.0 if abs(math.cos(th)) < 1e-12 else math.cos(th))
    a = (sn, cs, 0.0)                    # beam axis
    ey = (-cs, sn, 0.0)                  # across the beam web (flange width direction)
    host_solids = member_solids('host', host, Placement((0, 0, 0), (0, 0, 1), (1, 0, 0)), host_len, s0=-host_len / 2)
    x_face = hs['tw'] / 2
    t = pl['t']
    sf = max(0.0, t * cs / sn)
    P0 = (x_face, 0.0, beam_z)
    at = lambda s, k, z=0.0: (P0[0] + a[0] * s + ey[0] * k, P0[1] + a[1] * s + ey[1] * k, P0[2] + z)
    fin = {'id': 'fin', 'origin': list(at(sf, t, -pl['h'] / 2)), 'x': list(a), 'y': [0, 0, 1],
           'polygon': [[0, 0], [pl['w'], 0], [pl['w'], pl['h']], [0, pl['h']]], 't': t}
    s0 = sf + res['values']['gapx']
    B = Placement(at(s0, t + bs['tw'] / 2), a, ey)
    beam_solids = member_solids('beam', beam, B, beam_len, s0=0.0)
    H1, B1 = res['model']['holes']['H1'], res['model']['bolts']['B1']
    bolts = []
    for i, (u, v) in enumerate(H1['points']):
        st = at(sf + u, -6.0, -pl['h'] / 2 + v)
        bolts.append({'id': f'bolt{i + 1}', 'start': list(st), 'direction': list(ey), 'length': t + bs['tw'] + 12.0,
                      'diameter': B1['d'], 'plies': ['fin', 'beam.web'],
                      'holes': {'fin': {'type': 'round', 'diameter': H1['d0'], 'edge_min': 1.2 * H1['d0']},
                                'beam.web': {'type': 'round', 'diameter': H1['d0'], 'edge_min': 1.2 * H1['d0']}}})
    kw = t if cs >= 0 else 0.0           # the fin edge line that touches the web
    welds = [{'id': 'W-free', 'a': 'fin', 'b': 'host.web', 'start': list(at(sf, kw, -pl['h'] / 2)), 'end': list(at(sf, kw, pl['h'] / 2))}]
    model = {'units': 'mm', 'revision': revision, 'plates': host_solids + [fin] + beam_solids, 'bolts': bolts, 'welds': welds}
    out = PA.validate(model)
    out['model_summary'] = {'plates': len(model['plates']), 'bolts': len(bolts), 'beam_start_along_axis': s0, 'ang': ang,
                            'scope': 'uncut convex envelopes; contact allowed; no fillets, weld solids or bolt heads'}
    if out.get('status') != 'BLOCKED':
        bv = [v for pid, rec in out['geometry']['parts'].items() if pid.startswith('beam.') for v in rec['vertices']]
        realised = min(v[0] for v in bv) - x_face
        declared = float(res['values'].get('gap', 0.0))
        out['angle_consistency'] = {'declared_gap': declared, 'realised_clearance_to_web_face': realised, 'ang': ang,
                                    'status': 'PASS' if abs(realised - declared) <= 0.5 else 'FAIL',
                                    'note': 'beam end (all vertices) to the host web face, measured perpendicular to the web'}
    return out


def clashes(report) -> list:
    """Failed volume checks between parts of the assembly report (pairs that interpenetrate)."""
    return [c['id'] for c in report.get('checks', []) if c['id'].startswith('volume:') and c['status'] == 'FAIL']
