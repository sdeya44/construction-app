import { describe, expect, it } from 'vitest';
import { newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { computeFabrication } from '../src/fab/marks';
import { dstvZip, partToNc1, verifyNc1, nc1Gate } from '../src/fab/dstv';
import { detailPresets } from '../src/geometry/detail';
import { assignDetail } from '../src/commands/commands';

const p0 = newProject(), d0 = generate(p0), fab0 = computeFabrication(p0, d0);
const plate = fab0.parts.find((p) => p.kind === 'plate' && p.holes.length)!;
const nc1 = () => partToNc1(plate, p0, d0, 1);

describe('NC1 — שער ייצוא וקריאה חוזרת', () => {
  it('NC-01: מודל הבסיס — שער פתוח, קבצי פלטות לכל סימון, קריאה חוזרת עוברת', () => {
    expect(nc1Gate(d0, fab0)).toEqual([]);
    const r = dstvZip(p0, d0, fab0);
    expect(r.unsupported).toEqual([]);
    expect(r.count).toBe(new Set(fab0.parts.filter((p) => p.kind === 'plate').map((p) => p.mark)).size);
    expect(r.count).toBeGreaterThan(5);
    expect(() => verifyNc1(nc1(), plate, d0, 1)).not.toThrow();
  });
  it('NC-02: השחתת קובץ — BO, חור, קוטר, סימון, כמות ואורך — נכשלות בקריאה חוזרת', () => {
    const raw = nc1(), bo = raw.split('\r\n');
    const i = bo.indexOf('BO');
    expect(i).toBeGreaterThan(0);
    const cases: [string, string][] = [
      ['BO נמחק', raw.replace('\r\nBO\r\n', '\r\nXX\r\n')],
      ['חור נשמט', [...bo.slice(0, i + 1), ...bo.slice(i + 2)].join('\r\n')],
      ['קוטר', raw.replace(/(\r\n  v +[\d.]+ +[\d.]+ +)([\d.]+)/, (_m, a, dd) => a + (Number(dd) + 2).toFixed(2).padStart(10))],
      ['מיקום', raw.replace(/(\r\n  v +)([\d.]+)/, (_m, a, x) => a + (Number(x) + 5).toFixed(2).padStart(10))],
      ['סימון', bo.map((l, k) => (k === 5 ? l + 'X' : l)).join('\r\n')],
      ['EN חסר', raw.replace('EN', 'XX')],
    ];
    for (const [name, bad] of cases) expect(() => verifyNc1(bad, plate, d0, 1), name).toThrow(/אי התאמה בקריאה חוזרת/);
    expect(() => verifyNc1(raw, plate, d0, 2)).toThrow(/כמות/);
    expect(() => verifyNc1(raw, { ...plate, length: plate.length + 3 }, d0, 1)).toThrow(/אורך/);
  });
  it('NC-03: שגיאה במודל חוסמת ייצוא — אפס קבצים', () => {
    const d = { ...d0, issues: [...d0.issues, { code: 'CLASH', severity: 'error' as const, message: 'התנגשות לדוגמה' }] };
    const r = dstvZip(p0, d, fab0);
    expect(r.count).toBe(0);
    expect(r.unsupported[0]).toMatch(/שגיאה במודל/);
  });
  it('NC-04: CD_BOLT (אזהרה) חוסם ייצוא כתקלה קריטית; אזהרה רגילה לא', () => {
    const w = (code: string) => ({ ...d0, issues: [{ code, severity: 'warning' as const, message: 'x' }] });
    expect(nc1Gate(w('CD_BOLT'), fab0)[0]).toMatch(/תקלה קריטית/);
    expect(nc1Gate(w('RAFTER_EXT'), fab0)).toEqual([]);
  });
  it('NC-05: BR.R1.L.1 בקצה start עם preset-flange (חור יחיד, בורג בלי פלטה נגדית) ⇒ אפס קובצי NC1', () => {
    const det = detailPresets().find((x) => x.id === 'preset-flange')!;
    const p = assignDetail(['F1.RAF.L|start'], det).run({ ...p0, customDetails: [det] });
    const d = generate(p), fab = computeFabrication(p, d);
    expect(d.issues.some((i) => i.code === 'CD_BOLT')).toBe(true);
    expect(dstvZip(p, d, fab).count).toBe(0);
  });
});
