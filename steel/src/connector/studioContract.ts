/**
 * חוזה הסטודיו (1.142.0, `STUDIO_CONTRACT_VERSION = '0.1'`): הממשק היחיד שדרכו סטודיו הרכיב מבקש הקשר, מציג השפעה ומחיל.
 * כל הפונקציות כאן טהורות (לא נוגעות ב-store). אין שינוי במודל הנתונים: `ownerOverrides` נשמר ב-`Project.detailOwner` (1.143).
 *  - `ownershipOf`        — מי בעלי חיבור הקצה (עוטף `siteOwner`; אינו מוחק דבר)
 *  - `buildStudioContext` — מה הסטודיו מקבל על אתר
 *  - `previewImpact`      — before/after של הפרויקט המלא, פעם אחת
 *  - `evaluateProposal` / `applyProposal` — החלה אטומית: אותו `project` שהוצג בתצוגת ההשפעה, ללא חישוב חוזר
 */
import type { Connection, CustomDetail, Member, Project, ValidationIssue, DerivedModel } from '../model/types';
import { generate } from '../geometry/generate';
import { findSite, parseSiteKey, siteOwner, type Site } from '../geometry/detail';
import { assignDetail, CommandError, type Command } from '../commands/commands';
import { issueKey } from '../model/issues';

export const STUDIO_CONTRACT_VERSION = '0.1';

export interface SiteOwnership {
  status: 'owned' | 'free' | 'ambiguous' | 'shared' | 'broken';
  /** חיבורים (מחושבים) שיוחלפו; בפרט מותאם קיים — מזהה החיבור המותאם */
  owners: string[];
  candidates: { connId: string; type: string; parts: string[] }[];
  /** בחירה מפורשת של המשתמש (`Project.detailOwner`) */
  fixedByUser?: string;
  reason?: string;
}

export interface StudioContext {
  readonly project: Project;
  readonly derived: DerivedModel;
  readonly siteKey: string;
  readonly site: Site;
  readonly owner: SiteOwnership;
  readonly seed: CustomDetail | null;
  readonly scope: { keys: string[]; excluded: { key: string; reason: string }[] };
}

export interface StudioProposal {
  contract: typeof STUDIO_CONTRACT_VERSION;
  det: CustomDetail;
  keys: string[];
  /** ערכי מופע לפי אתר (= `Project.detailParams`) */
  paramValues?: Record<string, Record<string, number>>;
  /** siteKey ⇒ מזהה חיבור מחושב שיוחלף (נשמר ב-`Project.detailOwner`). חיבור שאינו קיים/אינו של האלמנט הראשי ⇒ נדחה */
  ownerOverrides?: Record<string, string>;
  /** apply: החלה; save-library: עדכון אותו id (משפיע על כל המופעים); save-copy: עותק עם id דטרמיניסטי */
  mode: 'apply' | 'save-library' | 'save-copy';
}

export interface Sig { parts: number; bolts: number; welds: number; holes: number }
export interface ImpactReport {
  after: { project: Project; derived: DerivedModel };
  /** אתרים שישפיעו: keys של ההצעה + (ב-save-library) כל האתרים שמשויכים לאותו פרט */
  scopeKeys: string[];
  connections: { removed: string[]; added: string[]; changed: { id: string; before: Sig; after: Sig }[] };
  /** לפי מזהה אלמנט (לא לפי סימון ייצור) */
  parts: { added: string[]; removed: string[] };
  issues: { new: ValidationIssue[]; resolved: ValidationIssue[]; preexisting: ValidationIssue[] };
  /** שגיאות חדשות בלבד — בעיות שהיו קודם לא חוסמות */
  blocked: ValidationIssue[];
}
export type ApplyResult = { ok: true; project: Project; impact: ImpactReport } | { ok: false; reason: string; blocked: ValidationIssue[] };

const sigOf = (c: Connection): Sig => ({ parts: c.parts.length, bolts: c.bolts.length, welds: c.welds.length, holes: (c.holes?.length ?? 0) + c.bolts.reduce((n, b) => n + (b.holesIn?.length ?? 0), 0) });
const sameSig = (a: Sig, b: Sig) => a.parts === b.parts && a.bolts === b.bolts && a.welds === b.welds && a.holes === b.holes;

/** הפרויקט כפי שהוא בלי פרט מותאם בקצה הזה — כדי לראות את חיבור הקצה המקורי (המודל הנגזר כבר הוחלף) */
function withoutAssign(project: Project, key: string): Project {
  if (!project.detailAssign?.[key]) return project;
  const a = { ...project.detailAssign }; delete a[key];
  return { ...project, detailAssign: a };
}

