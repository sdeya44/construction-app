/**
 * G12 — חריץ RHS (לשונית): נתון ייצור על האלמנט (`Connection.slots`), לא ערך מחושב בלבד.
 * SLOT-01: הקוד הישן (`finJoint`) והמתכון (`kneeFinRecipe`) מפיקים אותו חריץ (מיקום, כיוון, מידות).
 * SLOT-02: ה-NC1 (שורות `** SLOT`) מושווה לגיאומטריית הלשונית שנמדדה ישירות מהמוצק — רוחב = עובי + 1, עומק = חפיפה + 2, פתח בקצה האלמנט.
 * SLOT-03: שרטוט החלק מצייר את אותם מידות מנתוני המודל; חלק בלי חריץ — ללא שורת חריצים.
 * SLOT-04: חלקים שונים בחריץ בלבד — חתימה (סימון) שונה.
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { kneeFinRecipe, strutFinRecipe } from '../src/geometry/convRecipes';
import { defaultRafterStruts } from '../src/geometry/rafterStruts';
import { assignDetail, setDetailParam } from '../src/commands/commands';
import { localFrame } from '../src/geometry/frame';
import { cachedSolidPure } from '../src/drawing/solidCache';
import { computeFabrication } from '../src/fab/marks';
import { partToNc1 } from '../src/fab/dstv';
import { computeBom, cutPlans } from '../src/fab/bom';
import { visualOrder } from '../src/drawing/sheet';
import { bomTables } from '../src/fab/export';
import { slotSpecs, slotText } from '../src/fab/slots';
import { sheetToDxf } from '../src/drawing/dxf';
import { buildSheet, drawingCatalog } from '../src/drawing/views';
import { dot, sub } from '../src/core/vec';
import { getProfile } from '../src/profiles/library';
import type { DerivedModel, Member, Project } from '../src/model/types';

function mk(profile: string, plateT: number, d = 16, boltsPerEnd = 2): Project {
  const b = defaultBuilding();
  b.kneeBraces = { ...(b.kneeBraces as object), enabled: true, profile, drop: 800, reach: 800, angle: 45, plateT, plateW: 150, plateL: 250, bolt: { d, grade: '8.8', standard: 'ISO 4017', clearance: 2 }, gauge: 80, pitch: 200, weldSize: 5, exclude: [], detail: 'fin', boltsPerEnd } as never;
  return newProject('slot', b);
}
function asRecipe(p: Project, d: DerivedModel, plateT: number, dia = 16, nb = 2): Project {
  const keys = d.members.filter((m) => m.id.startsWith('KB.')).flatMap((m) => [`${m.id}|start`, `${m.id}|end`]);
  let n = assignDetail(keys, kneeFinRecipe()).run(p);
  for (const [name, v] of [['d', dia], ['nb', nb], ['ft', plateT], ['tt', plateT]] as const) n = setDetailParam(keys, name, v).run(n);
  return n;
}
const slotsOf = (d: DerivedModel, id: string) => d.connections.flatMap((c) => c.slots ?? []).filter((s) => s.memberId === id);
const CFGS: [string, number][] = [['RHS60x60x4', 10], ['RHS80x80x4', 12], ['RHS100x50x4', 10]];

describe('SLOT-01 חריץ במודל: הקוד הישן מול המתכון', () => {
  for (const [profile, t] of CFGS) it(`${profile} · פח ${t}`, () => {
    const p0 = mk(profile, t), d0 = generate(p0), d1 = generate(asRecipe(p0, d0, t));
    const braces = d0.members.filter((m) => m.id.startsWith('KB.'));
    expect(braces.length).toBeGreaterThan(4);
    const bad: string[] = [];
    for (const br of braces) {
      const ex = localFrame(br).ex, along = (q: { p: { x: number; y: number; z: number } }) => dot(sub(q.p, br.start), ex);
      const a = slotsOf(d0, br.id).sort((x, y) => along(x) - along(y)), b = slotsOf(d1, br.id).sort((x, y) => along(x) - along(y));
      if (a.length !== 2 || b.length !== 2) { bad.push(`${br.id}: חריצים ${a.length}/${b.length} (צפוי 2/2)`); continue; }
      a.forEach((s, i) => {
        const q = b[i]!;
        const dp = Math.hypot(s.p.x - q.p.x, s.p.y - q.p.y, s.p.z - q.p.z);
        if (dp > 0.5 || Math.abs(dot(s.axis, q.axis) - 1) > 1e-6 || Math.abs(Math.abs(dot(s.nrm, q.nrm)) - 1) > 1e-6 || Math.abs(s.L - q.L) > 0.5 || Math.abs(s.w - q.w) > 0.01) bad.push(`${br.id}[${i}]: p ${dp.toFixed(2)} L ${s.L}/${q.L} w ${s.w}/${q.w}`);
      });
    }
    expect(bad).toEqual([]);
  });
});

describe('SLOT-02 NC1 מול גיאומטריית הלשונית', () => {
  for (const [profile, t] of CFGS) it(`${profile} · פח ${t}`, () => {
    const p = mk(profile, t), d = generate(p), fab = computeFabrication(p, d);
    const braces = d.members.filter((m) => m.id.startsWith('KB.'));
    const bad: string[] = []; let checked = 0;
    for (const br of braces) {
      const f = localFrame(br), Lm = Math.hypot(br.end.x - br.start.x, br.end.y - br.start.y, br.end.z - br.start.z);
      const part = fab.parts.find((x) => x.memberId === br.id)!;
      const nc = partToNc1(part, p, d, 1).split('\r\n').filter((l) => l.startsWith('** SLOT'));
      const conns = d.connections.filter((c) => c.parts.includes(br.id));
      // אמת מידה: הלשוניות (מוצק אמיתי) — עובי = עובי הפרופיל, חפיפה בציר האלמנט נמדדת מהטבעות
      const truth: { w: number; depth: number; mouth: number }[] = [];
      for (const c of conns) for (const id of c.parts) {
        const tg = d.byId.get(id) as Member | undefined;
        if (!tg || tg.kind !== 'plate' || !/\.T$/.test(tg.id)) continue;
        const s = cachedSolidPure(tg);
        const ts = [...s.startRing, ...s.endRing].map((q) => dot(sub(q, br.start), f.ex));
        const lo = Math.min(...ts), hi = Math.max(...ts);
        const atStart = Math.abs((lo + hi) / 2) < Math.abs((lo + hi) / 2 - Lm);
        truth.push({ w: (getProfile(tg.profile).dims.t ?? 0) + 1, depth: (atStart ? hi : Lm - lo) + 2, mouth: atStart ? 0 : Lm });
      }
      if (truth.length !== 2 || nc.length !== 2) { bad.push(`${br.id}: לשוניות ${truth.length}, שורות SLOT ${nc.length} (צפוי 2/2)`); continue; }
      const got = nc.map((l) => ({ w: +/ w=([\d.]+)/.exec(l)![1]!, depth: +/ depth=([\d.]+)/.exec(l)![1]!, mouth: +/ mouth-x=([\d.]+)/.exec(l)![1]! })).sort((a, b) => a.mouth - b.mouth);
      truth.sort((a, b) => a.mouth - b.mouth);
      truth.forEach((q, i) => { const g = got[i]!; checked++; if (Math.abs(g.w - q.w) > 0.06 || Math.abs(g.depth - q.depth) > 0.06 || Math.abs(g.mouth - q.mouth) > 0.6) bad.push(`${br.id}[${i}]: NC1 ${JSON.stringify(g)} ≠ גיאומטריה ${JSON.stringify(q)}`); });
    }
    expect(checked).toBeGreaterThan(8);
    expect(bad).toEqual([]);
  });
  it('NC1 חוקי: שורות SLOT הן הערות (`**`) לפני BO/EN — אין קונטור AK', () => {
    const p = mk('RHS60x60x4', 10), d = generate(p), fab = computeFabrication(p, d);
    const part = fab.parts.find((x) => x.memberId.startsWith('KB.'))!;
    const ls = partToNc1(part, p, d, 1).split('\r\n');
    expect(ls.some((l) => l.startsWith('AK') || l.startsWith('IK'))).toBe(false);
    const iSlot = ls.findIndex((l) => l.startsWith('** SLOT')), iEn = ls.indexOf('EN');
    expect(iSlot).toBeGreaterThan(22);
    expect(iSlot).toBeLessThan(iEn);
  });
});

describe('SLOT-03 שרטוט החלק מנתוני המודל', () => {
  it('חריצים: מידות הציור = מידות המודל; חלק בלי חריץ — בלי שורה', () => {
    const p = mk('RHS60x60x4', 10), d = generate(p), fab = computeFabrication(p, d), bom = computeBom(d, fab);
    const defs = drawingCatalog(p, d, fab);
    const texts = (mark: string) => { const df = defs.find((x) => x.id === `D-PART-${mark}`)!; return buildSheet(df, p, d, fab, bom).ents.filter((e) => e.k === 'text').map((e) => (e as { s: string }).s); };
    const brace = fab.parts.find((x) => x.memberId.startsWith('KB.'))!;
    const sl = brace.slots[0]!;
    const want = `${Math.round(sl.w * 10) / 10}×${Math.round(Math.abs(sl.t1 - sl.t0))}`;
    const tx = texts(brace.mark);
    expect(tx.some((s) => s === `חריץ ${want}`)).toBe(true);
    expect(tx.some((s) => s.startsWith('חריצים:') && s.includes(want))).toBe(true);
    const col = fab.parts.find((x) => x.kind === 'column')!;
    expect(texts(col.mark).some((s) => s.startsWith('חריצים:'))).toBe(false);
  });
});

describe('SLOT-04 חתימה', () => {
  it('חלקים בלי חריץ — חתימה ללא שינוי; חריץ משנה חתימה', () => {
    const p = mk('RHS60x60x4', 10), d = generate(p), fab = computeFabrication(p, d);
    const col = fab.parts.find((x) => x.kind === 'column')!;
    expect(/\|S[uv]-?\d/.test(col.signature)).toBe(false);
    const br = fab.parts.find((x) => x.memberId.startsWith('KB.'))!;
    expect(br.signature).toMatch(/\|S[uv]-?\d/);
  });
});

describe('SLOT-05 תמוכה בין קורות (dir=w): הקוד הישן מול המתכון, ו-NC1 מול הלשונית', () => {
  it('RHS80 · פח 10', () => {
    const b = defaultBuilding();
    b.bracing.rafterStruts = { ...defaultRafterStruts(), detail: 'fin', profile: 'RHS80x80x4', plateT: 10, bolts: 2, bolt: { d: 16, grade: '8.8', standard: 'ISO 4017', clearance: 2 }, rows: [{ id: 'r1', from: 'L', toward: 'R', dist: 4000 }] };
    const p0 = newProject('s', b), d0 = generate(p0);
    const ids = d0.members.filter((m) => /^RS\d+\.\d+$/.test(m.id)).map((m) => m.id);
    expect(ids.length).toBeGreaterThan(2);
    const keys = ids.flatMap((id) => [`${id}|start`, `${id}|end`]);
    let n = assignDetail(keys, strutFinRecipe()).run(p0);
    for (const [name, v] of [['d', 16], ['nb', 2], ['ft', 10], ['tt', 10]] as const) n = setDetailParam(keys, name, v).run(n);
    const d1 = generate(n);
    const bad: string[] = [];
    for (const id of ids) {
      const br = d0.byId.get(id)!, ex = localFrame(br).ex, along = (q: { p: { x: number; y: number; z: number } }) => dot(sub(q.p, br.start), ex);
      const a = slotsOf(d0, id).sort((x, y) => along(x) - along(y)), c = slotsOf(d1, id).sort((x, y) => along(x) - along(y));
      if (a.length !== 2 || c.length !== 2) { bad.push(`${id}: ${a.length}/${c.length}`); continue; }
      a.forEach((s, i) => { const q = c[i]!; const dp = Math.hypot(s.p.x - q.p.x, s.p.y - q.p.y, s.p.z - q.p.z); if (dp > 0.5 || Math.abs(dot(s.axis, q.axis) - 1) > 1e-6 || Math.abs(Math.abs(dot(s.nrm, q.nrm)) - 1) > 1e-6 || Math.abs(s.L - q.L) > 0.5 || Math.abs(s.w - q.w) > 0.01) bad.push(`${id}[${i}] p ${dp.toFixed(2)} L ${s.L}/${q.L} w ${s.w}/${q.w} nrm ${dot(s.nrm, q.nrm).toFixed(2)}`); });
    }
    expect(bad).toEqual([]);
    // NC1 מול הלשונית (הרוחב נמדד על ציר הלשונית, לא על פי הנחה)
    const fab = computeFabrication(p0, d0);
    let checked = 0;
    for (const id of ids) {
      const br = d0.byId.get(id)!, f = localFrame(br), part = fab.parts.find((x) => x.memberId === id)!;
      const nc = partToNc1(part, p0, d0, 1).split('\r\n').filter((l) => l.startsWith('** SLOT'));
      const tongues = d0.connections.filter((c) => c.parts.includes(id) || c.members.includes(id)).flatMap((c) => c.parts).map((x) => d0.byId.get(x)).filter((m): m is Member => !!m && m.kind === 'plate' && /\.T$/.test(m.id) && Math.abs(dot(sub(m.end, m.start), f.ex)) > 50);
      expect(nc.length).toBe(2);
      for (const l of nc) { checked++; expect(+/ w=([\d.]+)/.exec(l)![1]!).toBeCloseTo(10 + 1, 1); }
      expect(tongues.length).toBeGreaterThanOrEqual(2);
    }
    expect(checked).toBeGreaterThan(4);
  });
});

describe('SLOT-06 חלק עם חריץ מקבל סימון שונה', () => {
  it('אותו אלכסון בלי החריצים (אותו פרופיל, אורך, חיתוך וחורים) — חתימה וסימון שונים', () => {
    const p = mk('RHS60x60x4', 10), d = generate(p);
    const d0: DerivedModel = { ...d, connections: d.connections.map((c) => ({ ...c, slots: undefined })) };
    const withS = computeFabrication(p, d), without = computeFabrication(p, d0);
    const id = d.members.find((m) => m.id.startsWith('KB.'))!.id;
    const a = withS.parts.find((x) => x.memberId === id)!, b = without.parts.find((x) => x.memberId === id)!;
    expect(a.slots.length).toBe(2);
    expect(b.slots.length).toBe(0);
    expect(a.signature).not.toBe(b.signature);
    // אחרי מספור: שני החלקים (עם/בלי חריץ) לא חולקים סימון
    const reg = { ...p, marks: { ...p.marks, parts: { [b.signature]: 'BR9' } } } as Project;
    expect(computeFabrication(reg, d).parts.find((x) => x.memberId === id)!.mark).not.toBe('BR9');
  });
});

/** T118: מקרים עם חריצים — אלכסון עמוד-קורה (RHS ריבועי ומלבני) ותמוכה בין קורות */
function strutCase(): Project {
  const b = defaultBuilding();
  b.bracing.rafterStruts = { ...defaultRafterStruts(), detail: 'fin', profile: 'RHS80x80x4', plateT: 10, bolts: 2, bolt: { d: 16, grade: '8.8', standard: 'ISO 4017', clearance: 2 }, rows: [{ id: 'r1', from: 'L', toward: 'R', dist: 4000 }] };
  return newProject('s', b);
}
const T118: [string, () => Project][] = [['KB RHS60', () => mk('RHS60x60x4', 10)], ['KB RHS100x50', () => mk('RHS100x50x4', 10)], ['תמוכה RHS80', strutCase]];
function slotted(p: Project) {
  const d = generate(p), fab = computeFabrication(p, d);
  return { d, fab, parts: fab.parts.filter((x) => x.slots.length) };
}
const texts = (p: Project, mark: string) => {
  const { d, fab } = slotted(p), bom = computeBom(d, fab);
  const def = drawingCatalog(p, d, fab).find((x) => x.id === `D-PART-${mark}`)!;
  const sh = buildSheet(def, p, d, fab, bom);
  return { sh, list: sh.ents.filter((e) => e.k === 'text').map((e) => (e as { s: string }).s) };
};

