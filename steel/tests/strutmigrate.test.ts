/**
 * MIG-01..05: "ריתוך ישיר" בתמוכות בין קורות הוסר (ביקורת T111) — קבצים ישנים (סכמה 8) מומרים לפלטת קצה מוברגת, פעם אחת, עם הודעה.
 * הנתונים סינתטיים (newProject).
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultRafterStruts } from '../src/geometry/rafterStruts';
import { auditContacts } from '../src/geometry/audit';
import { fromFileJson, loadNotices, strutConvertedCount, toFileJson } from '../src/model/migrate';
import { convertStrutPresets } from '../src/model/migrate';
import { assignDetail } from '../src/commands/commands';
import { detailInfo } from '../src/model/connRegistry';
import { builtinStartDraft } from '../src/ui/studioStart';
import type { CustomDetail, Project } from '../src/model/types';

const weldCopy = (id: string): CustomDetail => ({
  id, name: 'ריתוך ישיר — עותק', family: 'any', category: 'brace', match: { member: ['RHS', 'SHS'], host: ['IPE'] },
  vars: [{ name: 'gap', expr: '1' }],
  ops: [{ k: 'cut', id: 'C1', kind: 'perp', at: 'gap' }, { k: 'weld', id: 'W1', part: 'main', a: '4', site: true, len: '400' }],
});

function base(over: Record<string, unknown> = {}): Project {
  const b = defaultBuilding();
  b.bracing.rafterStruts = { ...defaultRafterStruts(), ...over, rows: [{ id: 'r1', from: 'L', toward: 'R', dist: 4000 }, { id: 'r2', from: 'R', toward: 'L', dist: 5000, detail: 'fin' }] };
  return newProject('t', b);
}
/** קובץ כפי שנשמר בגרסה 8 */
const v8 = (p: Project, patch: (d: any) => void = () => {}) => {
  const d: any = JSON.parse(JSON.stringify(p));
  d.schemaVersion = 8;
  patch(d);
  return JSON.stringify({ format: 'kayan-steel-pro', schemaVersion: 8, project: d });
};
const welded = (d: any) => {
  d.building.bracing.rafterStruts.detail = 'weld';
  d.building.bracing.rafterStruts.rows.push({ id: 'r3', from: 'L', toward: 'R', dist: 7000, detail: 'weld' });
};

