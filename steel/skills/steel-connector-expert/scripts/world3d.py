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
class Part:
    def __init__(self, pid, kind, o, x, y, polygon, t, holes=None, notches=None, voids=None, role='', clips=None):
        self.id, self.kind, self.role = pid, kind, role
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
        self.voids = [tuple(v) for v in (voids or [])]       # world axis-aligned boxes (x0,y0,z0,x1,y1,z1)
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
        return any(math.hypot(u - h['u'], v - h['v']) < h['d'] / 2 - 1e-9 for h in self.holes)

    def in_notch(self, u, v):
        return any(n[0] - 1e-9 < u < n[2] + 1e-9 and n[1] - 1e-9 < v < n[3] + 1e-9 for n in self.notches)

    def in_void(self, p):
        return any(b[0] < p[0] < b[3] and b[1] < p[1] < b[4] and b[2] < p[2] < b[5] for b in self.voids)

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
        self.bolts.append({'id': bid, 'start': tuple(start), 'direction': unit(direction), 'length': float(length), 'd': float(d), 'plies': list(plies),
                           'group': group or bid, 'head_at': head_at, 'd0': d0, 'grade': grade})
        return self

    def weld(self, wid, a, b, start, end, throat, tol=0.5):
        self.welds.append({'id': wid, 'a': a, 'b': b, 'start': tuple(start), 'end': tuple(end), 'throat': float(throat), 'tol': float(tol)})
        return self

    def contact(self, plate, part, face):
        self.contacts.append({'plate': plate, 'part': part, 'face': face})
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
        dd = math.hypot(u - h['u'], v - h['v'])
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
            if not (0 <= s <= b['length']):
                out.append(_issue('error', 'HOLE_MISALIGNED', f"bolt {b['id']}: ply {pid} is outside the bolt length (s={s:.1f})", bolt=b['id'], part=pid))
                continue
            nh = _nearest_hole(P, u, v)
            if nh is None:
                out.append(_issue('error', 'HOLE_MISALIGNED', f"bolt {b['id']}: ply {pid} has no hole at all (axis at u={u:.1f}, v={v:.1f})", bolt=b['id'], part=pid))
                continue
            dd, i, h = nh
            if dd > tol:
                out.append(_issue('error', 'HOLE_MISALIGNED', f"bolt {b['id']}: axis misses the nearest hole of {pid} by {dd:.1f} mm (tolerance {tol} mm)", bolt=b['id'], part=pid, offset_mm=dd))
                continue
            used[pid].add(i)
            if h['d'] < b['d'] - 1e-9:
                out.append(_issue('error', 'HOLE_SMALLER_THAN_BOLT', f"bolt {b['id']}: hole {h['d']} < bolt {b['d']} in {pid}", bolt=b['id'], part=pid))
            if not P.in_polygon(u, v, h['d'] / 2):
                out.append(_issue('error', 'HOLE_CUT_EDGE', f"bolt {b['id']}: hole in {pid} breaks the plate edge", bolt=b['id'], part=pid))
            if P.in_notch(u, v) or any(n[0] - h['d'] / 2 < u < n[2] + h['d'] / 2 and n[1] - h['d'] / 2 < v < n[3] + h['d'] / 2 for n in P.notches):
                out.append(_issue('error', 'HOLE_IN_CUT', f"bolt {b['id']}: hole in {pid} falls in a notch/cut", bolt=b['id'], part=pid))
    for pid, P in W.parts.items():
        if P.kind == 'plate':
            for i, h in enumerate(P.holes):
                if i not in used[pid]:
                    out.append(_issue('warning', 'HOLE_NO_BOLT', f'plate {pid}: hole {i} at ({h["u"]:.0f},{h["v"]:.0f}) has no bolt through it', part=pid))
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


def check(W, tol=1.0, step=6.0, access=True):
    """All spatial checks. Returns {'status','issues','counts','not_checked'}; status FAIL on any error."""
    iss = []
    iss += check_bolts(W, tol)
    iss += check_volumes(W, step)
    iss += check_bolt_clash(W)
    iss += check_contacts(W)
    iss += check_welds(W)
    if access:
        iss += check_access(W)
    err = [i for i in iss if i['severity'] == 'error']
    return {'status': 'FAIL' if err else 'PASS_SCOPED', 'issues': iss, 'errors': [i['code'] for i in err],
            'not_checked': ['true fillets of rolled sections', 'weld solids / preparation / welder access', 'exact boolean volumes (sampled at %.0f mm)' % step,
                            'washers, bolt heads, nuts as solids (generic tool envelope only)', 'tolerances and erection sequence', 'external CAD kernel needed for the above']}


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
