#!/usr/bin/env python3
"""v41_differential.py - before / after proof of the V4.1 defects: every scenario runs in a FRESH interpreter against the ORIGINAL V4 scripts and against the V4.1 scripts
and reports whether the defective behaviour is present ('bad' = the defect is still there).

  python3 -B v41_differential.py <V4_scripts_dir> <V4.1_scripts_dir> [out.json]

Expected: every DEFECT scenario is bad=True on V4 and bad=False on V4.1; GUARD scenarios (C4, L3, I2: V4 already refused correctly) are bad=False on both (otherwise the exit code is 1). The scenarios use only APIs that exist in BOTH versions, so a
difference is a difference of behaviour, not of API."""
import json, os, subprocess, sys

SCENARIOS = [
 ('C1', 'constraints', 'continuous x in [0,10], x>=3.2 and x<=3.3 is solvable', '''
import constraints as C
def scenario():
    r = C.solve({'vars': [{'name': 'x', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 5}], 'constraints': [{'id': 'a', 'expr': 'x>=3.2'}, {'id': 'b', 'expr': 'x<=3.3'}]})
    return {'observed': r['status'], 'bad': r['status'] in ('NO_SOLUTION',)}
'''),
 ('C2', 'constraints', 'stepped input lo=6 hi=15 step=5, t>=16 must NOT return a value above hi', '''
import constraints as C
def scenario():
    r = C.solve({'vars': [{'name': 't', 'kind': 'input', 'lo': 6, 'hi': 15, 'step': 5, 'default': 10}], 'constraints': [{'id': 'a', 'expr': 't>=16'}]})
    sols = r.get('solutions') or []
    vals = [s.get('t') if isinstance(s, dict) and 't' in s else (s.get('values', {}).get('t') if isinstance(s, dict) else None) for s in sols]
    return {'observed': [r['status'], vals], 'bad': any(v is not None and v > 15 for v in vals) or r['status'] == 'UNIQUE'}
'''),
 ('C3', 'constraints', 'nonlinear continuous x*x>=2 and x*x<=2.05 on [0,10] is solvable', '''
import constraints as C
def scenario():
    r = C.solve({'vars': [{'name': 'x', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 5}], 'constraints': [{'id': 'a', 'expr': 'x*x>=2'}, {'id': 'b', 'expr': 'x*x<=2.05'}]})
    return {'observed': r['status'], 'bad': r['status'] == 'NO_SOLUTION'}
'''),
 ('C4', 'constraints', 'a locked value outside its domain is not silently accepted', '''
import constraints as C
def scenario():
    try:
        r = C.solve({'vars': [{'name': 'x', 'kind': 'input', 'lo': 0, 'hi': 10, 'default': 5, 'locked': 50}], 'constraints': [{'id': 'a', 'expr': 'x>=1'}]})
        return {'observed': r['status'], 'bad': r['status'] in ('UNIQUE', 'MULTIPLE')}
    except Exception as e:
        return {'observed': 'EXC ' + type(e).__name__, 'bad': False}
'''),
 ('L1', 'load matching', 'D01 with loads {"D1":50000,"D-2":400000}: the unknown id must not be ignored', '''
import copy, new_connectors as N
def scenario():
    s = copy.deepcopy(N.SPECS[0]); s['loads'] = {'D1': 50000, 'D-2': 400000}
    r = N.build(s)
    st = (r.get('strength') or {})
    return {'observed': [r['status'], st.get('status'), st.get('max_util')], 'bad': str(st.get('status')) in ('PASS_CHECKED_ONLY',) or r['status'] in ('PASS_CHECKED_ONLY',)}
'''),
 ('L2', 'load matching', 'D01 with a MISSING load (only D1 given) must not pass', '''
import copy, new_connectors as N
def scenario():
    s = copy.deepcopy(N.SPECS[0]); s['loads'] = {'D1': 50000}
    r = N.build(s)
    st = (r.get('strength') or {})
    return {'observed': [r['status'], st.get('status'), st.get('max_util')], 'bad': str(st.get('status')) in ('PASS_CHECKED_ONLY',) or r['status'] in ('PASS_CHECKED_ONLY',)}
'''),
 ('L3', 'load matching', 'a non-numeric load is refused cleanly (no crash, no pass)', '''
import copy, new_connectors as N
def scenario():
    s = copy.deepcopy(N.SPECS[0]); s['loads'] = {'D1': 'abc', 'D2': 400000}
    try:
        r = N.build(s)
        st = (r.get('strength') or {})
        return {'observed': [r['status'], st.get('status')], 'bad': str(st.get('status')) in ('PASS_CHECKED_ONLY',)}
    except Exception as e:
        return {'observed': 'EXC ' + type(e).__name__, 'bad': not isinstance(e, ValueError)}
'''),
 ('I1', 'input validation', 'node3d rows=1.7 must be refused, not silently converted', '''
import copy, new_connectors as N
def scenario():
    s = copy.deepcopy(N.SPECS[0])
    for e in s['elements']:
        e['rows'] = 1.7
    try:
        r = N.build(s, with_loads=False)
        return {'observed': r['status'], 'bad': True}
    except Exception as e:
        return {'observed': 'EXC ' + type(e).__name__ + ': ' + str(e)[:80], 'bad': False}
'''),
 ('I2', 'input validation', 'node3d n=2.7 bolts must be refused, not rounded', '''
import copy, new_connectors as N
def scenario():
    s = copy.deepcopy(N.SPECS[0])
    for e in s['elements']:
        e['n'] = 2.7
    try:
        r = N.build(s, with_loads=False)
        return {'observed': r['status'], 'bad': True}
    except Exception as e:
        return {'observed': 'EXC ' + type(e).__name__, 'bad': False}
'''),
 ('G1', 'geometry', 'double_fin: plate P2 displaced 60 mm through ref.along, checked with adapt.verify (old interface)', '''
import adapt, cdl, topologies as T
def scenario():
    b, kw, m, h = T.catalogue()['double_fin']
    det = b(**kw)
    for o in det['ops']:
        if o.get('id') == 'P2':
            o['ref']['along'] = '60'
    try:
        v = adapt.verify(det, cdl.section_scope(m, h, 90), member=m, host=h)
    except TypeError:
        v = adapt.verify(det, cdl.section_scope(m, h, 90))
    return {'observed': v['status'], 'bad': v['status'] == 'OK'}
'''),
 ('G2', 'geometry', 'number of CDL topologies placed in the shared 3D world (21 required)', '''
def scenario():
    try:
        import cdl_world
        n = len(cdl_world.BUILDERS)
    except ImportError:
        import cdl_bridge
        n = 1
    return {'observed': n, 'bad': n < 21}
'''),
 ('K1', 'cad kernel', 'a failing boolean operation must never give volume_exact=True / a pass', '''
import world3d as W3, occ_engine as OCC
def scenario():
    if not OCC.available():
        return {'observed': 'no kernel in this environment', 'bad': None}
    class Dead:
        def __init__(self, *a): pass
        def IsDone(self): return False
        def Shape(self): raise RuntimeError('dead')
    W = W3.World()
    W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
    W.add(W3.Part('B', 'plate', (5, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
    orig = OCC.BRepAlgoAPI_Common
    OCC.BRepAlgoAPI_Common = Dead
    try:
        r = W3.check(W)
        return {'observed': [r['status'], r['volume_exact'], r['errors']], 'bad': bool(r['volume_exact']) or r['status'] == 'PASS_SCOPED'}
    except Exception as e:
        return {'observed': 'EXC ' + type(e).__name__, 'bad': True}
    finally:
        OCC.BRepAlgoAPI_Common = orig
'''),
 ('K2', 'cad kernel', 'a lying kernel (wrong volumes) must not be trusted as exact', '''
import world3d as W3, occ_engine as OCC
def scenario():
    if not OCC.available():
        return {'observed': 'no kernel in this environment', 'bad': None}
    W = W3.World()
    W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
    W.add(W3.Part('B', 'plate', (5, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(40, 40), 10))
    orig = OCC._vol
    OCC._vol = lambda shape: 0.0
    try:
        r = W3.check(W)
        return {'observed': [r['status'], r['volume_exact'], r['errors']], 'bad': bool(r['volume_exact']) and r['status'] == 'PASS_SCOPED'}
    except Exception as e:
        return {'observed': 'EXC ' + type(e).__name__, 'bad': True}
    finally:
        OCC._vol = orig
'''),
]


