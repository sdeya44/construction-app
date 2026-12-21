"""inputs.py - input validation shared by the calculation tools (units: mm, N, MPa unless stated).
A failed check raises ValueError with a precise message; no function in the skill silently accepts
a nonsensical number (negative distance, NaN, unknown grade, value outside the formula's domain)."""
import math


def need(name, value, *, lo=None, hi=None, positive=False, nonneg=False, choices=None, integer=False, finite=True):
    """Validate one input and return it. lo/hi are inclusive domain limits of the formula/standard."""
    if isinstance(value, bool) or value is None:
        raise ValueError(f"{name}: value required, got {value!r}")
    if choices is not None:
        if value not in choices:
            raise ValueError(f"{name}={value!r} not in {sorted(choices, key=str)}")
        return value
    if not isinstance(value, (int, float)):
        raise ValueError(f"{name}: number required, got {type(value).__name__}")
    if finite and not math.isfinite(value):
        raise ValueError(f"{name}: must be finite, got {value}")
    if integer and int(value) != value:
        raise ValueError(f"{name}: integer required, got {value}")
    if positive and not value > 0:
        raise ValueError(f"{name}: must be > 0, got {value}")
    if nonneg and value < 0:
        raise ValueError(f"{name}: must be >= 0, got {value}")
    if lo is not None and value < lo:
        raise ValueError(f"{name}={value} below domain limit {lo}")
    if hi is not None and value > hi:
        raise ValueError(f"{name}={value} above domain limit {hi}")
    return value


def need_all(**kw):
    """need_all(t=(t, {'positive': True}), ...) -> dict of validated values."""
    return {k: need(k, v[0], **(v[1] if len(v) > 1 else {})) for k, v in kw.items()}
