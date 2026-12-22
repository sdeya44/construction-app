#!/usr/bin/env python3
"""repair3d.py - self-repair: identify the failure -> find the parameters that act on it -> try alternatives -> rebuild -> verify again.

 repair(build, params, locked, ...)   PARAMETRIC repair of a composed connector. `build(**params)` is any builder returning the standard result
                                      (status, rules, spatial, strength). Single-parameter moves on the FREE parameters only; a locked name is never
                                      touched. The search is lexicographic (geometry failures first, then strength excess), bounded by max_iter and
                                      stops when no move improves ('NO_SOLUTION' + an explanation) - it never weakens a rule or a check.
 repair_world(W)                      GEOMETRIC repair of a world that was supplied from outside (or damaged): a plate moved off its holes (best
                                      rigid shift by inlier count), a missing hole, a hole smaller than the bolt, a short bolt. Anything else
                                      (cut through a hole, clash between members, weld without partner) is DIAGNOSED and explained, not invented away.
A repair is a proposal that has been re-verified by the same checks; it is never an approval."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import world3d as W3
import shed_core as SC
from world3d import add, sub, mul, dot, cross, unit, norm

LADDERS = {'d': [12.0, 16.0, 20.0, 22.0, 24.0, 27.0, 30.0], 't': [6.0, 8.0, 10.0, 12.0, 15.0, 20.0, 25.0, 30.0], 'a': [3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 10.0, 12.0, 14.0],
           'wb': [30.0, 40.0, 50.0, 60.0, 70.0, 80.0, 100.0, 120.0, 140.0, 160.0, 180.0, 200.0, 240.0, 300.0, 400.0]}


def _score(res):
    """(geometry violation, strength excess) - lexicographic, lower is better. A failing rule costs 1 + its relative excess over the limit (so a move
    that brings the value closer to the limit counts as progress), every spatial error issue costs 1."""
    g = 0.0
    for r in res['rules']:
        if r['ok'] or r['severity'] != 'error':
            continue
        rel = 0.0
        if isinstance(r.get('value'), (int, float)) and isinstance(r.get('limit'), (int, float)):
            rel = min(1.0, abs(r['value'] - r['limit']) / max(abs(r['limit']), 1e-9))
        g += 1.0 + rel
    sp = (res.get('spatial') or {}).get('issues', [])
    g += len([i for i in sp if i['severity'] == 'error'])
    st = res.get('strength') or {}
    ex = 0.0
    for c in st.get('checks', []) or []:
        if c.get('status') == 'FAIL':
            ex += max(0.0, (c.get('util') or 0.0) - 1.0) + 0.01
    if st.get('status') == 'BLOCKED':
        ex += 1.0
    return (round(g, 6), round(ex, 6))


def _failures(res):
    out = [r['id'] for r in res['rules'] if not r['ok'] and r['severity'] == 'error']
    out += sorted({i['code'] for i in (res.get('spatial') or {}).get('issues', []) if i['severity'] == 'error'})
    out += [c['id'] for c in (res.get('strength') or {}).get('checks', []) or [] if c.get('status') == 'FAIL']
    return out


def _neighbours(params, free, bounds):
    """Single-parameter moves: one step up/down on the ladder (d, t, a, wb) or +-1 (bolt counts n:*, n, rows)."""
    mv = []
    for k in free:
        v = params[k]
        lo, hi = bounds.get(k, (None, None))
        if k in LADDERS:
            lad = LADDERS[k]
            ups = [x for x in lad if x > v + 1e-9]
            dns = [x for x in lad if x < v - 1e-9]
            cand = ([ups[0]] if ups else []) + ([dns[-1]] if dns else [])
            if ups and len(ups) > 1:
                cand.append(ups[1])
        elif k.startswith('n:') or k in SC.INTEGER_PARAMS:
            cand = [v + 1, v - 1]
        else:
            continue
        for x in cand:
            if (lo is not None and x < lo - 1e-9) or (hi is not None and x > hi + 1e-9):
                continue
            mv.append((k, x))
    return mv


def repair(build, params, locked=None, bounds=None, max_iter=14, free=None):
    """build: callable(**params) -> result. params: dict of the CURRENT values of the numeric parameters (n:* included).
    locked: names that must keep their value. bounds: {name: (lo, hi)} user limits (e.g. maximum thickness). Returns a dict with status
    ALREADY_OK | REPAIRED | NO_SOLUTION | STOPPED, the history of accepted moves, the final params/result and an explanation."""
    locked = dict(locked or {})
    bounds = dict(bounds or {})
    cur = dict(params)
    for k, v in locked.items():
        if k in cur and cur[k] != v:
            return {'status': 'REJECTED_INPUT', 'explanation': f'{k} is locked at {v} but the faulty input asks {cur[k]}: a locked value is never changed',
                    'history': [], 'params': cur, 'result': None}
    names = [k for k in cur if k not in locked and (free is None or k in free)]
    try:
        res = build(**cur)
    except (ValueError, SC.ParamError) as e:
        return {'status': 'NO_SOLUTION', 'explanation': 'the input is refused before any geometry exists: ' + str(e), 'history': [], 'params': cur, 'result': None}
    sc = _score(res)
    hist, tried = [], 0
    if sc == (0.0, 0.0) and res['status'] in ('GEOMETRY_OK', 'PASS_CHECKED_ONLY'):
        return {'status': 'ALREADY_OK', 'history': [], 'params': cur, 'result': res, 'explanation': 'nothing to repair'}
    first = _failures(res)
    for it in range(max_iter):
        best = None
        for k, x in _neighbours(cur, names, bounds):
            cand = dict(cur)
            cand[k] = x
            tried += 1
            try:
                r2 = build(**cand)
            except (ValueError, SC.ParamError):
                continue
            s2 = _score(r2)
            key = (s2, abs(x - cur[k]) / max(1.0, abs(cur[k])))
            if s2 < sc and (best is None or key < best[0]):
                best = (key, k, x, r2, s2)
        if best is None:                                   # plateau: try PAIRS of moves (e.g. thicker plate AND larger weld)
            moves = _neighbours(cur, names, bounds)
            for i1 in range(len(moves)):
                for i2 in range(i1 + 1, len(moves)):
                    (k1, x1), (k2, x2) = moves[i1], moves[i2]
                    if k1 == k2:
                        continue
                    cand = dict(cur)
                    cand[k1], cand[k2] = x1, x2
                    tried += 1
                    try:
                        r2 = build(**cand)
                    except (ValueError, SC.ParamError):
                        continue
                    s2 = _score(r2)
                    key = (s2, abs(x1 - cur[k1]) / max(1.0, abs(cur[k1])) + abs(x2 - cur[k2]) / max(1.0, abs(cur[k2])))
                    if s2 < sc and (best is None or key < best[0]):
                        best = (key, (k1, k2), (x1, x2), r2, s2)
        if best is None:
            break
        if isinstance(best[1], tuple):
            _, ks, xs, res, sc = best
            hist.append({'iteration': it + 1, 'change': {ks[0]: [cur[ks[0]], xs[0]], ks[1]: [cur[ks[1]], xs[1]]}, 'score': list(sc), 'remaining': _failures(res)})
            cur[ks[0]], cur[ks[1]] = xs
            if sc == (0.0, 0.0):
                break
            continue
        _, k, x, res, sc = best
        hist.append({'iteration': it + 1, 'change': {k: [cur[k], x]}, 'score': list(sc), 'remaining': _failures(res)})
        cur[k] = x
        if sc == (0.0, 0.0):
            break
    ok = sc == (0.0, 0.0) and res['status'] in ('GEOMETRY_OK', 'PASS_CHECKED_ONLY')
    if ok:
        return {'status': 'REPAIRED', 'history': hist, 'params': cur, 'result': res, 'tried': tried, 'initial_failures': first,
                'explanation': 'verified again with the same checks after ' + ', '.join(', '.join(f"{k} {v[0]:g}->{v[1]:g}" for k, v in h['change'].items()) for h in hist)}
    ex = SC.explain(res, None, None) if res.get('rules') else []
    contr = [e for e in ex if e['verdict'].startswith('CONTRADICTION')]
    why = ('every parameter that acts on ' + ', '.join(e['rule'] for e in contr) + ' is locked') if contr else \
        f'no single-parameter move of the free parameters {names} improves the result ({tried} variants examined); remaining: {_failures(res)}'
    return {'status': 'NO_SOLUTION' if it < max_iter - 1 or not hist else 'STOPPED', 'history': hist, 'params': cur, 'result': res, 'tried': tried, 'initial_failures': first,
            'explanation': why, 'contradictions': contr}


# ------------------------------------------------------------------------------------------------------------- geometric repair of a world
def _bolt_offsets(W, issues):
    """For each HOLE_MISALIGNED issue: (part id, bolt, local axis point (u,v), list of local hole centres)."""
    out = []
    for i in issues:
        if i['code'] != 'HOLE_MISALIGNED' or 'part' not in i or 'bolt' not in i:
            continue
        P = W.parts[i['part']]
        b = next(x for x in W.bolts if x['id'] == i['bolt'])
        den = dot(b['direction'], P.z)
        if abs(den) < 1e-9:
            continue
        mid = P.to_world(0, 0, P.t / 2)
        s = dot(sub(mid, b['start']), P.z) / den
        u, v, _ = P.to_local(add(b['start'], mul(b['direction'], s)))
        out.append((i['part'], b['id'], (u, v), [(h['u'], h['v']) for h in P.holes]))
    return out


def repair_world(W, max_rounds=4):
    """Repair a damaged/foreign world with moves that keep its design intent (see module doc). Returns {'status', 'actions', 'remaining', 'before', 'after'}."""
    before = W3.check(W, access=False)
    actions = []
    for _ in range(max_rounds):
        chk = W3.check(W, access=False)
        if not chk['errors']:
            break
        iss = chk['issues']
        progressed = False
        # 1. a plate moved off its holes: the rigid in-plane shift with the most inliers (ties -> smallest shift)
        for pid in sorted({i['part'] for i in iss if i['code'] == 'HOLE_MISALIGNED' and 'part' in i}):
            P = W.parts[pid]
            axes = []
            for b in W.bolts:
                if pid in b['plies'] and abs(dot(b['direction'], P.z)) > 1e-9:
                    mid = P.to_world(0, 0, P.t / 2)
                    s = dot(sub(mid, b['start']), P.z) / dot(b['direction'], P.z)
                    u, v, _ = P.to_local(add(b['start'], mul(b['direction'], s)))
                    axes.append((u, v))
            holes = [(h['u'], h['v']) for h in P.holes]
            if not axes or not holes:
                continue
            cands = {(round(a[0] - h[0], 1), round(a[1] - h[1], 1)) for a in axes for h in holes}
            best = None
            for du, dv in cands:
                inl = sum(1 for a in axes if any(math.hypot(a[0] - (h[0] + du), a[1] - (h[1] + dv)) <= 0.6 for h in holes))
                key = (-inl, math.hypot(du, dv))
                if best is None or key < best[0]:
                    best = (key, du, dv, inl)
            if best and best[3] == len(axes) and (abs(best[1]) > 0.6 or abs(best[2]) > 0.6):
                # the holes must move by (du,dv): move the PART by the opposite of nothing - the part moves so that its holes land on the axes
                delta = add(mul(P.x, best[1]), mul(P.y, best[2]))
                W.translate_part(pid, delta)
                actions.append({'action': 'shift_part', 'part': pid, 'delta_local_uv': [best[1], best[2]], 'delta_world': [round(c, 3) for c in delta], 'inliers': best[3]})
                progressed = True
        if progressed:
            continue
        # 2. missing holes (axis passes through solid plate, no hole there) -> drill a hole of the bolt's d0 if the edge/pitch allow it
        for i in iss:
            if i['code'] == 'HOLE_MISALIGNED' and 'no hole at all' in i['message']:
                P = W.parts[i['part']]
                b = next(x for x in W.bolts if x['id'] == i['bolt'])
                den = dot(b['direction'], P.z)
                s = dot(sub(P.to_world(0, 0, P.t / 2), b['start']), P.z) / den
                u, v, _ = P.to_local(add(b['start'], mul(b['direction'], s)))
                d0 = b.get('d0') or b['d'] + (1.0 if b['d'] <= 14 else 2.0 if b['d'] <= 24 else 3.0)
                if P.in_polygon(u, v, 1.2 * d0):
                    P.holes.append({'u': u, 'v': v, 'd': d0})
                    actions.append({'action': 'drill_hole', 'part': P.id, 'at_uv': [round(u, 2), round(v, 2)], 'd0': d0})
                    progressed = True
        if progressed:
            continue
        # 3. hole smaller than the bolt -> ream to the standard clearance hole when the edge distance still holds
        for i in iss:
            if i['code'] == 'HOLE_SMALLER_THAN_BOLT':
                P = W.parts[i['part']]
                b = next(x for x in W.bolts if x['id'] == i['bolt'])
                d0 = b['d'] + (1.0 if b['d'] <= 14 else 2.0 if b['d'] <= 24 else 3.0)
                for h in P.holes:
                    if h['d'] < b['d'] - 1e-9 and any(abs(h['u'] - 0) >= 0 for _ in (0,)):
                        if P.in_polygon(h['u'], h['v'], 1.2 * d0):
                            actions.append({'action': 'ream_hole', 'part': P.id, 'from': h['d'], 'to': d0})
                            h['d'] = d0
                            progressed = True
        if progressed:
            continue
        # 4. short bolt -> next standard length from the plies
        if any(i['code'] == 'BOLT_SHORT' for i in iss):
            old = [(b['id'], b['length']) for b in W.bolts]
            W.fit_bolts()
            actions.append({'action': 'select_longer_bolt', 'bolts': [(b['id'], o[1], b['length']) for b, o in zip(W.bolts, old) if abs(b['length'] - o[1]) > 1e-9]})
            continue
        break
    after = W3.check(W, access=False)
    ok = not after['errors']
    return {'status': 'REPAIRED' if ok and actions else ('ALREADY_OK' if ok else 'NO_SOLUTION'), 'actions': actions, 'before': sorted(set(before['errors'])), 'after': sorted(set(after['errors'])),
            'remaining': [i['message'] for i in after['issues'] if i['severity'] == 'error'][:6],
            'explanation': ('verified again with the full world check' if ok else
                            'not repaired automatically: ' + ', '.join(sorted(set(after['errors']))) + ' - these need a design decision (a cut through a hole, a clash, a weld without a partner)')}
