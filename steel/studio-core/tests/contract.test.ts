import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createEngineStudio, memoryStorage } from '../engine-adapter';

describe('STUDIO-CORE חוזה', () => {
  const api = () => createEngineStudio(memoryStorage());
  it('CORE-01 ארבעה מפגשים לדוגמה, כולם בלי מחבר בהתחלה', () => {
    const j = api().listJoints();
    expect(j.map((x) => x.id)).toEqual(['J1', 'J2', 'J3', 'J4']);
    expect(j.every((x) => x.status === 'none')).toBe(true);
    expect(j[3]!.host).toBeNull();
  });
  it('CORE-07 זוויות המפגשים בדוגמה במעלות: אלכסון 45°, שאר המפגשים 90°', () => {
    const a = Object.fromEntries(api().listJoints().map((j) => [j.id, j.angleDeg]));
    expect(a.J1).toBeCloseTo(45, 0);
    expect([a.J2, a.J3, a.J4]).toEqual([90, 90, 90]);
  });
  it('CORE-08 apply נחסם כשיש שגיאת בנייה או ממצא error, ולא דורס חיבור קודם; אזהרות בלבד אינן חוסמות', () => {
    const a = api(); let blocked = 0, allowed = 0, warnOnly = 0;
    a.apply('J1', a.getConnector('preset-flange')!);
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) {
      const doc = a.getConnector(c.id)!, r = a.build(j.id, doc), bad = !r.ok || r.issues.some((i) => i.severity === 'error');
      const before = JSON.stringify(a.getApplied(j.id));
      if (bad) { expect(() => a.apply(j.id, doc)).toThrow(/ההחלה נחסמה/); expect(JSON.stringify(a.getApplied(j.id))).toBe(before); blocked++; }
      else { const rv = a.review(j.id, doc); expect(rv.blocked).toBe(false); a.apply(j.id, doc, rv.token); expect(a.getApplied(j.id)!.id).toBe(c.id); allowed++; if (r.issues.length) warnOnly++; }
      if (j.id !== 'J1') a.clear(j.id);
    }
    expect(blocked).toBeGreaterThan(0); expect(allowed).toBeGreaterThan(0); expect(warnOnly).toBeGreaterThan(0);
  });
  it('CORE-10 אישור אזהרות: בלי token/עם token ישן — נחסם; token נכון — מוחל; שינוי במסמך או במפגש מבטל; חסום תמיד חסום', () => {
    const a = api(); let tested = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) {
      const doc = a.getConnector(c.id)!, rv = a.review(j.id, doc);
      if (rv.blocked) { expect(() => a.apply(j.id, doc, rv.token)).toThrow(/נחסמה/); continue; }
      if (!rv.warnings.length) { a.apply(j.id, doc); a.clear(j.id); continue; } // בלי אזהרות — אין צורך באישור
      tested++;
      expect(() => a.apply(j.id, doc)).toThrow(/אישור אזהרות/);
      expect(() => a.apply(j.id, doc, 'x')).toThrow(/אישור אזהרות/);
      const changed = { ...doc, note: (doc.note ?? '') + ' ·' };
      expect(a.review(j.id, changed).token).not.toBe(rv.token);
      expect(() => a.apply(j.id, changed, rv.token)).toThrow(/אישור אזהרות/);
      const other = a.listJoints().find((x) => x.id !== j.id)!.id;
      expect(a.review(other, doc).token).not.toBe(rv.token);
      expect(a.getApplied(j.id)).toBeNull();
      a.apply(j.id, doc, rv.token); expect(a.getApplied(j.id)!.id).toBe(c.id); a.clear(j.id);
    }
    expect(tested).toBeGreaterThan(0);
  });
  it('CORE-09 סטטוס error לחיבור שמור שנחסם היום (נתון ישן): מחושב מחדש בטעינה, והמסמך נשאר לתיקון', () => {
    const st = memoryStorage(), a = createEngineStudio(st), j = a.listJoints().find((x) => a.listConnectors(x.id).some((c) => c.id === 'preset-fin' && c.fits) && !a.build(x.id, a.getConnector('preset-fin')!).ok === false && a.build(x.id, a.getConnector('preset-fin')!).issues.some((i) => i.severity === 'error'));
    expect(j).toBeTruthy();
    st.set('applied:' + j!.id, JSON.stringify(a.getConnector('preset-fin')));
    const b = createEngineStudio(st);
    expect(b.listJoints().find((x) => x.id === j!.id)!.status).toBe('error');
    expect(b.getApplied(j!.id)!.id).toBe('preset-fin');
  });
  it('CORE-02 כל מחבר שמתאים נבנה בלי שגיאות, ו-DTO הוא JSON טהור', () => {
    const a = api(); const bad: string[] = [];
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) {
      const doc = a.getConnector(c.id)!, r = a.build(j.id, doc);
      if (!r.ok) bad.push(`${j.id}/${c.id}: ${JSON.stringify(r.errors)}`);
      expect(JSON.stringify(JSON.parse(JSON.stringify(r)))).toBe(JSON.stringify(r));
    }
    expect(bad).toEqual([]);
  });
  it('CORE-03 שכפול לא משנה את המקור; שם ריק נדחה; שמירת מחבר ספרייה אינה משנה את המקור (נשמרת גרסה ערוכה, ניתנת לשחזור)', () => {
    const a = api(), src = a.getConnector('preset-flange')!, before = JSON.stringify(src);
    const nid = a.duplicate('preset-flange', 'עותק שלי'), copy = a.getConnector(nid)!;
    copy.name = 'שונה'; a.saveConnector(copy);
    expect(JSON.stringify(a.getConnector('preset-flange'))).toBe(before);
    expect(a.getConnector(nid)!.name).toBe('שונה');
    expect(() => a.duplicate('preset-flange', ' ')).toThrow();
    a.saveConnector({ ...src, name: 'ערוך' }); expect(a.getConnector('preset-flange')!.name).toBe('ערוך'); a.resetConnector('preset-flange'); expect(JSON.stringify(a.getConnector('preset-flange'))).toBe(before);
    expect(a.listConnectors('J1').some((c) => c.id === nid && c.source === 'user')).toBe(true);
  });
  it('CORE-04 החלה על מפגש משנה סטטוס, מחזיקה אחרי "רענון" (אותו storage), וניקוי מחזיר none', () => {
    const st = memoryStorage(), a = createEngineStudio(st);
    a.apply('J1', a.getConnector('preset-flange')!);
    expect(a.listJoints()[0]!.status).toBe('has');
    expect(createEngineStudio(st).getApplied('J1')!.id).toBe('preset-flange');
    a.clear('J1'); expect(a.listJoints()[0]!.status).toBe('none');
  });
  it('CORE-05 מטריצת ריתוך: אלכסון↔עמוד בפלטה-אל-פלטה — ריתוך לשני החלקים, ושום ריתוך בין הפלטות', () => {
    const a = api(), r = a.build('J1', a.getConnector('preset-plate-plate')!);
    expect(r.welds.length).toBe(2);
    expect(r.welds.every((w) => w.length > 0 && w.lines.length > 0)).toBe(true);
    expect(r.welds.some((w) => w.between.includes('P1') && w.between.includes('P2'))).toBe(false);
    expect(r.bolts.length).toBeGreaterThan(0);
  });
  it('CORE-06 בדיקת חוזק מחזירה verified=false תמיד', () => {
    const a = api(), c = a.check('J1', a.getConnector('preset-flange')!, { V: 20, N: 0, steel: 'S235' });
    expect(c.verified).toBe(false);
  });
  it.skipIf(!process.env.WRITE_FIXTURES)('כתיבת fixtures ל-JSON (WRITE_FIXTURES=1)', () => {
    const a = api(), out: Record<string, unknown> = { joints: a.listJoints(), connectors: {}, builds: {} };
    for (const j of a.listJoints()) {
      (out.connectors as Record<string, unknown>)[j.id] = a.listConnectors(j.id);
      const fits = a.listConnectors(j.id).filter((x) => x.fits), seen = new Set<string>();
      fits.forEach((c, idx) => {
        const b = a.build(j.id, a.getConnector(c.id)!), codes = b.issues.map((i) => i.code), fresh = codes.some((k) => !seen.has(k));
        codes.forEach((k) => seen.add(k));
        // שלושת הראשונים + כל מחבר שמוסיף קוד ממצא חדש במפגש (כך שגם CD_EDGE וכו' מיוצגים)
        if (idx < 3 || fresh) (out.builds as Record<string, unknown>)[`${j.id}/${c.id}`] = b;
      });
    }
    out.docs = Object.fromEntries(a.listConnectors('J1').map((c) => [c.id, a.getConnector(c.id)]));
    writeFileSync('studio-core/fixtures/api-snapshot.json', JSON.stringify(out));
  });
});

