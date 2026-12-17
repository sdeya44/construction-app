import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { detailPresets } from '../src/geometry/detail';
import { migrate, toFileJson } from '../src/model/migrate';
import { applyDetail, resolveAssignment, resolveAssignmentFor, situationOf, type ConnPreset } from '../src/model/connRegistry';
import type { Project } from '../src/model/types';

const proj = (profile = 'RHS80x80x4'): Project => { const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile }; return { ...newProject(), building: b }; };
const kneeConn = (p: Project) => generate(p).connections.find((x) => x.id.startsWith('C.KB.'))!.id;

describe('resolveAssignment — מקור השיוך (ברירת מחדל / הגדרה שמורה / ידני)', () => {
  it('RA-01: פרויקט ישן בלי connLibrary/connDefaults/detailAssign — כל החיבורים "ברירת מחדל", בלי קריסה', () => {
    const p0 = proj();
    const raw = JSON.parse(toFileJson(p0));
    delete raw.connLibrary; delete raw.connDefaults; delete raw.detailAssign; delete raw.detailParams;
    const p = migrate(raw);
    const d = generate(p);
    let n = 0;
    for (const c of d.connections) {
      const a = resolveAssignment(p, d, c.id);
      if (!a) continue;
      n++;
      expect(a.source, c.id).toBe('default');
      expect(a.presetId).toBeUndefined();
      expect(a.familyDefaultId).toBeUndefined();
    }
    expect(n).toBeGreaterThan(5);
  });
  it('RA-02: חריג למיקום אחד ("המיקום הזה") ⇒ ידני; החלה על כל המצב ⇒ ברירת מחדל', () => {
    const p = proj(), d = generate(p);
    const s = situationOf(p, d, kneeConn(p))!;
    const one = applyDetail(p, s, 'knee.flange', { plateT: 12 }, 'one');
    expect(resolveAssignmentFor(one, s)).toMatchObject({ source: 'manual', detail: 'knee.flange', local: true });
    const all = applyDetail(p, s, 'knee.flange', { plateT: 12 }, 'all');
    expect(resolveAssignmentFor(all, s)).toMatchObject({ source: 'default', detail: 'knee.flange', local: false });
  });
  it('RA-03: הגדרה שמורה תואמת ⇒ "הגדרה שמורה"; אם היא ★ של המשפחה ⇒ "ברירת מחדל"; פרמטר שונה ⇒ לא תואם', () => {
    const p = proj(), d = generate(p);
    const s = situationOf(p, d, kneeConn(p))!;
    const cp: ConnPreset = { id: 'CP1', family: 'knee', detail: 'knee.fin', name: 'פח+לשונית 10', params: { plateT: 10 } };
    const base = applyDetail({ ...p, connLibrary: [cp] }, s, 'knee.fin', { plateT: 10 }, 'all');
    expect(resolveAssignmentFor(base, s)).toMatchObject({ source: 'preset', presetId: 'CP1', familyDefaultId: undefined });
    const star = { ...base, connDefaults: { knee: 'CP1' } };
    expect(resolveAssignmentFor(star, s)).toMatchObject({ source: 'default', presetId: 'CP1', familyDefaultId: 'CP1' });
    const other = applyDetail(star, s, 'knee.fin', { plateT: 14 }, 'all');
    expect(resolveAssignmentFor(other, s)).toMatchObject({ source: 'default', presetId: undefined, familyDefaultId: 'CP1' });
    const local = applyDetail(star, s, 'knee.fin', { plateT: 10 }, 'one');
    // ★ שהוחלה כחריג מקומי — המקור הוא ההגדרה השמורה (לא "ברירת המחדל" הכללית)
    expect(resolveAssignmentFor(local, s)).toMatchObject({ local: true, source: 'preset', presetId: 'CP1' });
  });
  it('RA-04: ★ שמצביעה על הגדרה שנמחקה מהספרייה — מתעלמים ממנה', () => {
    const p = { ...proj(), connDefaults: { knee: 'GONE' } };
    const a = resolveAssignment(p, generate(p), kneeConn(p))!;
    expect(a).toMatchObject({ source: 'default', familyDefaultId: undefined });
  });
  it('RA-05: פרט סטודיו משויך לקצה ⇒ ידני; עם הגדרה שמורה של אותו פרט ⇒ הגדרה שמורה', () => {
    const p = proj(), d = generate(p);
    const s = situationOf(p, d, kneeConn(p))!;
    expect(s.site).toBeTruthy();
    const det = { ...structuredClone(detailPresets().find((x) => x.family !== 'cleat')!), id: 'cd-ra5' };
    const withDet = { ...p, customDetails: [det] };
    const asg = applyDetail(withDet, s, `custom:${det.id}`, {}, 'one');
    expect(resolveAssignmentFor(asg, s)).toMatchObject({ source: 'manual', detail: `custom:${det.id}` });
    const withPreset = { ...asg, connLibrary: [{ id: 'CP2', family: 'knee' as const, detail: `custom:${det.id}`, name: 'סטודיו', params: {} }] };
    expect(resolveAssignmentFor(withPreset, s)).toMatchObject({ source: 'preset', presetId: 'CP2' });
  });
});

