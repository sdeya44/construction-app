/** CRPT-01: דוח התאמה לכל חיבור — נתונים מהמודל, שיוך הודעות, הערת "אינו תכן מאושר", יציבות וחוסן */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { CONN_REPORT_NOTE, connReportTable, issuesOfConn } from '../src/fab/connReport';
import { toCsv } from '../src/fab/export';
import { defaultRafterStruts } from '../src/geometry/rafterStruts';
import { buildDetail, detailPresets, findSite } from '../src/geometry/detail';
import type { CustomDetail, Project } from '../src/model/types';

const LABELS: Record<string, string> = { eave: 'עמוד-קורה', knee: 'אלכסון עמוד-קורה', base: 'פלטת בסיס' };
const proj = (mut?: (b: ReturnType<typeof defaultBuilding>) => void): Project => {
  const p = newProject(); const b = defaultBuilding();
  b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4' };
  mut?.(b);
  return { ...p, building: b };
};

describe('CRPT-01 דוח התאמה לכל חיבור', () => {
  it('שורה לכל חיבור + שתי שורות סיכום; עמודות תואמות; ברגים/ריתוכים מקובצים מהמודל', () => {
    const p = proj(); const d = generate(p);
    const t = connReportTable(p, d, LABELS);
    expect(t.rows.length).toBe(d.connections.length + 2);
    for (const r of t.rows) expect(r.length).toBe(t.headers.length);
    const body = t.rows.slice(0, d.connections.length);
    const eave = d.connections.find((c) => c.type === 'eave')!;
    const row = body.find((r) => r[0] === (eave.label || eave.id))!;
    expect(row).toBeTruthy();
    const nBolts = String(row[4]).split(', ').reduce((s, x) => s + Number(x.split('×')[0]), 0);
    expect(nBolts).toBe(eave.bolts.length);
    expect(row[1]).toBe('עמוד-קורה');
  });
  it('שיוך הודעות על מודל עם הודעות אמיתיות (HEB240): כולן משויכות, והסכום בטבלה = ההודעות במודל', () => {
    const p = proj((b) => { b.columnProfile = 'HEB240'; });
    const d = generate(p);
    const live = d.issues.filter((i) => i.severity !== 'info');
    expect(live.length).toBeGreaterThan(0); // אחרת הבדיקה ריקה
    const t = connReportTable(p, d, LABELS);
    const body = t.rows.slice(0, d.connections.length);
    const linked = body.reduce((s, r) => s + Number(r[7]) + Number(r[8]), 0);
    expect(linked).toBe(d.connections.reduce((s, c) => s + issuesOfConn(c, live).length, 0));
    expect(linked).toBeGreaterThan(0);
    const rest = Number(String(t.rows[t.rows.length - 2][9]).split(': ')[1]);
    expect(rest + new Set(d.connections.flatMap((c) => issuesOfConn(c, live))).size).toBe(live.length);
    expect(body.some((r) => String(r[9]).includes('אזהרה:') || String(r[9]).includes('שגיאה:'))).toBe(true);
  });
  it('הערת "אינו תכן מאושר" תמיד בסוף; אין טענת חוזק/אישור בתוצאה; CSV תקין ויציב', () => {
    const p = proj(); const d = generate(p);
    const t = connReportTable(p, d, LABELS);
    expect(t.rows[t.rows.length - 1][0]).toBe(CONN_REPORT_NOTE);
    expect(CONN_REPORT_NOTE).toContain('אינו תכן מאושר');
    const results = new Set(t.rows.slice(0, d.connections.length).map((r) => String(r[10])));
    for (const x of results) expect(['אין ממצאים בבדיקות הגיאומטריה', 'יש אזהרות — לבדיקה', 'יש שגיאות — לתקן לפני ייצור']).toContain(x);
    const a = toCsv(t), b = toCsv(connReportTable(p, generate(p), LABELS));
    expect(a).toBe(b);
    expect(a.startsWith('﻿')).toBe(true);
  });
  it('חוסן: פרויקט בלי חיבורים, וסוג חיבור שאינו במפה', () => {
    const p = proj(); const d = generate(p);
    const empty = connReportTable(p, { ...d, connections: [], issues: [] }, LABELS);
    expect(empty.rows.length).toBe(2);
    const t = connReportTable(p, d, {});
    expect(t.rows.some((r) => r[1] === 'eave')).toBe(true);
  });
  it('מוטציה: חיבור עם שגיאה מסומן "יש שגיאות" ולא "אין ממצאים"', () => {
    const p = proj(); const d = generate(p);
    const c = d.connections[0];
    const fake = { ...d, issues: [...d.issues, { code: 'BOLT_OUTSIDE', severity: 'error' as const, elementId: c.id, message: `${c.label}: בדיקה` }] };
    const t = connReportTable(p, fake, LABELS);
    const r = t.rows.find((x) => x[0] === (c.label || c.id))!;
    expect(Number(r[7])).toBeGreaterThanOrEqual(1);
    expect(r[10]).toBe('יש שגיאות — לתקן לפני ייצור');
  });
});

