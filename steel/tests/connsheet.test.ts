/** SHEET-01..02: דף ייצור למחבר — SVG עם פלטות, חורים, מידות וכמויות (6.2) */
import { describe, expect, it } from 'vitest';
import { buildDetail, detailPresets, presetFits } from '../src/geometry/detail';
import { connSheetSvg, plateViews } from '../src/geometry/connSheet';
import { libSites } from './libSites';

const ALL = detailPresets().filter((x) => x.id.startsWith('lib-') || x.id.startsWith('preset-'));
describe('SHEET דף מחבר', () => {
  const { sites } = libSites[0]![1]();
  for (const det of ALL) it(`SHEET-01: ${det.id} — דף תקין עם קבוצת פלטה לכל פלטה`, () => {
    const s = sites.find((x) => presetFits(det, x)); if (!s) return;
    const r = buildDetail(s, det); if (Object.keys(r.errors).length) return;
    const svg = connSheetSvg(det, r);
    expect(svg.startsWith('<svg')).toBe(true); expect(svg.endsWith('</svg>')).toBe(true);
    expect((svg.match(/data-plate="/g) ?? []).length).toBe(r.plates.size);
    expect((svg.match(/data-hole="1"/g) ?? []).length).toBeGreaterThanOrEqual(r.conn.bolts.length > 0 ? 1 : 0);
    expect(svg).toContain('אינו שרטוט ייצור מאושר'); expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('SHEET-02: פלטת קצה קומפקטית — 4 חורים בקוטר d+2 ומידות כוללות', () => {
    const det = ALL.find((x) => x.id === 'lib-flush-end')!; const s = sites.find((x) => presetFits(det, x))!;
    const r = buildDetail(s, det); const v = plateViews(det, r).find((x) => x.id === 'P1')!;
    expect(v.holes.length).toBe(4); expect(v.holes.every((h) => h.d === 18)).toBe(true);
    const svg = connSheetSvg(det, r);
    expect(svg).toContain(String(Math.round(v.g.w * 10) / 10));
  });
});
