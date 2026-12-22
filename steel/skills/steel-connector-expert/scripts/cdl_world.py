#!/usr/bin/env python3
"""cdl_world.py - V4.1: REAL 3D placement of ALL 21 CDL topologies in the shared world model (world3d), so every one of them passes the SAME central
geometric verification (world3d.check: bolt axes vs the holes of every ply, hole clearance / edge, bolt length, plate / member clashes, contacts, weld paths,
exact boolean volumes when the kernel is present).

  place(name, det, res, scope, member, host, **opts) -> {'status': 'PLACED' | 'PLACED_PARTIAL' | 'MISSING_INFORMATION' | 'BLOCKED',
                                                        'world', 'placed', 'unplaced', 'missing', 'assumptions', 'not_checked'}
  verify(name, det, res, scope, member, host, **opts) -> central check + placement status. 'geometry_verified' is True ONLY for status PLACED and a PASS.
  verify_det(det, res, scope, member, host)             the same for adapt.verify (topology read from det['topology'])

What is PLACED comes from the resolved model numbers only (res['model'] plates / holes / bolts / welds / cuts and res['values']), so any change of a number,
a profile or the angle changes the 3D model. Conventions (assumed, listed in 'assumptions'):
  * frame F = (P0, a, ey, ez): P0 on the host face (or the member end for free members), a = member axis away from the face, ey transverse, ez = a x ey.
  * plate.ref.along = offset of the plate CENTRE along ez (mm); plate.ref.across = offset of the plate centre along ey. For double plates (double_fin,
    cleat, splice covers) it is measured from the member web centre line (k = 0); for a single fin type plate the plate sits on the host face
    (k in [0, t]) with the member web adjacent and `across` is an extra shift of that plate.
  * host web / RHS wall faces: host axis vertical (column), web mid-plane x = 0; host flange faces: outer face of the +y flange.
Rolled-section fillets, weld solids, washers/nuts as solids and tolerances are NOT modelled (see 'not_checked' of every result).
Where a topology cannot be fully placed (e.g. diagonals of a truss node, concrete under a base plate, the slot of a gusset in a tube) the placement is
'PLACED_PARTIAL' and lists exactly what was not placed: it is never reported as a complete geometric verification."""
from __future__ import annotations
import copy, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl, world3d as W3
from world3d import Part, World, member_parts, add, sub, mul, dot, cross, unit

ALL_TOPOLOGIES = ['fin_web', 'fin_web_skew', 'fin_flange', 'fin_rhs', 'fin_coped', 'double_fin', 'cleat_pair', 'flex_endplate', 'end_plate_ext', 'end_plate_flush', 'seat',
                  'gusset_rhs', 'truss_node', 'brace_gusset', 'beam_splice', 'butt_splice_i', 'butt_splice_rhs', 'base_plate', 'bracket', 't_stub', 'cap_plate']


class Missing(Exception):
    def __init__(self, code, msg):
        super().__init__(msg)
        self.code, self.msg = code, msg


class Fr:
    """Station frame: point(s, k, z) = P0 + a*s + ey*k + ez*z ; ez = a x ey."""

    def __init__(self, P0, a, ey):
        self.P0, self.a, self.ey = tuple(P0), unit(a), unit(ey)
        self.ez = cross(self.a, self.ey)

    def pt(self, s, k=0.0, z=0.0):
        return add(self.P0, add(mul(self.a, s), add(mul(self.ey, k), mul(self.ez, z))))


def _num(v):
    return float(v)


