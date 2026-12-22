#!/usr/bin/env python3
"""envcheck.py - V4.1 start-up environment self-check. Run it FIRST in a session:   python3 -B scripts/envcheck.py   (JSON on stdout, exit code 0 = FULL, 1 = LIMITED, 2 = FAULTY)

It reports, from REAL runs (nothing assumed): Python version, required standard-library modules, the skill's own modules, the CAD kernel (Open CASCADE through
cadquery-ocp): availability, version, and a short geometric test with analytically known results (volume of a drilled plate, boolean common, empty part,
bolt-in-hole clearance / interference), whether boolean failures are detected, and the resulting CAPABILITIES:

  mode FULL              kernel present and passed its known-result tests -> exact volumetric verification of the represented solids available
  mode LIMITED_NO_KERNEL kernel not installed -> the skill still runs in a declared limited mode: clashes are SAMPLED (about 6 mm), exact verification is
                         BLOCKED (world3d.check(exact=True) raises) and every result says volume_exact=False
  mode KERNEL_FAULTY     kernel imports but a known-result test failed -> treated as unavailable (same limits), the failing test is listed

What 'exact' means: EXACT_SOLIDS = Open CASCADE boolean volumes of the REPRESENTED solids (sharp-cornered section prisms, CHS as 24 facets, no fillets, no weld/washer/nut
solids). It is never 'exact' for the real rolled section. Install the kernel with:  pip install cadquery-ocp"""
from __future__ import annotations
import importlib, json, os, platform, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
MIN_PY = (3, 9)
STDLIB = ['json', 'math', 'ast', 'itertools', 'unittest', 'hashlib', 'difflib', 'copy', 're', 'os', 'sys', 'random']
SKILL_MODULES = ['world3d', 'cdl', 'topologies', 'adapt', 'shed', 'shed_core', 'node3d', 'constraints', 'loadmatch', 'inputcheck', 'strength', 'shed_strength', 'strength_world', 'repair3d', 'profiles']


def _sampled_known_results():
    """Known results of the SAMPLED checks (these must work even without a kernel)."""
    import world3d as W3
    out = []

    def mk(dh):
        W = W3.World()
        W.add(W3.Part('P', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10, holes=[{'u': 20, 'v': 20, 'd': dh}]))
        W.bolt('b', (20, 20, -10), (0, 0, 1), 30, 16, ['P'])
        W.fit_bolts()
        return W
    good = W3.check(mk(18), exact=False)
    bad = W3.check(mk(12), exact=False)
    out.append({'name': 'sampled: bolt d16 in a d18 hole has no hole error', 'ok': not ({'HOLE_SMALLER_THAN_BOLT', 'HOLE_MISALIGNED'} & set(good['errors'])), 'got': good['errors']})
    out.append({'name': 'sampled: bolt d16 in a d12 hole is detected', 'ok': 'HOLE_SMALLER_THAN_BOLT' in bad['errors'], 'got': bad['errors']})
    return out


def self_check(run_kernel_tests=True):
    res = {'python': {'version': platform.python_version(), 'ok': sys.version_info >= MIN_PY, 'required': '>= %d.%d' % MIN_PY}, 'stdlib': {}, 'skill_modules': {}, 'kernel': {}, 'sampled_checks': [],
           'capabilities': {}, 'problems': []}
    for m in STDLIB:
        try:
            importlib.import_module(m)
            res['stdlib'][m] = True
        except Exception as e:
            res['stdlib'][m] = False
            res['problems'].append(f'stdlib module {m} unavailable: {e}')
    for m in SKILL_MODULES:
        try:
            importlib.import_module(m)
            res['skill_modules'][m] = True
        except Exception as e:
            res['skill_modules'][m] = False
            res['problems'].append(f'skill module {m} failed to import: {type(e).__name__}: {e}')
    if not res['python']['ok']:
        res['problems'].append('Python is too old')
    try:
        import occ_engine as OCC
        if not OCC.available():
            res['kernel'] = {'available': False, 'version': None, 'self_test_ok': False, 'reason': 'Open CASCADE (OCP) is not importable - pip install cadquery-ocp'}
        elif run_kernel_tests:
            st = OCC.self_test(force=True)
            res['kernel'] = {'available': True, 'version': st.get('kernel_version'), 'self_test_ok': st['ok'], 'tests': st['tests'], 'reason': st.get('reason')}
        else:
            res['kernel'] = {'available': True, 'version': OCC.kernel_version(), 'self_test_ok': None, 'reason': 'kernel tests skipped'}
    except Exception as e:
        res['kernel'] = {'available': False, 'version': None, 'self_test_ok': False, 'reason': f'{type(e).__name__}: {e}'}
        res['problems'].append('occ_engine failed to import')
    try:
        res['sampled_checks'] = _sampled_known_results()
    except Exception as e:
        res['sampled_checks'] = [{'name': 'sampled known results', 'ok': False, 'got': f'{type(e).__name__}: {e}'}]
    if not all(t['ok'] for t in res['sampled_checks']):
        res['problems'].append('a sampled known-result check failed')
    k = res['kernel']
    if k.get('available') and k.get('self_test_ok'):
        mode = 'FULL'
    elif k.get('available'):
        mode = 'KERNEL_FAULTY'
    else:
        mode = 'LIMITED_NO_KERNEL'
    if res['problems'] and any('skill module' in p or 'stdlib' in p or 'Python' in p or 'sampled' in p for p in res['problems']):
        mode = 'KERNEL_FAULTY' if k.get('available') and not k.get('self_test_ok') else ('BROKEN' if not all(res['skill_modules'].values()) else mode)
    res['mode'] = mode
    res['capabilities'] = {
        'exact_volumetric_verification_of_represented_solids': mode == 'FULL',
        'sampled_clash_check_6mm': True,
        'hole_clearance_edge_and_bolt_rules': True,
        'boolean_failure_detection': mode == 'FULL',
        'real_rolled_section_fillets': False, 'weld_solids': False, 'washers_nuts_as_solids': False}
    res['statement'] = {'FULL': 'Open CASCADE kernel available and verified: exact boolean verification of the represented solids is possible.',
                        'LIMITED_NO_KERNEL': 'No CAD kernel: the skill runs in LIMITED mode. Clash checks are sampled (clashes smaller than ~6 mm can be missed) and every result says volume_exact=False; exact verification is BLOCKED. Install: pip install cadquery-ocp',
                        'KERNEL_FAULTY': 'A kernel is installed but failed its known-result test: treated as unavailable (LIMITED mode). See kernel.tests.',
                        'BROKEN': 'The skill itself is not importable: see problems.'}[mode]
    return res


if __name__ == '__main__':
    r = self_check()
    print(json.dumps(r, indent=1, ensure_ascii=False))
    sys.exit({'FULL': 0, 'LIMITED_NO_KERNEL': 1, 'KERNEL_FAULTY': 2, 'BROKEN': 2}[r['mode']])
