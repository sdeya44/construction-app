/**
 * קבלה עצמאית של S5 (solver2d), S8 (weldPlan), S10 (connMatcher) — כתובה על ידי מהדוגמאות שבמפרטי docs/stages/
 * (חושבו בנפרד ב-Python; S5 מול פותר ייחוס עצמאי). כשל כאן = חוזה לא מולא.
 */
import { describe, expect, it } from 'vitest';
import { polyOf, type Result } from '../src/connector/kernel';
import { solve2d, type Constraint, type SPoint } from '../src/connector/stages/solver2d';
import { findContacts, planWelds } from '../src/connector/stages/weldPlan';
import { matchConnectors, type Encounter, type Rule } from '../src/connector/stages/connMatcher';

const val = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.errors.map((e) => e.code).join()); return r.value; };
const code = <T>(r: Result<T>): string => (r.ok ? 'OK' : r.errors[0]!.code);
const P = (id: string, x: number, y: number): SPoint => ({ id, x, y });
const near = (a: readonly [number, number], b: readonly [number, number]) => { expect(Math.abs(a[0] - b[0])).toBeLessThan(1e-6); expect(Math.abs(a[1] - b[1])).toBeLessThan(1e-6); };

describe('קבלה S5 solver2d', () => {
  const fix = (p: string, x: number, y: number): Constraint => ({ k: 'fix', p, x, y });
  it('ACC-S5-01 מלבן, חסר, עודף, סתירה', () => {
    const r = val(solve2d([P('p0', 0, 0), P('p1', 95, 3), P('p2', 98, 48), P('p3', 2, 52)], [fix('p0', 0, 0), { k: 'horiz', a: 'p0', b: 'p1' }, { k: 'vert', a: 'p1', b: 'p2' }, { k: 'horiz', a: 'p3', b: 'p2' }, { k: 'vert', a: 'p0', b: 'p3' }, { k: 'dist', a: 'p0', b: 'p1', d: 100 }, { k: 'dist', a: 'p1', b: 'p2', d: 50 }]));
    near(r.points.p1!, [100, 0]); near(r.points.p2!, [100, 50]); near(r.points.p3!, [0, 50]);
    expect([r.dof, r.status]).toEqual([0, 'ok']);
    const pts = [P('p0', 0, 0), P('p1', 10, 5)], base: Constraint[] = [fix('p0', 0, 0), { k: 'dist', a: 'p0', b: 'p1', d: 10 }];
    const u = val(solve2d(pts, base)); near(u.points.p1!, [8.94427191, 4.472135955]); expect([u.dof, u.status]).toEqual([1, 'under']);
    const rd = val(solve2d(pts, [...base, { k: 'dist', a: 'p0', b: 'p1', d: 10 }])); expect([rd.status, rd.redundant, rd.dof]).toEqual(['redundant', [2], 1]);
    const cf = val(solve2d(pts, [...base, { k: 'dist', a: 'p0', b: 'p1', d: 20 }])); expect(cf.status).toBe('conflict'); expect(cf.residual).toBeGreaterThan(1e-6); expect(cf.worst).not.toBeNull();
  });
  it('ACC-S5-02 זווית, מקביל, ניצב+שווה, חפיפה, שגיאות', () => {
    const a = val(solve2d([P('p0', 0, 0), P('p1', 10, 0), P('p2', 6, 6)], [fix('p0', 0, 0), fix('p1', 10, 0), { k: 'angle', a1: 'p0', a2: 'p1', b1: 'p0', b2: 'p2', deg: 45 }, { k: 'dist', a: 'p0', b: 'p2', d: 10 }]));
    near(a.points.p2!, [7.071067812, 7.071067812]); expect(a.status).toBe('ok');
    const par = val(solve2d([P('p0', 0, 0), P('p1', 10, 0), P('p2', 0, 5), P('p3', 9, 6)], [fix('p0', 0, 0), fix('p1', 10, 0), fix('p2', 0, 5), { k: 'parallel', a1: 'p0', a2: 'p1', b1: 'p2', b2: 'p3' }, { k: 'dist', a: 'p2', b: 'p3', d: 12 }]));
    near(par.points.p3!, [12, 5]);
    const pe = val(solve2d([P('p0', 0, 0), P('p1', 40, 0), P('p2', 38, 35), P('p3', 3, 28)], [fix('p0', 0, 0), fix('p1', 40, 0), { k: 'perp', a1: 'p0', a2: 'p1', b1: 'p1', b2: 'p2' }, { k: 'dist', a: 'p1', b: 'p2', d: 30 }, { k: 'perp', a1: 'p0', a2: 'p1', b1: 'p0', b2: 'p3' }, { k: 'equal', a1: 'p0', a2: 'p3', b1: 'p1', b2: 'p2' }]));
    near(pe.points.p2!, [40, 30]); near(pe.points.p3!, [0, 30]);
    const co = val(solve2d([P('p0', 0, 0), P('p1', 10, 0), P('p2', 11, 3)], [fix('p0', 0, 0), fix('p1', 10, 0), { k: 'coinc', a: 'p1', b: 'p2' }])); near(co.points.p2!, [10, 0]);
    expect(code(solve2d([P('a', NaN, 0)], []))).toBe('S5-NUM');
    expect(code(solve2d([], []))).toBe('S5-COUNT');
    expect(code(solve2d([P('a', 0, 0), P('a', 1, 1)], []))).toBe('S5-DUP');
    expect(code(solve2d([P('a', 0, 0)], [fix('z', 0, 0)]))).toBe('S5-REF');
    expect(code(solve2d([P('a', 0, 0), P('b', 1, 0)], [{ k: 'dist', a: 'a', b: 'b', d: -1 }]))).toBe('S5-PARAM');
    expect(code(solve2d([P('a', 0, 0), P('b', 0, 0), P('c', 1, 0)], [{ k: 'parallel', a1: 'a', a2: 'b', b1: 'a', b2: 'c' }]))).toBe('S5-DEGEN');
  });
});