describe('המרת תמוכות "ריתוך ישיר" (T111)', () => {
  it('MIG-01: ברירת מחדל ושורה ב-weld ⇒ v9, פלטות קצה, ברגי שטח, בלי ריתוך שטח', () => {
    const p = fromFileJson(v8(base(), welded));
    expect(p.schemaVersion).toBe(9);
    const rs = p.building.bracing.rafterStruts!;
    expect(rs.detail).toBe('endplate');
    expect(rs.rows.map((r) => r.detail)).toEqual([undefined, 'fin', 'endplate']);
    const d = generate(p);
    const cs = d.connections.filter((c) => /^C\.RS[13]\./.test(c.id));
    expect(cs.length).toBeGreaterThan(4);
    for (const c of cs) {
      expect(c.welds.filter((w) => w.location === 'site')).toEqual([]);
      expect(c.parts.some((x) => x.endsWith('.PL'))).toBe(true);
      expect(c.bolts.length).toBeGreaterThan(0);
    }
    const ids = new Set(cs.map((c) => c.id));
    expect(auditContacts(d).filter((f) => ids.has(f.conn))).toEqual([]);
    expect(d.issues.filter((i) => i.code === 'CLASH')).toEqual([]);
    const n = loadNotices(p);
    expect(n.map((x) => x.code)).toEqual(['STRUT_WELD']);
    expect(strutConvertedCount(n[0]!, d.connections)).toBe(cs.length);
  });

  it('MIG-02: שמירה ופתיחה חוזרת — בלי המרה ובלי הודעה', () => {
    const p = fromFileJson(v8(base(), welded));
    const again = fromFileJson(toFileJson(p));
    expect(loadNotices(again)).toEqual([]);
    expect(again).toEqual(p);
  });

  it('MIG-03: מהדורה מאושרת ונעולה — רשומת האישור כלשונה, נפתחת מהדורה B בטיוטה; אישור חיבור שהשתנה נמחק', () => {
    const approved = { rev: 'A', date: '2026-01-01T00:00:00.000Z', note: 'אושר', status: 'approved', snapshot: '{"x":1}' };
    const cid = `C.RS1.${base().building.frames[1]!.id}`;
    const other = `C.RS2.${base().building.frames[1]!.id}`;
    const p = fromFileJson(v8(base(), (d) => {
      welded(d);
      d.revision = { current: 'A', locked: true, log: [approved] };
      d.connectionOverrides = { [cid]: { status: 'approved', t: 12 }, [other]: { status: 'approved' } };
    }));
    expect(p.revision.log[0]).toEqual(approved);
    expect(p.revision.current).toBe('B');
    expect(p.revision.locked).toBe(false);
    expect(p.revision.log[1]).toMatchObject({ rev: 'B', status: 'draft' });
    expect(p.connectionOverrides[cid]).toEqual({ t: 12 });
    expect(p.connectionOverrides[other]).toEqual({ status: 'approved' });
    expect(loadNotices(p)[0]).toMatchObject({ code: 'STRUT_WELD', newRevision: 'B' });
  });

  it('MIG-04: הגדרה שמורה ופרט מועתק ששויך לתמוכה', () => {
    const p = fromFileJson(v8(base(), (d) => {
      d.connLibrary = [{ id: 'CP1', family: 'strut', detail: 'strut.weld', name: 'שלנו', params: {} }];
      d.connDefaults = { strut: 'CP1' };
      d.customDetails = [weldCopy('cd-w')];
      d.detailAssign = { 'RS1.1|start': 'cd-w', 'RS1.1|end': 'conv-strut-weld', 'KB.x|start': 'cd-w' };
      d.detailParams = { 'RS1.1|start': { gap: 2 } };
    }));
    expect(p.connLibrary).toEqual([{ id: 'CP1', family: 'strut', detail: 'strut.endplate', name: 'שלנו', params: {} }]);
    expect(p.connDefaults).toEqual({ strut: 'CP1' });
    expect(p.detailAssign).toEqual({ 'KB.x|start': 'cd-w' });
    expect(p.detailParams).toEqual({});
    const n = loadNotices(p)[0]!;
    expect(strutConvertedCount(n, generate(p).connections)).toBe(2); // RS1 בשתי המסגרות שבקצות מפתח 1
    expect(p.customDetails!.map((x) => x.id)).toEqual(['cd-w']); // פרט סטודיו של המשתמש לא נמחק מהספרייה — רק השיוך לתמוכה הומר
    expect(convertStrutPresets([{ id: 'CP2', family: 'strut', detail: 'strut.weld', name: 'x', params: {} }])[0]!.detail).toBe('strut.endplate');
  });

  it('MIG-05: קובץ בלי weld — משתנה רק מספר הגרסה', () => {
    const src = base({ detail: 'fin' });
    const p = fromFileJson(v8(src));
    expect(JSON.parse(JSON.stringify(p))).toEqual({ ...JSON.parse(JSON.stringify(src)), schemaVersion: 9 });
    expect(loadNotices(p)).toEqual([]);
  });

  it('MIG-06: מול מערכת הריתוך הנוכחית (1.150+) — קוד ישן, מתכון ופרט סטודיו: ריתוך התמוכה לפלטה במסגריה על קו המגע, ברגים בשטח', () => {
    const p = fromFileJson(v8(base(), welded));
    const rec = structuredClone(p); rec.building.bracing.rafterStruts!.engine = 'recipe';
    const draft = builtinStartDraft('strut.endplate', 'פלטת קצה')!;
    const ends = generate(p).members.filter((m) => /^RS1\.\d+$/.test(m.id)).flatMap((m) => [`${m.id}|start`, `${m.id}|end`]);
    const studio = assignDetail(ends, draft).run(p);
    for (const [name, q] of [['ישן', p], ['מתכון', rec], ['סטודיו', studio]] as const) {
      const d = generate(q);
      const cs = d.connections.filter((c) => c.members.some((m) => /^RS1\.\d+$/.test(m)));
      expect(cs.length, name).toBeGreaterThan(2);
      expect(d.issues.filter((i) => ['SITE_WELD', 'CD_SITE_WELD', 'CLASH'].includes(i.code)), name).toEqual([]);
      const welds = cs.flatMap((c) => c.welds);
      expect(welds.length, name).toBe(ends.length); // ריתוך אחד לכל קצה תמוכה
      const by = new Map(d.members.map((m) => [m.id, m]));
      for (const w of welds) {
        expect(w.location, name).toBe('shop');
        // נקודות הריתוך נמצאות על פני פלטת הקצה שלו (קו המגע), לא על ווב הקורה
        const pl = by.get(w.between.find((x) => by.get(x)?.kind === 'plate')!)!;
        const t = Number(/x(\d+)$/.exec(pl.profile)![1]);
        for (const pt of [w.from, w.to]) expect(Math.abs(Math.abs(pt.y - pl.start.y) - t / 2) < 1 || Math.abs(pt.y - pl.start.y) < 1, `${name} ${w.id}`).toBe(true);
      }
      for (const c of cs) for (const b of c.bolts) expect(b.location, name).toBe('site');
    }
    expect(builtinStartDraft('strut.weld', 'x')).toBeNull();
    expect(detailInfo(p, 'strut.weld')).toBeUndefined();
  });
});
