#!/usr/bin/env python3
"""mutation_check.py - are the tests able to detect the defects they claim to guard against?
Copies the skill to a temp dir, injects one known-bad change at a time (the original audit defects and typical
slips in the new modules) and runs test_unified.py; a mutation is KILLED if the suite fails. Survivors are listed.
python3 -B mutation_check.py"""
import os, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
M = [
 ('ec3_checks.py', 'return w1 + 2 * (1 - beta) * (1 - w1)', 'return w1', 'A2 omega interpolation dropped (v3 defect)'),
 ('ec3_checks.py', '* (2 * h1 / b0 + 4 * math.sqrt(1 - t1 / b0)) / GAMMA["M5"]', '* (2 * h1 / b0 + 4 * math.sqrt(1 - t1 / b0)) / (1 - t1 / b0) / GAMMA["M5"]', 'A3 extra 1/(1-beta) in Table 7.13 (v3 defect)'),
 ('calc.py', '2.8 * e2 / d0 - 1.7', '2.8 * e2 / d0 - 1.2', 'A1 bearing k1 constant wrong'),
 ('calc.py', "return Fb_Rd_full(d, d0, t, e, p, e, p, g, s, hole_factor)", "return Fb_Rd_full(d, d0, t, e, p, 1e9, 1e9, g, s, hole_factor)", 'A1 bearing legacy ignores edge'),
 ('calc.py', "if not 235 <= fyb_ <= 640: raise", "if False: raise", 'A4 alpha_b domain check removed'),
 ('joints.py', 'holes_not_oversized=False):', 'holes_not_oversized=True):', 'A5 anchors counted in oversized holes (v3 defect)'),
 ('ec3_checks.py', '(n_bolts / 2)', 'n_bolts', 'A6 Lb* bolt-row count (v3 defect)'),
 ('ec3_checks.py', 'dm = min(cands)', 'dm = max(cands)', 'A7 punching dm not conservative'),
 ('calc.py', "lever = t_grout > d / 2 + 1e-9", "lever = t_grout > d * 5", 'A9 grout limit removed'),
 ('calc.py', "need('hef', hef, positive=True, lo=40)", "need('hef', hef, positive=True)", 'A10 hef domain check removed'),
 ('cdl.py', "ok = bool(DC.ev(c['expr'], vals))", "ok = True", 'solve ignores constraints'),
 ('cdl.py', "            S = T\n", "            pass\n", 'conflict set not minimised'),
 ('cdl.py', "if Leff < max(30, 6 * a_) - 1e-9:", "if Leff < 0:", 'review weld length rule removed'),
 ('cdl.py', "declared_ok_but_bad = [f for f in F if f['severity'] == 'error' and all(declared.values())]", "declared_ok_but_bad = []", 'review: declared-vs-independent mismatch not reported'),
 ('sections3d.py', "out.append(_box(prefix + '.web', p, -tw / 2, tw / 2,", "out.append(_box(prefix + '.web', p, -tw / 4, tw / 4,", 'web prism thickness wrong'),
 ('select_conn.py', "(fam in MOMENT) == mom", "True", 'selection gate on rotational behaviour removed'),
 ('topologies.py', "/sin(ang)-max(0,{plate_t}*cos(ang)/sin(ang))'", "/sin(ang)'", 'D7 fin offset missing in the skew gap (angle vs 3D)'),
 ('topologies.py', "return f'(gap-min(", "return f'(gap-0*min(", 'D7 flange-tip term removed from the skew gap'),
 ('geomcheck.py', "elif dist < need - 1e-9:", "elif False:", 'D1 spacing between different hole groups removed'),
 ('geomcheck.py', "if dist < (A['d0'] + B['d0']) / 2 - 1e-9:", "if False:", 'D1 overlap between hole groups removed'),
 ('geomcheck.py', "if other != ref:", "if False:", 'D1 through-bolt coaxiality removed'),
 ('geomcheck.py', "if dist < h['d0'] / 2 - 1e-9:", "if False:", 'D2 hole in cut zone removed'),
 ('cdl.py', "if abs(scope.get('ang', 90.0) - 90.0) > 1e-6 and 'ang' not in used:", "if False:", 'angle silently ignored by a definition'),
 ('geomcheck.py', "if comps != 1:", "if False:", 'D2 plate split by cuts removed'),
 ('geomcheck.py', "if not has[to]:", "if False:", 'D3 weld to a missing element removed'),
 ('geomcheck.py', "if face not in vocab:", "if False:", 'D4 face existence check removed'),
 ('anchors.py', "area += L * (b - a)", "area += L * (b - a) * 1.1", 'D5 anchor cone area wrong'),
 ('calc.py', "Ac = _an.cone_area(", "Ac = 1.2 * _an.cone_area(", 'D5 calc.anchor_tension area wrong'),
 ('cdl.py', "add('SCOPE_VALUE', f'scope[{k}]={v!r} is not a finite number')", "pass", 'D6 scope validation removed'),
 ('cdl.py', "or 2 * t >= min(h, b)", "", 'D6 hollow section validation removed'),
 ('cdl.py', "overrides = {**(overrides or {}), **(locked or {})}", "overrides = {**(locked or {}), **(overrides or {})}", 'a locked variable can be overridden by a parameter value'),
 ('strength.py', "e1 = _ray(p, dr, rect)", "e1 = 1e9", 'bearing ignores the real edge distance'),
 ('strength.py', "sx += -Mw * (y - cy) / Jw", "sx += 0", 'weld group ignores the moment'),
 ('strength.py', "fx += -M * (y - cy) / J", "fx += 0", 'bolt group ignores the moment'),
 ('cdl.py', "'d0-d == if(d<=14,1,if(d<=24,2,3))', ref='EN 1090-2 Table 11'),\n                _con('K5'", "'1', ref='EN 1090-2 Table 11'),\n                _con('K5'", 'hole clearance rule removed'),
]
M = [m for m in M if m[3]]
killed, surv = 0, []
for f, old, new, why in M:
    tmp = tempfile.mkdtemp()
    dst = os.path.join(tmp, 'sk'); shutil.copytree(ROOT, dst, ignore=shutil.ignore_patterns('__pycache__'))
    p = os.path.join(dst, 'scripts', f)
    s = open(p, encoding='utf-8').read()
    if old not in s:
        surv.append((why, 'PATTERN NOT FOUND - mutation not applied')); shutil.rmtree(tmp); continue
    open(p, 'w', encoding='utf-8').write(s.replace(old, new, 1))
    fail = False
    for tf in ('test_unified.py', 'test_upgrade.py', 'test_references.py'):
        r = subprocess.run([sys.executable, '-B', tf], cwd=os.path.join(dst, 'scripts'), capture_output=True, text=True)
        if r.returncode != 0:
            fail = True
            break
    if fail: killed += 1
    else: surv.append((why, 'SURVIVED'))
    shutil.rmtree(tmp)
print(f'mutations: {len(M)}  killed: {killed}  survived/not-applied: {len(surv)}')
for w, st in surv: print('  -', st, ':', w)
sys.exit(0 if not surv else 1)
