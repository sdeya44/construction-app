/**
 * קבלה עצמאית של חמשת השלבים הראשונים של פלטפורמת המחברים — כתובה על ידי (לא על ידי הבינה החיצונית),
 * ישירות מהדוגמאות המספריות שבמפרטי docs/stages/. כשל כאן = חוזה לא מולא, גם אם בדיקות השלב עצמו ירוקות.
 */
import { describe, expect, it } from 'vitest';
import { polyOf, type Result } from '../src/connector/kernel';
import { checkBoltGroup, holeDiameter, type BoltRuleTable } from '../src/connector/stages/boltRules';
import { chamferCorners, circlePoly, filletCorners, isSimple, offsetPoly, polyArea, polyBounds, polyPerimeter, rectPoly } from '../src/connector/stages/contour2d';
import { dependentsOf, identsOf, resolveGraph, type EvalFn } from '../src/connector/stages/exprGraph';
import { canonicalJson, migrateTemplate, templateHash, validateLibrary, validateTemplate } from '../src/connector/stages/templateSchema';
import { aggregate, labelOf, QA_CATALOG, releaseGate, summarize } from '../src/connector/stages/qaStatus';
import { evalExpr } from '../src/core/expr';

const val = <T>(r: Result<T>): T => { if (!r.ok) throw new Error(r.errors.map((e) => e.code).join()); return r.value; };
const code = <T>(r: Result<T>): string => (r.ok ? 'OK' : r.errors[0]!.code);

describe('קבלה S1 boltRules', () => {
  const T: BoltRuleTable = { source: { standard: 'TEST', edition: '0', clause: '0' }, e1Min: 1.2, e2Min: 1.2, p1Min: 2.2, p2Min: 2.4, edgeMaxExposedK: 4, edgeMaxExposedAdd: 40, pitchMaxK: 14, pitchMaxAbs: 200, clearance: [{ upTo: 14, clearance: 1 }, { upTo: 24, clearance: 2 }, { upTo: 1e9, clearance: 3 }] };
  const rect = (w: number, h: number) => polyOf([[0, 0], [w, 0], [w, h], [0, h]]);
  const base = { d: 20, d0: 22, t: 10, exposed: false, outline: rect(200, 150), table: T };
  it('ACC-S1-01 גודל חור', () => {
    for (const [d, h] of [[10, 11], [12, 13], [14, 15], [16, 18], [20, 22], [24, 26], [27, 30], [30, 33]] as const) expect(val(holeDiameter(d, T))).toBe(h);
    expect(code(holeDiameter(0, T))).toBe('S1-D'); expect(code(holeDiameter(NaN, T))).toBe('S1-D');
    expect(code(holeDiameter(20, { ...T, clearance: [] }))).toBe('S1-TABLE');
  });
  it('ACC-S1-02 דוגמאות 1-10', () => {
    expect(val(checkBoltGroup({ ...base, holes: [[30, 30], [100, 30]] }))).toEqual([]);
    const e = val(checkBoltGroup({ ...base, holes: [[25, 75]] }));
    expect(e).toHaveLength(1); expect(e[0]).toMatchObject({ code: 'S1-EDGE-MIN', hole: 0, measured: 25 }); expect(e[0]!.limit).toBeCloseTo(26.4, 9);
    const p2 = val(checkBoltGroup({ ...base, holes: [[100, 40], [100, 75]], loadDir: [1, 0] }));
    expect(p2).toHaveLength(1); expect(p2[0]).toMatchObject({ code: 'S1-PITCH2-MIN', hole: 0, other: 1, measured: 35 }); expect(p2[0]!.limit).toBeCloseTo(52.8, 9);
    const p1 = val(checkBoltGroup({ ...base, holes: [[100, 40], [100, 75]] }));
    expect(p1[0]).toMatchObject({ code: 'S1-PITCH1-MIN', measured: 35 }); expect(p1[0]!.limit).toBeCloseTo(48.4, 9);
    const row = val(checkBoltGroup({ ...base, holes: [[30, 30], [60, 30]], loadDir: [1, 0] }));
    expect(row[0]).toMatchObject({ code: 'S1-PITCH1-MIN', measured: 30 });
    const big = { ...base, outline: rect(300, 300), holes: [[150, 150]] as [number, number][] };
    expect(val(checkBoltGroup({ ...big, exposed: true }))[0]).toMatchObject({ code: 'S1-EDGE-MAX', measured: 150, limit: 80 });
    expect(val(checkBoltGroup(big))).toEqual([]);
    expect(val(checkBoltGroup({ ...base, outline: rect(400, 100), exposed: true, holes: [[50, 50], [350, 50]] }))[0]).toMatchObject({ code: 'S1-PITCH-MAX', hole: 0, other: 1, measured: 300, limit: 140 });
    const out = val(checkBoltGroup({ ...base, holes: [[-5, 10]] })); expect(out.map((v) => v.code)).toEqual(['S1-OUTSIDE']);
    expect(code(checkBoltGroup({ ...base, outline: { pts: base.outline.pts, bulge: [0, 0.3, 0, 0] }, holes: [[30, 30]] }))).toBe('S1-ARC');
    expect(code(checkBoltGroup({ ...base, t: 0, holes: [[30, 30]] }))).toBe('S1-T');
    expect(val(checkBoltGroup({ ...base, holes: [] }))).toEqual([]);
  });
});

