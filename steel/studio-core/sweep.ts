/**
 * סריקת מחבר: בונה פרט אחד על רשימת אתרים (זוויות/חתכים שונים) ומחזיר דוח אחיד —
 * מתאים? סיבות אי-התאמה, שגיאות, התנגשויות, ריתוכים ללא אורך, אילוצים שלא התקיימו.
 * כך כל מחבר שמוכנס (ספרייה או משתמש) נבדק באותה דרך, בלי כתיבת בדיקה ייעודית לכל פרט.
 */
import { buildDetail, presetFits, whyNotFit, type Site } from '../src/geometry/detail';
import type { CustomDetail } from '../src/model/types';

export interface SweepRow { site: string; ang: number; fits: boolean; why: string[]; errors: string[]; clashes: number; zeroWelds: string[]; failedConstraints: string[]; bolts: number; welds: number }
export function sweepConnector(det: CustomDetail, sites: { label: string; site: Site }[]): SweepRow[] {
  return sites.map(({ label, site }) => {
    const fits = presetFits(det, site), why = whyNotFit(det, site);
    const base = { site: label, ang: Math.round(site.ang), fits, why };
    if (!fits) return { ...base, errors: [], clashes: 0, zeroWelds: [], failedConstraints: [], bolts: 0, welds: 0 };
    const r = buildDetail(site, det);
    return { ...base,
      errors: [...r.issues.filter((i) => i.severity === 'error' && i.code !== 'CLASH').map((i) => i.code + ': ' + i.message), ...Object.values(r.errors)],
      clashes: r.issues.filter((i) => i.code === 'CLASH').length,
      zeroWelds: r.conn.welds.filter((w) => !(w.length > 1)).map((w) => w.id),
      failedConstraints: r.constraints.filter((c) => !c.ok).map((c) => c.id),
      bolts: r.conn.bolts.length, welds: r.conn.welds.length };
  });
}
export const sweepOk = (rows: SweepRow[]) => rows.filter((r) => r.fits).every((r) => !r.errors.length && !r.clashes && !r.zeroWelds.length);