GUARDS = {'C4', 'L3', 'I2'}                        # V4 was already correct here: these scenarios are regression GUARDS (must stay good), not defects


def run(scripts, code):
    prog = "import sys, json\nsys.path.insert(0, %r)\n%s\nprint('@@' + json.dumps(scenario(), default=str))\n" % (scripts, code)
    p = subprocess.run([sys.executable, '-B', '-c', prog], cwd=scripts, capture_output=True, text=True, timeout=600)
    for line in p.stdout.splitlines():
        if line.startswith('@@'):
            return json.loads(line[2:])
    return {'observed': 'CRASH: ' + (p.stderr.strip().splitlines() or ['?'])[-1][:200], 'bad': True}


def main(old, new, out=None):
    rows, ok = [], True
    for sid, area, title, code in SCENARIOS:
        a, b = run(old, code), run(new, code)
        guard = sid in GUARDS
        if guard:
            good = (a['bad'] is False) and (b['bad'] is False)
        else:
            good = (a['bad'] is True or a['bad'] is None) and b['bad'] is False if b['bad'] is not None else True
        if a['bad'] is None:                                  # kernel scenarios on a machine without the kernel are NOT counted as proven
            good = None
        ok = ok and (good is not False)
        rows.append({'id': sid, 'kind': 'guard (V4 already correct)' if guard else 'defect', 'area': area, 'scenario': title, 'v4': a, 'v41': b, 'defect_present_in_v4': a['bad'], 'defect_present_in_v41': b['bad'], 'proven': good})
        print(f"{sid:3s} {'guard' if guard else 'defect':6s} {area:18s} V4 bad={a['bad']!s:5s} V4.1 bad={b['bad']!s:5s} {'PROVEN' if good else ('NOT-RUN' if good is None else 'NOT PROVEN')}  {title}")
    doc = {'note': 'bad=True means the defective behaviour is present. Each scenario runs in a fresh interpreter. V4 = untouched commit 69bb424, V4.1 = this tree.', 'scenarios': rows,
           'all_proven': all(r['proven'] for r in rows if r['proven'] is not None), 'not_run': [r['id'] for r in rows if r['proven'] is None]}
    if out:
        json.dump(doc, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return 0 if ok else 1


if __name__ == '__main__':
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else None))