describe('קבלה S2 contour2d', () => {
  const r = () => val(rectPoly(100, 50));
  it('ACC-S2-01 מלבן ועיגול', () => {
    expect(r().pts).toEqual([[0, 0], [100, 0], [100, 50], [0, 50]]);
    expect(polyArea(r())).toBe(5000); expect(polyPerimeter(r())).toBe(300);
    expect(polyBounds(r())).toEqual({ min: [0, 0], max: [100, 50] });
    expect(code(rectPoly(0, 5))).toBe('S2-DIM'); expect(code(rectPoly(NaN, 5))).toBe('S2-DIM');
    const c = val(circlePoly(10));
    expect(polyArea(c)).toBeCloseTo(Math.PI * 100, 6); expect(polyPerimeter(c)).toBeCloseTo(20 * Math.PI, 6);
    expect(polyBounds(c).min[0]).toBeCloseTo(-10, 6); expect(polyBounds(c).max[1]).toBeCloseTo(10, 6);
  });
  it('ACC-S2-02 קיטום, עיגול, היסט, פשטות', () => {
    const ch = val(chamferCorners(r(), [0, 0, 10, 0]));
    expect(ch.pts).toEqual([[0, 0], [100, 0], [100, 40], [90, 50], [0, 50]]); expect(ch.bulge.every((b) => b === 0)).toBe(true);
    expect(polyArea(ch)).toBeCloseTo(4950, 9); expect(polyPerimeter(ch)).toBeCloseTo(280 + 10 * Math.SQRT2, 9);
    const fl = val(filletCorners(r(), [0, 0, 10, 0]));
    expect(fl.pts).toEqual([[0, 0], [100, 0], [100, 40], [90, 50], [0, 50]]);
    expect(fl.bulge[2]).toBeCloseTo(Math.tan(Math.PI / 8), 9); expect(fl.bulge.filter((b) => b !== 0)).toHaveLength(1);
    expect(polyArea(fl)).toBeCloseTo(5000 - (100 - 25 * Math.PI), 6); expect(polyPerimeter(fl)).toBeCloseTo(280 + 5 * Math.PI, 6);
    expect(code(chamferCorners(r(), [0, 0, 60, 0]))).toBe('S2-TOO-BIG');
    expect(code(chamferCorners(r(), [0, 30, 30, 0]))).toBe('S2-TOO-BIG');
    expect(code(chamferCorners(r(), [1, 2]))).toBe('S2-LEN');
    expect(code(chamferCorners(polyOf([[0, 0], [0, 50], [100, 50], [100, 0]]), [1, 1, 1, 1]))).toBe('S2-ORIENT');
    expect(code(offsetPoly(val(circlePoly(10)), 1))).toBe('S2-ARC');
    expect(val(offsetPoly(r(), 5)).pts).toEqual([[-5, -5], [105, -5], [105, 55], [-5, 55]]);
    expect(val(offsetPoly(r(), -5)).pts).toEqual([[5, 5], [95, 5], [95, 45], [5, 45]]);
    expect(code(offsetPoly(r(), -30))).toBe('S2-COLLAPSE');
    expect(val(isSimple(polyOf([[0, 0], [10, 10], [10, 0], [0, 10]])))).toBe(false); expect(val(isSimple(r()))).toBe(true);
    expect(code(offsetPoly(r(), NaN))).toBe('S2-NUM');
  });
});

