"""Synthetic plate-lap example, not construction dimensions or strength."""
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import math,json
from parametrics import resolve
from plate_assembly import validate
def model(angle=0, width=100, thickness=8, revision='r0'):
    p={
      'width':{'role':'input','value':width,'unit':'mm','source':'synthetic','min':1},
      't':{'role':'input','value':thickness,'unit':'mm','source':'synthetic','min':1},
      'angle':{'role':'input','value':angle,'unit':'deg','source':'synthetic'},
      'edge':{'role':'fixed','value':25,'unit':'mm','source':'synthetic'},
      'pitch':{'role':'derived','expr':'width-2*edge','unit':'mm','source':'synthetic bounds','min':1}}
    v=resolve(p,constraints=[{'id':'pitch','left':'pitch','op':'>=','right':'20'}])
    if v['status']!='RESOLVED_SCALAR_ONLY':return v
    s=v['values']; W=s['width'];T=s['t'];a=math.radians(angle)
    X=[math.cos(a),math.sin(a),0];Y=[-math.sin(a),math.cos(a),0]
    def point(u,v,z):return [X[0]*u+Y[0]*v,X[1]*u+Y[1]*v,z]
    def plate(id,z,t):
        return {'id':id,'origin':[0,0,z],'x':X,'y':Y,'polygon':[[0,0],[W,0],[W,60],[0,60]],'t':t}
    plates=[plate('A',0,10),plate('B',10,T)]
    bolts=[{'id':f'b{i}','start':point(u,30,-5),'direction':[0,0,1],'length':10+T+10,'diameter':12,'plies':['A','B'],'holes':{p:{'diameter':14,'type':'round','edge_min':s['edge']} for p in ('A','B')}} for i,u in enumerate([s['edge'],W-s['edge']])]
    # Weld omitted intentionally; this is a bolted lap concept only.
    return {'units':'mm','revision':revision,'plates':plates,'bolts':bolts,'welds':[]}
if __name__=='__main__':
    for a,w,t,rev in [(0,100,8,'r0'),(32,130,12,'r1'),(-40,48,12,'r2')]:
        m=model(a,w,t,rev)
        print(json.dumps({'case':rev,'report':validate(m) if 'plates' in m else m},allow_nan=False))
