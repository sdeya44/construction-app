import unittest
import joints as J
class Guard(unittest.TestCase):
    def test_fin_missing_support(self):self.assertEqual(J.fin_plate("IPE300",120)['status'],'PARTIAL')
    def test_unknown_host(self):self.assertEqual(J.brace_gusset_slotted("RHS80x80x4",15,gusset_bolted_to="NONEXISTENT")['status'],'BLOCKED')
    def test_bad_spacing(self):self.assertEqual(J.brace_gusset_slotted("RHS80x80x4",1,p1=24)['status'],'FAIL')
    def test_no_host(self):self.assertEqual(J.brace_gusset_slotted("RHS80x80x4",15)['status'],'PARTIAL')
    def test_negative_brace(self):self.assertEqual(J.brace_gusset_slotted("RHS80x80x4",-1)['status'],'BLOCKED')
    def test_negative_bracket(self):self.assertEqual(J.bracket([(0,0),(0,70)],-1,10)['status'],'BLOCKED')
    def test_overlap_bolts(self):self.assertEqual(J.bracket([(0,0),(0,0)],1,0)['status'],'BLOCKED')
    def test_zero_rows(self):self.assertEqual(J.fin_plate("IPE300",1,n_rows=0)['status'],'BLOCKED')
    def test_anchor_core_clash(self):self.assertEqual(J.base_plate_pinned("HEB200",100,anchors=[(0,0),(95,0)])['status'],'FAIL')
    def test_bad_weld(self):
        r=J.end_plate_moment("IPE360","HEB240",10,10,[402,293,223],a_flange=.1)
        self.assertEqual(r['status'],'FAIL')
        self.assertTrue(any("flange welds" in x["name"] and x["status"]=="FAIL" for x in r["checks"]))
    def test_all_partial(self):
        r=J.fin_plate("IPE300",120,support_t=11,N_tie=50);self.assertEqual(r['status'],'PARTIAL');self.assertFalse(r['design_approved'])
if __name__=='__main__':unittest.main(verbosity=2)
