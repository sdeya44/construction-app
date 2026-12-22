#!/usr/bin/env python3
"""profiles.py - extra section FAMILIES given by their DIMENSIONS (no catalogue values are invented):

  C<h>x<b>x<c>x<t>     lipped (cold-formed) channel, open toward +y:   h overall depth, b flange width, c lip length, t thickness
  Z<h>x<b>x<c>x<t>     lipped Z, top flange toward +y, bottom flange toward -y
  UPN<h>x<b>x<tw>x<tf> parallel-flange channel idealisation of a hot-rolled U (tapered flanges / root fillets NOT modelled: give the mean tf)
  L<a>x<b>x<t>         angle: leg a along z (vertical), leg b along y (horizontal)
  CHS<d>x<t>           circular hollow section (tessellated as a 24-sided prism for the 3D model)

Section coordinates as in sections3d: y across, z up, origin at the BOUNDING-BOX centre (not the centroid) - the centroid offsets are returned
as properties where they matter. Each family returns: kind, h, b, t (governing wall), A (area, sharp corners), name, lap (the wall that is
lapped on a plate: part suffix, thickness, in-plane half width), and `walls` = rectangles (y0,y1,z0,z1) in section coordinates.
LIMITS (stated, not hidden): sharp corners, no corner radii or fillets; thin-wall cold-formed sections need distortional/local buckling
checks that this skill does NOT perform (listed in not_checked); a hot-rolled UPN needs its table values: write them out as UPN<h>x<b>x<tw>x<tf>."""
from __future__ import annotations
import math, re

CHS_FACETS = 24
FAMILIES = ('CHS', 'UPN', 'C', 'Z', 'L')


def _nums(s, n, spec):
    try:
        v = [float(x) for x in s.split('X')]
    except ValueError:
        raise ValueError(f'cannot read dimensions of {spec!r}')
    if len(v) != n or not all(math.isfinite(x) and x > 0 for x in v):
        raise ValueError(f'{spec!r}: expected {n} positive numbers separated by x')
    return v


def parse(spec):
    """Return the property dict of an extra family or None when spec is not one of them (so the caller can try other families)."""
    s = str(spec).upper().replace(' ', '')
    if s.startswith('CHS'):
        d, t = _nums(s[3:], 2, spec)
        if 2 * t >= d:
            raise ValueError(f'{spec!r}: wall too thick')
        A = math.pi / 4 * (d * d - (d - 2 * t) ** 2)
        return {'kind': 'chs', 'h': d, 'b': d, 't': t, 'd': d, 'A': A, 'name': s, 'ro': d / 2, 'ri': d / 2 - t}
    if s.startswith('UPN'):
        h, b, tw, tf = _nums(s[3:], 4, spec)
        if 2 * tf >= h or tw >= b:
            raise ValueError(f'{spec!r}: inconsistent dimensions')
        A = h * tw + 2 * (b - tw) * tf
        return {'kind': 'upn', 'h': h, 'b': b, 'tw': tw, 'tf': tf, 't': tw, 'A': A, 'name': s}
    if s.startswith('C') or s.startswith('Z'):
        fam = s[0]
        h, b, c, t = _nums(s[1:], 4, spec)
        if 2 * t >= min(h, b) or c <= t or 2 * c >= h:
            raise ValueError(f'{spec!r}: inconsistent dimensions (need 2t < min(h,b), t < c < h/2)')
        A = t * (h + 2 * (b - t) + 2 * (c - t))
        return {'kind': fam.lower(), 'h': h, 'b': b, 'c': c, 't': t, 'A': A, 'name': s}
    if s.startswith('L') and len(s) > 1 and (s[1].isdigit() or s[1] == '.'):
        a, b, t = _nums(s[1:], 3, spec)
        if t >= min(a, b):
            raise ValueError(f'{spec!r}: thickness larger than a leg')
        A = t * (a + b - t)
        return {'kind': 'l', 'h': a, 'b': b, 'a': a, 't': t, 'A': A, 'name': s}
    return None


