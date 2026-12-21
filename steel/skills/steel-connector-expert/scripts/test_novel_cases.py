"""Synthetic multi-step integration cases; no load design, CAD or fabrication approval."""
import unittest,math,copy
from reasoning import bounds,projection,impact,trig_roots
from member_fit import cut
from plate_assembly import validate
from gates import gate,G,D

class Composite(unittest.TestCase):
    def test_asymmetric_lines_and_cut_revision(self):
        # Separate members follow different pitch/offset constraints.
        # Intersection at the locking support face x=120; second plane x=137.
        # Independent 2D calculation uses z(x)=z0+x*tan(angle)+d/cos(angle).
        for b in (12,31,49):
            for a,h,d in [(24,310,45),(-b,350,-30)]:
                ang=math.radians(a)
                u=[math.cos(ang),0,math.sin(ang)]
                n=[-math.sin(ang),0,math.cos(ang)]
                zs=[]
                for x in (120,137):
                    r=projection(dict(O=[0,0,h],O0=[0,0,0],a=[1,0,0],u=u,n=n,X=x,d=d,delta=0))
                    self.assertEqual(r['status'],'SOLVED_PROJECTION_ONLY')
                    self.assertAlmostEqual(r['point'][2],h+x*math.tan(ang)+d/math.cos(ang))
                    zs.append(r['point'][2])
                self.assertAlmostEqual(zs[1]-zs[0],17*math.tan(ang))
                r=cut(dict(units='mm',revision=str(b),origin=[0,0,h],axis=u,section_y=[0,1,0],plane_point=[137,0,0],plane_normal=[1,0,0],retain='positive_station',station_limits=[0,800],section_kind='sharp_rhs',width=70,height=2*abs(d),wall=4,source='synthetic'))
                self.assertEqual(r['status'],'SCOPED_FIT_ONLY')
                expected=[h+137*math.tan(ang)+z/math.cos(ang) for z in (-abs(d),abs(d))]
                z_actual=[v['world'][2] for poly in r['cut_contours'] for v in poly['vertices']]
                self.assertAlmostEqual(min(z_actual),min(expected));self.assertAlmostEqual(max(z_actual),max(expected))
        self.assertEqual(impact({'host':[],'angle':[],'cut':['host','angle'],'drawing':['cut'],'weld':['cut']},['angle'],['host'])['recompute'],['angle','cut','drawing','weld'])

    def test_three_ply_locked_holes(self):
        # Synthetic fork-style parallel plates, middle plate thickness changes.
        # Lock the original bolt axes (world XY), not percentages of new width.
        def make(w,t,rot=25):
            a=math.radians(rot);X=[math.cos(a),math.sin(a),0];Y=[-math.sin(a),math.cos(a),0]
            def point(x,y,z):return [X[0]*x+Y[0]*y,X[1]*x+Y[1]*y,z]
            def plate(id,z,t,W):return dict(id=id,origin=[0,0,z],x=X,y=Y,polygon=[[0,0],[W,0],[W,80],[0,80]],t=t)
            ps=[plate('cheek1',0,8,150),plate('tongue',8,t,w),plate('cheek2',8+t,9,150)]
            ids=[p['id'] for p in ps]
            bs=[dict(id=f'b{i}',start=point(x,40,-6),direction=[0,0,1],length=29+t,diameter=16,plies=ids,holes={id:dict(type='round',diameter=18,edge_min=25) for id in ids}) for i,x in enumerate([38,105])]
            return dict(units='mm',revision=f'{w}-{t}',plates=ps,bolts=bs,welds=[])
        orig=make(150,12);changed=make(132,18)
        for model,t in ((orig,12),(changed,18)):
            r=validate(model);self.assertEqual(r['status'],'SCOPED_GEOMETRY_ONLY')
            for bid in ('b0','b1'):self.assertAlmostEqual(r['geometry']['bolts'][bid]['grip_span_mm'],17+t)
            for p in model['plates']:self.assertEqual(len(r['geometry']['parts'][p['id']]['holes']),2)
        self.assertEqual([b['start'] for b in orig['bolts']],[b['start'] for b in changed['bolts']])
        self.assertEqual(validate(make(126,18))['status'],'FAIL')
        out=bounds(dict(unit='mm',fixed=126,bounds=[dict(id='last hole + external clearance',value=130,side='lower',unit='mm'),dict(id='bounded host width',value=150,side='upper',unit='mm')]))
        self.assertEqual(out['status'],'BLOCKED')
    def test_branch(self):
        # At theta, 50*sin(theta) <= 25 and theta in [0,90] to clear an assumed fixture.
        r=trig_roots(50,0,25,0,90)
        self.assertAlmostEqual(r['roots_deg'][0],30)
        for a,ok in [(29.99,True),(30,True),(30.01,False)]:
            b=bounds(dict(unit='mm',bounds=[dict(id='sweep',value=50*math.sin(math.radians(a)),side='lower',unit='mm'),dict(id='fixture',value=25,side='upper',unit='mm')]))
            self.assertEqual(b['status']!='BLOCKED',ok)
    def test_evidence_revision(self):
        rows=[dict(id=id,status='PASS',revision='r1',evidence='dummy',result='dummy',method='dummy') for id in G+D]
        r={'scope':['GEOMETRY','DESIGN'],'revision':'r1','checks':rows}
        self.assertEqual(gate(r)['status'],'EVIDENCE_FIELDS_COMPLETE_REVIEW_REQUIRED')
        self.assertFalse(gate(r)['design_approved'])
        r['revision']='r2';self.assertEqual(gate(r)['status'],'PARTIAL')
        rows[0]['status']='FAIL';self.assertEqual(gate(r)['status'],'FAIL')
if __name__=='__main__':unittest.main(verbosity=2)
