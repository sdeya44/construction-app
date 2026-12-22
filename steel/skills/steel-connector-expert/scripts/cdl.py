#!/usr/bin/env python3
"""cdl.py - Connector Definition Language (CDL): a neutral, software-independent definition of a steel
connector and the algorithms that work on it (no CAD kernel, standard library only).

A definition is plain JSON (schema "connector-def/1"):
  vars        [{name, expr}]            formulas in dependency order (closure computed, cycles rejected)
  params      [{name, min, max, step, options}]   the handles a user/optimiser may change (must be vars)
  ops         primitives in build order (all lengths in mm, angles in degrees, local plate frame u->w, v->h,
              origin = plate lower-left corner, +z = plate normal):
                plate  {id, w, h, t, ref:{on, face, along, across}, role}
                holes  {id, on, rows, cols, u0, v0, px, py, d0 | points:[{u,v}], slot, load_dir}
                bolts  {id, holes, d, grade, site, preload}
                weld   {id, part, to, edges:[left|right|top|bottom], sides, a, type}
                cope   {id, member, end, depth_top, depth_bot, length, radius}
                notch  {id, part, u, v, w, h, r}
  constraints [{id, label, expr, severity: error|warning|info, message, ref}]  expr evaluates to 0/1

The same file can be realised by any software with a geometry engine: parts, holes, bolts, welds and cuts are
emitted by export_spec() in a flat, engine-neutral form ("connector-spec/1").

Scope variables (supplied by section_scope(); names are the contract between a definition and a project):
  member  : mh mb mtw mtf mr md   (depth, width, web, flange, root radius, straight web depth) | mt for hollow
  host    : hh hb htw htf hr hd   (same for the supporting member)
  ang     : angle between member axis and the host face plane (90 = square)

What this module does itself: parse/validate, close dependencies, evaluate geometry + constraints, find
contradictions and minimal conflicting sets, re-solve when profiles/angles change (diff), review the result
independently from the numbers (not from the declared constraints), export. What needs an external CAD/BIM
engine: solids, boolean cuts, true 3D collision, rolled-profile fillets, assembly sweeps, drawings."""
from __future__ import annotations
import copy, itertools, json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design_connector as DC
import steel_data as SD
import ec3_checks as C
import geometry as G
import geomcheck as GM

SCHEMA = 'connector-def/1'
SPEC_SCHEMA = 'connector-spec/1'
OPS = ('plate', 'holes', 'bolts', 'weld', 'cope', 'notch')
SCOPE_I = ['mh', 'mb', 'mtw', 'mtf', 'mr', 'md', 'hh', 'hb', 'htw', 'htf', 'hr', 'hd', 'ang']
DC.SCOPE[:] = sorted(set(DC.SCOPE) | set(SCOPE_I) | {'mt', 'ht'})   # idents known to the shared linter


# ----------------------------------------------------------------------------------------------- sections
def parse_section(spec) -> dict:
    """'IPE300' | 'HEA240' | 'HEB200' | 'RHS200x100x8' | 'SHS100x6' | dict(h,b,tw,tf,r) -> property dict (kind i|rhs)."""
    if isinstance(spec, dict):
        if {'h', 'b', 'tw', 'tf', 'r'} <= set(spec):
            return dict(SD.i_props(spec['h'], spec['b'], spec['tw'], spec['tf'], spec['r'], spec.get('name', 'I')), kind='i')
        raise ValueError('section dict needs h,b,tw,tf,r')
    s = str(spec).upper().replace(' ', '')
    for fam in ('IPE', 'HEA', 'HEB'):
        if s.startswith(fam):
            n = int(s[len(fam):])
            tbl = {'IPE': SD.IPE, 'HEA': SD.HEA, 'HEB': SD.HEB}[fam]
            if n not in tbl:
                raise ValueError(f'{fam}{n} not in table')
            return dict(SD.i_section(fam, n), kind='i')
    if s.startswith('SHS') or s.startswith('RHS'):
        try:
            v = [float(x) for x in s[3:].split('X')]
        except ValueError:
            raise ValueError(f'cannot read hollow section {spec!r}')
        if s.startswith('SHS'):
            if len(v) != 2:
                raise ValueError(f'SHS needs side x thickness: {spec!r}')
            v = [v[0], v[0], v[1]]
        elif len(v) != 3:
            raise ValueError(f'RHS needs height x width x thickness: {spec!r}')
        h, b, t = v
        if not all(math.isfinite(x) and x > 0 for x in v) or 2 * t >= min(h, b):
            raise ValueError(f'hollow section {spec!r}: dimensions must be positive and 2t < min(h,b)')
        return dict(SD.hollow_rect(h, b, t), kind='rhs')
    import profiles
    ex = profiles.parse(spec)
    if ex is not None:
        return ex
    raise ValueError(f'unknown section {spec}')


def section_scope(member, host=None, angle=90.0) -> dict:
    """Flat scope of numbers for a definition. Hollow members give mh/mb/mt (wall) only."""
    if isinstance(angle, bool) or not isinstance(angle, (int, float)) or not math.isfinite(angle):
        raise ValueError(f'angle {angle!r} is not a finite number')
    if not (0 < angle <= 180):
        raise ValueError('angle must be in (0,180]')
    out = {'ang': float(angle)}
    for pre, spec in (('m', member), ('h', host)):
        if spec is None:
            continue
        p = parse_section(spec)
        if p['kind'] == 'i':
            out.update({pre + 'h': p['h'], pre + 'b': p['b'], pre + 'tw': p['tw'], pre + 'tf': p['tf'], pre + 'r': p['r'], pre + 'd': p['d_web']})
        else:
            out.update({pre + 'h': p['h'], pre + 'b': p['b'], pre + ('t' if pre == 'm' else 't'): p['t']})
    return out


# ----------------------------------------------------------------------------------------------- lint
def _ids(det, kind):
    return [o['id'] for o in det.get('ops', []) if o.get('k') == kind]


def op_exprs(o):
    """(field, expression) pairs of an op that are evaluated numerically."""
    k = o['k']
    f = {'plate': ('w', 'h', 't'), 'holes': ('rows', 'cols', 'u0', 'v0', 'px', 'py', 'd0'), 'bolts': ('d',), 'weld': ('a', 'sides'),
         'cope': ('depth_top', 'depth_bot', 'length', 'radius'), 'notch': ('u', 'v', 'w', 'h', 'r')}[k]
    out = [(x, o[x]) for x in f if x in o]
    if k == 'plate' and 'ref' in o:
        out += [('ref.' + x, o['ref'][x]) for x in ('along', 'across') if x in o['ref']]
    for i, p in enumerate(o.get('points', [])):
        out += [(f'points[{i}].u', p['u']), (f'points[{i}].v', p['v'])]
    for i, q in enumerate(o.get('seams', [])):
        out += [(f'seams[{i}].L', q['L'])] + ([(f'seams[{i}].a', q['a'])] if 'a' in q else []) + ([(f'seams[{i}].t', q['t'])] if 't' in q else [])
    return out


