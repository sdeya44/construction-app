#!/usr/bin/env python3
"""loadmatch.py - V4.1 load matching: every load the user gives must be matched to something the calculation consumes, and every action the
calculation needs must have been given. Nothing is converted, defaulted to 0 or ignored silently.

WHAT IS CHECKED (before any strength number is produced)
  * the load container is a dict; every key is either an element id of the placed connector, a declared action key of that connector
    (F, V, N, M, Fn, Fs ...) or one of the META keys grade / grades / bolt_grade (material choices, validated separately - they are not loads);
  * UNKNOWN id            : a key that matches nothing (typo 'D-2' for 'D2', renamed/removed element) -> UNKNOWN_LOAD_ID (with a 'did you mean');
  * MISSING load          : an element / action that needs a value and has none -> MISSING_LOAD. A value of 0 is only accepted when WRITTEN (explicit
                            zero, recorded in `explicit_zero`, and listed as 'not examined by declaration') - 0 is never substituted for a missing value;
  * values                : finite real numbers (no bool / None / str / NaN / Inf). A plain number is in N (forces) or N*mm (moments). A dict
                            {'value': v, 'unit': 'kN', 'direction': 'tension'|'compression'} is converted with a fixed unit table; an unknown unit or a
                            direction that contradicts the sign is refused (INVALID_UNIT / SIGN_CONFLICT);
  * traceability          : after the calculation each load is traced to the check ids that used it; a non-zero load that influenced no check is
                            LOAD_NOT_CONSUMED and blocks the engineering conclusion.
RESULT: matching never raises; it returns {'blocked': bool, 'issues': [...], 'loads': normalised, ...}. When blocked the engineering conclusion is
BLOCKED (strength status 'BLOCKED', engineering_status 'BLOCKED') with the reasons; the geometric result is unaffected and reported separately."""
from __future__ import annotations
import difflib, hashlib, json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import steel_data as SD

FORCE_UNITS = {'N': 1.0, 'kN': 1000.0}
MOMENT_UNITS = {'N*mm': 1.0, 'Nmm': 1.0, 'N.mm': 1.0, 'kN*m': 1.0e6, 'kNm': 1.0e6, 'N*m': 1.0e3, 'Nm': 1.0e3}
META_KEYS = ('grade', 'grades', 'bolt_grade')
DEFAULT_GRADE, DEFAULT_BOLT = 'S275', '8.8'
SMALL_FORCE_N = 500.0                      # below this a non-zero force is probably kN given as N
ELEMENT_MODE = {'node3d', 'free_node', 'diag_rhs_rhs', 'diag_knife_slot', 'b_bracing', 'node_multi'}
KEY_MODE = {'diag_rhs_heb': {'F': 'force'}, 'diag_two_hplates': {'F': 'force'}, 'sloped_beam_column': {'V': 'force', 'N': 'force', 'M': 'moment'},
            'ridge_unequal': {'V': 'force', 'N': 'force', 'M': 'moment'}, 'peta_on_sloped_beam': {'Fn': 'force', 'Fs': 'force'},
            'beam_continuation': {'M': 'moment', 'V': 'force', 'N': 'force'}}
PLATE_KEYS = {'V': 'force', 'H': 'force', 'M_bolt': 'moment', 'M_weld': 'moment'}      # strength.check_plate_connection