describe('שלב 4 — האשף מכיל את מה שהיה בבוררי הכרטיסים', () => {
  it('RA-06: פרט מוכן מהספרייה המובנית מוצע באשף (fromLib), מדורג אחרי פרטי הפרויקט, ובהחלה מתווסף לפרויקט', async () => {
    const { candidates } = await import('../src/model/connRegistry');
    const p = proj(), d = generate(p);
    const s = situationOf(p, d, kneeConn(p))!;
    const cs = candidates(p, s);
    const lib = cs.filter((c) => c.fromLib);
    expect(lib.length).toBeGreaterThan(0);
    expect(lib.every((c) => s.libFits!.includes(c.detail.slice(7)))).toBe(true);
    const c = lib.find((x) => x.fit.status !== 'no')!;
    const n = applyDetail(p, s, c.detail, {}, 'all');
    expect((n.customDetails ?? []).map((x) => `custom:${x.id}`)).toContain(c.detail);
    expect(Object.keys(n.detailAssign ?? {}).length).toBe(s.site!.similar.length);
    // כבר בפרויקט ⇒ לא מוצע שוב כפרט מוכן
    expect(candidates(n, s).filter((x) => x.fromLib && x.detail === c.detail)).toEqual([]);
  });
  it('RA-07: תושבת — פרט תושבת מוכן מוצע; היקפים: התושבת הזו / השיפוע הזה ("כל החיבורים באותו מצב") / כל התושבות', async () => {
    const { candidates } = await import('../src/model/connRegistry');
    const p = newProject(), d = generate(p);
    const cc = d.connections.find((c) => c.type === 'purlin-cleat')!;
    const s = situationOf(p, d, cc.id)!;
    expect(s.family).toBe('cleat');
    expect(s.assignSimilar!.length).toBeGreaterThan(1);
    const c = candidates(p, s).find((x) => x.detail === 'custom:preset-cleat-plate')!;
    expect(c).toBeTruthy();
    const one = applyDetail(p, s, c.detail, {}, 'one');
    expect(Object.keys(one.detailAssign ?? {})).toEqual([s.assignKey]);
    // השיפוע הזה: רק תושבות השיפוע, ומספרן הוא "אותו מצב"
    expect(s.assignSide!.length).toBe(s.sameCount);
    expect(s.assignSide!.length).toBeLessThan(s.assignSimilar!.length);
    const side = applyDetail(p, s, c.detail, {}, 'all');
    expect(Object.keys(side.detailAssign ?? {}).sort()).toEqual([...s.assignSide!].sort());
    const all = applyDetail(p, s, c.detail, {}, 'every');
    expect(Object.keys(all.detailAssign ?? {}).sort()).toEqual([...s.assignSimilar!].sort());
    expect(generate(all).issues.filter((i) => i.severity === 'error')).toEqual([]);
    // סוג תושבת מובנה: השיפוע הזה מול כל השיפועים
    const bSide = applyDetail(p, s, 'cleat.stand', {}, 'all'), bAll = applyDetail(p, s, 'cleat.stand', {}, 'every');
    const other = s.side === 'left' ? 'right' : 'left';
    expect((bSide.building.purlins as any)[s.side!].cleat.style).toBe('stand');
    expect((bSide.building.purlins as any)[other].cleat.style).not.toBe('stand');
    expect((bAll.building.purlins as any)[other].cleat.style).toBe('stand');
  });
  it('RA-08: חיבור שמכסה שני קצוות (אלכסון) — situationOf עם קצה מבוקש מחזיר את הקצה הזה; קצה זר מתעלמים ממנו', () => {
    const p = proj(), d = generate(p);
    const cid = kneeConn(p), m = d.connById.get(cid)!.parts[0];
    for (const e of ['start', 'end'] as const) expect(situationOf(p, d, cid, `${m}|${e}`)!.site!.key).toBe(`${m}|${e}`);
    expect(situationOf(p, d, cid, 'NOPE|start')!.site!.key).toBe(situationOf(p, d, cid)!.site!.key);
  });
});

