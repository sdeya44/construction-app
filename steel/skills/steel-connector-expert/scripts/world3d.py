#!/usr/bin/env python3
"""world3d.py - spatial truth of a connector in ONE world coordinate system (mm, right-handed). Stdlib only, neutral.

World model (plain dict):
  parts  : {id: {'kind': 'member'|'plate', 'frame': {'o','x','y'}, 'polygon': [(u,v)..] convex CCW, 't',
                 'holes': [{'u','v','d'}], 'notches': [(u0,v0,u1,v1)], 'voids': [world boxes]}}
           A prism has its local frame x,y (in-plane) and z = x cross y (thickness direction), material between z=0 and z=t.
           member parts come from sections3d.member_solids (web / flanges / walls) - they carry holes and voids too.
  bolts  : [{'id','start','direction','length','d','plies':[part ids in order],'head_at':'start'|'end','group'}]
  welds  : [{'id','a','b','start','end','throat'}]
  contacts: [{'plate','part','face':'z0'|'z1'}]   plate face that must lie on the part surface

check(model) answers - from the PLACED geometry, not from the declared constraints:
  HOLE_MISALIGNED   bolt axis does not pass through the hole of a ply (distance > tol) or the hole is missing
  BOLT_OBLIQUE      bolt axis not normal to a ply (> 3 deg)
  HOLE_NO_BOLT      a drilled hole no bolt axis passes through
  BOLT_CLASH        bolt shank cuts solid material of a part that is not one of its plies (sampled)
  VOLUME_CLASH      material of two parts overlaps (sampled volumetrically, holes/notches/voids excluded, 0.3 mm tolerance)
  CONTACT_GAP       a plate face declared to bear on a part is not on its surface (gap/overhang)
  WELD_PATH         a weld seam is not on both parts after notches/voids, or is shortened by them (length reported)
  ACCESS_*          head / nut tool envelope hits material (warning, generic socket envelope)
Scope: convex prismatic envelopes with rectangular notches and boxes as voids; no fillets, weld solids, washers, tolerances of
rolled sections. Needs an external CAD kernel for: true fillets, exact boolean volumes, weld preparation and welder access."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl, sections3d as S3

T = 1e-9


def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, s): return (a[0] * s, a[1] * s, a[2] * s)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def norm(a): return math.sqrt(dot(a, a))
def unit(a):
    n = norm(a)
    if n < 1e-12:
        raise ValueError('zero vector')
    return mul(a, 1 / n)


# ------------------------------------------------------------------------------------------------------------- parts
def _finite(name, v, n):
    if not isinstance(v, (list, tuple)) or len(v) != n or not all(isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) for x in v):
        raise ValueError(f'{name}: {v!r} must be {n} finite numbers')


def hole_dist(h, u, v):
    """Distance from (u, v) to the centre line of a hole: a round hole has a point centre, a SLOT ('sl' = overall length, 'dir' = 'u'|'v') a segment of
    length sl - d (V4.1: slotted holes are part of the world model)."""
    sl = h.get('sl')
    if not sl or sl <= h['d']:
        return math.hypot(u - h['u'], v - h['v'])
    e = (sl - h['d']) / 2.0
    if h.get('dir', 'u') == 'u':
        return math.hypot(u - max(h['u'] - e, min(h['u'] + e, u)), v - h['v'])
    return math.hypot(u - h['u'], v - max(h['v'] - e, min(h['v'] + e, v)))


class Part:
    def __init__(self, pid, kind, o, x, y, polygon, t, holes=None, notches=None, voids=None, role='', clips=None):
        self.id, self.kind, self.role = pid, kind, role
        _finite(f'{pid}.o', o, 3)                                          # V4.1: finite, well-formed inputs only (no NaN geometry that compares False everywhere)
        _finite(f'{pid}.x', x, 3)
        _finite(f'{pid}.y', y, 3)
        if not isinstance(pid, str) or not pid:
            raise ValueError('part id must be a non-empty string')
        if kind not in ('member', 'plate'):
            raise ValueError(f'{pid}: kind must be member or plate, got {kind!r}')
        if not isinstance(t, (int, float)) or isinstance(t, bool) or not math.isfinite(t):
            raise ValueError(f'{pid}: thickness {t!r} is not a finite number')
        for p in polygon:
            _finite(f'{pid}.polygon', p, 2)
        for h in (holes or []):
            if not all(isinstance(h.get(k), (int, float)) and not isinstance(h.get(k), bool) and math.isfinite(h.get(k)) for k in ('u', 'v', 'd')) or h['d'] <= 0:
                raise ValueError(f'{pid}: hole {h!r} needs finite u, v and d > 0')
        self.o, self.x, self.y = tuple(o), unit(x), unit(y)
        if abs(dot(self.x, self.y)) > 1e-6:
            raise ValueError(f'{pid}: frame not orthogonal')
        self.z = cross(self.x, self.y)
        self.poly = [tuple(p) for p in polygon]
        self.t = float(t)
        if self.t <= 0 or len(self.poly) < 3:
            raise ValueError(f'{pid}: invalid thickness/polygon')
        self.holes = [dict(h) for h in (holes or [])]
        self.notches = [tuple(n) for n in (notches or [])]
        self.voids = [dict(v) if isinstance(v, dict) else tuple(v) for v in (voids or [])]   # world boxes: AABB (x0,y0,z0,x1,y1,z1) or oriented {'c','ax','h'}
        self.clips = [(tuple(n), float(c)) for n, c in (clips or [])]   # world half-spaces kept: n.p >= c (oblique cuts)
        self.edges = list(zip(self.poly, self.poly[1:] + self.poly[:1]))

    def to_world(self, u, v, w=0.0):
        return add(self.o, add(mul(self.x, u), add(mul(self.y, v), mul(self.z, w))))

    def to_local(self, p):
        d = sub(p, self.o)
        return dot(d, self.x), dot(d, self.y), dot(d, self.z)

    def in_polygon(self, u, v, inset=0.0):
        """Point in (possibly non-convex) polygon; inset>0 also requires distance >= inset to every edge, inset<0 allows that overshoot."""
        inside = False
        dmin = float('inf')
        for (a, b) in self.edges:
            ex, ey = b[0] - a[0], b[1] - a[1]
            L2 = ex * ex + ey * ey
            k = 0.0 if L2 < 1e-18 else max(0.0, min(1.0, ((u - a[0]) * ex + (v - a[1]) * ey) / L2))
            dmin = min(dmin, math.hypot(u - a[0] - k * ex, v - a[1] - k * ey))
            if (a[1] > v) != (b[1] > v) and u < a[0] + (v - a[1]) * ex / ey:
                inside = not inside
        if inset < 0:
            return inside or dmin <= -inset + 1e-9
        return inside and dmin >= inset - 1e-9

    def in_hole(self, u, v):
        return any(hole_dist(h, u, v) < h['d'] / 2 - 1e-9 for h in self.holes)

    def in_notch(self, u, v):
        return any(n[0] - 1e-9 < u < n[2] + 1e-9 and n[1] - 1e-9 < v < n[3] + 1e-9 for n in self.notches)

    def in_void(self, p):
        for b in self.voids:
            if isinstance(b, dict):                       # oriented box {'c': centre, 'ax': (ex, ey, ez), 'h': (hx, hy, hz)}
                d = sub(p, b['c'])
                if all(abs(dot(d, b['ax'][i])) < b['h'][i] for i in range(3)):
                    return True
            elif b[0] < p[0] < b[3] and b[1] < p[1] < b[4] and b[2] < p[2] < b[5]:
                return True
        return False

    def material_at(self, p, tol=0.0):
        """True if the world point is inside the part's material (hole, notch and void excluded)."""
        u, v, w = self.to_local(p)
        if w < tol or w > self.t - tol:
            return False
        if not self.in_polygon(u, v, tol) or self.clipped(p):
            return False
        return not (self.in_hole(u, v) or self.in_notch(u, v) or self.in_void(p))

    def clipped(self, p, slack=0.0):
        return any(dot(n, p) < c - slack for n, c in self.clips)

    def solid_at(self, p, tol=0.0):
        """Inside the envelope ignoring holes/notches/voids."""
        u, v, w = self.to_local(p)
        return tol <= w <= self.t - tol and self.in_polygon(u, v, tol) and not self.clipped(p)

    def vertices(self):
        return [self.to_world(u, v, w) for w in (0.0, self.t) for u, v in self.poly]

    def bbox(self):
        vs = self.vertices()
        return [min(p[i] for p in vs) for i in range(3)] + [max(p[i] for p in vs) for i in range(3)]


