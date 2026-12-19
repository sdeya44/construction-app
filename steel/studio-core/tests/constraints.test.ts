import { describe, it, expect } from 'vitest';
import { createEngineStudio, memoryStorage } from '../engine-adapter';
import type { ConnectorDoc } from '../contract';

const api = () => createEngineStudio(memoryStorage());
const withC = (a: ReturnType<typeof api>, c: NonNullable<ConnectorDoc['constraints']>): ConnectorDoc => ({ ...a.getConnector('preset-plate-plate')!, constraints: c });

describe('CONSTRAINTS אילוצים מוצהרים', () => {
  it('CON-01 אילוץ שמתקיים: ok=true, בלי ממצא; אילוץ warning שלא מתקיים: ממצא CD_CONSTRAINT עם constraintId, ההחלה דורשת אישור', () => {
    const a = api(), doc = withC(a, [
      { id: 'edge', label: 'מרחק שפה ≥ 1.5·d0', expr: 'e >= 1.5*d0', severity: 'error' },
      { id: 'thick', label: 'עובי פלטה ≥ 20', expr: 't >= 20', severity: 'warning', message: 'עובי 12 קטן מהמומלץ' },
    ]);
    const r = a.build('J1', doc);
    expect(r.constraints.map((c) => [c.id, c.ok])).toEqual([['edge', true], ['thick', false]]);
    const i = r.issues.filter((x) => x.code === 'CD_CONSTRAINT');
    expect(i).toHaveLength(1); expect(i[0]!.constraintId).toBe('thick'); expect(i[0]!.severity).toBe('warning');
    expect(i[0]!.message).toContain('עובי 12 קטן מהמומלץ');
    expect(r.application.state).toBe('confirm');
    expect(() => a.apply('J1', doc)).toThrow();
    a.apply('J1', doc, r.application.warningKey); expect(a.getApplied('J1')!.id).toBe('preset-plate-plate');
  });
  it('CON-02 אילוץ error שלא מתקיים חוסם החלה; ביטוי לא תקין = error ולא מתקיים בשקט', () => {
    const a = api();
    const bad = withC(a, [{ id: 'k', label: 'עובי ≥ 30', expr: 't >= 30', severity: 'error' }]);
    const r = a.build('J1', bad);
    expect(r.application.state).toBe('blocked'); expect(() => a.apply('J1', bad)).toThrow(/נחסמה|חסומ/);
    const inv = withC(a, [{ id: 'x', label: 'לא קיים', expr: 'nosuchvar > 1', severity: 'warning' }]);
    const r2 = a.build('J1', inv);
    expect(r2.constraints[0]!.ok).toBe(false); expect(r2.constraints[0]!.error).toBeTruthy();
    expect(r2.issues.find((x) => x.code === 'CD_CONSTRAINT')!.severity).toBe('error');
    expect(r2.application.state).toBe('blocked');
  });
  it('CON-03 אילוץ מגיב לפרמטרים: שינוי עובי הופך אותו למתקיים; מסמך בלי אילוצים — constraints ריק והתנהגות זהה', () => {
    const a = api(), doc = withC(a, [{ id: 'thick', label: 'עובי ≥ 20', expr: 't >= 20', severity: 'warning' }]);
    const v = doc.vars.find((x) => x.name === 't')!; v.expr = '20';
    expect(a.build('J1', doc).constraints[0]!.ok).toBe(true);
    const plain = a.getConnector('preset-plate-plate')!;
    expect(a.build('J1', plain).constraints).toEqual([]);
    expect(a.build('J1', plain).issues.some((x) => x.code === 'CD_CONSTRAINT')).toBe(false);
  });
});