class Ctx:
    def __init__(self, name, det, res, scope, member, host, opts):
        self.name, self.det, self.res, self.scope, self.member, self.host, self.opts = name, det, res, scope, member, host, opts
        self.m = res['model']
        self.v = res['values']
        self.W = World()
        self.placed, self.unplaced, self.assume, self.nc = [], [], [], []
        self.bs = cdl.parse_section(member) if member else None
        self.hs = cdl.parse_section(host) if host else None

    def plate(self, pid):
        if pid not in self.m['plates']:
            raise Missing('PLATE_MISSING', f'the solved model has no plate {pid}')
        return self.m['plates'][pid]

    def holes_of(self, pid):
        out = []
        for hid, h in self.m['holes'].items():
            if h['on'] != pid:
                continue
            sl = h.get('slot')
            for (u, v) in h['points']:
                d = {'u': float(u), 'v': float(v), 'd': float(h['d0'])}
                if sl:
                    ln = sl.get('len') if isinstance(sl, dict) else sl
                    L = self.v.get(ln) if isinstance(ln, str) else ln
                    if L is None:
                        raise Missing('SLOT_UNRESOLVED', f'slot length {ln!r} of hole group {hid} is not a resolved number')
                    d['sl'], d['dir'] = float(L), (sl.get('dir', 'u') if isinstance(sl, dict) else 'u')
                out.append(d)
        return out

    # --- plate makers
    def axial(self, pid, F, s0, kc, zc, role=''):
        """plate in the a-ez plane: u along a (from s0), v along ez (centred on zc), thickness along -ey, centre at k = kc."""
        pl = self.plate(pid)
        o = F.pt(s0, kc + pl['t'] / 2, zc - pl['h'] / 2)
        P = Part(pid, 'plate', o, F.a, F.ez, W3.rect_polygon(pl['w'], pl['h']), pl['t'], holes=self.holes_of(pid), role=role or pl.get('role', ''))
        self.W.add(P)
        return P

    def endp(self, pid, F, s0, kc, zc, flip=False, role=''):
        """plate perpendicular to a occupying s in [s0, s0+t]: u along ey (or -ey when flip), v along ez, centred on (kc, zc)."""
        pl = self.plate(pid)
        X = mul(F.ey, -1.0 if flip else 1.0)
        o = F.pt(s0, kc + (pl['w'] / 2 if flip else -pl['w'] / 2), zc - pl['h'] / 2)
        P = Part(pid, 'plate', o, X, F.ez, W3.rect_polygon(pl['w'], pl['h']), pl['t'], holes=self.holes_of(pid), role=role or pl.get('role', ''))
        if abs(dot(P.z, F.a)) < 0.999:
            raise AssertionError('end plate frame')
        self.W.add(P)
        return P

    def member_at(self, prefix, section, o, a, ey, L, s0=0.0):
        for p in member_parts(prefix, section, o, a, ey, L, s0=s0):
            self.W.add(p)

    def drill(self, pid, pt, d0):
        P = self.W.parts[pid]
        u, v, _ = P.to_local(pt)
        P.holes.append({'u': u, 'v': v, 'd': float(d0)})

    def bolts(self, bid, axis, extra=(), grade=None, drill_extra=True, fixed=False):
        """one World bolt per hole of the model bolt group `bid` (first hole group + its through groups) + extra non-plate plies (drilled at the axis)."""
        B = self.m['bolts'][bid]
        H = self.m['holes'][B['holes']]
        plates = [H['on']] + [self.m['holes'][t]['on'] for t in B.get('through', [])]
        for pid in plates:
            if pid not in self.W.parts:
                raise Missing('PLY_NOT_PLACED', f'bolt {bid}: plate {pid} is not in the placed world')
        base = self.W.parts[H['on']]
        for i, (u, v) in enumerate(H['points']):
            pt = base.to_world(u, v, base.t / 2)
            for ex in extra:
                if ex not in self.W.parts:
                    raise Missing('PLY_NOT_PLACED', f'bolt {bid}: part {ex} is not in the placed world')
                if drill_extra:
                    self.drill(ex, pt, H['d0'])
            ax = unit(axis)
            lo = min(dot(sub(c, pt), ax) for pid in plates + list(extra) for c in self.W.parts[pid].vertices())
            self.W.bolt(f'{bid}.{i + 1}', add(pt, mul(ax, lo - 8.0)), ax, 60.0, B['d'], plates + list(extra), group=bid, grade=str(grade or B.get('grade', '8.8')))
            if fixed:                                                              # orientation is part of the detail (anchor: embedded head below, thread + nut above): never flipped
                self.W.bolts[-1]['auto_flip'] = False

    def weld(self, wid, a, b, p, q, throat):
        if a in self.W.parts and b in self.W.parts:
            self.W.weld(wid, a, b, p, q, float(throat))
        else:
            self.unplaced.append(f'weld {wid} ({a} to {b}): a welded part is not placed')

    def throat(self, wid, default=6.0):
        for w in self.m.get('welds', []):
            if w['id'] == wid:
                return w.get('a', default)
        return default


# ------------------------------------------------------------------------------------------------------------------ host members
def _host_column(c, L=1500.0):
    """vertical host (axis +z): I/H web mid-plane x=0, flanges at y=+-h/2; RHS walls at x=+-b/2 / y=+-h/2."""
    if c.hs is None:
        raise Missing('HOST_MISSING', 'this topology needs a host section')
    for p in member_parts('host', c.host, (0, 0, 0), (0, 0, 1), (1, 0, 0), L, s0=-L / 2):
        c.W.add(p)


def _face_frame(c, face, ang=90.0):
    """frame at the host face; for the web the member axis may be skewed (angle in the horizontal plane, as cdl_bridge)."""
    hs = c.hs
    th = math.radians(ang)
    sn, cs = math.sin(th), (0.0 if abs(math.cos(th)) < 1e-12 else math.cos(th))
    a0, e0 = (sn, cs, 0.0), (-cs, sn, 0.0)
    if face == 'web':
        if hs['kind'] != 'i':
            raise Missing('FACE_NOT_AVAILABLE', f'host {c.host} has no web face (not an I/H section)')
        return Fr((hs['tw'] / 2, 0.0, 0.0), a0, e0), 'host.web'
    if face == 'flange':
        if hs['kind'] != 'i':
            raise Missing('FACE_NOT_AVAILABLE', f'host {c.host} has no flange face (not an I/H section)')
        rot = lambda v: (-v[1], v[0], 0.0)
        return Fr((0.0, hs['h'] / 2, 0.0), rot(a0), rot(e0)), 'host.fl+'
    if face == 'rhs':
        if hs['kind'] == 'i':
            raise Missing('FACE_NOT_AVAILABLE', f'host {c.host} is an I/H section, not a hollow section')
        return Fr((hs['b'] / 2, 0.0, 0.0), a0, e0), 'host.w+y'
    raise Missing('FACE_UNKNOWN', face)


def _scope_ang(c):
    return float(c.scope.get('ang', 90.0))


def _need_square(c, ang):
    if abs(ang - 90.0) > 5.0:
        raise Missing('ANGLE_NOT_PLACEABLE', f'{c.name}: detailed for a square connection only (ang={ang:g}); the placement of a skewed {c.name} is not modelled')


def _beam_I_or_hollow(c):
    if c.bs['kind'] not in ('i', 'rhs', 'c', 'z', 'upn', 'l', 'chs'):
        raise Missing('SECTION_UNKNOWN', c.member)


def _web_id(c, prefix='beam'):
    return f'{prefix}.web' if c.bs['kind'] == 'i' else None


