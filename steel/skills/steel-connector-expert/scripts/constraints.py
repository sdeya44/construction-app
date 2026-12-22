#!/usr/bin/env python3
"""constraints.py - general constraint/variable engine (V4).

A `Problem` holds variables and constraints as DATA (no code in the model):
  variables   {'name', 'kind': 'input'|'computed'|'discrete', 'expr' (computed), 'values' (discrete list) | 'lo','hi' (continuous input range),
               'locked': value or None, 'default'}
  constraints {'id', 'expr' (boolean expression over variable names, same safe subset as design_connector.ev), 'kind': 'geometric'|'engineering'|'manufacturing',
               'severity': 'error'|'warning', 'text'}
`analyse(problem)` is purely structural (no search): UNDEFINED names, CIRCULAR definitions, DUPLICATE or SUBSUMED constraints (a constraint implied by another or by
the variable ranges: REDUNDANT), variables used by NO constraint and NO computed variable (UNUSED = under-constrained), constraints that mention no free variable.
`solve(problem)` enumerates the DISCRETE variables (ladders) exhaustively and the continuous inputs on a bounded grid per ladder step; it returns every feasible
point (up to a cap) -> status NO_SOLUTION / UNIQUE / MULTIPLE (with the count and the minimal-change one) / UNDERDETERMINED (continuous variables left free) and,
when infeasible, the MINIMAL set of constraints that clash (a conflict core, found by deletion) - never a constructed wrong answer.
A locked variable is never changed: `solve` treats it as a constant; `change(problem, name, value)` refuses to change a locked value and classifies the
change as DIMENSION (same set of active constraints / same discrete choices) or TOPOLOGY (a discrete choice or a topology signature changes, so the
construction has to be re-run, not just re-evaluated)."""
from __future__ import annotations
import itertools, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from design_connector import ev, idents

MAX_POINTS = 20000
GRID = 9                                   # grid points per continuous variable inside [lo, hi] (the bounds are always included)


class ConstraintError(ValueError):
    pass


def _names(p):
    return [v['name'] for v in p['vars']]


def _var(p, n):
    return next(v for v in p['vars'] if v['name'] == n)


def _sorted_computed(p):
    """Topological order of the computed variables; raises ConstraintError(CIRCULAR ...) naming the cycle."""
    names = set(_names(p))
    deps = {v['name']: [i for i in idents(v['expr']) if i in names] for v in p['vars'] if v.get('kind') == 'computed'}
    order, state = [], {}

    def visit(n, path):
        if state.get(n) == 2:
            return
        if state.get(n) == 1:
            raise ConstraintError('CIRCULAR: ' + ' -> '.join(path[path.index(n):] + [n]))
        state[n] = 1
        for x in deps.get(n, []):
            if x in deps:
                visit(x, path + [n])
        state[n] = 2
        order.append(n)
    for n in deps:
        visit(n, [])
    return order