def validate(det) -> list:
    """Structural + dependency lint. Returns [{severity, code, message}]. Errors block solve()."""
    iss = []
    add = lambda s, c, m: iss.append({'severity': s, 'code': c, 'message': m})
    if det.get('schema') != SCHEMA:
        add('error', 'SCHEMA', f'schema must be {SCHEMA}')
    names = [v['name'] for v in det.get('vars', [])]
    if len(set(names)) != len(names):
        add('error', 'VAR_DUP', 'duplicate variable names')
    order, deps, cyc = DC.order_of({'vars': det.get('vars', [])})
    for sev, code, msg in cyc:
        add(sev, code, msg)
    ids = [o.get('id') for o in det.get('ops', [])]
    if len(set(ids)) != len(ids) or any(i is None for i in ids):
        add('error', 'OP_ID', 'op ids must exist and be unique')
    plate_ids = set(_ids(det, 'plate'))
    holes_ids = set(_ids(det, 'holes'))
    gen = {f'{p}_{x}' for p in plate_ids for x in ('w', 'h', 't')}
    known = set(names) | set(DC.SCOPE) | gen
    for o in det.get('ops', []):
        if o.get('k') not in OPS:
            add('error', 'OP_KIND', f"{o.get('id')}: unknown op kind {o.get('k')!r}")
            continue
        if o['k'] == 'holes' and o.get('on') not in plate_ids:
            add('error', 'OP_REF', f"{o['id']}: holes.on={o.get('on')!r} is not a plate")
        if o['k'] == 'holes' and not (('points' in o) or all(x in o for x in ('rows', 'cols', 'px', 'py', 'u0', 'v0'))):
            add('error', 'HOLES_PATTERN', f"{o['id']}: give points[] or rows/cols/u0/v0/px/py")
        if o['k'] == 'holes' and 'd0' not in o:
            add('error', 'HOLES_D0', f"{o['id']}: d0 required")
        if o['k'] == 'bolts' and o.get('holes') not in holes_ids:
            add('error', 'OP_REF', f"{o['id']}: bolts.holes={o.get('holes')!r} is not a holes op")
        if o['k'] == 'bolts':
            for th in o.get('through', []):
                if th not in holes_ids:
                    add('error', 'OP_REF', f"{o['id']}: bolts.through {th!r} is not a holes op")
        if o['k'] == 'weld' and o.get('part') not in plate_ids:
            add('error', 'OP_REF', f"{o['id']}: weld.part={o.get('part')!r} is not a plate")
        if o['k'] == 'weld' and o.get('to', 'host') not in (plate_ids | {'host', 'member'}):
            add('error', 'WELD_TARGET', f"{o['id']}: weld.to={o.get('to')!r} does not exist (host, member or a plate id)")
        if o['k'] == 'plate' and o.get('ref', {}).get('on') not in (None, 'host', 'member') and o['ref']['on'] not in plate_ids:
            add('error', 'REF_MISSING', f"{o['id']}: ref.on={o['ref']['on']!r} does not exist")
        if o['k'] == 'plate' and o.get('ref', {}).get('face') not in (None,) and o['ref']['face'] not in GM.ALL_FACES:
            add('error', 'FACE_MISSING', f"{o['id']}: face {o['ref']['face']!r} is not a known face name")
        if o['k'] == 'notch' and o.get('part') not in plate_ids:
            add('error', 'OP_REF', f"{o['id']}: notch.part is not a plate")
        for f, e in op_exprs(o):
            for i in DC.idents(e):
                if i not in known:
                    add('error', 'OP_UNDEF', f"{o['id']}.{f}: '{i}' is not defined")
    for v in det.get('vars', []):
        for i in DC.idents(v['expr']):
            if i not in known:
                add('error', 'VAR_UNDEF', f"{v['name']}: '{i}' is not defined")
    for c in det.get('constraints', []):
        for i in DC.idents(c['expr']):
            if i not in known:
                add('error', 'CONSTRAINT_UNDEF', f"{c['id']}: '{i}' is not defined")
        if c.get('severity') not in ('error', 'warning', 'info'):
            add('error', 'SEVERITY', f"{c['id']}: severity must be error|warning|info")
    cids = [c['id'] for c in det.get('constraints', [])]
    if len(set(cids)) != len(cids):
        add('error', 'CONSTRAINT_DUP', 'duplicate constraint ids')
    pn = {p['name'] for p in det.get('params', [])}
    for p in det.get('params', []):
        if p['name'] not in names:
            add('error', 'PARAM_ORPHAN', f"param {p['name']} is not a var")
    used = set()
    for e in [v['expr'] for v in det.get('vars', [])] + [c['expr'] for c in det.get('constraints', [])] + [e for o in det.get('ops', []) for _, e in op_exprs(o)]:
        used |= set(DC.idents(e))
    for n in names:
        if n not in used and n not in pn:
            add('warning', 'VAR_UNUSED', f'{n} is never used')
    if not det.get('constraints'):
        add('warning', 'NO_CONSTRAINTS', 'no declared constraints: nothing prevents an invalid geometry')
    for v in det.get('vars', []):
        # a numeric literal that looks like a design dimension in a definition that has a diameter var
        try:
            float(v['expr'])
            if 'd' in names and v['name'] not in ('d', 't', 'rows', 'cols', 'a', 'gap', 'grade_fub') and v['name'] not in pn:
                add('info', 'MAGIC_NUMBER', f"{v['name']}={v['expr']} is a literal: if it depends on d/t it must be a formula")
        except ValueError:
            pass
    return iss


def has_errors(iss):
    return any(i['severity'] == 'error' for i in iss)


# ----------------------------------------------------------------------------------------------- solve
def _num(x, what):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x):
        raise ValueError(f'{what}: non-finite result')
    return float(x)


def _bad_number(x):
    return isinstance(x, bool) or x is None or not isinstance(x, (int, float)) or not math.isfinite(x)


