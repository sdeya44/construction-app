"""Independent reusable geometry reasoning. No strength checks or release."""
import math,json,sys
from collections import defaultdict
def f(v):
    if isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v): raise ValueError('finite numeric input required')
    return float(v)
def bounds(spec):
    try:
        unit=spec['unit']; tol=f(spec.get('tol',1e-8))
        if not unit or tol<0:raise ValueError('unit/tolerance')
        rows=spec['bounds']; ids=[r['id'] for r in rows]
        if len(set(ids))!=len(ids):raise ValueError('duplicate constraint IDs')
        if any(r['side'] not in ('lower','upper') or r.get('unit')!=unit for r in rows):raise ValueError('side/unit mismatch')
        lows=[(r['id'],f(r['value'])) for r in rows if r['side']=='lower']
        highs=[(r['id'],f(r['value'])) for r in rows if r['side']=='upper']
        lo=max((v for _,v in lows),default=None); hi=min((v for _,v in highs),default=None)
        fixed=f(spec['fixed']) if 'fixed' in spec else None
        ok=(lo is None or hi is None or lo<=hi+tol) and (fixed is None or ((lo is None or fixed>=lo-tol) and (hi is None or fixed<=hi+tol)))
        sel=fixed if fixed is not None else lo if lo is not None and hi is not None and abs(lo-hi)<=tol else None
        def rec(side,rs,limit):
            return [{'id':k,'value':v,'active':abs(v-limit)<=tol,'slack_to_envelope':(limit-v if side=='lower' else v-limit),'slack_at_fixed_or_unique':None if sel is None else sel-v if side=='lower' else v-sel} for k,v in rs]
        return {'status':'BLOCKED' if not ok else 'FIXED_FEASIBLE' if fixed is not None else 'UNIQUE_WITHIN_TOL' if sel is not None else 'FEASIBLE_INTERVAL_NOT_UNIQUE','lower':lo,'upper':hi,'selected':sel if ok else None,'unit':unit,'deficit':None if lo is None or hi is None else max(0,lo-hi),'lower_bounds':rec('lower',lows,lo) if lows else [],'upper_bounds':rec('upper',highs,hi) if highs else [],'fixed':fixed,'scope':'scalar relations only'}
    except (ValueError,TypeError,KeyError,ArithmeticError) as e:return {'status':'BLOCKED','reason':str(e)}
def trig_roots(A,B,C,lo_deg,hi_deg,tol=1e-9):
    """All roots of A*sin(theta)+B*cos(theta)=C on closed finite angle range."""
    A,B,C,lo_deg,hi_deg,tol=map(f,(A,B,C,lo_deg,hi_deg,tol))
    if tol<=0 or hi_deg<lo_deg or hi_deg-lo_deg>36000:raise ValueError('invalid range/tolerance')
    r=math.hypot(A,B);lo,hi=map(math.radians,(lo_deg,hi_deg))
    if r<=tol:return {'status':'IDENTICALLY_TRUE' if abs(C)<=tol else 'NO_ROOT','roots_deg':[]}
    if abs(C)>r+tol:return {'status':'NO_ROOT','roots_deg':[]}
    q=math.asin(max(-1,min(1,C/r))); phase=math.atan2(B,A)
    roots=[]
    for base in (q-phase,math.pi-q-phase):
        kmin=math.ceil((lo-base-1e-12)/(2*math.pi)); kmax=math.floor((hi-base+1e-12)/(2*math.pi))
        for k in range(kmin,kmax+1):
            t=math.degrees(base+2*k*math.pi)
            if lo_deg-1e-9<=t<=hi_deg+1e-9 and not any(abs(t-p)<1e-8 for p in roots):roots.append(t)
    roots.sort()
    return {'status':'ROOTS' if roots else 'NO_ROOT','roots_deg':roots,'residuals':[A*math.sin(math.radians(t))+B*math.cos(math.radians(t))-C for t in roots],'scope':'equation roots only; check singularities, inequalities and actual geometry separately'}
def projection(sup):
    # generic dot-product inverse, explicitly normalized axes
    def vec(x):
        if len(x)!=3:raise ValueError('3D vector required')
        return tuple(map(f,x))
    def dot(a,b):return sum(x*y for x,y in zip(a,b))
    O,O0,a,u,n=[vec(sup[k]) for k in ('O','O0','a','u','n')]
    if any(abs(dot(v,v)-1)>1e-8 for v in (a,u,n)):raise ValueError('unit direction required')
    X,d,delta=[f(sup[k]) for k in ('X','d','delta')];den=dot(a,u)
    if abs(den)<1e-9:return {'status':'BLOCKED','reason':'projection singular'}
    shift=dot(a,tuple(x-y for x,y in zip(O,O0)))
    s=(X-shift-d*dot(a,n))/den-delta
    P=[O[i]+(s+delta)*u[i]+d*n[i] for i in range(3)]
    residual=dot(a,[P[i]-O0[i] for i in range(3)])-X
    return {'status':'SOLVED_PROJECTION_ONLY','s':s,'point':P,'residual':residual,'denominator':den}
def impact(graph,changes,locked=()):
    """graph maps node->its direct dependencies; invalidation, not re-evaluation."""
    if set(changes)&set(locked):return {'status':'BLOCKED','reason':'locked change','nodes':sorted(set(changes)&set(locked))}
    if set(changes)-set(graph) or any(set(ds)-set(graph) for ds in graph.values()):return {'status':'BLOCKED','reason':'unknown node'}
    order=[]; active=set(); finished=set()
    def visit(k):
        if k in active:raise ValueError('cycle: coupled solver or revised intent required')
        if k in finished:return
        active.add(k)
        for d in graph[k]:visit(d)
        active.remove(k);finished.add(k);order.append(k)
    try:
        for k in graph:visit(k)
    except ValueError as e:return {'status':'BLOCKED','reason':str(e)}
    stale=set(changes)
    for k in order:
        if set(graph[k])&stale:stale.add(k)
    return {'status':'INVALIDATED_NOT_REBUILT','recompute':[k for k in order if k in stale],'unchanged':[k for k in order if k not in stale]}
if __name__=='__main__':
    with open(sys.argv[1],encoding='utf-8') as r: s=json.load(r)
    op=s.pop('op')
    if op=='bounds':r=bounds(s)
    elif op=='trig_roots':r=trig_roots(**s)
    elif op=='projection':r=projection(s)
    elif op=='impact':r=impact(**s)
    else:raise ValueError('unknown operation')
    print(json.dumps(r,indent=2,allow_nan=False))
