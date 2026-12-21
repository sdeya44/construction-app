#!/usr/bin/env python3
"""select_conn.py - choose between connection alternatives from geometry and demands (heuristic, transparent).

select_connection(spec) -> {candidates:[{family, verdict, reasons, gates, check, score}], recommended, scope}
  spec = {member:'IPE300', host:'HEB200', support:'column_flange'|'column_web'|'beam_web',
          V:kN, N:kN, M:kNm, moment:bool, ang:deg, allow_cope:bool, site:bool, support_t:mm}
Hard GATES reject a family with a stated reason (geometry/behaviour that cannot work). Surviving families are
run through the real check set in joints.py with default proportions; the result (FAIL / PARTIAL / BLOCKED,
max utilisation) and the open items are reported. The ranking is a transparent heuristic (utilisation margin and
number of parts); it is NOT an optimisation and the checks use library default proportions (the user's
detailed definition may differ). Nothing here is an approval."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import joints as J
import cdl

COMPLEXITY = {'fin_plate': 1.0, 'flexible_end_plate': 1.2, 'double_angle_cleat': 1.6, 'end_plate_moment': 2.2}
PINNED = ('fin_plate', 'flexible_end_plate', 'double_angle_cleat')
MOMENT = ('end_plate_moment',)


def _gates(fam, sp, mem, host):
    """Return list of (gate, ok, reason). A failed gate rejects the family."""
    g = []
    ang = sp.get('ang', 90.0)
    mom = bool(sp.get('moment')) or abs(sp.get('M', 0)) > 1e-9
    g.append(('rotational behaviour', (fam in MOMENT) == mom,
              'moment connection required (M given)' if mom else 'pinned connection: a moment plate would attract unintended moment'))
    g.append(('square joint', 75 <= ang <= 105 or fam == 'fin_plate',
              f'skew {ang:g} deg: only the fin plate is generated for skew here; others need a skewed-plate definition'))
    if sp.get('support') == 'column_web' and host:
        clear = host['h'] - 2 * host['tf'] - 2 * host['r']
        fits = mem['b'] <= clear - 20 or sp.get('allow_cope', False)
        g.append(('beam flange fits between column flanges', fits,
                  f"beam flange {mem['b']:g} vs column clear web width {clear:g}-20: cope required (allow_cope=false)"))
    if fam == 'fin_plate':
        g.append(('beam web slenderness / plate size', mem['d_web'] >= 0.6 * mem['h'], 'straight web shorter than the 0.6h minimum fin height'))
        g.append(('axial tie force', abs(sp.get('N', 0)) <= 0.5 * max(sp.get('V', 1), 1) or sp.get('N', 0) == 0,
                  'large axial force: fin plate/bolt group not designed for tie unless checked with N_tie'))
    if fam == 'end_plate_moment':
        g.append(('column present', host is not None and sp.get('support') in ('column_flange',), 'moment end plate implemented for beam to column FLANGE'))
    if fam in ('double_angle_cleat',):
        g.append(('site bolting both sides', True, ''))
    return g


def _run(fam, sp, mem_name, host_name):
    V, M = sp.get('V', 0.0), sp.get('M', 0.0)
    st = sp.get('support_t')
    host = cdl.parse_section(host_name) if host_name else None
    try:
        if fam == 'fin_plate':
            return J.fin_plate(mem_name, V, support_t=st or (host['tf'] if host else 11), N_tie=abs(sp.get('N', 0.0)))
        if fam == 'flexible_end_plate':
            return J.flexible_end_plate(mem_name, V, support_t=st or (host['tf'] if host else 11))
        if fam == 'double_angle_cleat':
            return J.double_angle_cleat(mem_name, V, support_t=st or (host['tf'] if host else 11))
        if fam == 'end_plate_moment':
            m = cdl.parse_section(mem_name)
            ex = 40
            rows = [round(m['h'] + ex, 0), round(m['h'] - m['tf'] - 40, 0), round(m['h'] - m['tf'] - 110, 0)]
            return J.end_plate_moment(mem_name, host_name, abs(M), V, rows_y=rows)
    except Exception as e:   # a family that cannot even be set up is reported, never hidden
        return {'status': 'BLOCKED', 'open': [f'{type(e).__name__}: {e}'], 'max_util': None, 'governing': None, 'checks': []}
    return {'status': 'BLOCKED', 'open': ['no check set for this family'], 'max_util': None, 'governing': None, 'checks': []}


def select_connection(spec) -> dict:
    mem_name, host_name = spec['member'], spec.get('host')
    mem = cdl.parse_section(mem_name)
    host = cdl.parse_section(host_name) if host_name else None
    fams = list(PINNED + MOMENT)
    out = []
    for fam in fams:
        gates = _gates(fam, spec, mem, host)
        failed = [(n, why) for n, ok, why in gates if not ok]
        if failed:
            out.append({'family': fam, 'verdict': 'REJECTED', 'reasons': [f'{n}: {why}' for n, why in failed], 'gates': [(n, ok) for n, ok, _ in gates], 'check': None, 'score': None})
            continue
        r = _run(fam, spec, mem_name, host_name)
        status, u = r['status'], r.get('max_util')
        reasons = []
        if status == 'FAIL':
            verdict = 'FAILS_AT_DEFAULTS'
            reasons.append(f"default proportions fail: governing {r.get('governing')} (u={u})")
        elif status == 'BLOCKED':
            verdict = 'NOT_EVALUATED'
            reasons += r.get('open', [])
        else:
            verdict = 'FEASIBLE_PRELIMINARY'
            reasons.append(f'checked components pass at defaults (max u={u}); {len(r.get("open", []))} item(s) open, status {status}')
        score = None if verdict != 'FEASIBLE_PRELIMINARY' else round((u or 0) * 1.0 + 0.15 * COMPLEXITY[fam], 3)
        out.append({'family': fam, 'verdict': verdict, 'reasons': reasons, 'gates': [(n, ok) for n, ok, _ in gates],
                    'check': {'status': status, 'max_util': u, 'governing': r.get('governing'), 'open': r.get('open', []), 'assumed_defaults': r.get('assumed_defaults', [])}, 'score': score})
    ok = sorted([c for c in out if c['score'] is not None], key=lambda c: c['score'])
    return {'candidates': out, 'recommended': ok[0]['family'] if ok else None,
            'ranking_rule': 'lowest (max utilisation + 0.15 x complexity) among families that pass their gates and default checks',
            'scope': 'heuristic selection by geometry gates + default-proportion component checks; not an optimisation, not an approval; '
                     'unlisted families (cleats to hollow sections, gussets, splices) need a CDL definition and the generic checks'}


if __name__ == '__main__':
    import json
    r = select_connection(json.loads(sys.argv[1]))
    for c in r['candidates']:
        print(c['family'], c['verdict'], c['score'], '; '.join(c['reasons'])[:200])
    print('recommended:', r['recommended'])