def lap_info(sec):
    """The flat wall of a family that is LAPPED on a plate (bolted face to face): part suffix, thickness, in-plane full width, lap face offset
    (distance from the section's y=-b/2 plane... the lapped face is always the y-lowest face of the web/leg at y=-b/2 for c/upn/l; centred for z/i)."""
    k = sec['kind']
    if k in ('c', 'upn'):
        return {'part': '.web', 't': sec.get('tw', sec.get('t')), 'width': sec['h'] - 2 * sec.get('tf', sec['t']), 'y_face': -sec['b'] / 2}
    if k == 'l':
        return {'part': '.leg1', 't': sec['t'], 'width': sec['h'] - sec['t'], 'y_face': -sec['b'] / 2}
    if k == 'z':
        return {'part': '.web', 't': sec['t'], 'width': sec['h'] - 2 * sec['t'], 'y_face': -sec['t'] / 2}
    if k == 'i':
        return {'part': '.web', 't': sec['tw'], 'width': sec['h'] - 2 * sec['tf'] - 2 * sec.get('r', 0.0), 'y_face': -sec['tw'] / 2}
    return None


def walls(sec):
    """[(suffix, y0, y1, z0, z1, thin_direction)] rectangles in section coordinates. thin_direction 'y' = wall normal along y, 'z' = along z."""
    k, h, b = sec['kind'], sec['h'], sec['b']
    if k in ('c', 'upn'):
        t_w = sec.get('tw', sec['t'])
        t_f = sec.get('tf', sec['t'])
        out = [('.web', -b / 2, -b / 2 + t_w, -(h / 2 - t_f), h / 2 - t_f, 'y'),
               ('.fl+', -b / 2, b / 2, h / 2 - t_f, h / 2, 'z'), ('.fl-', -b / 2, b / 2, -h / 2, -(h / 2 - t_f), 'z')]
        if k == 'c':
            c, t = sec['c'], sec['t']
            out += [('.lip+', b / 2 - t, b / 2, h / 2 - c, h / 2 - t, 'y'), ('.lip-', b / 2 - t, b / 2, -(h / 2 - t), -(h / 2 - c), 'y')]
        return out
    if k == 'z':
        t, c = sec['t'], sec['c']
        return [('.web', -t / 2, t / 2, -(h / 2 - t), h / 2 - t, 'y'),
                ('.fl+', -t / 2, -t / 2 + b, h / 2 - t, h / 2, 'z'), ('.fl-', t / 2 - b, t / 2, -h / 2, -(h / 2 - t), 'z'),
                ('.lip+', -t / 2 + b - t, -t / 2 + b, h / 2 - c, h / 2 - t, 'y'), ('.lip-', t / 2 - b, t / 2 - b + t, -(h / 2 - t), -(h / 2 - c), 'y')]
    if k == 'l':
        t, a = sec['t'], sec['h']
        return [('.leg1', -b / 2, -b / 2 + t, -a / 2 + t, a / 2, 'y'), ('.leg2', -b / 2, b / 2, -a / 2, -a / 2 + t, 'z')]
    raise ValueError(f'no wall list for kind {k}')


def chs_facets(sec, n=CHS_FACETS):
    """Facets of the tessellated tube: [(suffix, phi, width, inner_radius_to_face)]. Facet 0 is centred on +y and facet n/2 on -y, so a bolt along y
    meets two truly flat walls. Chord width = outer chord; the polygon is INSCRIBED (vertices on the circle) so the model is slightly small."""
    ro, t = sec['ro'], sec['t']
    out = []
    for k in range(n):
        phi = 2 * math.pi * k / n
        out.append(('.c%02d' % k, phi, 2 * ro * math.sin(math.pi / n), ro * math.cos(math.pi / n) - t))
    return out
