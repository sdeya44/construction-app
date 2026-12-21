#!/usr/bin/env python3
"""End-to-end example: beam IPE360 to column HEB300 web, shear 150 kN, pinned. Understand -> propose -> size -> rank -> verify -> export.
Run from anywhere: python3 -B examples/end_to_end.py"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scripts'))
import cdl, invent, adapt

member, host, ang, V = 'IPE360', 'HEB300', 90.0, 150e3
prop = invent.propose(member, host, ang, {'rotation': 'pinned'})
print('geometry:', json.dumps(prop['understanding']['host'], ensure_ascii=False))
for t in prop['topologies']:
    if t['applicable']:
        print(' candidate', t['topology'], '-', t['reason'])
best = []
for top in ('fin_web', 'double_fin', 'cleat_pair', 'flex_endplate'):
    d = invent.design(top, member, host, ang, V=V, ranges={'d': [16, 20, 24], 'rows': [3, 4, 5], 't': [8, 10, 12]} if top != 'cleat_pair' else {'d': [20, 24], 'rows': [3, 4], 't': [10, 12]})
    print(f'{top}: {len(d["feasible"])} feasible of {d["examined"]}; rejected for {d["rejected_reasons"]}')
    best += d['feasible']
r = invent.rank(best)
top = r['ranked'][0]
print('best:', top['id'], f"mass {top['mass']:.2f} kg, parts {top['parts']}, governing utilisation {top['util']:.2f}  (cost: {r['cost_basis']})")
dsg = top['design']
print('checked modes:', [c['id'] for c in dsg['strength']['checks']])
print('NOT checked  :', dsg['strength']['not_checked'][:4], '...')
spec = cdl.export_spec(dsg['definition'], dsg['res'], cdl.section_scope(member, host, ang))
print('exported', spec['schema'], 'parts', len(spec['parts']), 'status', spec['status'], '-', spec['approval'])
