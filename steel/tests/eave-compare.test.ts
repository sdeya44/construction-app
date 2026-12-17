/** EAVE-01: חיבור ראש עמוד — הקוד הישן מול המתכון `eaveRecipe` (דגל `building.eaveEngine`). */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { computeFabrication } from '../src/fab/marks';
import { partToNc1 } from '../src/fab/dstv';
import { computeBom } from '../src/fab/bom';
import { buildSheet, drawingCatalog } from '../src/drawing/views';
import { EAVE_RECIPE_ID } from '../src/geometry/convRecipes';
import type { BoltInfo, DerivedModel, Member, Project, WeldInfo } from '../src/model/types';

const TOL = 0.5;
type V = { x: number; y: number; z: number };
const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
interface Cfg { name: string; mod: (p: Project) => void }
const setE = (p: Project, patch: Record<string, unknown>) => { p.connectionDefaults.eave = { ...p.connectionDefaults.eave, ...patch } as never; };
const CFGS: Cfg[] = [
  { name: 'ברירת מחדל', mod: () => undefined },
  { name: 'פלטה 15 · 300×360', mod: (p) => setE(p, { t: 15, w: 300, l: 360 }) },
  { name: 'מרווחים 220/280', mod: (p) => setE(p, { t: 12, gauge: 220, pitch: 280, w: 300 }) },
  { name: 'פלטה 20 · ריתוך 8', mod: (p) => setE(p, { t: 20, w: 300, l: 400, weldSize: 8 }) },
  { name: 'M20 · 240/300', mod: (p) => setE(p, { bolt: { ...p.connectionDefaults.eave.bolt, d: 20 }, gauge: 240, pitch: 300, l: 400, w: 320, t: 15 }) },
  { name: 'M16', mod: (p) => setE(p, { bolt: { ...p.connectionDefaults.eave.bolt, d: 16 } }) },
  { name: 'עמוד HEA200 · קורה IPE300', mod: (p) => { p.building.columnProfile = 'HEA200'; p.building.rafterProfile = 'IPE300'; } },
  // תצורות לא תקינות בקוד הישן (שגיאות EAVE_FIT) — רק גיאומטריה: מיפוי שורות/עמודות
  { name: 'גיאומטריה בלבד: 3 שורות × 2 עמודות', mod: (p) => setE(p, { rows: 3, cols: 2, pitch: 120, gauge: 180, t: 20, w: 300, l: 400 }) },
  { name: 'גיאומטריה בלבד: שורה אחת × 3 עמודות', mod: (p) => setE(p, { rows: 1, cols: 3, gauge: 90, w: 300 }) },
];
const proj = (recipe: boolean, c: Cfg = CFGS[0]!) => { const p = newProject('c', defaultBuilding()); c.mod(p); if (recipe) p.building.eaveEngine = 'recipe'; return p as Project; };
const oldC = (d: DerivedModel) => d.connections.filter((c) => c.type === 'eave' && /^C\.EAVE\./.test(c.id));
const newC = (d: DerivedModel) => d.connections.filter((c) => c.custom && c.custom.detailId === EAVE_RECIPE_ID);
const parts = (d: DerivedModel, ids: string[]) => ids.map((i) => d.byId.get(i)).filter((m): m is Member => !!m && m.kind === 'plate');
const mid0 = (m: Member): V => ({ x: (m.start.x + m.end.x) / 2, y: (m.start.y + m.end.y) / 2, z: (m.start.z + m.end.z) / 2 });
/** מרכז הפלטה בפועל: עוגן 'top' (קוד ישן) — ציר החלק על הפן העליון, כלומר מרכז הפלטה נמוך בחצי עובי לאורך refUp */
const mid = (m: Member): V => { const q = mid0(m); if (m.anchor !== 'top') return q; const t = Number(/x(\d+(\.\d+)?)$/.exec(m.profile)?.[1] ?? 0) / 2; return { x: q.x - m.refUp.x * t, y: q.y - m.refUp.y * t, z: q.z - m.refUp.z * t }; };

