/**
 * קבלה עצמאית של S3 (cope), S4 (stiffener), S7 (boltLayout) — כתובה על ידי, מהדוגמאות המספריות
 * שבמפרטי docs/stages/ (חושבו בנפרד ב-Python). כשל כאן = חוזה לא מולא.
 */
import { describe, expect, it } from 'vitest';
import type { Result } from '../src/connector/kernel';
import { copeProfile, flangeCutProfile, suggestCope } from '../src/connector/stages/cope';
import { baseRibOutline, stiffenerLevels, stiffenerOutline } from '../src/connector/stages/stiffener';
import { boltLayout, layoutBounds } from '../src/connector/stages/boltLayout';
import { polyArea, polyPerimeter } from '../src/connector/stages/contour2d';

const val = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.errors.map((e) => e.code).join()); return r.value; };
const code = <T>(r: Result<T>): string => (r.ok ? 'OK' : r.errors[0]!.code);

describe('קבלה S3 cope', () => {
  const b = { h: 300, L: 1000 };
  it('ACC-S3-01 שטח והיקף (מול contour2d)', () => {
    const cases: [object, number, number][] = [
      [{ ...b, r: 0 }, 300000, 2600],
      [{ ...b, top: { c: 100, d: 40 }, r: 0 }, 296000, 2600],
      [{ ...b, top: { c: 100, d: 40 }, r: 10 }, 296021.4601837, 2595.7079633],
      [{ ...b, top: { c: 100, d: 40 }, bottom: { c: 80, d: 30 }, r: 0 }, 293600, 2600],
      [{ ...b, bottom: { c: 80, d: 30 }, r: 10 }, 297621.4601837, 2595.7079633],
    ];
    for (const [i, a, p] of cases) {
      const poly = val(copeProfile(i as never));
      expect(polyArea(poly)).toBeCloseTo(a, 5);
      expect(polyPerimeter(poly)).toBeCloseTo(p, 5);
    }
    const arc = val(copeProfile({ ...b, top: { c: 100, d: 40 }, r: 10 }));
    expect(arc.bulge[4]).toBeCloseTo(-0.41421356, 8);
  });
  it('ACC-S3-02 חיתוך אגף + הצעה + שגיאות', () => {
    const f = val(flangeCutProfile({ bf: 200, L: 500, c: 100, keep: 100, r: 0 }));
    expect(polyArea(f)).toBeCloseTo(90000, 6); expect(polyPerimeter(f)).toBeCloseTo(1400, 6);
    const fr = val(flangeCutProfile({ bf: 200, L: 500, c: 100, keep: 100, r: 10 }));
    expect(polyArea(fr)).toBeCloseTo(90042.9203673, 5); expect(polyPerimeter(fr)).toBeCloseTo(1391.4159265, 5);
    expect(val(suggestCope({ supportBf: 200, supportTw: 10, beamTf: 15, gap: 10 }))).toEqual({ c: 105, d: 25 });
    expect(code(copeProfile({ ...b, top: { c: 1000, d: 40 }, r: 0 }))).toBe('S3-LEN');
    expect(code(copeProfile({ ...b, top: { c: 100, d: 40 }, r: 41 }))).toBe('S3-RADIUS');
    expect(code(copeProfile({ ...b, h: NaN, r: 0 }))).toBe('S3-NUM');
  });
});

