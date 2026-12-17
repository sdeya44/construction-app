/**
 * WIRE2 — חיבור S8 (ריתוך לסירוגין) ו-S10 (דירוג פרטי סטודיו) לאפליקציה.
 * WIRE2-01 בלי stitch = זהה לקודם · WIRE2-02 stitch ⇒ אורך = n·len · WIRE2-03 קו קצר ⇒ רציף + CD_WELD_CONTINUOUS
 * WIRE2-04 ערך שגוי ⇒ שגיאה, האורך המקורי נשמר · WIRE2-05 דירוג: אותו פרט בלי match = סדר ללא שינוי; עם match — תקין ויציב
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import { rankStudioFit, weldStitch } from '../src/connector/appBridge';
import type { CustomDetail, DetailOp, WeldInfo } from '../src/model/types';

const proj = () => { const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true }; return newProject('w2', b); };
const preset = () => structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail;
const site = () => { const d = generate(proj()); const m = d.members.find((x) => x.id.startsWith('KB.'))!; return findSite(d.members, m, 'start')!; };
const withStitch = (st: { len: string; gap: string } | undefined): CustomDetail => {
  const det = preset();
  det.ops = det.ops.map((o) => (o.k === 'weld' && o.id === 'W1' ? { ...o, stitch: st } : o)) as DetailOp[];
  return det;
};
const w1 = (det: CustomDetail) => buildDetail(site(), det);

describe('WIRE2 S8 ריתוך לסירוגין', () => {
  it('WIRE2-01 בלי stitch — אורך הריתוך והשדות זהים לפרט המוכן', () => {
    const r = w1(withStitch(undefined));
    const base = w1(preset());
    expect(r.conn.welds.map((w: WeldInfo) => [w.id, w.length])).toEqual(base.conn.welds.map((w: WeldInfo) => [w.id, w.length]));
    expect(r.conn.welds.every((w: WeldInfo) => !w.stitch)).toBe(true);
  });
  it('WIRE2-02 stitch — length = n·len, `of` = אורך הקו הרציף', () => {
    const cont = w1(preset()).conn.welds.find((w: WeldInfo) => w.id.endsWith('W1'))!;
    const L = cont.length;
    const r = w1(withStitch({ len: '40', gap: '30' }));
    const w = r.conn.welds.find((x: WeldInfo) => x.id.endsWith('W1'))!;
    expect(L).toBeGreaterThanOrEqual(110); // הענף האמיתי חייב להתבצע
    if (L >= 110) {
      expect(w.stitch).toBeTruthy();
      expect(w.length).toBe(w.stitch!.n * 40);
      expect(w.length).toBeLessThan(L);
      expect(w.stitch!.of).toBeCloseTo(L, 0);
    } else expect(w.length).toBe(L);
  });
  it('WIRE2-03 קו קצר מדי ⇒ רציף + CD_WELD_CONTINUOUS (info)', () => {
    const r = w1(withStitch({ len: '100000', gap: '30' }));
    expect(r.issues.some((i) => i.code === 'CD_WELD_CONTINUOUS' && i.severity === 'info')).toBe(true);
    expect(r.conn.welds.every((w: WeldInfo) => !w.stitch)).toBe(true);
  });
  it('WIRE2-04 ערך שלילי ⇒ שגיאה בפרט, והאורך הרציף נשמר', () => {
    const r = w1(withStitch({ len: '-5', gap: '30' }));
    expect(Object.keys(r.errors ?? {}).length).toBeGreaterThan(0);
    expect(r.conn.welds.every((w: WeldInfo) => !w.stitch)).toBe(true);
  });
  it('WIRE2-04b weldStitch יחידה: n, רווח בפועל, נפילה לרציף', () => {
    const a = weldStitch(1000, 50, 50)!;
    expect(a.continuous).toBe(false);
    expect(a.n).toBe(Math.floor((1000 + 50) / 100));
    expect(a.effective).toBe(a.n * 50);
    expect(weldStitch(60, 50, 50)!.continuous).toBe(true);
    expect(weldStitch(1000, 0, 50)).toBeNull();
  });
});

describe('WIRE2 S10 דירוג', () => {
  const s = { mainFam: 'IPE', hostFam: 'HEA', ang: 90 };
  it('WIRE2-05 זווית באמצע הטווח מקבלת ציון גבוה מזווית בקצהו; פרט שמחוץ לטווח — לא מתאים', () => {
    const m = rankStudioFit(s, [{ id: 'mid', match: { angMin: 60, angMax: 120 } }, { id: 'edge', match: { angMin: 90, angMax: 170 } }, { id: 'out', match: { angMin: 10, angMax: 40 } }])!;
    expect(m.get('mid')!.score).toBeGreaterThan(m.get('edge')!.score);
    expect(m.get('out')!.ok).toBe(false);
    expect(m.get('mid')!.ok).toBe(true);
  });
  it('WIRE2-06 דטרמיניסטי; משפחה לא מוכרת / רשימה ריקה ⇒ null (בלי קריסה)', () => {
    const a = rankStudioFit(s, [{ id: 'a' }, { id: 'b' }]);
    expect([...a!.entries()]).toEqual([...rankStudioFit(s, [{ id: 'a' }, { id: 'b' }])!.entries()]);
    expect(rankStudioFit({ ...s, hostFam: 'XYZ' }, [{ id: 'a' }])).toBeNull();
    expect(rankStudioFit(s, [])).toBeNull();
  });
});

import { gridHoles } from '../src/connector/appBridge';
describe('WIRE2 S7 הסרת חורים מרשת', () => {
  const holesOf = (rm: string | undefined) => {
    const det = preset();
    det.ops = det.ops.map((o) => (o.k === 'holes' && o.id === 'H1' ? { ...o, rows: '3', cols: '3', ...(rm !== undefined ? { removed: rm } : {}) } : o)) as DetailOp[];
    return buildDetail(site(), det);
  };
  const pos = (r: ReturnType<typeof buildDetail>) => r.conn.bolts.map((b) => `${b.p.x.toFixed(2)},${b.p.y.toFixed(2)},${b.p.z.toFixed(2)}`);
  it('WIRE2-07 בלי removed / removed ריק — תוצאה זהה בדיוק', () => {
    const a = holesOf(undefined), b = holesOf('  ');
    expect(JSON.stringify(a.conn.bolts)).toBe(JSON.stringify(b.conn.bolts));
    expect(a.conn.bolts.length).toBeGreaterThan(1);
  });
  it('WIRE2-08 הסרת כל החורים חוץ מאחד, לכל תא ברשת 3×3 — איחוד הברגים = בדיוק הברגים של הרשת המלאה', () => {
    const a = holesOf(undefined);
    const all: string[] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const rm = []; for (let r2 = 0; r2 < 3; r2++) for (let c2 = 0; c2 < 3; c2++) if (r2 !== r || c2 !== c) rm.push(`${c2},${r2}`);
      const one = holesOf(rm.join(';'));
      expect(Object.keys(one.errors).filter((k) => k !== 'B1')).toEqual([]); // חור בודד שלא על חומר ⇒ שגיאת הבורג הקיימת, לא של הרשת
      all.push(...pos(one));
    }
    expect(all.sort()).toEqual(pos(a).sort());
    // והסרה חלקית אכן מורידה בורג כשהחור הוא אחד מהקיימים
    const rmAll = [] as string[]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) rmAll.push(`${c},${r}`);
    expect(holesOf(rmAll.slice(0, 8).join(';')).conn.bolts.length).toBeLessThanOrEqual(1);
  });
  it('WIRE2-09 אינדקס מחוץ לרשת / פורמט שגוי ⇒ שגיאה בעברית', () => {
    expect(Object.values(holesOf('5,5').errors).join(' ')).toMatch(/אינדקס|הסרת/);
    expect(Object.values(holesOf('abc').errors).join(' ')).toMatch(/בפורמט/);
  });
  it('WIRE2-10 gridHoles יחידה: סדר שורות ואז עמודות, ממורכז', () => {
    const g = gridHoles({ rows: 2, cols: 2, px: 60, py: 40, removed: '1,0' }) as { pts: [number, number][] };
    expect(g.pts).toEqual([[-30, -20], [-30, 20], [30, 20]]);
  });
});

describe('WIRE2 S7 מערך חופשי וסיבוב', () => {
  const bolts = (patch: Record<string, unknown>) => {
    const det = preset();
    det.ops = det.ops.map((o) => (o.k === 'holes' && o.id === 'H1' ? { ...o, rows: '3', cols: '3', ...patch } : o)) as DetailOp[];
    return buildDetail(site(), det);
  };
  const pos = (r: ReturnType<typeof buildDetail>) => r.conn.bolts.map((b) => `${b.p.x.toFixed(3)},${b.p.y.toFixed(3)},${b.p.z.toFixed(3)}`);
  it('WIRE2-11 gridHoles: סיבוב 90° נגד כיוון השעון (x,y)→(−y,x); מערך חופשי + סיבוב', () => {
    const g = gridHoles({ rows: 2, cols: 2, px: 60, py: 40, angle: 90 }) as { pts: [number, number][] };
    expect(g.pts).toEqual([[20, -30], [20, 30], [-20, -30], [-20, 30]]);
    const f = gridHoles({ rows: 1, cols: 1, px: 0, py: 0, free: '0,0; 60,30', angle: 90 }) as { pts: [number, number][] };
    expect(f.pts).toEqual([[0, 0], [-30, 60]]);
    expect('error' in (gridHoles({ rows: 1, cols: 1, px: 0, py: 0, free: '1,1; 1,1' }) as object)).toBe(true); // כפילות (S7-DUP)
    expect((gridHoles({ rows: 1, cols: 1, px: 0, py: 0, free: 'x' }) as { error: string }).error).toMatch(/בפורמט/);
  });
  it('WIRE2-12 סיבוב 360° (מסלול S7) = בדיוק הרשת הרגילה (המסלול הישן): אותם ברגים באותו סדר', () => {
    expect(pos(bolts({ rot: '360' }))).toEqual(pos(bolts({})));
    expect(pos(bolts({})).length).toBeGreaterThan(1);
  });
  it('WIRE2-13 מערך חופשי נבנה בפרט: פעולת החורים תקינה (בלי שגיאה בפעולה עצמה) והמערך מחליף את הרשת', () => {
    const r = bolts({ free: '0,0; 40,0' });
    expect(r.errors.H1).toBeUndefined();
    expect(r.conn.bolts.length).toBeLessThanOrEqual(2); // לכל היותר שתי נקודות — לא 9 של הרשת
    expect(Object.keys(bolts({ free: '5,5; 5,5' }).errors)).toContain('H1'); // כפילות ⇒ שגיאה בפעולה
  });
});