# ------------------------------------------------------------------------------------------------------------------ fin family
def _cope(c, ang_ok=True):
    for cut in c.m.get('cuts', []):
        if cut.get('member') != 'member':
            continue
        if cut.get('end', 'start') != 'start':
            c.unplaced.append('cope at the far end of the member')
            continue
        L, dt, db = float(cut['length']), float(cut.get('depth_top', 0)), float(cut.get('depth_bot', 0))
        bs = c.bs
        if bs['kind'] != 'i':
            c.unplaced.append(f'cope on {c.member}: not an I/H section')
            continue
        h, tf = bs['h'], bs['tf']
        wz0 = -(h / 2 - tf)
        if dt > 0:
            if f'beam.fl+' in c.W.parts and dt >= tf - 1e-9:
                c.W.parts['beam.fl+'].notches.append((-1.0, -1.0, L, bs['b'] + 1.0))
            if dt > tf:
                c.W.parts['beam.web'].notches.append(((h / 2 - dt) - wz0, -1.0, h, L))
        if db > 0:
            if db >= tf - 1e-9:
                c.W.parts['beam.fl-'].notches.append((-1.0, -1.0, L, bs['b'] + 1.0))
            if db > tf:
                c.W.parts['beam.web'].notches.append((-1.0, -1.0, -(h / 2 - db) - wz0, L))
        c.assume.append('cope: rectangular notch of the top/bottom flange and web strip over the cope length; the cope radius is not modelled')


def _fin_like(c, face, plate_id='P1', web_extra=True):
    """fin plate (web / flange / RHS face) and brace gusset: plate in the a-ez plane on the host face, beam / brace web against it, bolts along ey."""
    ang = _scope_ang(c)
    if face != 'web' and abs(ang - 90.0) > 1e-9 and not (20.0 <= ang <= 160.0):
        raise Missing('ANGLE_NOT_PLACEABLE', f'ang={ang:g} outside 20..160')
    if not 20.0 <= ang <= 160.0:
        raise Missing('ANGLE_NOT_PLACEABLE', f'ang={ang:g} outside 20..160')
    _host_column(c)
    F, hpart = _face_frame(c, face, ang)
    th = math.radians(ang)
    sn, cs = math.sin(th), (0.0 if abs(math.cos(th)) < 1e-12 else math.cos(th))
    pl = c.plate(plate_id)
    t = pl['t']
    sf = max(0.0, t * cs / sn)
    ref = pl.get('ref', {})
    P = c.axial(plate_id, F, sf, t / 2 + float(ref.get('across', 0.0)), float(ref.get('along', 0.0)), role='fin')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', f'{c.name}: the connected member {c.member} is not an I/H section (web bolting)')
    H = next(iter(c.m['holes'].values()))
    edge = float(c.v.get('eb', c.v.get('e1', 0.0)))
    if 'gapx' in c.v:
        s_beam = sf + float(c.v['gapx'])
    else:
        u0 = min(p[0] for hh in c.m['holes'].values() for p in hh['points'])
        s_beam = sf + (u0 - edge)
    c.member_at('beam', c.member, F.pt(s_beam, t + bs['tw'] / 2), F.a, F.ey, 800.0)
    _cope(c)
    c.bolts('B1', F.ey, extra=['beam.web'])
    kw = t if cs >= 0 else 0.0
    zc = float(ref.get('along', 0.0))
    c.weld('W1', plate_id, hpart, F.pt(sf, kw, zc - pl['h'] / 2), F.pt(sf, kw, zc + pl['h'] / 2), c.throat('W1'))
    c.assume.append('single plate: plate k in [0, t] on the host face, member web adjacent (k in [t, t+tw]); ref.along = vertical offset of the plate centre, ref.across = extra shift')
    return F


def _fin(face):
    return lambda c: _fin_like(c, face)


# ------------------------------------------------------------------------------------------------------------------ double fin / cleat
def _double_fin(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    _host_column(c)
    F, hpart = _face_frame(c, 'web')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'double fin: I/H member web only')
    gapx = float(c.v['gapx'])
    c.member_at('beam', c.member, F.pt(gapx, 0.0), F.a, F.ey, 800.0)
    for pid in ('P1', 'P2'):
        ref = c.plate(pid)['ref']
        c.axial(pid, F, 0.0, float(ref['across']), float(ref['along']), role='fin')
    c.bolts('B1', F.ey, extra=['beam.web'])
    for pid in ('P1', 'P2'):
        pl, ref = c.plate(pid), c.plate(pid)['ref']
        c.weld('W1' if pid == 'P1' else 'W2', pid, hpart, F.pt(0.0, float(ref['across']), float(ref['along']) - pl['h'] / 2), F.pt(0.0, float(ref['across']), float(ref['along']) + pl['h'] / 2), c.throat('W1' if pid == 'P1' else 'W2'))
    c.assume.append('double plates: member web centre line k = 0, plate centres at k = ref.across, plates start at the host face (s = 0), member starts at s = gapx')
    return F