describe('קבלה S6 exprGraph (מול המחשבון האמיתי core/expr)', () => {
  const ev: EvalFn = (s, v) => evalExpr(s, v as Record<string, number>);
  const D = (name: string, expr: string) => ({ name, expr });
  it('ACC-S6-01 סדר, ערכים, מעגליות, שגיאות', () => {
    const g = val(resolveGraph([D('a', 'b+1'), D('b', 'c*2'), D('c', '5')], {}, ev, []));
    expect(g.order).toEqual(['c', 'b', 'a']); expect(g.values).toEqual({ c: 5, b: 10, a: 11 }); expect(g.deps).toEqual({ a: ['b'], b: ['c'], c: [] });
    const g2 = val(resolveGraph([D('w', 'mh+20'), D('h', 'w/2')], { mh: 100 }, ev, [])); expect(g2.values).toEqual({ w: 120, h: 60 }); expect(g2.deps).toEqual({ w: ['mh'], h: ['w'] });
    const c = resolveGraph([D('a', 'b'), D('b', 'a')], {}, ev, []); expect(code(c)).toBe('EXG-CYCLE'); if (!c.ok) expect(c.errors[0]!.text).toContain('a → b → a');
    const s = resolveGraph([D('a', 'a+1')], {}, ev, []); if (!s.ok) expect(s.errors[0]!.text).toContain('a → a');
    const u = resolveGraph([D('a', 'zz+1')], {}, ev, []); expect(code(u)).toBe('EXG-UNDEF'); if (!u.ok) expect(u.errors[0]!.text).toContain('zz');
    expect(code(resolveGraph([D('a', '1'), D('a', '2')], {}, ev, []))).toBe('EXG-DUP');
    expect(code(resolveGraph([D('a', '1')], { a: 2 }, ev, []))).toBe('EXG-SHADOW');
    expect(code(resolveGraph([D('a', 'x+')], {}, ev, []))).toBe('EXG-UNDEF');
  });
  it('ACC-S6-02 מזהים ותלויים; עם הפונקציות האמיתיות של האפליקציה', () => {
    expect(identsOf('max(30, P1.w/2) + 2^3 + 1e3', ['max', 'min'])).toEqual(['P1.w']);
    expect(identsOf('if(x,a,b)', ['if'])).toEqual(['x', 'a', 'b']);
    expect(identsOf('max + 1', ['max'])).toEqual(['max']);
    expect(identsOf('a+a*b', [])).toEqual(['a', 'b']);
    expect(dependentsOf([D('a', 'b+1'), D('b', 'c*2'), D('c', '5'), D('d', '9')], 'c', [])).toEqual(['a', 'b']);
    const g = val(resolveGraph([D('x', 'max(30, P1.w/2) + r5(1.5*(16+2))')], { 'P1.w': 100 }, ev, ['max', 'min', 'abs', 'sqrt', 'round', 'ceil', 'floor', 'r5', 'sin', 'cos', 'tan', 'if']));
    expect(g.values.x).toBe(80);
  });
});

describe('קבלה S9 templateSchema', () => {
  const M = { schema: 'kayan-connector', format: 1, detail: { id: 't1', name: 'Test', vars: [{ name: 'a', expr: '10' }], ops: [{ k: 'cut', id: 'c1' }] } };
  it('ACC-S9-01 קנוני, hash, מיגרציה', () => {
    expect(val(canonicalJson(M))).toBe('{"detail":{"id":"t1","name":"Test","ops":[{"id":"c1","k":"cut"}],"vars":[{"expr":"10","name":"a"}]},"format":1,"schema":"kayan-connector"}');
    expect(val(templateHash(val(validateTemplate(M))))).toBe('f0938714');
    expect(val(templateHash(val(migrateTemplate(M.detail))))).toBe('f0938714');
    expect(val(templateHash(val(migrateTemplate(M))))).toBe('f0938714');
    expect(code(migrateTemplate({ ...M, format: 2 }))).toBe('TPL-FUTURE');
    const heb = { ...M, detail: { ...M.detail, name: 'בדיקה', vars: [{ name: 'רוחב', expr: '10' }] } };
    expect(val(templateHash(val(validateTemplate(heb))))).toBe('7dcd3605');
  });
  it('ACC-S9-02 שגיאות נאספות, ספרייה, JSON קנוני', () => {
    const bad = validateTemplate({ ...M, detail: { ...M.detail, id: '', vars: [{ name: 'a.b', expr: 1 }, { name: 'x', expr: '1' }, { name: 'x', expr: '2' }], ops: [{ k: 'cut', id: 'z' }, { k: 'cut', id: 'z' }, { id: 'q' }] } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) { const cs = bad.errors.map((e) => e.code); for (const c of ['TPL-ID', 'TPL-VAR-NAME', 'TPL-VAR-EXPR', 'TPL-VAR-DUP', 'TPL-OP-DUP', 'TPL-OP-K']) expect(cs).toContain(c); expect(bad.errors.some((e) => e.text.includes('detail.vars[0].name'))).toBe(true); }
    const lib = validateLibrary({ schema: 'kayan-connector-library', format: 1, items: [M, M] }); expect(code(lib)).toBe('TPL-DUP-ID');
    const t2 = { ...M, detail: { ...M.detail, id: 't2' } };
    expect(val(validateLibrary({ schema: 'kayan-connector-library', format: 1, items: [M, t2] })).items).toHaveLength(2);
    expect(code(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }], e: NaN }))).toBe('EXT-NUM');
    expect(val(canonicalJson({ b: 1, a: [2, { d: 1, c: undefined }] }))).toBe('{"a":[2,{"d":1}],"b":1}');
  });
});

