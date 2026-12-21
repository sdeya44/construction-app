#!/usr/bin/env python3
"""geomcheck.py - geometry that is checked AFTER the operations, from the resolved model (stdlib only, neutral).
 check_refs   : every reference of a definition points at something that exists: faces of the real sections, the host/member
                (present in the scope?), plates, hole groups; weld targets; cope members.
 post_op      : plate outline after notches/cuts (connectivity, remaining area), holes against notch/cope zones,
                overlap and spacing between DIFFERENT hole groups on one plate (and bolts sharing holes),
                weld seams after cuts (effective length left on the edge), weld/bolt collisions.
Each finding: {severity, code, where, message}. Nothing here proves strength; see strength.py."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

FACE_VOCAB = {'I': {'web', 'web+', 'web-', 'flange', 'flange+', 'flange-', 'flange_outer+', 'flange_outer-', 'flange_inner+', 'flange_inner-', 'end'},
              'RHS': {'wall', 'wall+y', 'wall-y', 'wall+z', 'wall-z', 'end'}, 'PLATE': {'plate', '+z', '-z', 'edge'}}
ALL_FACES = set().union(*FACE_VOCAB.values())


def check_refs(det, scope, member=None, host=None):
    """Existence of everything the definition refers to. member/host: section specs (optional) to test face names against the
    real section type; the scope alone says whether a host/member exists at all (keys mh.. / hh..)."""
    import cdl
    F = []
    add = lambda sev, code, where, msg: F.append({'severity': sev, 'code': code, 'where': where, 'message': msg})
    has = {'member': 'mh' in scope, 'host': 'hh' in scope}
    kinds = {}
    for who, spec in (('member', member), ('host', host)):
        if spec is not None:
            kinds[who] = cdl.parse_section(spec)['kind']
    plates = [o['id'] for o in det['ops'] if o.get('k') == 'plate']
    for o in det['ops']:
        k, i = o.get('k'), o.get('id')
        if k == 'plate':
            on, face = o.get('ref', {}).get('on'), o.get('ref', {}).get('face')
            if on in ('host', 'member'):
                if not has[on]:
                    add('error', 'ELEMENT_ABSENT', i, f"plate is placed on '{on}' but the scope has no {on} section")
                elif face is not None:
                    kind = kinds.get(on)
                    vocab = FACE_VOCAB['I'] | FACE_VOCAB['RHS'] if kind is None else (FACE_VOCAB['I'] if kind == 'i' else FACE_VOCAB['RHS'])
                    if face not in vocab:
                        add('error', 'FACE_MISSING', i, f"face {face!r} does not exist on the {on} ({'I/H' if kind == 'i' else 'hollow' if kind else 'unknown'} section); valid: {sorted(vocab)}")
            elif on in plates and on != i:
                if face is not None and face not in FACE_VOCAB['PLATE']:
                    add('error', 'FACE_MISSING', i, f'face {face!r} is not a plate face')
            elif on is not None:
                add('error', 'REF_MISSING', i, f"ref.on={on!r} is neither host, member nor another plate")
        elif k == 'weld':
            to = o.get('to', 'host')
            if to in ('host', 'member'):
                if not has[to]:
                    add('error', 'ELEMENT_ABSENT', i, f"weld to '{to}' but the scope has no {to} section (weld to a missing element)")
            elif to in plates:
                if to == o.get('part'):
                    add('error', 'WELD_SELF', i, 'weld joins a plate to itself')
            else:
                add('error', 'WELD_TARGET', i, f"weld.to={to!r} does not exist (host, member or a plate id)")
        elif k == 'cope':
            m = o.get('member', 'member')
            if m not in ('host', 'member') or not has.get(m, False):
                add('error', 'ELEMENT_ABSENT', i, f"cope on {m!r}: no such element in the scope")
            elif kinds.get(m) == 'rhs':
                add('warning', 'COPE_ON_HOLLOW', i, 'cope of a hollow section: geometry rules of the I-section cope do not apply')
            if o.get('plate') is not None and o['plate'] not in plates:
                add('error', 'REF_MISSING', i, f"cope.plate={o['plate']!r} is not a plate")
    return F


def _rect_dist(px, py, x0, y0, x1, y1):
    dx = max(x0 - px, 0.0, px - x1)
    dy = max(y0 - py, 0.0, py - y1)
    return math.hypot(dx, dy)


def _raster(pl, notches, step):
    """Connectivity of the plate outline (rectangle minus notch rectangles) on a grid of `step` mm."""
    nx, ny = max(1, int(math.ceil(pl['w'] / step))), max(1, int(math.ceil(pl['h'] / step)))
    solid = [[True] * nx for _ in range(ny)]
    for n in notches:
        for j in range(ny):
            for i in range(nx):
                cx, cy = (i + .5) * pl['w'] / nx, (j + .5) * pl['h'] / ny
                if n['u'] <= cx <= n['u'] + n['w'] and n['v'] <= cy <= n['v'] + n['h']:
                    solid[j][i] = False
    cells = [(j, i) for j in range(ny) for i in range(nx) if solid[j][i]]
    if not cells:
        return 0, 0.0
    seen, comps = set(), 0
    for c in cells:
        if c in seen:
            continue
        comps += 1
        st = [c]
        seen.add(c)
        while st:
            j, i = st.pop()
            for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (j + dj, i + di)
                if 0 <= q[0] < ny and 0 <= q[1] < nx and solid[q[0]][q[1]] and q not in seen:
                    seen.add(q)
                    st.append(q)
    return comps, len(cells) / (nx * ny)


def post_op(det, res, scope):
    """Geometry of the result of the operations (cuts applied), recomputed from resolved numbers."""
    m = res['model']
    F = []
    add = lambda sev, code, where, msg: F.append({'severity': sev, 'code': code, 'where': where, 'message': msg})
    bolt_of = {}
    for bid, b in m['bolts'].items():
        if b['holes'] in bolt_of:
            add('error', 'BOLT_DUP_HOLES', bid, f"bolt ops {bolt_of[b['holes']]} and {bid} use the same holes {b['holes']}")
        bolt_of[b['holes']] = bid
    # --- bolts passing through several plates: the hole groups must be coaxial (same pattern in the plates' common frame)
    for bid, b in m['bolts'].items():
        ref = sorted((round(u, 2), round(v, 2)) for u, v in m['holes'][b['holes']]['points'])
        for th in b.get('through', []):
            other = sorted((round(u, 2), round(v, 2)) for u, v in m['holes'][th]['points'])
            if other != ref:
                add('error', 'BOLT_THROUGH_MISMATCH', bid, f'holes {th} are not coaxial with {b["holes"]} (the bolt cannot pass through both plates)')
            if m['holes'][th]['d0'] < b['d']:
                add('error', 'HOLE_TOO_SMALL', th, f'hole d0 {m["holes"][th]["d0"]:g} < bolt d {b["d"]:g}')
    # --- different hole groups on one plate
    for pid in m['plates']:
        groups = [h for h in m['holes'].values() if h['on'] == pid]
        for a in range(len(groups)):
            for b in range(a + 1, len(groups)):
                A, B = groups[a], groups[b]
                need = 2.2 * max(A['d0'], B['d0'])
                for p in A['points']:
                    for q in B['points']:
                        dist = math.dist(p, q)
                        if dist < (A['d0'] + B['d0']) / 2 - 1e-9:
                            add('error', 'HOLE_GROUP_OVERLAP', f"{A['id']}/{B['id']}", f'holes of different groups overlap: centres {dist:.1f} mm apart, radii sum {(A["d0"] + B["d0"]) / 2:.1f}')
                        elif dist < need - 1e-9:
                            add('error', 'HOLE_GROUP_SPACING', f"{A['id']}/{B['id']}", f'holes of different groups {dist:.1f} mm apart < 2.2 d0 = {need:.1f} (Table 3.3 p1/p2 minimum)')
    # --- cuts: notches (plate frame)
    for pid, pl in m['plates'].items():
        ns = [n for n in m['notches'] if n['part'] == pid]
        holes = [h for h in m['holes'].values() if h['on'] == pid]
        for n in ns:
            for h in holes:
                for (u, v) in h['points']:
                    dist = _rect_dist(u, v, n['u'], n['v'], n['u'] + n['w'], n['v'] + n['h'])
                    if dist < h['d0'] / 2 - 1e-9:
                        add('error', 'HOLE_IN_CUT', h['id'], f"hole at ({u:.0f},{v:.0f}) lies in the cut zone of {n['id']} (distance {dist:.1f} < hole radius {h['d0'] / 2:.1f})")
                    elif dist < 1.2 * h['d0'] - 1e-9:
                        add('error', 'HOLE_CUT_EDGE', h['id'], f"hole at ({u:.0f},{v:.0f}) is {dist:.1f} mm from the cut edge of {n['id']} < 1.2 d0 = {1.2 * h['d0']:.1f} (edge distance after the cut)")
        if ns:
            comps, frac = _raster(pl, ns, max(1.0, min(pl['w'], pl['h']) / 100))
            if comps != 1:
                add('error', 'PLATE_SPLIT', pid, f'the cuts leave {comps} separate pieces of plate' if comps else 'the cuts remove the whole plate')
            elif frac < 0.5:
                add('warning', 'PLATE_MOSTLY_CUT', pid, f'only {frac * 100:.0f}% of the plate area remains after the cuts')
    # --- welds after cuts: edge intervals removed by notches
    for w in m['welds']:
        pl = m['plates'].get(w['part'])
        if pl is None:
            continue
        for sg in w['seams']:
            e = sg['edge']
            if e not in ('left', 'right', 'top', 'bottom'):
                continue
            line = {'left': (0.0, 'u', pl['h']), 'right': (pl['w'], 'u', pl['h']), 'bottom': (0.0, 'v', pl['w']), 'top': (pl['h'], 'v', pl['w'])}[e]
            pos, axis, L = line
            cut = []
            for n in (x for x in m['notches'] if x['part'] == w['part']):
                if axis == 'u':
                    if n['u'] <= pos + 1e-9 <= n['u'] + n['w'] + 1e-9:
                        cut.append((n['v'], n['v'] + n['h']))
                elif n['v'] <= pos + 1e-9 <= n['v'] + n['h'] + 1e-9:
                    cut.append((n['u'], n['u'] + n['w']))
            if cut:
                cut.sort()
                rem, cur = L, 0.0
                for lo, hi in cut:
                    lo, hi = max(lo, cur), min(hi, L)
                    if hi > lo:
                        rem -= hi - lo
                        cur = hi
                sg['L_after_cuts'] = rem
                if rem < max(30.0, 6 * sg['a'] + 2 * sg['a']) - 1e-9:
                    add('error', 'WELD_CUT', w['id'], f"{e}: only {rem:.0f} mm of the {L:.0f} mm edge is left after cuts (min {max(30.0, 8 * sg['a']):.0f} for a={sg['a']:g})")
                else:
                    add('warning', 'WELD_SHORTENED_BY_CUT', w['id'], f"{e}: weld edge reduced from {L:.0f} to {rem:.0f} mm by cuts; strength must use the reduced length")
    # --- holes in the cope zone of a member (holes of 'plate' pass through the member web)
    for c in m['cuts']:
        o = next((x for x in det['ops'] if x.get('id') == c['id']), {})
        pid = o.get('plate')
        if not pid or pid not in m['plates']:
            continue
        pl = m['plates'][pid]
        off = res['values'].get(o.get('end_offset', 'gapx'), 0.0) if isinstance(o.get('end_offset', 'gapx'), str) else float(o['end_offset'])
        mh = scope.get('mh')
        if mh is None:
            continue
        for h in (x for x in m['holes'].values() if x['on'] == pid):
            for (u, v) in h['points']:
                s = u - off                                   # distance of the hole axis from the beam end
                vc = v - pl['h'] / 2 + pl['ref']['along']      # height above the web centre line
                top, bot = mh / 2 - c['depth_top'], -mh / 2 + c['depth_bot']
                in_len = s < c['length'] + 1.2 * h['d0']
                if in_len and (vc > top - 1.2 * h['d0'] or vc < bot + 1.2 * h['d0']):
                    add('error', 'HOLE_IN_COPE', h['id'], f'member web hole at s={s:.0f} mm, height {vc:.0f} is within 1.2 d0 of the cope (cope {c["length"]:.0f} long, web left between {bot:.0f} and {top:.0f})')
    return F