def check_inputs(det, scope, overrides=None, locked=None):
    """Input validation: finite numbers only, scope sane, overrides inside the declared param range/options, locked names exist."""
    iss = []
    add = lambda c, m: iss.append({'severity': 'error', 'code': c, 'message': m})
    if not isinstance(scope, dict):
        return [{'severity': 'error', 'code': 'SCOPE', 'message': 'scope must be a dict of numbers'}]
    for k, v in scope.items():
        if _bad_number(v):
            add('SCOPE_VALUE', f'scope[{k}]={v!r} is not a finite number')
        elif k != 'ang' and v < 0:
            add('SCOPE_VALUE', f'scope[{k}]={v} is negative')
    if 'ang' in scope and not _bad_number(scope['ang']) and not 0 < scope['ang'] < 180:
        add('SCOPE_ANGLE', f"ang={scope['ang']} must be in (0,180) deg")
    P = {p['name']: p for p in det.get('params', [])}
    names = {v['name'] for v in det.get('vars', [])}
    for src, d in (('override', overrides or {}), ('locked', locked or {})):
        for k, v in d.items():
            if src == 'locked' and k not in names:
                add('LOCKED_UNKNOWN', f'locked variable {k!r} does not exist')
                continue
            if _bad_number(v):
                add('OVERRIDE_VALUE', f'{src} {k}={v!r} is not a finite number')
                continue
            p = P.get(k)
            if p is None:
                continue
            if 'options' in p and v not in p['options']:
                add('OVERRIDE_RANGE', f"{src} {k}={v} is not one of {p['options']}")
            if 'min' in p and v < p['min'] - 1e-9 or 'max' in p and v > p['max'] + 1e-9:
                add('OVERRIDE_RANGE', f"{src} {k}={v} outside [{p.get('min')}, {p.get('max')}]")
    return iss


INTEGER_NAMES = {'rows', 'cols', 'n', 'nb', 'nw', 'rw', 'nc', 'count', 'bolts'}


def _integer_issues(det, vals):
    """A number of bolts / rows / columns is a whole number: 2.7 is a defect of the INPUT, never rounded silently."""
    out = []
    pmap = {p['name']: p for p in det.get('params', [])}
    for k, v in vals.items():
        p = pmap.get(k, {})
        is_int = k in INTEGER_NAMES or (isinstance(p.get('step'), int) and p.get('step') == 1 and isinstance(p.get('min', 0.5), int)) or (p.get('options') and all(isinstance(o, int) for o in p['options']))
        if is_int and isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and abs(v - round(v)) > 1e-9:
            out.append({'severity': 'error', 'code': 'NOT_INTEGER', 'message': f'{k}={v} must be a whole number (count / discrete option)'})
    return out


def solve(det, scope, overrides=None, locked=None) -> dict:
    """Close the dependency graph, evaluate ops to numbers, evaluate constraints.
    overrides: {param_name: value} replaces that var's formula (a param value beats its default formula).
    locked: {var_name: value} pins ANY variable to a value (a locked variable is never recomputed; repair() never changes it)."""
    iss = validate(det)
    iss += check_inputs(det, scope, overrides, locked)
    if has_errors(iss):
        return {'status': 'BLOCKED', 'issues': iss}
    overrides = {**(overrides or {}), **(locked or {})}
    pn = {p['name'] for p in det.get('params', [])} | set(locked or {})
    iss += _integer_issues(det, overrides)
    if has_errors(iss):
        return {'status': 'BLOCKED', 'issues': iss}
    bad = [k for k in overrides if k not in pn]
    if bad:
        return {'status': 'BLOCKED', 'issues': iss + [{'severity': 'error', 'code': 'OVERRIDE', 'message': f'not a param: {bad}'}]}
    vals = dict(scope)
    order = DC.order_of({'vars': det['vars']})[0]
    try:
        for n in order:
            v = next(x for x in det['vars'] if x['name'] == n)
            vals[n] = _num(overrides[n], n) if n in overrides else _num(DC.ev(v['expr'], vals), n)
    except (KeyError, ValueError, ZeroDivisionError, ArithmeticError, SyntaxError) as ex:
        return {'status': 'BLOCKED', 'issues': iss + [{'severity': 'error', 'code': 'EVAL', 'message': f'var evaluation: {type(ex).__name__}: {ex}'}]}
    m = {'plates': {}, 'holes': {}, 'bolts': {}, 'welds': [], 'cuts': [], 'notches': []}
    try:
        for o in det['ops']:
            ev = lambda f, d=None: _num(DC.ev(o[f], vals), f'{o["id"]}.{f}') if f in o else d
            if o['k'] == 'plate':
                p = {'id': o['id'], 'w': ev('w'), 'h': ev('h'), 't': ev('t'), 'role': o.get('role', 'connection'),
                     'ref': {'on': o.get('ref', {}).get('on'), 'face': o.get('ref', {}).get('face'),
                             'along': _num(DC.ev(o['ref']['along'], vals), 'ref.along') if 'along' in o.get('ref', {}) else 0.0,
                             'across': _num(DC.ev(o['ref']['across'], vals), 'ref.across') if 'across' in o.get('ref', {}) else 0.0}}
                if min(p['w'], p['h'], p['t']) <= 0:
                    raise ValueError(f"plate {o['id']}: non-positive dimension {p['w']}x{p['h']}x{p['t']}")
                m['plates'][o['id']] = p
                for x in ('w', 'h', 't'):
                    vals[f"{o['id']}_{x}"] = p[x]
            elif o['k'] == 'holes':
                if 'points' in o:
                    pts = [(_num(DC.ev(q['u'], vals), 'u'), _num(DC.ev(q['v'], vals), 'v')) for q in o['points']]
                    rows = cols = None
                else:
                    rows_f, cols_f = ev('rows'), ev('cols')
                    if abs(rows_f - round(rows_f)) > 1e-9 or abs(cols_f - round(cols_f)) > 1e-9:
                        raise ValueError(f"{o['id']}: rows/cols must be whole numbers of bolts (got rows={rows_f:g}, cols={cols_f:g})")
                    rows, cols = int(round(rows_f)), int(round(cols_f))
                    if rows < 1 or cols < 1 or rows > 50 or cols > 50:
                        raise ValueError(f"{o['id']}: rows/cols out of range")
                    u0, v0, px, py = ev('u0'), ev('v0'), ev('px'), ev('py')
                    pts = [(u0 + i * px, v0 + j * py) for j in range(rows) for i in range(cols)]
                m['holes'][o['id']] = {'id': o['id'], 'on': o['on'], 'points': pts, 'd0': ev('d0'), 'rows': rows, 'cols': cols,
                                       'slot': o.get('slot'), 'load_dir': o.get('load_dir', 'v')}
            elif o['k'] == 'bolts':
                hl = m['holes'][o['holes']]
                d = ev('d')
                plate = m['plates'][hl['on']]
                m['bolts'][o['id']] = {'id': o['id'], 'holes': o['holes'], 'd': d, 'grade': o.get('grade', '8.8'), 'site': bool(o.get('site', True)),
                                       'preload': bool(o.get('preload', False)), 'n': len(hl['points']), 'on': hl['on'], 'plate_t': plate['t'],
                                       'through': list(o.get('through', [])), 'role': o.get('role', 'bolt'), 'planes': int(o.get('planes', 1))}
            elif o['k'] == 'weld':
                pl = m['plates'][o['part']]
                a = ev('a')
                sides = int(round(ev('sides', 2)))
                segs = []
                if 'seams' in o:       # explicit seams (e.g. around a member profile): {name, L, a?, count?}
                    for sm in o['seams']:
                        segs.append({'edge': sm['name'], 'L': _num(DC.ev(sm['L'], vals), 'seam.L'), 'a': _num(DC.ev(sm['a'], vals), 'seam.a') if 'a' in sm else a,
                                     'count': int(sm.get('count', 1)), 't_other': _num(DC.ev(sm['t'], vals), 'seam.t') if 't' in sm else None})
                else:
                    for e in o.get('edges', ['left']):
                        if e not in ('left', 'right', 'top', 'bottom'):
                            raise ValueError(f"{o['id']}: unknown weld edge {e}")
                        segs.append({'edge': e, 'L': pl['h'] if e in ('left', 'right') else pl['w'], 'a': a, 'count': sides})
                m['welds'].append({'id': o['id'], 'part': o['part'], 'to': o.get('to', 'host'), 'a': a, 'sides': sides, 'type': o.get('type', 'fillet'),
                                   'seams': segs, 'site': bool(o.get('site', False))})
            elif o['k'] == 'cope':
                m['cuts'].append({'id': o['id'], 'member': o.get('member', 'member'), 'end': o.get('end', 'start'), 'depth_top': ev('depth_top', 0.0),
                                  'depth_bot': ev('depth_bot', 0.0), 'length': ev('length'), 'radius': ev('radius', 0.0)})
            elif o['k'] == 'notch':
                m['notches'].append({'id': o['id'], 'part': o['part'], 'u': ev('u'), 'v': ev('v'), 'w': ev('w'), 'h': ev('h'), 'r': ev('r', 0.0)})
    except (KeyError, ValueError, ZeroDivisionError, ArithmeticError, SyntaxError) as ex:
        return {'status': 'BLOCKED', 'values': vals, 'issues': iss + [{'severity': 'error', 'code': 'BUILD', 'message': f'{type(ex).__name__}: {ex}'}]}
    cons = []
    for c in det.get('constraints', []):
        try:
            ok = bool(DC.ev(c['expr'], vals))
            err = None
        except (KeyError, ValueError, ZeroDivisionError, ArithmeticError) as ex:
            ok, err = False, f'{type(ex).__name__}: {ex}'
        cons.append({'id': c['id'], 'label': c.get('label', ''), 'severity': c['severity'], 'ok': ok, 'message': c.get('message', ''),
                     'ref': c.get('ref', ''), 'eval_error': err})
    failed = [c for c in cons if not c['ok']]
    status = 'VIOLATED' if any(c['severity'] == 'error' for c in failed) else ('WARNINGS' if any(c['severity'] == 'warning' for c in failed) else 'CONSISTENT')
    return {'status': status, 'values': vals, 'model': m, 'constraints': cons, 'issues': iss,
            'scope_note': 'CONSISTENT = declared constraints hold; NOT a structural approval and NOT a 3D collision check'}


