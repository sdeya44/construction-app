import type { Connection, CustomDetail, Project } from './types';
import { SCHEMA_VERSION } from './types';
import { nextRev } from './revision';
import { emptyMarks, defaultBraceConn, defaultPurlinSplice, defaultBracing, defaultCleat, defaultConnections, defaultPurlins, defaultPurlinSide } from './defaults';
import { isValidStock } from './validate';

/** הודעה על שינוי שנעשה בטעינה — נשמרת ליד הפרויקט (לא בקובץ) ומוצגת ע"י `store.loadProject` */
export interface LoadNotice { code: 'STRUT_WELD' | 'STOCK_LENGTH'; /** שורות תמוכה שהומרו (1…) */ rows?: number[]; /** חיבורים בודדים ששיוך פרט ריתוך שלהם הוסר */ conns?: string[]; newRevision?: string }
const notices = new WeakMap<object, LoadNotice[]>();
export const loadNotices = (p: Project): LoadNotice[] => notices.get(p) ?? [];
/** עותק של פרויקט שנטען (שחזור גרסה עם `keepApprovals`) שומר את הודעות הטעינה; מספר המהדורה שנפתחה בהמרה כבר לא רלוונטי */
export function carryNotices(from: Project, to: Project): Project {
  const n = notices.get(from);
  if (n && to !== from) notices.set(to, n.map((x) => ({ ...x, newRevision: undefined })));
  return to;
}

/** כמה חיבורי תמוכה בפועל הומרו (מתוך המודל הגזור) */
export function strutConvertedCount(n: LoadNotice, connections: Connection[]): number {
  const rows = new Set(n.rows ?? []), conns = new Set(n.conns ?? []);
  return connections.filter((c) => conns.has(c.id) || rows.has(Number(/^C\.(?:CD\.)?RS(\d+)\./.exec(c.id)?.[1] ?? NaN))).length;
}

/**
 * פרט "ריתוך ישיר" על תמוכה: המתכון המובנה שהוסר, או פרט סטודיו שמבוסס עליו (רק חיתוך + ריתוך שטח של התמוכה למארח, בלי פלטות וברגים).
 * משמש רק לשיוכים של קצות תמוכה (`RSn.m|…`) והגדרות שמורות של משפחת strut — פרטים אחרים של המשתמש אינם נוגעים.
 */
export function isStrutWeldCopy(d: Pick<CustomDetail, 'id' | 'ops'>): boolean {
  if (d.id === 'conv-strut-weld') return true;
  return !!d.ops?.length && d.ops.every((o) => o.k === 'cut' || o.k === 'weld') && d.ops.some((o) => o.k === 'weld' && o.part === 'main' && o.site);
}

/** הגדרות שמורות לחיבורים (כולל ייבוא "סטנדרט חברה"): "ריתוך ישיר" ⇒ פלטת קצה; שם ומזהה נשמרים */
export function convertStrutPresets<T extends { family?: string; detail?: string }>(list: T[], custom: CustomDetail[] = []): T[] {
  const weld = new Set(custom.filter(isStrutWeldCopy).map((x) => `custom:${x.id}`));
  return list.map((x) => (x.family === 'strut' && (x.detail === 'strut.weld' || weld.has(x.detail ?? '')) ? { ...x, detail: 'strut.endplate' } : x));
}

/**
 * v8 → v9: "ריתוך ישיר" בתמוכות בין קורות (ריתוך בשטח אחרי גלוון) הוסר — פלטת קצה מוברגת (החלטת בעלים 14.12).
 * רשומות אישור קיימות אינן משתנות; מהדורה נעולה שההמרה נוגעת בה נפתחת כמהדורה חדשה בטיוטה.
 */
function migrateStrutWeld(d: any): { d: any; notice?: LoadNotice } {
  const n = structuredClone(d);
  n.schemaVersion = 9;
  const rs = n.building?.bracing?.rafterStruts;
  const rows: number[] = [];
  if (rs) {
    const dflt = rs.detail;
    (rs.rows ?? []).forEach((r: any, i: number) => {
      if (r.detail === 'weld' || (!r.detail && dflt === 'weld')) rows.push(i + 1);
      if (r.detail === 'weld') r.detail = 'endplate';
    });
    if (dflt === 'weld') rs.detail = 'endplate';
  }
  if (n.connLibrary) n.connLibrary = convertStrutPresets(n.connLibrary, n.customDetails ?? []);
  // שיוך פרט ריתוך (מובנה או עותק) לקצות תמוכה — מוסר, ונבנית פלטת הקצה
  const weld = new Set<string>(['conv-strut-weld', ...((n.customDetails ?? []) as CustomDetail[]).filter(isStrutWeldCopy).map((x) => x.id)]);
  const frames: { id: string }[] = n.building?.frames ?? [];
  const conns = new Set<string>();
  for (const [key, id] of Object.entries((n.detailAssign ?? {}) as Record<string, string>)) {
    const m = /^RS(\d+)\.(\d+)\|(start|end)$/.exec(key);
    if (!m || !weld.has(id)) continue;
    delete n.detailAssign[key];
    delete n.detailParams?.[key];
    const f = frames[Number(m[2]) - 1 + (m[3] === 'end' ? 1 : 0)];
    if (f) conns.add(`C.RS${m[1]}.${f.id}`);
  }
  if (!rows.length && !conns.size) return { d: n };
  // אישור שניתן לחיבור לפני ששונה אינו תקף
  for (const [cid, ov] of Object.entries((n.connectionOverrides ?? {}) as Record<string, any>)) {
    if (!conns.has(cid) && !rows.includes(Number(/^C\.RS(\d+)\./.exec(cid)?.[1] ?? NaN))) continue;
    delete ov.status;
    if (!Object.keys(ov).length) delete n.connectionOverrides[cid];
  }
  const notice: LoadNotice = { code: 'STRUT_WELD', rows, conns: [...conns] };
  if (n.revision?.locked) {
    const rev = nextRev(n.revision.current);
    n.revision = { current: rev, locked: false, log: [...n.revision.log, { rev, date: new Date().toISOString(), note: 'תמוכות בין קורות הומרו מריתוך ישיר לפלטת קצה מוברגת — נדרש אישור מחדש', status: 'draft' }] };
    notice.newRevision = rev;
  }
  return { d: n, notice };
}

