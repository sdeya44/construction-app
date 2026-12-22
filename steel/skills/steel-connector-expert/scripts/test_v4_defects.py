#!/usr/bin/env python3
"""test_v4_defects.py - section 7: the seven defects of the independent review. defect_scenarios.py is ONE file executed against a given scripts directory
(in a subprocess, so no module is shared). This test (a) runs it on THIS tree: every defect must now be detected; (b) checks the stored evidence
references/old_vs_new.json, produced by running the same file on the previous versions (v2 commit 8b2dad8, v3 commit 7d086ad): the defect must have been
MISSED there (otherwise the test would prove nothing); (c) re-runs the old trees live when they are checked out next to this one (/tmp/old_v2, /tmp/old_v3)."""
import json, os, subprocess, sys, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
EVID = os.path.join(HERE, '..', 'references', 'old_vs_new.json')
OLD = {'v2 (8b2dad8)': '/tmp/old_v2/steel/skills/steel-connector-expert/scripts', 'v3 (7d086ad)': '/tmp/old_v3/steel/skills/steel-connector-expert/scripts'}
DEFECTS = ['1_short_bolt', '2_hole13_bolt12_dev0.9', '3_cut_through_hole', '4_plate_shift_60', '5_bolt_count_2.7', '6_C_Z_profiles', '7a_clash_0.2mm_whole_face', '7b_clash_4mm_lump']
# which defects each old version is KNOWN to have missed (v3 introduced the world-model plate/hole alignment check)
MISSED_BY = {'v2 (8b2dad8)': set(DEFECTS), 'v3 (7d086ad)': set(DEFECTS) - {'4_plate_shift_60'}}


def run(scripts_dir):
    import tempfile, shutil
    with tempfile.TemporaryDirectory() as td:                                 # run from an empty directory: no accidental import of this tree
        shutil.copy(os.path.join(HERE, 'defect_scenarios.py'), os.path.join(td, 'ds.py'))
        r = subprocess.run([sys.executable, '-B', 'ds.py', scripts_dir], capture_output=True, text=True, cwd=td, timeout=600)
    return json.loads(r.stdout.strip().splitlines()[-1])


class Defects(unittest.TestCase):
    def test_all_defects_detected_now(self):
        res = run(HERE)
        self.assertEqual(sorted(res), sorted(DEFECTS))
        for k in DEFECTS:
            self.assertTrue(res[k]['detected'], (k, res[k]))

    def test_stored_evidence_shows_old_versions_missed_them(self):
        ev = json.load(open(EVID, encoding='utf-8'))['results']
        for ver, missed in MISSED_BY.items():
            for k in DEFECTS:
                self.assertEqual(not ev[ver][k]['detected'], k in missed, (ver, k, ev[ver][k]))
        for k in DEFECTS:
            self.assertTrue(ev['v4 (this tree)'][k]['detected'], k)

    def test_old_trees_live_when_available(self):
        ran = 0
        for ver, path in OLD.items():
            if not os.path.isdir(path):
                continue
            res = run(path)
            for k in DEFECTS:
                self.assertEqual(not res[k]['detected'], k in MISSED_BY[ver], (ver, k, res[k]))
            ran += 1
        if not ran:
            self.skipTest('old versions are not checked out here (evidence file used instead)')

    def test_each_defect_has_its_own_regression_test_in_the_suites(self):
        import test_v4_geometry, test_v4_param
        names = ' '.join(dir(test_v4_geometry.Geometry) + dir(test_v4_param.Param))
        for needle in ('short_bolts', 'hole_axes', 'cuts_through_holes', 'whole_numbers', 'clashes'):
            self.assertIn(needle, names)


if __name__ == '__main__':
    unittest.main(verbosity=1)
