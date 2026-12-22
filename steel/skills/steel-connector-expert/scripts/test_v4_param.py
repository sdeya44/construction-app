#!/usr/bin/env python3
"""test_v4_param.py - group C: parametric changes of existing AND new connectors (>= 100 distinct changes), locks, contradictions, extremes,
configuration swaps, and TRACEABILITY: for every variation that builds, the placed geometry is compared with what the parameters say, computed here
independently (bolt counts, hole counts, plate thickness, weld throat, hole diameter). Results: references/param_cases.json."""
import json, math, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shed, node3d, shed_core as SC, world3d as W3

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'param_cases.json')
LOG = []
HOST = {'face': 'beam_bottom', 'section': 'IPE500'}


def d0_of(d):
    return d + (1.0 if d <= 14 else 2.0 if d <= 24 else 3.0)


def trace(res, els, d, t, a):
    """Independent consistency of a built free node with its parameters. Returns a list of discrepancies (empty = consistent)."""
    W = res['world']
    bad = []
    want_bolts = sum(int(e['n']) * int(e.get('rows', 1)) for e in els)
    if len(W.bolts) != want_bolts:
        bad.append(f'bolts {len(W.bolts)} != {want_bolts}')
    g = W.parts.get('gusset')
    if g is None:
        bad.append('no gusset')
        return bad
    if abs(g.t - t) > 1e-9:
        bad.append(f'gusset t {g.t} != {t}')
    if len(g.holes) != want_bolts or any(abs(h['d'] - d0_of(d)) > 1e-9 for h in g.holes):
        bad.append('gusset holes do not match bolts / d0')
    if any(abs(b['d'] - d) > 1e-9 for b in W.bolts):
        bad.append('bolt diameter')
    if any(abs(w['throat'] - a) > 1e-9 for w in W.welds):
        bad.append('weld throat')
    for b in W.bolts:                                       # every bolt axis hits a hole in every ply it lists (independent re-derivation)
        for pid in b['plies']:
            P = W.parts[pid]
            den = W3.dot(b['direction'], P.z)
            s = W3.dot(W3.sub(P.to_world(0, 0, P.t / 2), b['start']), P.z) / den
            u, v, _ = P.to_local(W3.add(b['start'], W3.mul(b['direction'], s)))
            if min(math.hypot(u - h['u'], v - h['v']) for h in P.holes) > 0.6:
                bad.append(f"bolt {b['id']} misses a hole in {pid}")
    return bad


def run_case(cid, els, host=HOST, d=16.0, t=12.0, a=5.0, wb=120.0, locked=None, expect=None):
    try:
        r = shed.build_free_node(els, host, d=d, t=t, a=a, wb=wb, locked=locked)
    except (ValueError, SC.ParamError) as e:
        LOG.append({'id': cid, 'outcome': 'REFUSED', 'why': str(e)[:140]})
        return 'REFUSED', None, []
    els_eff = [{**e, 'n': (locked or {}).get('n:' + e['id'], e['n'])} for e in els]            # a locked count overrides the requested one
    disc = trace(r, els_eff, r['params']['d'], r['params']['t'], r['params']['a']) if r['status'] == 'GEOMETRY_OK' else []
    why = [x['id'] for x in r['rules'] if not x['ok'] and x['severity'] == 'error'] + sorted(set(r['spatial']['errors'])) if r['spatial'] else []
    LOG.append({'id': cid, 'outcome': r['status'], 'why': why[:5], 'traceability': 'consistent' if not disc else disc})
    return r['status'], r, disc