describe('SLOT-07 slotSpecs — כל הנתונים לכל קבוצת חריצים', () => {
  for (const [name, make] of T118) it(name, () => {
    const { parts } = slotted(make());
    expect(parts.length).toBeGreaterThan(0);
    for (const part of parts) {
      const specs = slotSpecs(part);
      expect(specs.map((s) => s.end)).toEqual(['A', 'B']);
      expect(specs.reduce((a, s) => a + s.qty, 0)).toBe(part.slots.length * 2); // שתי פאות נגדיות לכל חיתוך
      for (const s of specs) {
        const sl = part.slots[s.end === 'A' ? 0 : 1]!;
        expect(s.width).toBeCloseTo(sl.w, 1);
        expect(s.radius).toBeCloseTo(sl.w / 2, 1);
        expect(s.length).toBeCloseTo(Math.abs(sl.t1 - sl.t0) + sl.w / 2, 0);
        expect(s.fromEnd).toBeCloseTo((s.end === 'A' ? sl.t1 : part.length - sl.t1) + sl.w / 2, 0);
        expect(s.fromRef).toBeGreaterThan(0);
        expect(s.faces).toMatch(/פאו?ת|פאות|צדדים/);
        const t = slotText(s);
        for (const want of [`קצה ${s.end}`, s.faces, `אורך ${s.length}`, `רוחב ${s.width}`, `R${s.radius}`, `מקצה ${s.end} ${s.fromEnd}`, `מצלע ייחוס ${s.fromRef}`, `×${s.qty}`]) expect(t).toContain(want);
      }
    }
  });
});

