#!/usr/bin/env python3
"""יצירה פרמטרית ובדיקת מבנה של מחבר (מראה של studio-core/synth.ts).
  python3 design_connector.py synth 16 3 [t] [a]   -> JSON של מחבר סנפיר פרמטרי (vars/params/constraints) ל-stdout
  python3 design_connector.py lint file.json        -> ממצאי lint + סדר חישוב
  python3 design_connector.py eval file.json mh=300 mtf=10   -> ערכי משתנים ומצב אילוצים
בלי eval: הביטויים מנותחים ב-ast ומוגבלים לפעולות/פונקציות מותרות."""
import ast, json, math, re, sys

FN = {'min': min, 'max': max, 'abs': abs, 'sqrt': math.sqrt, 'round': round, 'ceil': math.ceil, 'floor': math.floor,
      'r5': lambda x: math.ceil(x / 5 - 1e-9) * 5, 'sin': lambda d: math.sin(math.radians(d)), 'cos': lambda d: math.cos(math.radians(d)),
      'tan': lambda d: math.tan(math.radians(d)), '_if': lambda c, a, b: a if c else b}
SCOPE = ['ftop', 'fbot', 'mh', 'mb', 'pb', 'mt', 'mtf', 'hh', 'hr', 'ph', 'hb', 'htf', 'htw', 'hd', 'ang', 'hs', 'ha', 'wo', 'cs', 'sr', 'ev', 'xs', 'rh']

def idents(expr):
    s = re.sub(r'\b[A-Za-z_]\w*\.(?:w|h|t)\b', ' ', str(expr)); s = re.sub(r'@\w+', ' ', s); out = set()
    for m in re.finditer(r'[A-Za-z_]\w*', s):
        if (m.group(0) in FN or m.group(0) == 'if') and re.match(r'\s*\(', s[m.end():]): continue
        out.add(m.group(0))
    return sorted(out)

_PARSE_CACHE = {}

def parse_expr(expr):
    """Parsed (cached) AST of an expression; the parse is pure so caching it does not change any result."""
    k = str(expr)
    t = _PARSE_CACHE.get(k)
    if t is None:
        t = ast.parse(re.sub(r'\bif\s*\(', '_if(', k).replace('^', '**').replace('×', '*').replace('÷', '/'), mode='eval')
        if len(_PARSE_CACHE) < 20000:
            _PARSE_CACHE[k] = t
    return t

def ev(expr, vals):
    t = parse_expr(expr)
    def go(n):
        if isinstance(n, ast.Expression): return go(n.body)
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)): return n.value
        if isinstance(n, ast.Name):
            if n.id not in vals: raise KeyError(n.id)
            return vals[n.id]
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, (ast.USub, ast.UAdd)): return -go(n.operand) if isinstance(n.op, ast.USub) else go(n.operand)
        if isinstance(n, ast.BinOp):
            a, b = go(n.left), go(n.right); op = type(n.op)
            return {ast.Add: lambda: a + b, ast.Sub: lambda: a - b, ast.Mult: lambda: a * b, ast.Div: lambda: a / b, ast.Pow: lambda: a ** b}[op]()
        if isinstance(n, ast.Compare):
            a = go(n.left)
            for o, c in zip(n.ops, n.comparators):
                b = go(c); ok = {ast.Lt: a < b, ast.Gt: a > b, ast.LtE: a <= b, ast.GtE: a >= b, ast.Eq: abs(a - b) < 1e-9, ast.NotEq: abs(a - b) >= 1e-9}[type(o)]
                if not ok: return 0
                a = b
            return 1
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in FN: return FN[n.func.id](*[go(x) for x in n.args])
        raise ValueError('ביטוי לא מותר')
    return go(t)

