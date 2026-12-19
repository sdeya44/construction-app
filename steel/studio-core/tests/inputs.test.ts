import { describe, it, expect } from 'vitest';
import { createEngineStudio, memoryStorage } from '../engine-adapter';
import { bindInputs, usedRoles } from '../inputs';
import type { ConnectorDoc } from '../contract';

const base = (): ConnectorDoc => {
  const d = createEngineStudio(memoryStorage()).getConnector('preset-plate-plate')!;
  return { ...d, inputs: [{ role: 'second', label: 'אלמנט שני', required: true, family: ['IPE', 'HEA', 'HEB'] }],
    ops: [...d.ops, { k: 'weld', id: 'W9', part: 'P1', to: 'member:@second', a: '4', site: false }] } as ConnectorDoc;
};

describe('INPUTS קלטים נוספים', () => {
  it('INP-01 bindInputs: מחליף member:@role במזהה, לא משנה את המקור, ומדווח על קלט חובה חסר ועל תפקיד לא מוצהר', () => {
    const doc = base(), before = JSON.stringify(doc);
    expect(usedRoles(doc)).toEqual(['second']);
    expect(bindInputs(doc).errors['input:second']).toMatch(/נדרש/);
    const ok = bindInputs({ ...doc, bindings: { second: 'F2.RAF.R' } });
    expect(ok.errors).toEqual({});
    expect((ok.doc.ops.find((o) => o.id === 'W9') as any).to).toBe('member:F2.RAF.R');
    expect(JSON.stringify(doc)).toBe(before);
    const undeclared = bindInputs({ ...doc, inputs: [] });
    expect(undeclared.errors['input:second']).toMatch(/לא מוצהר/);
  });
  it('INP-02 listCandidates: רק מבניים קרובים, לא הראשי/המארח, ולפי משפחת חתך; תפקיד לא מוצהר נדחה', () => {
    const a = createEngineStudio(memoryStorage()), doc = base();
    const c3 = a.listCandidates('J3', 'second', doc).map((m) => m.id);
    expect(c3).toContain('F2.RAF.R'); expect(c3.some((i) => i.startsWith('PL.'))).toBe(false); // C200 אינו IPE/HEA/HEB
    expect(a.listCandidates('J2', 'second', doc)).toEqual([]);
    const j1 = a.listJoints().find((j) => j.id === 'J1')!;
    expect(a.listCandidates('J1', 'second', doc).every((m) => m.id !== j1.main.id && m.id !== j1.host?.id)).toBe(true);
    expect(() => a.listCandidates('J3', 'nope', doc)).toThrow();
  });
  it('INP-03 build: קלט חובה לא מקושר חוסם (שגיאה input:second); קישור לאלמנט שאינו מועמד — שגיאת אלמנט לא זמין; מסמך בלי inputs — ללא שינוי', () => {
    const a = createEngineStudio(memoryStorage()), doc = base();
    const r = a.build('J3', doc);
    expect(r.errors['input:second']).toBeTruthy(); expect(r.application.state).toBe('blocked');
    const far = a.build('J3', { ...doc, bindings: { second: 'NO.SUCH.MEMBER' } });
    expect(Object.keys(far.errors).some((k) => k.startsWith('member:'))).toBe(true);
    expect(far.application.state).toBe('blocked');
    const plain = a.getConnector('preset-plate-plate')!;
    expect(Object.keys(a.build('J1', plain).errors).filter((k) => k.startsWith('input:'))).toEqual([]);
  });
});