def rect_polygon(w, h):
    return [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]


def clip_polygon(poly, n, c):
    """Sutherland-Hodgman clip of a 2D convex polygon to the half plane n.p >= c."""
    out = []
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]
        sp, sq = n[0] * p[0] + n[1] * p[1] - c, n[0] * q[0] + n[1] * q[1] - c
        if sp >= 0:
            out.append(p)
        if (sp >= 0) != (sq >= 0):
            k = sp / (sp - sq)
            out.append((p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1])))
    return out


def member_parts(prefix, section, origin, axis, y_dir, length, s0=0.0, voids=None, clips=None):
    """Member as convex prisms in world frames (web/flanges or walls). `voids` (world boxes) cut every part they touch."""
    pl = S3.Placement(origin, axis, y_dir)
    parts = []
    for d in S3.member_solids(prefix, section, pl, length, s0):
        poly = d['polygon']
        parts.append(Part(d['id'], 'member', d['origin'], d['x'], d['y'], poly, d['t'], voids=voids, role=prefix, clips=clips))
    return parts


# ------------------------------------------------------------------------------------------------------------- model
class World:
    def __init__(self):
        self.parts = {}
        self.bolts = []
        self.welds = []
        self.contacts = []
        self.meta = {}

    def add(self, *parts):
        for p in parts:
            if p.id in self.parts:
                raise ValueError('duplicate part ' + p.id)
            self.parts[p.id] = p
        return self

    def bolt(self, bid, start, direction, length, d, plies, group='', head_at='start', d0=None, grade='8.8'):
        if not isinstance(bid, str) or not bid or any(b['id'] == bid for b in self.bolts):
            raise ValueError(f'bolt id {bid!r} must be a non-empty string, unique in the world')
        _finite(f'bolt {bid}.start', start, 3)
        _finite(f'bolt {bid}.direction', direction, 3)
        if math.sqrt(sum(x * x for x in direction)) < 1e-9:
            raise ValueError(f'bolt {bid}: direction has zero length')
        for k, v in (('length', length), ('d', d)):
            if not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v) or v <= 0:
                raise ValueError(f'bolt {bid}: {k}={v!r} must be a finite number > 0')
        if d0 is not None and (not isinstance(d0, (int, float)) or isinstance(d0, bool) or not math.isfinite(d0) or d0 < d):
            raise ValueError(f'bolt {bid}: d0={d0!r} must be a finite number >= d')
        if not plies or not all(isinstance(p, str) for p in plies):
            raise ValueError(f'bolt {bid}: plies must be a non-empty list of part ids')
        if head_at not in ('start', 'end'):
            raise ValueError(f"bolt {bid}: head_at must be 'start' or 'end', got {head_at!r}")
        if grade not in ('4.6', '4.8', '5.6', '5.8', '6.8', '8.8', '10.9'):
            raise ValueError(f'bolt {bid}: unknown bolt grade {grade!r}')
        self.bolts.append({'id': bid, 'start': tuple(start), 'direction': unit(direction), 'length': float(length), 'd': float(d), 'plies': list(plies),
                           'group': group or bid, 'head_at': head_at, 'd0': d0, 'grade': grade})
        return self

    def weld(self, wid, a, b, start, end, throat, tol=0.5):
        _finite(f'weld {wid}.start', start, 3)
        _finite(f'weld {wid}.end', end, 3)
        if not isinstance(throat, (int, float)) or isinstance(throat, bool) or not math.isfinite(throat) or throat <= 0:
            raise ValueError(f'weld {wid}: throat {throat!r} must be a finite number > 0')
        self.welds.append({'id': wid, 'a': a, 'b': b, 'start': tuple(start), 'end': tuple(end), 'throat': float(throat), 'tol': float(tol)})
        return self

    def contact(self, plate, part, face):
        self.contacts.append({'plate': plate, 'part': part, 'face': face})
        return self

    def fit_bolts(self):
        """Select the bolt length from the placed plies: head bearing on the first ply face, length = grip + washer/nut/thread allowance rounded UP
        to a standard length (5 mm steps to 100, 10 mm steps above). Sets b['grip'] and b['std_length']."""
        for b in self.bolts:
            a = b['direction']
            spans = []
            for pid in b['plies']:
                P = self.parts.get(pid)
                if P is None or abs(dot(a, P.z)) < 1e-9:
                    continue
                ss = [dot(sub(P.to_world(0, 0, w_), b['start']), a) for w_ in (0.0, P.t)]
                spans.append((min(ss), max(ss)))
            if not spans:
                continue
            s0 = min(s[0] for s in spans)
            s1 = max(s[1] for s in spans)
            if b.get('auto_flip', True):
                # head and nut zones are solids too: choose the orientation (head on the s0 side or on the s1 side) whose head + nut zones are clear
                hz = 0.7 * b['d'] + 4.0
                nz = nut_allowance(b['d'])
                def hits(head_s, dirsign):
                    n = 0
                    for zone, (za, zb) in (('head', (head_s - dirsign * hz, head_s)), ('nut', (head_s + dirsign * (s1 - s0), head_s + dirsign * (s1 - s0 + nz)))):
                        for k in range(7):
                            sA = za + (zb - za) * k / 6.0
                            c = add(b['start'], mul(a, sA))
                            ref = (1.0, 0.0, 0.0) if abs(a[0]) < 0.9 else (0.0, 1.0, 0.0)
                            e1 = unit(cross(a, ref))
                            e2 = cross(a, e1)
                            for ang in (0.0, 1.5708, 3.1416, 4.7124):
                                p = add(c, add(mul(e1, 0.45 * b['d'] * math.cos(ang)), mul(e2, 0.45 * b['d'] * math.sin(ang))))
                                for pid, Q in self.parts.items():
                                    if pid not in b['plies'] and Q.material_at(p):
                                        n += 1
                                        break
                    return n
                if hits(s0, +1) > hits(s1, -1):
                    b['start'] = add(b['start'], mul(a, s1))
                    b['direction'] = mul(a, -1.0)
                    b['flipped'] = True
                    a = b['direction']
                    s0, s1 = 0.0, s1 - s0
                    need = (s1 - s0) + nut_allowance(b['d'])
                    step = 5.0 if need <= 100 else 10.0
                    b['grip'], b['length'], b['std_length'] = s1 - s0, step * math.ceil(need / step - 1e-9), step * math.ceil(need / step - 1e-9)
                    continue
            need = (s1 - s0) + nut_allowance(b['d'])
            step = 5.0 if need <= 100 else 10.0
            L = step * math.ceil(need / step - 1e-9)
            b['start'] = add(b['start'], mul(a, s0))
            b['grip'], b['length'], b['std_length'] = s1 - s0, L, L
        return self

    def transform(self, Rm, tr=(0.0, 0.0, 0.0)):
        """Rigid motion of the WHOLE model: p -> Rm p + tr (Rm 3x3 rotation, rows; det must be +1). Every frame, bolt axis, weld, clip plane and
        void follows, so a connector built in its own frame can be placed anywhere (rotation of a connector in space)."""
        R_ = [tuple(float(x) for x in r) for r in Rm]
        if len(R_) != 3 or any(len(r) != 3 for r in R_):
            raise ValueError('rotation must be 3x3')
        det = (R_[0][0] * (R_[1][1] * R_[2][2] - R_[1][2] * R_[2][1]) - R_[0][1] * (R_[1][0] * R_[2][2] - R_[1][2] * R_[2][0]) + R_[0][2] * (R_[1][0] * R_[2][1] - R_[1][1] * R_[2][0]))
        if abs(det - 1.0) > 1e-6 or any(abs(dot(R_[i], R_[j]) - (1.0 if i == j else 0.0)) > 1e-6 for i in range(3) for j in range(3)):
            raise ValueError('not a proper rotation (orthonormal, det +1)')
        rv = lambda v: tuple(dot(R_[i], v) for i in range(3))
        rp = lambda p: add(rv(p), tr)
        for P in self.parts.values():
            P.o = rp(P.o)
            P.x, P.y = rv(P.x), rv(P.y)
            P.z = cross(P.x, P.y)
            P.clips = [(rv(n), c + dot(rv(n), tr)) for n, c in P.clips]
            nv = []
            for b in P.voids:
                if isinstance(b, dict):
                    nv.append({'c': rp(b['c']), 'ax': tuple(rv(a_) for a_ in b['ax']), 'h': b['h']})
                else:
                    c = ((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2)
                    nv.append({'c': rp(c), 'ax': (rv((1, 0, 0)), rv((0, 1, 0)), rv((0, 0, 1))), 'h': ((b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2)})
            P.voids = nv
        for b in self.bolts:
            b['start'], b['direction'] = rp(b['start']), rv(b['direction'])
        for w in self.welds:
            w['start'], w['end'] = rp(w['start']), rp(w['end'])
        return self

    def translate_part(self, pid, delta):
        p = self.parts[pid]
        p.o = add(p.o, tuple(delta))
        return self


# ------------------------------------------------------------------------------------------------------------- checks
def _issue(sev, code, msg, **kw):
    return {'severity': sev, 'code': code, 'message': msg, **kw}


def _nearest_hole(part, u, v):
    best = None
    for i, h in enumerate(part.holes):
        dd = hole_dist(h, u, v)
        if best is None or dd < best[0]:
            best = (dd, i, h)
    return best


def check_bolts(W, tol=1.0, tilt_deg=3.0):
    """Bolt axes versus the holes of every ply in the world frame. Also: orphan holes."""
    out, used = [], {pid: set() for pid in W.parts}
    for b in W.bolts:
        a = b['direction']
        for pid in b['plies']:
            P = W.parts.get(pid)
            if P is None:
                out.append(_issue('error', 'REF_MISSING', f"bolt {b['id']}: ply {pid} does not exist", bolt=b['id'], part=pid))
                continue
            cosang = abs(dot(a, P.z))
            if cosang < math.cos(math.radians(tilt_deg)):
                out.append(_issue('error', 'BOLT_OBLIQUE', f"bolt {b['id']} is {math.degrees(math.acos(min(1.0, cosang))):.1f} deg off the normal of {pid}", bolt=b['id'], part=pid))
                continue
            # intersection of the axis with the mid-plane of the ply
            mid = P.to_world(0, 0, P.t / 2)
            denom = dot(a, P.z)
            s = dot(sub(mid, b['start']), P.z) / denom
            pt = add(b['start'], mul(a, s))
            u, v, w = P.to_local(pt)
            s0_, s1_ = [dot(sub(P.to_world(0, 0, w_), b['start']), a) for w_ in (0.0, P.t)]
            if not (0 <= s <= b['length']):
                out.append(_issue('error', 'BOLT_SHORT', f"bolt {b['id']}: ply {pid} lies outside the bolt (s={s:.1f}, length {b['length']:.0f})", bolt=b['id'], part=pid))
                continue
            if min(s0_, s1_) < -0.5 or max(s0_, s1_) > b['length'] + 0.5:
                out.append(_issue('error', 'BOLT_SHORT', f"bolt {b['id']} does not pass through the whole thickness of {pid} (ply spans s={min(s0_, s1_):.1f}..{max(s0_, s1_):.1f}, bolt 0..{b['length']:.0f})", bolt=b['id'], part=pid))
                continue
            nh = _nearest_hole(P, u, v)
            if nh is None:
                out.append(_issue('error', 'HOLE_MISALIGNED', f"bolt {b['id']}: ply {pid} has no hole at all (axis at u={u:.1f}, v={v:.1f})", bolt=b['id'], part=pid))
                continue
            dd, i, h = nh
            clr = (h['d'] - b['d']) / 2.0
            if dd <= tol and h['d'] >= b['d'] - 1e-9 and dd > clr + 1e-6:
                out.append(_issue('error', 'HOLE_CLEARANCE', f"bolt {b['id']}: axis is {dd:.2f} mm off the centre of the hole in {pid}, but hole {h['d']:g} - bolt {b['d']:g} leaves only {clr:.2f} mm per side", bolt=b['id'], part=pid, offset_mm=dd, available_mm=clr))
            if dd > tol:
                out.append(_issue('error', 'HOLE_MISALIGNED', f"bolt {b['id']}: axis misses the nearest hole of {pid} by {dd:.1f} mm (tolerance {tol} mm)", bolt=b['id'], part=pid, offset_mm=dd))
                continue
            used[pid].add(i)
            if h['d'] < b['d'] - 1e-9:
                out.append(_issue('error', 'HOLE_SMALLER_THAN_BOLT', f"bolt {b['id']}: hole {h['d']} < bolt {b['d']} in {pid}", bolt=b['id'], part=pid))
            if not P.in_polygon(u, v, h['d'] / 2):
                out.append(_issue('error', 'HOLE_CUT_EDGE', f"bolt {b['id']}: hole in {pid} breaks the plate edge", bolt=b['id'], part=pid))
            rim = [P.to_world(u + h['d'] / 2 * math.cos(k * math.pi / 4), v + h['d'] / 2 * math.sin(k * math.pi / 4), P.t / 2) for k in range(8)] + [P.to_world(u, v, P.t / 2)]
            if any(P.in_void(q) or P.clipped(q) for q in rim):
                out.append(_issue('error', 'HOLE_CUT', f"bolt {b['id']}: a cut (void/oblique cut) removes material from the hole in {pid}", bolt=b['id'], part=pid))
            if P.in_notch(u, v) or any(n[0] - h['d'] / 2 < u < n[2] + h['d'] / 2 and n[1] - h['d'] / 2 < v < n[3] + h['d'] / 2 for n in P.notches):
                out.append(_issue('error', 'HOLE_IN_CUT', f"bolt {b['id']}: hole in {pid} falls in a notch/cut", bolt=b['id'], part=pid))
    for pid, P in W.parts.items():
        if P.kind == 'plate':
            for i, h in enumerate(P.holes):
                if i not in used[pid]:
                    out.append(_issue('warning', 'HOLE_NO_BOLT', f'plate {pid}: hole {i} at ({h["u"]:.0f},{h["v"]:.0f}) has no bolt through it', part=pid))
    return out


def nut_allowance(d):
    """Shank length needed beyond the last ply: washer 4 + nut 0.8 d + at least one thread pitch beyond the nut (EN 14399/ISO 4032 order of magnitude)."""
    return 4.0 + 0.8 * d + max(3.0, 0.12 * d)


def check_bolt_length(W):
    """The bolt must be long enough for the grip PLUS washer, nut and thread beyond the nut. Grip = distance between the outer faces of the plies."""
    out = []
    for b in W.bolts:
        spans = []
        for pid in b['plies']:
            P = W.parts.get(pid)
            if P is None or abs(dot(b['direction'], P.z)) < 1e-9:
                continue
            ss = [dot(sub(P.to_world(0, 0, w_), b['start']), b['direction']) for w_ in (0.0, P.t)]
            spans.append((min(ss), max(ss)))
        if not spans:
            continue
        last = max(s[1] for s in spans)
        need = nut_allowance(b['d'])
        if b['length'] - last < need - 0.5:
            out.append(_issue('error', 'BOLT_SHORT', f"bolt {b['id']}: only {b['length'] - last:.1f} mm of shank beyond the last ply, washer + nut + thread need {need:.1f} mm", bolt=b['id'], beyond_mm=b['length'] - last, required_mm=need))
    return out


def _samples(P, step, inset=0.3, box=None):
    """Sample points of the material of a part: in-plane grid x 3 layers through the thickness. `box` (world min/max) limits the grid to
    the part of P that can touch it."""
    xs = [p[0] for p in P.poly]
    ys = [p[1] for p in P.poly]
    u0, u1, v0, v1 = min(xs), max(xs), min(ys), max(ys)
    if box is not None:
        lc = [P.to_local((x, y, z)) for x in (box[0], box[3]) for y in (box[1], box[4]) for z in (box[2], box[5])]
        u0, u1 = max(u0, min(c[0] for c in lc)), min(u1, max(c[0] for c in lc))
        v0, v1 = max(v0, min(c[1] for c in lc)), min(v1, max(c[1] for c in lc))
        if u1 < u0 or v1 < v0:
            return
    nu = max(1, int((u1 - u0) / step) + 1)
    nv = max(1, int((v1 - v0) / step) + 1)
    layers = sorted({inset, P.t / 2, P.t - inset})
    for i in range(nu + 1):
        u = u0 + (u1 - u0) * i / nu
        for j in range(nv + 1):
            v = v0 + (v1 - v0) * j / nv
            if not P.in_polygon(u, v, inset):
                continue
            for w in layers:
                p = P.to_world(u, v, w)
                if P.material_at(p):
                    yield p


def _bb_overlap(a, b, m=1.0):
    return all(a[i] <= b[i + 3] + m and b[i] <= a[i + 3] + m for i in range(3))


def check_volumes(W, step=6.0, max_hits=2):
    """Material of different parts must not overlap (sampled). A part pair with declared contact is checked the same way:
    contact is allowed (zero thickness overlap), penetration deeper than ~0.3 mm is not."""
    out, ids = [], list(W.parts)
    bbs = {i: W.parts[i].bbox() for i in ids}
    for ia in range(len(ids)):
        for ib in range(ia + 1, len(ids)):
            A, B = W.parts[ids[ia]], W.parts[ids[ib]]
            if A.kind == 'member' and B.kind == 'member':
                continue
            if not _bb_overlap(bbs[A.id], bbs[B.id], 0.0):
                continue
            hits, worst = 0, None
            for P, Q in ((A, B), (B, A)):
                for p in _samples(P, step, box=bbs[Q.id]):
                    if Q.material_at(p):
                        hits += 1
                        worst = p if worst is None else worst
            if hits > max_hits:
                out.append(_issue('error', 'VOLUME_CLASH', f'{A.id} and {B.id} overlap ({hits} sample points inside both)', parts=[A.id, B.id], where=worst))
    return out


def check_bolt_clash(W, ang_steps=6):
    """The shank (radius d/2) of each bolt may pass only through its declared plies, and there only through their holes."""
    out = []
    for b in W.bolts:
        n = max(2, int(b['length'] / 2.0))
        a = b['direction']
        ref = (1.0, 0.0, 0.0) if abs(a[0]) < 0.9 else (0.0, 1.0, 0.0)
        e1 = unit(cross(a, ref))
        e2 = cross(a, e1)
        r = b['d'] / 2 - 0.3
        hit = {}
        for k in range(n + 1):
            c = add(b['start'], mul(a, b['length'] * k / n))
            for q in range(ang_steps):
                th = 2 * math.pi * q / ang_steps
                p = add(c, add(mul(e1, r * math.cos(th)), mul(e2, r * math.sin(th))))
                for pid, P in W.parts.items():
                    if pid not in b['plies'] and P.material_at(p):
                        hit[pid] = hit.get(pid, 0) + 1
        for pid, cnt in hit.items():
            out.append(_issue('error', 'BOLT_CLASH', f"bolt {b['id']} shank passes through {pid} which is not one of its plies", bolt=b['id'], part=pid))
    return out


def check_contacts(W, tol=0.6, search=15.0):
    """A plate face declared to bear on a part must lie on the part's surface where the two overlap in projection: sample the face,
    march along the outward normal. Hit within tol -> contact; hit farther (<= search) -> gap; no hit -> outside the footprint (ignored).
    Needs some footprint (>= 20 % of the sampled face) or the declaration is meaningless."""
    out = []
    for c in W.contacts:
        P, Q = W.parts.get(c['plate']), W.parts.get(c['part'])
        if P is None or Q is None:
            out.append(_issue('error', 'REF_MISSING', f"contact {c['plate']} on {c['part']}: part missing", plate=c['plate']))
            continue
        w0 = 0.0 if c['face'] == 'z0' else P.t
        nrm = mul(P.z, -1.0 if c['face'] == 'z0' else 1.0)
        xs = [p[0] for p in P.poly]
        ys = [p[1] for p in P.poly]
        total = on = gap = 0
        worst = 0.0
        for i in range(0, 9):
            for j in range(0, 9):
                u = min(xs) + (max(xs) - min(xs)) * i / 8
                v = min(ys) + (max(ys) - min(ys)) * j / 8
                if not P.in_polygon(u, v, 1.0) or P.in_notch(u, v):
                    continue
                total += 1
                p0 = P.to_world(u, v, w0)
                hit = None
                k = -tol
                while k <= search:
                    q = add(p0, mul(nrm, k))
                    if Q.solid_at(q, 0.0) and not Q.in_void(q):
                        hit = k
                        break
                    k += 0.2
                if hit is None:
                    continue
                if hit <= tol:
                    on += 1
                else:
                    gap += 1
                    worst = max(worst, hit)
        if total == 0 or (on + gap) < 0.2 * total:
            out.append(_issue('error', 'CONTACT_NONE', f"plate {P.id} declared on {Q.id} but their faces share almost no footprint", plate=P.id, part=Q.id))
        elif gap > 0:
            out.append(_issue('error' if gap > 0.1 * (on + gap) else 'warning', 'CONTACT_GAP', f"plate {P.id} on {Q.id}: {gap} of {on + gap} footprint samples have a gap up to {worst:.1f} mm", plate=P.id, part=Q.id, gap_mm=worst))
    return out


def weld_path(W, w, n=60):
    tol = w.get('tol', 0.5)
    """Length of the seam that really lies on both parts' material after cuts (sampled): returns (total, on_both, on_a, on_b)."""
    A, B = W.parts[w['a']], W.parts[w['b']]
    p, q = w['start'], w['end']
    L = norm(sub(q, p))
    ok = ona = onb = 0
    for k in range(n + 1):
        pt = add(p, mul(sub(q, p), k / n))
        a_ok = _near_material(A, pt, tol)
        b_ok = _near_material(B, pt, tol)
        ona += a_ok
        onb += b_ok
        ok += (a_ok and b_ok)
    f = lambda x: L * x / (n + 1)
    return L, f(ok), f(ona), f(onb)


def _near_material(P, pt, tol=0.5):
    """The point is on the part's surface (within tol of the material) and not inside a notch/void/hole."""
    u, v, w = P.to_local(pt)
    if w < -tol or w > P.t + tol or not P.in_polygon(u, v, -tol) or P.clipped(pt, tol):
        return False
    if P.in_notch(u, v) and not any(abs(u - e) < tol for n in P.notches for e in (n[0], n[2])) and not any(abs(v - e) < tol for n in P.notches for e in (n[1], n[3])):
        return False
    if any(b[0] < pt[0] < b[3] and b[1] < pt[1] < b[4] and b[2] < pt[2] < b[5] for b in P.voids):
        return False
    return True


def check_welds(W, shorten_warn=0.05):
    out = []
    for w in W.welds:
        if w['a'] not in W.parts or w['b'] not in W.parts or w['a'] == w['b']:
            out.append(_issue('error', 'WELD_TARGET', f"weld {w['id']} joins {w['a']} and {w['b']}: a part is missing or the same", weld=w['id']))
            continue
        L, both, ona, onb = weld_path(W, w)
        if L < 1e-6:
            out.append(_issue('error', 'WELD_PATH', f"weld {w['id']} has zero length", weld=w['id']))
            continue
        if both < 0.5 * L:
            out.append(_issue('error', 'WELD_PATH', f"weld {w['id']}: only {both:.0f} of {L:.0f} mm lie on both parts (a {w['a']}:{ona:.0f}, b {w['b']}:{onb:.0f})", weld=w['id'], on_both=both, length=L))
        elif both < (1 - shorten_warn) * L:
            out.append(_issue('warning', 'WELD_SHORTENED', f"weld {w['id']}: effective {both:.0f} of {L:.0f} mm after cuts/edges", weld=w['id'], on_both=both, length=L))
        w['effective_length'] = both
    return out


def check_access(W, tool_radius_extra=8.0, head_len=40.0, nut_len=30.0):
    """Generic socket/wrench envelope on the head side (radius = washer/2 + extra) and nut side. Warning-level."""
    out = []
    for b in W.bolts:
        a = b['direction']
        dw = 1.9 * b['d']
        r = dw / 2 + tool_radius_extra
        ref = (1.0, 0.0, 0.0) if abs(a[0]) < 0.9 else (0.0, 1.0, 0.0)
        e1 = unit(cross(a, ref))
        e2 = cross(a, e1)
        for side, base, sign, ln in (('head', b['start'], -1.0, head_len), ('nut', add(b['start'], mul(a, b['length'])), 1.0, nut_len)):
            blocked = set()
            for k in range(1, 9):
                c = add(base, mul(a, sign * (0.5 + ln * k / 8)))
                for q in range(8):
                    th = math.pi / 4 * q
                    for rr in (0.0, r * 0.5, r):
                        p = add(c, add(mul(e1, rr * math.cos(th)), mul(e2, rr * math.sin(th))))
                        for pid, P in W.parts.items():
                            if P.material_at(p):
                                blocked.add(pid)
            if blocked:
                out.append(_issue('warning', 'ACCESS_' + side.upper(), f"bolt {b['id']} {side} side: tool/nut envelope hits {sorted(blocked)}", bolt=b['id'], parts=sorted(blocked)))
    return out


def check(W, tol=1.0, step=6.0, access=True, exact='auto'):
    """All spatial checks. exact: 'auto' (use Open CASCADE when importable), True (require it) or False (sampled only).
    Returns {'status','issues','errors','volume_exact','engine','not_checked'}. status FAIL on any error; PASS_SCOPED otherwise.
    Without a kernel the volume and bolt-clash checks are SAMPLED (step mm) and the result says volume_exact=False: a clash smaller than
    about the step can be missed, and this is listed in not_checked - it is never reported as exact."""
    try:
        import occ_engine as OCC
        kernel = OCC.available()
        st = OCC.self_test() if kernel else {'ok': False, 'reason': 'Open CASCADE (OCP) is not importable'}
    except Exception as e:
        OCC, kernel, st = None, False, {'ok': False, 'reason': f'kernel module failed to load: {type(e).__name__}: {e}'}
    kernel_ok = bool(kernel and st.get('ok'))
    if exact is True and not kernel_ok:                    # exact verification REQUIRED: a missing / faulty kernel BLOCKS it (never silently sampled)
        raise RuntimeError('exact volume check requested but not possible: ' + (st.get('reason') or 'Open CASCADE (OCP) is not available'))
    use_exact = kernel_ok and exact in ('auto', True)
    iss = []
    iss += check_bolts(W, tol)
    iss += check_bolt_length(W)
    stats = {'engine': 'sampled (no kernel)' if not kernel else 'sampled (kernel failed its self-test)' if not kernel_ok else 'sampled (exact not requested)'}
    level, failure = 'SAMPLED', None
    if use_exact:
        try:
            ex, stats = OCC.exact_checks(W)
            if not stats.get('completed'):
                raise RuntimeError('kernel did not report completion')
            iss += ex
            level = 'EXACT_SOLIDS'
        except Exception as e:                             # a required operation failed or did not complete: NEVER report exact
            failure = f'{type(e).__name__}: {e}'
            level, use_exact = 'COMPUTATION_FAILED', False
            stats = {'engine': 'Open CASCADE (OCP) - computation FAILED, sampled fallback', 'failure': failure}
            iss.append({'severity': 'error' if exact is True else 'warning', 'code': 'EXACT_COMPUTATION_FAILED',
                        'message': f'the exact (boolean) verification did not complete ({failure}); it is NOT reported as exact' + ('' if exact is True else ' - sampled check used instead')})
    if not use_exact:
        iss += check_volumes(W, step)
        iss += check_bolt_clash(W)
    iss += check_contacts(W)
    iss += check_welds(W)
    if access:
        iss += check_access(W)
    err = [i for i in iss if i['severity'] == 'error']
    nc = ['true fillets of rolled sections (section corners are sharp prisms)', 'weld solids / preparation / welder access', 'washers, bolt heads, nuts as solids (generic tool envelope only)',
          'tolerances and erection sequence', 'contacts and weld paths are sampled (0.5 mm), not exact face intersections']
    if not use_exact:
        why = ('the kernel computation FAILED: ' + failure) if failure else ('the kernel failed its self-test: ' + str(st.get('reason'))) if kernel and not kernel_ok else \
            ('not requested (exact=False)' if kernel_ok else 'no CAD kernel installed')
        nc.insert(0, 'EXACT volume clash and bolt/hole interference: NOT performed (%s); sampled at %.0f mm, clashes smaller than that can be missed' % (why, step))
    return {'status': 'FAIL' if err else 'PASS_SCOPED', 'issues': iss, 'errors': [i['code'] for i in err], 'volume_exact': level == 'EXACT_SOLIDS', 'engine': stats.get('engine'),
            'verification_level': level, 'section_model': 'APPROXIMATED section geometry (sharp-cornered prisms, no fillets; CHS = 24 facets)',
            'environment': {'kernel_available': bool(kernel), 'kernel_version': st.get('kernel_version'), 'kernel_self_test_ok': kernel_ok},
            'engine_stats': stats, 'not_checked': nc}


def bolt_layers(W, bolt):
    """For reporting: ordered list of (part id, entry s, exit s) of a bolt axis through its plies."""
    out = []
    for pid in bolt['plies']:
        P = W.parts[pid]
        a, denom = bolt['direction'], dot(bolt['direction'], P.z)
        if abs(denom) < 1e-9:
            continue
        s0 = dot(sub(P.to_world(0, 0, 0), bolt['start']), P.z) / denom
        s1 = dot(sub(P.to_world(0, 0, P.t), bolt['start']), P.z) / denom
        out.append((pid, min(s0, s1), max(s0, s1)))
    return sorted(out, key=lambda x: x[1])
