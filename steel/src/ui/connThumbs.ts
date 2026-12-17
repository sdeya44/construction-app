import { generate } from '../geometry/generate';
import { tryProfile } from '../profiles/library';
import { detailPresets } from '../geometry/detail';
import { applyDetail, type Situation } from '../model/connRegistry';
import type { Project } from '../model/types';
import { connShot } from '../view/connShot';

/** פרופיל זוויתן לתצוגת "זוויתן מוברג לפח" */
export const KNEE_L = 'L70x70x7';

/**
 * תמונת פרט אמיתית של מועמד באשף: מחילים את הפרט על עותק של הפרויקט, מחשבים את הגיאומטריה
 * ומצלמים רק את החיבור (`connShot`) — לא איור סכמטי קבוע. null אם החיבור לא קיים אחרי ההחלה.
 */
export function candidateImage(p: Project, sit: Situation, c: { detail: string; preset?: { params?: Record<string, string | number> } }, connId: string, siteKey?: string): string | null {
  try {
    let base = p;
    if (c.detail.startsWith('custom:') && !(p.customDetails ?? []).some((x) => `custom:${x.id}` === c.detail)) {
      const lib = detailPresets().find((x) => `custom:${x.id}` === c.detail);
      if (lib) base = { ...p, customDetails: [...(p.customDetails ?? []), lib] };
    }
    // "זוויתן מוברג לפח" תקף רק לאלכסון מזוויתן (L): לתצוגה מחליפים זמנית את פרופיל האלכסון (לא משנה את הפרויקט)
    if (c.detail === 'knee.angle' && sit.family === 'knee' && tryProfile(KNEE_L)) base = { ...base, building: { ...base.building, kneeBraces: { ...base.building.kneeBraces!, profile: KNEE_L } } };
    const next = applyDetail(base, sit, c.detail, { ...(c.preset?.params ?? {}) }, sit.oneLabel !== null ? 'one' : 'all');
    const d = generate(next);
    let conn = (siteKey ? d.connections.find((x) => x.custom?.site === siteKey) : undefined) ?? d.connById.get(connId);
    // נעילה אופקית: מזהה החיבור משתנה בין פלטה ללשונית — מוצאים את החיבור המקביל לפי האלמנטים המשותפים
    if (!conn && connId.startsWith('C.LT.')) {
      const orig = generate(p).connById.get(connId);
      if (orig) {
        const mem = new Set(orig.members);
        const cands = d.connections.filter((x) => x.id.startsWith('C.LT.') && !x.id.endsWith('.TR') && x.members.some((m) => mem.has(m)));
        conn = cands.sort((a, b) => b.members.filter((m) => mem.has(m)).length - a.members.filter((m) => mem.has(m)).length)[0];
      }
    } // פרט סטודיו: החיבור המותאם של האתר (המקורי נשאר עם הקצה השני)
    if (!conn) return null;
    const byId = new Map(d.members.map((m) => [m.id, m]));
    // נקודת האתר (קצה האלמנט שבמפתח האתר) — לבחירת הקצה שמצלמים בחיבור דו-קצוות
    const [mid, end] = (siteKey ?? '').split('|');
    const sm = mid ? byId.get(mid) : undefined;
    const near = sm && (end === 'start' || end === 'end') ? (end === 'end' ? sm.end : sm.start) : null;
    return connShot(conn, byId, near);
  } catch { return null; }
}