def _isnum(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _hint(key, valid):
    k = str(key)
    low = {str(v).lower().replace('-', '').replace('_', '').replace(' ', ''): v for v in valid}
    norm = k.lower().replace('-', '').replace('_', '').replace(' ', '')
    if norm in low:
        return low[norm]
    m = difflib.get_close_matches(k, [str(v) for v in valid], n=1, cutoff=0.5)
    return m[0] if m else None


def convert(key, raw, quantity='force'):
    """-> (value in N or N*mm or None, [issues]). Plain number = base unit; dict = {'value','unit','direction'}."""
    issues = []
    units = FORCE_UNITS if quantity == 'force' else MOMENT_UNITS
    if isinstance(raw, dict):
        extra = set(raw) - {'value', 'unit', 'direction'}
        if extra:
            issues.append(('LOAD_NOT_A_NUMBER', f"{key}: unknown field(s) {sorted(extra)} in the load dict (allowed: value, unit, direction)"))
            return None, issues
        v, unit, direction = raw.get('value'), raw.get('unit', 'N' if quantity == 'force' else 'N*mm'), raw.get('direction')
        if not _isnum(v):
            return None, [('LOAD_NOT_A_NUMBER', f"{key}: value {v!r} is not a finite number")]
        if unit not in units:
            return None, [('INVALID_UNIT', f"{key}: unit {unit!r} is not accepted for a {quantity} (accepted: {sorted(units)})")]
        val = float(v) * units[unit]
        if direction is not None:
            if direction not in ('tension', 'compression') or quantity != 'force':
                return None, [('INVALID_DIRECTION', f"{key}: direction {direction!r} must be 'tension' or 'compression' (forces only)")]
            if val < 0:
                return None, [('SIGN_CONFLICT', f"{key}: with a direction the value is a MAGNITUDE (>= 0); got {v} {unit} with direction '{direction}' - tension is +, compression is -")]
            val = val if direction == 'tension' else -val
        return val, issues
    if not _isnum(raw):
        return None, [('LOAD_NOT_A_NUMBER', f"{key}: {raw!r} is not a finite number (no None / bool / text / NaN / Inf)")]
    return float(raw), issues


def _meta(loads, issues, defaults):
    out = {}
    g = loads.get('grade')
    if 'grade' in loads:
        try:
            SD.steel(g)
            out['grade'] = g
        except Exception:
            issues.append(('UNKNOWN_GRADE', f"grade {g!r} is not a steel grade known to steel_data (S235 S275 S355 S420 S460)"))
    else:
        defaults['grade'] = DEFAULT_GRADE
    bg = loads.get('bolt_grade')
    if 'bolt_grade' in loads:
        if bg in SD.BOLT_GRADES:
            out['bolt_grade'] = bg
        else:
            issues.append(('UNKNOWN_GRADE', f"bolt_grade {bg!r} is not one of {sorted(SD.BOLT_GRADES)}"))
    else:
        defaults['bolt_grade'] = DEFAULT_BOLT
    if 'grades' in loads:
        gs = loads['grades']
        if not isinstance(gs, dict):
            issues.append(('UNKNOWN_GRADE', "'grades' must be a dict {ply id: steel grade}"))
        else:
            ok = {}
            for k, v in gs.items():
                try:
                    SD.steel(v)
                    ok[k] = v
                except Exception:
                    issues.append(('UNKNOWN_GRADE', f"grades[{k!r}] = {v!r} is not a known steel grade"))
            out['grades'] = ok
    return out


def prepare(name, res, loads, element_ids=None, quantities=None):
    """Match `loads` against the connector `name` (shed connectors, node3d, free_node) or against explicit `element_ids` / `quantities` {key: 'force'|'moment'}.
    Returns the matching report (never raises). report['blocked'] True -> do not compute strength."""
    issues, defaults = [], {}
    rep = {'blocked': False, 'issues': [], 'loads': {}, 'mode': None, 'matched': [], 'unknown': [], 'missing': [], 'explicit_zero': [], 'defaults_used': defaults,
           'supplied_keys': [], 'required': [], 'element_ids': None}
    add = lambda code, msg, items=(), sev='error': rep['issues'].append({'code': code, 'severity': sev, 'message': msg, 'items': list(items)})
    if not isinstance(loads, dict):
        add('LOADS_NOT_A_DICT', f'loads must be a dict {{element id or action: value}}, got {type(loads).__name__}')
        rep['blocked'] = True
        return rep
    rep['supplied_keys'] = sorted(str(k) for k in loads)
    if quantities is not None:
        mode, req = 'keys', dict(quantities)
    elif element_ids is not None:
        mode, req = 'elements', {i: 'force' for i in element_ids}
    elif name in KEY_MODE:
        mode, req = 'keys', dict(KEY_MODE[name])
    else:
        ids = list(((res or {}).get('info') or {}).get('elements') or [])
        mode, req = 'elements', {i: 'force' for i in ids}
        if not ids:
            add('NO_ELEMENTS', f'{name}: the result has no element ids to attach loads to')
    rep['mode'], rep['required'], rep['element_ids'] = mode, sorted(req), (sorted(req) if mode == 'elements' else None)
    meta_issues = []
    meta = _meta(loads, meta_issues, defaults)
    for code, msg in meta_issues:
        add(code, msg)
    norm = {}
    for key in loads:
        if key in META_KEYS:
            continue
        if key not in req:
            h = _hint(key, req)
            rep['unknown'].append(key)
            add('UNKNOWN_LOAD_ID', f"load {key!r} matches no {'element' if mode == 'elements' else 'action'} of {name} (valid: {sorted(req)})" + (f"; did you mean {h!r}?" if h else '')
                + ' - this load would have been IGNORED', [key])
            continue
        val, iss = convert(key, loads[key], req[key])
        for code, msg in iss:
            add(code, msg, [key])
        if val is None:
            continue
        norm[key] = val
        rep['matched'].append(key)
        if val == 0.0:
            rep['explicit_zero'].append(key)
        elif req[key] == 'force' and abs(val) < SMALL_FORCE_N:
            add('SMALL_LOAD', f"load {key} = {val:g} N is very small: loads are in N (50 kN = 50000) - check the unit", [key], 'warning')
    for key in req:
        if key not in loads:
            rep['missing'].append(key)
            add('MISSING_LOAD', f"{'element' if mode == 'elements' else 'action'} {key!r} of {name} has no load: give a value (0 only if you really mean no load)", [key])
    if mode == 'elements' and norm and all(v == 0.0 for v in norm.values()) and not rep['missing'] and not rep['unknown']:
        add('NO_NONZERO_LOAD', 'every load is zero: nothing to check')
    rep['loads'] = {**norm, **meta}
    rep['blocked'] = any(i['severity'] == 'error' for i in rep['issues'])
    return rep


def public(rep):
    """JSON-friendly copy for the result (no internal normalised values)."""
    return {k: rep[k] for k in ('blocked', 'mode', 'issues', 'matched', 'unknown', 'missing', 'explicit_zero', 'defaults_used', 'supplied_keys', 'required')}


def blocked_result(rep, name=''):
    msgs = [i['message'] for i in rep['issues'] if i['severity'] == 'error']
    return {'status': 'BLOCKED', 'engineering_status': 'BLOCKED', 'checks': [], 'max_util': None, 'error': 'load matching failed: ' + ' | '.join(msgs),
            'not_checked': ['strength NOT examined: the loads could not be matched to the connector (see load_matching.issues) - no engineering conclusion is drawn'],
            'load_matching': public(rep), 'statement': 'BLOCKED: loads not matched; geometry may still be reported separately. Not an engineering approval.'}


def _owner(check_id, ids):
    for i in sorted(ids, key=len, reverse=True):
        if check_id == i or check_id.startswith(i + ':') or check_id.startswith(i + '.'):
            return i
    return None


def attach(out, rep, name=''):
    """Attach matching + traceability to a computed strength result and block it if a non-zero load influenced nothing."""
    ids = rep['matched']
    trace = {i: [] for i in ids}
    shared = []
    for c in out.get('checks', []):
        cid = c.get('id', '')
        o = _owner(cid, ids) if rep['mode'] == 'elements' else None
        if o is not None:
            trace[o].append(cid)
        else:
            shared.append(cid)                       # group / weld / global checks carry the combined loads
    for i in ids:
        if rep['loads'].get(i, 0.0) != 0.0 and shared and not trace[i]:
            trace[i] = list(shared)
    if rep['mode'] == 'keys':
        for i in ids:
            trace[i] = [c.get('id', '') for c in out.get('checks', [])]
    not_consumed = [i for i in ids if rep['loads'].get(i, 0.0) != 0.0 and not trace[i]]
    notes = []
    for i in rep['explicit_zero']:
        notes.append(f"{i}: explicit zero load - declared not loaded, NOT examined")
    out['load_matching'] = public(rep)
    out['load_trace'] = trace
    out['assumptions_defaults'] = dict(rep['defaults_used'])
    if notes:
        out['not_checked'] = list(out.get('not_checked', [])) + notes
    if not_consumed:
        out['load_matching']['issues'].append({'code': 'LOAD_NOT_CONSUMED', 'severity': 'error', 'items': not_consumed,
                                               'message': f"non-zero load(s) {not_consumed} influenced no check: the engineering conclusion is blocked"})
        out['status'] = 'BLOCKED'
        out['engineering_status'] = 'BLOCKED'
        out['error'] = f"load(s) {not_consumed} were not consumed by any check"
    else:
        out['engineering_status'] = out.get('status')
    return out


def signature(res):
    """Fingerprint of everything a strength result depends on (parameters, element ids/sections/counts, bolt and weld counts)."""
    info = (res or {}).get('info') or {}
    els = {k: [v.get('section'), v.get('n'), v.get('rows'), v.get('side')] for k, v in (info.get('elements') or {}).items()}
    W = (res or {}).get('world')
    geo = [len(getattr(W, 'bolts', []) or []), len(getattr(W, 'welds', []) or []), sorted(getattr(W, 'parts', {}) or {})] if W is not None else None
    blob = json.dumps({'p': (res or {}).get('params'), 'e': els, 'g': geo}, sort_keys=True, default=str)
    return hashlib.sha1(blob.encode()).hexdigest()[:16]


def is_current(res):
    """False when `res` was modified after its strength result was computed (stale engineering conclusion)."""
    st = (res or {}).get('strength') or {}
    b = st.get('bound_to')
    return bool(b) and b.get('signature') == signature(res)


def check_plate_loads(loads):
    """strength.check_plate_connection: V, H, M_bolt, M_weld must ALL be present (explicit 0 allowed) and valid; returns (floats, report)."""
    rep = prepare('plate', None, loads, quantities=PLATE_KEYS)
    return rep
