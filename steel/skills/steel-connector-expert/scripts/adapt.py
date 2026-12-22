#!/usr/bin/env python3
"""adapt.py - automatic adaptation and self-repair of a CDL definition (stdlib only).
 verify  : one full verification pass = solve + declared constraints + independent review (+ optional extra checks such as the
           3D assembly or strength) -> list of errors from every source.
 adapt   : profile / angle / dimension changed -> re-solve everything that depends on it, never touching locked variables,
           report what changed (diff) and, when the new situation violates something, call repair().
 repair  : diagnose the failing items (which parameters influence them), search the unlocked parameters (1, then 2 at a time)
           for the smallest change that removes ALL errors of the verification pass, re-verify the result; if there is none,
           say why: minimal contradictory constraint set, the locked variables in the way and what unlocking each would allow.
Locked variables are never changed: if the only solution needs one, the answer is NO_SOLUTION with that explanation."""
from __future__ import annotations
import itertools, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cdl
import design_connector as DC


def verify(det, scope, overrides=None, locked=None, member=None, host=None, extra=None, spatial=True):
    """extra(det,res,scope)->[ 'message', ...] of additional errors (3D clash, strength FAIL ...).
    V4.1: when the member profile is given the solved definition is ALSO placed in the shared 3D world (cdl_world) and verified by the central mechanism
    (world3d.check): a plate that is displaced, a hole/bolt/ply that does not line up, a clash ... is an error of this pass. The 2D envelope review alone could not
    see them. `result['spatial']` states what was placed and verified; `geometry_verified` is True only for a COMPLETE placement that passed."""
    res = cdl.solve(det, scope, overrides, locked)
    errs = []
    if res['status'] == 'BLOCKED':
        return {'status': 'BLOCKED', 'res': res, 'errors': [('input', i.get('code', '?'), i['message']) for i in res['issues'] if i['severity'] == 'error']}
    for c in res['constraints']:
        if not c['ok'] and c['severity'] == 'error':
            errs.append(('constraint', c['id'], c['label'] or c['message']))
    rv = cdl.review(det, res, scope, member, host)
    for f in rv['findings']:
        if f['severity'] == 'error' and f['code'] != 'DECLARED_PASS_INDEPENDENT_FAIL':
            errs.append(('review', f['code'], f['message']))
    if extra:
        for msg in extra(det, res, scope):
            errs.append(('extra', 'EXTRA', msg))
    sp = {'status': 'NOT_RUN', 'geometry_verified': False, 'reason': 'spatial=False' if not spatial else 'no member profile given: the 3D placement needs the real profiles'}
    if spatial and member is not None:
        import cdl_world
        sp = cdl_world.verify_det(det, res, scope, member, host)
        for i in sp.get('issues', []):
            if i['severity'] == 'error':
                errs.append(('spatial', i['code'], i['message']))
        sp = {k: v for k, v in sp.items() if k != 'world'}
    return {'status': 'OK' if not errs else 'ERRORS', 'res': res, 'review': rv, 'errors': errs, 'spatial': sp, 'geometry_verified': bool(sp.get('geometry_verified'))}


def _closure(det, expr):
    out, deps, _ = DC.order_of({'vars': det['vars']})
    gen = {f"{o['id']}_{x}": DC.idents(o[x]) for o in det['ops'] if o.get('k') == 'plate' for x in ('w', 'h', 't') if x in o}
    seen, st = set(), [i for i in DC.idents(expr)]
    while st:
        n = st.pop()
        if n in seen:
            continue
        seen.add(n)
        st += deps.get(n, []) + gen.get(n, [])
    return seen


def diagnose(det, v):
    """Which parameters/variables influence each failing item."""
    params = {p['name'] for p in det.get('params', [])}
    blame = {}
    res = v['res']
    for kind, ident, msg in v['errors']:
        if kind == 'constraint':
            c = next(x for x in det['constraints'] if x['id'] == ident)
            cl = _closure(det, c['expr'])
            blame[ident] = sorted(cl & (params | {x['name'] for x in det['vars']}))
        else:
            blame[ident] = sorted({p['name'] for p in det.get('params', [])})   # review findings: geometry-wide, any parameter may matter
    return blame