describe('STUDIO-CORE CD_EDGE', () => {
  it('CORE-11 ממצא מרחק שפה: חלקים (פלטה+בורג), פעולה ונקודת מיקוד מובנים', () => {
    const a = createEngineStudio(memoryStorage()); const edges = [];
    // ספריית המחברים תוקנה ואין בה עוד חריגות קצה, לכן מייצרים אחת במכוון: סנפיר M20 עם פסיעת שורות 50 (קצה < 1.2·d0)
    for (const j of a.listJoints()) { const c = a.listConnectors(j.id).find((x) => x.fits && x.id === 'lib-fin-web-m20'); if (!c) continue;
      const doc = a.getConnector(c.id)!; for (const o of doc.ops) { if (o.k === 'holes') o.py = '50'; if (o.k === 'plate') o.h = 'max(140, mb-2*mtf-40)'; }
      edges.push(...a.build(j.id, doc).issues.filter((i) => i.code === 'CD_EDGE')); }
    expect(edges.length).toBeGreaterThan(0);
    for (const i of edges) {
      expect(i.memberIds.length).toBe(2); expect(i.operationIds.length).toBeGreaterThan(0);
      expect(i.focus && Number.isFinite(i.focus.x + i.focus.y + i.focus.z)).toBe(true);
    }
  });
});

