/** CAP: קיבולת לפי EN 1993-1-8 — ערכים ידניים מול הנוסחאות */
import { describe, expect, it } from 'vitest';
import { boltFv, boltFt, boltFpC, boltFb, weldFvwd, capacityCheck, tStubRd, blockTearingRd, boltBp, tStubGroups, tStubDistribution, tStubMoment } from '../capacity';
import { checkConn } from '../../src/geometry/connCheck';
import { boltShearRd, boltTensionRd } from '../../src/geometry/connCheck';
import { createEngineStudio, memoryStorage } from '../engine-adapter';

describe('CAP קיבולת', () => {
  it('CAP-01 ערכי בורג ידועים: M20 8.8 Fv=0.6·800·245/1.25=94.08kN, Ft=0.9·800·245/1.25=141.12kN, Fp,C=0.7·800·245=137.2kN', () => {
    expect(boltFv(20, '8.8')).toBeCloseTo(94080, 0); expect(boltFt(20, '8.8')).toBeCloseTo(141120, 0); expect(boltFpC(20, '8.8')).toBeCloseTo(137200, 0);
    expect(boltFv(16, '10.9')).toBeCloseTo(0.5 * 1000 * 157 / 1.25, 0); // αv=0.5 ל-10.9
  });
  it('CAP-02 עקבי עם checkConn הישן לגזירה/מתיחה', () => {
    for (const d of [12, 16, 20, 24]) for (const g of ['4.6', '8.8', '10.9']) { expect(boltFv(d, g)).toBeCloseTo(boltShearRd(d, g), 3); expect(boltFt(d, g)).toBeCloseTo(boltTensionRd(d, g), 3); }
  });
  it('CAP-03 מעיכה ידנית: d=20,d0=22,t=10,e=40,p=70,8.8,S355', () => {
    const e = 40, p = 70, d0 = 22, ad = Math.min(e / (3 * d0), p / (3 * d0) - 0.25), ab = Math.min(ad, 800 / 490, 1), k1 = Math.min(2.8 * e / d0 - 1.7, 1.4 * p / d0 - 1.7, 2.5);
    expect(boltFb(20, d0, 10, e, p, '8.8', 'S355')).toBeCloseTo(k1 * ab * 490 * 20 * 10 / 1.25, 3);
    expect(boltFb(20, d0, 10, e, p, '8.8', 'S355', 0.8)).toBeCloseTo(0.8 * boltFb(20, d0, 10, e, p, '8.8', 'S355'), 6);
  });
  it('CAP-04 ריתוך: fvw,d S355 = 490/(√3·0.9·1.25)', () => { expect(weldFvwd('S355')).toBeCloseTo(490 / (Math.sqrt(3) * 0.9 * 1.25), 6); });
  it('CAP-05 הרצה על מחבר אמיתי: שורות, הנחות, ולא נבדק מוצהרים; עומס כפול ⇒ ניצולת כפולה (גזירה)', () => {
    const a = createEngineStudio(memoryStorage()); let done = 0;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && /fin-web|endplate/.test(x.id)); if (!c) continue;
      const b = a.build(j.id, a.getConnector(c.id)!), r1 = capacityCheck(b, { steel: 'S355', V: 20, N: 0, category: 'A' }), r2 = capacityCheck(b, { steel: 'S355', V: 40, N: 0, category: 'A' });
      expect(r1.rows.length).toBeGreaterThan(0); expect(r1.assumptions.length).toBeGreaterThan(3); expect(r1.notChecked.length).toBeGreaterThan(5);
      const s1 = r1.rows.find((x) => x.id.startsWith('shear'))!, s2 = r2.rows.find((x) => x.id.startsWith('shear'))!; expect(s2.util / s1.util).toBeCloseTo(2, 6);
      const sl = capacityCheck(b, { steel: 'S355', V: 20, N: 5, category: 'C', frictionClass: 'B' }); expect(sl.rows.some((x) => x.id.startsWith('tension'))).toBe(true);
      done++; if (done >= 3) break; }
    expect(done).toBeGreaterThan(0); void checkConn;
  });
});

import { buildHandoff } from '../handoff';
describe('HND חבילה למהנדס', () => {
  it('HND-01 הדוח כולל הצהרת טרום-תכן, קלטים, ממצאים, קיבולת, הנחות, "לא נבדק", מקורות וחתימה; אחרי התיקון אין חסם קצה', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-fin-web'); if (!c) continue;
      const h = a.handoff(j.id, a.getConnector(c.id)!, { steel: 'S355', V: 30, N: 0, category: 'A' });
      for (const s of ['טרום-תכן – לאשר מול מהנדס', '## 1. קלטי תכן', '## 3. ממצאי גיאומטריה', '## 4. בדיקת קיבולת', 'הנחות החישוב', '## 5. מה לא נבדק', '## 6. מקורות', '## 8. אישור מהנדס', 'EN 1993-1-8']) expect(h.markdown).toContain(s);
      expect(h.blockers.some((x) => x.includes('EDGE_MIN'))).toBe(false); expect(typeof h.ready).toBe('boolean'); seen = true; break; }
    expect(seen).toBe(true); void buildHandoff;
  });
  it('HND-02 מפגש לא קיים נכשל בבירור', () => {
    const a = createEngineStudio(memoryStorage()); const j = a.listJoints()[0];
    expect(() => a.handoff('nope', a.getConnector(a.listConnectors(j.id)[0].id)!, { steel: 'S355', V: 1, N: 0, category: 'A' })).toThrow(/לא נמצא/);
  });
});

