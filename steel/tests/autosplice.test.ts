import { describe, expect, it } from 'vitest';
import { dot, sub } from '../src/core/vec';
import { localFrame } from '../src/geometry/frame';
import { computeFabrication } from '../src/fab/marks';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { effectiveSplices } from '../src/geometry/autoSplice';
import type { Member, Project, SupportPoint } from '../src/model/types';

const mono = () => {
  const p = newProject('t', defaultBuilding());
  Object.assign(p.building, { roofType: 'mono', width: 14800, eaveLeft: 5000, eaveRight: 6480 });
  p.building.purlins.left.first = 0;
  return p;
};

describe('חיבורי המשך אוטומטיים (ברירת מחדל)', () => {
  it('קורת גג ארוכה מ-12 מ\': מוט מלא מקצה המרזב + השלמה; חיבור פלטות קצה מוברג; אין אזהרת חומר גלם', () => {
    const d = generate(mono());
    const parts = d.parts.filter((x) => x.memberId === 'F1.RAF');
    expect(parts.length).toBe(2);
    expect(parts.every((x) => x.length <= 12000)).toBe(true);
    expect(parts[0].length).toBeGreaterThan(11500); // מוט כמעט מלא, התפר לפני תומך פטה
    expect(d.issues.some((i) => i.code === 'PART_STOCK' && /RAF/.test(i.elementId ?? ''))).toBe(false);
    expect(parts[1].t0 - parts[0].t1).toBeCloseTo(24, 6); // שתי פלטות 12 בתפר
    const c = d.connections.find((x) => x.id === 'C.RS.F1.RAF.1')!;
    expect(c.type).toBe('beam-splice');
    expect(c.bolts.length).toBe(8);
    expect(c.bolts.every((b) => b.d === 16 && b.location === 'site')).toBe(true);
    expect(c.welds.every((w) => w.location === 'shop')).toBe(true);
    expect(d.byId.get('C.RS.F1.RAF.1.PL1')!.profile).toBe('PL150x12');
    // התפר אינו על תומך פטה
    const t = d.splices.find((s) => s.memberId === 'F1.RAF')!.t;
    const raf = d.byId.get('F1.RAF')!;
    const L = Math.hypot(raf.end.x - raf.start.x, raf.end.z - raf.start.z);
    const sup = d.supports.filter((s) => s.rafterId === 'F1.RAF').map((s) => ((s.p.x - raf.start.x) * (raf.end.x - raf.start.x) + (s.p.z - raf.start.z) * (raf.end.z - raf.start.z)) / L);
    expect(Math.min(...sup.map((x) => Math.abs(x - t)))).toBeGreaterThanOrEqual(160);
    expect(d.issues.filter((i) => i.code === 'CLASH')).toEqual([]);
    expect(d.issues.some((i) => i.code === 'AUTO_SPLICE')).toBe(true);
  });
  it('פטות 30 מ\' מחולקות אוטומטית מעל תומכים; כיבוי — חלק אחד ואזהרה; מיקום ידני גובר', () => {
    const p = newProject('t', defaultBuilding());
    let d = generate(p);
    expect(d.parts.filter((x) => x.memberId === 'PL.L.03').every((x) => x.length <= 12000)).toBe(true);
    p.settings.autoSplice = false;
    d = generate(p);
    expect(d.parts.filter((x) => x.memberId === 'PL.L.03').length).toBe(1);
    expect(d.issues.some((i) => i.code === 'PART_STOCK')).toBe(true);
    p.settings.autoSplice = true;
    p.splices['PL.L.03'] = [];
    d = generate(p);
    expect(d.parts.filter((x) => x.memberId === 'PL.L.03').length).toBe(1); // רשימה ריקה מפורשת = ללא חיבור
  });
});

describe('אופציות חלוקה וקושרות ארוכות', () => {
  it('חלקים שווים; פלטות חיזוק בחיבור ההמשך; קושרות גג ארוכות מחולקות לפנלים; שורת קשירה מחולקת', () => {
    const p = mono();
    let d = generate(p);
    // קושרות X: אלכסון ≤ 12 מ' — שני פנלים לאורך השיפוע
    expect(d.members.filter((m) => /^BR\.R1\.M\.[12]\.[12]$/.test(m.id)).length).toBe(4);
    expect(d.issues.filter((i) => i.code === 'PART_STOCK')).toEqual([]);
    expect(d.issues.filter((i) => i.code === 'CLASH')).toEqual([]);
    p.settings.spliceMode = 'equal';
    p.settings.spliceStiffeners = true;
    d = generate(p);
    const parts = d.parts.filter((x) => x.memberId === 'F1.RAF');
    expect(Math.abs(parts[0].length - parts[1].length)).toBeLessThan(400); // חלקים שווים (פחות הסטה מתומך)
    const c = d.connById.get('C.RS.F1.RAF.1')!;
    expect(c.parts.filter((x) => /\.ST[TB]$/.test(x)).length).toBe(4);
    expect(c.bolts.every((b) => b.holesIn.length === 2)).toBe(true);
    expect(d.issues.filter((i) => i.code === 'CLASH')).toEqual([]);
  });
});