describe('קבלה S4 stiffener', () => {
  const s = { h: 300, bf: 150, tf: 10, tw: 8, inset: 2, gap: 0, clipWeb: 12, clipTip: 0 };
  it('ACC-S4-01 צלע חיזוק', () => {
    const p = val(stiffenerOutline(s));
    expect(p.pts).toEqual([[12, 0], [69, 0], [69, 280], [12, 280], [0, 268], [0, 12]]);
    expect(polyArea(p)).toBeCloseTo(19176, 6); expect(polyPerimeter(p)).toBeCloseTo(683.9411255, 6);
    const t = val(stiffenerOutline({ ...s, clipTip: 12 }));
    expect(polyArea(t)).toBeCloseTo(19032, 6); expect(polyPerimeter(t)).toBeCloseTo(669.882251, 6);
    const g = val(stiffenerOutline({ ...s, gap: 2 }));
    expect(polyArea(g)).toBeCloseTo(18900, 6); expect(polyPerimeter(g)).toBeCloseTo(675.9411255, 6);
  });
  it('ACC-S4-02 מפלסים וצלע בסיס', () => {
    expect(val(stiffenerLevels({ top: 2700, bottom: 2400, tf: 12 }))).toEqual([{ flange: 'top', y: 2694 }, { flange: 'bottom', y: 2406 }]);
    const r = val(baseRibOutline({ w: 100, hRib: 150, hOuter: 20, clip: 10 }));
    expect(polyArea(r)).toBeCloseTo(8450, 6); expect(polyPerimeter(r)).toBeCloseTo(428.1543303, 6);
    const tri = val(baseRibOutline({ w: 100, hRib: 150, hOuter: 0, clip: 0 }));
    expect(polyArea(tri)).toBeCloseTo(7500, 6); expect(polyPerimeter(tri)).toBeCloseTo(430.2775638, 6);
    const tc = val(baseRibOutline({ w: 100, hRib: 150, hOuter: 0, clip: 10 }));
    expect(polyArea(tc)).toBeCloseTo(7450, 6); expect(polyPerimeter(tc)).toBeCloseTo(424.4196994, 6);
    expect(code(stiffenerOutline({ ...s, inset: 80 }))).toBe('S4-WEB');
    expect(code(stiffenerOutline({ ...s, clipTip: 60 }))).toBe('S4-CLIP');
    expect(code(baseRibOutline({ w: 100, hRib: 150, hOuter: 150, clip: 0 }))).toBe('S4-SHAPE');
  });
});

describe('קבלה S7 boltLayout', () => {
  const g = { kind: 'grid' as const, rows: 2, cols: 3, px: 60, py: 80, anchor: 'first' as const, origin: [50, 40] as [number, number], angle: 0 };
  const pts = (i: Parameters<typeof boltLayout>[0]) => val(boltLayout(i)).map((h) => h.p);
  it('ACC-S7-01 רשת, מרכז, סיבוב, היקף, הסרה', () => {
    expect(pts(g)).toEqual([[50, 40], [110, 40], [170, 40], [50, 120], [110, 120], [170, 120]]);
    expect(pts({ ...g, anchor: 'center', origin: [100, 75] })).toEqual([[40, 35], [100, 35], [160, 35], [40, 115], [100, 115], [160, 115]]);
    expect(pts({ ...g, rows: 1, cols: 3, px: 50, py: 0, anchor: 'center', origin: [0, 0], angle: 90 })).toEqual([[0, -50], [0, 0], [0, 50]]);
    expect(pts({ ...g, rows: 3, cols: 3, px: 50, py: 50, anchor: 'center', origin: [0, 0], ring: true })).toHaveLength(8);
    expect(pts({ ...g, rows: 2, cols: 2, px: 40, py: 40, origin: [0, 0], removed: [[1, 1]] })).toEqual([[0, 0], [40, 0], [0, 40]]);
  });
  it('ACC-S7-02 חריץ, חופשי, תחום, שגיאות', () => {
    const s = val(boltLayout({ ...g, rows: 1, cols: 2, px: 60, py: 0, origin: [0, 0], angle: 90, slot: { length: 30, angle: 0 } }));
    expect(s.map((h) => h.slot?.angle)).toEqual([90, 90]);
    expect(pts({ kind: 'free', pts: [[0, 0], [30, 10]], origin: [100, 100], angle: 180 })).toEqual([[100, 100], [70, 90]]);
    expect(layoutBounds(val(boltLayout(g)))).toEqual({ min: [50, 40], max: [170, 120], width: 120, height: 80 });
    expect(code(boltLayout({ ...g, rows: 0 }))).toBe('S7-COUNT');
    expect(code(boltLayout({ ...g, px: 0 }))).toBe('S7-PITCH');
    expect(code(boltLayout({ ...g, rows: 1, cols: 1, removed: [[0, 0]] }))).toBe('S7-EMPTY');
    expect(code(boltLayout({ kind: 'free', pts: [[0, 0], [0, 0]], origin: [0, 0], angle: 0 }))).toBe('S7-DUP');
  });
});