# ----------------------------------------------------------------------------------------------- conflicts
def _feasibility_grid(det, scope, ranges, severities):
    names = list(ranges)
    pts = []
    for combo in itertools.product(*[ranges[n] for n in names]):
        ov = dict(zip(names, combo))
        r = solve(det, scope, ov)
        if r['status'] == 'BLOCKED':
            pts.append((ov, None))
        else:
            pts.append((ov, {c['id']: c['ok'] for c in r['constraints'] if c['severity'] in severities}))
    return pts


def find_conflicts(det, scope, ranges, severities=('error',)) -> dict:
    """Search the declared parameter ranges (dict name -> list of values) for a point satisfying every
    constraint of the given severities. If none exists, return a MINIMAL unsatisfiable subset of constraints
    (deletion filter), i.e. the smallest set of rules that cannot be satisfied together on this grid.
    Scope: exhaustive over the supplied grid only - it proves infeasibility on the grid, not in the continuum."""
    pts = [(ov, t) for ov, t in _feasibility_grid(det, scope, ranges, severities)]
    valid = [(ov, t) for ov, t in pts if t is not None]
    if not valid:
        return {'status': 'BLOCKED', 'reason': 'definition does not solve for any grid point', 'points': len(pts)}
    ids = list(valid[0][1])
    feas = [ov for ov, t in valid if all(t.values())]
    out = {'points': len(pts), 'feasible_points': len(feas), 'feasible': feas[:20], 'scope': 'grid-exhaustive'}
    if feas:
        out['status'] = 'FEASIBLE'
        return out
    unsat = lambda S: not any(all(t[i] for i in S) for _, t in valid)
    S = list(ids)
    for i in list(S):
        T = [x for x in S if x != i]
        if unsat(T):
            S = T
    out['status'] = 'CONFLICT'
    out['conflict_set'] = S
    out['explanation'] = [next(c.get('label') or c['id'] for c in det['constraints'] if c['id'] == i) for i in S]
    out['single_fixes'] = [{'drop': i, 'feasible_points_after': sum(1 for _, t in valid if all(v for k, v in t.items() if k != i))} for i in S]
    return out


def feasible_window(det, scope, name, values, base=None, severities=('error',)) -> dict:
    """Which values of one param keep all constraints of the given severities satisfied (others at base)."""
    base = base or {}
    ok, bad = [], []
    for v in values:
        r = solve(det, scope, {**base, name: v})
        if r['status'] == 'BLOCKED':
            bad.append(v)
        elif all(c['ok'] for c in r['constraints'] if c['severity'] in severities):
            ok.append(v)
        else:
            bad.append(v)
    return {'param': name, 'ok': ok, 'violating': bad, 'min_ok': min(ok) if ok else None, 'max_ok': max(ok) if ok else None}


# ----------------------------------------------------------------------------------------------- revision
def _flat(model):
    f = {}
    for pid, p in model['plates'].items():
        f[f'plate.{pid}'] = (round(p['w'], 3), round(p['h'], 3), round(p['t'], 3))
    for hid, h in model['holes'].items():
        f[f'holes.{hid}'] = (len(h['points']), round(h['d0'], 3), tuple((round(u, 2), round(v, 2)) for u, v in h['points']))
    for bid, b in model['bolts'].items():
        f[f'bolts.{bid}'] = (b['n'], b['d'], b['grade'])
    for w in model['welds']:
        f[f'weld.{w["id"]}'] = (round(w['a'], 3), tuple((s['edge'], round(s['L'], 2)) for s in w['seams']))
    return f


