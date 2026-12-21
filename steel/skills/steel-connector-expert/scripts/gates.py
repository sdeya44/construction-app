"""Completeness gate, not evidence authentication or design approval."""
import json,sys
G=['G01_INPUTS','G02_DATUMS','G03_DOMAINS','G04_CONSTRAINTS','G05_PARTS_AND_CUTS','G06_HOLES_AND_BOLTS','G07_WELDS_AND_CONTACT','G08_COLLISION_AND_ACCESS','G09_REGENERATION','G10_DRAWING_ASSEMBLY']
D=[f'D{i:02d}' for i in range(1,16)]
def gate(report):
    modes=report.get('scope',[])
    if not isinstance(modes,list) or not modes or any(m not in ('GEOMETRY','DESIGN') for m in modes):return {'status':'BLOCKED','open':['invalid scope']}
    revision=report.get('revision'); rows=report.get('checks',[])
    if not revision or not isinstance(rows,list) or any(not isinstance(r,dict) for r in rows):return {'status':'BLOCKED','open':['invalid revision/checks']}
    required=set(G+(D if 'DESIGN' in modes else []))
    mandatory=set(['G01_INPUTS','G02_DATUMS','G03_DOMAINS','G04_CONSTRAINTS','G05_PARTS_AND_CUTS','G08_COLLISION_AND_ACCESS','G09_REGENERATION']+(['D01','D02','D06','D07','D13','D14','D15'] if 'DESIGN' in modes else []))
    # D14 must explicitly establish applicability. Its checklist can conclude special actions not relevant.
    ids=[r.get('id') for r in rows]
    if any(not isinstance(i,str) for i in ids) or len(ids)!=len(set(ids)):return {'status':'BLOCKED','open':['invalid or duplicate check IDs']}
    by={r['id']:r for r in rows}; missing=[]; fails=[]; blocked=[]
    for k in sorted(required):
        r=by.get(k,{})
        if r.get('status')=='FAIL':fails.append(k);continue
        if r.get('status')=='BLOCKED':blocked.append(k);continue
        if r.get('revision')!=revision:missing.append(k+': missing/stale');continue
        if r.get('status')=='PASS':
            if not all(isinstance(r.get(f),str) and r[f].strip() for f in ('evidence','method','result')):missing.append(k+': inadequate evidence fields')
        elif r.get('status')=='NOT_APPLICABLE' and k not in mandatory:
            if not all(isinstance(r.get(f),str) and r[f].strip() for f in ('rationale','evidence')):missing.append(k+': N/A without rationale')
        else:missing.append(k+': unresolved')
    # A negative detailed check blocks even if its parent group was claimed to pass.
    fails+=sorted(r['id'] for r in rows if r['id'] not in required and r.get('status')=='FAIL')
    blocked+=sorted(r['id'] for r in rows if r['id'] not in required and r.get('status')=='BLOCKED')
    missing+=sorted(r['id']+': unresolved detail' for r in rows if r['id'] not in required and (r.get('status') not in ('PASS','NOT_APPLICABLE','FAIL','BLOCKED') or r.get('revision')!=revision))
    return {'status':'FAIL' if fails else 'BLOCKED' if blocked else 'PARTIAL' if missing else 'EVIDENCE_FIELDS_COMPLETE_REVIEW_REQUIRED','failed':fails,'blocked':blocked,'open':missing,'design_approved':False,'note':'Completeness only; verify actual evidence, code, load paths and responsible-engineer approval.'}
if __name__=='__main__':
    with open(sys.argv[1],encoding='utf-8') as f: print(json.dumps(gate(json.load(f)),indent=2))