/** בעלות על קצה. אין כאן פעולה — רק חישוב; ההחלפה עצמה נשארת ב-`applyCustomDetails` */
export function ownershipOf(project: Project, derived: DerivedModel, siteKey: string): SiteOwnership {
  const { id, end } = parseSiteKey(siteKey);
  const base = project.detailAssign?.[siteKey] ? generate(withoutAssign(project, siteKey)) : derived;
  const m = base.members.find((x) => x.id === id);
  if (!m) return { status: 'broken', owners: [], candidates: [], reason: `האלמנט ${id} לא קיים במודל` };
  const site = findSite(base.members, m, end, { splices: project.splices });
  if (!site) return { status: 'broken', owners: [], candidates: [], reason: `לא נמצא אתר חיבור ב-${siteKey}` };
  const explicit = site.cross?.conn ?? site.mid?.conn;
  if (explicit) return { status: 'owned', owners: [explicit], candidates: [] };
  const fixed = project.detailOwner?.[siteKey];
  if (fixed) {
    return base.connections.some((c) => c.id === fixed && c.type !== 'custom')
      ? { status: 'owned', owners: [fixed], candidates: [], fixedByUser: fixed }
      : { status: 'broken', owners: [], candidates: [], fixedByUser: fixed, reason: `החיבור שנבחר (${fixed}) לא קיים עוד — יש לבחור מחדש` };
  }
  const index = new Map(base.members.map((x) => [x.id, x] as const));
  const o = siteOwner(base.connections, index, m, site);
  const near = (c: Connection) => ({ connId: c.id, type: c.type, parts: [...c.parts] });
  if ('error' in o) {
    const ids = /\(([^)]*)\)/.exec(o.error)?.[1]?.split(',').map((s) => s.trim()) ?? [];
    return { status: 'ambiguous', owners: [], candidates: base.connections.filter((c) => ids.includes(c.id)).map(near), reason: o.error };
  }
  if (!o.ids.length) return { status: 'free', owners: [], candidates: [] };
  const cons = base.connections.filter((c) => o.ids.includes(c.id));
  return { status: 'owned', owners: o.ids, candidates: cons.map(near) };
}

/** הקשר לסטודיו. אתרים שאי אפשר להחיל עליהם (אין אתר / עמימות בעלות) נכנסים ל-`scope.excluded` עם סיבה — לא נמחקים בשקט */
export function buildStudioContext(project: Project, derived: DerivedModel, siteKey: string, opts: { keys?: string[]; seed?: CustomDetail | null } = {}): StudioContext | null {
  const base = project.detailAssign?.[siteKey] ? generate(withoutAssign(project, siteKey)) : derived;
  const { id, end } = parseSiteKey(siteKey);
  const m = base.members.find((x) => x.id === id);
  const site = m ? findSite(base.members, m, end, { splices: project.splices }) : null;
  if (!site) return null;
  const keys: string[] = [], excluded: { key: string; reason: string }[] = [];
  for (const k of opts.keys ?? [siteKey]) {
    const o = ownershipOf(project, derived, k);
    if (o.status === 'broken' || o.status === 'ambiguous') excluded.push({ key: k, reason: o.reason ?? o.status }); else keys.push(k);
  }
  const assigned = project.detailAssign?.[siteKey];
  const seed = opts.seed !== undefined ? opts.seed : (assigned ? (project.customDetails ?? []).find((d) => d.id === assigned) ?? null : null);
  return { project, derived, siteKey, site, owner: ownershipOf(project, derived, siteKey), seed, scope: { keys, excluded } };
}

/** מזהה פרט דטרמיניסטי לעותק (FNV-1a על התוכן) — החלה כפולה של אותו תוכן לא יוצרת שני פרטים */
function contentId(det: CustomDetail): string {
  const s = JSON.stringify({ n: det.name, o: det.ops, v: det.vars, p: det.params });
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `cd-${h.toString(36)}`;
}

