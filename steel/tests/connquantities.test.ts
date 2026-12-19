/** QTY-01..02: כמויות מחבר — ברגים/פלטות/ריתוכים מקובצים, משקל פלטות, CSV (6.2) */
import { describe, expect, it } from 'vitest';
import { buildDetail, detailPresets, presetFits } from '../src/geometry/detail';
import { connQuantities, quantitiesCsv, STEEL_KG_M3 } from '../src/geometry/connQuantities';
import { libSites } from './libSites';

const LIB = detailPresets().filter((x) => x.id.startsWith('lib-') || x.id.startsWith('preset-'));
describe('QTY כמויות מחבר', () => {
  const { sites } = libSites[0]![1]();
  for (const det of LIB) it(`QTY-01: ${det.id} — הכמויות עקביות עם המחבר`, () => {
    const s = sites.find((x) => presetFits(det, x)); if (!s) return;
    const r = buildDetail(s, det); if (Object.keys(r.errors).length) return;
    const q = connQuantities(r);
    expect(q.bolts.reduce((a, b) => a + b.qty, 0)).toBe(r.conn.bolts.length);
    expect(q.boltCount).toBe(r.conn.bolts.length);
    expect(q.plates.length).toBe(r.plates.size);
    for (const p of q.plates) { expect(p.kg).toBeGreaterThan(0); expect(p.areaMm2).toBeGreaterThan(0); }
    expect(q.weldLen).toBe(q.welds.reduce((a, w) => a + w.totalLen, 0));
    expect(Math.abs(q.weldLen - r.conn.welds.reduce((a, w) => a + w.length, 0))).toBeLessThanOrEqual(q.welds.length);
  });
  it('QTY-02: משקל פלטה מלבנית = w·h·t·7850 וה-CSV כולל BOM ושורת הערה', () => {
    const det = LIB.find((x) => x.id === 'lib-flush-end')!; const s = sites.find((x) => presetFits(det, x))!;
    const r = buildDetail(s, det); const q = connQuantities(r);
    const p = q.plates.find((x) => x.id === 'P1')!;
    expect(p.kg).toBeCloseTo((p.w * p.h * p.t * STEEL_KG_M3) / 1e9, 0);
    const csv = quantitiesCsv(q, 'בדיקה');
    expect(csv.charCodeAt(0)).toBe(0xfeff); expect(csv).toContain('ברגים'); expect(csv).toContain('אינו תכן חוזק');
  });
});