describe('קבלה S8 weldPlan', () => {
  const A = polyOf([[0, 0], [100, 0], [100, 50], [0, 50]]);
  const R = (x0: number, y0: number, x1: number, y1: number) => polyOf([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  it('ACC-S8-01 מגעים', () => {
    expect(val(findContacts(A, R(100, 10, 160, 40)))).toEqual([{ a: 1, b: 3, p0: [100, 10], p1: [100, 40], length: 30 }]);
    expect(val(findContacts(A, R(100, 30, 160, 80)))).toEqual([{ a: 1, b: 3, p0: [100, 30], p1: [100, 50], length: 20 }]);
    expect(val(findContacts(A, R(100.2, 10, 160, 40)))).toEqual([]);
    expect(val(findContacts(A, R(100.05, 10, 160, 40)))).toHaveLength(1);
    expect(val(findContacts(A, R(100, 50, 160, 80)))).toEqual([]);
    expect(val(findContacts(A, R(0, 50, 100, 80)))).toEqual([{ a: 2, b: 0, p0: [100, 50], p1: [0, 50], length: 100 }]);
    expect(code(findContacts(A, { pts: A.pts, bulge: [0, 0.5, 0, 0] }))).toBe('S8-POLY');
    expect(code(findContacts(A, polyOf([[NaN, 0], [1, 0], [1, 1]])))).toBe('S8-NUM');
  });
  it('ACC-S8-02 תכנית ריתוך', () => {
    const c = (L: number) => ({ a: 0, b: 0, p0: [0, 0] as const, p1: [L, 0] as const, length: L });
    const plan = (L: number, len: number, gap: number, sides: 1 | 2 = 1) => planWelds([c(L)], { pattern: { kind: 'intermittent', len, gap }, sides, size: 5 });
    const xs = (L: number, len: number, gap: number) => val(plan(L, len, gap)).segments.map((s) => [s.p0[0], s.p1[0]]);
    expect(xs(100, 30, 20)).toEqual([[0, 30], [70, 100]]);
    expect(val(plan(100, 30, 20)).totalLength).toBe(60);
    expect(xs(250, 50, 50)).toEqual([[0, 50], [100, 150], [200, 250]]);
    expect(xs(140, 30, 20)).toEqual([[0, 30], [55, 85], [110, 140]]);
    const short = plan(60, 30, 20); expect(val(short).segments).toHaveLength(1); expect(short.ok && short.warnings.map((w) => w.code)).toEqual(['S8-W-CONTINUOUS']);
    expect(val(planWelds([c(30)], { pattern: { kind: 'continuous' }, sides: 2, size: 6 })).totalLength).toBe(60);
    expect(code(planWelds([c(30)], { pattern: { kind: 'continuous' }, sides: 3 as 1, size: 6 }))).toBe('S8-SIDES');
    expect(code(planWelds([c(30)], { pattern: { kind: 'continuous' }, sides: 1, size: 0 }))).toBe('S8-PARAM');
    expect(val(planWelds([], { pattern: { kind: 'continuous' }, sides: 1, size: 5 })).totalLength).toBe(0);
  });
});

describe('קבלה S10 connMatcher', () => {
  const rules: Rule[] = [
    { id: 'shear', nameHe: 'גזירה', kinds: ['beam-web'], supports: ['I', 'H'], beams: ['I', 'H'], angleMin: 85, angleMax: 95, gapMax: 20, minBeamDepth: 150, priority: 50 },
    { id: 'endpl', nameHe: 'פלטת קצה', kinds: ['beam-web', 'beam-flange'], supports: ['I', 'H', 'RHS'], beams: ['I', 'H'], angleMin: 80, angleMax: 100, gapMax: 30, priority: 60 },
    { id: 'skew', nameHe: 'אלכסוני', kinds: ['beam-web'], supports: ['I', 'H'], beams: ['I', 'H', 'C'], angleMin: 30, angleMax: 150, gapMax: 40, priority: 30 },
    { id: 'gus', nameHe: 'קשר', kinds: ['beam-end'], supports: ['RHS', 'CHS'], beams: ['RHS', 'CHS', 'L'], angleMin: 20, angleMax: 160, gapMax: 10, priority: 40 },
  ];
  const e: Encounter = { kind: 'beam-web', support: 'I', beam: 'I', angle: 90, gap: 10, beamDepth: 300 };
  it('ACC-S10-01 דוגמאות 1-4', () => {
    const m1 = val(matchConnectors(e, rules));
    expect(m1.map((m) => [m.id, m.score])).toEqual([['endpl', 58.333333], ['shear', 47.5], ['skew', 28.75], ['gus', 0]]);
    expect(m1[3]!.reasons.map((r) => r.code)).toEqual(['S10-KIND', 'S10-SUPPORT', 'S10-BEAM']);
    const m2 = val(matchConnectors({ ...e, angle: 60, gap: 0 }, rules));
    expect(m2.map((m) => m.id)).toEqual(['skew', 'endpl', 'shear', 'gus']); expect(m2[0]!.score).toBe(27.5);
    const m3 = val(matchConnectors({ ...e, gap: 25, beamDepth: 100 }, rules));
    expect(m3.map((m) => [m.id, m.score])).toEqual([['endpl', 55.833333], ['skew', 26.875], ['shear', 0], ['gus', 0]]);
    expect(m3[2]!.reasons.map((r) => r.code)).toEqual(['S10-GAP', 'S10-DEPTH-MIN']);
    expect(m3[3]!.reasons).toHaveLength(4);
    const m4 = val(matchConnectors({ ...e, beamDepth: undefined }, rules));
    expect(m4.find((m) => m.id === 'shear')).toMatchObject({ ok: true, notes: ['S10-DEPTH-UNKNOWN'] });
  });
  it('ACC-S10-02 שגיאות', () => {
    expect(code(matchConnectors({ ...e, angle: NaN }, rules))).toBe('S10-NUM');
    expect(code(matchConnectors({ ...e, angle: 181 }, rules))).toBe('S10-ANGLE-RANGE');
    expect(code(matchConnectors({ ...e, gap: -1 }, rules))).toBe('S10-DIM');
    expect(code(matchConnectors(e, [rules[0]!, rules[0]!]))).toBe('S10-DUP');
    expect(code(matchConnectors(e, [{ ...rules[0]!, kinds: [] }]))).toBe('S10-RULE');
    expect(val(matchConnectors(e, []))).toEqual([]);
  });
});
