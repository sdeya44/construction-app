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
 ('world3d.py', "            if dd > tol:\n                out.append(_issue('error', 'HOLE_MISALIGNED'", "            if dd > 1e9:\n                out.append(_issue('error', 'HOLE_MISALIGNED'", 'W1 hole misalignment not detected (60 mm plate shift)'),
 ('world3d.py', "        iss += check_volumes(W, step)\n        iss += check_bolt_clash(W)", "        pass", 'W2 sampled volumetric/bolt clash fallback removed'),
 ('world3d.py', "        w['effective_length'] = both", "        w['effective_length'] = L", 'W3 weld length after cuts ignored'),
 ('shed_core.py', "        if k in (locked or {}) and v != locked[k]:", "        if False:", 'W4 locked variable can be changed by a given value'),
 ('invent.py', "tested = u is not None and dsg.get('status') == 'PASS_CHECKED_ONLY'", "tested = True", 'W5 unchecked connector ranked with util 0 (defect 3)'),
 ('invent.py', "add('diag_rhs_heb', mk == 'rhs' and hk == 'i'", "add('diag_rhs_heb', False and hk == 'i'", 'W6 SHS diagonal to HEB gets no proposal (defect 1)'),
 ('calc.py', "weld_Rd = guard(weld_Rd, a=('range', 3.0, 20.0),", "weld_Rd = guard(weld_Rd, a=('range', 0.0, 20.0),", 'W7 weld throat below validity limit accepted'),
 ('calc.py', "def _need_grade_b(name, v):\n    if v not in R['bolts']['grades']:", "def _need_grade_b(name, v):\n    if False:", 'W8 unknown bolt grade accepted'),
 ('anchors.py', "            if math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) < min_sep:", "            if False:", 'W9 duplicate anchors accepted'),
 ('strength_world.py', "    if any(list(b['plies']) != list(bolts[0]['plies']) for b in bolts):", "    if False:", 'W10 group with bolts through different plies accepted'),
 ('world3d.py', "            if min(s0_, s1_) < -0.5 or max(s0_, s1_) > b['length'] + 0.5:", "            if False:", 'V1 bolt that does not pass the whole ply thickness accepted (defect 1)'),
 ('world3d.py', "        if b['length'] - last < need - 0.5:", "        if False:", 'V2 no shank room for washer/nut/thread (defect 1)'),
 ('world3d.py', "dd > clr + 1e-6:", "dd > clr + 1e6:", 'V3 hole clearance vs axis offset not checked (defect 2)'),
 ('world3d.py', "            if any(P.in_void(q) or P.clipped(q) for q in rim):", "            if False:", 'V4 cut removing hole material not detected (defect 3)'),
 ('shed_core.py', "                if abs(v - round(v)) > 1e-9:\n                    raise ParamError(f'{k}={v} must be a whole number (a count of bolts/rows)')\n", "                pass\n", 'V5 non-integer bolt count accepted by builders (defect 5)'),
 ('cdl.py', "'code': 'NOT_INTEGER'", "'code': 'NOT_INTEGER_DISABLED_' if False else 'X'", 'V6 NOT_INTEGER code renamed (cdl integer check)'),
 ('occ_engine.py', "            if v > vol_tol:\n                issues.append({'severity': 'error', 'code': 'EXACT_CLASH'", "            if v > 1e12:\n                issues.append({'severity': 'error', 'code': 'EXACT_CLASH'", 'V7 exact clash threshold disabled (defect 7)'),
 ('world3d.py', "        if abs(det - 1.0) > 1e-6 or any(", "        if False and any(", 'V8 transform accepts a reflection / non-rotation'),
 ('profiles.py', "'c'", "'cc'", 'V9 C profile family broken (defect 6)'),
 ('constraints.py', "    if v.get('locked') is not None and v['locked'] != value:", "    if False:", 'V10 a locked value can be changed by change()'),
 ('constraints.py', "    for cid in list(core):\n        rest = [x for x in core if x != cid]\n        if not feasible(rest):\n            core = rest", "    pass", 'V11 conflict core not minimised'),
 ('repair3d.py', "    names = [k for k in cur if k not in locked and (free is None or k in free)]", "    names = [k for k in cur if (free is None or k in free)]", 'V12 repair moves locked parameters'),
 # ---- V4.1 (U*): each one re-introduces a defect that V4.1 fixed; the V4.1 suites must fail
 ('constraints.py', "    n = int(math.floor((hi - lo) / st + 1e-9))", "    n = int(round((hi - lo) / st)); hi = lo + st * n", 'UC1 stepped grid may exceed hi again (V4 defect)'),
 ('constraints.py', "            elif not in_domain(v, sol[v['name']]):", "            elif False:", 'UC2 solution verification ignores the domain'),
 ('constraints.py', "            if st == 'F':\n                continue", "            if st == 'F' and False:\n                continue", 'UC3 interval refutation of boxes switched off'),
 ('constraints.py', "R['proven_infeasible'] = (not R['sols']) and (not R['incomplete']) and R['eval_errors'] == 0 and R['unresolved'] == 0", "R['proven_infeasible'] = (not R['sols'])", 'UC4 infeasibility claimed without proof'),
 ('loadmatch.py', "    rep['blocked'] = any(i['severity'] == 'error' for i in rep['issues'])", "    rep['blocked'] = False", 'UL1 load matching never blocks'),
 ('loadmatch.py', "        if key not in req:\n            h = _hint(key, req)\n            rep['unknown'].append(key)", "        if key not in req:\n            continue\n            h = _hint(key, req)\n            rep['unknown'].append(key)", 'UL2 unknown load id silently ignored (D01 defect)'),
 ('loadmatch.py', "        if key not in loads:\n            rep['missing'].append(key)", "        if key not in loads:\n            continue\n            rep['missing'].append(key)", 'UL3 missing load silently treated as no load'),
 ('loadmatch.py', "    return bool(b) and b.get('signature') == signature(res)", "    return bool(b)", 'UL4 stale strength result accepted as current'),
 ('inputcheck.py', "    if v != int(v):\n        raise InputError('NOT_INTEGER'", "    if False:\n        raise InputError('NOT_INTEGER'", 'UI1 fractional count silently truncated (rows=1.7 defect)'),
 ('world3d.py', "'volume_exact': level == 'EXACT_SOLIDS'", "'volume_exact': bool(kernel)", 'UK1 volume_exact claimed whenever a kernel exists'),
 ('world3d.py', "    if exact is True and not kernel_ok:", "    if False:", 'UK2 exact verification not blocked without a working kernel'),
 ('world3d.py', "    kernel_ok = bool(kernel and st.get('ok'))", "    kernel_ok = bool(kernel)", 'UK3 kernel self-test result ignored'),
 ('cdl_world.py', "c.axial(pid, F, 0.0, float(ref['across']), float(ref['along']), role='fin')\n    c.bolts('B1', F.ey, extra=['beam.web'])\n    for pid in ('P1', 'P2'):\n        pl, ref", "c.axial(pid, F, 0.0, float(ref['across']), 0.0, role='fin')\n    c.bolts('B1', F.ey, extra=['beam.web'])\n    for pid in ('P1', 'P2'):\n        pl, ref", 'UT1 double_fin ignores ref.along (the displaced plate is not placed)'),
 ('cdl_world.py', "                if drill_extra:", "                if False:", 'UT2 member/host plies get no hole at the bolt'),
 ('adapt.py', "    if spatial and member is not None:", "    if False:", 'UT3 adapt.verify does not use the central geometric check'),
 ('cdl_world.py', "out['geometry_verified'] = chk['status'] == 'PASS_SCOPED' and pl['status'] == 'PLACED'", "out['geometry_verified'] = chk['status'] == 'PASS_SCOPED'", 'UT4 a partial placement claimed as verified'),
 ('world3d.py', "    e = (sl - h['d']) / 2.0", "    e = 0.0", 'UT5 slotted holes treated as round holes')
]
M = [m for m in M if m[3]]
NEW = {'occ_engine.py', 'profiles.py', 'constraints.py', 'repair3d.py', 'node3d.py', 'world3d.py', 'shed_core.py', 'shed.py', 'shed_strength.py', 'strength_world.py', 'invent.py', 'calc.py', 'anchors.py', 'ec3_checks.py'}
NEW_MARK = ('W1 ', 'W2 ', 'W3 ', 'W4 ', 'W5 ', 'W6 ', 'W7 ', 'W8 ', 'W9 ', 'W10 ')
only = sys.argv[1] if len(sys.argv) > 1 else ''
M = [m for m in M if m[3].startswith(only)]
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
    v4 = why.startswith('V')
    UT = {'UC': ('test_v41_constraints.py',), 'UL': ('test_v41_loads.py',), 'UI': ('test_v41_inputs.py',), 'UK': ('test_v41_kernel.py',), 'UT': ('test_v41_topologies.py',)}
    tests = UT[why[:2]] if why.startswith('U') else ('test_v4_geometry.py', 'test_v4_defects.py', 'test_v4_constraints.py', 'test_v4_param.py', 'test_v4_nodes.py') if v4 else \
            (('test_shed.py',) if f in NEW else ()) + ('test_unified.py', 'test_upgrade.py', 'test_references.py')
    for tf in tests:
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