def _cleat_pair(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    _host_column(c)
    F, hpart = _face_frame(c, 'web')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'cleat pair: I/H member web only')
    gap = float(c.v['gap'])
    c.member_at('beam', c.member, F.pt(gap, 0.0), F.a, F.ey, 800.0)
    for pid in ('PA1', 'PA2'):                                                           # legs A on the member web
        ref = c.plate(pid)['ref']
        c.axial(pid, F, 0.0, float(ref['across']), float(ref['along']), role='angle leg A')
    for pid in ('PB1', 'PB2'):                                                           # legs B on the host web, u = distance from the heel, outwards
        pl, ref = c.plate(pid), c.plate(pid)['ref']
        sgn = -1.0 if float(ref['across']) < 0 else 1.0
        heel = float(ref['across']) + sgn * c.plate('PA1' if sgn < 0 else 'PA2')['t'] / 2        # outer face of leg A = start of leg B
        o = F.pt(pl['t'] if sgn < 0 else 0.0, heel, float(ref['along']) - pl['h'] / 2)
        c.W.add(Part(pid, 'plate', o, mul(F.ey, sgn), F.ez, W3.rect_polygon(pl['w'], pl['h']), pl['t'], holes=c.holes_of(pid), role='angle leg B'))
    c.bolts('BA', F.ey, extra=['beam.web'])
    c.bolts('BB1', F.a, extra=['host.web'])
    c.bolts('BB2', F.a, extra=['host.web'])
    c.assume.append('cleat pair: member web centre line k = 0; legs A at k = ref.across on the member web (s from the host face); legs B on the host web face, u measured from the heel outwards; beam end at s = gap')
    return F


def _flex_endplate(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    _host_column(c)
    F, hpart = _face_frame(c, 'web')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'flexible end plate: I/H member only')
    pl = c.plate('P1')
    t = pl['t']
    ref = pl['ref']
    P = c.endp('P1', F, 0.0, float(ref.get('across', 0.0)), float(ref.get('along', 0.0)), role='flexible end plate')
    c.member_at('beam', c.member, F.pt(t, 0.0), F.a, F.ey, 800.0)
    c.W.contact('P1', 'host.web', 'z0')
    c.bolts('B1', mul(F.a, -1.0), extra=['host.web'])
    zc = float(ref.get('along', 0.0))
    for sd in (-1, 1):
        c.weld('W1' + ('a' if sd < 0 else 'b'), 'P1', 'beam.web', F.pt(t, sd * bs['tw'] / 2, zc - pl['h'] / 2), F.pt(t, sd * bs['tw'] / 2, zc + pl['h'] / 2), c.throat('W1'))
    c.assume.append('flexible end plate: plate on the host web face (s in [0, t]), member end against the plate (s = t), bolts through plate + host web')
    return F


# ------------------------------------------------------------------------------------------------------------------ end plates
def _end_plate(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    _host_column(c)
    F, hpart = _face_frame(c, 'flange')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'end plate: I/H member only')
    pl = c.plate('P1')
    t, ref = pl['t'], pl['ref']
    xb = float(c.v.get('xb', c.v.get('ef', 20.0)))
    zc = -(xb + bs['h'] / 2) + pl['h'] / 2 + float(ref.get('along', 0.0))               # member centre on z = 0; plate bottom is xb below the member bottom flange
    c.endp('P1', F, 0.0, float(ref.get('across', 0.0)), zc, role='end plate')
    c.member_at('beam', c.member, F.pt(t, 0.0), F.a, F.ey, 800.0)
    c.W.contact('P1', 'host.fl+', 'z0')
    c.bolts('B1', mul(F.a, -1.0), extra=['host.fl+'])
    h2 = bs['h'] / 2
    tf = bs['tf']
    wt = c.throat('WF', 6.0)
    c.weld('WF.fl+', 'P1', 'beam.fl+', F.pt(t, -bs['b'] / 2, h2 - tf / 2), F.pt(t, bs['b'] / 2, h2 - tf / 2), wt)
    c.weld('WF.fl-', 'P1', 'beam.fl-', F.pt(t, -bs['b'] / 2, -h2 + tf / 2), F.pt(t, bs['b'] / 2, -h2 + tf / 2), wt)
    c.weld('WF.web', 'P1', 'beam.web', F.pt(t, 0.0, -(h2 - tf)), F.pt(t, 0.0, h2 - tf), wt)
    c.assume.append('end plate on the +y flange outer face of a vertical host; plate bottom edge is xb (ef) below the member bottom flange; member starts at s = t')
    return F


# ------------------------------------------------------------------------------------------------------------------ seat, bracket, t-stub, gusset on flange
def _seat(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    _host_column(c)
    F, hpart = _face_frame(c, 'flange')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'seat: I/H member only')
    p1, p2 = c.plate('P1'), c.plate('P2')
    t = p1['t']
    gap = float(c.opts.get('beam_gap', 10.0))
    c.assume.append(f'seat: member end {gap:g} mm from the host face (not in the definition), bottom flange bearing on the seat')
    ztop = -bs['h'] / 2
    P1 = Part('P1', 'plate', F.pt(0.0, p1['h'] / 2, ztop), F.a, mul(F.ey, -1.0), W3.rect_polygon(p1['w'], p1['h']), t, holes=c.holes_of('P1'), role='seat')
    # local z = a x (-ey) = -ez: the slab grows downwards from the bearing level
    c.W.add(P1)
    c.member_at('beam', c.member, F.pt(gap, 0.0), F.a, F.ey, 800.0)
    c.W.contact('P1', 'beam.fl-', 'z0')
    ts = p2['t']
    P2 = Part('P2', 'plate', F.pt(0.0, -ts / 2, ztop - t), F.a, mul(F.ez, -1.0), W3.rect_polygon(p2['w'], p2['h']), ts, holes=c.holes_of('P2'), role='stiffener')
    c.W.add(P2)
    c.bolts('B1', F.ez, extra=['beam.fl-'])
    c.weld('W1', 'P1', hpart, F.pt(0.0, -p1['h'] / 2, ztop - t / 2), F.pt(0.0, p1['h'] / 2, ztop - t / 2), c.throat('W1'))
    c.weld('W2', 'P2', hpart, F.pt(0.0, 0.0, ztop - t), F.pt(0.0, 0.0, ztop - t - p2['h']), c.throat('W2'))
    c.weld('W3', 'P2', 'P1', F.pt(0.0, 0.0, ztop - t), F.pt(p2['w'], 0.0, ztop - t), c.throat('W3'))
    return F


