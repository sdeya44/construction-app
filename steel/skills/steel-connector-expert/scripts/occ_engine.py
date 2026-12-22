#!/usr/bin/env python3
"""occ_engine.py - EXACT boolean volumes for a world3d.World, through Open CASCADE (OCP / cadquery-ocp).

The geometry DEFINITION lives in world3d (Part, bolts, welds - neutral, stdlib only). This module is only an IMPLEMENTATION of the
volumetric questions on a real B-rep kernel; another kernel can replace it by providing the same `available()` and `exact_checks(W)`.
When OCP is not importable `available()` is False and world3d.check() falls back to its sampled check and SAYS SO (volume_exact=False).

What is exact here (B-rep booleans, tolerance 1e-4 mm in the kernel):
  EXACT_CLASH            common volume of two parts (not member/member) above `vol_tol` mm3
  EXACT_BOLT_CLASH       bolt shank (cylinder of the nominal diameter) cuts a part that is not one of its plies
  EXACT_BOLT_INTERFERENCE  bolt shank cuts the material of one of its own plies (hole too small, off-centre, or cut away)
What is NOT here: fillets of rolled sections (section corners are sharp prisms), washers/nuts/heads as solids, weld solids.
Tubular sections are tessellated by the caller (CHS = 24-sided prism), so a round hole in a tube is exact, the tube wall is not."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from world3d import add, sub, mul, dot, cross, unit, norm

try:
    from OCP.gp import gp_Pnt, gp_Vec, gp_Dir, gp_Ax2
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeFace
    from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeCylinder
    from OCP.BRepAlgoAPI import BRepAlgoAPI_Common, BRepAlgoAPI_Cut
    from OCP.GProp import GProp_GProps
    from OCP.BRepGProp import BRepGProp
    from OCP.Bnd import Bnd_Box
    from OCP.BRepBndLib import BRepBndLib
    _OK = True
except Exception:                                   # kernel not installed: declared, never silent
    _OK = False


def available():
    return _OK


def _vol(shape):
    p = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, p)
    return p.Mass()


def _prism(points3, direction, length):
    mp = BRepBuilderAPI_MakePolygon()
    for p in points3:
        mp.Add(gp_Pnt(*p))
    mp.Close()
    face = BRepBuilderAPI_MakeFace(mp.Wire()).Face()
    d = unit(direction)
    return BRepPrimAPI_MakePrism(face, gp_Vec(d[0] * length, d[1] * length, d[2] * length)).Shape()


def _cyl(c, axis, r, h):
    return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(*c), gp_Dir(*unit(axis))), r, h).Shape()


def _box_oriented(c, ax, h):
    pts = []
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p = add(c, add(mul(ax[0], sx * h[0]), add(mul(ax[1], sy * h[1]), mul(ax[2], -h[2]))))
        pts.append(p)
    return _prism(pts, ax[2], 2 * h[2])


def part_solid(P, big=2.0e4):
    """B-rep of a world3d.Part: extruded polygon, minus holes (cylinders), notches, voids and oblique cuts (half-spaces)."""
    pts = [P.to_world(u, v, 0.0) for u, v in P.poly]
    S = _prism(pts, P.z, P.t)
    cuts = []
    for h in P.holes:
        cuts.append(_cyl(P.to_world(h['u'], h['v'], -1.0), P.z, h['d'] / 2.0, P.t + 2.0))
    for n in P.notches:
        r = [(n[0], n[1]), (n[2], n[1]), (n[2], n[3]), (n[0], n[3])]
        cuts.append(_prism([P.to_world(u, v, -1.0) for u, v in r], P.z, P.t + 2.0))
    for b in P.voids:
        if isinstance(b, dict):
            cuts.append(_box_oriented(b['c'], b['ax'], b['h']))
        else:
            c = ((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2)
            cuts.append(_box_oriented(c, ((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2)))
    for n, c in P.clips:                              # keep n.p >= c : remove the slab below the plane
        n = unit(n)
        ref = (1.0, 0.0, 0.0) if abs(n[0]) < 0.9 else (0.0, 1.0, 0.0)
        e1 = unit(cross(n, ref))
        e2 = cross(n, e1)
        o = mul(n, c)
        quad = [add(o, add(mul(e1, sx * big), mul(e2, sy * big))) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        cuts.append(_prism(quad, mul(n, -1.0), big))
    for c in cuts:
        S = BRepAlgoAPI_Cut(S, c).Shape()
    return S


def bolt_solid(b):
    r = b['d'] / 2.0
    return _cyl(b['start'], b['direction'], r, b['length'])


def _bbox(shape):
    bb = Bnd_Box()
    BRepBndLib.Add_s(shape, bb)
    return (bb.CornerMin().X(), bb.CornerMin().Y(), bb.CornerMin().Z(), bb.CornerMax().X(), bb.CornerMax().Y(), bb.CornerMax().Z())


def _overlap(a, b, m=0.0):
    return all(a[i] <= b[i + 3] + m and b[i] <= a[i + 3] + m for i in range(3))


def exact_checks(W, vol_tol=1.0, skip_member_pairs=False):
    """Returns (issues, stats). vol_tol (mm3) is the smallest common volume reported: contact (zero volume) never triggers it, interference
    of 0.01 mm over a 10 x 10 mm area (1 mm3) does."""
    if not _OK:
        raise RuntimeError('Open CASCADE (OCP) is not available')
    issues, solids, boxes = [], {}, {}
    for pid, P in W.parts.items():
        solids[pid] = part_solid(P)
        try:
            boxes[pid] = _bbox(solids[pid])
        except Exception:                                  # nothing left of the part (fully cut away): no volume, nothing to clash with
            boxes[pid] = None
    ids = list(W.parts)
    n_pairs = 0
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            A, B = W.parts[ids[i]], W.parts[ids[j]]
            if A.kind == 'member' and B.kind == 'member' and (A.role == B.role or (skip_member_pairs and not W.meta.get('check_member_pairs', True))):
                continue                      # walls of ONE member overlap at corners by construction; different members are checked
            if boxes[A.id] is None or boxes[B.id] is None or not _overlap(boxes[A.id], boxes[B.id], 0.01):
                continue
            n_pairs += 1
            v = _vol(BRepAlgoAPI_Common(solids[A.id], solids[B.id]).Shape())
            if v > vol_tol:
                issues.append({'severity': 'error', 'code': 'EXACT_CLASH', 'message': f'{A.id} and {B.id} overlap by {v:.1f} mm3 (exact boolean)', 'parts': [A.id, B.id], 'volume_mm3': v})
    for b in W.bolts:
        sh = bolt_solid(b)
        bb = _bbox(sh)
        for pid, S in solids.items():
            if boxes[pid] is None or not _overlap(bb, boxes[pid], 0.01):
                continue
            v = _vol(BRepAlgoAPI_Common(sh, S).Shape())
            n_pairs += 1
            if v > vol_tol:
                own = pid in b['plies']
                issues.append({'severity': 'error', 'code': 'EXACT_BOLT_INTERFERENCE' if own else 'EXACT_BOLT_CLASH', 'bolt': b['id'], 'part': pid, 'volume_mm3': v,
                               'message': (f"bolt {b['id']} (d={b['d']:g}) cuts {v:.1f} mm3 of the material of its own ply {pid}: hole too small, off-centre or cut away" if own
                                           else f"bolt {b['id']} passes through {pid} which is not one of its plies ({v:.1f} mm3)")})
    return issues, {'engine': 'Open CASCADE (OCP)', 'pairs_tested': n_pairs, 'vol_tol_mm3': vol_tol}


def volume(W, pid):
    try:
        return _vol(part_solid(W.parts[pid]))
    except Exception:
        return 0.0