describe('EAVE-01', () => {
  for (const cfg of CFGS) it(cfg.name, () => {
    const p0 = proj(false, cfg), p1 = proj(true, cfg), d0 = generate(p0), d1 = generate(p1);
    const oc = oldC(d0), nc = newC(d1);
    expect(oc.length).toBeGreaterThan(0);
    expect(nc.length).toBe(oc.length);
    const bad: string[] = [];
    const op = oc.flatMap((c) => parts(d0, c.parts)), np = nc.flatMap((c) => parts(d1, c.parts));
    if (op.length !== np.length) bad.push(`פלטות ${op.length}→${np.length}`);
    const left = [...np];
    for (const o of op) {
      const i = left.findIndex((x) => x.profile === o.profile && Math.abs(dist(x.start, x.end) - dist(o.start, o.end)) <= TOL && dist(mid(x), mid(o)) <= TOL);
      if (i < 0) bad.push(`פלטה ${o.profile} ב-(${mid(o).x.toFixed(0)},${mid(o).y.toFixed(0)},${mid(o).z.toFixed(0)}) לא נמצאה`); else left.splice(i, 1);
    }
    const ob: BoltInfo[] = oc.flatMap((c) => c.bolts), nb: BoltInfo[] = nc.flatMap((c) => c.bolts);
    if (ob.length !== nb.length) bad.push(`ברגים ${ob.length}→${nb.length}`);
    const lb = [...nb];
    for (const o of ob) {
      const i = lb.findIndex((x) => dist(x.p, o.p) <= TOL && x.d === o.d && dot(x.axis, o.axis) > 0.999 && Math.abs(x.length - o.length) <= TOL && Math.abs(x.grip - o.grip) <= 0.01 && x.location === o.location);
      if (i < 0) bad.push(`בורג M${o.d} ב-(${o.p.x.toFixed(1)},${o.p.y.toFixed(1)},${o.p.z.toFixed(1)}) אחיזה ${o.grip} לא נמצא`); else lb.splice(i, 1);
    }
    const key = (w: WeldInfo) => `${w.location}|${w.a}|${Math.round(w.length)}`;
    const ow = oc.flatMap((c) => c.welds).map(key).sort().join(), nw = nc.flatMap((c) => c.welds).map(key).sort().join();
    if (ow !== nw) bad.push(`ריתוכים\n${ow}\n${nw}`);
    expect(bad.slice(0, 6)).toEqual([]);
    const f0 = computeFabrication(p0, d0), f1 = computeFabrication(p1, d1);
    const errs = (d: DerivedModel) => d.issues.filter((i) => i.severity === 'error').map((i) => `${i.code} ${i.message}`);
    const valid = errs(d0).length === 0;
    if (valid) expect(errs(d1)).toEqual(errs(d0));
    const warns = (d: DerivedModel) => d.issues.filter((i) => i.severity === 'warning' && !i.elementId?.startsWith('C.CD.')).map((i) => i.code).sort();
    if (valid) expect(warns(d1)).toEqual(warns(d0));
    const col = (f: typeof f0) => f.parts.filter((x) => x.kind === 'column').map((x) => `${x.mark}:${x.weight.toFixed(2)}:${x.length.toFixed(1)}:${x.holes.length}`).sort();
    expect(col(f1)).toEqual(col(f0));
    const ids0 = new Set(oc.flatMap((c) => c.parts)), ids1 = new Set(nc.flatMap((c) => c.parts));
    const rel = (f: typeof f0) => f.parts.filter((x) => (f === f0 ? ids0 : ids1).has(x.memberId) && x.kind === 'plate');
    const markW = (ps: ReturnType<typeof rel>) => ps.map((x) => `${x.mark}:${x.weight.toFixed(2)}:${x.length.toFixed(1)}:${x.holes.length}`).sort();
    expect(markW(rel(f1))).toEqual(markW(rel(f0)));
    expect(f1.assemblies.length).toBe(f0.assemblies.length);
    const nc1 = (d: DerivedModel, p: Project, ps: ReturnType<typeof rel>) => ps.map((x) => { const ls = partToNc1(x, p, d, 1).split('\r\n'); const bo = ls.indexOf('BO'); return [ls.slice(8, 23).join('|'), ...(bo >= 0 ? ls.slice(bo + 1, ls.indexOf('EN')).sort() : [])].join('~'); }).sort();
    expect(nc1(d1, p1, rel(f1))).toEqual(nc1(d0, p0, rel(f0)));
  });

  it('שרטוטים: גיליון הפרט המותאם נבנה (ללא שגיאה) והגיליון הרגיל מוחלף בו', () => {
    const p0 = proj(false), p1 = proj(true), d0 = generate(p0), d1 = generate(p1);
    const run = (p: Project, d: DerivedModel) => { const f = computeFabrication(p, d), bom = computeBom(d, f); return new Map(drawingCatalog(p, d, f).map((df) => [df.id, buildSheet(df, p, d, f, bom)])); };
    const a = run(p0, d0), b = run(p1, d1);
    expect([...a.keys()].filter((k) => !b.has(k)).map((k) => k.replace(/~\d+$/, ''))).toContain('D-CONN-eave');
    expect([...b.keys()].filter((k) => !a.has(k)).some((k) => k.startsWith(`D-CONN-cd-${EAVE_RECIPE_ID}`))).toBe(true);
    const sh = b.get(`D-CONN-cd-${EAVE_RECIPE_ID}`)!;
    expect(sh.ents.filter((e) => e.k === 'line').length).toBeGreaterThan(50);
  });
});
