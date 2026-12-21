"""Scoped convex planar-prism assembly checker, mm; NOT a B-rep or strength solver."""
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import math,json,sys,itertools
from numbers import Real
T=1e-7
def scalar(x):
    if isinstance(x,bool) or not isinstance(x,Real) or not math.isfinite(x) or abs(x)>1e9: raise ValueError('invalid coordinate')
    return float(x)
def vec(v,n=3):
    if not isinstance(v,(tuple,list)) or len(v)!=n: raise ValueError('invalid vector')
    return tuple(scalar(x) for x in v)
def add(a,b): return tuple(x+y for x,y in zip(a,b))
def sub(a,b): return tuple(x-y for x,y in zip(a,b))
def mul(a,s): return tuple(x*s for x in a)
def dot(a,b): return sum(x*y for x,y in zip(a,b))
def cross(a,b): return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def norm(v): return math.sqrt(dot(v,v))
def unit(v):
    l=norm(v)
    if l<T: raise ValueError('zero direction')
    return mul(v,1/l)
def signed2(a,b,p): return ((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/norm(sub(b,a))
class Plate:
    def __init__(self,d):
        self.id=d['id']; self.o=vec(d['origin']); self.x=unit(vec(d['x'])); self.y=unit(vec(d['y']))
        if not isinstance(self.id,str) or not self.id: raise ValueError('invalid id')
        if abs(dot(self.x,self.y))>T: raise ValueError('nonorthogonal frame')
        self.z=unit(cross(self.x,self.y))
        self.poly=[vec(p,2) for p in d['polygon']]
        self.t=scalar(d['t'])
        if self.t<=T or len(self.poly)<3 or len(self.poly)>200: raise ValueError('invalid thickness/polygon')
        self.seg=list(zip(self.poly,self.poly[1:]+self.poly[:1]))
        # Strictly convex CCW, no duplicates, no star/self intersection.
        for a,b in self.seg:
            if norm(sub(b,a))<T or any(signed2(a,b,c)<=T for c in self.poly if c!=a and c!=b): raise ValueError('strict convex CCW polygon required '+self.id)
        if len(set(self.poly))!=len(self.poly): raise ValueError('duplicate vertices')
        self.vertices=[self.world((u,v,w)) for w in (0,self.t) for u,v in self.poly]
        self.edges=[unit(add(mul(self.x,b[0]-a[0]),mul(self.y,b[1]-a[1]))) for a,b in self.seg]+[self.z]
        # halfspaces n dot (p-point) <= 0
        self.faces=[(mul(self.z,-1),self.o),(self.z,self.world((0,0,self.t)))]
        for a,b in self.seg:
            n=unit(add(mul(self.x,b[1]-a[1]),mul(self.y,a[0]-b[0])))
            self.faces.append((n,self.world((*a,0))))
    def world(self,q): return add(self.o,add(mul(self.x,q[0]),add(mul(self.y,q[1]),mul(self.z,q[2]))))
    def local(self,q): 
        v=sub(q,self.o); return tuple(dot(v,t) for t in (self.x,self.y,self.z))
    def clip(self,p,u,L):
        lo,hi=0.,L
        for n,q in self.faces:
            a=dot(n,sub(p,q)); b=dot(n,u)
            if abs(b)<T:
                if a>T:return None
            elif b>0: hi=min(hi,-a/b)
            else: lo=max(lo,-a/b)
            if hi-lo<=T:return None
        return lo,hi
    def margin(self,p):
        q=self.local(p)
        return min(signed2(a,b,q[:2]) for a,b in self.seg)
    def seam_faces(self,p,q):
        if any(dot(n,sub(v,o))>T for n,o in self.faces for v in (p,q)): return 0
        return sum(abs(dot(n,sub(p,o)))<=T and abs(dot(n,sub(q,o)))<=T for n,o in self.faces)
def axes(a,b):
    yield from [n for n,_ in a.faces]; yield from [n for n,_ in b.faces]
    for u,v in itertools.product(a.edges,b.edges):
        w=cross(u,v)
        if norm(w)>T: yield unit(w)
def overlap(a,b):
    # Separating axis theorem for solid convex prismatic envelopes; contact allowed.
    min_over=float('inf')
    for n in axes(a,b):
        aa=[dot(n,v) for v in a.vertices]; bb=[dot(n,v) for v in b.vertices]
        ov=min(max(aa),max(bb))-max(min(aa),min(bb));min_over=min(min_over,ov)
        if ov<=T:return False,min_over
    return True,min_over
def dist_seg(p,a,b):
    d=sub(b,a); q=dot(d,d)
    if q<=T*T:return norm(sub(p,a))
    return norm(sub(p,add(a,mul(d,max(0,min(1,dot(sub(p,a),d)/q))))))
def validate(m):
    checks=[]; out={'parts':{},'bolts':{},'welds':{}}
    def check(id,ok,detail):
        checks.append({'id':id,'status':'PASS' if ok else 'FAIL','detail':detail})
    try:
        if m.get('units')!='mm' or not m.get('revision'): raise ValueError('mm and revision required')
        if not m.get('plates') or len(m['plates'])>100: raise ValueError('1–100 convex plate envelopes required')
        plates=[Plate(p) for p in m['plates']]
        P={p.id:p for p in plates}
        if len(P)!=len(plates):raise ValueError('duplicate part ID')
        for p in plates:out['parts'][p.id]={'vertices':p.vertices,'thickness':p.t,'holes':[]}
        for a,b in itertools.combinations(plates,2):
            intersect,d=overlap(a,b)
            check('volume:'+a.id+'/'+b.id,not intersect,{'projected_overlap_min_mm':d,'scope':'uncut solid envelopes; contact allowed'})
        for bolt in m.get('bolts',[]):
            bid=bolt['id']
            if bid in out['bolts']:raise ValueError('duplicate bolt ID')
            start=vec(bolt['start']);u=unit(vec(bolt['direction']));L=scalar(bolt['length']);dia=scalar(bolt['diameter'])
            if L<=0 or dia<=0:raise ValueError('invalid bolt size')
            expected=bolt['plies']
            if not isinstance(expected,list) or not expected or len(set(expected))!=len(expected) or any(x not in P for x in expected):raise ValueError('invalid declared bolt plies')
            holes=bolt['holes']; hits=[]
            if set(holes)!=set(expected):raise ValueError('hole record required exactly per declared ply')
            for p in plates:
                clip=p.clip(start,u,L)
                if not clip:continue
                lo,hi=clip;mid=add(start,mul(u,(lo+hi)/2))
                hits.append((lo,hi,p.id))
                normal=abs(dot(u,p.z))>=1-T
                full=normal and abs((hi-lo)-p.t)<=1e-5
                check('normal/full:'+bid+'/'+p.id,full,{'length_mm':hi-lo,'thickness_mm':p.t})
                if p.id not in holes:continue
                h=holes[p.id];d=scalar(h['diameter']);edge=scalar(h['edge_min'])
                if d<dia or edge<0:raise ValueError('invalid opening/edge input')
                # This only models circular holes; edge_min is supplied, not derived from code.
                if h.get('type')!='round':raise ValueError('only explicitly round holes supported')
                margin=p.margin(mid); loc=p.local(mid)
                check('edge:'+bid+'/'+p.id,margin+T>=max(d/2,edge),{'center_edge_mm':margin,'hole_radius_mm':d/2,'specified_min_mm':edge})
                out['parts'][p.id]['holes'].append({'bolt':bid,'local_xy':loc[:2],'world_mid':mid,'diameter':d,'entry':add(start,mul(u,lo)),'exit':add(start,mul(u,hi))})
            hits.sort()
            ids=[x[2] for x in hits];check('plies:'+bid,ids==expected,{'actual':ids,'expected':expected})
            gaps=[b[0]-a[1] for a,b in zip(hits,hits[1:])]
            check('stack:'+bid,all(x>=-T for x in gaps),{'gaps_mm':gaps})
            grip=hits[-1][1]-hits[0][0] if hits else None
            if hits:
                # centerline span only, NOT actual fastener length/thread/washer/access.
                check('axis_span:'+bid,hits[0][0]>T and hits[-1][1]<L-T,{'span_mm':grip,'axis_length_mm':L})
            out['bolts'][bid]={'ordered_plies':ids,'intervals':hits,'grip_span_mm':grip,'material_mm':sum(hi-lo for lo,hi,_ in hits)}
        for pid,rec in out['parts'].items():
            for a,b in itertools.combinations(rec['holes'],2):
                d=norm(sub(a['local_xy'],b['local_xy']))
                check('ligament:'+pid+'/'+a['bolt']+'/'+b['bolt'],d>(a['diameter']+b['diameter'])/2+T,{'center_distance_mm':d,'ligament_mm':d-(a['diameter']+b['diameter'])/2,'code_min_not_checked':True})
        for w in m.get('welds',[]):
            wid=w['id']
            if wid in out['welds'] or w['a']==w['b']:raise ValueError('invalid weld identity')
            a,b=P[w['a']],P[w['b']];p,q=vec(w['start']),vec(w['end'])
            ok=norm(sub(q,p))>T and a.seam_faces(p,q)>=1 and b.seam_faces(p,q)>=1 and max(a.seam_faces(p,q),b.seam_faces(p,q))>=2 and not overlap(a,b)[0]
            for owner in (a,b):
                lp,lq=owner.local(p)[:2],owner.local(q)[:2]
                for h in out['parts'][owner.id]['holes']:
                    if dist_seg(h['local_xy'],lp,lq)<=h['diameter']/2+T:ok=False
            check('seam:'+wid,ok,{'length_mm':norm(sub(q,p)),'scope':'candidate straight surface segment on at least one solid edge; not weld preparation or access'})
            out['welds'][wid]={'candidate_length_mm':norm(sub(q,p)),'start':p,'end':q}
        return {'revision':m['revision'],'status':'FAIL' if any(c['status']=='FAIL' for c in checks) else 'SCOPED_GEOMETRY_ONLY','geometry':out,'checks':checks,'not_tested':['Boolean cuts or actual rolled/curved profiles','finished hole volumes and full fastener/tool collision','code distances, tolerances, hardware selection and thread engagement','weld type, effective area, prep, access and material compatibility','erection and engineer approval']}
    except (KeyError,ValueError,TypeError,ArithmeticError,IndexError,AttributeError) as e:
        return {'status':'BLOCKED','reason':str(e),'checks':checks}
if __name__=='__main__':
    with open(sys.argv[1],encoding='utf-8') as f: m=json.load(f)
    print(json.dumps(validate(m),indent=2,allow_nan=False))
