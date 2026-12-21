"""Safe scalar expressions; no eval or external calls. Explicit parameter closure."""
import os as _os, sys as _sys; _sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import ast, math, operator, json, sys
BO={'Add':operator.add,'Sub':operator.sub,'Mult':operator.mul,'Div':operator.truediv,'Pow':operator.pow}
FUN={'sin':math.sin,'cos':math.cos,'tan':math.tan,'sqrt':math.sqrt,'abs':abs,'min':min,'max':max,'atan2':math.atan2,'rad':math.radians,'deg':math.degrees,'ceil':math.ceil,'floor':math.floor,'hypot':math.hypot}
def num(x):
    if isinstance(x,bool) or not isinstance(x,(int,float)) or not math.isfinite(x) or abs(x)>1e15: raise ValueError('invalid/nonfinite scalar')
    return x
def expr(text,get):
    if not isinstance(text,str) or len(text)>1000: raise ValueError('invalid expression')
    tree=ast.parse(text,mode='eval')
    if sum(1 for _ in ast.walk(tree))>150: raise ValueError('expression too complex')
    def e(n):
        if isinstance(n,ast.Constant): return num(n.value)
        if isinstance(n,ast.Name): return num(math.pi if n.id=='pi' else get(n.id))
        if isinstance(n,ast.UnaryOp) and isinstance(n.op,(ast.UAdd,ast.USub)): return num(e(n.operand)*(1 if isinstance(n.op,ast.UAdd) else -1))
        if isinstance(n,ast.BinOp) and type(n.op).__name__ in BO:
            a,b=e(n.left),e(n.right)
            if isinstance(n.op,ast.Pow) and abs(b)>12: raise ValueError('exponent bounds')
            return num(BO[type(n.op).__name__](a,b))
        if isinstance(n,ast.Call) and isinstance(n.func,ast.Name) and n.func.id in FUN and not n.keywords:
            return num(FUN[n.func.id](*[e(v) for v in n.args]))
        raise ValueError('unsupported expression syntax')
    return e(tree.body)
def resolve(parameters,changes=None,constraints=()):
    values={}; visiting=set(); errors=[]; checks=[]; changes=changes or {}
    def read(k):
        if k in values: return values[k]
        if k in visiting: raise ValueError('dependency cycle at '+k)
        if k not in parameters: raise ValueError('unknown dependency '+k)
        visiting.add(k)
        try:
            p=parameters[k]; role=p.get('role')
            if role not in ('fixed','input','derived'): raise ValueError('invalid role '+k)
            if not p.get('unit') or not p.get('source'): raise ValueError('missing unit/source '+k)
            if k in changes and role!='input': raise ValueError('cannot change locked/derived '+k)
            v=expr(p['expr'],read) if role=='derived' else num(changes.get(k,p['value']))
            if p.get('integer') and v!=int(v): raise ValueError('noninteger '+k)
            if 'min' in p and v<num(p['min']) or 'max' in p and v>num(p['max']): raise ValueError('bound conflict '+k)
            values[k]=v; return v
        finally: visiting.remove(k)
    try:
        if set(changes)-set(parameters): raise ValueError('unknown changed parameter')
        for k in parameters: read(k)
        for c in constraints:
            a,b=expr(c['left'],read),expr(c['right'],read); tol=num(c.get('tol',1e-8))
            if tol<0: raise ValueError('negative tolerance')
            op=c['op']; ok={'==':abs(a-b)<=tol,'<=':a<=b+tol,'>=':a>=b-tol}[op]
            checks.append({'id':c['id'],'status':'PASS' if ok else 'FAIL','left':a,'right':b,'residual':a-b})
        return {'status':'FAIL' if any(c['status']=='FAIL' for c in checks) else 'RESOLVED_SCALAR_ONLY','values':values,'checks':checks}
    except (ValueError,TypeError,KeyError,ArithmeticError,SyntaxError,RecursionError) as ex:
        return {'status':'BLOCKED','errors':[str(ex)],'values':values,'checks':checks}
if __name__=='__main__':
    with open(sys.argv[1],encoding='utf-8') as f: s=json.load(f)
    print(json.dumps(resolve(s['parameters'],s.get('changes'),s.get('constraints',[])),indent=2,allow_nan=False))
