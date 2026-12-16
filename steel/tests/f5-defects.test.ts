/**
 * F5 — ליקויי 1.117.0. כל ליקוי: בדיקה שנכשלת לפני התיקון ועוברת אחריו.
 * F5-01 גיליון פרט מותאם לפי פרמטרים בלבד · F5-02 קונטור AK ב-NC1 של פלטה · F5-03 אישור מהדורה עם CLASH · F5-08 חסימת NC1 כשגאומטריה אינה נתמכת.
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { detailPresets } from '../src/geometry/detail';
import { approveRevision, assignDetail, numberParts, setCleat, setMemberProps, setPurlinSide } from '../src/commands/commands';
import { computeFabrication } from '../src/fab/marks';
import { drawingCatalog } from '../src/drawing/views';
import { nc1Unsupported, partToNc1 } from '../src/fab/dstv';
import type { CustomDetail, Project } from '../src/model/types';

const chamProj = (): { p: Project; keys: string[] } => {
  const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4' };
  const p0 = newProject('f5', b), d0 = generate(p0);
  const dt = structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate-cham')!) as CustomDetail;
  const keys = d0.members.filter((m) => m.id.startsWith('KB.')).flatMap((m) => [`${m.id}|start`, `${m.id}|end`]);
  p0.customDetails = [...(p0.customDetails ?? []), dt];
  return { p: numberParts().run(assignDetail(keys, dt).run(p0)), keys };
};

describe('F5-01 גיליון פרט מותאם: וריאנט לפי גאומטריה ולא רק פרמטרים', () => {
  it('אלכסון בחתך אחר ⇒ פלטות שונות ⇒ גיליון/וריאנט נפרד', () => {
    const { p } = chamProj();
    const count = (q: Project) => { const d = generate(q); return drawingCatalog(q, d, computeFabrication(q, d)).filter((x) => x.id.startsWith('D-CONN-cd-')).length; };
    const base = count(p);
    const kb = generate(p).members.filter((m) => m.id.startsWith('KB.')).map((m) => m.id);
    const q = setMemberProps([kb[0]!], { profile: 'RHS100x100x5' }).run(p);
    const dq = generate(q);
    const sizes = new Set(dq.members.filter((m) => m.kind === 'plate' && m.id.includes('CD.')).map((m) => `${m.profile}:${m.contour?.length ?? 0}`));
    expect(sizes.size, 'הפלטות בפועל שונות').toBeGreaterThan(1);
    expect(count(q), 'מספר גיליונות הפרט גדל כשהגאומטריה שונה').toBeGreaterThan(base);
  });
});

describe('F5-02 NC1 של פלטה כולל קונטור AK (קיטומי פינה)', () => {
  it('פלטה עם קונטור של 8 קודקודים ⇒ בלוק AK עם 8 פינות + סגירה, והחורים בתוך הקונטור', () => {
    const { p } = chamProj();
    const d = generate(p), fab = computeFabrication(p, d);
    const m = d.members.find((x) => x.kind === 'plate' && x.contour?.length === 8)!;
    const part = fab.parts.find((x) => x.memberId === m.id)!;
    const L = partToNc1(part, p, d, 1).split('\r\n');
    const ak = L.indexOf('AK');
    expect(ak, 'בלוק AK').toBeGreaterThan(0);
    const rows = [];
    for (let i = ak + 1; /^\s/.test(L[i] ?? ''); i++) rows.push(L[i]!.trim().split(/\s+/).map(Number));
    expect(rows.length).toBe(9);
    expect(rows[0]!.slice(1, 3)).toEqual(rows[8]!.slice(1, 3));
    const xs = rows.map((r) => r[1]!), ys = rows.map((r) => r[2]!);
    expect(Math.min(...xs)).toBeCloseTo(0, 1); expect(Math.min(...ys)).toBeCloseTo(0, 1);
    // כל החורים בתוך תיבת הקונטור
    const bo = L.slice(L.indexOf('BO') + 1, L.indexOf('EN')).map((x) => x.trim().split(/\s+/).map((v, i) => (i ? Number(v) : v)));
    expect(bo.length).toBe(4);
    for (const h of bo) { expect(h[1] as number).toBeGreaterThan(Math.min(...xs)); expect(h[1] as number).toBeLessThan(Math.max(...xs)); expect(h[2] as number).toBeGreaterThan(Math.min(...ys)); expect(h[2] as number).toBeLessThan(Math.max(...ys)); }
  });
});

describe('F5-03 אישור מהדורה נחסם כשיש CLASH', () => {
  const clashed = () => setCleat('left', { height: 200 }).run(setPurlinSide('left', { profile: 'Z200x70x20x2.5' }).run(newProject('f5', defaultBuilding())));
  it('CLASH בשגיאה ⇒ approveRevision נכשל בהודעה בעברית; בלי CLASH ⇒ מאושר', () => {
    const p = clashed();
    expect(generate(p).issues.some((i) => i.code === 'CLASH' && i.severity === 'error')).toBe(true);
    expect(() => approveRevision('x').run(p)).toThrow(/התנגשו/);
    const ok = approveRevision('x').run(newProject('f5', defaultBuilding()));
    expect(ok.revision.locked).toBe(true);
  });
});

describe('F5-08 ייצוא NC1 נחסם כשגאומטריה נדרשת אינה נתמכת', () => {
  it('חור אובלי בפלטה (נפלט עגול) ⇒ nc1Unsupported מחזיר הודעה עם הסימון', () => {
    const { p } = chamProj();
    const d = generate(p), fab = computeFabrication(p, d);
    expect(nc1Unsupported(p, d, fab)).toEqual([]);
    const pl = fab.parts.find((x) => x.kind === 'plate' && x.holes.length)!;
    const fab2 = { ...fab, parts: fab.parts.map((x) => (x === pl ? { ...x, holes: x.holes.map((h, i) => (i ? h : { ...h, slot: h.d + 20 })) } : x)) };
    const msgs = nc1Unsupported(p, d, fab2);
    expect(msgs.length).toBe(1);
    expect(msgs[0]).toContain(pl.mark);
    expect(msgs[0]).toMatch(/אובלי/);
  });
});