def analyse(p):
    """Structural findings: list of {'code','severity','message','items'}."""
    out = []
    names = set(_names(p))
    seen = set()
    for v in p['vars']:
        if v['name'] in seen:
            out.append({'code': 'DUPLICATE_VAR', 'severity': 'error', 'message': f"variable {v['name']} defined twice", 'items': [v['name']]})
        seen.add(v['name'])
        if v.get('kind') == 'computed':
            for i in idents(v['expr']):
                if i not in names:
                    out.append({'code': 'UNDEFINED', 'severity': 'error', 'message': f"{v['name']} uses {i}, which is not defined", 'items': [v['name'], i]})
        if v.get('kind') == 'discrete' and not v.get('values'):
            out.append({'code': 'EMPTY_DOMAIN', 'severity': 'error', 'message': f"discrete variable {v['name']} has no allowed values", 'items': [v['name']]})
        if v.get('kind') == 'input' and v.get('lo') is not None and v.get('hi') is not None and v['lo'] > v['hi']:
            out.append({'code': 'EMPTY_DOMAIN', 'severity': 'error', 'message': f"{v['name']}: lo {v['lo']} > hi {v['hi']}", 'items': [v['name']]})
        lk = v.get('locked')
        if lk is not None:
            if v.get('kind') == 'discrete' and lk not in v.get('values', []):
                out.append({'code': 'LOCK_OUT_OF_DOMAIN', 'severity': 'error', 'message': f"{v['name']} locked at {lk}, which is not an allowed value", 'items': [v['name']]})
            if v.get('kind') == 'input' and ((v.get('lo') is not None and lk < v['lo']) or (v.get('hi') is not None and lk > v['hi'])):
                out.append({'code': 'LOCK_OUT_OF_DOMAIN', 'severity': 'error', 'message': f"{v['name']} locked at {lk}, outside [{v.get('lo')}, {v.get('hi')}]", 'items': [v['name']]})
    cyclic = False
    try:
        _sorted_computed(p)
    except ConstraintError as e:
        cyclic = True
        out.append({'code': 'CIRCULAR', 'severity': 'error', 'message': str(e), 'items': str(e).split(': ', 1)[1].split(' -> ')})
    used = set()
    cons = p.get('constraints', [])
    for c in cons:
        ids = [i for i in idents(c['expr'])]
        for i in ids:
            if i not in names:
                out.append({'code': 'UNDEFINED', 'severity': 'error', 'message': f"constraint {c['id']} uses {i}, which is not defined", 'items': [c['id'], i]})
        used.update(ids)
        if ids and all((_var(p, i).get('locked') is not None) for i in ids if i in names):
            out.append({'code': 'CONSTANT_CONSTRAINT', 'severity': 'warning', 'message': f"constraint {c['id']} only involves locked values: it can't influence the design", 'items': [c['id']]})
        if not ids:
            out.append({'code': 'CONSTANT_CONSTRAINT', 'severity': 'warning', 'message': f"constraint {c['id']} mentions no variable", 'items': [c['id']]})
    # duplicates (identical normalised text) - redundant by definition
    norm = {}
    for c in cons:
        key = ''.join(str(c['expr']).split())
        if key in norm:
            out.append({'code': 'REDUNDANT', 'severity': 'warning', 'message': f"constraint {c['id']} is identical to {norm[key]}", 'items': [c['id'], norm[key]]})
        else:
            norm[key] = c['id']
    # subsumed: removing it does not change the feasible set (checked over the finite domain) - only when the domain is small enough
    dom = _domain_size(p)
    if not cyclic and dom is not None and dom <= 4000 and len(cons) >= 2:
        base = _feasible_set(p, cons)
        for c in cons:
            rest = [x for x in cons if x is not c]
            if rest and _feasible_set(p, rest) == base and base:
                out.append({'code': 'REDUNDANT', 'severity': 'warning', 'message': f"constraint {c['id']} is implied by the others and by the variable domains over the whole domain", 'items': [c['id']]})
    comp_used = set()
    for v in p['vars']:
        if v.get('kind') == 'computed':
            comp_used.update(idents(v['expr']))
    for v in p['vars']:
        if v.get('kind') in ('input', 'discrete') and v['name'] not in used and v['name'] not in comp_used and v.get('locked') is None:
            out.append({'code': 'UNDER_CONSTRAINED', 'severity': 'warning', 'message': f"{v['name']} is free: no constraint and no computed variable depends on it (its value is arbitrary)", 'items': [v['name']]})
    return out


def _levels(v, grid=GRID):
    if v.get('locked') is not None:
        return [v['locked']]
    if v.get('kind') == 'discrete':
        return list(v['values'])
    lo, hi = v.get('lo'), v.get('hi')
    if lo is None or hi is None:
        return [v['default']] if v.get('default') is not None else []
    if v.get('step'):
        n = int(round((hi - lo) / v['step']))
        return [lo + v['step'] * i for i in range(n + 1)]
    return [lo + (hi - lo) * i / (grid - 1) for i in range(grid)]


def _domain_size(p):
    n = 1
    for v in p['vars']:
        if v.get('kind') in ('input', 'discrete'):
            lv = _levels(v)
            if not lv:
                return None
            n *= len(lv)
            if n > 10 ** 7:
                return None
    return n


def _points(p):
    ins = [v for v in p['vars'] if v.get('kind') in ('input', 'discrete')]
    levels = [_levels(v) for v in ins]
    for combo in itertools.product(*levels):
        yield {v['name']: x for v, x in zip(ins, combo)}


