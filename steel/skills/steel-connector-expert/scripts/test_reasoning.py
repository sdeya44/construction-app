import math,unittest
from reasoning import bounds,trig_roots,projection,impact
class Reasoning(unittest.TestCase):
    def setup_bounds(self):
        return {'unit':'mm','bounds':[{'id':'corner','side':'lower','unit':'mm','value':183.5},{'id':'tool','side':'lower','unit':'mm','value':195.2},{'id':'hole','side':'upper','unit':'mm','value':212.7}]}
    def test_free(self):
        r=bounds(self.setup_bounds());self.assertEqual(r['status'],'FEASIBLE_INTERVAL_NOT_UNIQUE');self.assertEqual(r['lower'],195.2);self.assertIsNone(r['selected'])
    def test_deficit(self):
        s=self.setup_bounds();s['bounds'][2]['value']=188;r=bounds(s);self.assertEqual(r['status'],'BLOCKED');self.assertAlmostEqual(r['deficit'],7.2)
    def test_lock(self):
        s=self.setup_bounds();s['fixed']=192;self.assertEqual(bounds(s)['status'],'BLOCKED')
    def test_tie(self):
        s=self.setup_bounds();s['bounds'][0]['value']=195.2;r=bounds(s);self.assertEqual(sum(x['active'] for x in r['lower_bounds']),2)
    def test_units(self):
        s=self.setup_bounds();s['bounds'][0]['unit']='deg';self.assertEqual(bounds(s)['status'],'BLOCKED')
    def test_roots_multivalued(self):
        r=trig_roots(3,4,4,-180,360);self.assertEqual(len(r['roots_deg']),3)
        for v in r['residuals']:self.assertAlmostEqual(v,0,places=8)
    def test_tangent(self):
        r=trig_roots(5,0,5,0,180);self.assertEqual(len(r['roots_deg']),1);self.assertAlmostEqual(r['roots_deg'][0],90)
    def test_no_root(self):self.assertEqual(trig_roots(1,1,2,-180,180)['status'],'NO_ROOT')
    def test_identical(self):self.assertEqual(trig_roots(0,0,0,0,90)['status'],'IDENTICALLY_TRUE')
    def test_projection_world(self):
        c=math.sqrt(3)/2
        r=projection({'O':[7,0,9],'O0':[3,0,1],'a':[1,0,0],'u':[c,0,.5],'n':[-.5,0,c],'X':125,'d':14,'delta':8})
        self.assertAlmostEqual(r['s'],128/c-8);self.assertAlmostEqual(r['point'][0],128);self.assertAlmostEqual(r['residual'],0)
    def test_projection_singular(self):
        r=projection({'O':[0,0,0],'O0':[0,0,0],'a':[1,0,0],'u':[0,0,1],'n':[1,0,0],'X':1,'d':0,'delta':0});self.assertEqual(r['status'],'BLOCKED')
    def test_impact(self):
        g={'angle':[],'profile':[],'locked_hole':[],'cut':['angle','profile'],'ply':['cut','locked_hole'],'seam':['cut'],'drawing':['ply','seam']}
        r=impact(g,['angle'],['locked_hole']);self.assertEqual(set(r['recompute']),{'angle','cut','ply','seam','drawing'});self.assertIn('locked_hole',r['unchanged'])
    def test_cycle(self):self.assertEqual(impact({'x':['y'],'y':['x']},['x'])['status'],'BLOCKED')
    def test_locked_change(self):self.assertEqual(impact({'x':[]},['x'],['x'])['status'],'BLOCKED')
if __name__=='__main__':unittest.main(verbosity=2)
