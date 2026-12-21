#!/usr/bin/env python3
"""cad_iface.py - neutral interface to an EXTERNAL geometry/CAD engine (no software is named or required).
The skill resolves a connector to numbers (connector-spec/1). Everything that needs a real solid kernel is delegated through this
small contract: true boolean cuts, section outlines of rolled profiles with fillets, weld/bolt solids, exact clash, drawing output.
 CadEngine        : abstract contract (what an engine must provide).
 EnvelopeEngine   : reference engine implemented by this skill (convex envelopes, rectangle cuts, no fillets/welds/bolt heads) -
                    enough to cross-check, NOT a replacement for a kernel.
 cross_check      : run a spec through an engine and compare the engine's answers with the skill's own numbers; any difference
                    above tolerance is a finding (the skill's numbers or the engine's model are wrong).
capabilities() states per operation who does it. Stdlib only."""
from __future__ import annotations
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geomcheck


class RequiresExternalCad(NotImplementedError):
    pass


class CadEngine:
    """Contract. All lengths mm; plate frame u,v with origin at the lower-left corner; +z plate normal."""

    def plate_after_cuts(self, w, h, t, notches, holes):
        """-> {'area': mm2 of the remaining outline (holes excluded), 'pieces': connected pieces, 'hole_edge_min': smallest distance hole-edge to any cut/plate edge}"""
        raise RequiresExternalCad

    def clash(self, solids_a, solids_b):
        """-> list of interpenetrating pairs with penetration volume (true solids incl. fillets)."""
        raise RequiresExternalCad

    def weld_solid(self, seam, part_a, part_b):
        """-> {'volume': mm3, 'accessible': bool} for a seam on the real parts."""
        raise RequiresExternalCad

    def section_outline(self, section):
        """-> closed polyline of the rolled profile including root radii."""
        raise RequiresExternalCad


class EnvelopeEngine(CadEngine):
    def plate_after_cuts(self, w, h, t, notches, holes):
        pl = {'w': w, 'h': h}
        comps, frac = geomcheck._raster(pl, notches, max(0.5, min(w, h) / 200))
        holes_area = sum(math.pi / 4 * d0 * d0 for (_, _, d0) in holes)
        hm = None
        for (u, v, d0) in holes:
            dd = [u - d0 / 2, w - u - d0 / 2, v - d0 / 2, h - v - d0 / 2]
            for n in notches:
                dd.append(geomcheck._rect_dist(u, v, n['u'], n['v'], n['u'] + n['w'], n['v'] + n['h']) - d0 / 2)
            hm = min(dd) if hm is None else min(hm, min(dd))
        return {'area': w * h * frac - holes_area, 'pieces': comps, 'hole_edge_min': hm}

    def clash(self, solids_a, solids_b):
        raise RequiresExternalCad('exact solid clash needs a kernel; use sections3d/plate_assembly for the convex-envelope pre-check')

    def weld_solid(self, seam, part_a, part_b):
        a, L = seam['a'], seam['L']
        return {'volume': a * a / 2 * L, 'accessible': None, 'note': 'triangular section prism; access not evaluated'}

    def section_outline(self, section):
        raise RequiresExternalCad('rolled profile with root radii needs the profile library of the target engine')


def capabilities():
    return {
        'alone (numbers/logic)': ['dependency closure and formulas', 'constraint solving on a grid, contradiction sets, repair with locked variables', 'edge/pitch/clearance/weld rules recomputed from coordinates',
                                  'plate outline after rectangular notches (connectivity, area, hole-to-cut distance, weld edge left)', 'bolt group / weld group elastic strength, anchor group cone area',
                                  'convex-envelope clash and bolt traces for I/H and hollow members (sections3d)', 'selection, ranking, Pareto'],
        'needs an external CAD engine': ['exact solid clash with root fillets, bolt heads/nuts/washers and weld solids', 'curved or non-rectangular cuts and copes with radii', 'weld/bolt tool access and assembly sweeps',
                                         'rolled-section outlines with tolerances', 'drawings, NC data, shop output'],
        'interface': 'CadEngine (this module); data exchanged is connector-spec/1 (cdl.export_spec)'}


def cross_check(spec, engine, tol=0.5):
    """Ask the engine for the post-cut outline of every plate of a spec and compare with the skill's own numbers."""
    out = []
    for p in spec['parts']:
        w, h, t = p['size']['w'], p['size']['h'], p['size']['t']
        notches = [n for n in spec['notches'] if n['part'] == p['id']]
        holes = [(u, v, hh['d0']) for hh in spec['holes'] if hh['plate'] == p['id'] for (u, v) in hh['positions_uv']]
        try:
            r = engine.plate_after_cuts(w, h, t, notches, holes)
        except RequiresExternalCad as ex:
            out.append({'plate': p['id'], 'status': 'ENGINE_CANNOT', 'detail': str(ex)})
            continue
        own = EnvelopeEngine().plate_after_cuts(w, h, t, notches, holes)
        ok = r['pieces'] == own['pieces'] and abs(r['area'] - own['area']) <= tol * max(1.0, own['area']) / 100.0 + 1e-6 * own['area']
        out.append({'plate': p['id'], 'status': 'AGREE' if ok else 'DISAGREE', 'engine': r, 'skill': own})
    return out
