/** SWP-01..03: סריקה כללית — כל מחבר בספרייה על כל אתר שמתאים לו נבנה נקי (בלי כתיבת בדיקה לכל פרט); whyNotFit עקבי עם presetFits. */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { defaultKneeBraces } from '../src/geometry/knee';
import { generate } from '../src/geometry/generate';
import { detailPresets, findSite, presetFits, whyNotFit, type Site } from '../src/geometry/detail';
import { sweepConnector, sweepOk } from '../studio-core/sweep';
import { libSites } from './libSites';

function kneeSites() {
  const out: { label: string; site: Site }[] = [];
  for (const a of [30, 45, 60]) {
    const b = defaultBuilding(); b.columnProfile = 'HEA200'; b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4', angle: a };
    const d = generate(newProject('x', b)); const m = d.members.find((x) => x.id.startsWith('KB.'));
    const s = m ? findSite(d.members, m, 'start') : null; if (s) out.push({ label: `אלכסון ${a}`, site: s });
  }
  return out;
}
const ALL = [...libSites.flatMap(([l, mk]) => mk().sites.map((site, i) => ({ label: `${l}#${i}`, site }))), ...kneeSites()];
const all = () => ALL;

describe('SWP סריקת מחברים', () => {
  it('SWP-01: whyNotFit ריק ⇔ presetFits, לכל פרט × אתר', () => {
    for (const det of detailPresets()) for (const { label, site } of all()) expect(whyNotFit(det, site).length === 0, `${det.id} @ ${label}: ${whyNotFit(det, site)}`).toBe(presetFits(det, site));
  });
  it('SWP-02: אי-התאמה מחזירה סיבה קריאה (זווית/משפחה)', () => {
    const adv = detailPresets().find((x) => x.id === 'adv-rhs-endplate-ribs')!;
    const ipe = libSites[0]![1]().sites[0]!;
    expect(whyNotFit(adv, ipe).join('|')).toMatch(/משפחת האלמנט/);
  });
  it('SWP-03: כל פרט בספרייה נקי על כל אתר שמתאים לו (ללא שגיאה/התנגשות/ריתוך באורך 0), ולכל פרט יש לפחות אתר מתאים אחד', () => {
    for (const det of detailPresets().filter((d) => d.id.startsWith('lib-') || d.id.startsWith('adv-'))) {
      const rows = sweepConnector(det, all());
      expect(rows.some((r) => r.fits), `${det.id}: אין אתר מתאים`).toBe(true);
      expect(sweepOk(rows), `${det.id}: ${JSON.stringify(rows.filter((r) => r.fits && (r.errors.length || r.clashes || r.zeroWelds.length)))}`).toBe(true);
    }
  });
});