/**
 * מיגרציות סכמה. כל מפתח N ממיר קובץ מגרסה N לגרסה N+1.
 * הוספת גרסה: להגדיל SCHEMA_VERSION, להוסיף פונקציה כאן ובדיקה ב-tests/persist.test.ts.
 */
const MIGRATIONS: Record<number, (d: any) => any> = {
  // v1 → v2: מערכת פטות וחיבורי המשך
  1: (d) => ({
    ...d, schemaVersion: 2, splices: {},
    building: { ...d.building, purlins: d.building.roofType === 'mono' ? { ...defaultPurlins(), left: { ...defaultPurlinSide(), first: 0 } } : defaultPurlins() },
  }),
  // v2 → v3: חיבורים, תומכים, ברגים
  2: (d) => {
    // ברירת המחדל של כיוון פתיחת C שונתה (החלטת משתמש 14.11.2026): פתיחה לכיוון המרזב
    const side = (x: any) => ({ ...x, opening: 'down', cleat: defaultCleat() });
    return {
      ...d, schemaVersion: 3,
      connectionDefaults: defaultConnections(), connectionOverrides: {}, connectionTemplates: [], cleatOverrides: {},
      building: { ...d.building, purlins: { ...d.building.purlins, left: side(d.building.purlins.left), right: side(d.building.purlins.right) } },
    };
  },
  // v3 → v4: קושרות ושורות קשירה; פלטת בסיס מבוטנת (החלטת משתמש 14.11.2026)
  3: (d) => ({
    ...d, schemaVersion: 4,
    building: { ...d.building, bracing: defaultBracing() },
    connectionDefaults: { ...d.connectionDefaults, base: defaultConnections().base },
  }),
  // v4 → v5: מספור, מהדורות, שרטוטים, אורכי חומר גלם וקרף
  4: (d) => ({
    ...d, schemaVersion: 5,
    settings: { stockLengths: [6000, 12000], kerf: 3, checkedBy: '', approvedBy: '', ...d.settings },
    marks: emptyMarks(), revision: { current: 'A', locked: false, log: [] }, drawings: [],
  }),
  // v5 → v6: פחי חיבור לקושרות ובורג בהצטלבות; חיבור המשך פטה בפלטה ו-4 ברגים (החלטת משתמש 15.11.2026)
  5: (d) => ({
    ...d, schemaVersion: 6,
    building: {
      ...d.building,
      bracing: { ...d.building.bracing, conn: defaultBraceConn() },
      purlins: { ...d.building.purlins, splice: defaultPurlinSplice() },
    },
  }),
  // v6 → v7: ראש עמוד בשתי פלטות מוברגות; בורג קושרת אחד בכל קצה (החלטות משתמש 15.11.2026)
  6: (d) => ({
    ...d, schemaVersion: 7,
    connectionDefaults: { ...d.connectionDefaults, eave: { ...d.connectionDefaults.eave, split: true, w: Math.max(d.connectionDefaults.eave.w, 270), gauge: Math.max(d.connectionDefaults.eave.gauge, 200) } },
    building: { ...d.building, bracing: { ...d.building.bracing, conn: { ...d.building.bracing.conn, boltsPerEnd: 1 } } },
  }),
  // v7 → v8: חלוקת פטות אוטומטית (מרווחים שווים) כברירת מחדל — החלטת משתמש 15.11.2026
  7: (d) => {
    const ev = (x: any) => (x ? { ...x, layout: x.layout ?? 'even' } : x);
    const pu = d.building.purlins;
    const planes = pu.planes ? Object.fromEntries(Object.entries(pu.planes).map(([k, v]) => [k, ev(v)])) : undefined;
    return { ...d, schemaVersion: 8, building: { ...d.building, purlins: { ...pu, left: ev(pu.left), right: ev(pu.right), ...(planes ? { planes } : {}) } } };
  },
};