/** T117: תפר אוטומטי באזור אסור מוזז למיקום החוקי הקרוב, עם אזהרה; בלי מיקום חוקי — אזהרה בלבד */
const v = (x: number, y: number, z: number) => ({ x, y, z });
const member = (id: string, kind: 'rafter' | 'column', start: ReturnType<typeof v>, end: ReturnType<typeof v>): Member => ({
  id, kind, label: `קורה ${id}`, start, end, profile: 'IPE300', material: 'S235', rollDeg: 0, mirror: false, anchor: 'center', refUp: v(0, 0, 1), source: 'generated', manualPlacement: false, frameId: 'F1',
});
const raf = (L: number, rise = 0) => member('R', 'rafter', v(0, 0, 5000), v(L, 0, 5000 + rise));
const sup = (t: number): SupportPoint => ({ id: `S${t}`, p: v(t, 0, 5200), purlinId: 'P', rafterId: 'R' } as SupportPoint);
const proj = (f?: (p: Project) => void) => { const p = newProject('asp', defaultBuilding()); p.building.ridgeReinf = undefined; f?.(p); return p; };
const run = (m: Member, supports: number[], p = proj(), others: Member[] = []) => effectiveSplices(p, [m, ...others], supports.map(sup));
const zoneMsgs = (r: ReturnType<typeof run>) => r.issues.filter((i) => i.code === 'SPLICE_ZONE').map((i) => i.message);
const pieces = (ts: number[], L: number) => { const c = [0, ...ts, L]; return c.slice(1).map((x, i) => x - c[i]! - (i > 0 ? 12 : 0) - (i < ts.length ? 12 : 0)); };
const legal = (ts: number[], L: number) => expect(Math.max(...pieces(ts, L))).toBeLessThanOrEqual(12000.5); // ASP-Z6