def revise(det, scope_old, scope_new, overrides=None) -> dict:
    """Re-solve the same definition for a changed profile/angle/parameter and report exactly what changed:
    var values, features (plates, hole patterns, bolts, welds), constraints newly failing or newly satisfied."""
    a, b = solve(det, scope_old, overrides), solve(det, scope_new, overrides)
    if a['status'] == 'BLOCKED' or b['status'] == 'BLOCKED':
        return {'status': 'BLOCKED', 'old': a['status'], 'new': b['status'], 'issues': (a if a['status'] == 'BLOCKED' else b).get('issues')}
    vch = {k: (a['values'][k], b['values'][k]) for k in a['values'] if k in b['values'] and abs(a['values'][k] - b['values'][k]) > 1e-9 and k not in scope_old}
    fa, fb = _flat(a['model']), _flat(b['model'])
    fch = {k: (fa.get(k), fb.get(k)) for k in set(fa) | set(fb) if fa.get(k) != fb.get(k)}
    ca = {c['id']: c['ok'] for c in a['constraints']}
    cb = {c['id']: c['ok'] for c in b['constraints']}
    return {'status': 'REVISED', 'old_status': a['status'], 'new_status': b['status'], 'var_changes': vch, 'feature_changes': fch,
            'newly_violated': sorted(i for i in cb if ca.get(i) and not cb[i]), 'newly_satisfied': sorted(i for i in cb if not ca.get(i, True) and cb[i]),
            'unchanged_features': sorted(set(fa) & set(fb) - set(fch))}


def suggest_fixes(det, scope, params_ranges, overrides=None) -> list:
    """For a violated definition: single-parameter changes (from the given ranges) that remove all error violations."""
    out = []
    for n, vals in params_ranges.items():
        w = feasible_window(det, scope, n, vals, base={k: v for k, v in (overrides or {}).items() if k != n})
        if w['ok']:
            out.append({'param': n, 'try_values': w['ok'][:8]})
    return out


# ----------------------------------------------------------------------------------------------- independent review
def review(det, res, scope, member=None, host=None) -> dict:
    """Independent re-derivation from the RESOLVED GEOMETRY (not from the declared constraints).
    Finds defects the author's constraints miss and disagreements between declared constraints and geometry.
    Returns findings [{severity, code, where, message}] and the list of what was NOT examined."""
    if res.get('status') == 'BLOCKED':
        return {'status': 'BLOCKED', 'findings': [], 'not_examined': ['definition did not solve']}
    m, F = res['model'], []
    add = lambda sev, code, where, msg: F.append({'severity': sev, 'code': code, 'where': where, 'message': msg})
    declared = {c['id']: c['ok'] for c in res['constraints'] if c['severity'] == 'error'}
    used = set()
    for e in [v['expr'] for v in det.get('vars', [])] + [c['expr'] for c in det.get('constraints', [])] + [e for o in det.get('ops', []) for _, e in op_exprs(o)]:
        used |= set(DC.idents(e))
    if abs(scope.get('ang', 90.0) - 90.0) > 1e-6 and 'ang' not in used:
        add('error', 'ANGLE_IGNORED', '-', f"the angle is {scope['ang']:g} deg but no variable, constraint or operation of the definition uses it: the geometry would silently stay square")
    F += GM.check_refs(det, scope, member, host)
    F += GM.post_op(det, res, scope)
    d_of = {}
    for bid, b in m['bolts'].items():
        d_of[b['holes']] = b
        for th in b.get('through', []):
            d_of[th] = b
    for hid, h in m['holes'].items():
        pl = m['plates'][h['on']]
        b = d_of.get(hid)
        if b is None:
            add('warning', 'HOLES_NO_BOLTS', hid, 'holes without a bolt op (open/slot holes?)')
            continue
        d, d0 = b['d'], h['d0']
        if int(d) not in SD.BOLTS:
            add('error', 'BOLT_SIZE', b['id'], f'd={d} is not a standard bolt size')
            continue
        clr = SD.hole_diameter(int(d)) - d
        if b.get('role') == 'anchor':
            if d0 < d:
                add('error', 'ANCHOR_HOLE', hid, f'anchor hole d0={d0:g} smaller than the anchor d={d:g}')
        elif abs((d0 - d) - clr) > 1e-9 and not h.get('slot'):
            add('error' if d0 - d < clr - 1e-9 else 'warning', 'HOLE_CLEARANCE', hid,
                f'd0-d={d0 - d:g} but EN 1090-2 Table 11 normal clearance for M{int(d)} is {clr:g}')
        pts = h['points']
        if len(set((round(u, 3), round(v, 3)) for u, v in pts)) != len(pts):
            add('error', 'HOLE_DUP', hid, 'duplicate hole positions')
        poly = G.rect_plate(pl['w'], pl['h'])
        v = G.validate_plate(poly, [(u, vv, d0) for u, vv in pts], e_min=1.2 * d0)
        for i in v.get('issues', []):
            add('error', 'PLATE_GEOMETRY', hid, str(i))
        # spacing from actual coordinates, mapped to load direction
        ld = h['load_dir']
        if ld == 'any':      # inclined / irregular pattern: true edge and pairwise distances, no axis mapping
            dmin = min([math.dist(x, y) for i, x in enumerate(pts) for y in pts[i + 1:]], default=None)
            emin = min(min(u, pl['w'] - u, vv, pl['h'] - vv) for u, vv in pts)
            if emin < 1.2 * d0 - 1e-9:
                add('error', 'SPACING_EDGE_ANY', hid, f'min edge distance {emin:.1f} < 1.2 d0 = {1.2 * d0:.1f} (EN 1993-1-8 Table 3.3)')
            if dmin is not None and dmin < 2.2 * d0 - 1e-9:
                add('error', 'SPACING_ANY', hid, f'min hole spacing {dmin:.1f} < 2.2 d0 = {2.2 * d0:.1f} (Table 3.3 p1, the least strict direction)')
            elif dmin is not None and dmin < 2.4 * d0 - 1e-9:
                add('warning', 'SPACING_ANY_TRANSVERSE', hid, f'min hole spacing {dmin:.1f} < 2.4 d0: valid only if every close pair is along the load direction')
            add('info', 'SPACING_ACTUAL', hid, f'recomputed min edge {emin:.1f}, min spacing {dmin} (pattern not axis-aligned)')
            continue
        along = (lambda p: p[1]) if ld == 'v' else (lambda p: p[0])
        across = (lambda p: p[0]) if ld == 'v' else (lambda p: p[1])
        L_along, L_across = (pl['h'], pl['w']) if ld == 'v' else (pl['w'], pl['h'])
        e1 = min(min(along(p) for p in pts), L_along - max(along(p) for p in pts))
        e2 = min(min(across(p) for p in pts), L_across - max(across(p) for p in pts))
        ua = sorted({round(along(p), 3) for p in pts})
        uc = sorted({round(across(p), 3) for p in pts})
        p1 = min([b2 - a for a, b2 in zip(ua, ua[1:])], default=None)
        p2 = min([b2 - a for a, b2 in zip(uc, uc[1:])], default=None)
        tmin = min(pl['t'], b['plate_t'])
        chk = C.check_spacing(int(d), tmin, e1=e1, e2=e2, p1=p1, p2=p2, exposed=False, d0=d0)
        for k, r in chk['checks'].items():
            if r['status'] == 'FAIL':
                below = r['value'] < r['min'] - 1e-9     # minimum distances are mandatory; maxima only matter for compression/exposed (Table 3.3 notes 1-2)
                add('error' if below else 'warning', 'SPACING_' + k.upper() + ('' if below else '_MAX'), hid,
                    f"{k}={r['value']:.1f} outside [{r['min']}, {r['max']}] (EN 1993-1-8 Table 3.3, recomputed from hole coordinates)"
                    + ('' if below else '; maximum applies to compression members or exposed steel only'))
        add('info', 'SPACING_ACTUAL', hid, f'recomputed e1={e1:.1f} e2={e2:.1f} p1={p1} p2={p2} (load direction {ld})')
        # warn when e1 or p over the exposure limit, informative only
        if e1 > 4 * tmin + 40 or e2 > 4 * tmin + 40:
            add('info', 'EDGE_EXPOSURE', hid, 'edge distance > 4t+40: only relevant for exposed/painted-less or compression members')
        if not det.get('constraints'):
            continue
    for w in m['welds']:
        pl = m['plates'][w['part']]
        for sm in w['seams']:
            a_ = sm.get('a', w['a'])
            t_other = min(pl['t'], sm['t_other']) if sm.get('t_other') else pl['t']
            if a_ < 3:
                add('error', 'WELD_A_MIN', w['id'], f"{sm['edge']}: throat a={a_:g} < 3 mm (EN 1993-1-8 4.5.2)")
            if a_ > 0.7 * t_other + 1e-9:
                add('warning', 'WELD_A_MAX', w['id'], f"{sm['edge']}: a={a_:g} > 0.7 t={0.7 * t_other:.1f} (practice limit)")
            Leff = sm['L'] - 2 * a_
            if Leff < max(30, 6 * a_) - 1e-9:
                add('error', 'WELD_SHORT', w['id'], f"{sm['edge']} seam L={sm['L']:g} (Leff {Leff:g}) < max(30, 6a) (EN 1993-1-8 4.5.1)")
    for pid, pl in m['plates'].items():
        for n in m['notches']:
            if n['part'] == pid and (n['u'] < 0 or n['v'] < 0 or n['u'] + n['w'] > pl['w'] + 1e-9 or n['v'] + n['h'] > pl['h'] + 1e-9):
                add('error', 'NOTCH_OUTSIDE', n['id'], 'notch not inside plate outline')
    # access: bolt axis must be >= socket clearance from member/host flanges when the plate is in a web plane
    acc = access_check(m, scope)
    F += acc
    for c in m['cuts']:
        if c['depth_top'] + c['depth_bot'] >= scope.get('mh', 1e9) - 1e-9:
            add('error', 'COPE_TOO_DEEP', c['id'], 'cope leaves no web')
        if c['depth_top'] > 0 and c['radius'] <= 0:
            add('warning', 'COPE_SHARP', c['id'], 'sharp internal corner in a cope: fatigue/crack initiator, use a radius')
    declared_ok_but_bad = [f for f in F if f['severity'] == 'error' and all(declared.values())]
    if declared_ok_but_bad:
        add('error', 'DECLARED_PASS_INDEPENDENT_FAIL', '-', f'{len(declared_ok_but_bad)} defect(s) found by recomputation although every declared constraint passes: the declared constraints are incomplete')
    return {'status': 'DEFECTS' if any(f['severity'] == 'error' for f in F) else ('WARNINGS' if any(f['severity'] == 'warning' for f in F) else 'NO_DEFECT_FOUND'),
            'findings': F,
            'not_examined': ['strength / resistance (use ec3_checks, joints)', 'true 3D collision (member solids, fillets, welds)', 'weld access angles and sequence',
                             'tolerances and fit-up', 'bolt length/thread position', 'fabrication/galvanising details', 'load path and stiffness']}