export class ProjectFileError extends Error {}

/** T122: ערך מלאי פסול בקובץ (כל גרסה) מוחלף בברירת המחדל — לפני assertProject ולפני כל גזירה */
function fixStock(d: any): any | null {
  const st = d?.settings;
  if (!st) return null;
  const badLen = !isValidStock(st.stockLength);
  const badList = !Array.isArray(st.stockLengths) || !st.stockLengths.length || !st.stockLengths.every(isValidStock);
  if (!badLen && !badList) return null;
  return { ...d, settings: { ...st, ...(badLen ? { stockLength: 12000 } : {}), ...(badList ? { stockLengths: [6000, 12000] } : {}) } };
}

export function migrate(raw: any): Project {
  if (!raw || typeof raw !== 'object') throw new ProjectFileError('הקובץ אינו פרויקט תקין');
  let d = raw;
  if (d.format === 'kayan-steel-pro' && d.project) d = d.project; // מעטפת קובץ
  let v = d.schemaVersion;
  if (!Number.isInteger(v)) throw new ProjectFileError('חסרה גרסת סכמה בקובץ');
  if (v > SCHEMA_VERSION) throw new ProjectFileError(`הקובץ נוצר בגרסה חדשה יותר (${v}) של התוכנה`);
  const found: LoadNotice[] = [];
  while (v < SCHEMA_VERSION) {
    // v8 → v9 מפיקה הודעה, ולכן מטופלת כאן ולא בטבלה
    const fn = v === 8 ? (x: any) => { const r = migrateStrutWeld(x); if (r.notice) found.push(r.notice); return r.d; } : MIGRATIONS[v];
    if (!fn) throw new ProjectFileError(`אין מיגרציה מגרסה ${v}`);
    d = fn(d);
    v = d.schemaVersion;
  }
  const stockFix = fixStock(d);
  if (stockFix) { d = stockFix; found.push({ code: 'STOCK_LENGTH' }); }
  assertProject(d);
  if (found.length) notices.set(d, found);
  return d as Project;
}

/** בדיקת מבנה בסיסית נגד קבצים פגומים. */
export function assertProject(d: any): asserts d is Project {
  const need = (cond: boolean, msg: string) => { if (!cond) throw new ProjectFileError(`קובץ פגום: ${msg}`); };
  need(typeof d.id === 'string', 'id');
  need(d.meta && typeof d.meta.name === 'string', 'meta');
  need(d.building && typeof d.building === 'object', 'building');
  need(Array.isArray(d.building.frames), 'frames');
  for (const f of d.building.frames) need(typeof f.id === 'string' && Number.isFinite(f.y), 'frame');
  for (const k of ['width', 'eaveLeft', 'eaveRight', 'ridgeX', 'slopeLeftPct']) need(Number.isFinite(d.building[k]), k);
  need(d.memberOverrides && typeof d.memberOverrides === 'object', 'memberOverrides');
  need(Array.isArray(d.manualMembers), 'manualMembers');
  need(Array.isArray(d.deleted), 'deleted');
  need(d.settings && Number.isFinite(d.settings.stockLength), 'settings');
  need(d.splices && typeof d.splices === 'object', 'splices');
  for (const v of Object.values(d.splices)) need(Array.isArray(v) && (v as unknown[]).every(Number.isFinite), 'splice');
  const pu = d.building.purlins;
  need(pu && pu.left && pu.right, 'purlins');
  for (const side of [pu.left, pu.right]) {
    for (const k of ['first', 'spacing', 'edgeOffset']) need(Number.isFinite(side[k]), `purlins.${k}`);
    need(typeof side.profile === 'string', 'purlins.profile');
    need(side.cleat && Number.isFinite(side.cleat.thickness), 'purlins.cleat');
  }
  need(d.connectionDefaults && d.connectionDefaults.eave && d.connectionDefaults.ridge && d.connectionDefaults.base, 'connectionDefaults');
  need(d.connectionOverrides && typeof d.connectionOverrides === 'object', 'connectionOverrides');
  need(Array.isArray(d.connectionTemplates), 'connectionTemplates');
  need(d.cleatOverrides && typeof d.cleatOverrides === 'object', 'cleatOverrides');
  need(d.marks && d.marks.parts && d.marks.counters, 'marks');
  need(d.revision && typeof d.revision.current === 'string', 'revision');
  need(Array.isArray(d.drawings), 'drawings');
  const br = d.building.bracing;
  need(br && br.roof && br.walls && br.purlinTies && Array.isArray(br.roof.bays) && br.conn && br.conn.bolt, 'bracing');
  need(pu.splice && Number.isFinite(pu.splice.plateT), 'purlins.splice');
}

/** קובץ JSON נייד: מעטפת עם שם פורמט וגרסת סכמה. */
export function toFileJson(p: Project): string {
  return JSON.stringify({ format: 'kayan-steel-pro', schemaVersion: SCHEMA_VERSION, savedAt: new Date().toISOString(), project: p }, null, 1);
}

export function fromFileJson(text: string): Project {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new ProjectFileError('הקובץ אינו JSON תקין'); }
  return migrate(raw);
}
