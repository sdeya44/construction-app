"""Exact station/plane cuts for declared sharp-corner prismatic sections, geometric only.
Use actual section outlines for real members; no implicit rolled fillets or HSS corner radii.
"""
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import json,sys,math
from plate_assembly import vec,scalar,unit,dot,sub,add,mul,cross
T=1e-8
def cut(spec):
    try:
        if spec.get('units')!='mm' or not spec.get('revision'):raise ValueError('units mm and revision required')
        O=vec(spec['origin']);u=unit(vec(spec['axis']));v=unit(vec(spec['section_y']))
        if abs(dot(u,v))>T:raise ValueError('section direction not orthogonal')
        w=unit(cross(u,v)); n=unit(vec(spec['plane_normal']));Q=vec(spec['plane_point'])
        den=dot(u,n)
        if abs(den)<1e-7:raise ValueError('axis parallel or near parallel to cut plane')
        side=spec['retain']
        if side not in ('positive_station','negative_station'):raise ValueError('declare retained station direction')
        lim=vec(spec['station_limits'],2)
        if lim[1]<=lim[0]:raise ValueError('invalid station interval')
        if spec.get('section_kind')=='sharp_rhs':
            b=scalar(spec['width']);h=scalar(spec['height']);t=scalar(spec['wall'])
            if not 0<2*t<min(b,h):raise ValueError('invalid sharp rectangular hollow section')
            contours=[('outside',[(-b/2,-h/2),(b/2,-h/2),(b/2,h/2),(-b/2,h/2)]),('inside',[(-b/2+t,-h/2+t),(-b/2+t,h/2-t),(b/2-t,h/2-t),(b/2-t,-h/2+t)])]
        elif spec.get('section_kind')=='declared_vertices':
            contours=[(o['id'],[vec(p,2) for p in o['vertices']]) for o in spec['contours']]
            if not contours or any(len(c)<3 for _,c in contours):raise ValueError('need section contours')
        else:raise ValueError('unsupported section kind; use explicitly declared approximation or actual vertices')
        if len({c[0] for c in contours})!=len(contours):raise ValueError('duplicate contour ID')
        if not isinstance(spec.get('source'),str) or not spec['source'].strip():raise ValueError('explicit section source required')
        result=[];stations=[]
        for cid,points in contours:
            verts=[]
            for y,z in points:
                p=add(O,add(mul(v,y),mul(w,z)));s=dot(n,sub(Q,p))/den
                if not math.isfinite(s):raise ValueError('invalid intersection')
                x=add(p,mul(u,s));res=dot(n,sub(x,Q))
                stations.append(s);verts.append({'section_yz':[y,z],'station':s,'world':x,'plane_residual':res})
            result.append({'id':cid,'vertices':verts})
        bounded=min(stations)>=lim[0]-T and max(stations)<=lim[1]+T
        retained=(lim[1]-max(stations)) if side=='positive_station' else (min(stations)-lim[0])
        return {'revision':spec['revision'],'status':'SCOPED_FIT_ONLY' if bounded and retained>T else 'FAIL',
                'cut_contours':result,'station_min':min(stations),'station_max':max(stations),'minimum_retained_generator_mm':retained,
                'retain':side,'normal_dot_axis':den,'not_tested':['actual corner radii and curved edges','cut volume and physical retained solid','clearance to finite host','holes, slots, weld contact and strength']}
    except (TypeError,ValueError,KeyError,ArithmeticError,AssertionError,AttributeError) as e:return {'status':'BLOCKED','reason':str(e) or 'source required'}
if __name__=='__main__':
    with open(sys.argv[1],encoding='utf-8') as f: spec=json.load(f)
    print(json.dumps(cut(spec),indent=2,allow_nan=False))
