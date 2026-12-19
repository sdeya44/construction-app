/**
 * הקובץ היחיד בסטודיו-core שמייבא מהמנוע של התוכנה. כל השאר מדבר JSON.
 * מימוש `StudioApi` מעל מנוע הגיאומטריה הקיים, עם מפגשים לדוגמה (fixtures) ואחסון בזיכרון/מוזרק.
 */
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite, presetFits, type Site, type DetailResult } from '../src/geometry/detail';
import { connQuantities } from '../src/geometry/connQuantities';
import { checkConn } from '../src/geometry/connCheck';
import { connSheetSvg } from '../src/geometry/connSheet';
import { v3 } from '../src/core/vec';
import type { Member } from '../src/model/types';
import type { BuildDTO, CheckDTO, ConnectorDoc, ConnectorSummary, JointDTO, Loads, ReviewDTO, StudioApi } from './contract';

export interface Storage { get(k: string): string | null; set(k: string, v: string): void }
export const memoryStorage = (): Storage => { const m = new Map<string, string>(); return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) }; };

const round = (n: number) => Math.round(n * 100) / 100;
const catOf = (d: ConnectorDoc): ConnectorSummary['category'] => { const c = (d as unknown as { category?: string }).category; return c === 'beam' || c === 'cleat' || c === 'base' || c === 'plate' ? c : 'other'; };

/** מפגשים לדוגמה: אלכסון–עמוד, קורה–אגף עמוד, פטה–קורת גג, בסיס עמוד */
function buildScenario() {
  const b = defaultBuilding(); b.columnProfile = 'HEA200'; b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4', angle: 45 };
  const d = generate(newProject('studio-core', b));
  const col = d.members.find((m) => m.kind === 'column' && m.start.x < 1)!;
  const beam: Member = { id: 'T.BEAM', kind: 'beam', label: 'קורת בדיקה', start: v3(2500, col.start.y, 3000), end: v3(col.start.x, col.start.y, 3000), profile: 'IPE200', material: 'S235', rollDeg: 0, mirror: false, anchor: 'center', refUp: v3(0, 0, 1), source: 'manual', manualPlacement: true };
  const members = [...d.members, beam];
  const kb = members.find((m) => m.id.startsWith('KB.'))!, pur = members.find((m) => m.purlin)!, fr = b.frames[1]!.id;
  const raw: [string, string, Site | null][] = [
    ['J1', 'אלכסון ↔ עמוד', findSite(members, kb, 'start')],
    ['J2', 'קורה ↔ אגף עמוד', findSite(members, beam, 'end')],
    ['J3', 'פטה ↔ קורת גג', findSite(members, pur, `x:${fr}`)],
    ['J4', 'בסיס עמוד', findSite(members, col, 'start')],
  ];
  return { sites: new Map(raw.filter((r) => r[2]).map((r) => [r[0], { label: r[1], site: r[2]! }])) };
}

const hash = (str: string): string => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

