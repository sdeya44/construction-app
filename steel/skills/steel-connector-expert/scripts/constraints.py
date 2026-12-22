#!/usr/bin/env python3
"""constraints.py - general constraint/variable engine (V4.1: interval-proved search).

A `Problem` holds variables and constraints as DATA (no code in the model):
  variables   {'name', 'kind': 'input'|'computed'|'discrete', 'expr' (computed), 'values' (discrete list) | 'lo','hi' (input range) [+ 'step'],
               'locked': value or None, 'default', optional 'integer': True}
  constraints {'id', 'expr' (boolean expression over variable names, same safe subset as design_connector.ev), 'kind': 'geometric'|'engineering'|'manufacturing',
               'severity': 'error'|'warning', 'text'}

DOMAIN SEMANTICS (V4.1, the root of the two V4 faults)
  * discrete variable            : exactly its `values`.
  * input with `step`            : the grid lo, lo+step, ... that NEVER exceeds hi (a value above hi is not generated; ties within 1e-9 snap to hi).
  * input without `step`         : the CONTINUOUS interval [lo, hi] - searched by branch-and-prune with interval arithmetic, not by sampling.
  * locked                       : the single locked value, exactly (never rounded, never moved).
SEARCH (`solve`)
  discrete/stepped variables are enumerated exhaustively; continuous variables by interval branch-and-prune: a box is discarded only when SOME constraint is
  false for every point of the box (proof), accepted when EVERY constraint is true for every point (proof), otherwise bisected. Every returned solution is
  re-verified from scratch (domain membership, locks, computed values, all error constraints) by `verify_solution` - a solution that fails it is never returned.
STATUS (new `status_v41` always present; `status` keeps the V4 names where the meaning is unchanged)
  status_v41           status (compat)      meaning
  SOLVED               UNIQUE               exactly one feasible point exists (proved: all variables discrete/locked, or a point-sized region)
  MULTIPLE_SOLUTIONS   MULTIPLE             >= 2 feasible points / a feasible region (proved)
  UNDERCONSTRAINED     UNIQUE|MULTIPLE      feasible, but some free variable influences no constraint (its value is arbitrary) - see `underconstrained_vars`
  PROVEN_INFEASIBLE    NO_SOLUTION          every box/point was refuted: NO feasible point exists (the only status that may say "no solution")
  SEARCH_INCOMPLETE    SEARCH_INCOMPLETE    nothing found but the search was NOT exhaustive (node cap / unresolved boundary boxes): this is NOT a proof; or a size cap (V4 name TOO_LARGE)
  INVALID_INPUT        INVALID_MODEL        malformed model (NaN/Inf/non-numeric, bad step, empty domain, duplicate ids, undefined or circular names, locks/defaults out of domain ...)
  NUMERICAL_FAILURE    NUMERICAL_FAILURE    evaluation failed everywhere (division by zero, domain errors, NaN) or a produced solution did not pass verification
`analyse(problem)` is purely structural; `change(problem, name, value)` refuses locked / computed / out-of-domain / non-finite values and classifies the
change as DIMENSION or TOPOLOGY; `repair(problem)` finds the feasible point closest to the current values without touching a lock."""
from __future__ import annotations
import ast, itertools, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design_connector as DC
from design_connector import ev, idents

MAX_POINTS = 20000                         # cap on enumerated discrete assignments
NODE_CAP = 60000                           # cap on interval boxes examined (all assignments together)
GRID = 9                                   # kept for compatibility: only used to SAMPLE a continuous variable for display (_levels); never for deciding feasibility
TOL = 1e-9
INF = float('inf')
ALLOWED_FN = set(DC.FN) | {'_if'}
STATUS_V41 = ('SOLVED', 'MULTIPLE_SOLUTIONS', 'UNDERCONSTRAINED', 'PROVEN_INFEASIBLE', 'SEARCH_INCOMPLETE', 'INVALID_INPUT', 'NUMERICAL_FAILURE')


class ConstraintError(ValueError):
    pass


