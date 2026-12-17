import { store } from '../store';
import { detailInfo, familyOf, readCurrent, situationOf } from '../model/connRegistry';
import { builtinStartDraft } from './studioStart';
import type { CustomDetail, DerivedModel, Project } from '../model/types';

/**
 * שלב 4 (ארגון בחירה ושיוך): ניווט אחיד לסטודיו. כל קיצור לסטודיו מהכרטיסים נפתח "בתוך" אשף החיבורים —
 * בסגירה או אחרי החלה חוזרים לאשף על החיבור של האתר (`studioReturn`, ראו `closeStudio` ב-`DetailStudio.tsx`).
 */

/** החיבור (שיש לו מצב באשף) של אתר פרט: `אלמנט|start/end` או `פטה|x:מסגרת` */
export function connForSite(p: Project, d: DerivedModel, siteKey: string): string | undefined {
  const custom = d.connections.find((c) => c.custom?.site === siteKey);
  if (custom && familyOf(custom)) return custom.id;
  const bar = siteKey.lastIndexOf('|');
  const mid = siteKey.slice(0, bar), end = siteKey.slice(bar + 1);
  if (end.startsWith('x:')) { const c = d.connById.get(`C.PC.${mid}.${end.slice(2)}`); return c ? c.id : undefined; }
  for (const c of d.connections) {
    if (c.type === 'custom' || !(c.members.includes(mid) || c.parts.includes(mid)) || !familyOf(c)) continue;
    if (situationOf(p, d, c.id, siteKey)?.site?.key === siteKey) return c.id;
  }
  return undefined;
}

/** פתיחת אשף החיבורים על חיבור, ועל קצה מסוים כשהחיבור מכסה כמה קצוות */
export function openWizard(connId: string, siteKey?: string | null) { store.set({ connWizard: connId, wizardSite: siteKey ?? null }); }

/** פתיחת הסטודיו על אתר; אם יש לאתר חיבור באשף — חוזרים אליו בסגירה */
export function openStudio(siteKey: string, opts: { connId?: string | null; draft?: CustomDetail | null; plateConn?: string | null } = {}) {
  const { project: p, derived: d } = store.state;
  const cid = opts.connId && situationOf(p, d, opts.connId, siteKey)?.site?.key === siteKey ? opts.connId : connForSite(p, d, siteKey);
  // בלי פרט מפורש ובלי פרט מותאם מוחל באתר: נקודת פתיחה מהפרט המובנה הנוכחי (כמו "עריכה בסטודיו" באשף) — לא סטודיו ריק
  let draft = opts.draft ?? null;
  if (!draft && cid && !p.detailAssign?.[siteKey]) {
    const sit = situationOf(p, d, cid, siteKey);
    const cur = sit ? readCurrent(p, sit) : null;
    const info = cur ? detailInfo(p, cur.detail) : undefined;
    if (cur && info?.builtin) draft = builtinStartDraft(cur.detail, info.title);
  }
  store.set({ connWizard: null, detailStudio: siteKey, studioConn: opts.plateConn ?? null, studioDraft: draft, studioReturn: cid ? { connId: cid, site: siteKey } : null });
}
