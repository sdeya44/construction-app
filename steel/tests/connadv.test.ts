/**
 * ADV-01..03: מחבר מתקדם adv-rhs-endplate-ribs (RHS לעמוד: פלטת קצה + 4 צלעות) — מתאים עצמו לזווית בין האלמנטים.
 * הצלעות מלבניות (נחתכות במישור הפלטה), לא טרפזיות. כללי האצבע באילוצים לא אומתו מול EN 1993-1-8.
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { defaultKneeBraces } from '../src/geometry/knee';
import { generate } from '../src/geometry/generate';
import { buildDetail, detailPresets, findSite, presetFits } from '../src/geometry/detail';
import { v3 } from '../src/core/vec';
import type { Member } from '../src/model/types';

const det = () => detailPresets().find((x) => x.id === 'adv-rhs-endplate-ribs')!;
function siteKnee(angle: number) {
  const b = defaultBuilding(); b.columnProfile = 'HEA200'; b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4', angle };
  const d = generate(newProject('x', b)); const m = d.members.find((x) => x.id.startsWith('KB.')); return m ? findSite(d.members, m, 'start') : null;
}
function siteRhs90() {
  const b = defaultBuilding(); b.columnProfile = 'HEA200';
  const d = generate(newProject('x', b)); const c = d.members.find((m) => m.kind === 'column' && m.start.x < 1)!;
  const bm: Member = { id: 'T.RHS', kind: 'beam', label: 'RHS', start: v3(2500, c.start.y, 3000), end: v3(c.start.x, c.start.y, 3000), profile: 'RHS80x80x4', material: 'S235', rollDeg: 0, mirror: false, anchor: 'center', refUp: v3(0, 0, 1), source: 'manual', manualPlacement: true };
  return findSite([...d.members, bm], bm, 'end')!;
}

describe('ADV מחבר RHS + פלטת קצה + צלעות', () => {
  const sites = [['30°', 30], ['45°', 45], ['50°', 50], ['60°', 60]] as const;
  for (const [lab, a] of sites) it(`ADV-01: זווית ${lab} — בלי שגיאות/התנגשות, 4 ברגים, 9 ריתוכים`, () => {
    const s = siteKnee(a)!; expect(s).toBeTruthy(); expect(presetFits(det(), s)).toBe(true);
    const r = buildDetail(s, det());
    expect(r.issues.filter((i) => i.severity === 'error').map((i) => i.code + i.message)).toEqual([]);
    expect(Object.keys(r.errors)).toEqual([]);
    expect(r.issues.filter((i) => i.code === 'CLASH')).toEqual([]);
    expect(r.conn.bolts.length).toBe(4);
    const ids = r.conn.welds.map((w) => w.id.split('.').pop()).sort();
    expect(ids).toEqual(['U1', 'U2', 'U3', 'U4', 'V1', 'V2', 'V3', 'V4', 'W1']);
    for (const w of r.conn.welds) expect(w.length, w.id).toBeGreaterThan(20);
  });
  it('ADV-02: 90° (קורת RHS ניצבת לעמוד) — אותו מחבר, ריתוכי צלע 200/120', () => {
    const r = buildDetail(siteRhs90(), det());
    expect(r.issues.filter((i) => i.severity === 'error' || i.code === 'CLASH')).toEqual([]);
    const len = (id: string) => Math.round(r.conn.welds.find((w) => w.id.endsWith('.' + id))!.length);
    expect(len('V1')).toBe(200); expect(len('U1')).toBe(120);
  });
  it('ADV-03: המחבר משתנה עם הזווית (אורך ריתוך W1 גדל כשהזווית בין האלמנטים קטנה) ואילוצים מחושבים', () => {
    const w = (a: number) => buildDetail(siteKnee(a)!, det()).conn.welds.find((x) => x.id.endsWith('.W1'))!.length;
    expect(w(60)).toBeGreaterThan(w(45)); expect(w(45)).toBeGreaterThan(w(30)); // זווית הפרמטר של האלכסון (30..60) הפוכה לזווית האתר
    expect(buildDetail(siteKnee(45)!, det()).constraints.map((c) => c.id).sort()).toEqual(['bolt-edge', 'rib-in-plate', 'rib-thin']);
  });
});