class Param(unittest.TestCase):
    def test_family_x_angle(self):
        fams = ['FL80x10', 'C150x65x20x2.5', 'Z200x70x20x2.0', 'UPN200x75x8.5x11.5', 'L100x75x8', 'IPE200', 'RHS100x100x6', 'CHS139.7x5']
        n_ok = 0
        for f in fams:
            for ang in (30, 45, 60, 75):
                els = [{'id': 'A', 'section': f, 'dir': -ang, 'n': 2, 'side': '+'}]
                wb = 60 if f.startswith(('RHS', 'CHS')) else 140
                st, r, disc = run_case(f'C_fam_{f}_ang{ang}', els, wb=wb, t=10.0 if f.startswith(('RHS', 'CHS')) else 12.0)
                self.assertEqual(disc, [], (f, ang))
                n_ok += st == 'GEOMETRY_OK'
        self.assertGreaterEqual(n_ok, 20)                      # at least 20 of the 32 combinations are valid; the rest must be explained (see log)

    def test_ladders(self):
        els = [{'id': 'A', 'section': 'FL80x10', 'dir': -50, 'n': 2, 'side': '+'}]
        base = shed.build_free_node(els, HOST, d=16.0, t=12.0, a=5.0, wb=120.0)
        sig0 = (len(base['world'].parts['gusset'].holes), base['world'].parts['gusset'].t, base['world'].parts['gusset'].holes[0]['d'])
        changed = 0
        for d in (12, 16, 20, 24, 27, 30):
            st, r, disc = run_case(f'C_d_{d}', els, d=float(d))
            self.assertEqual(disc, [])
            if r is not None:
                self.assertEqual(r['world'].parts['gusset'].holes[0]['d'], d0_of(float(d)))           # dependent component: the hole follows the bolt
                changed += d != 16
        for t in (6, 8, 10, 12, 15, 20, 25, 30):
            st, r, disc = run_case(f'C_t_{t}', els, t=float(t), a=3.0)
            self.assertEqual(disc, [])
            if r is not None:
                self.assertEqual(r['world'].parts['gusset'].t, t)
        for n in (1, 2, 3, 4, 5, 6):
            els_n = [{**els[0], 'n': n}]
            st, r, disc = run_case(f'C_n_{n}', els_n)
            self.assertEqual(disc, [])
            if r is not None:
                self.assertEqual(len(r['world'].bolts), n)
        for wb in (30, 60, 100, 150, 200, 300, 400):
            st, r, disc = run_case(f'C_wb_{wb}', els, wb=float(wb))
            self.assertEqual(disc, [])
        for a in (3, 4, 5, 6, 8, 10):
            st, r, disc = run_case(f'C_a_{a}', els, a=float(a))
            self.assertEqual(disc, [])
            if r is not None:
                self.assertTrue(all(w['throat'] == a for w in r['world'].welds))
        self.assertGreater(changed, 3)

    def test_host_swaps(self):
        els = [{'id': 'A', 'section': 'FL80x10', 'dir': -50, 'n': 2, 'side': '+'}]
        seen = set()
        for host in ('IPE240', 'IPE300', 'IPE400', 'IPE500', 'IPE600', 'HEA200', 'HEA300', 'HEB200', 'HEB300', 'HEB400'):
            st, r, disc = run_case(f'C_host_{host}', els, host={'face': 'beam_bottom', 'section': host})
            self.assertEqual(disc, [])
            if r is not None:
                seen.add(round(r['info']['node'][1], 1))                          # the node follows the host depth
        self.assertGreaterEqual(len(seen), 6)

    def test_element_counts(self):
        sections = ['FL80x10', 'FL60x8', 'L100x75x8', 'UPN200x75x8.5x11.5', 'C150x65x20x2.5']
        for k in range(1, 6):
            els = [{'id': f'E{i}', 'section': sections[i], 'dir': -(30 + 25 * i), 'n': 2, 'side': '+' if i % 2 == 0 else '-'} for i in range(k)]
            st, r, disc = run_case(f'C_elements_{k}', els, host={'face': 'beam_bottom', 'section': 'IPE600'}, wb=200.0)
            self.assertEqual(disc, [])

    def test_extremes(self):
        els = [{'id': 'A', 'section': 'FL80x10', 'dir': -50, 'n': 2, 'side': '+'}]
        for cid, kw in (('C_x_d_below_range', dict(d=6.0)), ('C_x_d_above_range', dict(d=60.0)), ('C_x_t_zero', dict(t=0.0)), ('C_x_a_2', dict(a=2.0)), ('C_x_wb_10', dict(wb=10.0)),
                        ('C_x_nan', dict(d=float('nan'))), ('C_x_inf', dict(wb=float('inf')))):
            st, r, disc = run_case(cid, els, **kw)
            self.assertEqual(st, 'REFUSED', cid)
        for cid, ang in (('C_x_ang_0', 0.0), ('C_x_ang_5', -5.0), ('C_x_ang_89', -89.0), ('C_x_ang_90', -90.0), ('C_x_ang_91', -91.0), ('C_x_ang_into_host', 60.0)):
            e = [{**els[0], 'dir': ang}]
            st, r, disc = run_case(cid, e)
            self.assertIn(st, ('GEOMETRY_OK', 'FAIL', 'REFUSED'), cid)
            self.assertEqual(disc, [])
        st, r, _ = run_case('C_x_angle_into_host_is_explained', [{**els[0], 'dir': 60.0}])
        self.assertEqual(st, 'FAIL')
        self.assertIn('POINTS_INTO_HOST', [x['id'] for x in r['rules'] if not x['ok']])

    def test_whole_numbers(self):
        els = [{'id': 'A', 'section': 'FL80x10', 'dir': -50, 'n': 2.7, 'side': '+'}]
        st, r, _ = run_case('C_n_2.7_refused', els)
        self.assertEqual(st, 'REFUSED')
        st, r, _ = run_case('C_n_0_refused', [{**els[0], 'n': 0}])
        self.assertEqual(st, 'REFUSED')
        for nm in ('diag_rhs_rhs', 'b_bracing', 'sloped_beam_column', 'beam_continuation'):
            for key, bad in (('n', 2.7), ('rows', 3.5), ('nb', 2.2)):
                if key in shed.REG[nm]['defaults']:
                    with self.assertRaises(SC.ParamError):
                        shed.build(nm, **{key: bad})
                    LOG.append({'id': f'C_int_{nm}_{key}={bad}', 'outcome': 'REFUSED', 'why': 'not a whole number'})

    def test_cdl_integer_issue_has_its_own_code(self):
        import cdl
        sc = cdl.section_scope('IPE300', 'HEB300', 90)
        det = cdl.family_fin_plate(d=20, rows=3)
        r = cdl.solve(det, sc, overrides={'rows': 2.7})
        self.assertEqual(r['status'], 'BLOCKED')
        self.assertIn('NOT_INTEGER', [x['code'] for x in r['issues']])
        self.assertNotEqual(cdl.solve(det, sc, overrides={'rows': 3})['status'], 'BLOCKED')
        self.assertEqual(cdl.solve(cdl.family_fin_plate(d=20, rows=2.7), sc)['status'], 'BLOCKED')      # also when 2.7 is the default of the definition

    def test_locks(self):
        els = [{'id': 'A', 'section': 'FL80x10', 'dir': -50, 'n': 2, 'side': '+'}]
        for lock in ({'d': 20.0}, {'t': 15.0}, {'a': 6.0}, {'wb': 100.0}, {'n:A': 3.0}, {'d': 20.0, 't': 15.0}):
            st, r, disc = run_case(f'C_lock_{lock}', els, d=12.0, t=8.0, a=3.0, wb=60.0, locked=lock)
            self.assertIsNotNone(r)
            for k, v in lock.items():
                self.assertEqual(r['params'][k], v, f'locked {k} changed')
            self.assertTrue(set(lock) <= set(r['rejected_changes']) or all(r['params'][k] == v for k, v in lock.items()))
            self.assertEqual(disc, [])
        # dependents of a locked value follow it
        st, r, _ = run_case('C_lock_dependents', els, d=12.0, locked={'d': 24.0})
        self.assertEqual(r['world'].parts['gusset'].holes[0]['d'], d0_of(24.0))
        self.assertTrue(all(b['d'] == 24.0 for b in r['world'].bolts))

    def test_contradictions(self):
        els = [{'id': 'A', 'section': 'FL80x10', 'dir': -50, 'n': 2, 'side': '+'}]
        cases = [({'a': 8.0, 't': 8.0}, 'WELD_A_MAX'), ({'a': 14.0, 't': 6.0}, 'WELD_A_MAX')]
        for lock, rid in cases:
            r = shed.build_free_node(els, HOST, d=16.0, t=lock['t'], a=lock['a'], wb=100.0, locked=lock)
            self.assertEqual(r['declared'], 'VIOLATED')
            ex = SC.explain(r, {'a': (3, 14), 't': (6, 30)}, lambda p: shed.build_free_node(els, HOST, d=16.0, t=p['t'], a=p['a'], wb=100.0, locked=lock))
            w = next(x for x in ex if x['rule'] == rid)
            self.assertIn('CONTRADICTION', w['verdict'])
            LOG.append({'id': f'C_contradiction_{lock}', 'outcome': 'CONTRADICTION', 'why': w['verdict']})

    def test_swap_configuration(self):
        # web face <-> flange face of the same host, tube <-> flat <-> section for the same diagonal: the model is rebuilt, nothing stale remains
        seen = []
        away = {'fl+z': (0.6, 0, 0.8), 'fl-z': (0.6, 0, -0.8), 'web+y': (0.6, 0.8, 0), 'web-y': (0.6, -0.8, 0)}          # each axis points AWAY from its face
        for face in ('fl+z', 'fl-z', 'web+y', 'web-y'):
            host = {'section': 'HEB300', 'face': face, 'origin': (0, 0, 0), 'axis': (1, 0, 0), 'y_dir': (0, 1, 0), 'length': 4000}
            els = [{'id': 'A', 'section': 'FL80x10', 'axis': away[face], 'n': 2}]
            try:
                r = node3d.build_node3d(host, els, d=16.0, t=12.0, a=5.0, wb=100.0)
            except ValueError as e:
                LOG.append({'id': f'C_swap_face_{face}', 'outcome': 'REFUSED', 'why': str(e)[:100]})
                continue
            LOG.append({'id': f'C_swap_face_{face}', 'outcome': r['status'], 'why': sorted(set(r['spatial']['errors']))[:4]})
            self.assertEqual(r['status'], 'GEOMETRY_OK', (face, r['status']))
            N = r['info']['face']['N']
            seen.append(tuple(round(c, 3) for c in N))
            # the lug plane contains the element axis and the face normal: gusset normal is perpendicular to both
            g = next(p for k, p in r['world'].parts.items() if k.endswith('gusset'))
            self.assertAlmostEqual(W3.dot(g.z, N), 0.0, places=6)
            self.assertAlmostEqual(W3.dot(g.z, away[face]), 0.0, places=6)
        self.assertEqual(len(set(seen)), 4)

    def test_zzz_dump(self):
        pass


def tearDownModule():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    ok = sum(1 for r in LOG if r['outcome'] in ('GEOMETRY_OK', 'PASS_CHECKED_ONLY'))
    with open(OUT, 'w', encoding='utf-8') as fh:
        json.dump({'changes': len(LOG), 'valid': ok, 'refused_or_flagged': len(LOG) - ok, 'log': LOG}, fh, indent=1, ensure_ascii=False)


if __name__ == '__main__':
    unittest.main(verbosity=1)