describe('STUDIO-CORE מחיקה ועדכון', () => {
  it('CORE-14 מחיקת מחבר משתמש, הסתרת מחבר ספרייה ושחזור; חסום כשהוחל; עדכון שומר באותו מזהה', () => {
    const a = createEngineStudio(memoryStorage());
    const n0 = a.listConnectors('J1').length;
    const lib0 = a.listConnectors('J1').find((c) => c.source === 'library' && c.fits)!;
    const id = a.duplicate(lib0.id, 'העתק בדיקה');
    expect(a.listConnectors('J1').length).toBe(n0 + 1);
    const doc = a.getConnector(id)!; a.saveConnector({ ...doc, name: 'העתק בדיקה מעודכן' });
    expect(a.getConnector(id)!.name).toBe('העתק בדיקה מעודכן'); expect(a.listConnectors('J1').length).toBe(n0 + 1);
    a.apply('J1', a.getConnector(id)!, a.review('J1', a.getConnector(id)!).token);
    expect(() => a.deleteConnector(id)).toThrow(/מוחל/);
    a.clear('J1');
    expect(a.deleteConnector(id)).toBe('deleted');
    expect(a.getConnector(id)).toBeNull(); expect(a.listConnectors('J1').length).toBe(n0);
    expect(a.deleteConnector(lib0.id)).toBe('hidden');
    expect(a.listConnectors('J1').some((c) => c.id === lib0.id)).toBe(false); expect(a.hiddenCount()).toBe(1);
    a.restoreHidden(); expect(a.listConnectors('J1').some((c) => c.id === lib0.id)).toBe(true);
    expect(() => a.deleteConnector('nope')).toThrow();
  });
  it('CORE-15 עריכת מחבר ספרייה במקום (override) בלי שכפול, ושחזור למקור', () => {
    const a = createEngineStudio(memoryStorage());
    const c0 = a.listConnectors('J1').find((c) => c.source === 'library' && c.fits)!, n = a.listConnectors('J1').length;
    const doc = a.getConnector(c0.id)!; a.saveConnector({ ...doc, note: 'ערוך' });
    expect(a.getConnector(c0.id)!.note).toBe('ערוך'); expect(a.listConnectors('J1').length).toBe(n);
    expect(a.listConnectors('J1').find((c) => c.id === c0.id)!.modified).toBe(true);
    a.resetConnector(c0.id);
    expect(a.getConnector(c0.id)!.note).toBe(doc.note); expect(a.listConnectors('J1').find((c) => c.id === c0.id)!.modified).toBeFalsy();
  });
});