def repair(det, scope, ranges, locked=None, base=None, max_change=2, member=None, host=None, extra=None):
    """ranges: {param: [candidate values]} of the parameters that MAY change. locked: {var: value} that must not."""
    locked = dict(locked or {})
    base = dict(base or {})
    free = {k: v for k, v in ranges.items() if k not in locked}
    v0 = verify(det, scope, base, locked, member, host, extra)
    if v0['status'] == 'OK':
        return {'status': 'OK', 'changes': {}, 'verification': v0, 'message': 'nothing to repair'}
    if v0['status'] == 'BLOCKED':
        return {'status': 'BLOCKED', 'errors': v0['errors'], 'message': 'the input does not solve: repair cannot start'}
    blame = diagnose(det, v0)
    names = list(free)
    best = None
    tried = 0
    for k in range(1, max_change + 1):
        for combo in itertools.combinations(names, k):
            for vals in itertools.product(*[free[n] for n in combo]):
                ov = {**base, **dict(zip(combo, vals))}
                if all(ov.get(n) == base.get(n) for n in combo):
                    continue
                tried += 1
                v = verify(det, scope, ov, locked, member, host, extra)
                if v['status'] != 'OK':
                    continue
                # cost: number of parameters changed, then relative size of the change
                cost = (k, sum(abs(ov[n] - (base.get(n, v0['res']['values'].get(n, ov[n])))) / max(1.0, abs(ov[n])) for n in combo))
                if best is None or cost < best[0]:
                    best = (cost, ov, v)
        if best is not None:
            break
    if best is not None:
        _, ov, v = best
        return {'status': 'REPAIRED', 'changes': {n: (base.get(n, v0['res']['values'].get(n)), ov[n]) for n in ov if ov.get(n) != base.get(n)},
                'overrides': ov, 'verification': v, 'initial_errors': v0['errors'], 'blame': blame, 'tried': tried,
                'locked_untouched': locked, 'message': 'smallest change of unlocked parameters that removes every error of the verification pass; re-verified'}
    # no solution: explain
    out = {'status': 'NO_SOLUTION', 'initial_errors': v0['errors'], 'blame': blame, 'tried': tried, 'locked_untouched': locked}
    cc = cdl.find_conflicts(det, scope, {n: free[n] for n in names}, severities=('error',)) if names else {'status': 'NO_FREE_PARAMS'}
    out['conflict'] = {k: cc.get(k) for k in ('status', 'conflict_set', 'explanation', 'single_fixes') if k in cc}
    involved = set()
    for ident in blame:
        involved |= set(blame[ident])
    blockers = sorted(involved & set(locked))
    out['locked_blockers'] = blockers
    hints = []
    for b in blockers:
        for val in ranges.get(b, []):
            lk = {k: x for k, x in locked.items() if k != b}
            for combo in ([()] + [(n,) for n in names]):
                for vals in itertools.product(*[free[n] for n in combo]):
                    ov = {**base, **dict(zip(combo, vals)), b: val} if b in {p['name'] for p in det.get('params', [])} else {**base, **dict(zip(combo, vals))}
                    vv = verify(det, scope, ov, {**lk, **({b: val} if b not in {p['name'] for p in det.get('params', [])} else {})}, member, host, extra)
                    if vv['status'] == 'OK':
                        hints.append({'unlock': b, 'to': val, 'with': dict(zip(combo, vals))})
                        break
                else:
                    continue
                break
    out['unlock_hints'] = hints[:6]
    out['message'] = ('no combination of the unlocked parameters satisfies every constraint; locked variables not changed' +
                      (f"; locked variables in the way: {blockers}" if blockers else '; no locked variable is involved: the constraints contradict each other on the given ranges'))
    return out


def adapt(det, scope_old, scope_new, ranges=None, locked=None, base=None, member=None, host=None, extra=None, auto_repair=True):
    """Re-solve for the new profile/angle/dimension, diff against the old state, repair if needed (locked variables untouched)."""
    locked, base = dict(locked or {}), dict(base or {})
    a = cdl.solve(det, scope_old, base, locked)
    b = cdl.solve(det, scope_new, base, locked)
    if b['status'] == 'BLOCKED' or a['status'] == 'BLOCKED':
        return {'status': 'BLOCKED', 'issues': (b if b['status'] == 'BLOCKED' else a)['issues']}
    vch = {k: (a['values'][k], b['values'][k]) for k in a['values'] if k in b['values'] and abs(a['values'][k] - b['values'][k]) > 1e-9 and k not in scope_old}
    fa, fb = cdl._flat(a['model']), cdl._flat(b['model'])
    out = {'var_changes': vch, 'feature_changes': {k: (fa.get(k), fb.get(k)) for k in set(fa) | set(fb) if fa.get(k) != fb.get(k)},
           'locked_respected': all(abs(b['values'][k] - v) < 1e-9 for k, v in locked.items() if k in b['values']), 'old_status': a['status'], 'new_status': b['status']}
    v = verify(det, scope_new, base, locked, member, host, extra)
    out['verification'] = v['status']
    out['errors'] = v['errors']
    if v['status'] == 'OK':
        out['status'] = 'ADAPTED'
    elif auto_repair and ranges:
        rp = repair(det, scope_new, ranges, locked, base, member=member, host=host, extra=extra)
        out['repair'] = rp
        out['status'] = 'ADAPTED_WITH_REPAIR' if rp['status'] == 'REPAIRED' else 'NO_SOLUTION'
    else:
        out['status'] = 'VIOLATED'
    return out