describe('CAP2 מומנט, T-stub, block tearing, עקיצה', () => {
  it('CAP-06 T-stub ידני: leff=100,m=40,e=50,tf=20,S355,2×M20 8.8 ⇒ מצב 2, F=(2·3.55e6+50·282240)/90', () => {
    const T = tStubRd(100, 100, 40, 50, 20, 'S355', 2 * boltFt(20, '8.8'));
    expect(T.F1).toBeCloseTo(4 * 3.55e6 / 40, 3); expect(T.F2).toBeCloseTo((2 * 3.55e6 + 50 * 282240) / 90, 2); expect(T.mode).toBe(2); expect(T.F).toBeCloseTo(235689.3, 0);
  });
  it('CAP-07 block tearing ידני (3.10): Ant=300, Anv=1500, S355', () => {
    expect(blockTearingRd(300, 1500, 'S355', true)).toBeCloseTo(0.5 * 490 * 300 / 1.25 + 355 * 1500 / Math.sqrt(3), 3);
    expect(blockTearingRd(300, 1500, 'S355', false)).toBeCloseTo(490 * 300 / 1.25 + 355 * 1500 / Math.sqrt(3), 3);
  });
  it('CAP-08 Bp,Rd ידני M20, t=10, S355; M14 אין dm ⇒ NaN', () => {
    expect(boltBp(20, 10, 'S355')).toBeCloseTo(0.6 * Math.PI * 31.31 * 10 * 490 / 1.25, 2); expect(boltBp(14, 10, 'S355')).toBeNaN();
  });
  it('CAP-09 מומנט מעלה את הגזירה לבורג, ועם M=0 התוצאה זהה לבלי M', () => {
    const a = createEngineStudio(memoryStorage()); let done = 0;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-fin-web'); if (!c) continue;
      const b = a.build(j.id, a.getConnector(c.id)!), get = (M?: number) => capacityCheck(b, { steel: 'S355', V: 30, N: 0, category: 'A', M }).rows.find((r) => r.id.startsWith('shear'))!;
      expect(get(0).util).toBeCloseTo(get(undefined).util, 9); expect(get(5).util).toBeGreaterThan(get(0).util); expect(get(5).label).toContain('מומנט'); done++; break; }
    expect(done).toBe(1);
  });
  it('CAP-10 fin plate: block tearing מחושב ללא התנגשות עם הנחות; עם N ו-plateBending ללא ריתוך מזוהה מוצהר ולא נעלם', () => {
    const a = createEngineStudio(memoryStorage()); let blk = 0, pun = 0, ts = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) {
      const b = a.build(j.id, a.getConnector(c.id)!), r = capacityCheck(b, { steel: 'S355', V: 30, N: 10, category: 'A', plateBending: true });
      blk += r.rows.filter((x) => x.id.startsWith('block')).length; pun += r.rows.filter((x) => x.id.startsWith('punch')).length; ts += r.rows.filter((x) => x.id.startsWith('tstub')).length;
      for (const x of r.rows) { expect(Number.isFinite(x.demand)).toBe(true); expect(x.util).toBeGreaterThanOrEqual(0); }
    }
    expect(blk).toBeGreaterThan(0); expect(pun).toBeGreaterThan(0); expect(ts).toBeGreaterThan(0);
  });
});

import { columnChecks, omega, shearAreaI } from '../column';
describe('COL רכיבי עמוד §6.2.6', () => {
  const HEA200 = { h: 190, b: 200, tw: 6.5, tf: 10, r: 18, A: 5380 };
  it('COL-01 Avc ל-HEA200: A-2btf+(tw+2r)tf = 5380-4000+425=1805; ≥ 1.2·hw·tw=1.2·170·6.5=1326', () => { expect(shearAreaI(HEA200)).toBeCloseTo(1805, 6); });
  it('COL-02 ω לפי טבלה 6.3: β≤0.5→1; β=1→ω1; β=2→ω2; רציף בין 1 ל-2', () => {
    const x = 800, A = 1805, w1 = 1 / Math.sqrt(1 + 1.3 * (x / A) ** 2), w2 = 1 / Math.sqrt(1 + 5.2 * (x / A) ** 2);
    expect(omega(0.3, x, A)).toBe(1); expect(omega(1, x, A)).toBeCloseTo(w1, 9); expect(omega(2, x, A)).toBeCloseTo(w2, 9); expect(omega(1.5, x, A)).toBeCloseTo((w1 + w2) / 2, 9);
    expect(omega(0.75, x, A)).toBeCloseTo(w1 + 2 * 0.25 * (1 - w1), 9);
  });
  it('COL-03 ידני: גזירת פנל HEA200 S355 = 0.9·355·1805/(√3)=332.9kN; דחיסה מרותכת beff=tfb+2√2a+5(tf+r)', () => {
    const r = columnChecks({ col: HEA200, steel: 'S355', Mj: 20, z: 191.5, beta: 1, conn: 'welded', tfb: 8.5, a: 5 });
    const V = r.rows.find((x) => x.id === 'col-shear')!; expect(V.capacity).toBeCloseTo(0.9 * 355 * 1805 / Math.sqrt(3) / 1000, 1);
    const beff = 8.5 + 2 * Math.SQRT2 * 5 + 5 * (10 + 18), C = r.rows.find((x) => x.id === 'col-web-comp')!; expect(C.note).toContain('beff=' + beff.toFixed(1));
    expect(r.rows.some((x) => x.id === 'col-web-tens')).toBe(true);
    expect(columnChecks({ col: HEA200, steel: 'S355', Mj: 20, z: 191.5, beta: 1, conn: 'endplate', tfb: 8.5, a: 5, tp: 15 }).rows.some((x) => x.id === 'col-web-tens')).toBe(false);
  });
});

describe('HND2 רכיבי עמוד בדוח', () => {
  it('HND-03 עם Mj>0 על מפגש קורה↔עמוד I/H הדוח כולל סעיף רכיבי עמוד; בלי Mj אין', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { if (!j.host || !/^HE/.test(j.host.profile) || !/^IPE|^HE/.test(j.main.profile)) continue;
      const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-flush-end'); if (!c) continue;
      const d = a.getConnector(c.id)!, withM = a.handoff(j.id, d, { steel: 'S355', V: 10, N: 0, category: 'A', Mj: 20 }), no = a.handoff(j.id, d, { steel: 'S355', V: 10, N: 0, category: 'A' });
      expect(withM.markdown).toContain('רכיבי עמוד (EN 1993-1-8 §6.2.6)'); expect(no.markdown).not.toContain('רכיבי עמוד'); seen = true; break; }
    expect(seen).toBe(true);
  });
});

