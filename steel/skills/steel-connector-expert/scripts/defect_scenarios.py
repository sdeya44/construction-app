#!/usr/bin/env python3
"""defect_scenarios.py <scripts_dir> - the seven defects of the independent review (section 7), expressed ONLY through APIs that exist in the
old trees as well, so the SAME scenario can be run on the old version (it must NOT detect: that proves the test sees the defect) and on the new one
(it must detect). Prints one JSON object {id: {'detected': bool, 'how': str}}. 'detected' = the tree raised an error / reported a failure for the
faulty input; 'unsupported' counts as NOT detected."""
import json, math, os, sys
sys.path.insert(0, os.path.abspath(sys.argv[1]))
OUT = {}


def rec(i, ok, how):
    OUT[i] = {'detected': bool(ok), 'how': how}


def lap(bolt_len=80.0, hole_b=22.0, shift=(0, 0, 0), bolt_u=50.0, d=20.0, void=None, clip=None):
    import world3d as W3
    W = W3.World()
    W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(200, 100), 10, holes=[{'u': 50, 'v': 50, 'd': hole_b}], voids=void or [], clips=clip or []))
    W.add(W3.Part('B', 'plate', (0, 0, 10), (1, 0, 0), (0, 1, 0), W3.rect_polygon(200, 100), 10, holes=[{'u': 50, 'v': 50, 'd': hole_b}]))
    W.bolt('b', (bolt_u, 50, -30), (0, 0, 1), bolt_len, d, ['A', 'B'])
    W.translate_part('B', shift)
    return W


def errs(W):
    import world3d as W3
    try:
        r = W3.check(W)
    except Exception as e:                       # an exception is a refusal, not a clean pass
        return ['EXC:' + type(e).__name__]
    return r['errors']


try:
    import world3d
    HAS_WORLD = True
except Exception:
    HAS_WORLD = False

# 1 short bolt: plies A (z0..10) and B (z10..20); bolt from z=-30 with length 45 reaches z=15 -> ends INSIDE ply B
if HAS_WORLD:
    e = errs(lap(bolt_len=45.0))
    rec('1_short_bolt', any(c in e for c in ('BOLT_SHORT', 'HOLE_MISALIGNED')) and 'HOLE_MISALIGNED' not in [] and ('BOLT_SHORT' in e), f'errors={e}')
else:
    rec('1_short_bolt', False, 'no world geometry in this version: bolt length never checked against the plies')

# 2 hole 13 mm for bolt 12 mm, axis 0.9 mm off the hole centre
if HAS_WORLD:
    e = errs(lap(hole_b=13.0, d=12.0, bolt_u=50.9))
    rec('2_hole13_bolt12_dev0.9', any(c in e for c in ('HOLE_CLEARANCE', 'EXACT_BOLT_INTERFERENCE')), f'errors={e}')
else:
    rec('2_hole13_bolt12_dev0.9', False, 'no world geometry in this version')

# 3 a cut (void box) removes material at the hole
if HAS_WORLD:
    e = errs(lap(void=[(40, 40, -1, 52, 70, 11)]))
    rec('3_cut_through_hole', any(c in e for c in ('HOLE_CUT', 'HOLE_IN_CUT')), f'errors={e}')
else:
    rec('3_cut_through_hole', False, 'no world geometry in this version')

# 4 one of two plates moved 60 mm: detected by the geometry mechanism of THAT version
try:
    if HAS_WORLD:
        e = errs(lap(shift=(60, 0, 0)))
        rec('4_plate_shift_60', 'HOLE_MISALIGNED' in e, f'errors={e}')
    else:
        import plate_assembly as PA
        def pl(i, o):
            return {'id': i, 'origin': list(o), 'x': [1, 0, 0], 'y': [0, 1, 0], 'polygon': [[0, 0], [200, 0], [200, 100], [0, 100]], 't': 10}
        model = {'units': 'mm', 'revision': 'r0', 'plates': [pl('A', (0, 0, 0)), pl('B', (-60, 0, 10))],
                 'bolts': [{'id': 'b', 'start': [50, 50, -30], 'direction': [0, 0, 1], 'length': 80, 'diameter': 20, 'plies': ['A', 'B'],
                            'holes': {'A': {'type': 'round', 'diameter': 22, 'edge_min': 26}, 'B': {'type': 'round', 'diameter': 22, 'edge_min': 26}}}], 'welds': []}
        r = PA.validate(model)
        bad = [c['id'] for c in r.get('checks', []) if c['status'] == 'FAIL']
        rec('4_plate_shift_60', any('align' in c or 'hole' in c for c in bad), f'failing checks={bad}; status={r.get("status")}')
except Exception as ex:
    rec('4_plate_shift_60', False, 'EXC ' + type(ex).__name__ + ': ' + str(ex)[:120])

# 5 number of bolts 2.7
try:
    import cdl
    det = cdl.family_fin_plate(d=20, rows=2.7)
    r = cdl.solve(det, cdl.section_scope('IPE300', 'HEB300', 90))
    rec('5_bolt_count_2.7', r['status'] == 'BLOCKED', f"status={r['status']} rows={r.get('values', {}).get('rows')}")
except Exception as ex:
    rec('5_bolt_count_2.7', True, 'refused: ' + type(ex).__name__)

# 6 C and Z profiles
ok = True
how = []
try:
    import cdl
    for s in ('C150x65x20x2.5', 'Z200x70x20x2.0'):
        p = cdl.parse_section(s)
        how.append(f"{s}->{p['kind']}")
    import world3d as W3
    for s in ('C150x65x20x2.5', 'Z200x70x20x2.0'):
        ps = W3.member_parts('M', s, (0, 0, 0), (1, 0, 0), (0, 1, 0), 300)
        how.append(f'{s}:{len(ps)} parts')
except Exception as ex:
    ok = False
    how.append(type(ex).__name__ + ': ' + str(ex)[:80])
rec('6_C_Z_profiles', ok, '; '.join(how))

# 7 small clash invisible to sampling: plate C overlaps A by 0.2 mm over its full area (sampling inset 0.3 mm, step 6 mm)
if HAS_WORLD:
    import world3d as W3
    W = W3.World()
    W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(100, 100), 10))
    W.add(W3.Part('C', 'plate', (0, 0, 9.8), (1, 0, 0), (0, 1, 0), W3.rect_polygon(100, 100), 10))
    e = errs(W)
    rec('7a_clash_0.2mm_whole_face', any(c in e for c in ('VOLUME_CLASH', 'EXACT_CLASH')), f'errors={e}')
    W = W3.World()
    W.add(W3.Part('A', 'plate', (0, 0, 0), (1, 0, 0), (0, 1, 0), W3.rect_polygon(100, 100), 10))
    W.add(W3.Part('C', 'plate', (47, 47, 3), (1, 0, 0), (0, 1, 0), W3.rect_polygon(4, 4), 4))      # 4x4x4 mm lump inside A
    e = errs(W)
    rec('7b_clash_4mm_lump', any(c in e for c in ('VOLUME_CLASH', 'EXACT_CLASH')), f'errors={e}')
else:
    rec('7a_clash_0.2mm_whole_face', False, 'no volumetric check in this version')
    rec('7b_clash_4mm_lump', False, 'no volumetric check in this version')
print(json.dumps(OUT))