function buildProject(project: Project, p: StudioProposal): { project: Project; scopeKeys: string[] } {
  const det: CustomDetail = p.mode === 'save-copy' ? { ...p.det, id: contentId(p.det) } : p.det;
  let n = assignDetail(p.keys, det).run(project);
  if (p.mode === 'save-library') {
    // גרסת הפרט עולה ב-1 רק כשהתוכן (ops/vars) באמת השתנה לעומת הקיים
    const prev = (project.customDetails ?? []).find((d) => d.id === det.id);
    if (prev) { const v = (prev.version ?? 1) + (JSON.stringify([prev.ops, prev.vars]) === JSON.stringify([det.ops, det.vars]) ? 0 : 1); n = { ...n, customDetails: (n.customDetails ?? []).map((d) => (d.id === det.id ? { ...d, version: v } : d)) }; }
  }
  if (p.ownerOverrides && Object.keys(p.ownerOverrides).length) {
    const o = { ...(n.detailOwner ?? {}) };
    for (const [k, c] of Object.entries(p.ownerOverrides)) if (p.keys.includes(k)) o[k] = c;
    n = { ...n, detailOwner: o };
  }
  if (p.paramValues) {
    const all = { ...(n.detailParams ?? {}) };
    for (const [k, v] of Object.entries(p.paramValues)) if (p.keys.includes(k) && Object.keys(v).length) all[k] = { ...v };
    n = { ...n, detailParams: all };
  }
  const all = Object.entries(n.detailAssign ?? {}).filter(([, d]) => d === det.id).map(([k]) => k);
  return { project: n, scopeKeys: p.mode === 'save-library' ? [...new Set([...p.keys, ...all])] : [...p.keys] };
}

/** before/after. `after` מחושב כאן פעם אחת בלבד; `applyProposal` מחזיר בדיוק אותו project */
export function previewImpact(project: Project, p: StudioProposal, before?: DerivedModel): ImpactReport {
  const b = before ?? generate(project);
  const { project: np, scopeKeys } = buildProject(project, p);
  const a = generate(np);
  const bc = new Map(b.connections.map((c) => [c.id, c])), ac = new Map(a.connections.map((c) => [c.id, c]));
  const changed: ImpactReport['connections']['changed'] = [];
  for (const [id, c] of ac) { const o = bc.get(id); if (o && !sameSig(sigOf(o), sigOf(c))) changed.push({ id, before: sigOf(o), after: sigOf(c) }); }
  const bm = new Set(b.members.map((x: Member) => x.id)), am = new Set(a.members.map((x: Member) => x.id));
  const bi = new Map(b.issues.map((i) => [issueKey(i), i])), ai = new Map(a.issues.map((i) => [issueKey(i), i]));
  const issues = {
    new: a.issues.filter((i) => !bi.has(issueKey(i))),
    resolved: b.issues.filter((i) => !ai.has(issueKey(i))),
    preexisting: a.issues.filter((i) => bi.has(issueKey(i))),
  };
  const blocked = issues.new.filter((i) => i.severity === 'error');
  return {
    after: { project: np, derived: a }, scopeKeys,
    connections: { removed: [...bc.keys()].filter((id) => !ac.has(id)), added: [...ac.keys()].filter((id) => !bc.has(id)), changed },
    parts: { added: [...am].filter((id) => !bm.has(id)), removed: [...bm].filter((id) => !am.has(id)) },
    issues, blocked,
  };
}

/** החלטה אחת: האם אפשר להחיל, ואם כן — מה הפרויקט שיתקבל */
export function evaluateProposal(project: Project, p: StudioProposal): ApplyResult {
  if (p.contract !== STUDIO_CONTRACT_VERSION) return { ok: false, reason: `גרסת חוזה לא נתמכת (${p.contract})`, blocked: [] };
  if (!p.keys.length) return { ok: false, reason: 'לא נבחרו אתרים', blocked: [] };
  for (const [k, c] of Object.entries(p.ownerOverrides ?? {})) {
    if (!p.keys.includes(k)) return { ok: false, reason: `ownerOverrides: ${k} אינו ברשימת האתרים של ההצעה`, blocked: [] };
    const { id } = parseSiteKey(k), base = project.detailAssign?.[k] ? generate(withoutAssign(project, k)) : generate(project);
    const cand = base.connections.find((x) => x.id === c);
    if (!cand || cand.type === 'custom' || !(cand.members.includes(id) || cand.parts.includes(id))) return { ok: false, reason: `ownerOverrides: החיבור ${c} אינו חיבור מחושב של ${id}`, blocked: [] };
  }
  if (!p.det.name.trim()) return { ok: false, reason: 'לפרט חייב להיות שם', blocked: [] };
  let impact: ImpactReport;
  try { impact = previewImpact(project, p); } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : String(e), blocked: [] }; }
  if (impact.blocked.length) return { ok: false, reason: `נחסם: ${impact.blocked.map((i) => i.message).join(' | ')}`, blocked: impact.blocked };
  return { ok: true, project: impact.after.project, impact };
}

/** פקודה אחת (Undo אחד). מחזירה בדיוק את הפרויקט שהוערך ב-`evaluateProposal`; נחסם ⇒ `CommandError` והמודל לא משתנה */
export function applyProposal(p: StudioProposal): Command {
  return {
    label: `החלת פרט "${p.det.name}" על ${p.keys.length} קצוות`,
    run: (project) => { const r = evaluateProposal(project, p); if (!r.ok) throw new CommandError(r.reason); return r.project; },
  };
}
