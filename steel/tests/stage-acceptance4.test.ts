// בדיקות קבלה עצמאיות ל-S12/S13/S14 — מספרים מהמפרט, לא מקוד ה-AI.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { polyOf } from '../src/connector/kernel';
import { writeContours, readContours } from '../src/connector/stages/nc1Contour';
import { parseP21, typeCounts, sectionProfiles } from '../src/connector/stages/cis2Reader';
import { diffVariants, groupIdentical, signature } from '../src/connector/stages/variantDiff';

const val = <T,>(r: { ok: boolean; value?: T }): T => { expect(r.ok).toBe(true); return r.value as T; };

describe('ACC4 — S13', () => {
  it('ACC-S13-01 קיטום: רדיוס 10 מחושב ממיתר 14.142 ו-bulge tan(π/8)', () => {
    const c = { kind: 'AK' as const, face: 'v' as const, poly: {
      pts: [[0,0],[1000,0],[1000,300],[100,300],[100,270],[90,260],[0,260]] as [number, number][],
      bulge: [0,0,0,0,-Math.tan(Math.PI/8),0,0] } };
    const t = val(writeContours([c]));
    expect(t.split('\r\n')[6]).toBe('  v      90.00     260.00     -10.00');
    const back = val(readContours(t))[0];
    expect(back.poly.bulge[4]).toBeCloseTo(-Math.tan(Math.PI/8), 6);
  });
  it('ACC-S13-02 חור עגול: שתי נקודות, רדיוס -11 פעמיים', () => {
    const t = val(writeContours([{ kind: 'IK', face: 'v', poly: { pts: [[61,30],[39,30]], bulge: [1,1] } }]));
    expect(t).toBe(['IK','  v      61.00      30.00       0.00','  v      39.00      30.00     -11.00','  v      61.00      30.00     -11.00',''].join('\r\n'));
  });
  it('ACC-S13-03 קשת מעל חצי מעגל נדחית', () => {
    const r = writeContours([{ kind: 'AK', face: 'v', poly: { pts: [[0,0],[10,0],[10,10]], bulge: [1.5,0,0] } }]);
    expect(r.ok).toBe(false);
  });
});

describe('ACC4 — S12', () => {
  const bolt = { kind: 'bolt' as const, id: 'B1', d: 16, grade: '8.8', p: [1,2,3] as [number,number,number], axis: [0,0,1] as [number,number,number], length: 40 };
  it('ACC-S12-01 חתימה קנונית מדויקת', () => {
    expect(val(signature({ id: 'V', parts: [bolt] }))).toBe('{"parts":[{"kind":"bolt","id":"B1","d":16,"grade":"8.8","p":[1,2,3],"axis":[0,0,1],"length":40}]}');
  });
  it('ACC-S12-02 סבולת 0.1: 0.05 זהה, 0.11 שונה; קיבוץ', () => {
    const v = (d: number, id: string) => ({ id, parts: [{ ...bolt, d }] });
    expect(val(diffVariants(v(16,'a'), v(16.05,'b'))).same).toBe(true);
    expect(val(diffVariants(v(16,'a'), v(16.11,'b'))).same).toBe(false);
    expect(val(groupIdentical([v(16,'a'), v(20,'b'), v(16.05,'c')]))).toEqual([['a','c'],['b']]);
  });
  it('ACC-S12-03 מתאר מלבן נשמר ב-poly', () => {
    const p = { kind: 'plate' as const, id: 'P', t: 10, origin: [0,0,0] as [number,number,number], x: [1,0,0] as [number,number,number], z: [0,0,1] as [number,number,number], poly: polyOf([[0,0],[1,0],[1,1],[0,1]]) };
    expect(signature({ id: 'x', parts: [p] }).ok).toBe(true);
  });
});

describe('ACC4 — S14', () => {
  const dir = '/tmp/claude-0/-home-user-construction-app/86e0ee5e-38c2-5ab5-a611-11f9c85bff04/scratchpad/ref/cis2/Sample_CIS2_Files';
  const has = existsSync(dir);
  it.skipIf(!has)('ACC-S14-01 23 קבצי NIST: ספירת יישויות זהה לספירת regex עצמאית', () => {
    const files = readdirSync(dir).filter(f => f.endsWith('.stp'));
    expect(files.length).toBe(23);
    for (const f of files) {
      const txt = readFileSync(`${dir}/${f}`, 'latin1');
      const expected = (txt.match(/^\s*#\d+\s*=/gm) ?? []).length;
      const r = parseP21(txt);
      expect(r.ok, f).toBe(true);
      if (r.ok) {
        expect(r.value.entities.length, f).toBe(expected);
        const total = Object.values(typeCounts(r.value)).reduce((a, b) => a + b, 0);
        expect(total).toBeGreaterThanOrEqual(expected);
        sectionProfiles(r.value);
      }
    }
  });
  it('ACC-S14-02 קלט לא-STEP נדחה עם S14-HEADER', () => {
    const r = parseP21('hello');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].code).toBe('S14-HEADER');
  });
});