def access_check(model, scope) -> list:
    """Wrench access (preliminary rule of thumb from steel_data.wrench_clearance): for plates lying in a web plane of a
    supported/supporting I-section, a bolt axis must keep >= min_axis_to_wall from the inner face of a flange that
    protrudes on the head side. Plate-local v is measured from the plate bottom; ref.along = height of the plate
    CENTRE above the member/host web centre line (0 = centred). Flange inner faces sit at +-(clear depth)/2."""
    F = []
    for bid, b in model['bolts'].items():
        h = model['holes'][b['holes']]
        pl = model['plates'][h['on']]
        on, face = pl['ref'].get('on'), pl['ref'].get('face')
        if face != 'web' or int(b['d']) not in SD.BOLTS:
            continue
        pre = 'h' if on == 'host' else 'm'
        if pre + 'h' not in scope or pre + 'tf' not in scope:
            continue
        clear = scope[pre + 'h'] - 2 * scope[pre + 'tf']
        need = SD.wrench_clearance(int(b['d']), hv=b['preload'])['min_axis_to_wall']
        centre = pl['ref']['along']
        for (u, v) in h['points']:
            vc = v - pl['h'] / 2 + centre
            gap = clear / 2 - abs(vc)
            if gap < -1e-9:
                F.append({'severity': 'error', 'code': 'BOLT_OUTSIDE_WEB', 'where': bid, 'message': f'bolt at v={v:.0f} lies beyond the flange inner face'})
            elif gap < need - 1e-9:
                F.append({'severity': 'warning', 'code': 'WRENCH_ACCESS', 'where': bid,
                          'message': f'bolt axis {gap:.1f} mm from flange inner face < preliminary socket clearance {need} mm (M{int(b["d"])})'})
    return F


