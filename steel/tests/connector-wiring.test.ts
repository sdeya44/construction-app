/**
 * WIRE — חיבור שלבי הפלטפורמה לאפליקציה (F2): S1+S2 ב-`buildDetail`, S11 בעורך החיבור, S9 בייבוא/ייצוא הספרייה.
 * WIRE-01 יחידה: boltRuleIssues · WIRE-02 בתוך buildDetail על מצב אמיתי · WIRE-03 אין התראות שווא בפרט מוכן
 * WIRE-04 מיפוי S11 · WIRE-05 הלוך-חזור S9 על כל הפרטים המוכנים · WIRE-06 דחיית קובץ פגום.
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import { exportLibrary, exportTemplatesFile, importLibrary } from '../src/geometry/detailLibrary';
import { boltRuleIssues, detailsFromTemplates, issuesToQa, qaOfIssues } from '../src/connector/appBridge';
import { BOLT_TABLE, BOLT_TABLE_VERIFIED } from '../src/connector/boltTable';
import type { CustomDetail, ValidationIssue } from '../src/model/types';

const rect = (w: number, h: number): [number, number][] => [[0, 0], [w, 0], [w, h], [0, h]];
const base = { detName: 'T', elementId: 'C1', label: 'פלטה', t: 10 };

describe('WIRE-01 boltRuleIssues (S1+S2)', () => {
  it('מרווח צפוף ⇒ BOLT_RULE; מרווח תקין ⇒ אין', () => {
    const tight = boltRuleIssues({ ...base, outline: rect(200, 150), bolts: [{ x: 50, y: 75, d: 20, d0: 22 }, { x: 80, y: 75, d: 20, d0: 22 }] });
    expect(tight.map((i) => i.code)).toEqual(['BOLT_RULE']);
    expect(tight[0]!.severity).toBe('warning');
    expect(tight[0]!.message).toMatch(/אינו בדיקת חוזק/);
    expect(boltRuleIssues({ ...base, outline: rect(200, 150), bolts: [{ x: 50, y: 75, d: 20, d0: 22 }, { x: 110, y: 75, d: 20, d0: 22 }] })).toEqual([]);
  });
  it('מרחק שפה אינו מדווח כאן (כבר CD_EDGE); חור מחוץ למתאר ⇒ BOLT_OUTSIDE', () => {
    expect(boltRuleIssues({ ...base, outline: rect(200, 150), bolts: [{ x: 5, y: 75, d: 20, d0: 22 }] })).toEqual([]);
    expect(boltRuleIssues({ ...base, outline: rect(200, 150), bolts: [{ x: -5, y: 75, d: 20, d0: 22 }] }).map((i) => i.code)).toEqual(['BOLT_OUTSIDE']);
  });
  it('מתאר חותך את עצמו ⇒ CD_OUTLINE (S2); מתאר בכיוון שעון מתקבל; קלט ריק ⇒ אין', () => {
    expect(boltRuleIssues({ ...base, outline: [[0, 0], [100, 100], [100, 0], [0, 100]], bolts: [{ x: 50, y: 50, d: 20, d0: 22 }] }).map((i) => i.code)).toEqual(['CD_OUTLINE']);
    const cw = [...rect(200, 150)].reverse();
    expect(boltRuleIssues({ ...base, outline: cw, bolts: [{ x: 50, y: 75, d: 20, d0: 22 }, { x: 80, y: 75, d: 20, d0: 22 }] }).map((i) => i.code)).toEqual(['BOLT_RULE']);
    expect(boltRuleIssues({ ...base, outline: rect(200, 150), bolts: [] })).toEqual([]);
    expect(boltRuleIssues({ ...base, t: 0, outline: rect(200, 150), bolts: [{ x: 1, y: 1, d: 20, d0: 22 }] })).toEqual([]);
  });
  it('הטבלה: מינימומים זהים לקבועים הקיימים; סטטוס "לא אומת" מוצהר', () => {
    expect([BOLT_TABLE.e1Min, BOLT_TABLE.e2Min, BOLT_TABLE.p1Min, BOLT_TABLE.p2Min]).toEqual([1.2, 1.2, 2.2, 2.4]);
    expect(BOLT_TABLE_VERIFIED).toBe(false);
  });
});

const proj = () => { const b = defaultBuilding(); b.kneeBraces = { ...defaultKneeBraces(), enabled: true }; return newProject('w', b); };
const preset = () => structuredClone(detailPresets().find((x) => x.id === 'preset-plate-plate')!) as CustomDetail;
const sitesOf = (d: ReturnType<typeof generate>) => d.members.filter((m) => m.id.startsWith('KB.')).slice(0, 4).flatMap((m) => (['start', 'end'] as const).map((e) => findSite(d.members, m, e)!));

describe('WIRE-02/03 בתוך buildDetail', () => {
  it('WIRE-03 פרט מוכן עם ערכי ברירת מחדל — בלי BOLT_RULE/CD_OUTLINE', () => {
    const d = generate(proj());
    for (const s of sitesOf(d)) {
      const r = buildDetail(s, preset());
      expect(r.issues.filter((i) => i.code === 'BOLT_RULE' || i.code === 'CD_OUTLINE'), s.key).toEqual([]);
    }
  });
  it('WIRE-02 מרווח עמודות 30 (< 2.2·d0) בפרט המוכן ⇒ BOLT_RULE אחד לפלטה, מההרצה האמיתית', () => {
    const d = generate(proj());
    const det = preset();
    det.vars = det.vars.map((v) => (v.name === 'g' ? { ...v, expr: '30' } : v));
    const hits = sitesOf(d).map((s) => buildDetail(s, det).issues.filter((i) => i.code === 'BOLT_RULE'));
    expect(hits.some((h) => h.length > 0)).toBe(true);
    for (const h of hits) expect(h.length).toBeLessThanOrEqual(2); // לכל היותר אחת לכל פלטה
  });
});

describe('WIRE-04 S11 על בעיות החיבור', () => {
  const mk = (code: string, severity: ValidationIssue['severity']): ValidationIssue => ({ code, severity, message: code, elementId: 'C1' });
  it('מיפוי קודים וסטטוס', () => {
    expect(qaOfIssues([]).status).toBe('green');
    expect(qaOfIssues([mk('BOLT_EDGE', 'warning')]).status).toBe('yellow');
    const red = qaOfIssues([mk('CLASH', 'error'), mk('BOLT_RULE', 'warning')]);
    expect(red.status).toBe('red');
    expect(red.codes['QA-CLASH']).toBe(1);
    expect(issuesToQa([mk('BOLT_OUTSIDE', 'warning')]).facts[0]!.code).toBe('QA-HOLE-OUT');
    expect(issuesToQa([], false).checked).toBe(false);
  });
});

describe('WIRE-05/06 S9 ייבוא/ייצוא', () => {
  const canon = (x: unknown) => JSON.parse(JSON.stringify(x));
  it('WIRE-05 כל הפרטים המוכנים: ייצוא קנוני → ייבוא = אותם פרטים; ייצוא יציב (דטרמיניסטי)', () => {
    const all = detailPresets();
    const txt = exportTemplatesFile(all);
    expect(exportTemplatesFile(all)).toBe(txt);
    const back = importLibrary(txt, []).added;
    expect(back.map((x) => x.id)).toEqual(all.map((x) => x.id));
    for (let i = 0; i < all.length; i++) expect(canon(back[i]), all[i]!.id).toEqual(canon(all[i]));
    // הפורמט הישן ממשיך לעבוד
    expect(importLibrary(exportLibrary(all), []).added.length).toBe(all.length);
  });
  it('WIRE-06 קובץ בסכמת תבנית פגומה נדחה בעברית; קובץ זר לא נחשב תבנית', () => {
    expect(() => importLibrary(JSON.stringify({ schema: 'kayan-connector-library', format: 1, items: [{ schema: 'kayan-connector', format: 1, detail: { id: 'x' } }] }), [])).toThrow(/תבניות לא תקין/);
    expect(() => importLibrary(JSON.stringify({ schema: 'kayan-connector-library', format: 99, items: [] }), [])).toThrow();
    expect(detailsFromTemplates({ format: 'kayan-connection-library' })).toBeNull();
    expect(detailsFromTemplates([1])).toBeNull();
  });
});
