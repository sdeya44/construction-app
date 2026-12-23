/** STOCK (T122): אורך חומר גלם ואורך מלאי — לפחות 500 מ"מ; ערך פסול נדחה בפקודה ומוחלף בטעינה */
import { describe, expect, it } from 'vitest';
import { setSettings } from '../src/commands/commands';
import { fromFileJson, loadNotices, toFileJson } from '../src/model/migrate';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultTrussSpec } from '../src/geometry/truss';
import type { BuildingParams, Project } from '../src/model/types';

const BAD = [0, -1, NaN, Infinity, 5, 499];
const run = (p: Project, s: Parameters<typeof setSettings>[0]) => setSettings(s).run(p);

describe('אורך חומר גלם מינימלי', () => {
  it('STOCK-01: setSettings דוחה ערך מתחת ל-500 והמודל לא משתנה', () => {
    const p = newProject(), before = JSON.stringify(p);
    for (const v of BAD) {
      expect(() => run(p, { stockLength: v }), `stockLength ${v}`).toThrow(/500/);
      expect(() => run(p, { stockLengths: [6000, v] }), `stockLengths ${v}`).toThrow(/500/);
    }
    expect(() => run(p, { stockLengths: [] })).toThrow(/500/);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('STOCK-02: טעינת קובץ עם ערך פסול — ברירת מחדל והודעה (בלי generate)', () => {
    const load = (patch: Record<string, unknown>) => {
      const raw = JSON.parse(toFileJson(newProject()));
      const d = raw.project ?? raw;
      Object.assign(d.settings, patch);
      return fromFileJson(JSON.stringify(raw));
    };
    for (const v of [5, null, 0, 'x']) {
      const p = load({ stockLength: v });
      expect(p.settings.stockLength, String(v)).toBe(12000);
      expect(loadNotices(p).map((n) => n.code), String(v)).toContain('STOCK_LENGTH');
    }
    for (const v of [[], [6000, 3], null]) {
      const p = load({ stockLengths: v });
      expect(p.settings.stockLengths, JSON.stringify(v)).toEqual([6000, 12000]);
      expect(loadNotices(p).map((n) => n.code)).toContain('STOCK_LENGTH');
    }
    const ok = load({ stockLength: 500 });
    expect(ok.settings.stockLength).toBe(500);
    expect(loadNotices(ok)).toEqual([]);
  });

  const full = (): BuildingParams => defaultBuilding();
  const cases: [string, () => BuildingParams][] = [
    ['דו-שיפועי', full],
    ['מסבכים', () => { const b = full(); b.roofTruss = { enabled: true, frames: 'all', shape: 'flat', spec: defaultTrussSpec(8, 1000, { top: b.rafterProfile }) }; return b; }],
    ['קורה נושאת', () => { const b = full(); const f = [...b.frames].sort((x, y) => x.y - y.y); b.transfers = [{ id: 'T1', lineId: 'L', from: f[1]!.id, to: f[3]!.id, removed: [f[2]!.id], profile: 'IPE600', support: 'A1', seat: 'B1' }]; return b; }],
  ];
  for (const [name, mk] of cases) {
    it(`STOCK-03: ב-500 בדיוק generate מסתיים — ${name}`, () => {
      for (const spliceMode of ['stock', 'equal'] as const) for (const joint of ['bolted', 'welded'] as const) {
        const p = run(newProject(name, mk()), { stockLength: 500, spliceMode, spliceJoint: { beams: joint, columns: joint } });
        expect(generate(p).members.length, `${spliceMode} ${joint}`).toBeGreaterThan(0);
      }
    }, 240000);
  }

  it('STOCK-04: ערך גדול מאוד מתקבל', () => {
    expect(run(newProject(), { stockLength: 1e9, stockLengths: [1e9] }).settings.stockLength).toBe(1e9);
  });
});