# ----------------------------------------------------------------------------------------------- export
def export_spec(det, res, scope, assumptions=None) -> dict:
    """Engine-neutral realisation spec. Every dimension is a resolved number; frames are symbolic (member/host face,
    offsets along/across) and must be mapped to the target software's datum by the implementer."""
    if res['status'] == 'BLOCKED':
        raise ValueError('cannot export a blocked definition')
    m = res['model']
    parts = [{'id': p['id'], 'type': 'plate', 'role': p['role'], 'size': {'w': p['w'], 'h': p['h'], 't': p['t']}, 'frame': p['ref'],
              'local_axes': 'u along w, v along h, origin lower-left corner, +z plate normal (right-handed)'} for p in m['plates'].values()]
    holes = [{'id': h['id'], 'plate': h['on'], 'd0': h['d0'], 'slot': h['slot'], 'positions_uv': [list(map(lambda x: round(x, 4), q)) for q in h['points']]} for h in m['holes'].values()]
    bolts = []
    for b in m['bolts'].values():
        pl = m['plates'][b['on']]
        grip = pl['t'] + (scope.get('mtw') or scope.get('htw') or scope.get('mt') or 0)
        bolts.append({'id': b['id'], 'holes': b['holes'], 'd': b['d'], 'grade': b['grade'], 'site': b['site'], 'preloaded': b['preload'], 'count': b['n'],
                      'grip_estimate': grip, 'length_estimate': SD.bolt_length(int(b['d']), grip, washers=2)['stock_length'],
                      'note': 'grip uses plate + web/wall thickness of the first connected member: verify with the real ply stack'})
    return {'schema': SPEC_SCHEMA, 'units': {'length': 'mm', 'angle': 'deg'}, 'connector': {'id': det.get('id'), 'name': det.get('name')},
            'inputs': {k: scope[k] for k in sorted(scope)}, 'parameters': {k: res['values'][k] for k in [p['name'] for p in det.get('params', [])]},
            'parts': parts, 'holes': holes, 'bolts': bolts, 'welds': m['welds'], 'cuts': m['cuts'], 'notches': m['notches'],
            'constraints': res['constraints'], 'status': res['status'],
            'assumptions': assumptions or [], 'not_checked': ['strength', '3D collision', 'fit-up tolerances', 'weld access/sequence'],
            'approval': 'preliminary - requires engineer review'}


# ----------------------------------------------------------------------------------------------- families (generators)
V = lambda n, e, note='': {'name': n, 'expr': str(e), 'note': note}
D0 = 'd+if(d<=14,1,if(d<=24,2,3))'   # EN 1090-2 Table 11 normal holes: <=M14:+1, M16-M24:+2, M27+:+3 (v3/TS used +2 for all >14: wrong for M27+)


def _con(i, label, expr, sev='error', ref='', msg=''):
    return {'id': i, 'label': label, 'expr': expr, 'severity': sev, 'ref': ref, 'message': msg or label}


def family_fin_plate(d=20, rows=3, t=None, a=None, grade='8.8', gap=10):
    """Fin plate welded to the host face, bolted to the member web (single bolt column). Neutral CDL."""
    t = t if t is not None else max(8, round(d / 2))
    a = a if a is not None else max(4, min(math.floor(0.7 * t), 8))
    return {'schema': SCHEMA, 'id': f'fin-M{d}-{rows}r', 'name': f'fin plate M{d} x{rows}', 'family': 'fin_plate',
            'vars': [V('d', d), V('d0', D0), V('t', t), V('rows', rows), V('gap', gap), V('a', a), V('gapx', '(gap-min(-(t+mtw/2-mb/2)*cos(ang),-(t+mtw/2+mb/2)*cos(ang)))/sin(ang)-max(0,t*cos(ang)/sin(ang))', 'beam start along its axis from the fin edge so the PERPENDICULAR clearance of every flange tip to the host web face = gap (skew-aware; =gap when square)'),
                     V('py', 'r5(2.5*d0)', 'p1 >= 2.2 d0'), V('e1', 'r5(1.5*d0)'), V('e2', 'r5(1.5*d0)'), V('eb', 'r5(1.5*d0)', 'end distance in member web'),
                     V('h', '(rows-1)*py+2*e1'), V('u0', 'gapx+eb'), V('w', 'u0+e2')],
            'params': [{'name': 'd', 'options': [12, 16, 20, 22, 24, 27, 30]}, {'name': 'rows', 'min': 2, 'max': 8, 'step': 1}, {'name': 't', 'min': 6, 'max': 25, 'step': 1}, {'name': 'a', 'min': 3, 'max': 12, 'step': 1}],
            'ops': [{'k': 'plate', 'id': 'P1', 'w': 'w', 'h': 'h', 't': 't', 'role': 'fin', 'ref': {'on': 'host', 'face': 'web', 'along': '0', 'across': '0'}},
                    {'k': 'holes', 'id': 'H1', 'on': 'P1', 'rows': 'rows', 'cols': '1', 'u0': 'u0', 'v0': 'e1', 'px': '0', 'py': 'py', 'd0': 'd0', 'load_dir': 'v'},
                    {'k': 'bolts', 'id': 'B1', 'holes': 'H1', 'd': 'd', 'grade': grade, 'site': True},
                    {'k': 'weld', 'id': 'W1', 'part': 'P1', 'to': 'host', 'edges': ['left'], 'sides': 2, 'a': 'a'}],
            'constraints': [
                _con('K1', 'p1 >= 2.2 d0', 'py >= 2.2*d0', ref='EN 1993-1-8 Table 3.3'),
                _con('K2', 'e1 >= 1.2 d0 (plate edge along the force)', '(P1_h-(rows-1)*py)/2 >= 1.2*d0', ref='Table 3.3'),
                _con('K3', 'e2 >= 1.2 d0 (free edge)', '(P1_w-u0) >= 1.2*d0', ref='Table 3.3'),
                _con('K4', 'hole clearance = EN 1090-2 Table 11', 'd0-d == if(d<=14,1,if(d<=24,2,3))', ref='EN 1090-2 Table 11'),
                _con('K5', 'plate height within beam straight web', 'P1_h <= md', 'error', 'geometry', 'fin taller than the beam straight web'),
                _con('K6', 'plate height >= 0.6 beam depth (practice)', 'P1_h >= 0.6*mh', 'warning', 'SCI P358 5.3 (practice)'),
                _con('K7', '3 <= a <= 0.7 t', '(a >= 3)*(a <= 0.7*t)', 'warning', 'EN 1993-1-8 4.5.2 / practice'),
                _con('K8', 'ductile fin: t <= d/2 + 2 (practice)', 't <= d/2+2', 'warning', 'practice, not from the standard'),
                _con('K11', 'plate height within host web between flanges (fin on a web)', 'P1_h <= hh-2*htf-2*hr', 'error', 'geometry', 'fin taller than the supporting web clear depth'),
                _con('K10', 'fusion faces 60..120 deg (fillet welds)', '(ang >= 60)*(ang <= 120)', 'error', 'EN 1993-1-8 4.3.2.1(1)'),
                _con('K9', 'edge e1 <= 4t+40 (exposed/compression only)', '(P1_h-(rows-1)*py)/2 <= 4*t+40', 'info', 'Table 3.3')]}