def _isnum(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _clean(x):
    """Remove binary noise (31.200000000000003 -> 31.2) without changing integers."""
    if isinstance(x, int):
        return x
    y = float(f'{x:.12g}')
    return int(y) if y == int(y) and abs(y) < 1e15 else y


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


# ------------------------------------------------------------------------------------------------------------ input validation
def _expr_problem(expr):
    """None when the expression parses and uses only the allowed grammar; else a message."""
    try:
        t = DC.parse_expr(expr)
    except (SyntaxError, ValueError, TypeError) as e:
        return f'cannot be parsed ({type(e).__name__})'
    for n in ast.walk(t):
        if isinstance(n, ast.Call):
            if not (isinstance(n.func, ast.Name) and n.func.id in ALLOWED_FN):
                return 'calls a function that is not allowed'
        elif isinstance(n, ast.Constant):
            if isinstance(n.value, bool) or not isinstance(n.value, (int, float)):
                return 'contains a constant that is not a number'
        elif not isinstance(n, (ast.Expression, ast.Name, ast.Load, ast.UnaryOp, ast.USub, ast.UAdd, ast.BinOp, ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow,
                                ast.Compare, ast.Lt, ast.Gt, ast.LtE, ast.GtE, ast.Eq, ast.NotEq)):
            return 'uses a construct that is not allowed (' + type(n).__name__ + ')'
    return None


def validate(p):
    """Strict input validation: findings (all severity 'error') for anything that must not be silently accepted or converted."""
    out = []
    add = lambda code, msg, items=(): out.append({'code': code, 'severity': 'error', 'message': msg, 'items': list(items)})
    if not isinstance(p, dict) or not isinstance(p.get('vars'), list):
        return [{'code': 'BAD_MODEL', 'severity': 'error', 'message': "the problem must be a dict with a 'vars' list", 'items': []}]
    seen = set()
    for v in p['vars']:
        if not isinstance(v, dict) or not isinstance(v.get('name'), str) or not v['name']:
            add('BAD_MODEL', 'every variable needs a non-empty string name')
            continue
        n = v['name']
        if n in seen:
            add('DUPLICATE_VAR', f'variable {n} defined twice', [n])
        seen.add(n)
        k = v.get('kind')
        if k not in ('input', 'discrete', 'computed'):
            add('BAD_KIND', f"{n}: kind must be input, discrete or computed (got {k!r})", [n])
            continue
        if k == 'computed':
            if not isinstance(v.get('expr'), str):
                add('BAD_EXPR', f'{n}: a computed variable needs an expression string', [n])
            else:
                m = _expr_problem(v['expr'])
                if m:
                    add('BAD_EXPR', f'{n}: expression {m}', [n])
            continue
        integer = bool(v.get('integer'))
        chk = []
        if k == 'discrete':
            vals = v.get('values')
            if not isinstance(vals, (list, tuple)) or not vals:
                add('EMPTY_DOMAIN', f'discrete variable {n} has no allowed values', [n])
            else:
                chk += [('value', x) for x in vals]
        else:
            for f in ('lo', 'hi', 'step'):
                if v.get(f) is not None:
                    chk.append((f, v[f]))
            lo, hi, st = v.get('lo'), v.get('hi'), v.get('step')
            if (lo is None) != (hi is None):
                add('NO_DOMAIN', f'{n}: give both lo and hi (or neither plus a default)', [n])
            if lo is None and hi is None and v.get('default') is None and v.get('locked') is None:
                add('NO_DOMAIN', f'{n}: an input needs a range [lo, hi] or a default value', [n])
            if st is not None and _isnum(st) and st <= 0:
                add('BAD_STEP', f'{n}: step must be > 0 (got {st})', [n])
            if _isnum(lo) and _isnum(hi) and lo > hi:
                add('EMPTY_DOMAIN', f'{n}: lo {lo} > hi {hi}', [n])
        for f in ('default', 'locked'):
            if v.get(f) is not None:
                chk.append((f, v[f]))
        for f, x in chk:
            if not _isnum(x):
                add('NOT_A_NUMBER', f'{n}: {f} = {x!r} is not a finite number', [n])
            elif integer and x != int(x):
                add('NOT_INTEGER', f'{n}: {f} = {x} must be an integer (the variable is a count)', [n])
        # defaults / locks must lie inside the domain
        if not any(o['items'] == [n] and o['code'] in ('NOT_A_NUMBER', 'EMPTY_DOMAIN', 'BAD_STEP', 'NO_DOMAIN') for o in out):
            for f in ('default', 'locked'):
                x = v.get(f)
                if x is None or not _isnum(x):
                    continue
                if k == 'discrete' and not any(_isnum(y) and abs(y - x) <= TOL for y in v['values']):
                    add('LOCK_OUT_OF_DOMAIN' if f == 'locked' else 'DEFAULT_OUT_OF_DOMAIN', f"{n}: {f} {x} is not an allowed value {list(v['values'])}", [n])
                if k == 'input' and v.get('lo') is not None and (x < v['lo'] - TOL or x > v['hi'] + TOL):
                    add('LOCK_OUT_OF_DOMAIN' if f == 'locked' else 'DEFAULT_OUT_OF_DOMAIN', f"{n}: {f} {x} is outside [{v['lo']}, {v['hi']}]", [n])
    ids = set()
    for c in p.get('constraints', []) or []:
        if not isinstance(c, dict) or not isinstance(c.get('id'), (str, int)):
            add('BAD_MODEL', 'every constraint needs an id')
            continue
        if c['id'] in ids:
            add('DUPLICATE_CONSTRAINT', f"constraint id {c['id']} used twice", [c['id']])
        ids.add(c['id'])
        if not isinstance(c.get('expr'), str):
            add('BAD_EXPR', f"constraint {c['id']}: expression must be a string", [c['id']])
        else:
            m = _expr_problem(c['expr'])
            if m:
                add('BAD_EXPR', f"constraint {c['id']}: expression {m}", [c['id']])
        if c.get('severity', 'error') not in ('error', 'warning', 'info'):
            add('BAD_SEVERITY', f"constraint {c['id']}: severity must be error, warning or info", [c['id']])
    return out


def analyse(p):
    """Structural findings: list of {'code','severity','message','items'}."""
    out = validate(p)
    if out:
        return out
    names = set(_names(p))
    for v in p['vars']:
        if v.get('kind') == 'computed':
            for i in idents(v['expr']):
                if i not in names:
                    out.append({'code': 'UNDEFINED', 'severity': 'error', 'message': f"{v['name']} uses {i}, which is not defined", 'items': [v['name'], i]})
    cyclic = False
    try:
        _sorted_computed(p)
    except ConstraintError as e:
        cyclic = True
        out.append({'code': 'CIRCULAR', 'severity': 'error', 'message': str(e), 'items': str(e).split(': ', 1)[1].split(' -> ')})
    used = set()
    cons = p.get('constraints', []) or []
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
    # implied by the others and by the domains: PROVED (the others + the negation of c have no solution), never sampled
    errs = [x for x in out if x['severity'] == 'error']
    err_cons = [c for c in cons if c.get('severity', 'error') == 'error']
    if not errs and not cyclic and len(err_cons) >= 2:
        dom = _domain_size(p)
        if dom is not None and dom <= 4000:
            order = _sorted_computed(p)
            for c in err_cons:
                rest = [x for x in err_cons if x is not c]
                neg = {'id': '__NOT__', 'expr': f"({c['expr']})==0", 'severity': 'error'}
                r = _search(p, order, rest + [neg], cap=MAX_POINTS, stop_first=True)
                if r['proven_infeasible']:
                    out.append({'code': 'REDUNDANT', 'severity': 'warning', 'message': f"constraint {c['id']} is implied by the others and by the variable domains (proved over the whole domain)", 'items': [c['id']]})
    comp_used = set()
    for v in p['vars']:
        if v.get('kind') == 'computed':
            comp_used.update(idents(v['expr']))
    for v in p['vars']:
        if v.get('kind') in ('input', 'discrete') and v['name'] not in used and v['name'] not in comp_used and v.get('locked') is None:
            out.append({'code': 'UNDER_CONSTRAINED', 'severity': 'warning', 'message': f"{v['name']} is free: no constraint and no computed variable depends on it (its value is arbitrary)", 'items': [v['name']]})
    return out


# ------------------------------------------------------------------------------------------------------------ domains
def _grid(v):
    """Values of a stepped input: lo + k*step, never above hi (a value within 1e-9 of hi snaps to hi)."""
    lo, hi, st = v['lo'], v['hi'], v['step']
    n = int(math.floor((hi - lo) / st + 1e-9))
    ints = isinstance(lo, int) and isinstance(st, int)
    out = []
    for i in range(n + 1):
        x = lo + st * i
        x = x if ints else _clean(x)
        if x > hi:
            if x - hi <= TOL * max(1.0, abs(hi)):
                x = hi
            else:
                continue
        out.append(x)
    return out


def _domain(v):
    """('list', [values]) for locked / discrete / stepped / degenerate / default-only variables, ('interval', lo, hi) for a continuous range."""
    if v.get('locked') is not None:
        return ('list', [v['locked']])
    if v.get('kind') == 'discrete':
        seen, out = set(), []
        for x in v['values']:
            if x not in seen:
                seen.add(x)
                out.append(x)
        return ('list', out)
    lo, hi = v.get('lo'), v.get('hi')
    if lo is None or hi is None:
        return ('list', [v['default']] if v.get('default') is not None else [])
    if v.get('step'):
        return ('list', _grid(v))
    if lo == hi:
        return ('list', [lo])
    return ('interval', lo, hi)


def _levels(v, grid=GRID):
    """Values of a variable for DISPLAY/sampling only. Never used to decide feasibility (see _search)."""
    d = _domain(v)
    if d[0] == 'list':
        return list(d[1])
    return [d[1] + (d[2] - d[1]) * i / (grid - 1) for i in range(grid)]


def _domain_size(p):
    n = 1
    for v in p['vars']:
        if v.get('kind') in ('input', 'discrete'):
            d = _domain(v)
            if d[0] == 'interval':
                continue
            if not d[1]:
                return None
            n *= len(d[1])
            if n > 10 ** 7:
                return None
    return n


def in_domain(v, x):
    """Is x a legal value of the input/discrete variable v (locks: exactly the locked value)?"""
    if not _isnum(x):
        return False
    if v.get('locked') is not None:
        return x == v['locked']
    d = _domain(v)
    if d[0] == 'list':
        return any(abs(x - y) <= TOL * max(1.0, abs(y)) for y in d[1])
    return d[1] <= x <= d[2]


def verify_solution(p, sol, errors_only=True):
    """Independent check of a solution from scratch: domains, locks, computed values, every error constraint. Returns a list of problems ([] = valid)."""
    bad = []
    order = _sorted_computed(p)
    for v in p['vars']:
        if v.get('kind') in ('input', 'discrete'):
            if v['name'] not in sol:
                bad.append(f"{v['name']} missing")
            elif not in_domain(v, sol[v['name']]):
                bad.append(f"{v['name']}={sol[v['name']]} outside its domain")
    if bad:
        return bad
    vals = {v['name']: sol[v['name']] for v in p['vars'] if v.get('kind') in ('input', 'discrete')}
    try:
        for n in order:
            vals[n] = ev(_var(p, n)['expr'], vals)
            if isinstance(vals[n], float) and not math.isfinite(vals[n]):
                bad.append(f'{n} is not finite')
            elif n in sol and _isnum(sol[n]) and abs(sol[n] - vals[n]) > 1e-9 * max(1.0, abs(vals[n])):
                bad.append(f'{n} stored {sol[n]} but recomputes to {vals[n]}')
        for c in p.get('constraints', []) or []:
            if errors_only and c.get('severity', 'error') != 'error':
                continue
            if not bool(ev(c['expr'], vals)):
                bad.append(f"constraint {c['id']} violated")
    except (KeyError, ZeroDivisionError, ValueError, TypeError, OverflowError) as e:
        bad.append(f'evaluation failed: {type(e).__name__}')
    return bad


# ------------------------------------------------------------------------------------------------------------ interval arithmetic
def _w(lo, hi):
    """Widen outward by a tiny relative amount so rounding can never turn a feasible box into a refuted one."""
    if lo != lo or hi != hi:
        return (-INF, INF)
    e = 1e-12 * max(1.0, abs(lo) if lo != -INF else 0.0, abs(hi) if hi != INF else 0.0)
    return (lo - e if lo != -INF else lo, hi + e if hi != INF else hi)


UNK = (-INF, INF, False)


def _mul(a, b):
    c = [x * y if not ((x == 0 and abs(y) == INF) or (y == 0 and abs(x) == INF)) else 0.0 for x in (a[0], a[1]) for y in (b[0], b[1])]
    return c


def _iv(n, env):
    """Interval value (lo, hi, ok) of an AST node; ok=False when the point evaluator might raise somewhere in the box."""
    if isinstance(n, ast.Expression):
        return _iv(n.body, env)
    if isinstance(n, ast.Constant):
        return (float(n.value), float(n.value), True)
    if isinstance(n, ast.Name):
        return env[n.id]
    if isinstance(n, ast.UnaryOp):
        a = _iv(n.operand, env)
        return (-a[1], -a[0], a[2]) if isinstance(n.op, ast.USub) else a
    if isinstance(n, ast.BinOp):
        a, b = _iv(n.left, env), _iv(n.right, env)
        ok = a[2] and b[2]
        op = type(n.op)
        if op is ast.Add:
            return _w(a[0] + b[0], a[1] + b[1]) + (ok,)
        if op is ast.Sub:
            return _w(a[0] - b[1], a[1] - b[0]) + (ok,)
        if op is ast.Mult:
            c = _mul(a, b)
            return _w(min(c), max(c)) + (ok,)
        if op is ast.Div:
            if b[0] <= 0 <= b[1]:
                return UNK
            c = [x / y if abs(y) != INF else 0.0 for x in (a[0], a[1]) for y in (b[0], b[1])]
            return _w(min(c), max(c)) + (ok,)
        if op is ast.Pow:
            if b[0] == b[1] and b[0] == int(b[0]) and abs(b[0]) <= 64:
                k = int(b[0])
                if k == 0:
                    return (1.0, 1.0, ok)
                lo, hi = a[0], a[1]
                if k < 0:
                    if lo <= 0 <= hi:
                        return UNK
                    r = _iv_pow(lo, hi, -k)
                    return _w(1 / r[1] if r[1] != 0 else INF, 1 / r[0] if r[0] != 0 else INF) + (ok,) if r[0] > 0 else UNK
                r = _iv_pow(lo, hi, k)
                return _w(r[0], r[1]) + (ok,)
            if a[0] > 0 and b[0] == b[1]:
                try:
                    c = [a[0] ** b[0], a[1] ** b[0]]
                    return _w(min(c), max(c)) + (ok,)
                except (OverflowError, ValueError, ZeroDivisionError):
                    return UNK
            return UNK
        return UNK
    if isinstance(n, ast.Compare):
        a = _iv(n.left, env)
        res = (1.0, 1.0, a[2])
        for o, cnode in zip(n.ops, n.comparators):
            b = _iv(cnode, env)
            t = type(o)
            if t is ast.Lt:
                T, F = a[1] < b[0], a[0] >= b[1]
            elif t is ast.LtE:
                T, F = a[1] <= b[0], a[0] > b[1]
            elif t is ast.Gt:
                T, F = a[0] > b[1], a[1] <= b[0]
            elif t is ast.GtE:
                T, F = a[0] >= b[1], a[1] < b[0]
            elif t is ast.Eq:
                T, F = (a[1] - b[0] < TOL and b[1] - a[0] < TOL), (a[0] - b[1] >= TOL or b[0] - a[1] >= TOL)
            else:
                F, T = (a[1] - b[0] < TOL and b[1] - a[0] < TOL), (a[0] - b[1] >= TOL or b[0] - a[1] >= TOL)
            r = (1.0, 1.0) if T else ((0.0, 0.0) if F else (0.0, 1.0))
            res = (min(res[0], r[0]), min(res[1], r[1]), res[2] and b[2])
            a = b
        return res
    if isinstance(n, ast.Call):
        f = n.func.id
        args = [_iv(x, env) for x in n.args]
        ok = all(x[2] for x in args)
        try:
            if f == '_if' and len(args) == 3:
                c, x, y = args
                if c[0] == c[1] == 1.0:
                    return (x[0], x[1], ok)
                if c[0] == c[1] == 0.0:
                    return (y[0], y[1], ok)
                return (min(x[0], y[0]), max(x[1], y[1]), ok)
            if f in ('min', 'max') and args:
                g = min if f == 'min' else max
                return (g(x[0] for x in args), g(x[1] for x in args), ok)
            if f == 'abs' and len(args) == 1:
                a = args[0]
                lo = 0.0 if a[0] <= 0 <= a[1] else min(abs(a[0]), abs(a[1]))
                return (lo, max(abs(a[0]), abs(a[1])), ok)
            if f == 'sqrt' and len(args) == 1:
                a = args[0]
                if a[1] < 0:
                    return UNK
                return (math.sqrt(max(a[0], 0.0)), math.sqrt(a[1]) if a[1] != INF else INF, ok and a[0] >= 0)
            if f in ('ceil', 'floor', 'round', 'r5') and len(args) == 1:
                a = args[0]
                if abs(a[0]) == INF or abs(a[1]) == INF:
                    return UNK
                g = DC.FN[f]
                return (float(g(a[0])), float(g(a[1])), ok)
            if f in ('sin', 'cos') and len(args) == 1:
                a = args[0]
                if abs(a[0]) == INF or abs(a[1]) == INF or a[1] - a[0] >= 360:
                    return (-1.0, 1.0, ok)
                g = DC.FN[f]
                pts = [a[0], a[1]] + [90.0 * k for k in range(math.ceil(a[0] / 90), math.floor(a[1] / 90) + 1)]
                v = [g(x) for x in pts]
                return _w(min(v), max(v)) + (ok,)
            if f == 'tan' and len(args) == 1:
                a = args[0]
                if abs(a[0]) == INF or abs(a[1]) == INF:
                    return UNK
                k0, k1 = math.floor((a[0] - 90) / 180), math.floor((a[1] - 90) / 180)
                if k0 != k1 or abs((a[0] - 90) / 180 - round((a[0] - 90) / 180)) < 1e-9 or abs((a[1] - 90) / 180 - round((a[1] - 90) / 180)) < 1e-9:
                    return UNK
                g = DC.FN['tan']
                return _w(g(a[0]), g(a[1])) + (ok,)
        except (OverflowError, ValueError, ZeroDivisionError, TypeError):
            return UNK
        return UNK
    return UNK


def _iv_pow(lo, hi, k):
    if k % 2 == 1:
        return (lo ** k, hi ** k)
    if lo >= 0:
        return (lo ** k, hi ** k)
    if hi <= 0:
        return (hi ** k, lo ** k)
    return (0.0, max(lo ** k, hi ** k))


def _box_status(p, order, cons, fixed, box):
    """'F' (some constraint is false on the whole box), 'T' (all constraints true on the whole box and no evaluation can fail), '?' otherwise."""
    env = {k: (float(x), float(x), True) for k, x in fixed.items()}
    env.update({k: (lo, hi, True) for k, (lo, hi) in box.items()})
    try:
        for n in order:
            env[n] = _iv(DC.parse_expr(_var(p, n)['expr']), env)
        allT = True
        for c in cons:
            r = _iv(DC.parse_expr(c['expr']), env)
            if r[0] == r[1] == 0.0 and r[2]:
                return 'F'
            if not (r[0] == r[1] == 1.0 and r[2]):
                allT = False
        return 'T' if allT else '?'
    except (KeyError, OverflowError, ValueError, ZeroDivisionError, TypeError):
        return '?'


# ------------------------------------------------------------------------------------------------------------ the search
def _eval_point(p, pt, order):
    vals = dict(pt)
    for n in order:
        vals[n] = ev(_var(p, n)['expr'], vals)
        if isinstance(vals[n], complex) or (isinstance(vals[n], float) and not math.isfinite(vals[n])):
            raise ValueError('non-finite value')
    return vals


def _holds(cons, vals):
    for c in cons:
        r = ev(c['expr'], vals)
        if isinstance(r, complex) or r != r:
            raise ValueError('non-finite constraint value')
        if not bool(r):
            return False
    return True


def _search(p, order, cons, cap=MAX_POINTS, stop_first=False, prefer=None):
    """Exhaustive over discrete/stepped variables, interval branch-and-prune over continuous ones.
    Returns {'sols': [full value dicts, one representative per feasible discrete assignment x region], 'regions', 'count', 'proven_infeasible', 'incomplete',
    'eval_errors', 'points', 'nodes', 'capped_points'}."""
    prefer = prefer or {}
    ins = [v for v in p['vars'] if v.get('kind') in ('input', 'discrete')]
    doms = [(v, _domain(v)) for v in ins]
    disc = [(v, d[1]) for v, d in doms if d[0] == 'list']
    cont = [(v, d[1], d[2]) for v, d in doms if d[0] == 'interval']
    R = {'sols': [], 'regions': [], 'count': 0, 'proven_infeasible': False, 'incomplete': False, 'eval_errors': 0, 'points': 0, 'nodes': 0, 'capped_points': False,
         'unresolved': 0, 'assignments_ok': 0}
    if any(not vals for _, vals in disc):
        R['proven_infeasible'] = True
        return R
    nodes = 0
    for combo in itertools.product(*[vals for _, vals in disc]):
        R['points'] += 1
        if R['points'] > cap:
            R['points'] -= 1
            R['capped_points'] = True
            R['incomplete'] = True
            break
        fixed = {v['name']: x for (v, _), x in zip(disc, combo)}
        if not cont:
            try:
                vals = _eval_point(p, fixed, order)
                ok = _holds(cons, vals)
            except (KeyError, ZeroDivisionError, ValueError, TypeError, OverflowError):
                R['eval_errors'] += 1
                continue
            if ok:
                R['sols'].append(vals)
                R['count'] += 1
                R['assignments_ok'] += 1
                if stop_first:
                    return R
            continue
        # continuous variables: branch and prune
        names = [v['name'] for v, _, _ in cont]
        full = {v['name']: (lo, hi) for v, lo, hi in cont}
        stack = [dict(full)]
        tboxes, found_pts, unresolved = [], [], 0
        while stack:
            if R['nodes'] >= NODE_CAP:
                R['incomplete'] = True
                unresolved += len(stack)
                break
            R['nodes'] += 1
            box = stack.pop()
            st = _box_status(p, order, cons, fixed, box)
            if st == 'F':
                continue
            if st == 'T':
                tboxes.append(box)
                if stop_first:
                    break
                continue
            # '?': bisect the widest (relative) dimension, or test candidate points when the box is already tiny
            nm = max(names, key=lambda k: (box[k][1] - box[k][0]) / ((full[k][1] - full[k][0]) or 1.0))
            lo, hi = box[nm]
            if hi - lo <= max(1e-9, 1e-9 * (full[nm][1] - full[nm][0])):
                cands = [{k: (a + b) / 2 for k, (a, b) in box.items()}]
                if len(names) <= 3:
                    cands += [dict(zip(names, cc)) for cc in itertools.product(*[(box[k][0], box[k][1]) for k in names])]
                done = False
                for cd in cands:
                    try:
                        vals = _eval_point(p, {**fixed, **cd}, order)
                        if _holds(cons, vals):
                            found_pts.append(vals)
                            done = True
                            break
                    except (KeyError, ZeroDivisionError, ValueError, TypeError, OverflowError):
                        R['eval_errors'] += 1
                if not done:
                    unresolved += 1
                elif stop_first:
                    break
                continue
            mid = (lo + hi) / 2
            if not (lo < mid < hi):
                unresolved += 1
                continue
            a, b = dict(box), dict(box)
            a[nm], b[nm] = (lo, mid), (mid, hi)
            stack.append(b)
            stack.append(a)
        R['unresolved'] += unresolved
        if unresolved:
            R['incomplete'] = True
        # merge touching boxes when there is one continuous variable
        if len(names) == 1 and tboxes:
            k = names[0]
            iv = sorted(b[k] for b in tboxes)
            merged = [list(iv[0])]
            for lo, hi in iv[1:]:
                if lo <= merged[-1][1] + 1e-12:
                    merged[-1][1] = max(merged[-1][1], hi)
                else:
                    merged.append([lo, hi])
            tboxes = [{k: (lo, hi)} for lo, hi in merged]
        reps = []
        for box in tboxes:
            pt = {}
            for v, lo0, hi0 in cont:
                lo, hi = box[v['name']]
                tgt = prefer.get(v['name'], v.get('default'))
                x = (lo + hi) / 2 if tgt is None else min(max(tgt, lo), hi)
                pt[v['name']] = x
            vals = None
            for cand in (pt, {k: (a + b) / 2 for k, (a, b) in box.items()}):
                try:
                    vv = _eval_point(p, {**fixed, **cand}, order)
                    if _holds(cons, vv):
                        vals = vv
                        break
                except (KeyError, ZeroDivisionError, ValueError, TypeError, OverflowError):
                    R['eval_errors'] += 1
            if vals is None:
                R['unresolved'] += 1
                R['incomplete'] = True
            else:
                reps.append(vals)
                R['regions'].append({'assignment': dict(fixed), 'ranges': {k: [a, b] for k, (a, b) in box.items()}})
        reps += found_pts
        if reps:
            R['assignments_ok'] += 1
            R['sols'] += reps
            R['count'] += len(reps)
            if stop_first:
                return R
    R['proven_infeasible'] = (not R['sols']) and (not R['incomplete']) and R['eval_errors'] == 0 and R['unresolved'] == 0
    if not R['sols'] and not R['incomplete'] and R['eval_errors'] > 0:
        R['all_errors'] = True
    return R


def _feasible_set(p, cons, errors_only=True):
    """Indices of the feasible points of an all-discrete problem (kept for compatibility)."""
    order = _sorted_computed(p)
    ok = set()
    ins = [v for v in p['vars'] if v.get('kind') in ('input', 'discrete')]
    lv = [_levels(v) for v in ins]
    for i, combo in enumerate(itertools.product(*lv)):
        try:
            vals = _eval_point(p, {v['name']: x for v, x in zip(ins, combo)}, order)
            if _holds([c for c in cons if (c.get('severity', 'error') == 'error' or not errors_only)], vals):
                ok.add(i)
        except (KeyError, ZeroDivisionError, ValueError, TypeError, OverflowError):
            pass
    return ok


def _points(p):
    ins = [v for v in p['vars'] if v.get('kind') in ('input', 'discrete')]
    for combo in itertools.product(*[_levels(v) for v in ins]):
        yield {v['name']: x for v, x in zip(ins, combo)}


def _invalid(st):
    return {'status': 'INVALID_MODEL', 'status_v41': 'INVALID_INPUT', 'findings': [x for x in st if x['severity'] == 'error'], 'solutions': [], 'count': 0}


def solve(p, prefer=None, cap=MAX_POINTS):
    """Search the feasible set. prefer: dict {name: target}; the returned 'best' minimises the normalised distance to it (defaults).
    `status_v41` is the unambiguous verdict (see the module docstring); `status` keeps the V4 names where their meaning is preserved."""
    try:
        st = analyse(p)
    except (KeyError, TypeError, ValueError, ConstraintError) as e:
        return {'status': 'INVALID_MODEL', 'status_v41': 'INVALID_INPUT', 'findings': [{'code': 'BAD_MODEL', 'severity': 'error', 'message': f'{type(e).__name__}: {e}', 'items': []}], 'solutions': [], 'count': 0}
    errs = [x for x in st if x['severity'] == 'error']
    if errs:
        return _invalid(st)
    order = _sorted_computed(p)
    cons = [c for c in p.get('constraints', []) or [] if c.get('severity', 'error') == 'error']
    R = _search(p, order, cons, cap=cap, prefer=prefer)
    sols = R['sols']
    bad = []
    for s in sols[:200]:
        pr = verify_solution(p, s)
        if pr:
            bad.append(pr)
    if bad:
        return {'status': 'NUMERICAL_FAILURE', 'status_v41': 'NUMERICAL_FAILURE', 'findings': st, 'solutions': [], 'count': 0,
                'note': 'a produced solution failed the independent verification: ' + '; '.join(bad[0]), 'searched': R['points']}
    free_unused = [x['items'][0] for x in st if x['code'] == 'UNDER_CONSTRAINED']
    cont_free = [v['name'] for v in p['vars'] if v.get('kind') == 'input' and _domain(v)[0] == 'interval']
    info = {'findings': st, 'searched': R['points'], 'nodes': R['nodes'], 'unresolved_boxes': R['unresolved'], 'eval_errors': R['eval_errors'], 'continuous_free': cont_free,
            'underconstrained_vars': free_unused, 'regions': R['regions'][:50], 'region_count': len(R['regions'])}
    if R['capped_points']:
        info['note'] = f'search capped at {cap} discrete assignments: narrow the ranges or lock more variables (NOT a proof of anything)'
    if not sols:
        if R.get('all_errors'):
            return {'status': 'NUMERICAL_FAILURE', 'status_v41': 'NUMERICAL_FAILURE', 'solutions': [], 'count': 0, **info,
                    'note': 'every candidate failed to evaluate (division by zero / domain error / non-finite value)'}
        if R['proven_infeasible']:
            core = conflict_core(p)
            return {'status': 'NO_SOLUTION', 'status_v41': 'PROVEN_INFEASIBLE', 'solutions': [], 'count': 0, 'conflict_core': core, 'proof': 'every discrete assignment refuted by evaluation and every continuous box refuted by interval arithmetic', **info}
        status = 'TOO_LARGE' if R['capped_points'] else 'SEARCH_INCOMPLETE'
        return {'status': status, 'status_v41': 'SEARCH_INCOMPLETE', 'solutions': [], 'count': 0, **info,
                'note': info.get('note') or 'no solution was found but the search was not exhaustive (node cap or unresolved boundary boxes): infeasibility is NOT proved'}
    best = min(sols, key=lambda s: _dist(p, s, prefer or {}))
    continuous = bool(R['regions'])
    n_known = len(sols)
    complete = not R['incomplete']
    if R['capped_points']:
        status, v41 = 'TOO_LARGE', 'SEARCH_INCOMPLETE'
    elif not complete and n_known == 1 and not continuous:
        status, v41 = 'SEARCH_INCOMPLETE', 'SEARCH_INCOMPLETE'
    elif n_known == 1 and not continuous:
        status, v41 = 'UNIQUE', 'SOLVED'
    elif continuous and len(R['regions']) == 1 and all(abs(a - b) <= 1e-12 for a, b in R['regions'][0]['ranges'].values()) and not (cont_free and False):
        status, v41 = 'UNIQUE', 'SOLVED'
    else:
        status, v41 = 'MULTIPLE', 'MULTIPLE_SOLUTIONS'
    if free_unused and v41 in ('SOLVED', 'MULTIPLE_SOLUTIONS'):
        v41 = 'UNDERCONSTRAINED'
    note = ('the feasible set contains continuous regions (see `regions`); `solutions` holds one verified representative per region' if continuous else '')
    if not complete and not R['capped_points']:
        note = (note + '; ' if note else '') + 'the search was not exhaustive (unresolved boundary boxes): further solutions may exist'
    if R['capped_points']:
        note = (note + '; ' if note else '') + info['note']
    return {'status': status, 'status_v41': v41, 'solutions': sols[:20], 'count': R['count'], 'best': best, 'note': note, 'complete': complete, **info}


def _dist(p, s, prefer):
    d = 0.0
    for k, t in prefer.items():
        v = _var(p, k)
        span = (v.get('hi', 0) - v.get('lo', 0)) if v.get('hi') is not None and v.get('lo') is not None else 0
        span = span or ((max(v['values']) - min(v['values'])) if v.get('values') else 0) or 1.0
        d += abs(s[k] - t) / span
    return d


def conflict_core(p):
    """Minimal set of error constraints that cannot all hold (deletion-based). Every removal test is a PROOF of infeasibility (a subset that is merely
    'not proved infeasible' keeps its constraint), so the returned set is always itself proved infeasible when the whole problem is."""
    cons = [c for c in p.get('constraints', []) or [] if c.get('severity', 'error') == 'error']
    order = _sorted_computed(p)
    byid = {c['id']: c for c in cons}

    def feasible(ids):
        r = _search(p, order, [byid[i] for i in ids], stop_first=True)
        return not r['proven_infeasible']          # feasible OR not proved infeasible
    core = [c['id'] for c in cons]
    if feasible(core):
        return []                                  # the whole set is not proved infeasible: no core to report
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
    if name not in _names(p):
        return {'status': 'INVALID_INPUT', 'message': f'{name} is not a variable of this problem', 'problem': p}
    v = _var(p, name)
    if not _isnum(value) or (v.get('integer') and value != int(value)):
        return {'status': 'INVALID_INPUT', 'message': f"{name}={value!r} is not a finite number" + (' / not an integer' if v.get('integer') else ''), 'problem': p}
    if v.get('locked') is not None and v['locked'] != value:
        return {'status': 'REFUSED_LOCKED', 'message': f"{name} is locked at {v['locked']}: unlock it explicitly (with approval) before changing it", 'problem': p}
    if v.get('kind') == 'computed':
        return {'status': 'REFUSED_COMPUTED', 'message': f"{name} is computed from {idents(v['expr'])}: change its inputs", 'problem': p}
    if v.get('kind') == 'discrete' and not any(abs(value - y) <= TOL for y in v['values']):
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
    if r['status'] in ('UNIQUE', 'MULTIPLE', 'SEARCH_INCOMPLETE', 'TOO_LARGE') and r.get('best'):
        best = r['best']
        moved = {k: [cur[k], best[k]] for k in cur if cur[k] is not None and abs(best[k] - cur[k]) > 1e-9}
        return {'status': 'REPAIRED' if moved else 'ALREADY_FEASIBLE', 'changes': moved, 'solution': best, 'alternatives': r['count']}
    if r['status'] == 'NO_SOLUTION':
        core = r['conflict_core']
        locked = sorted({i for c in p['constraints'] if c['id'] in core for i in _roots(p, idents(c['expr'])) if _var(p, i).get('locked') is not None})
        return {'status': 'NO_SOLUTION', 'conflict_core': core, 'locked_in_conflict': locked,
                'message': 'no combination of the free variables satisfies ' + ', '.join(core) + ('; locked values involved: ' + ', '.join(locked) if locked else '')}
    return {'status': r['status'], 'findings': r.get('findings'), 'message': r.get('note', '')}
