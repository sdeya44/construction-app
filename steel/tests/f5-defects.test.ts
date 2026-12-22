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

// ───────── F5-04..07: חתימות סימון (חלקים ומכלולים) ─────────
import { localFrame } from '../src/geometry/frame';
import { memberSolid } from '../src/geometry/solid';
import { dot, sub as vsub } from '../src/core/vec';
import type { DerivedModel } from '../src/model/types';

const geoNoSplice = () => { const p = newProject('f5', defaultBuilding()); p.settings.autoSplice = false; return p; };
const withParts = (d: DerivedModel, f: (x: DerivedModel['parts'][number]) => DerivedModel['parts'][number]): DerivedModel => ({ ...d, parts: d.parts.map(f) });

describe('F5-05 עיגול חתימה: הבדל של 0.2 מ"מ אינו נבלע בסימון זהה', () => {
  it('שני עמודים זהים, אחד ארוך ב-0.2 מ"מ ⇒ סימונים שונים', () => {
    const p = geoNoSplice(), d = generate(p);
    const base = computeFabrication(p, d);
    expect(base.byPart.get('F2.COL.L.P1')!.mark).toBe(base.byPart.get('F3.COL.L.P1')!.mark);
    const f = computeFabrication(p, withParts(d, (x) => (x.id === 'F3.COL.L.P1' ? { ...x, length: x.length + 0.2 } : x)));
    expect(f.byPart.get('F2.COL.L.P1')!.mark).not.toBe(f.byPart.get('F3.COL.L.P1')!.mark);
  });
});

describe('F5-07 חור באגף עליון ≠ חור באגף תחתון', () => {
  it('פטה C עם חורי אגף מוזזים לאגף הנגדי ⇒ חתימת החלק שונה', () => {
    const p = geoNoSplice(), d = generate(p);
    const id = 'PL.L.04', m = d.byId.get(id)!, fr = localFrame(m);
    const part0 = computeFabrication(p, d).parts.find((x) => x.memberId === id)!;
    expect(part0.holes.some((h) => h.face === 'flange')).toBe(true);
    const vs = [...memberSolid(m).startRing, ...memberSolid(m).endRing].map((q) => dot(vsub(q, m.start), fr.v)), vmid = (Math.min(...vs) + Math.max(...vs)) / 2;
    // שיקוף סביב אמצע החתך (ציר הפטה על שפת האגף התחתון: v∈[0,200]) — החור עובר מהאגף התחתון לעליון
    const mirror = (pt: { x: number; y: number; z: number }) => { const k = 2 * (dot(vsub(pt, m.start), fr.v) - vmid); return { x: pt.x - fr.v.x * k, y: pt.y - fr.v.y * k, z: pt.z - fr.v.z * k }; };
    const d2: DerivedModel = { ...d, connections: d.connections.map((c) => ({ ...c, bolts: c.bolts.map((b) => (b.holesIn.includes(id) && Math.abs(dot(b.axis, fr.v)) > Math.abs(dot(b.axis, fr.u)) ? { ...b, p: mirror(b.p) } : b)), ...(c.holes ? { holes: c.holes.map((h) => (h.memberId === id && Math.abs(dot(h.axis, fr.v)) > Math.abs(dot(h.axis, fr.u)) ? { ...h, p: mirror(h.p) } : h)) } : {}) })) };
    const part1 = computeFabrication(p, d2).parts.find((x) => x.memberId === id)!;
    expect(part1.holes.length).toBe(part0.holes.length);
    expect(part1.signature).not.toBe(part0.signature);
  });
});

describe('F5-06 חתימת מכלול: מיקום יחסי, כיוון וריתוכים', () => {
  it('עמוד שמאלי וימני (פלטה מוטה בכיוון הפוך) ⇒ סימוני מכלול שונים', () => {
    const f = computeFabrication(geoNoSplice(), generate(geoNoSplice()));
    const asm = (pid: string) => f.assemblies.find((a) => a.parts.includes(pid))!;
    expect(asm('F2.COL.L.P1').mark).not.toBe(asm('F2.COL.R.P1').mark);
  });
  it('שינוי אורך ריתוך מסגריה בלבד ⇒ חתימת המכלול משתנה', () => {
    const p = geoNoSplice(), d = generate(p);
    const sigs = (dd: DerivedModel) => computeFabrication(p, dd).assemblies.map((a) => a.signature).sort().join('\n');
    const ci = d.connections.findIndex((c) => c.welds.some((w) => w.location === 'shop'));
    const d2: DerivedModel = { ...d, connections: d.connections.map((c, i) => (i === ci ? { ...c, welds: c.welds.map((w, j) => (j === 0 && w.location === 'shop' ? { ...w, length: w.length + 50 } : w)) } : c)) };
    expect(sigs(d2)).not.toBe(sigs(d));
  });
});

describe('F5-05/06/07 מיגרציית רישום: סימון קיים נשמר כשהחתימה לא התפצלה', () => {
  it('רישום בפורמט ישן ⇒ אותם סימונים (זמניים עד מספור חוזר) לכל קבוצה שלא התפצלה', () => {
    const p = geoNoSplice(), d = generate(p);
    const f0 = computeFabrication(p, d);
    const legacy = [...new Set(f0.parts.map((x) => x.legacySignature!))];
    const reg = structuredClone(p.marks);
    legacy.forEach((s, i) => { reg.parts[s] = `Z${i + 1}`; });
    const f1 = computeFabrication({ ...p, marks: reg }, d);
    const newOf = new Map<string, Set<string>>();
    for (const x of f0.parts) { if (!newOf.has(x.legacySignature!)) newOf.set(x.legacySignature!, new Set()); newOf.get(x.legacySignature!)!.add(x.signature); }
    let kept = 0;
    for (const x of f1.parts) if (newOf.get(x.legacySignature!)!.size === 1) { expect(x.mark).toBe(`Z${legacy.indexOf(x.legacySignature!) + 1}`); kept++; }
    expect(kept).toBeGreaterThan(0);
  });
});

describe('F5-04 איחוד סימונים בסבולת: הסטייה מתועדת ומוגבלת', () => {
  it('markTol=2, עמוד ארוך ב-1.0 ⇒ מאוחד עם maxDelta=1; markTol=0.5 ⇒ לא מאוחד', () => {
    const p = geoNoSplice(), d = generate(p);
    const d2 = withParts(d, (x) => (x.id === 'F3.COL.L.P1' ? { ...x, length: x.length + 1 } : x));
    p.settings.markTol = 2;
    const f = computeFabrication(p, d2);
    expect(f.unified!.length).toBeGreaterThan(0);
    expect(f.unified!.every((u) => u.maxDelta !== undefined && u.maxDelta <= 2)).toBe(true);
    expect(Math.max(...f.unified!.map((u) => u.maxDelta!))).toBeCloseTo(1, 1);
    expect(f.byPart.get('F3.COL.L.P1')!.mark).toBe(f.byPart.get('F2.COL.L.P1')!.mark);
    p.settings.markTol = 0.5;
    expect(computeFabrication(p, d2).unified ?? []).toEqual([]);
  });
});