describe('שלב 5 — ברירות מחדל לפי משפחה', () => {
  it('RA-09: הבאג בכפתור הישן — לכל משפחה חוץ מ-knee/strut/base נבחר חיבור בסיס, כלומר מצב ממשפחה אחרת', async () => {
    // שחזור הכלל הישן מ-ConnLibrary.makeDefault (1.131) — מוכיח את הבאג שתוקן ב-applyFamilyDefault
    const p = newProject(), d = generate(p);
    const old = (family: string) => d.connections.find((c) => (family === 'knee' ? c.id.startsWith('C.KB.') : family === 'strut' ? /^C\.RS\d+\./.test(c.id) : c.type === 'base'));
    const sit = situationOf(p, d, old('eave')!.id)!;
    expect(sit.family).toBe('base'); // ⇐ הבאג: הגדרת "עמוד-קורה" הייתה מוחלת על מצב של בסיס
  });
  it('RA-10: applyFamilyDefault — ★ + החלה על כל המצבים של המשפחה; מקור השיוך "ברירת מחדל"; apply:false רק מסמן', async () => {
    const { applyFamilyDefault, familySituations } = await import('../src/model/connRegistry');
    const p0 = newProject(), d0 = generate(p0);
    const cur = resolveAssignment(p0, d0, d0.connections.find((c) => c.id.startsWith('C.EAVE'))!.id)!;
    const alt = cur.detail === 'eave.split' ? 'eave.single' : 'eave.split';
    const p = { ...p0, connLibrary: [{ id: 'CPE', family: 'eave' as const, detail: alt, name: 'עמוד-קורה QA', params: { t: 25 } }] };
    const mark = applyFamilyDefault(p, d0, 'CPE', { apply: false });
    expect(mark.project.connDefaults?.eave).toBe('CPE');
    expect(mark.applied).toBe(0);
    const r = applyFamilyDefault(p, d0, 'CPE');
    expect(r.project.connDefaults?.eave).toBe('CPE');
    expect(r.applied).toBe(familySituations(p, d0, 'eave').reduce((a, s) => a + s.sameCount, 0));
    expect(r.project.connectionDefaults.base).toEqual(p.connectionDefaults.base); // לא נגע בבסיסים
    const d1 = generate(r.project);
    for (const c of d1.connections.filter((x) => x.id.startsWith('C.EAVE'))) {
      expect(resolveAssignment(r.project, d1, c.id)).toMatchObject({ source: 'default', detail: alt, presetId: 'CPE' });
    }
    expect(d1.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });
  it('RA-11: הגדרה שלא מתאימה למצב — מדולגת ומדווחת, בלי לשנות את החיבורים', async () => {
    const { applyFamilyDefault } = await import('../src/model/connRegistry');
    const p0 = proj('RHS80x80x4'), d0 = generate(p0);
    const p = { ...p0, connLibrary: [{ id: 'CPK', family: 'knee' as const, detail: 'knee.angle', name: 'זוויתן', params: {} }] };
    const r = applyFamilyDefault(p, d0, 'CPK');
    expect(r.applied).toBe(0);
    expect(r.skipped.length).toBeGreaterThan(0);
    expect(r.project.building.kneeBraces).toEqual(p.building.kneeBraces);
  });
});

describe('knee default site', () => {
  it('RA-06: באלכסון עמוד-קורה ברירת המחדל של האתר היא הקצה שעל העמוד; prefSite גובר', () => {
    const p = proj('RHS60x60x4'), d = generate(p), id = kneeConn(p);
    const col = d.byId.get(d.connById.get(id)!.members.find((x) => d.byId.get(x)?.kind === 'column')!)!;
    const near = (key: string) => { const [mid, e] = key.split('|'); const m = d.byId.get(mid!)!; const q = e === 'start' ? m.start : m.end; return Math.hypot(q.x - col.start.x, q.y - col.start.y); };
    const k0 = situationOf(p, d, id)!.site!.key;
    expect(near(k0)).toBeLessThan(500); // הקצה שליד העמוד (x≈0), לא זה שבקורה
    const other = k0.endsWith('|start') ? k0.replace('|start', '|end') : k0.replace('|end', '|start');
    expect(situationOf(p, d, id, other)!.site!.key).toBe(other);
  });
});