def constraints():
    return [
        {'id': 'K1', 'label': 'מרווח שורות p1 ≥ 2.2·d0 (EN 1993-1-8 טבלה 3.3)', 'expr': 'py >= 2.2*d0', 'severity': 'error'},
        {'id': 'K2', 'label': 'מרחק קצה לאורך הכוח e1 ≥ 1.2·d0', 'expr': '(h-(rows-1)*py)/2 >= 1.2*d0', 'severity': 'error'},
        {'id': 'K3', 'label': 'מרחק קצה ניצב e2 ≥ 1.2·d0', 'expr': 'w/2 >= 1.2*d0', 'severity': 'error'},
        {'id': 'K4', 'label': 'מרווח קדח לפי EN 1090-2 טבלה 11 (+1 עד M14, +2 עד M24, +3 מעל)', 'expr': 'd0-d == if(d<=14,1,if(d<=24,2,3))', 'severity': 'error'},
        {'id': 'K5', 'label': 'e1 ≤ 4t+40 (חשיפה/לחיצה)', 'expr': '(h-(rows-1)*py)/2 <= 4*t+40', 'severity': 'warning'},
        {'id': 'K6', 'label': 'h ≤ mh−2·mtf', 'expr': 'h <= mh-2*mtf', 'severity': 'warning'},
        {'id': 'K7', 'label': '3 ≤ a ≤ 0.7·t', 'expr': '(a >= 3)*(a <= 0.7*t)', 'severity': 'warning'},
        {'id': 'K8', 'label': 't ≤ d/2+2 (נוהג, הנחה)', 'expr': 't <= d/2+2', 'severity': 'warning'}]

def synth(d, rows, t=None, a=None):
    t = t if t is not None else max(8, round(d / 2)); a = a if a is not None else max(4, min(math.floor(0.7 * t), 8))
    V = lambda n, e, note='': {'name': n, 'expr': str(e), 'note': note}
    return {'id': f'syn-fin-M{d}-{rows}r', 'name': f'סנפיר M{d} · {rows} שורות (נגזר)', 'family': 'any', 'category': 'beam', 'version': 1,
            'vars': [V('d', d), V('d0', 'd+if(d<=14,1,if(d<=24,2,3))', 'EN 1090-2 טבלה 11: עד M14 +1, M16-M24 +2, M27+ +3'), V('t', t), V('rows', rows), V('py', 'r5(2.5*d0)'), V('e1', 'r5(1.5*d0)'), V('e2', 'r5(1.5*d0)'),
                     V('hmin', '(rows-1)*py+2*e1'), V('h', 'hmin'), V('w', 'max(150, 2*e2+40)'), V('a', a)],
            'constraints': constraints(), 'note': 'מבנה בלבד; הפעולות (plate/holes/bolts/weld) נלקחות מ-lib-fin-web בסטודיו (studio-core/synth.ts)'}

def order_of(det):
    names = [v['name'] for v in det['vars']]; deps = {v['name']: [i for i in idents(v['expr']) if i in names] for v in det['vars']}
    out, st, issues = [], {}, []
    def visit(n, path):
        if st.get(n) == 2: return
        if st.get(n) == 1: issues.append(('error', 'VAR_CYCLE', ' → '.join(path[path.index(n):] + [n]))); return
        st[n] = 1
        for x in deps[n]: visit(x, path + [n])
        st[n] = 2; out.append(n)
    for n in names: visit(n, [])
    return out, deps, issues

def lint(det):
    out, deps, issues = order_of(det); names = {v['name'] for v in det['vars']}
    for v in det['vars']:
        for i in idents(v['expr']):
            if i not in names and i not in SCOPE: issues.append(('error', 'VAR_UNDEF', f'{v["name"]}: {i} לא מוגדר'))
    for c in det.get('constraints', []):
        for i in idents(c['expr']):
            if i not in names and i not in SCOPE: issues.append(('error', 'CONSTRAINT_UNDEF', f'{c["id"]}: {i} לא מוגדר'))
    if not det.get('constraints'): issues.append(('warning', 'NO_CONSTRAINTS', 'אין אילוצים מוצהרים'))
    return out, issues

def evaluate(det, scope):
    vals = dict(scope); out = order_of(det)[0]
    for n in out: vals[n] = ev(next(v for v in det['vars'] if v['name'] == n)['expr'], vals)
    return vals, [(c['id'], c['severity'], bool(ev(c['expr'], vals))) for c in det.get('constraints', [])]

if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] == 'synth': print(json.dumps(synth(*[float(x) if '.' in x else int(x) for x in a[1:]]), ensure_ascii=False, indent=1))
    elif a and a[0] == 'lint': o, i = lint(json.load(open(a[1]))); print('סדר חישוב:', o); [print(*x) for x in i]
    elif a and a[0] == 'eval': sc = {k: float(v) for k, v in (x.split('=') for x in a[2:])}; v, c = evaluate(json.load(open(a[1])), sc); print(v); [print(*x) for x in c]
    else: print(__doc__)
