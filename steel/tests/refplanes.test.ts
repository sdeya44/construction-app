import { describe, expect, it } from 'vitest';
import { newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { assignDetail } from '../src/commands/commands';
import { buildDetail, findSite, needsHost, blankDetail, parseSiteKey } from '../src/geometry/detail';
import { exportTemplates, detailsFromTemplates } from '../src/connector/appBridge';
import { len, sub } from '../src/core/vec';
import type { CustomDetail, DetailOp, DetailPlane } from '../src/model/types';

/** מישורי עזר (1.144): מישור מקביל לפנים קיימות בהיסט פרמטרי; פעולות מתייחסות אליו ב-ref.on */
const p0 = newProject(), d0 = generate(p0);
const KEY = 'F1.COL.L|end';
const site = () => { const { id, end } = parseSiteKey(KEY); return findSite(d0.members, d0.members.find((m) => m.id === id)!, end)!; };
const plate = (id: string, on: string, face = ''): DetailOp => ({ k: 'plate', id, ref: { on, face, along: '0', across: '0' }, mode: 'flat', spin: '0', off: '0', shape: 'rect', w: '100', h: '100', t: '10', ch: '0', corners: [false, false, false, false] } as DetailOp);
const det = (ops: DetailOp[], planes?: DetailPlane[], vars: CustomDetail['vars'] = []): CustomDetail => ({ id: 'rp-test', name: 'בדיקת מישורים', vars, ops, ...(planes ? { planes } : {}) });
const centerOf = (d: CustomDetail, id: string, ov?: Record<string, number>) => { const r = buildDetail(site(), d, { overrides: ov }); const m = r.members.find((x) => x.id.endsWith(`.${id}`)); return { r, c: m ? { x: (m.start.x + m.end.x) / 2, y: (m.start.y + m.end.y) / 2, z: (m.start.z + m.end.z) / 2 } : null }; };
const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => len(sub(a as never, b as never));

describe('RP — מישורי עזר', () => {
  it('RP-01: פלטה על מישור עזר (host, היסט 25) יושבת 25 מ"מ מהפלטה שעל פני המארח, ולא משנה את שאר הפרט', () => {
    const base = centerOf(det([plate('P1', 'host')]), 'P1');
    const withPl = centerOf(det([plate('P1', 'RP1', 'z+')], [{ id: 'RP1', on: 'host', face: '', off: '25' }]), 'P1');
    expect(base.c).not.toBeNull(); expect(withPl.c).not.toBeNull();
    expect(dist(base.c!, withPl.c!)).toBeCloseTo(25, 3);
    expect(withPl.r.issues.filter((i) => i.code.startsWith('CD_'))).toEqual([]); // CLASH גיאומטרי (חדירה לעמוד) הוא דיווח לגיטימי של המנוע, לא תקלת מישור
  });
  it('RP-02: ההיסט הוא משתנה פרמטרי (`RP1.off`) — מגיב ל-override ונגיש לנוסחאות', () => {
    const d = det([plate('P1', 'RP1', 'z+')], [{ id: 'RP1', on: 'host', face: '', off: 'g' }], [{ name: 'g', expr: '40' }]);
    const a = centerOf(d, 'P1'), b = centerOf(d, 'P1', { g: 70 });
    expect(dist(a.c!, b.c!)).toBeCloseTo(30, 3);
    expect(a.r.values['RP1.off']).toBe(40); expect(b.r.values['RP1.off']).toBe(70);
  });
  it('RP-03: שרשרת — מישור על מישור: ההיסטים מצטברים; z- הופך כיוון', () => {
    const pls: DetailPlane[] = [{ id: 'RP1', on: 'host', face: '', off: '25' }, { id: 'RP2', on: 'RP1', face: 'z+', off: '10' }];
    const base = centerOf(det([plate('P1', 'host')]), 'P1').c!;
    expect(dist(base, centerOf(det([plate('P1', 'RP2', 'z+')], pls), 'P1').c!)).toBeCloseTo(35, 3);
    const up = centerOf(det([plate('P1', 'RP1', 'z+')], pls), 'P1').c!, dn = centerOf(det([plate('P1', 'RP1', 'z-')], pls), 'P1').c!;
    expect(dist(up, dn)).toBeGreaterThan(0.5);
  });
  it('RP-04: מישור על פלטה שנבנתה קודם — נבנה מעל הפלטה (עובי 10 + היסט 5)', () => {
    const d = det([plate('P1', 'host'), plate('P2', 'RP1', 'z+')], [{ id: 'RP1', on: 'P1', face: 'z+', off: '5' }]);
    const p1 = centerOf(d, 'P1').c!, p2 = centerOf(d, 'P2').c!;
    expect(dist(p1, p2)).toBeCloseTo(10 / 2 + 5 + 10 / 2, 3);
  });
  it('RP-05: שגיאות מוצגות בגלוי (CD_EXPR) — מצביע לא קיים, מעגל, מזהה כפול/מתנגש; אין בנייה שקטה', () => {
    const errs = (pls: DetailPlane[], ops = [plate('P1', 'RP1', 'z+')]) => buildDetail(site(), det(ops, pls), {}).issues.filter((i) => i.code === 'CD_EXPR').map((i) => i.message).join(' | ');
    expect(errs([{ id: 'RP1', on: 'NOPE', face: '', off: '0' }])).toContain('RP1');
    expect(errs([{ id: 'RP1', on: 'RP2', face: 'z+', off: '0' }, { id: 'RP2', on: 'RP1', face: 'z+', off: '0' }])).toContain('מעגל');
    expect(errs([{ id: 'RP1', on: 'host', face: '', off: '0' }, { id: 'RP1', on: 'main', face: 'a+', off: '0' }])).toContain('ייחודי');
    expect(errs([{ id: 'P2', on: 'host', face: '', off: '0' }], [plate('P2', 'host')])).toContain('ייחודי');
    expect(errs([{ id: 'RP1', on: 'host', face: '', off: '1+' }])).toContain('RP1.off');
  });
  it('RP-06: needsHost — פלטה על מישור שמעוגן במארח נחשבת כנשענת על המארח', () => {
    const w: DetailOp = { k: 'weld', id: 'W1', part: 'P1', a: '4' } as never;
    expect(needsHost(det([plate('P1', 'RP1', 'z+'), w], [{ id: 'RP1', on: 'host', face: '', off: '0' }]))).toBe(true);
    expect(needsHost(det([plate('P1', 'RP1', 'z+'), w], [{ id: 'RP1', on: 'main', face: 'end', off: '0' }]))).toBe(false);
  });
  it('RP-07: תאימות לאחור — פרט בלי planes זהה בייט-לבייט לפרט עם planes ריק', () => {
    const a = buildDetail(site(), det([plate('P1', 'host')]), {}), b = buildDetail(site(), det([plate('P1', 'host')], []), {});
    expect(JSON.stringify(b.members)).toBe(JSON.stringify(a.members));
  });
  it('RP-08: החלה בפרויקט — החיבור המותאם נוצר, 192 חיבורים, ללא שגיאות; ייצוא/ייבוא ספרייה שומר planes', () => {
    const d = det([plate('P1', 'RP1', 'z+')], [{ id: 'RP1', on: 'host', face: '', off: '25' }]);
    const g = generate(assignDetail([KEY], d).run(p0));
    expect(g.connections.length).toBe(192); expect(g.issues.filter((i) => i.severity === 'error' && i.code === 'CD_EXPR')).toEqual([]);
    const back = detailsFromTemplates(JSON.parse(exportTemplates([d])))!;
    expect(back[0]!.planes).toEqual(d.planes);
  });
  it('RP-09: blankDetail לא מוסיף planes (פרט חדש כמו קודם)', () => { expect(blankDetail().planes).toBeUndefined(); });
});