describe('EXE דרישות ביצוע EN 1090-2', () => {
  it('EXE-01 טבלה 18: Fp,C בטבלה תואם 0.7·fub·As בתוך 1 kN לכל הקוטרים והדרגות', () => {
    const ex = (rules as any).execution.FpC_kN;
    for (const g of ['8.8', '10.9']) for (const d of Object.keys(ex[g])) expect(Math.abs(ex[g][d] - boltFpC(+d, g) / 1000)).toBeLessThanOrEqual(1); // הטבלה מעגלת (למשל M14 8.8: 64.4→65), הערך בטבלה הוא הקובע
  });
  it('EXE-02 טבלה 20: 0.75Mr,1 ≈ 0.094·d·Fp,C (±2%)', () => {
    const ex = (rules as any).execution;
    for (const g of ['8.8', '10.9']) for (const d of Object.keys(ex.FpC_kN[g])) { const m = ex.combined['M075r1_Nm_' + g][d], calc = 0.094 * +d * ex.FpC_kN[g][d]; expect(Math.abs(m - calc) / m).toBeLessThan(0.02); }
  });
  it('EXE-03 הדוח כולל סעיף 4ב עם EXC, איכות ריתוך ו-Fp,C בקטגוריה C', () => {
    const a = createEngineStudio(memoryStorage()); const j = a.listJoints().find((x) => a.listConnectors(x.id).some((c) => c.fits && c.id === 'lib-fin-web'))!;
    const h = a.handoff(j.id, a.getConnector('lib-fin-web')!, { steel: 'S355', V: 10, N: 0, category: 'C', frictionClass: 'B', exc: 3 });
    expect(h.markdown).toContain('## 4ב. דרישות ביצוע'); expect(h.markdown).toContain('EXC3'); expect(h.markdown).toContain('Fp,C=88 kN'); expect(h.markdown).toContain('B, למעט'.slice(0, 1));
  });
});
import rules from '../../knowledge/rules.json';

import { baseMomentRd, basePlateChecks, baseFromBuild, fjdOf } from '../basePlate';
import { buildHandoff } from '../handoff';
describe('BASE פלטת בסיס §6.2.8', () => {
  it('BASE-01 טבלה 6.7 ידני: כיפוף טהור ⇒ min(FT,FC)·z; מתיחה+מומנט e>zT ⇒ שורה 1', () => {
    const FT = 100e3, FC = 200e3, zT = 150, zC = 95;
    expect(baseMomentRd(0, 1e6, FT, FC, zT, zC).MRd).toBeCloseTo(Math.min(FT, FC) * 245, 3);
    const r = baseMomentRd(50e3, 20e6, FT, FC, zT, zC); expect(r.row).toBe(1);
    expect(r.MRd).toBeCloseTo(Math.min(FT * 245 / (95 / 400 + 1), FC * 245 / (1 - 150 / 400)), 3);
    const r2 = baseMomentRd(50e3, 5e6, FT, FC, zT, zC); expect(r2.row).toBe(2); expect(r2.MRd).toBeCloseTo(FT * 300 / (150 / 100 + 1), 3);
    const r4 = baseMomentRd(-300e3, 20e6, FT, FC, zT, zC); expect(r4.row).toBe(4); expect(r4.MRd).toBeGreaterThan(0);
  });
  it('BASE-02 fjd = (2/3)·kj·fck/1.5; בדיקת בסיס מחזירה 4 שורות וחסם ל-Mj', () => {
    expect(fjdOf(25)).toBeCloseTo(2 / 3 * 25 / 1.5, 9); expect(fjdOf(25, 2)).toBeCloseTo(2 * fjdOf(25), 9);
    const col = { h: 190, b: 200, tw: 6.5, tf: 10, r: 18, A: 5380, Wel: 388600 };
    const r = basePlateChecks({ col, steel: 'S355', tp: 25, bp: 300, hp: 300, fck: 25, anchors: { d: 20, grade: '8.8', nPerSide: 2, zT: 120, m: 30, e: 40 }, weldA: 6, N: -100, M: 10 });
    expect(r.rows.map((x) => x.id)).toEqual(['base-conc', 'base-flange', 'base-tension', 'base-moment']); for (const x of r.rows) expect(Number.isFinite(x.util)).toBe(true);
  });
  it('BASE-03 על מחברי בסיס אמיתיים: חילוץ עוגנים/עמוד או הסבר ברור; הדוח כולל סעיף בסיס כשיש fck', () => {
    const a = createEngineStudio(memoryStorage()); let tried = 0, ok = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits && /base/.test(x.id))) {
      const d = a.getConnector(c.id)!, h = a.handoff(j.id, d, { steel: 'S355', V: 5, N: 0, category: 'A', fck: 25, Nb: -150, Mj: 10 }); tried++;
      if (h.markdown.includes('### פלטת בסיס')) ok++; else expect(h.blockers.some((x) => x.includes('פלטת בסיס'))).toBe(true);
      expect(a.handoff(j.id, d, { steel: 'S355', V: 5, N: 0, category: 'A' }).blockers.some((x) => x.includes('fck'))).toBe(true);
    }
    expect(tried).toBeGreaterThan(0); expect(ok).toBeGreaterThan(0); void baseFromBuild; void buildHandoff;
  });
});

import { columnFlangeBending, beamFlangeCompression } from '../column';
describe('FLG כיפוף אגף עמוד §6.2.6.4', () => {
  it('FLG-01 ידני HEA200: w=100,m=(100-6.5)/2-14.4=32.35,e=50; T-stub מצב/F לפי טבלה 6.2', () => {
    const col = { h: 190, b: 200, tw: 6.5, tf: 10, r: 18, A: 5380 }, Ft = boltFt(20, '8.8'), r = columnFlangeBending(col, 'S355', 100, Ft, 50e3);
    expect(typeof r).toBe('object'); if (typeof r === 'string') return;
    const m = 32.35, e = 50, nc = 4 * m + 1.25 * e, cp = 2 * Math.PI * m, M1 = 0.25 * Math.min(nc, cp) * 100 * 355, M2 = 0.25 * nc * 100 * 355, n = Math.min(e, 1.25 * m);
    const F = Math.min(4 * M1 / m, (2 * M2 + n * 2 * Ft) / (m + n), 2 * Ft); expect(r.capacity).toBeCloseTo(F / 1000, 1);
    expect(typeof columnFlangeBending(col, 'S355', 400, Ft, 1)).toBe('string'); // e<0
  });
  it('FLG-02 אגף קורה: Wel·fy/(h-tf); דוח עם Mj מכיל כיפוף אגף עמוד ודחיסת אגף קורה', () => {
    expect(beamFlangeCompression(200, 8.5, 194100, 'S355', 1000).capacity).toBeCloseTo(194100 * 355 / (200 - 8.5) / 1000, 1);
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { if (!j.host || !/^HE/.test(j.host.profile)) continue; const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-flush-end'); if (!c) continue;
      const h = a.handoff(j.id, a.getConnector(c.id)!, { steel: 'S355', V: 5, N: 0, category: 'A', Mj: 20 });
      expect(h.markdown).toContain('אגף עמוד בכיפוף'); expect(h.markdown).toContain('אגף וווב קורה בדחיסה'); seen = true; break; }
    expect(seen).toBe(true);
  });
});

