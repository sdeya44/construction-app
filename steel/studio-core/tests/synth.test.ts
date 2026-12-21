/** SYN: יצירת מחבר פרמטרי חדש, אילוצים ותלויות (lint), חלון ערכים תקף */
import { describe, expect, it } from 'vitest';
import { synthesizeFinPlate, lintConnector, evalConstraints, feasibleWindow, identsOf } from '../synth';
import { auditBuild } from '../audit';
import { createEngineStudio, memoryStorage } from '../engine-adapter';
import lib from '../../src/geometry/data/connLibrary.json';
import type { CustomDetail } from '../../src/model/types';

const SCOPE = { mh: 300, mtf: 10, mb: 150, mt: 7 };
describe('SYN מחבר פרמטרי', () => {
  it('SYN-01 ניתוח ביטויים: מזהים בלי פונקציות ובלי הפניות Pn.w', () => {
    expect(identsOf('max(140, mb-2*mtf-40)').sort()).toEqual(['mb', 'mtf']); expect(identsOf('P1.w + r5(2.5*d0)')).toEqual(['d0']); expect(identsOf('if(d<=14,1,2)')).toEqual(['d']);
  });
  it('SYN-02 מחבר מסונתז: שרשרת d→d0→py,e1,e2→hmin→h; ערכים לפי חישוב ידני (M16: d0=18, py=r5(45)=45, e1=r5(27)=30, h=(3-1)·45+60=150)', () => {
    const det = synthesizeFinPlate({ d: 16, rows: 3 }), { issues, order } = lintConnector(det);
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]); expect(order.indexOf('d0')).toBeLessThan(order.indexOf('py')); expect(order.indexOf('py')).toBeLessThan(order.indexOf('hmin')); expect(order.indexOf('hmin')).toBeLessThan(order.indexOf('h'));
    const ev = evalConstraints(det, SCOPE); expect(ev.length).toBe(8); expect(ev.filter((r) => r.severity === 'error').every((r) => r.ok)).toBe(true);
    const vals: Record<string, number> = { ...SCOPE }; for (const n of order) vals[n] = require_eval(det, n, vals);
    expect(vals.d0).toBe(18); expect(vals.py).toBe(45); expect(vals.e1).toBe(30); expect(vals.h).toBe(150);
  });
  it('SYN-03 כל קוטר ומספר שורות: אילוצי שגיאה מתקיימים (אין כשל קצה/מרווח/קדח)', () => {
    for (const d of [12, 16, 20, 24] as const) for (let rows = 2; rows <= 8; rows++) { const det = synthesizeFinPlate({ d, rows }); const bad = evalConstraints(det, { ...SCOPE, mh: 600 }).filter((r) => r.severity === 'error' && !r.ok); expect(bad, `M${d} x${rows}`).toEqual([]); }
  });
  it('SYN-04 על המנוע: מחבר מסונתז נבנה על מפגש אמיתי; אין CD_CONSTRAINT-שגיאה ואין EDGE/PITCH באודיט, לכל d ושורות 2–4', () => {
    const a = createEngineStudio(memoryStorage()); let seen = 0;
    for (const j of a.listJoints()) { const base = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-fin-web'); if (!base) continue;
      for (const d of [12, 16, 20, 24] as const) for (const rows of [2, 3, 4]) { const doc = { ...(a.getConnector(base.id)!), ...synthesizeFinPlate({ d, rows }) } as any, b = a.build(j.id, doc);
        expect(b.constraints.length).toBe(8); expect(b.constraints.filter((c) => !c.ok && c.severity === 'error').map((c) => c.id), `M${d}x${rows}`).toEqual([]);
        expect(auditBuild(b).filter((f) => /EDGE_MIN|PITCH_MIN|HOLE_CLEARANCE/.test(f.code) && f.severity === 'error').map((f) => f.code), `M${d}x${rows}`).toEqual([]); expect(b.bolts.length).toBe(rows); seen++; }
      break; }
    expect(seen).toBe(12);
  });
  it('SYN-05 lint מזהה: משתנה לא מוגדר, מעגל, פרמטר יתום, הפניה שבורה, חוסר אילוצים, מספר קבוע', () => {
    const good = synthesizeFinPlate({ d: 16, rows: 3 });
    const bad1 = { ...good, vars: [...good.vars, { name: 'z', expr: 'q+1' }] }; expect(lintConnector(bad1).issues.some((i) => i.code === 'VAR_UNDEF')).toBe(true);
    const bad2 = { ...good, vars: good.vars.map((v) => (v.name === 'd0' ? { ...v, expr: 'py+1' } : v)) }; expect(lintConnector(bad2).issues.some((i) => i.code === 'VAR_CYCLE')).toBe(true);
    const bad3 = { ...good, params: [...(good.params ?? []), { name: 'ghost', label: 'x', kind: 'number' as const }] }; expect(lintConnector(bad3).issues.some((i) => i.code === 'PARAM_ORPHAN')).toBe(true);
    const bad4 = { ...good, ops: good.ops.map((o) => (o.k === 'bolts' ? { ...o, holes: 'H9' } : o)) } as CustomDetail; expect(lintConnector(bad4).issues.some((i) => i.code === 'OP_REF')).toBe(true);
    expect(lintConnector({ ...good, constraints: [] }).issues.some((i) => i.code === 'NO_CONSTRAINTS')).toBe(true);
    expect(lintConnector({ ...good, ops: good.ops.map((o) => (o.k === 'holes' ? { ...o, py: '46' } : o)) } as CustomDetail).issues.some((i) => i.code === 'MAGIC_NUMBER')).toBe(true);
  });
  it('SYN-06 ספריית המקור: כל 15 המחברים נבדקים — מתועד שאין להם אילוצים מוצהרים ושיש מספרים קבועים (הפער שהמחבר המסונתז סוגר)', () => {
    const L = lib as unknown as CustomDetail[]; let noC = 0; for (const c of L) { const r = lintConnector(c); expect(r.issues.filter((i) => i.severity === 'error'), c.id).toEqual([]); if (r.issues.some((i) => i.code === 'NO_CONSTRAINTS')) noC++; }
    expect(noC).toBe(15);
    expect(lintConnector(L.find((c) => c.id === 'lib-fin-web')!).issues.some((i) => i.code === 'MAGIC_NUMBER' && /py/.test(i.message))).toBe(true);
  });
  it('SYN-07 חלון תקף: M16 סנפיר, mh=250,mtf=10 (h≤230): שורות תקפות 2–4 (h=(r−1)·45+60: r=5→240>230)', () => {
    const det = synthesizeFinPlate({ d: 16, rows: 3 }), w = feasibleWindow(det, 'rows', 2, 8, 1, { mh: 250, mtf: 10 }, 'warning'); expect(w.ok).toEqual([2, 3, 4]);
    const e = feasibleWindow(det, 'd', 8, 30, 1, { mh: 600, mtf: 10 }, 'warning'); expect(e.min).toBe(12); expect(e.ok).toContain(16); expect(e.ok).not.toContain(10); // t=8 ⇒ K8: t ≤ d/2+2 ⇒ d ≥ 12
    expect(feasibleWindow(det, 'd', 8, 30, 1, { mh: 600, mtf: 10 }, 'error').ok).toContain(8);
  });
  it('SYN-08 דרך ה-API: synthesize + lint + saveConnector ⇒ מופיע ברשימת המחברים כמחבר משתמש, ונבנה', () => {
    const a = createEngineStudio(memoryStorage()), doc = a.synthesize({ d: 20, rows: 4, id: 'syn-test-1' }); expect(a.lint(doc).issues.filter((i) => i.severity === 'error')).toEqual([]);
    for (const j of a.listJoints()) { if (!a.listConnectors(j.id).some((x) => x.fits && x.id === 'lib-fin-web')) continue; a.saveConnector(doc); const s = a.listConnectors(j.id).find((x) => x.id === 'syn-test-1'); expect(s).toBeTruthy(); expect(s!.fits).toBe(true); const b = a.build(j.id, a.getConnector('syn-test-1')!); expect(b.bolts.length).toBe(4); expect(b.constraints.filter((c) => !c.ok && c.severity === 'error')).toEqual([]); return; }
    throw new Error('אין מפגש מתאים');
  });
});
function require_eval(det: CustomDetail, n: string, vals: Record<string, number>): number { const { tryExpr } = (globalThis as any).__expr; return tryExpr(String(det.vars.find((v) => v.name === n)!.expr), vals, 0).v; }
import * as exprMod from '../../src/core/expr'; (globalThis as any).__expr = exprMod;