def family_end_plate(d=20, extended=True, tp=None, aw=None, af=None, grade='8.8', moment_side='top', mirror=False):
    """Bolted end plate welded to the member end (flush or extended on the tension side, optional mirror to give an
    extension on both flanges). Bolt pattern: two columns (gauge g) x explicit rows relative to the member flanges.
    Coordinates: plate local v from the lower edge; the member occupies v in [xb, xb+mh] (xb = lower extension)."""
    tp = tp if tp is not None else d
    top_pts = [{'u': 'e2p', 'v': 'xb+mh+pf'}, {'u': 'e2p+g', 'v': 'xb+mh+pf'}] if extended else []
    pts = top_pts + [{'u': 'e2p', 'v': 'xb+mh-mtf-pfi'}, {'u': 'e2p+g', 'v': 'xb+mh-mtf-pfi'},
                     {'u': 'e2p', 'v': 'xb+mtf+pfi'}, {'u': 'e2p+g', 'v': 'xb+mtf+pfi'}]
    if mirror and extended:
        pts += [{'u': 'e2p', 'v': 'xb-pf'}, {'u': 'e2p+g', 'v': 'xb-pf'}]
    top_ext = 'pf+e1o' if extended else 'ef'
    return {'schema': SCHEMA, 'id': f'endplate-{"ext" if extended else "flush"}-M{d}', 'name': f'{"extended" if extended else "flush"} end plate M{d}', 'family': 'end_plate',
            'vars': [V('d', d), V('d0', D0), V('t', tp), V('aw', aw if aw is not None else 'min(6,floor(0.7*mtw))', 'web weld throat <= 0.7 mtw'), V('af', af if af is not None else 'min(8,floor(0.7*mtf))', 'flange weld throat <= 0.7 mtf'),
                     V('dwash', 'if(d<=12,24,if(d<=16,30,if(d<=20,37,if(d<=22,39,if(d<=24,44,if(d<=27,50,56))))))', 'washer OD ISO 7089 (steel_data.BOLTS.dw_out)'),
                     V('pf', 'r5(af*1.4143+dwash/2+2)', 'bolt row outside flange: washer clear of the flange weld toe'),
                     V('pfi', 'r5(af*1.4143+dwash/2+2)', 'bolt row inside flange: washer clear of the flange weld'),
                     V('e1o', 'r5(1.2*d0+1)', 'edge distance of the outer row'), V('ef', '20', 'flush: plate beyond flange face'),
                     V('xo', 'pf+e1o'), V('xb', 'xo' if (mirror and extended) else 'ef'),
                     V('e2p', 'r5(1.5*d0)'), V('gmin', 'max(2.4*d0, mtw+2*aw*1.4143+dwash+4)', 'gauge >= p2 min and washers clear of the web weld'),
                     V('g', 'r5(gmin)'), V('w', 'g+2*e2p'), V('h', 'xb+mh+%s' % top_ext)],
            'params': [{'name': 'd', 'options': [16, 20, 22, 24, 27, 30]}, {'name': 't', 'min': 10, 'max': 40, 'step': 2}, {'name': 'g', 'min': 50, 'max': 200, 'step': 5}, {'name': 'aw', 'min': 3, 'max': 12, 'step': 1}, {'name': 'af', 'min': 4, 'max': 14, 'step': 1}],
            'ops': [{'k': 'plate', 'id': 'P1', 'w': 'w', 'h': 'h', 't': 't', 'role': 'end plate', 'ref': {'on': 'member', 'face': 'end', 'along': '0', 'across': '0'}},
                    {'k': 'holes', 'id': 'H1', 'on': 'P1', 'points': pts, 'd0': 'd0', 'load_dir': 'v'},
                    {'k': 'bolts', 'id': 'B1', 'holes': 'H1', 'd': 'd', 'grade': grade, 'site': True, 'preload': False},
                    {'k': 'weld', 'id': 'WF', 'part': 'P1', 'to': 'member', 'a': 'af', 'seams': [
                        {'name': 'flange-outer', 'L': 'mb', 'a': 'af', 'count': 2, 't': 'mtf'}, {'name': 'flange-inner', 'L': '(mb-mtw)/2', 'a': 'af', 'count': 4, 't': 'mtf'},
                        {'name': 'web', 'L': 'mh-2*mtf-2*mr', 'a': 'aw', 'count': 2, 't': 'mtw'}]}],
            'constraints': [
                _con('E1', 'gauge g >= 2.4 d0', 'g >= 2.4*d0', ref='Table 3.3 p2'),
                _con('E2', 'plate edge (w-g)/2 >= 1.2 d0', 'e2p >= 1.2*d0', ref='Table 3.3 e2'),
                _con('E3', 'washers clear of the web weld', 'g/2 >= mtw/2+aw*1.4143+dwash/2+1', ref='detailing'),
                _con('E4', 'outer-row end distance e1 >= 1.2 d0', 'e1o >= 1.2*d0' if extended else '1', ref='Table 3.3 e1'),
                _con('E5', 'hole clearance = EN 1090-2', 'd0-d == if(d<=14,1,if(d<=24,2,3))', ref='EN 1090-2 Table 11'),
                _con('E6', 'rows across the flange: pitch >= 2.2 d0', '(pf+mtf+pfi) >= 2.2*d0' if extended else '(mh-2*mtf-2*pfi) >= 2.2*d0', ref='Table 3.3 p1'),
                _con('E7', 'plate width >= member flange width - 20', 'w >= mb-20', 'warning', 'practice'),
                _con('E8', 'plate thicker than 0.5 d (moment plate practice, not a code limit)', 't >= 0.5*d', 'warning', 'practice'),
                _con('E9', 'inner rows fit inside the beam depth', '(mh-2*mtf-2*pfi) > 0', 'error', 'geometry'),
                _con('E10', 'end plate detailed for a square connection (85..95 deg)', '(ang>=85)*(ang<=95)', 'error', 'definition limit')]}


FAMILIES = {'fin_plate': family_fin_plate, 'end_plate': family_end_plate}


# ----------------------------------------------------------------------------------------------- CLI
def _load(p):
    return json.load(open(p, encoding='utf-8'))


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == 'family':
        kw = {k: (json.loads(v)) for k, v in (x.split('=') for x in a[2:])}
        print(json.dumps(FAMILIES[a[1]](**kw), ensure_ascii=False, indent=1))
    elif len(a) >= 3 and a[0] in ('solve', 'review', 'export'):
        det = _load(a[1])
        kv = dict(x.split('=') for x in a[3:])
        sc = section_scope(a[2].split(',')[0], a[2].split(',')[1] if ',' in a[2] else None, float(kv.pop('ang', 90)))
        ov = {k: float(v) for k, v in kv.items()}
        r = solve(det, sc, ov)
        if a[0] == 'solve':
            print(json.dumps({k: r[k] for k in r if k != 'model'}, ensure_ascii=False, indent=1, default=str))
        elif a[0] == 'review':
            print(json.dumps(review(det, r, sc), ensure_ascii=False, indent=1))
        else:
            print(json.dumps(export_spec(det, r, sc), ensure_ascii=False, indent=1, default=str))
    else:
        print('usage: cdl.py family <fin_plate|end_plate> k=v ...\n       cdl.py solve|review|export def.json "IPE300,HEB200" [ang=90] [param=value ...]')