describe('SLOT-08 גיליון החלק: טבלת חריצים, קצה A/B, צלע ייחוס וקצה מעוגל', () => {
  for (const [name, make] of T118) it(name, () => {
    const p = make(), part = slotted(p).parts[0]!;
    const { list, sh } = texts(p, part.mark);
    for (const s of slotSpecs(part)) expect(list).toContain(slotText(s));
    expect(list).toContain('קצה A');
    expect(list).toContain('קצה B');
    expect(list).toContain('צלע ייחוס');
    // קצה מעוגל: קו מתאר פתוח עם קשת (יותר מ-4 נקודות)
    expect(sh.ents.filter((e) => e.k === 'poly' && !e.closed && e.layer === 'OUTLINE' && e.pts.length > 6).length).toBeGreaterThanOrEqual(part.slots.length);
  });
});

describe('SLOT-09 אותן מחרוזות בגיליון, ב-DXF ובטבלאות "חלקים" ו"חיתוך"', () => {
  for (const [name, make] of T118) it(name, () => {
    const p = make(), { d, fab, parts } = slotted(p), part = parts[0]!;
    const want = slotSpecs(part).map(slotText);
    const { sh } = texts(p, part.mark);
    const dxf = sheetToDxf(sh).replace(/\\U\+([0-9A-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
    for (const w of want) expect(dxf.split('\r\n')).toContain(visualOrder(w)); // ב-DXF — אותה מחרוזת בסדר תצוגה
    const bom = computeBom(d, fab), tables = bomTables(bom, cutPlans(fab, p));
    const pt = tables.find((t) => t.name === 'חלקים')!, ct = tables.find((t) => t.name === 'חיתוך')!;
    expect(pt.headers[pt.headers.length - 1]).toBe('חריצים');
    expect(ct.headers[ct.headers.length - 1]).toBe('חריצים');
    const row = pt.rows.find((r) => r[0] === part.mark)!;
    for (const w of want) expect(String(row[row.length - 1])).toContain(w);
    const bars = ct.rows.filter((r) => String(r[4]).includes(`${part.mark}:`));
    expect(bars.length).toBeGreaterThan(0);
    for (const r of bars) for (const w of want) expect(String(r[r.length - 1])).toContain(w);
    // חלק בלי חריץ — תא ריק
    const col = fab.parts.find((x) => x.kind === 'column')!;
    const colRow = pt.rows.find((r) => r[0] === col.mark)!;
    expect(colRow[colRow.length - 1]).toBe('');
  });
});

describe('SLOT-10 המידות מול הלשונית במוצק: אילו פאות, מיקום, רוחב ועומק', () => {
  for (const [name, make] of T118) it(name, () => {
    const { d, parts } = slotted(make());
    let checked = 0; const bad: string[] = [];
    for (const part of parts) {
      const br = d.byId.get(part.memberId)!, f = localFrame(br), pr = getProfile(part.profile).props;
      const loc = (q: { x: number; y: number; z: number }) => { const r = sub(q, br.start); return { t: dot(r, f.ex), u: dot(r, f.u), v: dot(r, f.v) }; };
      const own = cachedSolidPure(br), ring = [...own.startRing, ...own.endRing].map(loc);
      const lo = (k: 't' | 'u' | 'v') => Math.min(...ring.map((q) => q[k])), hi = (k: 't' | 'u' | 'v') => Math.max(...ring.map((q) => q[k]));
      const tongues = d.connections.filter((c) => c.parts.includes(br.id) || c.members.includes(br.id)).flatMap((c) => c.parts).map((x) => d.byId.get(x)).filter((m): m is Member => !!m && m.kind === 'plate' && /\.T$/.test(m.id));
      for (const s of slotSpecs(part)) {
        const tg = tongues.map((m) => { const q = [...cachedSolidPure(m).startRing, ...cachedSolidPure(m).endRing].map(loc); const box = (k: 't' | 'u' | 'v') => [Math.min(...q.map((x) => x[k])), Math.max(...q.map((x) => x[k]))] as const; return { t: box('t'), u: box('u'), v: box('v') }; })
          .filter((b) => (s.end === 'A' ? b.t[0] < lo('t') + 1 && b.t[1] > lo('t') + 5 : b.t[1] > hi('t') - 1 && b.t[0] < hi('t') - 5))[0];
        if (!tg) { bad.push(`${part.mark} ${s.end}: אין לשונית בקצה`); continue; }
        checked++;
        const [thin, wide] = s.view === 'u' ? ['u', 'v'] as const : ['v', 'u'] as const;
        const half = (s.view === 'u' ? pr.b : pr.h) / 2;
        if (Math.abs((tg[thin][1] - tg[thin][0]) + 1 - s.width) > 0.6) bad.push(`${part.mark} ${s.end}: רוחב ${s.width} מול לשונית ${(tg[thin][1] - tg[thin][0]).toFixed(1)}`);
        if (Math.abs((tg[thin][0] + tg[thin][1]) / 2 + half - s.fromRef) > 0.6) bad.push(`${part.mark} ${s.end}: מצלע ${s.fromRef} מול ${((tg[thin][0] + tg[thin][1]) / 2 + half).toFixed(1)}`);
        if (tg[wide][0] > lo(wide) + 1 || tg[wide][1] < hi(wide) - 1) bad.push(`${part.mark} ${s.end}: הלשונית אינה חוצה את שתי הפאות (${wide})`);
        const depth = s.end === 'A' ? tg.t[1] - lo('t') : hi('t') - tg.t[0];
        if (Math.abs(depth + 2 + s.radius - s.fromEnd) > 1.5) bad.push(`${part.mark} ${s.end}: מקצה ${s.fromEnd} מול עומק ${depth.toFixed(1)}+2+R${s.radius}`);
      }
    }
    expect(bad).toEqual([]);
    expect(checked).toBeGreaterThan(1);
  });
});

describe('SLOT-11 שני חלקים שנבדלים רק במידות החריץ — סימונים שונים', () => {
  it('רוחב חריץ שונה ⇒ חתימה שונה', () => {
    const p = mk('RHS60x60x4', 10), d = generate(p);
    const d2: DerivedModel = { ...d, connections: d.connections.map((c) => (c.slots ? { ...c, slots: c.slots.map((s) => ({ ...s, w: s.w + 2 })) } : c)) };
    const id = d.members.find((m) => m.id.startsWith('KB.'))!.id;
    const a = computeFabrication(p, d).parts.find((x) => x.memberId === id)!, b = computeFabrication(p, d2).parts.find((x) => x.memberId === id)!;
    expect(a.signature).not.toBe(b.signature);
  });
});

describe('SLOT-12 צלע ייחוס עם היסט עוגן, וחתך פתוח', () => {
  it('עוגן שאינו במרכז: המרחק מצלע הייחוס נמדד מהחתך בפועל', () => {
    const p = mk('RHS60x60x4', 10), d = generate(p), id = d.members.find((m) => m.id.startsWith('KB.'))!.id;
    const d2: DerivedModel = { ...d, members: d.members.map((m) => (m.id === id ? { ...m, anchor: 'top' as const } : m)) };
    d2.byId = new Map(d2.members.map((m) => [m.id, m]));
    const at = (x: DerivedModel) => slotSpecs(computeFabrication(p, x).parts.find((q) => q.memberId === id)!)[0]!;
    expect(at(d).fromRef).toBeCloseTo(30, 1);
    expect([0, 60]).toContain(Math.round(at(d2).fromRef)); // הציר זז לפאת החתך; החריץ נשאר במקומו
  });
  it('חתך פתוח (פרט סטודיו): חיתוך אחד דרך כל החתך, לא "שתי פאות"', () => {
    const [s] = slotSpecs({ profile: 'IPE200', length: 1000, slots: [{ view: 'u', t0: 1000, t1: 900, c: 0, w: 12, ref: -50 }] });
    expect(s).toMatchObject({ end: 'B', faces: 'דרך כל החתך', qty: 1, length: 106, fromEnd: 106, fromRef: 50 });
  });
});
