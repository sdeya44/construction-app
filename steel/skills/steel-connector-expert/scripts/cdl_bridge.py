#!/usr/bin/env python3
"""cdl_bridge.py - brings a CDL result into the shared world model (world3d) so it passes the SAME central verification as the composed connectors.
Implemented for the FIN PLATE only (assemble_fin_plate geometry: I/H host, I/H beam, plate on the web face, bolts through plate + beam web).
The other 20 CDL topologies are solved in 2D/ref form (cdl.solve) and have NO world placement: they are NOT covered by world3d - see references/limits.md."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl, world3d as W3
from world3d import Part, World, member_parts


def fin_plate_world(det, res, scope, host, beam, host_len=1500.0, beam_len=800.0, beam_z=0.0):
    if res['status'] == 'BLOCKED':
        raise ValueError('definition blocked')
    pl = res['model']['plates']['P1']
    hs, bs = cdl.parse_section(host), cdl.parse_section(beam)
    if hs['kind'] != 'i' or bs['kind'] != 'i':
        raise ValueError('fin_plate_world: I/H host and beam only')
    ang = float(scope.get('ang', 90.0))
    if not 20.0 <= ang <= 160.0:
        raise ValueError(f'ang={ang} outside 20..160 deg')
    th = math.radians(ang)
    sn, cs = math.sin(th), (0.0 if abs(math.cos(th)) < 1e-12 else math.cos(th))
    a = (sn, cs, 0.0)
    ey = (-cs, sn, 0.0)
    W = World()
    for p in member_parts('host', host, (0, 0, 0), (0, 0, 1), (1, 0, 0), host_len, s0=-host_len / 2):
        W.add(p)
    x_face, t = hs['tw'] / 2, pl['t']
    sf = max(0.0, t * cs / sn)
    P0 = (x_face, 0.0, beam_z)
    at = lambda s, k, z=0.0: (P0[0] + a[0] * s + ey[0] * k, P0[1] + a[1] * s + ey[1] * k, P0[2] + z)
    H1, B1 = res['model']['holes']['H1'], res['model']['bolts']['B1']
    fin = Part('fin', 'plate', at(sf, t, -pl['h'] / 2), a, (0, 0, 1), [(0, 0), (pl['w'], 0), (pl['w'], pl['h']), (0, pl['h'])], t,
               holes=[{'u': u, 'v': v, 'd': H1['d0']} for u, v in H1['points']])
    # PA places the fin with its normal pointing along -ey; the Part frame z = x*y = a x z = (a_y, -a_x, 0) = -ey: material lies on the -ey side of the origin plane,
    # i.e. from k=t down to k=0 - the same slab as the envelope model.
    W.add(fin)
    s0 = sf + res['values']['gapx']
    beam_parts = member_parts('beam', beam, at(s0, t + bs['tw'] / 2), a, ey, beam_len, s0=0.0)
    for p in beam_parts:
        W.add(p)
    web = W.parts['beam.web']
    for i, (u, v) in enumerate(H1['points']):
        st = at(sf + u, -6.0, -pl['h'] / 2 + v)
        axis_pt = st
        lu, lv, _ = web.to_local(axis_pt)
        web.holes.append({'u': lu, 'v': lv, 'd': H1['d0']})
        W.bolt(f'bolt{i + 1}', st, ey, t + bs['tw'] + 12.0, B1['d'], ['fin', 'beam.web'], group='fin', d0=H1['d0'])
    kw = t if cs >= 0 else 0.0
    W.weld('W-free', 'fin', 'host.web', at(sf, kw, -pl['h'] / 2), at(sf, kw, pl['h'] / 2), res['model']['welds']['W1']['a'] if 'welds' in res['model'] and 'W1' in res['model']['welds'] else 5.0)
    W.fit_bolts()
    return W


def verify_fin_plate(det, res, scope, host, beam, **kw):
    W = fin_plate_world(det, res, scope, host, beam, **kw)
    chk = W3.check(W, access=False)
    return {'status': chk['status'], 'errors': sorted(set(chk['errors'])), 'issues': chk['issues'], 'engine': chk['engine'], 'volume_exact': chk['volume_exact'],
            'not_checked': chk['not_checked'], 'world': W}
