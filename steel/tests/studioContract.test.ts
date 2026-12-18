import { describe, expect, it } from 'vitest';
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
  it('SC-06b: ownerOverrides לא ריק נדחה בגלוי (טרם נתמך) ולא מתעלמים ממנו', () => {
    const r = evaluateProposal(p0, prop({ ownerOverrides: { 'F1.COL.L|end': 'C.EAVE.F1.L' } }));
    expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toMatch(/ownerOverrides/);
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
});