describe('CRPT-02..04 אזהרה מוסתרת מופיעה בדוח (ביקורת T113)', () => {
  const rowOf = (t: ReturnType<typeof connReportTable>, c: { label: string; id: string }) => t.rows.find((x) => x[0] === (c.label || c.id))!;
  it('CRPT-02: חיבור עם אזהרה אחת מוסתרת — מסומנת, נספרת, והתוצאה "לבדיקה"', () => {
    const p = proj(); const d = generate(p);
    const c = d.connections[0]!;
    const hidden = { code: 'AUDIT_BOLT', severity: 'warning' as const, elementId: c.id, message: `${c.label}: בדיקה מוסתרת` };
    const r = rowOf(connReportTable(p, { ...d, issues: [], hiddenIssues: [hidden] }, LABELS), c);
    expect(Number(r[8])).toBe(1);
    expect(String(r[9])).toBe(`אזהרה (מוסתרת): ${hidden.message}`);
    expect(r[10]).toBe('יש אזהרות — לבדיקה');
  });
  it('CRPT-03: הסתרה לפי סוג — כל חיבור שנוגע בדבר מסומן', () => {
    const p = proj((b) => { b.columnProfile = 'HEB240'; });
    const d0 = generate(p);
    const warn = d0.issues.find((i) => i.severity === 'warning' && d0.connections.some((c) => issuesOfConn(c, [i]).length))!;
    expect(warn).toBeTruthy();
    const q = { ...p, dismissedIssues: [`${warn.code}|*`] };
    const d = generate(q);
    const hit = d.connections.filter((c) => issuesOfConn(c, d.hiddenIssues ?? []).length);
    expect(hit.length).toBeGreaterThan(0);
    const t = connReportTable(q, d, LABELS);
    for (const c of hit) {
      const r = rowOf(t, c);
      expect(String(r[9])).toContain('אזהרה (מוסתרת)');
      expect(r[10]).not.toBe('אין ממצאים בבדיקות הגיאומטריה');
    }
  });
  it('CRPT-04: חיבור בלי אזהרות — ללא שינוי; רשימת הממשק (d.issues) לא משתנה', () => {
    const p = proj(); const d = generate(p);
    const c = d.connections[0]!;
    const issues = [...d.issues];
    const r = rowOf(connReportTable(p, { ...d, issues: [], hiddenIssues: [] }, LABELS), c);
    expect(r[9]).toBe('—');
    expect(r[10]).toBe('אין ממצאים בבדיקות הגיאומטריה');
    connReportTable(p, d, LABELS);
    expect(d.issues).toEqual(issues);
  });
});

describe('CRPT-05 אזהרות תמוכה בין קורות משויכות לחיבורים שלהן', () => {
  const struts = (profile: string, detail: 'endplate' | 'fin') => proj((b) => {
    b.bracing.rafterStruts = { ...defaultRafterStruts(), detail, profile, bolts: 4, rows: [{ id: 'r1', from: 'L', toward: 'R', dist: 4000 }] } as typeof b.bracing.rafterStruts;
  });
  for (const [code, prof, detail] of [['RS_BOLTS', 'RHS80x80x4', 'endplate'], ['RS_DEEP', 'RHS300x300x10', 'endplate'], ['RS_FIN_H', 'RHS300x300x10', 'fin']] as const) {
    it(`${code}: הודעה אחת במודל, מופיעה בכל חיבורי השורה והם "לבדיקה"`, () => {
      const p = struts(prof, detail), d = generate(p);
      const is = d.issues.filter((i) => i.code === code);
      expect(is).toHaveLength(1);
      expect(is[0]!.elementId).toBe('RS1'); // מפתח ההסתרה לא השתנה
      const cs = d.connections.filter((c) => c.id.startsWith('C.RS1.'));
      expect(cs.length).toBeGreaterThan(1);
      expect([...is[0]!.relatedIds!].sort()).toEqual(cs.map((c) => c.id).sort());
      const rows = connReportTable(p, d, LABELS).rows;
      for (const c of cs) {
        expect(issuesOfConn(c, d.issues)).toContain(is[0]);
        const r = rows.find((x) => x[0] === c.label)!;
        expect(r[9]).toContain(is[0]!.message);
        expect(r[10]).toBe('יש אזהרות — לבדיקה');
      }
      // חיבור אחר לא מקבל אותה
      expect(d.connections.filter((c) => !c.id.startsWith('C.RS1.')).some((c) => issuesOfConn(c, is).length)).toBe(false);
    });
  }
});

describe('CDSW-01 ריתוך בשטח בפרט מהסטודיו — אזהרה בכל סוג ריתוך', () => {
  const build = (mut: (w: { site?: boolean; len?: string }) => void) => {
    const d = generate(proj()), m = d.members.find((x) => x.id.startsWith('KB.'))!, s = findSite(d.members, m, 'start')!;
    const det = structuredClone(detailPresets().find((x) => x.id === 'preset-flange')!) as CustomDetail; det.id = 'cd-test';
    for (const o of det.ops) if (o.k === 'weld') mut(o as { site?: boolean; len?: string });
    const r = buildDetail(s, det); expect(r.errors).toEqual({});
    return { n: r.issues.filter((i) => i.code === 'CD_SITE_WELD').length, site: r.conn.welds.filter((w) => w.location === 'site').length };
  };
  it('תפר אוטומטי (ברירת המחדל) בשטח — אזהרה אחת', () => { const r = build((w) => { w.site = true; }); expect(r.site).toBeGreaterThan(0); expect(r.n).toBe(1); });
  it('אורך מפורש בשטח — אזהרה אחת', () => expect(build((w) => { w.site = true; w.len = '200'; }).n).toBe(1));
  it('ריתוך במסגרייה — בלי אזהרה', () => expect(build((w) => { w.site = false; }).n).toBe(0));
});
