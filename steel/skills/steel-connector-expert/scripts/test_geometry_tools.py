"""Synthetic positive/negative regressions; no structural certification."""
import os,sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import unittest,copy,math,random
import parametrics as P
from plate_assembly import validate
from examples_geometry import model
from member_fit import cut
class Parametric(unittest.TestCase):
    def setUp(self):
        self.p={'a':{'role':'input','value':4,'unit':'mm','source':'test'},'b':{'role':'derived','expr':'2*a+1','unit':'mm','source':'test'},'locked':{'role':'fixed','value':3,'unit':'mm','source':'test'}}
    def test_revision(self):
        self.assertEqual(P.resolve(self.p,{'a':5})['values']['b'],11)
    def test_lock(self):self.assertEqual(P.resolve(self.p,{'locked':2})['status'],'BLOCKED')
    def test_cycle(self):
        self.p['b']['expr']='b+1';self.assertEqual(P.resolve(self.p)['status'],'BLOCKED')
    def test_code(self):
        self.p['b']['expr']="__import__('os')";self.assertEqual(P.resolve(self.p)['status'],'BLOCKED')
    def test_division(self):
        self.p['b']['expr']='1/0';self.assertEqual(P.resolve(self.p)['status'],'BLOCKED')
    def test_constraint(self):
        self.assertEqual(P.resolve(self.p,constraints=[{'id':'x','left':'b','op':'<=','right':'3'}])['status'],'FAIL')
    def test_unknown(self):self.assertEqual(P.resolve(self.p,{'absent':9})['status'],'BLOCKED')
    def test_trig(self):self.assertAlmostEqual(P.expr('sin(rad(30))',lambda _:None),.5)
class Geometry(unittest.TestCase):
    def test_valid(self):
        r=validate(model());self.assertEqual(r['status'],'SCOPED_GEOMETRY_ONLY')
        self.assertAlmostEqual(r['geometry']['bolts']['b0']['grip_span_mm'],18)
        self.assertEqual(len(r['geometry']['parts']['A']['holes']),2)
    def test_rotation_revision(self):
        r=validate(model(47,130,12,'r2'));self.assertEqual(r['status'],'SCOPED_GEOMETRY_ONLY')
        self.assertAlmostEqual(r['geometry']['bolts']['b1']['grip_span_mm'],22)
        self.assertAlmostEqual(r['geometry']['parts']['B']['holes'][1]['local_xy'][0],105)
    def test_width_conflict(self):self.assertEqual(model(width=49)['status'],'BLOCKED')
    def test_collision(self):
        m=model();m['plates'][1]['origin'][2]=9;self.assertEqual(validate(m)['status'],'FAIL')
    def test_off_center(self):
        m=model();m['bolts'][0]['start'][0]=4;self.assertEqual(validate(m)['status'],'FAIL')
    def test_missing_ply(self):
        m=model();m['bolts'][0]['plies']=['A'];m['bolts'][0]['holes'].pop('B');self.assertEqual(validate(m)['status'],'FAIL')
    def test_extra_declared_hole(self):
        m=model();m['bolts'][0]['holes'].pop('B');self.assertEqual(validate(m)['status'],'BLOCKED')
    def test_axis_oblique(self):
        m=model();m['bolts'][0]['direction']=[0.1,0,1];self.assertEqual(validate(m)['status'],'FAIL')
    def test_overlap_openings(self):
        m=model();m['bolts'][1]['start']=m['bolts'][0]['start'];self.assertEqual(validate(m)['status'],'FAIL')
    def test_bad_frame(self):
        m=model();m['plates'][0]['y']=[1,0,0];self.assertEqual(validate(m)['status'],'BLOCKED')
    def test_bad_contour(self):
        m=model();m['plates'][0]['polygon']=[[0,0],[100,60],[100,0],[0,60]];self.assertEqual(validate(m)['status'],'BLOCKED')
    def test_weld_contact(self):
        m=model();m['welds']=[{'id':'w','a':'A','b':'B','start':[0,0,10],'end':[100,0,10]}];self.assertEqual(validate(m)['status'],'SCOPED_GEOMETRY_ONLY')
        m['welds'][0]['end'][2]=11;self.assertEqual(validate(m)['status'],'FAIL')
    def test_weld_hole(self):
        m=model();m['welds']=[{'id':'w','a':'A','b':'B','start':[0,30,10],'end':[100,30,10]}];self.assertEqual(validate(m)['status'],'FAIL')
    def test_metamorphic(self):
        rng=random.Random(58)
        for i in range(40):
            w=rng.uniform(85,250);t=rng.uniform(3,30);a=rng.uniform(-179,179)
            r=validate(model(a,w,t,str(i)))
            self.assertEqual(r['status'],'SCOPED_GEOMETRY_ONLY')
            self.assertAlmostEqual(r['geometry']['bolts']['b0']['grip_span_mm'],10+t)
class MemberFit(unittest.TestCase):
    def spec(self,b=80,theta=40):
        a=math.radians(theta)
        return {'revision':'r','units':'mm','origin':[0,0,0],'axis':[math.cos(a),0,math.sin(a)],'section_y':[0,1,0],'plane_point':[100,0,0],'plane_normal':[1,0,0],'retain':'positive_station','station_limits':[0,1000],'section_kind':'sharp_rhs','width':80,'height':b,'wall':4,'source':'synthetic idealized'}
    def test_fit(self):
        r=cut(self.spec());self.assertEqual(r['status'],'SCOPED_FIT_ONLY')
        self.assertAlmostEqual(r['station_max']-r['station_min'],80*math.tan(math.radians(40)))
        for c in r['cut_contours']:
            for v in c['vertices']:self.assertAlmostEqual(v['world'][0],100)
    def test_profile_change(self):
        a,b=cut(self.spec()),cut(self.spec(120))
        self.assertGreater(b['station_max']-b['station_min'],a['station_max']-a['station_min'])
    def test_angle_change(self):
        r=cut(self.spec(theta=60));self.assertAlmostEqual(r['station_max']-r['station_min'],80*math.tan(math.radians(60)))
    def test_parallel(self):self.assertEqual(cut(self.spec(theta=90))['status'],'BLOCKED')
    def test_insufficient_length(self):
        s=self.spec();s['station_limits']=[0,100];self.assertEqual(cut(s)['status'],'FAIL')
if __name__=='__main__':unittest.main()