def _eval_point(p, pt, order):
    vals = dict(pt)
    for n in order:
        vals[n] = ev(_var(p, n)['expr'], vals)
    return vals


def _feasible_set(p, cons, errors_only=True):
    order = _sorted_computed(p)
    ok = set()
    for i, pt in enumerate(_points(p)):
        try:
            vals = _eval_point(p, pt, order)
            if all(bool(ev(c['expr'], vals)) for c in cons if (c.get('severity', 'error') == 'error' or not errors_only)):
                ok.add(i)
        except (KeyError, ZeroDivisionError, ValueError):
            pass
    return ok


def solve(p, prefer=None, cap=MAX_POINTS):
    """Enumerate the feasible points. prefer: dict {name: target}; the returned 'best' minimises the normalised distance to it (defaults)."""
    st = analyse(p)
    errs = [x for x in st if x['severity'] == 'error']
    if errs:
        return {'status': 'INVALID_MODEL', 'findings': errs, 'solutions': [], 'count': 0}
    order = _sorted_computed(p)
    cons = [c for c in p.get('constraints', []) if c.get('severity', 'error') == 'error']
    sols, n = [], 0
    for pt in _points(p):
        n += 1
        if n > cap:
            return {'status': 'TOO_LARGE', 'findings': st, 'solutions': sols[:5], 'count': len(sols), 'note': f'search capped at {cap} points: narrow the ranges or lock more variables'}
        try:
            vals = _eval_point(p, pt, order)
            fails = [c['id'] for c in cons if not bool(ev(c['expr'], vals))]
        except (KeyError, ZeroDivisionError, ValueError) as e:
            continue
        if not fails:
            sols.append(vals)
    cont_free = [v['name'] for v in p['vars'] if v.get('kind') == 'input' and v.get('locked') is None and v.get('lo') is not None and v.get('hi') is not None and v['hi'] > v['lo']]
    if not sols:
        return {'status': 'NO_SOLUTION', 'findings': st, 'solutions': [], 'count': 0, 'conflict_core': conflict_core(p), 'searched': n}
    best = min(sols, key=lambda s: _dist(p, s, prefer or {}))
    status = 'UNIQUE' if len(sols) == 1 else 'MULTIPLE'
    return {'status': status, 'findings': st, 'solutions': sols[:20], 'count': len(sols), 'best': best, 'continuous_free': cont_free,
            'note': ('continuous variables were sampled on a grid: the feasible REGION is not a single point' if cont_free else ''), 'searched': n}


def _dist(p, s, prefer):
    d = 0.0
    for k, t in prefer.items():
        v = _var(p, k)
        span = (v.get('hi', 0) - v.get('lo', 0)) or (max(v.get('values', [1])) - min(v.get('values', [0]))) or 1.0
        d += abs(s[k] - t) / span
    return d


def conflict_core(p):
    """Minimal set of error constraints that cannot all hold (deletion-based): remove each constraint; if the rest becomes feasible the removed one is in the core."""
    cons = [c for c in p.get('constraints', []) if c.get('severity', 'error') == 'error']
    order = _sorted_computed(p)
    pts = list(itertools.islice(_points(p), MAX_POINTS))
    table = []
    for pt in pts:
        try:
            vals = _eval_point(p, pt, order)
            table.append({c['id']: bool(ev(c['expr'], vals)) for c in cons})
        except (KeyError, ZeroDivisionError, ValueError):
            continue

    def feasible(ids):
        return any(all(row[i] for i in ids) for row in table)
    core = [c['id'] for c in cons]
    for cid in list(core):
        rest = [x for x in core if x != cid]
        if not feasible(rest):
            core = rest
    return core


def _roots(p, ids):
    """All input/discrete variables an expression depends on, following computed variables transitively."""
    names = set(_names(p))
    out, todo = set(), [i for i in ids if i in names]
    while todo:
        n = todo.pop()
        v = _var(p, n)
        if v.get('kind') == 'computed':
            todo += [i for i in idents(v['expr']) if i in names and i not in out]
        elif n not in out:
            out.add(n)
    return out


