#!/usr/bin/env python3
"""inputcheck.py - V4.1 strict input validation for the public entry points (node3d, free node, shed connectors, world primitives).

RULE: an input is either valid exactly as given, or it is refused with a code and a message. Nothing is converted with int()/round()/float() to hide a
bad value: 1.7 rows is NOT one row, '16' is NOT 16, True is NOT 1, NaN/Inf/None are never numbers, an unknown dictionary key is NOT ignored.
The only accepted 'conversion' is lossless: an integer-valued float (2.0) for a count is the integer 2, and it is returned as an int.
Every refusal raises InputError (a ValueError, so existing callers that catch ValueError keep working) carrying .code, .field and .message."""
from __future__ import annotations
import difflib, math

BOLT_GRADES = ('4.6', '4.8', '5.6', '5.8', '6.8', '8.8', '10.9')
STEEL_GRADES = ('S235', 'S275', 'S355', 'S420', 'S460')


class ParamError(ValueError):
    """Refused parameter value (kept as the common base so that the older `shed_core.ParamError` handlers also catch the V4.1 input errors)."""


class InputError(ParamError):
    def __init__(self, code, field, message):
        super().__init__(f'{code}: {field}: {message}')
        self.code, self.field, self.message = code, field, message


def _isnum(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def real(field, v, lo=None, hi=None, positive=False, nonneg=False):
    if not _isnum(v):
        raise InputError('NOT_A_NUMBER', field, f'{v!r} is not a finite number (None / bool / text / NaN / Inf are refused)')
    if positive and not v > 0:
        raise InputError('OUT_OF_RANGE', field, f'{v} must be > 0')
    if nonneg and v < 0:
        raise InputError('OUT_OF_RANGE', field, f'{v} must be >= 0')
    if (lo is not None and v < lo) or (hi is not None and v > hi):
        raise InputError('OUT_OF_RANGE', field, f'{v} outside [{lo}, {hi}]')
    return float(v)


def count(field, v, lo=1, hi=None):
    """A number of bolts / rows / columns / plates / stiffeners: a whole number. 2.0 is accepted (exactly 2); 1.7, True, '2', None, NaN are refused."""
    if not _isnum(v):
        raise InputError('NOT_A_NUMBER', field, f'{v!r} is not a finite number')
    if v != int(v):
        raise InputError('NOT_INTEGER', field, f'{v} must be a whole number (a count): it is NOT rounded')
    v = int(v)
    if (lo is not None and v < lo) or (hi is not None and v > hi):
        raise InputError('OUT_OF_RANGE', field, f'{v} outside [{lo}, {hi}]')
    return v


def angle(field, v, lo=-360.0, hi=360.0):
    return real(field, v, lo, hi)


def choice(field, v, options):
    if v not in options:
        h = difflib.get_close_matches(str(v), [str(o) for o in options], n=1, cutoff=0.5)
        raise InputError('NOT_ALLOWED', field, f'{v!r} is not one of {list(options)}' + (f"; did you mean {h[0]!r}?" if h else ''))
    return v


def vec(field, v, n=3, nonzero=False):
    if not isinstance(v, (list, tuple)) or len(v) != n:
        raise InputError('BAD_VECTOR', field, f'{v!r} must be a sequence of {n} numbers')
    out = tuple(real(f'{field}[{i}]', x) for i, x in enumerate(v))
    if nonzero and math.sqrt(sum(x * x for x in out)) < 1e-9:
        raise InputError('ZERO_VECTOR', field, 'the vector has zero length')
    return out


def ident(field, v):
    if not isinstance(v, str) or not v.strip() or v != v.strip():
        raise InputError('BAD_ID', field, f'{v!r} must be a non-empty string without leading/trailing spaces')
    bad = [c for c in v if c in ':.,;/\\ ']
    if bad:
        raise InputError('BAD_ID', field, f'{v!r} contains {sorted(set(bad))}: those characters are reserved for check/part ids')
    return v


def unique_ids(field, ids):
    seen = set()
    for i in ids:
        if i in seen:
            raise InputError('DUPLICATE_ID', field, f'id {i!r} used twice')
        seen.add(i)


def keys(field, d, allowed, required=()):
    """Refuse unknown keys (a typo like 'row' would otherwise be ignored) and missing required keys."""
    if not isinstance(d, dict):
        raise InputError('BAD_TYPE', field, f'must be a dict, got {type(d).__name__}')
    for k in d:
        if k not in allowed:
            h = difflib.get_close_matches(str(k), list(allowed), n=1, cutoff=0.5)
            raise InputError('UNKNOWN_FIELD', f'{field}.{k}', f'unknown field {k!r} (allowed: {sorted(allowed)})' + (f"; did you mean {h[0]!r}?" if h else '') + ' - it would have been ignored')
    for k in required:
        if k not in d:
            raise InputError('MISSING_FIELD', f'{field}.{k}', f'required field {k!r} is missing')


def section(field, spec, parser):
    if not isinstance(spec, str) or not spec.strip():
        raise InputError('BAD_SECTION', field, f'{spec!r} must be a profile name such as IPE300')
    try:
        return parser(spec)
    except (ValueError, KeyError, TypeError, IndexError) as e:
        raise InputError('UNDEFINED_PROFILE', field, f'profile {spec!r} is not defined / cannot be parsed ({e})')


NODE_ELEMENT_KEYS = {'id', 'section', 'axis', 'n', 'rows', 'side', 'at', 'length'}
FREE_ELEMENT_KEYS = {'id', 'section', 'dir', 'n', 'rows', 'side', 'length', 'gap'}
HOST_KEYS = {'section', 'face', 'origin', 'axis', 'y_dir', 'length', 'prefix', 's', 'q'}


def check_host(host, parser):
    keys('host', host, HOST_KEYS, ('section', 'face'))
    section('host.section', host['section'], parser)
    if not isinstance(host['face'], str):
        raise InputError('BAD_TYPE', 'host.face', f"{host['face']!r} must be a face name")
    for k in ('origin', 'axis', 'y_dir'):
        if k in host:
            vec(f'host.{k}', host[k], 3, nonzero=(k != 'origin'))
    if 'length' in host:
        real('host.length', host['length'], positive=True)
    for k in ('s', 'q'):
        if k in host:
            real(f'host.{k}', host[k])
    return host


def check_elements(elements, kind, parser):
    """kind 'node3d' (axis vector + at) or 'free' (dir angle). Returns the same list unchanged when valid."""
    if not isinstance(elements, (list, tuple)) or not elements:
        raise InputError('NO_ELEMENTS', 'elements', 'at least one element is required (a non-empty list of dicts)')
    allowed = NODE_ELEMENT_KEYS if kind == 'node3d' else FREE_ELEMENT_KEYS
    req = ('id', 'section', 'axis') if kind == 'node3d' else ('id', 'section', 'dir')
    ids = []
    for i, e in enumerate(elements):
        f = f'elements[{i}]'
        keys(f, e, allowed, req)
        ids.append(ident(f'{f}.id', e['id']))
        section(f'{f}.section', e['section'], parser)
        if kind == 'node3d':
            vec(f'{f}.axis', e['axis'], 3, nonzero=True)
            if 'at' in e:
                vec(f'{f}.at', e['at'], 2)
        else:
            angle(f'{f}.dir', e['dir'])
        if 'n' in e:
            count(f'{f}.n', e['n'], 1, 10)
        if 'rows' in e:
            count(f'{f}.rows', e['rows'], 1, 6)
        if 'side' in e:
            choice(f'{f}.side', e['side'], ('+', '-'))
        if 'length' in e:
            real(f'{f}.length', e['length'], positive=True)
        if 'gap' in e and e['gap'] is not None:
            real(f'{f}.gap', e['gap'], nonneg=True)
    unique_ids('elements', ids)
    return elements


def check_scalars(d, t, a, wb):
    return real('d', d, positive=True), real('t', t, positive=True), real('a', a, positive=True), real('wb', wb, positive=True)


def check_locked(locked, names):
    if locked is None:
        return {}
    if not isinstance(locked, dict):
        raise InputError('BAD_TYPE', 'locked', 'must be a dict {name: value}')
    for k, v in locked.items():
        if k not in names:
            h = difflib.get_close_matches(str(k), list(names), n=1, cutoff=0.5)
            raise InputError('UNKNOWN_FIELD', f'locked.{k}', f'{k!r} is not a parameter (valid: {sorted(names)})' + (f"; did you mean {h[0]!r}?" if h else ''))
        if not _isnum(v):
            raise InputError('NOT_A_NUMBER', f'locked.{k}', f'{v!r} is not a finite number')
    return locked
