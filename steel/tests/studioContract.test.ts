import { describe, expect, it } from 'vitest';
import { assignDetail } from '../src/commands/commands';
import { newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { detailPresets } from '../src/geometry/detail';
import { History } from '../src/commands/history';
import { ownershipOf, buildStudioContext, previewImpact, evaluateProposal, applyProposal, STUDIO_CONTRACT_VERSION, type StudioProposal } from '../src/connector/studioContract';

/** חוזה הסטודיו (1.142.0): בעלות, הקשר, תצוגת השפעה והחלה אטומית */
const p0 = newProject();
const d0 = generate(p0);
const det = detailPresets().find((x) => x.id === 'preset-flange')!;
const prop = (over: Partial<StudioProposal> = {}): StudioProposal => ({ contract: STUDIO_CONTRACT_VERSION, det, keys: ['F1.COL.L|end'], mode: 'apply', ...over });

describe('SC — חוזה הסטודיו', () => {
  it('SC-01: ownershipOf — קצה עמוד: בעלים יחיד C.EAVE.F1.L; קצה חופשי נשאר free/owned לפי המודל', () => {
    const o = ownershipOf(p0, d0, 'F1.COL.L|end');
    expect(o.status).toBe('owned'); expect(o.owners).toEqual(['C.EAVE.F1.L']);
    expect(ownershipOf(p0, d0, 'NOPE|end').status).toBe('broken');
  });
  it('SC-02: ownershipOf — אחרי החלה הבעלות מחושבת על המודל המקורי (לא על החיבור המותאם)', () => {
    const r = evaluateProposal(p0, prop()); expect(r.ok).toBe(true); if (!r.ok) return;
    const d1 = generate(r.project);
    expect(ownershipOf(r.project, d1, 'F1.COL.L|end').owners).toEqual(['C.EAVE.F1.L']);
  });
  it('SC-03: buildStudioContext — אתר, בעלים, seed ו-scope; אתר שאינו קיים ⇒ null; אתר לא תקף ⇒ excluded', () => {
    const c = buildStudioContext(p0, d0, 'F1.COL.L|end', { keys: ['F1.COL.L|end', 'NOPE|end'] })!;
    expect(c.site.main.id).toBe('F1.COL.L'); expect(c.seed).toBeNull();
    expect(c.scope.keys).toEqual(['F1.COL.L|end']); expect(c.scope.excluded.map((e) => e.key)).toEqual(['NOPE|end']);
    expect(buildStudioContext(p0, d0, 'NOPE|end')).toBeNull();
  });
  it('SC-04: previewImpact — מחליף רק את חיבור הבעלים, 192 נשמרים, project המקור לא השתנה', () => {
    const snap = JSON.stringify(p0), im = previewImpact(p0, prop());
    expect(JSON.stringify(p0)).toBe(snap);
    expect(im.connections.removed).toEqual(['C.EAVE.F1.L']);
    expect(im.connections.added).toEqual(['C.CD.F1.COL.L.end']);
    expect(im.after.derived.connections.length).toBe(192); expect(im.blocked).toEqual([]);
    expect(im.scopeKeys).toEqual(['F1.COL.L|end']);
  });
  it('SC-05: החלה אטומית — applyProposal מחזיר בדיוק את ה-project שהוערך (בלי חישוב מחדש), Undo אחד', () => {
    const r = evaluateProposal(p0, prop()); if (!r.ok) throw new Error('x');
    const h = new History(p0); const next = h.exec(applyProposal(prop()));
    expect(JSON.stringify({ ...next, meta: 0 })).toBe(JSON.stringify({ ...r.project, meta: 0 }));
    expect(h.undo()).toBeTruthy(); expect(JSON.stringify(h.current)).toBe(JSON.stringify(p0));
  });
  it('SC-06: חסימה — ביטוי שבור ⇒ שגיאה חדשה ⇒ ok:false, History.exec זורק והפרויקט לא משתנה; בעיות קיימות לא חוסמות', () => {
    const bad = { ...det, ops: det.ops.map((o) => ('rows' in o ? { ...o, px: 'zzz+' } : o)) } as typeof det;
    const r = evaluateProposal(p0, prop({ det: bad })); expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.blocked.some((i) => i.code === 'CD_EXPR')).toBe(true); expect(r.blocked.every((i) => i.severity === 'error')).toBe(true); }
    const h = new History(p0); const snap = JSON.stringify(p0);
    expect(() => h.exec(applyProposal(prop({ det: bad })))).toThrow(); expect(JSON.stringify(h.current)).toBe(snap);
    // הפרט התקין לא חסום, וההחלה השנייה על אותו פרויקט (בעיות קיימות) לא נחסמת בגללן
    const ok = evaluateProposal(p0, prop()); expect(ok.ok).toBe(true); if (ok.ok) expect(evaluateProposal(ok.project, prop()).ok).toBe(true);
  });
  it('SC-07: save-copy — מזהה דטרמיניסטי: אותה החלה פעמיים לא יוצרת שני פרטים; id שונה מהמקור', () => {
    const a = evaluateProposal(p0, prop({ mode: 'save-copy' })); if (!a.ok) throw new Error('a');
    const b = evaluateProposal(a.project, prop({ mode: 'save-copy', keys: ['F1.COL.R|end'] })); if (!b.ok) throw new Error('b');
    expect(a.project.customDetails!.length).toBe(1); expect(b.project.customDetails!.length).toBe(1);
    expect(a.project.customDetails![0]!.id).not.toBe(det.id); expect(a.project.customDetails![0]!.id).toMatch(/^cd-/);
  });
  it('SC-08: save-library — scopeKeys כולל כל האתרים המשויכים לאותו פרט; version עולה רק כשהתוכן השתנה', () => {
    const a = evaluateProposal(p0, prop({ keys: ['F1.COL.L|end', 'F1.COL.R|end'] })); if (!a.ok) throw new Error('a');
    const same = previewImpact(a.project, prop({ mode: 'save-library', keys: ['F1.COL.L|end'] }));
    expect(same.scopeKeys.sort()).toEqual(['F1.COL.L|end', 'F1.COL.R|end']);
    expect(same.after.project.customDetails![0]!.version ?? 1).toBe(a.project.customDetails![0]!.version ?? 1);
    const edited = { ...det, ops: [...det.ops] , vars: [...(det.vars ?? []), { name: 'zz', expr: '1' } as never] };
    const up = previewImpact(a.project, prop({ mode: 'save-library', det: edited, keys: ['F1.COL.L|end'] }));
    expect(up.after.project.customDetails![0]!.version).toBe((a.project.customDetails![0]!.version ?? 1) + 1);
  });
  it('SC-09: חוזה/קלט לא תקין נדחה בגלוי: גרסה לא נתמכת, בלי אתרים, בלי שם', () => {
    expect(evaluateProposal(p0, { ...prop(), contract: '9' as never }).ok).toBe(false);
    expect(evaluateProposal(p0, prop({ keys: [] })).ok).toBe(false);
    expect(evaluateProposal(p0, prop({ det: { ...det, name: ' ' } })).ok).toBe(false);
  });
  it('SC-10: ownerOverrides — בחירה מפורשת נשמרת ב-detailOwner, ownershipOf מדווח fixedByUser; חיבור לא קיים / לא של האלמנט נדחה', () => {
    const r = evaluateProposal(p0, prop({ ownerOverrides: { 'F1.COL.L|end': 'C.EAVE.F1.L' } })); expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.detailOwner).toEqual({ 'F1.COL.L|end': 'C.EAVE.F1.L' });
    expect(r.impact.connections.removed).toEqual(['C.EAVE.F1.L']); expect(r.impact.after.derived.connections.length).toBe(192);
    expect(ownershipOf(r.project, r.impact.after.derived, 'F1.COL.L|end')).toMatchObject({ status: 'owned', fixedByUser: 'C.EAVE.F1.L' });
    for (const bad of ['NOPE', 'C.RIDGE.F1']) { const x = evaluateProposal(p0, prop({ ownerOverrides: { 'F1.COL.L|end': bad } })); expect(x.ok, bad).toBe(false); }
    expect(evaluateProposal(p0, prop({ ownerOverrides: { 'F2.COL.L|end': 'C.EAVE.F2.L' } })).ok).toBe(false); // אתר שלא ברשימת keys
  });
  it('SC-11: בחירה מפורשת מחליפה את החיבור שנבחר ולא את הקרוב — קורה F1.RAF.L|start עם בעלים C.EAVE.F1.L; בחירה אחרת של חיבור שבקצה', () => {
    const d = generate({ ...p0, detailAssign: { 'F1.RAF.L|start': det.id }, customDetails: [det], detailOwner: { 'F1.RAF.L|start': 'C.EAVE.F1.L' } });
    expect(d.connections.some((c) => c.id === 'C.EAVE.F1.L')).toBe(false);
    expect(d.connections.length).toBe(192); expect(d.issues.filter((i) => i.code === 'CD_OWNER')).toEqual([]);
  });
  it('SC-12: detailOwner שהחיבור שלו נעלם ⇒ CD_OWNER (שגיאה), ownershipOf=broken, ושום חיבור לא נמחק', () => {
    const p = { ...p0, detailAssign: { 'F1.COL.L|end': det.id }, customDetails: [det], detailOwner: { 'F1.COL.L|end': 'C.GONE' } };
    const d = generate(p);
    expect(d.issues.some((i) => i.code === 'CD_OWNER' && i.severity === 'error')).toBe(true);
    expect(d.connections.length).toBe(192 - 0); expect(d.connections.some((c) => c.id === 'C.EAVE.F1.L')).toBe(true);
    expect(ownershipOf(p, d, 'F1.COL.L|end').status).toBe('broken');
  });
  it('SC-13: ביטול הפרט בקצה (assignDetail null) מסיר גם את detailOwner של הקצה', () => {
    const r = evaluateProposal(p0, prop({ ownerOverrides: { 'F1.COL.L|end': 'C.EAVE.F1.L' } })); if (!r.ok) throw new Error('x');
    const n = assignDetail(['F1.COL.L|end'], null).run(r.project);
    expect(n.detailOwner).toBeUndefined(); expect(n.detailAssign?.['F1.COL.L|end']).toBeUndefined();
  });
  it('SC-14: הארכת פטות לתושבת מותאמת רק בקצה הרלוונטי — פרט על פטה במסגרת אמצעית לא מאריך; במסגרת ראשונה — רק קצה אחד', () => {
    const ext = (assign: Record<string, string>) => {
      const d = generate({ ...p0, detailAssign: assign, customDetails: [det] });
      const ys = d.members.filter((m) => m.kind === 'purlin').flatMap((m) => [m.start.y, m.end.y]);
      return [Math.min(...ys), Math.max(...ys)];
    };
    const [b0, b1] = ext({}), fr = p0.building.frames;
    expect(ext({ 'PL.L.07|x:F3': det.id })).toEqual([b0, b1]);
    const [s0, s1] = ext({ [`PL.L.07|x:${fr[0]!.id}`]: det.id });
    expect(s0).toBeLessThan(b0); expect(s1).toBe(b1);
    const [e0, e1] = ext({ [`PL.L.07|x:${fr[fr.length - 1]!.id}`]: det.id });
    expect(e0).toBe(b0); expect(e1).toBeGreaterThan(b1);
  });
});