def change(p, name, value):
    """Apply a change to an input. Returns {'status': 'REFUSED_LOCKED'|'OUT_OF_DOMAIN'|'OK', 'kind': 'DIMENSION'|'TOPOLOGY', 'problem': new problem, 'dependents': {...}}.
    TOPOLOGY when the variable is discrete (a different choice = a different construction), or when `p['topology']` (a list of boolean expressions, e.g.
    'n>=2', 'rows>1') changes truth value; DIMENSION otherwise (the same construction re-evaluated)."""
    v = _var(p, name)
    if v.get('locked') is not None and v['locked'] != value:
        return {'status': 'REFUSED_LOCKED', 'message': f"{name} is locked at {v['locked']}: unlock it explicitly (with approval) before changing it", 'problem': p}
    if v.get('kind') == 'computed':
        return {'status': 'REFUSED_COMPUTED', 'message': f"{name} is computed from {idents(v['expr'])}: change its inputs", 'problem': p}
    if v.get('kind') == 'discrete' and value not in v['values']:
        return {'status': 'OUT_OF_DOMAIN', 'message': f"{value} is not an allowed value of {name}: {v['values']}", 'problem': p}
    if v.get('kind') == 'input' and ((v.get('lo') is not None and value < v['lo']) or (v.get('hi') is not None and value > v['hi'])):
        return {'status': 'OUT_OF_DOMAIN', 'message': f"{name}={value} is outside [{v.get('lo')}, {v.get('hi')}]", 'problem': p}
    order = _sorted_computed(p)
    before = _current(p)
    q = {**p, 'vars': [dict(x) for x in p['vars']]}
    _var(q, name)['default'] = value
    after = _current(q)
    topo_b = [bool(ev(e, before)) for e in p.get('topology', [])]
    topo_a = [bool(ev(e, after)) for e in p.get('topology', [])]
    kind = 'TOPOLOGY' if (v.get('kind') == 'discrete' or topo_b != topo_a) else 'DIMENSION'
    dep = {k: [before[k], after[k]] for k in order if abs(after[k] - before[k]) > 1e-12} if all(isinstance(after[k], (int, float)) for k in order) else {}
    viol = [c['id'] for c in p.get('constraints', []) if not bool(ev(c['expr'], after))]
    return {'status': 'OK', 'kind': kind, 'problem': q, 'dependents': dep, 'violated': viol,
            'message': ('the construction must be rebuilt (topology changes)' if kind == 'TOPOLOGY' else 'same construction, dependents re-evaluated')}


def _current(p):
    pt = {}
    for v in p['vars']:
        if v.get('kind') in ('input', 'discrete'):
            pt[v['name']] = v['locked'] if v.get('locked') is not None else v.get('default')
    return _eval_point(p, pt, _sorted_computed(p))


def repair(p, prefer=None):
    """Self-repair at the constraint level: find the feasible point closest to the CURRENT values keeping every locked value. NO_SOLUTION returns the conflict
    core and, for each locked variable that takes part in it, the statement 'unlock one of these to proceed' - the locks are never changed here."""
    cur = {v['name']: (v['locked'] if v.get('locked') is not None else v.get('default')) for v in p['vars'] if v.get('kind') in ('input', 'discrete')}
    r = solve(p, prefer=prefer or cur)
    if r['status'] in ('UNIQUE', 'MULTIPLE'):
        best = r['best']
        moved = {k: [cur[k], best[k]] for k in cur if cur[k] is not None and abs(best[k] - cur[k]) > 1e-9}
        return {'status': 'REPAIRED' if moved else 'ALREADY_FEASIBLE', 'changes': moved, 'solution': best, 'alternatives': r['count']}
    if r['status'] == 'NO_SOLUTION':
        core = r['conflict_core']
        locked = sorted({i for c in p['constraints'] if c['id'] in core for i in _roots(p, idents(c['expr'])) if _var(p, i).get('locked') is not None})
        return {'status': 'NO_SOLUTION', 'conflict_core': core, 'locked_in_conflict': locked,
                'message': 'no combination of the free variables satisfies ' + ', '.join(core) + ('; locked values involved: ' + ', '.join(locked) if locked else '')}
    return {'status': r['status'], 'findings': r.get('findings'), 'message': r.get('note', '')}