describe('קבלה S11 qaStatus', () => {
  const chk = (...facts: { code: string; severity: 'error' | 'warning' | 'info'; where?: string; needsDecision?: boolean }[]) => ({ checked: true, facts });
  it('ACC-S11-01 סיכום וצבירה', () => {
    expect(QA_CATALOG).toHaveLength(13);
    expect(summarize({ checked: false, facts: [{ code: 'QA-CLASH', severity: 'error' }] })).toMatchObject({ status: 'gray', reasonHe: 'טרם נבדק', counts: { error: 0, warning: 0, info: 0 } });
    expect(summarize(chk())).toMatchObject({ status: 'green', reasonHe: 'עבר את הבדיקות הגאומטריות' });
    expect(summarize(chk({ code: 'QA-HOLE-DUP', severity: 'warning' }))).toMatchObject({ status: 'yellow', reasonHe: 'דורש בדיקה או החלטה' });
    const red = summarize(chk({ code: 'QA-CLASH', severity: 'error', where: 'M1/M2' }, { code: 'QA-HOLE-DUP', severity: 'warning' }));
    expect(red).toMatchObject({ status: 'red', reasonHe: 'שגיאה המחייבת טיפול', codes: { 'QA-CLASH': 1, 'QA-HOLE-DUP': 1 } }); expect(red.first?.code).toBe('QA-CLASH');
    expect(summarize(chk({ code: 'QA-ACCESS', severity: 'info', needsDecision: true })).status).toBe('yellow');
    expect(summarize(chk({ code: 'QA-ACCESS', severity: 'info' })).status).toBe('green');
    const G = summarize(chk()), Y = summarize(chk({ code: 'X', severity: 'warning' })), N = summarize({ checked: false, facts: [] });
    expect(aggregate([G, Y, N]).status).toBe('yellow'); expect(aggregate([G, N]).status).toBe('gray'); expect(aggregate([]).status).toBe('gray'); expect(aggregate([G, G]).status).toBe('green');
  });
  it('ACC-S11-02 שער שחרור', () => {
    const r = releaseGate([{ id: 'C1', input: chk({ code: 'QA-CLASH', severity: 'error', where: 'M1' }) }, { id: 'C2', input: chk({ code: 'QA-HOLE-DUP', severity: 'error' }) }, { id: 'C3', input: chk({ code: 'QA-X', severity: 'error' }) }]);
    expect(r).toEqual({ allowed: false, blockers: [{ id: 'C1', code: 'QA-CLASH', text: 'התנגשות בלתי רצויה — M1' }, { id: 'C3', code: 'QA-X', text: 'QA-X' }] });
    expect(releaseGate([{ id: 'U', input: { checked: false, facts: [] } }], { blockUnchecked: true }).blockers[0]).toEqual({ id: 'U', code: 'QA-UNCHECKED', text: 'טרם נבדק' });
    expect(releaseGate([{ id: 'U', input: { checked: false, facts: [] } }]).allowed).toBe(true); expect(releaseGate([]).allowed).toBe(true);
    expect(labelOf('QA-X')).toBe('QA-X');
  });
});