def _bracket(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    F = _fin_like_bracket(c)
    return F


def _fin_like_bracket(c):
    _host_column(c)
    F, hpart = _face_frame(c, 'flange')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'bracket: I/H member only')
    p1, p2 = c.plate('P1'), c.plate('P2')
    t = p1['t']
    ref = p1['ref']
    c.axial('P1', F, 0.0, t / 2 + float(ref.get('across', 0.0)), float(ref.get('along', 0.0)), role='bracket plate')
    e1 = float(c.v['e1'])
    u0 = float(c.v['u0'])
    c.member_at('beam', c.member, F.pt(u0 - e1, t + bs['tw'] / 2), F.a, F.ey, 800.0)
    ts = p2['t']
    # stiffener on the +z face of P1 (the face k = 0, away from the member): in the a-ey plane at mid height, grows towards -ey
    zc = float(ref.get('along', 0.0))
    c.W.add(Part('P2', 'plate', F.pt(0.0, 0.0, zc + ts / 2), F.a, mul(F.ey, -1.0), W3.rect_polygon(p2['w'], p2['h']), ts, holes=c.holes_of('P2'), role='stiffener'))
    # the local z of P2 = a x (-ey) = -ez : slab grows downwards from zc + ts/2 to zc - ts/2
    c.bolts('B1', F.ey, extra=['beam.web'])
    c.weld('W1', 'P1', hpart, F.pt(0.0, t, zc - p1['h'] / 2), F.pt(0.0, t, zc + p1['h'] / 2), c.throat('W1'))
    c.weld('W2', 'P2', 'P1', F.pt(0.0, 0.0, zc), F.pt(p2['w'], 0.0, zc), c.throat('W2'))
    c.assume.append('bracket: plate on the host flange face, member web adjacent on the +ey side, stiffener on the opposite face at mid height; member end at u0 - e1')
    return F


def _t_stub(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    _host_column(c)
    F, hpart = _face_frame(c, 'flange')
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'T-stub: I/H member only')
    p1, p2 = c.plate('P1'), c.plate('P2')
    t1, ts = p1['t'], p2['t']
    ref1 = p1['ref']
    c.endp('P1', F, 0.0, float(ref1.get('across', 0.0)), float(ref1.get('along', 0.0)), role='T flange')
    c.W.contact('P1', 'host.fl+', 'z0')
    # stem: plane a-ez at k in [0, ts] standing on the outer face of the T flange; u along ez (width), v along a (out of the flange)
    stem = Part('P2', 'plate', F.pt(t1, ts / 2, float(ref1.get('along', 0.0)) - p2['w'] / 2), F.ez, F.a, W3.rect_polygon(p2['w'], p2['h']), ts, holes=c.holes_of('P2'), role='stem')
    # local z = ez x a = ey: slab from k = ts/2 to ts/2 + ts ; shift to centre on k = ts/2
    stem.o = F.pt(t1, 0.0, float(ref1.get('along', 0.0)) - p2['w'] / 2)
    c.W.add(stem)
    e1 = float(c.v['e1'])
    c.member_at('beam', c.member, F.pt(t1, ts + bs['tw'] / 2), F.a, F.ey, 800.0)
    c.bolts('B1', mul(F.a, -1.0), extra=['host.fl+'])
    c.bolts('B2', F.ey, extra=['beam.web'])
    c.weld('W1', 'P2', 'P1', F.pt(t1, 0.0, float(ref1.get('along', 0.0)) - p2['w'] / 2), F.pt(t1, 0.0, float(ref1.get('along', 0.0)) + p2['w'] / 2), c.throat('W1'))
    c.assume.append('T-stub: T flange on the host flange face, stem a-ez plane at k in [0, ts] on the outer face, member web adjacent (member end at s = t)')
    return F


def _brace_gusset(c):
    return _fin_like(c, 'flange', plate_id='P1')