describe('ASP-Z הזזת תפר מאזור אסור', () => {
  it('ASP-Z1: תושבת במיקום הנומינלי ⇒ מוזז לקצה האזור, אזהרה עם "מ-X ל-Y" וסוג', () => {
    const r = run(raf(20000), [12012]);
    expect(r.splices.R).toEqual([11852]);
    expect(zoneMsgs(r)).toEqual(['קורה R: תפר אוטומטי הוזז מ-12.01 מ\' ל-11.85 מ\' (תושבת פטה).']);
    expect(r.issues[0]!.severity).toBe('warning');
    expect(r.issues[0]!.elementId).toBe('R');
    legal(r.splices.R!, 20000);
  });
  it('ASP-Z2: שארית קצרה דוחפת אל תוך תושבת ⇒ ממשיך למיקום חוקי, עם אזהרה', () => {
    const r = run(raf(24300), [23800]);
    expect(r.splices.R).toEqual([12012, 23640]);
    expect(zoneMsgs(r).length).toBe(1);
    expect(zoneMsgs(r)[0]).toContain('ל-23.64 מ\'');
    legal(r.splices.R!, 24300);
  });
  it('ASP-Z3: אין מיקום חוקי ⇒ נשאר כמו קודם, אזהרה בלבד', () => {
    const all = Array.from({ length: 60 }, (_, i) => 500 + i * 200);
    const r = run(raf(12300), all);
    expect(r.splices.R!.length).toBe(1);
    expect(zoneMsgs(r).length).toBe(1);
    expect(zoneMsgs(r)[0]).toContain('אין מיקום חוקי');
    expect(zoneMsgs(r)[0]).toContain('(תושבת פטה)');
    legal(r.splices.R!, 12300);
  });
  it('ASP-Z4: ראש עמוד', () => {
    const col = member('C', 'column', v(12012, 0, 0), v(12012, 0, 5000));
    const r = run(raf(20000), [], proj(), [col]);
    expect(r.splices.R).toEqual([10712]);
    expect(zoneMsgs(r)[0]).toContain('(ראש עמוד)');
  });
  it('ASP-Z4: משולש רכס', () => {
    const p = proj((q) => { q.building.ridgeReinf = { type: 'plate', length: 700 } as never; });
    const r = run(raf(12600, 100), [], p);
    expect(r.splices.R!.length).toBe(1);
    expect(r.splices.R![0]!).toBeLessThanOrEqual(11650);
    expect(zoneMsgs(r)[0]).toContain('(משולש רכס)');
  });
  it('ASP-Z4: פחות מ-500 מ"מ מהקצה', () => {
    const r = run(raf(12300), []);
    expect(r.splices.R).toEqual([11800]);
    expect(zoneMsgs(r)).toEqual(['קורה R: תפר אוטומטי הוזז מ-12.01 מ\' ל-11.80 מ\' (פחות מ-500 מ"מ מהקצה).']);
  });
  it('ASP-Z5: תפרים חוקיים — אין אזהרה; תפרים ידניים לא נוגעים', () => {
    const r = run(raf(20000), [3000, 9000, 15000]);
    expect(r.splices.R).toEqual([12012]);
    expect(zoneMsgs(r)).toEqual([]);
    const man = run(raf(20000), [8000], proj((q) => { q.splices.R = [8000]; }));
    expect(man.splices.R).toEqual([8000]);
    expect(zoneMsgs(man)).toEqual([]);
  });
  it('ASP-Z5: מיקומי התפרים במבני הדוגמה זהים ל-1.161.0 (מלבד חלוקה שווה)', () => {
    const at = (f: (p: Project) => void) => { const p = newProject('t', defaultBuilding()); f(p); const d = generate(p); return [...new Set(d.splices.filter((x) => d.byId.get(x.memberId)!.kind === 'rafter').map((x) => `${x.memberId.replace(/^F\d+\./, '')}:${x.t}`))]; };
    expect(at((p) => { Object.assign(p.building, { roofType: 'mono', width: 14800, eaveLeft: 5000, eaveRight: 6480 }); p.building.purlins.left.first = 0; })).toEqual(['RAF:11982']);
    expect(at((p) => { p.building.width = 30000; })).toEqual(['RAF.R:11804']);
    // חלוקה שווה: ב-1.161.0 הנומינלי נפל על תושבת והוזז לאחור ל-10317; הנקודה החוקית הקרובה היא קדימה (החלטת בעלים)
    expect(at((p) => { p.building.width = 30000; p.settings.spliceMode = 'equal'; })).toEqual(['RAF.R:10638']);
    expect(at((p) => { p.building.width = 40000; })).toEqual(['RAF.R:12003', 'RAF.R:24027']);
  });
  it('generate מציג את האזהרה', () => {
    const p = newProject('t', defaultBuilding());
    p.building.width = 30000;
    const d = generate(p);
    expect(d.issues.some((i) => i.code === 'SPLICE_ZONE' && i.elementId === 'F1.RAF.R')).toBe(true);
  });
});

describe('ASP-F החלק נגמר בפני הפלטה — לפי העובי בפועל', () => {
  for (const [prof, T] of [['RHS200x200x8', 20], ['RHS200x100x8', 20], ['IPE300', 12]] as const) for (const engine of ['code', 'recipe'] as const) for (const how of ['ידני', 'אוטומטי'] as const) {
    it(`${prof} · ${engine} · ${how}: פלטה ${T}`, () => {
      const p = mono(); p.building.rafterProfile = prof;
      if (engine === 'recipe') p.settings.spliceEngine = 'recipe';
      if (how === 'ידני') p.splices = { 'F1.RAF': [5000, 10000] };
      const d = generate(p), m = d.byId.get('F1.RAF')!, f = localFrame(m), parts = d.parts.filter((x) => x.memberId === m.id);
      expect(parts.length).toBe(how === 'ידני' ? 3 : 2);
      for (let i = 0; i + 1 < parts.length; i++) {
        const c = d.connections.find((x) => x.id === `C.RS.F1.RAF.${i + 1}`)!;
        const at = c.parts.map((x) => d.byId.get(x)).filter((x): x is Member => x?.kind === 'plate').map((x) => dot(sub(x.start, m.start), f.ex)).sort((a, b) => a - b);
        expect(at).toHaveLength(2);
        expect(parts[i]!.t1).toBeCloseTo(at[0]! - T / 2, 3); // קצה החלק = הפנים החיצוניים של הפלטה שלו
        expect(parts[i + 1]!.t0).toBeCloseTo(at[1]! + T / 2, 3);
      }
      expect(parts.every((x) => x.length <= p.settings.stockLength + 0.5)).toBe(true);
      const fab = computeFabrication(p, d).parts.filter((x) => x.memberId === m.id);
      expect(fab.map((x) => Math.round(x.length * 10))).toEqual(parts.map((x) => Math.round(x.length * 10)));
    });
  }
});