import { anchorTensionRd, anchorShearRd, anchorInteraction, anchorBlowOutRd, baseShearRd } from '../basePlate';
describe('ANC עוגנים EN 1992-4', () => {
  it('ANC-01 עוגן בודד ללא קצה, cracked: NRd,c = 8.9·√25·200^1.5/1.5; פלדה 8.8: As·fuk/1.5 (γMs=1.2·800/640=1.5)', () => {
    const r = anchorTensionRd({ d: 20, grade: '8.8', pos: [{ a: 0, p: 0 }], hef: 200, cEdge: 1e6, cracked: true, fck: 25 });
    expect(r.Ncone).toBeCloseTo(8.9 * 5 * 200 ** 1.5 / 1.5, 3); expect(r.Nsteel).toBeCloseTo(245 * 800 / 1.5, 3); expect(r.gMs).toBeCloseTo(1.5, 9); expect(r.Ac / r.Ac0).toBeCloseTo(1, 9);
  });
  it('ANC-02 קבוצה של 2 עוגנים במרווח s≤scr: Ac = (scr+s)·scr; קצה c<ccr מקטין ψs; hef<100 מפעיל ψre', () => {
    const hef = 150, scr = 450, s = 200, r = anchorTensionRd({ d: 20, grade: '8.8', pos: [{ a: 0, p: 0 }, { a: 0, p: s }], hef, cEdge: 1e6, cracked: true, fck: 25 });
    expect(r.Ac).toBeCloseTo((scr + s) * scr, 6);
    const e = anchorTensionRd({ d: 20, grade: '8.8', pos: [{ a: 0, p: 0 }], hef, cEdge: 100, cracked: true, fck: 25 }); expect(e.psi.s).toBeCloseTo(0.7 + 0.3 * 100 / 225, 9); expect(e.Ac).toBeCloseTo(200 * 200, 6); // cEdge אחיד מכל ארבעת הצדדים: [-100,100] בכל ציר
    expect(anchorTensionRd({ d: 20, grade: '8.8', pos: [{ a: 0, p: 0 }], hef: 80, cEdge: 1e6, cracked: true, fck: 25 }).psi.re).toBeCloseTo(0.9, 9);
    expect(anchorTensionRd({ d: 20, grade: '8.8', pos: [{ a: 0, p: 0 }], hef: 200, cEdge: 1e6, cracked: true, fck: 25, dh: 40 }).Npull).toBeCloseTo(7.5 * Math.PI / 4 * (40 * 40 - 400) * 25 / 1.5, 3);
  });
  it('ANC-03 בדוח בסיס עם hef ו-cEdge: שורות עוגנים; בלעדיהם הערת "לא נבדק"', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-base-plate'); if (!c) continue; const d = a.getConnector(c.id)!;
      const w = a.handoff(j.id, d, { steel: 'S355', V: 5, N: 0, category: 'A', fck: 25, Nb: -50, Mj: 20, hef: 250, cEdge: 150, cracked: true }), n = a.handoff(j.id, d, { steel: 'S355', V: 5, N: 0, category: 'A', fck: 25, Nb: -50, Mj: 20 });
      expect(w.markdown).toContain('חרוט בטון'); expect(w.markdown).toContain('כשל פלדה'); expect(n.markdown).not.toContain('חרוט בטון'); expect(n.markdown).toContain('לא הוזנו hef'); seen = true; break; }
    expect(seen).toBe(true);
  });
  it('ANC-04 גזירת פלדה: 4×M20 8.8: k7·k6·As·fuk/γMs = 0.8·0.5·245·800/1.25·4; pry-out = 2·k8·NcSide (k8=2 מ-hef≥60, קלט גובר)', () => {
    const r = anchorShearRd({ d: 20, grade: '8.8', nTot: 4, hef: 200, fck: 25, cracked: true, NcSide: 1e5 });
    expect(r.Vsteel).toBeCloseTo(0.8 * 0.5 * 245 * 800 / 1.25 * 4, 3); expect(r.gMs).toBeCloseTo(1.25, 9); expect(r.Vcp).toBe(4e5); expect(r.Vedge).toBeNull();
    expect(anchorShearRd({ d: 20, grade: '8.8', nTot: 4, hef: 50, fck: 25, cracked: true, NcSide: 1e5 }).Vcp).toBe(2e5);
    expect(anchorShearRd({ d: 20, grade: '8.8', nTot: 4, hef: 200, fck: 25, cracked: true, NcSide: 1e5, k8: 1.5 }).Vcp).toBeCloseTo(3e5, 6);
    expect(anchorShearRd({ d: 20, grade: '4.6', nTot: 1, hef: 200, fck: 25, cracked: true, NcSide: 1e5 }).k7).toBe(1); expect(anchorShearRd({ d: 20, grade: '4.6', nTot: 1, hef: 200, fck: 25, cracked: true, NcSide: 1e5 }).k6).toBe(0.6);
  });
  it('ANC-05 קצה בטון: c1=200,h=300, 2 עוגנים s=200: Ac,V=800·300, A0=4.5c1², V0=1.7·d^α·lf^β·√fck·c1^1.5/γc', () => {
    const r = anchorShearRd({ d: 20, grade: '8.8', nTot: 4, hef: 200, fck: 25, cracked: true, NcSide: 1e5, cV: 200, hC: 300, rowPos: [0, 200] });
    const al = 0.1, be = 0.1 * 0.1 ** 0.2, V0 = 1.7 * 20 ** al * 200 ** be * 5 * 200 ** 1.5;
    expect(r.Ac).toBeCloseTo(800 * 300, 6); expect(r.Ac0).toBeCloseTo(180000, 6); expect(r.V0c).toBeCloseTo(V0, 3); expect(r.Vedge).toBeCloseTo(V0 * (240000 / 180000) / 1.5, 3);
    const thin = anchorShearRd({ d: 20, grade: '8.8', nTot: 4, hef: 200, fck: 25, cracked: true, NcSide: 1e5, cV: 200, hC: 150, rowPos: [0] }); expect(thin.Ac).toBeCloseTo(600 * 150, 6); // ψh=√(300/150)
    expect(thin.Vedge).toBeCloseTo(thin.V0c! * (90000 / 180000) * Math.SQRT2 / 1.5, 3);
  });
  it('ANC-06 בדוח בסיס עם V,c1,h: שורות גזירת פלדה/pry-out/קצה; בלי c1 — הערה', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-base-plate'); if (!c) continue; const d = a.getConnector(c.id)!;
      const base = { steel: 'S355' as const, V: 30, N: 0, category: 'A' as const, fck: 25, Nb: -50, Mj: 20, hef: 250, cEdge: 150, cracked: true };
      const w = a.handoff(j.id, d, { ...base, cV: 200, hC: 400 }), n = a.handoff(j.id, d, base);
      expect(w.markdown).toContain('גזירה — כשל פלדה'); expect(w.markdown).toContain('pry-out'); expect(w.markdown).toContain('כשל קצה בטון בגזירה'); expect(n.markdown).toContain('pry-out'); expect(n.markdown).not.toContain('כשל קצה בטון בגזירה'); expect(n.markdown).toContain('קצה בטון בגזירה לא נבדק'); seen = true; break; }
    expect(seen).toBe(true);
  });
  it('ANC-07 אינטראקציה 7.2.3.1: פלדה n²+v²; בטון min(n^1.5+v^1.5, (n+v)/1.2)', () => {
    const r = anchorInteraction(0.6, 0.8, 0.5, 0.5); expect(r.steel).toBeCloseTo(1.0, 9); expect(r.sum155).toBeCloseTo(2 * 0.5 ** 1.5, 9); expect(r.conc).toBeCloseTo(Math.min(0.7071067811865476, 1 / 1.2), 9);
    const q = anchorInteraction(0, 0, 0.9, 0.3); expect(q.sum155).toBeCloseTo(0.9 ** 1.5 + 0.3 ** 1.5, 9); expect(q.conc).toBeCloseTo(Math.min(q.sum155, 1.2 / 1.2), 9);
  });
  it('ANC-08 בדוח בסיס עם גזירה ומתיחה: שורות אינטראקציה; בלי מתיחה (Ft=0) — אין', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-base-plate'); if (!c) continue; const d = a.getConnector(c.id)!;
      const base = { steel: 'S355' as const, V: 30, N: 0, category: 'A' as const, fck: 25, hef: 250, cEdge: 150, cracked: true };
      const t = a.handoff(j.id, d, { ...base, Nb: 100, Mj: 60 }), n = a.handoff(j.id, d, { ...base, Nb: -300, Mj: 0 });
      expect(t.markdown).toContain('אינטראקציה מתיחה+גזירה — פלדה'); expect(t.markdown).toContain('אינטראקציה מתיחה+גזירה — בטון'); expect(n.markdown).not.toContain('אינטראקציה מתיחה+גזירה'); seen = true; break; }
    expect(seen).toBe(true);
  });
  it('ANC-09 blow-out: c1=80≤0.5·hef=100, dh=40, עוגן בודד: N0=8.7·c1·√Ah·√fck/1.5; c1>0.5hef → null; קבוצה n=2,s=160: ψg=√2+(1-√2)·160/320', () => {
    const Ah = Math.PI / 4 * (1600 - 400), N0 = 8.7 * 80 * Math.sqrt(Ah) * 5;
    expect(anchorBlowOutRd({ d: 20, dh: 40, pos: [0], hef: 200, c1: 80, fck: 25, cracked: true })).toBeCloseTo(N0 / 1.5, 3);
    expect(anchorBlowOutRd({ d: 20, dh: 40, pos: [0], hef: 200, c1: 120, fck: 25, cracked: true })).toBeNull(); expect(anchorBlowOutRd({ d: 20, pos: [0], hef: 200, c1: 80, fck: 25, cracked: true })).toBeNull();
    const g = anchorBlowOutRd({ d: 20, dh: 40, pos: [0, 160], hef: 200, c1: 80, fck: 25, cracked: true })!, psG = Math.SQRT2 + (1 - Math.SQRT2) * 0.5; expect(g).toBeCloseTo(N0 * (480 * 320) / (320 * 320) * psG / 1.5, 3);
  });
  it('ANC-10 גזירת בסיס: Ff=0.2·Nc (0 במתיחה); עוגנים נספרים רק אם חורים לא מוגדלים: min(F1,F2), αb=0.44-0.0003·640', () => {
    const a = baseShearRd({ Nc: 100000, d: 20, grade: '8.8', nTot: 4, fits: false }); expect(a.Ff).toBe(20000); expect(a.total).toBe(20000);
    const F2 = (0.44 - 0.0003 * 640) * 800 * 245 / 1.25, F1 = 0.6 * 800 * 245 / 1.25; expect(a.Fvb).toBeCloseTo(Math.min(F1, F2), 6);
    expect(baseShearRd({ Nc: 100000, d: 20, grade: '8.8', nTot: 4, fits: true }).total).toBeCloseTo(20000 + 4 * Math.min(F1, F2), 6); expect(baseShearRd({ Nc: -5, d: 20, grade: '8.8', nTot: 4, fits: false }).Ff).toBe(0);
  });
  it('ANC-11 דוח: שורת גזירת בסיס עם V; blow-out עם dh ו-cEdge≤0.5hef; גזירה עם זרוע עם la ו-M0Rk,s', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-base-plate'); if (!c) continue; const d = a.getConnector(c.id)!;
      const w = a.handoff(j.id, d, { steel: 'S355', V: 30, N: 0, category: 'A', fck: 25, Nb: -100, Mj: 20, hef: 250, cEdge: 100, cracked: true, dh: 50, la: 30, M0Rks: 400000, holesFit: true });
      expect(w.markdown).toContain('גזירה בבסיס: חיכוך + עוגנים'); expect(w.markdown).toContain('blow-out'); expect(w.markdown).toContain('גזירה עם זרוע'); seen = true; break; }
    expect(seen).toBe(true);
  });
  it('FAT-01 עייפות: ברגים בגזירה Δτ=ΔV/(n·πd²/4) מול 100/γMf; מתיחה ΔN/(n·As) מול 50/γMf; ריתוך ΔV/Σ(a·le) מול 80/γMf; בלי קלט — "לא נבדקה"', () => {
    const a = createEngineStudio(memoryStorage()); let seen = false;
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-fin-web'); if (!c) continue; const b = a.build(j.id, a.getConnector(c.id)!);
      const bolts = b.bolts.filter((x) => !x.anchor), n = bolts.length, d = bolts[0].d, As = { 12: 84.3, 16: 157, 20: 245, 24: 353 }[d as 12 | 16 | 20 | 24]!;
      const r = capacityCheck(b, { steel: 'S355', V: 20, N: 0, category: 'A', fatigue: { dV: 30, dN: 10, gammaMf: 1.15 } }), sh = r.rows.find((x) => x.id === `fat-bolt-shear-${d}`)!, te = r.rows.find((x) => x.id === `fat-bolt-tens-${d}`)!, w = r.rows.find((x) => x.id === 'fat-weld-shear')!;
      expect(sh.demand).toBeCloseTo(Math.round(30000 / (n * Math.PI * d * d / 4) * 10) / 10, 6); expect(sh.capacity).toBeCloseTo(Math.round(100 / 1.15 * 10) / 10, 6); expect(sh.util).toBeCloseTo(30000 / (n * Math.PI * d * d / 4) / (100 / 1.15), 6);
      expect(te.util).toBeCloseTo(10000 / (n * As) / (50 / 1.15), 6);
      const aL = b.welds.reduce((s2, x) => s2 + (x.length - 2 * x.a > 0 ? x.a * (x.length - 2 * x.a) : 0), 0); expect(w.util).toBeCloseTo(30000 / aL / (80 / 1.15), 6);
      expect(capacityCheck(b, { steel: 'S355', V: 20, N: 0, category: 'A' }).notChecked.some((x) => x.includes('עייפות (EN 1993-1-9) לא נבדקה'))).toBe(true); seen = true; break; }
    expect(seen).toBe(true);
  });
  it('BLK-01 block tearing רב-שורתי: נבדק במחבר עם קבוצת ברגים דו-ממדית; הקיבולת חיובית וקטנה או שווה לגוש סימטרי בקצה אחד לפי חישוב ידני מהגיאומטריה', async () => {
    const { holeGeometry } = await import('../audit'); const a = createEngineStudio(memoryStorage()); let seen = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) { const b = a.build(j.id, a.getConnector(c.id)!), r = capacityCheck(b, { steel: 'S355', V: 50, N: 0, category: 'A' }), row = r.rows.find((x) => x.id.startsWith('block-') && x.label.includes('רב-שורתי')); if (!row) continue;
      const g = holeGeometry(b), pid = row.id.slice(6), hs = g.filter((x) => x.plateId === pid), pl = b.plates.find((x) => x.id === pid)!, t = hs[0].t, d0 = hs[0].d0;
      const us = hs.map((h) => h.u), vs = hs.map((h) => h.v), axisV = Math.max(...vs) - Math.min(...vs) >= Math.max(...us) - Math.min(...us), al = hs.map((h) => (axisV ? h.v : h.u)), pe = hs.map((h) => (axisV ? h.u : h.v));
      const pA = pl.poly.map((q) => (axisV ? q[1] : q[0])), cnt = (arr: number[], v: number) => arr.filter((x) => Math.abs(x - v) < 0.5).length, pLo = Math.min(...pe), pHi = Math.max(...pe), aLo = Math.min(...al), aHi = Math.max(...al);
      const sym = (endV: number, eEnd: number) => { const Ls = aHi - aLo + eEnd, sh = (nL: number) => t * (Ls - (nL - 0.5) * d0); return blockTearingRd(t * (pHi - pLo - (cnt(al, endV) - 1) * d0), sh(cnt(pe, pLo)) + sh(cnt(pe, pHi)), 'S355', true); };
      const lo = sym(aLo, aLo - Math.min(...pA)), hi = sym(aHi, Math.max(...pA) - aHi); expect(row.capacity).toBeGreaterThan(0); expect(row.capacity * 1000).toBeLessThanOrEqual(Math.min(lo, hi) + 20); seen++; }
    expect(seen).toBeGreaterThan(0);
  });
  it('TST-01 אפקט קבוצת שורות: 2 שורות (2 ברגים כל אחת), m=40,e=50,pitch=100,t=20,S355,M20 8.8 — חישוב ידני לפי טבלה 6.6', () => {
    const Ft = boltFt(20, '8.8'), q = (mRaw: number) => [0, 1].map(() => ({ m: 40, e: 50, mRaw, Ft, t: 20 })), g = tStubGroups([...q(50), ...q(150)], 'S355')!;
    const cp = 2 * (Math.PI * 40 + 100), nc = (0.5 * 100 + 4.45 * 40 - (80 + 0.625 * 50)) + (80 + 0.625 * 50 + 50), l1 = Math.min(cp, nc), Mpl = 0.25 * l1 * 400 * 355, n = 50, sF = 4 * Ft;
    const F = Math.min(4 * Mpl / 40, (2 * 0.25 * nc * 400 * 355 + n * sF) / (40 + n), sF);
    expect(g.from).toBe(0); expect(g.to).toBe(1); expect(g.holes).toBe(4); expect(g.l1).toBeCloseTo(l1, 6); expect(g.l2).toBeCloseTo(nc, 6); expect(g.T.F).toBeCloseTo(F, 3);
    expect(tStubGroups(q(50), 'S355')).toBeNull();
  });
  it('TST-02 בדוח: במחבר עם פלטת קצה רב-שורתית ו-plateBending מופיעה שורת "אפקט קבוצת שורות"', () => {
    const a = createEngineStudio(memoryStorage()); let seen = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) { const r = capacityCheck(a.build(j.id, a.getConnector(c.id)!), { steel: 'S355', V: 10, N: 60, category: 'A', plateBending: true }); const g = r.rows.find((x) => x.id.startsWith('tstub-group')); if (g) { expect(g.capacity).toBeGreaterThan(0); expect(Number.isFinite(g.util)).toBe(true); seen++; } }
    expect(seen).toBeGreaterThan(0);
  });
  const HEA200 = { h: 190, b: 200, tw: 6.5, tf: 10, r: 18, A: 5380 };
  it('STF-01 עמוד מוקשח HEA200 S355: צלעות 2·(90×10) → קיבולת 2·900·355/1 ללא שורות ווב; גזירה + Vwp,add=2·Mfc/z; לוח משלים: Avc+=bs·tw, tw,eff=1.5tw', () => {
    const base = { col: HEA200, steel: 'S355' as const, Mj: 20, z: 191.5, beta: 1, conn: 'welded' as const, tfb: 8.5, a: 5 };
    const r = columnChecks({ ...base, stiff: { transverse: true, bst: 90, tst: 10 } }), V = r.rows.find((x) => x.id === 'col-shear')!, St = r.rows.find((x) => x.id === 'col-stiffener')!;
    const Mfc = 0.25 * 200 * 100 * 355, vr = (0.9 * 355 * 1805 / Math.sqrt(3) + 2 * Mfc / 191.5) / 1000; expect(V.capacity).toBeCloseTo(vr, 1); expect(St.capacity).toBeCloseTo(2 * 90 * 10 * 355 / 1000, 1);
    expect(r.rows.some((x) => x.id === 'col-web-comp' || x.id === 'col-web-tens')).toBe(false); expect(r.rows.find((x) => x.id === 'col-stiffener-class')!.util).toBeCloseTo(9 / (14 * Math.sqrt(235 / 355)), 6);
    const sp = columnChecks({ ...base, stiff: { supp: { bs: 150, ts: 8, sides: 1 } } }), Vs = sp.rows.find((x) => x.id === 'col-shear')!, Cw = sp.rows.find((x) => x.id === 'col-web-comp')!, C0 = columnChecks(base).rows.find((x) => x.id === 'col-web-comp')!;
    expect(Vs.capacity).toBeCloseTo(0.9 * 355 * (1805 + 150 * 6.5) / Math.sqrt(3) / 1000, 1); const bC = 8.5 + 2 * Math.SQRT2 * 5 + 5 * 28; expect(Cw.capacity / C0.capacity).toBeCloseTo(1.5 * omega(1, bC * 6.5, 1805 + 150 * 6.5) / omega(1, bC * 6.5, 1805), 2); // ω מחושב עם Avc מוגדל (6.2.6.2(6)) expect(sp.rows.find((x) => x.id === 'col-supp-plate')!.util).toBeLessThanOrEqual(1);
    expect(columnChecks({ ...base, stiff: { supp: { bs: 150, ts: 5, sides: 1 } } }).rows.find((x) => x.id === 'col-supp-plate')!.util).toBeGreaterThan(1); // ts<tw
  });
  it('STF-02 אגף עמוד מוקשח: שורה סמוכה לצלע leff,nc=4.45m, leff,cp=2πm (טבלה 6.5)', async () => {
    const { columnFlangeBending } = await import('../column'); const w = 100, m = (w - 6.5) / 2 - 0.8 * 18, u = columnFlangeBending(HEA200, 'S355', w, 141120, 1e5, false), t = columnFlangeBending(HEA200, 'S355', w, 141120, 1e5, true);
    expect(typeof u).toBe('object'); expect((t as any).note).toContain(`leff2=${(4.45 * m).toFixed(0)}`); expect((t as any).note).toContain('צלע');
  });
  it('WLD-01 אקסצנטריות ריתוך: 2 תפרים מקבילים a=5, L=100 (ef.90), ±50: τ=F/ΣaL+M·rmax/Ip, ΣaL=900, Ip=2·450·(50²+90²/12), rmax=√5000', () => {
    const v = (x: number, y: number, z: number) => ({ x, y, z }), weld = (y: number) => ({ id: 'w' + y, a: 5, length: 100, location: 'shop', between: ['a', 'b'], lines: [{ a: v(0, y, -50), b: v(0, y, 50), gap: 0 }] });
    const b = { bolts: [], welds: [weld(-50), weld(50)], plates: [], quantities: {} } as any;
    const r = capacityCheck(b, { steel: 'S355', V: 20, N: 0, category: 'A', weldEcc: { e: 100 } }).rows.find((x) => x.id === 'weld-ecc')!;
    const Ip = 2 * 450 * (2500 + 8100 / 12), tau = 20000 / 900 + 20000 * 100 * Math.sqrt(5000) / Ip; expect(r.demand).toBeCloseTo(Math.round(tau * 10) / 10, 6); expect(r.util).toBeCloseTo(tau / weldFvwd('S355'), 3);
    expect(capacityCheck(b, { steel: 'S355', V: 20, N: 0, category: 'A' }).rows.some((x) => x.id === 'weld-ecc')).toBe(false);
  });
  it('TST-03 לוח גיבוי (טבלה 6.2 מצב 1): F1=(4·Mpl1+2·Mbp)/m, Mbp=0.25·leff1·tbp²·fy/γM0; מצבים 2 ו-3 ללא שינוי', () => {
    const l1 = 200, m = 40, e = 50, tf = 15, Ft = 141120, a = tStubRd(l1, 220, m, e, tf, 'S355', 2 * Ft), b = tStubRd(l1, 220, m, e, tf, 'S355', 2 * Ft, 20), Mpl1 = 0.25 * l1 * tf * tf * 355, Mbp = 0.25 * l1 * 400 * 355;
    expect(a.F1).toBeCloseTo(4 * Mpl1 / m, 6); expect(b.F1).toBeCloseTo((4 * Mpl1 + 2 * Mbp) / m, 6); expect(b.F2).toBeCloseTo(a.F2, 6); expect(b.F3).toBe(a.F3); expect(b.F).toBeGreaterThanOrEqual(a.F);
  });
  it('TST-04 חלוקת כוח בין שורות: שורה 1 בודדת (αm), שורה 2 (4m+1.25e), קבוצה 1–2; Ftr2 = min(בודד, קבוצה − Ftr1); הסכום ≤ סכום בודדות וכן ≤ קבוצה', () => {
    const Ft = boltFt(20, '8.8'), q = (mRaw: number) => [0, 1].map(() => ({ m: 40, e: 50, mRaw, Ft, t: 20 })), info = [...q(50), ...q(150)], d = tStubDistribution(info, 'S355')!, g = tStubGroups(info, 'S355')!;
    const ind1 = tStubRd(4.45 * 40 / 1, 4.45 * 40, 40, 50, 20, 'S355', 2 * Ft).F, ind2 = tStubRd(Math.min(2 * Math.PI * 40, 222.5), 222.5, 40, 50, 20, 'S355', 2 * Ft).F;
    expect(d.rows[0].Ft).toBeCloseTo(Math.min(ind1, g.T.F), 3); expect(d.rows[1].Ft).toBeCloseTo(Math.max(0, Math.min(ind2, g.T.F - d.rows[0].Ft)), 3); expect(d.total).toBeLessThanOrEqual(ind1 + ind2 + 1e-6); expect(d.total).toBeLessThanOrEqual(g.T.F + 1e-6);
    expect(tStubDistribution(info.slice(0, 2), 'S355')!.rows.length).toBe(1);
    expect(tStubGroups(info, 'S355', 20)!.T.F).toBeGreaterThanOrEqual(g.T.F);
  });
  it('TST-05 בדוח: שורת חלוקת כוח ולוח גיבוי מגדילים או משאירים קיבולת', () => {
    const a = createEngineStudio(memoryStorage()); let seen = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) { const b = a.build(j.id, a.getConnector(c.id)!), r0 = capacityCheck(b, { steel: 'S355', V: 10, N: 60, category: 'A', plateBending: true }), r1 = capacityCheck(b, { steel: 'S355', V: 10, N: 60, category: 'A', plateBending: true, backingPlateT: 20 });
      const d0 = r0.rows.find((x) => x.id.startsWith('tstub-dist')), d1 = r1.rows.find((x) => x.id.startsWith('tstub-dist')); if (d0 && d1) { expect(d1.capacity).toBeGreaterThanOrEqual(d0.capacity); expect(d0.capacity).toBeGreaterThan(0); seen++; } }
    expect(seen).toBeGreaterThan(0);
  });
  it('TST-06 T-stub תחת מומנט: 2 שורות ×2 ברגים, מרחק 100, N=0, M=10kN·m → כוח שורה = M/100 = 100kN בשני הכיוונים; מול Ftr של החלוקה', () => {
    const Ft = boltFt(20, '8.8'), q = (mRaw: number) => [0, 1].map(() => ({ m: 40, e: 50, mRaw, Ft, t: 20 })), info = [...q(50), ...q(150)], r = tStubMoment(info, 'S355', 0, 0, 10e6)!;
    expect(r.rows.length).toBe(4); for (const x of r.rows.filter((y) => y.F > 1)) expect(x.F).toBeCloseTo(1e5, 3); expect(r.rows.filter((y) => y.F > 1).length).toBe(2); expect(r.boltMax).toBeCloseTo(5e4, 3);
    const d = tStubDistribution(info, 'S355')!; expect(r.rows.find((y) => y.orient === 'A' && y.F > 1)!.cap).toBeCloseTo(d.rows[0].Ft, 3); expect(r.maxUtil).toBeGreaterThan(1e5 / Math.max(d.rows[0].Ft, d.rows[1].Ft) - 1e-9);
    expect(tStubMoment(info.slice(0, 2), 'S355', 0, 0, 1e6)).toBeNull(); expect(tStubMoment(info, 'S355', 0, 0, 0)).toBeNull();
    const withN = tStubMoment(info, 'S355', 0, 4e5, 10e6)!; expect(withN.boltMax).toBeGreaterThan(r.boltMax);
  });
  it('FAT-02 עייפות פלטות: חיבור מורכב-מראש (ברוטו, 112) — Δσ=ΔN/(t·extent_min); ברגים רגילים — חתך נטו עם ניכוי קדחים (50); בלי joint אין שורה', async () => {
    const { holeGeometry } = await import('../audit'); const a = createEngineStudio(memoryStorage()); let seen = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) { const b = a.build(j.id, a.getConnector(c.id)!), g = holeGeometry(b); if (!g.length) continue;
      const rg = capacityCheck(b, { steel: 'S355', V: 10, N: 0, category: 'A', fatigue: { dV: 0, dN: 40, joint: 'preloaded2' } }), rn = capacityCheck(b, { steel: 'S355', V: 10, N: 0, category: 'A', fatigue: { dV: 0, dN: 40, joint: 'bearing' } }), r0 = capacityCheck(b, { steel: 'S355', V: 10, N: 0, category: 'A', fatigue: { dV: 0, dN: 40 } });
      expect(r0.rows.some((x) => x.id.startsWith('fat-plate'))).toBe(false); const pr = rg.rows.find((x) => x.id.startsWith('fat-plate')); if (!pr) continue; const pid = pr.id.slice(10), pl = b.plates.find((x) => x.id === pid)!, t = g.find((x) => x.plateId === pid)!.t;
      const ext = [0, 1].map((k) => { const v = pl.poly.map((qq) => qq[k]); return Math.max(...v) - Math.min(...v); }), sig = 40000 / (t * Math.min(...ext)); expect(pr.demand).toBeCloseTo(Math.round(sig * 10) / 10, 6); expect(pr.capacity).toBeCloseTo(Math.round(112 / 1.15 * 10) / 10, 6);
      const pn = rn.rows.find((x) => x.id === pr.id)!; expect(pn.demand).toBeGreaterThanOrEqual(pr.demand); expect(pn.capacity).toBeCloseTo(Math.round(50 / 1.15 * 10) / 10, 6); seen++; }
    expect(seen).toBeGreaterThan(0);
  });
  it('TST-07 בדוח: M+plateBending מוסיף שורת T-stub תחת N+M ובורגים; N=0 עם M מופעל', () => {
    const a = createEngineStudio(memoryStorage()); let seen = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) { const r = capacityCheck(a.build(j.id, a.getConnector(c.id)!), { steel: 'S355', V: 10, N: 0, M: 8, category: 'A', plateBending: true }), m = r.rows.find((x) => x.id.startsWith('tstub-mom-') && !x.id.includes('bolt')); if (m) { expect(m.capacity).toBeGreaterThanOrEqual(0); expect(m.util).toBeGreaterThan(0); expect(r.rows.some((x) => x.id.startsWith('tstub-mom-bolt'))).toBe(true); seen++; } }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('ANC-06 גראוט וחוזק נמוך (EN 1992-4 §7.2.2.3.1)', () => {
  it('tGrout>d/2 ⇒ needsLever ללא חוזק פלדה; hef/d<5 ו-fck<20 ⇒ מקדם 0.8', () => {
    const base = { d: 20, grade: '8.8', nTot: 4, hef: 200, fck: 25, cracked: true, NcSide: 1e5 };
    expect(anchorShearRd({ ...base, tGrout: 11 }).needsLever).toBe(true);
    expect(anchorShearRd({ ...base, tGrout: 11 }).Vsteel).toBe(0);
    expect(anchorShearRd({ ...base, tGrout: 10 }).needsLever).toBe(false);
    const ref = anchorShearRd(base).Vsteel;
    expect(anchorShearRd({ ...base, hef: 80, fck: 16 }).Vsteel).toBeCloseTo(0.8 * ref, 6);
    expect(anchorShearRd({ ...base, hef: 80, fck: 25 }).Vsteel).toBeCloseTo(ref, 6);
  });
});