def _truss_node(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    _host_column(c)
    F, hpart = _face_frame(c, 'flange')
    pl = c.plate('P1')
    t, ref = pl['t'], pl['ref']
    c.axial('P1', F, 0.0, t / 2 + float(ref.get('across', 0.0)), float(ref.get('along', 0.0)), role='gusset')
    c.bolts('B1', F.ey)
    c.bolts('B2', F.ey)
    zc = float(ref.get('along', 0.0))
    c.weld('W1', 'P1', hpart, F.pt(0.0, t, zc - pl['h'] / 2), F.pt(0.0, t, zc + pl['h'] / 2), c.throat('W1'))
    c.unplaced.append(f'the two diagonal members ({c.member}) and their connection to the gusset: the bolted RHS-to-gusset detail (slots, bolt grips) is not in the definition')
    c.nc.append('clashes and bolt lengths against the diagonal members are NOT checked (members not placed)')
    return F


# ------------------------------------------------------------------------------------------------------------------ free-end connectors
def _free_frame(c, L=1000.0):
    return Fr((0, 0, 0), (1, 0, 0), (0, 1, 0))


def _gusset_rhs(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    bs = c.bs
    if bs['kind'] != 'rhs':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'slotted gusset: RHS member only')
    F = Fr((0, 0, 0), (1, 0, 0), (0, 1, 0))
    L = float(c.opts.get('member_len', 1000.0))
    c.member_at('tube', c.member, (0, 0, 0), F.a, F.ey, L, s0=0.0)
    pl = c.plate('P1')
    Lin = float(c.v['Lin'])
    t = pl['t']
    ref = pl['ref']
    # u = 0 at the inserted tip (inside the tube, s = Lin); u grows towards -a, the plate leaves the tube end at u = Lin
    c.W.add(Part('P1', 'plate', F.pt(Lin, -t / 2 + float(ref.get('across', 0.0)), float(ref.get('along', 0.0)) - pl['h'] / 2), mul(F.a, -1.0), F.ez, W3.rect_polygon(pl['w'], pl['h']), t,
                 holes=c.holes_of('P1'), role='gusset'))
    # local z = (-a) x ez = +ey: slab from k to k + t
    for i, (u, v) in enumerate(next(iter(c.m['holes'].values()))['points']):
        pass
    c.bolts('B1', F.ey)
    c.unplaced.append('slot-weld of the gusset in the tube end (slot geometry and weld position are not in the definition)')
    c.nc.append('the slot cut in the tube end and the slot weld are NOT modelled; the gusset is placed free inside the tube')
    return F


def _butt_splice(hollow):
    def f(c):
        ang = _scope_ang(c)
        _need_square(c, ang)
        bs, hs = c.bs, c.hs
        if hs is None or c.host != c.member:
            if hs is None or (hs['kind'] != bs['kind']):
                raise Missing('HOST_MISSING', 'butt splice: the host side needs a section of the same type')
        F = Fr((0, 0, 0), (1, 0, 0), (0, 1, 0))
        p1, p2 = c.plate('P1'), c.plate('P2')
        t = p1['t']
        L = float(c.opts.get('member_len', 800.0))
        c.member_at('member', c.member, F.pt(t), F.a, F.ey, L, s0=0.0)
        c.member_at('host', c.host, F.pt(-p2['t']), F.a, F.ey, L, s0=-L)
        c.endp('P1', F, 0.0, 0.0, 0.0, role='end plate (member)')
        c.endp('P2', F, -p2['t'], 0.0, 0.0, role='end plate (host)')
        c.bolts('B1', F.a)
        wt = c.throat('W1', 6.0)
        c.W.contact('P1', 'P2', 'z0')
        _end_plate_welds(c, 'P1', 'member', bs, t, F, wt)
        _end_plate_welds(c, 'P2', 'host', hs, -p2['t'], F, c.throat('W2', 6.0))
        c.assume.append('butt splice: two members end to end, plates back to back (P2 at s in [-t2, 0], P1 at [0, t1]), bolts through both plates')
        return F
    return f


def _end_plate_welds(c, pid, pref, sec, s_plate_face, F, throat):
    """perimeter weld lines between the plate and the member end face lying in the plane s = s_plate_face (the plate face touching the member)."""
    s_end = s_plate_face
    if pref == 'member':
        s_end = c.plate(pid)['t']
    else:
        s_end = -c.plate(pid)['t']
    sec_s = s_end
    if sec['kind'] == 'i':
        h2, tf = sec['h'] / 2, sec['tf']
        c.weld(f'{pid}.fl+', pid, f'{pref}.fl+', F.pt(sec_s, -sec['b'] / 2, h2 - tf / 2), F.pt(sec_s, sec['b'] / 2, h2 - tf / 2), throat)
        c.weld(f'{pid}.fl-', pid, f'{pref}.fl-', F.pt(sec_s, -sec['b'] / 2, -h2 + tf / 2), F.pt(sec_s, sec['b'] / 2, -h2 + tf / 2), throat)
        c.weld(f'{pid}.web', pid, f'{pref}.web', F.pt(sec_s, 0.0, -(h2 - tf)), F.pt(sec_s, 0.0, h2 - tf), throat)
    else:
        h2, b2, t = sec['h'] / 2, sec['b'] / 2, sec['t']
        c.weld(f'{pid}.w+z', pid, f'{pref}.w+z', F.pt(sec_s, -b2, h2 - t / 2), F.pt(sec_s, b2, h2 - t / 2), throat)
        c.weld(f'{pid}.w-z', pid, f'{pref}.w-z', F.pt(sec_s, -b2, -h2 + t / 2), F.pt(sec_s, b2, -h2 + t / 2), throat)
        c.weld(f'{pid}.w+y', pid, f'{pref}.w+y', F.pt(sec_s, b2 - t / 2, -(h2 - t)), F.pt(sec_s, b2 - t / 2, h2 - t), throat)
        c.weld(f'{pid}.w-y', pid, f'{pref}.w-y', F.pt(sec_s, -b2 + t / 2, -(h2 - t)), F.pt(sec_s, -b2 + t / 2, h2 - t), throat)


def _base_plate(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'base plate: I/H column only')
    F = Fr((0, 0, 0), (0, 0, 1), (1, 0, 0))
    pl = c.plate('P1')
    t = pl['t']
    L = float(c.opts.get('member_len', 800.0))
    c.member_at('column', c.member, F.pt(0.0), F.a, F.ey, L, s0=0.0)
    c.endp('P1', F, -t, 0.0, 0.0, role='base plate')
    c.bolts('B1', F.a, grade=c.m['bolts']['B1'].get('grade', '4.6'), fixed=True)             # anchors: embedded below, thread + nut above the plate
    _end_plate_welds_col(c, bs, F, c.throat('W1', 6.0))
    c.unplaced.append('concrete / grout / foundation under the plate (anchor embedment and edge distance in concrete are not in the definition)')
    c.nc.append('anchor bolts are placed through the plate only; concrete, grout layer, embedment length and anchor head are NOT modelled')
    return F


def _end_plate_welds_col(c, bs, F, throat):
    h2, tf = bs['h'] / 2, bs['tf']
    c.weld('W1.fl+', 'P1', 'column.fl+', F.pt(0.0, -bs['b'] / 2, h2 - tf / 2), F.pt(0.0, bs['b'] / 2, h2 - tf / 2), throat)
    c.weld('W1.fl-', 'P1', 'column.fl-', F.pt(0.0, -bs['b'] / 2, -h2 + tf / 2), F.pt(0.0, bs['b'] / 2, -h2 + tf / 2), throat)
    c.weld('W1.web', 'P1', 'column.web', F.pt(0.0, 0.0, -(h2 - tf)), F.pt(0.0, 0.0, h2 - tf), throat)


def _cap_plate(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'cap plate: I/H column only')
    F = Fr((0, 0, 0), (0, 0, 1), (1, 0, 0))
    pl = c.plate('P1')
    L = float(c.opts.get('member_len', 800.0))
    c.member_at('column', c.member, F.pt(-L), F.a, F.ey, L, s0=0.0)
    c.endp('P1', F, 0.0, 0.0, 0.0, role='cap plate')
    c.bolts('B1', mul(F.a, -1.0))
    h2, tf = bs['h'] / 2, bs['tf']
    t = c.throat('W1', 6.0)
    c.weld('W1.fl+', 'P1', 'column.fl+', F.pt(0.0, -bs['b'] / 2, h2 - tf / 2), F.pt(0.0, bs['b'] / 2, h2 - tf / 2), t)
    c.weld('W1.fl-', 'P1', 'column.fl-', F.pt(0.0, -bs['b'] / 2, -h2 + tf / 2), F.pt(0.0, bs['b'] / 2, -h2 + tf / 2), t)
    c.weld('W1.web', 'P1', 'column.web', F.pt(0.0, 0.0, -(h2 - tf)), F.pt(0.0, 0.0, h2 - tf), t)
    c.unplaced.append('the element bolted to the cap plate (beam / base of the part above): its geometry is not in the definition')
    c.nc.append('bolts are placed through the slotted plate only (bolt length is the plate grip + nut allowance); the supported element is NOT modelled')
    return F


def _beam_splice(c):
    ang = _scope_ang(c)
    _need_square(c, ang)
    bs = c.bs
    if bs['kind'] != 'i':
        raise Missing('MEMBER_SECTION_NOT_PLACEABLE', 'beam splice: I/H member only')
    F = Fr((0, 0, 0), (1, 0, 0), (0, 1, 0))
    gs = float(c.v['gs'])
    Lc = c.plate('PF1')['w']
    L = float(c.opts.get('member_len', 800.0))
    half = Lc / 2
    # left member ends at s = -gs/2, right member starts at s = +gs/2 ; the plates are centred on the gap
    c.member_at('left', c.member, F.pt(-gs / 2), F.a, F.ey, L, s0=-L)
    c.member_at('right', c.member, F.pt(gs / 2), F.a, F.ey, L, s0=0.0)
    h2, tf, tw = bs['h'] / 2, bs['tf'], bs['tw']
    # flange covers: on the outer flange faces, u along a, v along ey (width)
    for pid, sg in (('PF1', 1.0), ('PF2', -1.0)):
        pl = c.plate(pid)
        t = pl['t']
        zface = sg * h2
        # local z = a x ey = ez : slab above the origin for the top cover, below for the bottom (origin shifted by t)
        zo = zface if sg > 0 else zface - t
        c.W.add(Part(pid, 'plate', F.pt(-half, -pl['h'] / 2, zo), F.a, F.ey, W3.rect_polygon(pl['w'], pl['h']), t, holes=c.holes_of(pid), role='flange cover'))
    for pid in ('PW1', 'PW2'):
        pl = c.plate(pid)
        ref = pl['ref']
        c.axial(pid, F, -half, float(ref['across']), float(ref.get('along', 0.0)), role='web cover')
    for tag in ('F1L', 'F1R', 'F2L', 'F2R'):
        pass
    for bid in ('BF1L', 'BF1R'):
        c.bolts(bid, F.ez, extra=[f'{"left" if bid.endswith("L") else "right"}.fl+'])
    for bid in ('BF2L', 'BF2R'):
        c.bolts(bid, mul(F.ez, -1.0), extra=[f'{"left" if bid.endswith("L") else "right"}.fl-'])
    for bid in ('BWL', 'BWR'):
        c.bolts(bid, F.ey, extra=[f'{"left" if bid.endswith("L") else "right"}.web'])
    c.assume.append('beam splice: two members with a gap gs, covers centred on the gap; flange covers on the outer flange faces, web covers on both web faces (k = ref.across)')
    c.nc.append('flange cover bolts clash with the beam flange fillets/webs only to the sharp-corner approximation')
    return F


BUILDERS = {
    'fin_web': _fin('web'), 'fin_web_skew': _fin('web'), 'fin_flange': _fin('flange'), 'fin_rhs': _fin('rhs'), 'fin_coped': _fin('web'),
    'double_fin': _double_fin, 'cleat_pair': _cleat_pair, 'flex_endplate': _flex_endplate, 'end_plate_ext': _end_plate, 'end_plate_flush': _end_plate,
    'seat': _seat, 'gusset_rhs': _gusset_rhs, 'truss_node': _truss_node, 'brace_gusset': _brace_gusset, 'beam_splice': _beam_splice,
    'butt_splice_i': _butt_splice(False), 'butt_splice_rhs': _butt_splice(True), 'base_plate': _base_plate, 'bracket': _bracket, 't_stub': _t_stub, 'cap_plate': _cap_plate,
}


def place(name, det, res, scope, member, host=None, **opts):
    """Place topology `name`. Never raises for a missing item: returns status MISSING_INFORMATION with the reasons."""
    out = {'topology': name, 'status': 'MISSING_INFORMATION', 'world': None, 'placed': [], 'unplaced': [], 'missing': [], 'assumptions': [], 'not_checked': []}
    if name not in BUILDERS:
        out['missing'].append({'code': 'UNKNOWN_TOPOLOGY', 'message': f'{name!r} is not one of the 21 topologies'})
        return out
    if res.get('status') == 'BLOCKED':
        out['status'] = 'BLOCKED'
        out['missing'].append({'code': 'DEFINITION_BLOCKED', 'message': 'the definition does not solve: nothing to place'})
        return out
    c = Ctx(name, det, res, scope, member, host, opts)
    try:
        BUILDERS[name](c)
        c.W.fit_bolts()
    except Missing as e:
        out['missing'].append({'code': e.code, 'message': e.msg})
        return out
    except (KeyError, ValueError, TypeError) as e:
        out['missing'].append({'code': 'PLACEMENT_DATA_INCOMPLETE', 'message': f'{type(e).__name__}: {e}'})
        return out
    out.update({'world': c.W, 'placed': sorted(c.W.parts), 'unplaced': c.unplaced, 'assumptions': c.assume, 'not_checked': c.nc})
    out['status'] = 'PLACED_PARTIAL' if c.unplaced else 'PLACED'
    return out


def verify(name, det, res, scope, member, host=None, access=False, exact='auto', **opts):
    """Central verification of a placed topology. geometry_verified is True only for a COMPLETE placement with a PASS_SCOPED check."""
    pl = place(name, det, res, scope, member, host, **opts)
    out = {'topology': name, 'placement': pl['status'], 'placed': pl['placed'], 'unplaced': pl['unplaced'], 'missing': pl['missing'], 'assumptions': pl['assumptions'],
           'world': pl['world']}
    if pl['world'] is None:
        out.update({'status': 'NOT_VERIFIED_MISSING_INFORMATION' if pl['status'] == 'MISSING_INFORMATION' else 'NOT_VERIFIED_BLOCKED', 'errors': [], 'issues': [], 'geometry_verified': False,
                    'not_checked': ['the whole 3D placement: ' + '; '.join(m['message'] for m in pl['missing'])]})
        return out
    chk = W3.check(pl['world'], access=access, exact=exact)
    out.update({'status': chk['status'], 'errors': sorted(set(chk['errors'])), 'issues': chk['issues'], 'volume_exact': chk['volume_exact'], 'verification_level': chk['verification_level'],
                'engine': chk['engine'], 'environment': chk['environment'], 'section_model': chk['section_model'],
                'not_checked': pl['not_checked'] + chk['not_checked'] + [f'NOT PLACED: {u}' for u in pl['unplaced']]})
    out['geometry_verified'] = chk['status'] == 'PASS_SCOPED' and pl['status'] == 'PLACED'
    if chk['status'] == 'PASS_SCOPED' and pl['status'] == 'PLACED_PARTIAL':
        out['status'] = 'PASS_PARTIAL'                     # passes what was placed; NOT a verification of the whole connector
    return out


_NAME_PREFIX = [('fin-web-cope', 'fin_coped'), ('fin-web', 'fin_web'), ('fin-flange', 'fin_flange'), ('fin-rhs', 'fin_rhs'), ('double-fin', 'double_fin'), ('cleat-pair', 'cleat_pair'),
                ('flex-endplate', 'flex_endplate'), ('seat-', 'seat'), ('gusset-rhs', 'gusset_rhs'), ('truss-node', 'truss_node'), ('brace-gusset', 'brace_gusset'),
                ('beam-splice', 'beam_splice'), ('butt-splice-i', 'butt_splice_i'), ('butt-splice-rhs', 'butt_splice_rhs'), ('base-plate', 'base_plate'), ('bracket-', 'bracket'),
                ('t-stub', 't_stub'), ('cap-plate', 'cap_plate'), ('endplate-ext', 'end_plate_ext'), ('endplate-flush', 'end_plate_flush')]


def identify(det):
    """Topology of a definition: its 'topology' tag (catalogue builders), else the id / name prefix of the builders in topologies.py / cdl.py."""
    if det.get('topology') in BUILDERS:
        return det['topology']
    for key in (det.get('id'), det.get('name')):
        for pre, nm in _NAME_PREFIX:
            if isinstance(key, str) and key.startswith(pre):
                return nm
    return None


def verify_det(det, res, scope, member, host=None, **opts):
    name = identify(det)
    if not name:
        return {'status': 'NOT_VERIFIED_MISSING_INFORMATION', 'errors': [], 'geometry_verified': False, 'missing': [{'code': 'TOPOLOGY_UNKNOWN', 'message': 'the definition carries no topology tag: it cannot be placed in 3D'}],
                'not_checked': ['3D placement']}
    if member is None:
        return {'status': 'NOT_VERIFIED_MISSING_INFORMATION', 'errors': [], 'geometry_verified': False, 'missing': [{'code': 'MEMBER_MISSING', 'message': 'no member profile was given: 3D verification needs the real profiles'}],
                'not_checked': ['3D placement']}
    return verify(name, det, res, scope, member, host, **opts)


if __name__ == '__main__':
    import topologies as T
    cat = T.catalogue()
    for n in ALL_TOPOLOGIES:
        b, kw, m, h = cat[n]
        det = b(**kw)
        sc = cdl.section_scope(m, h or m, 90)
        r = cdl.solve(det, sc)
        v = verify(n, det, r, sc, m, h)
        print(f'{n:16s} {v["placement"]:20s} {v["status"]:22s} verified={v["geometry_verified"]} errors={v["errors"]}')