export function createEngineStudio(storage: Storage = memoryStorage()): StudioApi {
  const { sites } = buildScenario();
  const lib = detailPresets();
  const userIds = (): string[] => JSON.parse(storage.get('user-ids') ?? '[]');
  const getUser = (id: string): ConnectorDoc | null => { const s = storage.get('user:' + id); return s ? JSON.parse(s) : null; };
  const applied = (jid: string): ConnectorDoc | null => { const s = storage.get('applied:' + jid); return s ? JSON.parse(s) : null; };
  const site = (jid: string) => { const s = sites.get(jid); if (!s) throw new Error('מפגש לא קיים: ' + jid); return s.site; };
  const run = (jid: string, doc: ConnectorDoc): DetailResult => buildDetail(site(jid), doc);
  const statusOf = (jid: string): JointDTO['status'] => { const a = applied(jid); if (!a) return 'none'; const r = run(jid, a); return Object.keys(r.errors).length || r.issues.some((i) => i.severity === 'error') ? 'error' : 'has'; };

  const reviewOf = (jid: string, doc: ConnectorDoc): ReviewDTO => {
    const r = run(jid, doc), warnings = r.issues.filter((i) => i.severity === 'warning').map((i) => ({ code: i.code, message: i.message }));
    const blocked = Object.keys(r.errors).length > 0 || r.issues.some((i) => i.severity === 'error');
    return { blocked, warnings, token: hash(JSON.stringify({ jid, doc, warnings })) };
  };
  const dto = (r: DetailResult): BuildDTO => {
    const q = connQuantities(r, (id) => id);
    return {
      ok: Object.keys(r.errors).length === 0, errors: { ...r.errors },
      issues: r.issues.map((i) => ({ code: i.code, severity: String(i.severity), message: i.message })),
      values: Object.fromEntries(Object.entries(r.values).filter(([, v]) => typeof v === 'number')) as Record<string, number>,
      members: r.members.map((m) => ({ id: m.id, label: m.label, profile: m.profile, start: m.start, end: m.end })),
      plates: [...r.plates.values()].map((g) => ({ id: g.id, name: g.id, center: g.center, X: g.X, Y: g.Y, Z: g.Z, t: round(g.t), w: round(g.w), h: round(g.h), poly: g.poly })),
      bolts: r.conn.bolts.map((b) => ({ id: b.id, d: b.d, holeD: b.hole, grade: b.grade, length: (b as { length?: number }).length ?? 0, location: (b as { location?: 'site' | 'shop' }).location ?? 'site', head: b.p, axis: b.axis })),
      welds: r.conn.welds.map((w) => ({ id: w.id, a: w.a, length: w.length, location: w.location, between: w.between, lines: (w.seam ?? []).map((l) => ({ a: l.a, b: l.b, gap: l.gap })) })),
      quantities: { boltCount: q.boltCount, plateKg: q.plateKg, weldLen: q.weldLen, bolts: q.bolts, plates: q.plates.map((p) => ({ id: p.id, name: p.name, w: p.w, h: p.h, t: p.t, kg: p.kg })), welds: q.welds },
    };
  };

  return {
    listJoints: () => [...sites].map(([id, { label, site: s }]) => ({
      id, label, end: s.end, angleDeg: round(s.ang),
      main: { id: s.main.id, profile: s.main.profile, label: s.main.label },
      host: s.host ? { id: s.host.id, profile: s.host.profile, label: s.host.label } : null,
      status: statusOf(id), connectorId: applied(id)?.id,
    })),
    listConnectors: (jid) => {
      const s = site(jid);
      const one = (d: ConnectorDoc, source: 'library' | 'user'): ConnectorSummary => ({ id: d.id, name: d.name, note: d.note, category: catOf(d), source, fits: presetFits(d, s) });
      return [...lib.map((d) => one(d, 'library')), ...userIds().map(getUser).filter((d): d is ConnectorDoc => !!d).map((d) => one(d, 'user'))];
    },
    getConnector: (id) => { const l = lib.find((d) => d.id === id); return l ? structuredClone(l) : getUser(id); },
    getApplied: (jid) => applied(jid),
    build: (jid, doc) => dto(run(jid, doc)),
    check: (jid, doc, loads: Loads): CheckDTO => { const c = checkConn(doc, run(jid, doc), loads); return { rows: c.rows.map((r) => ({ id: r.id, label: r.label, demand: r.demand, capacity: r.capacity, util: r.util })), maxUtil: c.maxUtil, ok: c.ok, warnings: c.warnings, verified: c.verified }; },
    sheetSvg: (jid, doc) => connSheetSvg(doc, run(jid, doc), { title: doc.name }),
    review: (jid, doc) => reviewOf(jid, doc),
    apply: (jid, doc, ackToken) => {
      const r = run(jid, doc), errs = Object.keys(r.errors), clash = r.issues.filter((i) => i.severity === 'error');
      if (errs.length || clash.length) throw new Error(`ההחלה נחסמה: ${errs.length} שגיאות בנייה, ${clash.length} ממצאי שגיאה (למשל התנגשות). תקן ושמור כטיוטה (saveConnector), ואז החל שוב.`);
      const rv = reviewOf(jid, doc);
      if (rv.warnings.length && ackToken !== rv.token) throw new Error(`נדרש אישור אזהרות (${rv.warnings.length}) לפני ההחלה. קרא review() והעבר את ה-token אחרי שהמשתמש אישר; שינוי במסמך או בממצאים מבטל אישור קודם.`);
      site(jid); storage.set('applied:' + jid, JSON.stringify(doc));
    },
    clear: (jid) => { site(jid); storage.set('applied:' + jid, ''); },
    duplicate: (id, newName) => {
      const src = lib.find((d) => d.id === id) ?? getUser(id); if (!src) throw new Error('מחבר לא קיים: ' + id);
      if (!newName.trim()) throw new Error('שם חדש חובה');
      const nid = 'user-' + (userIds().length + 1) + '-' + Date.now().toString(36);
      const copy = { ...structuredClone(src), id: nid, name: newName.trim() };
      storage.set('user:' + nid, JSON.stringify(copy)); storage.set('user-ids', JSON.stringify([...userIds(), nid])); return nid;
    },
    saveConnector: (doc) => {
      if (lib.some((d) => d.id === doc.id)) throw new Error('אי אפשר לדרוס מחבר ספרייה — שכפל קודם');
      storage.set('user:' + doc.id, JSON.stringify(doc)); if (!userIds().includes(doc.id)) storage.set('user-ids', JSON.stringify([...userIds(), doc.id]));
    },
  };
}
