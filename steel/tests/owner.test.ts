import { describe, expect, it } from 'vitest';
import { newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { detailPresets, siteOwner, findSite, parseSiteKey } from '../src/geometry/detail';
import { assignDetail } from '../src/commands/commands';
import { defaultBuilding } from '../src/model/defaults';
import { defaultRafterStruts } from '../src/geometry/rafterStruts';
import { strutFinRecipe } from '../src/geometry/convRecipes';
import type { Project } from '../src/model/types';

/** בעלות על קצה (שלב 1.141): החלפת חיבור בקצה אחד לא נוגעת בחיבורים אחרים שקרובים אליו */
const p0 = newProject();
const base = generate(p0);
const sig = (d: ReturnType<typeof generate>) => new Map(d.connections.map((c) => [c.id, `${c.type}|p${c.parts.length}|b${c.bolts.length}|w${c.welds.length}`]));
const s0 = sig(base);
const apply = (keys: string[], id: string) => { const det = detailPresets().find((x) => x.id === id)!; return generate(assignDetail(keys, det).run({ ...p0, customDetails: [det] } as Project)); };
/** מה השתנה בחיבורים (לא פרט מותאם חדש) */
const changed = (d: ReturnType<typeof generate>) => { const s = sig(d); const out: string[] = []; for (const [k, v] of s0) if (!s.has(k)) out.push(`GONE ${k}`); else if (s.get(k) !== v) out.push(`CHG ${k}`); return out; };

describe('OWN — בעלות על חיבור הקצה', () => {
  it('OWN-00: בסיס — 192 חיבורים בסככה 18×30 עם 6 מסגרות', () => { expect(base.connections.length).toBe(192); expect(p0.building.frames.length).toBe(6); });
  it('OWN-01: עמוד F1.COL.L קצה end — מוחלף רק C.EAVE.F1.L', () => {
    for (const id of ['preset-flange', 'preset-fin', 'preset-plate-plate']) { const d = apply(['F1.COL.L|end'], id); expect(changed(d), id).toEqual(['GONE C.EAVE.F1.L']); expect(d.connections.length, id).toBe(192); }
  });
  it('OWN-02: קורה F1.RAF.L קצה start — מוחלף רק C.EAVE.F1.L (תושבת פטה ואלכסון נשארים)', () => {
    for (const det of detailPresets()) { const d = apply(['F1.RAF.L|start'], det.id); expect(changed(d), det.id).toEqual(['GONE C.EAVE.F1.L']); expect(d.connections.length, det.id).toBe(192); }
  });
  it('OWN-03: קורה F1.RAF.L קצה end — מוחלף רק הרכס', () => {
    const d = apply(['F1.RAF.L|end'], 'preset-fin'); expect(changed(d)).toEqual(['GONE C.RIDGE.F1']); expect(d.connections.length).toBe(192);
  });
  it('OWN-04: כל קצות start של הקורות השמאליות — 192 חיבורים נשמרים', () => {
    const keys = p0.building.frames.map((f) => `${f.id}.RAF.L|start`); const d = apply(keys, 'preset-fin');
    expect(d.connections.length).toBe(192); expect(changed(d).sort()).toEqual(p0.building.frames.map((f) => `GONE C.EAVE.${f.id}.L`).sort());
  });
  it('OWN-05: שני מועמדים לבעלות ⇒ עמימות, לא נבחר אף אחד', () => {
    const key = 'F1.COL.L|end', { id, end } = parseSiteKey(key), m = base.members.find((x) => x.id === id)!, site = findSite(base.members, m, end)!;
    const eave = base.connections.find((c) => c.id === 'C.EAVE.F1.L')!;
    const dup = [...base.connections, { ...eave, id: 'C.EAVE.F1.L.copy' }];
    const idx = new Map(base.members.map((x) => [x.id, x]));
    expect(siteOwner(base.connections, idx, m, site)).toEqual({ ids: ['C.EAVE.F1.L'] });
    expect(siteOwner(dup, idx, m, site)).toHaveProperty('error');
  });
  it('OWN-06: תמוכה בין קורות (RS, kind=beam, חיבור brace) — חיבור הקצה שלה כן מוחלף (רגרסיה 1.141: נשארו פלטות כפולות)', () => {
    const b = defaultBuilding();
    b.bracing.rafterStruts = { ...defaultRafterStruts(), detail: 'fin', profile: 'RHS80x80x4', plateT: 10, bolts: 2, rows: [{ id: 'r1', from: 'L', toward: 'R', dist: 4000 } as never] } as never;
    const q = { ...p0, building: b }, d0 = generate(q);
    const before = d0.connections.filter((c) => c.parts.some((x) => x.startsWith('C.RS1.F1.A'))).length;
    expect(before).toBe(1);
    const d1 = generate(assignDetail(['RS1.1|start'], strutFinRecipe()).run(q));
    expect(d1.members.some((m) => m.id.startsWith('C.RS1.F1.A.PL'))).toBe(false); // הפלטה המקורית הוסרה
    expect(d1.connections.some((c) => c.custom?.site === 'RS1.1|start')).toBe(true);
  });
});
