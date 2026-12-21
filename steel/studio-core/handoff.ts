/**
 * חבילת העברה למהנדס: מאחדת זיהוי מחבר, הנחות, ממצאי גיאומטריה (audit), קיבולת (capacity), כמויות
 * ומה שלא נבדק — לדוח Markdown אחד. הדוח הוא "טרום-תכן – לאשר מול מהנדס", לעולם לא אישור.
 */
import rules from '../knowledge/rules.json';
import type { BuildDTO, ConnectorDoc, JointDTO } from './contract';
import { auditBuild, type AuditFinding } from './audit';
import { capacityCheck, type CapacityInput, type CapacityResult } from './capacity';
import { baseFromBuild, basePlateChecks, type BaseRow } from './basePlate';
import { beamFlangeCompression, columnChecks, columnFlangeBending, type ColInput, type ColRow, type IDims } from './column';
import { boltFt } from './capacity';
import { holeGeometry } from './audit';

export interface HandoffInput extends CapacityInput { hef?: number; cEdge?: number; cracked?: boolean; dh?: number; la?: number; M0Rks?: number; alphaM?: number; holesFit?: boolean; cV?: number; hC?: number; c2?: number; k8?: number; tGrout?: number; fck?: number; Nb?: number; exc?: 1 | 2 | 3 | 4; Mj?: number; colConn?: 'welded' | 'endplate'; colStiff?: ColInput['stiff'] }
export interface HandoffProfiles { host?: (IDims & { Wel: number }) | null; main?: { h: number; tf: number; Wel?: number } | null }
export interface HandoffResult { markdown: string; blockers: string[]; findings: AuditFinding[]; capacity: CapacityResult; ready: boolean; column: ColRow[]; base: BaseRow[] }
const R = rules as any;
const f1 = (x: number) => (Number.isFinite(x) ? (Math.round(x * 100) / 100).toString() : '∞');
const sev = { error: '🔴 שגיאה', warning: '🟠 אזהרה', info: 'ℹ️ מידע' } as const;

const EX = (R as any).execution;
function executionLines(b: BuildDTO, inp: HandoffInput): string[] {
  const exc = inp.exc ?? 2, o: string[] = [];
  o.push(`- **קטגוריית ביצוע:** EXC${exc}${inp.exc ? '' : ' (הנחה — לא צוין)'}.`);
  if (b.welds.length) o.push(`- **איכות ריתוך (ISO 5817, EN 1090-2 §7.6.1):** ${EX.weldQuality['EXC' + exc]}. ${EX.weldQuality.note}.`);
  const sizes = [...new Set(b.bolts.filter((x) => !x.anchor && ['8.8', '10.9'].includes(x.grade)).map((x) => x.d + '|' + x.grade))];
  if (inp.category !== 'A') {
    o.push(`- **העמסה מקדימה (קטגוריה ${inp.category}):** ${sizes.length ? sizes.map((k) => { const [d, g] = k.split('|'); return `M${d} ${g}: Fp,C=${EX.FpC_kN[g][d] ?? '—'} kN`; }).join('; ') : 'אין ברגי 8.8/10.9'} (טבלה 18).`);
    const mu = (R as any).slip.mu[inp.frictionClass ?? 'B'], ex = EX.frictionSurfaces.filter((x: any) => x.class === (inp.frictionClass ?? 'B')).map((x: any) => x.treatment);
    o.push(`- **משטח חיכוך מחלקה ${inp.frictionClass ?? 'B'} (μ=${mu}):** ${ex.join(' | ')} (טבלה 17). יש לציין בשרטוט/מפרט.`);
    o.push(`- **שיטות הידוק (טבלה 19):** מומנט — ${EX.kClass.torque}; משולבת — ${EX.kClass.combined}; HRC — ${EX.kClass.HRC}; DTI — ${EX.kClass.DTI}.`);
  } else o.push('- ברגים ללא העמסה מקדימה (קטגוריה A/D): הידוק לפי EN 1090-2 §8.3.');
  o.push('- **קדחים:** קדח רגיל d+1 (≤M14) / d+2 (M16–M24) / d+3 (≥M27); גדול/חריץ — לפי טבלה 11 ובציון במפרט.');
  return o;
}

const maxAllOk = (c: CapacityResult, a: ColRow[], b: BaseRow[]) => Math.max(c.maxUtil, ...a.map((x) => x.util), ...b.map((x) => x.util)) <= 1;
export function buildHandoff(joint: JointDTO, doc: ConnectorDoc, b: BuildDTO, inp: HandoffInput, today = new Date().toISOString().slice(0, 10), profiles: HandoffProfiles = {}): HandoffResult {
  const findings = auditBuild(b), cap = capacityCheck(b, inp), blockers: string[] = [];
  if (!b.ok) blockers.push('הבנייה נכשלה: ' + Object.values(b.errors).join('; '));
  for (const i of b.issues.filter((x) => x.severity === 'error')) blockers.push(`${i.code}: ${i.message}`);
  for (const c of b.constraints.filter((x) => !x.ok && x.severity === 'error')) blockers.push(`אילוץ ${c.id}: ${c.message ?? c.label}`);
  for (const x of findings.filter((x) => x.severity === 'error')) blockers.push(`${x.rule} (${x.ref}) ${x.where}: ${x.message}`);
  let colRows: ColRow[] = [], colNote = '';
  if ((inp.Mj ?? 0) > 0) {
    if (profiles.host && profiles.main) {
      const t = b.plates.length ? Math.max(...b.plates.map((p) => p.t)) : 0, aMin = b.welds.length ? Math.min(...b.welds.map((w) => w.a)) : 0;
      const cc = columnChecks({ col: profiles.host, steel: inp.steel, Mj: inp.Mj!, z: profiles.main.h - profiles.main.tf, beta: 1, conn: inp.colConn ?? 'endplate', tfb: profiles.main.tf, a: aMin || 5, tp: t, stiff: inp.colStiff });
      colRows = cc.rows; colNote = cc.notes.join(' ');
      const Fd = inp.Mj! * 1e6 / (profiles.main.h - profiles.main.tf);
      if (profiles.main.Wel) colRows.push(beamFlangeCompression(profiles.main.h, profiles.main.tf, profiles.main.Wel, inp.steel, Fd));
      const bt = b.bolts.find((x) => !x.anchor && R.bolts.grades[x.grade] && R.boltAs.values[x.d]);
      if ((inp.colConn ?? 'endplate') === 'endplate' && bt) {
        const gm = holeGeometry(b).filter((g) => g.boltId && b.bolts.some((x) => x.id === g.boltId && !x.anchor));
        const byPlate = new Map<string, typeof gm>(); for (const g of gm) byPlate.set(g.plateId, [...(byPlate.get(g.plateId) ?? []), g]);
        const hs = [...byPlate.values()].sort((a, c) => c.length - a.length)[0] ?? [], dis = (k: 'u' | 'v') => [...new Set(hs.map((g) => Math.round(g[k])))].sort((a, c) => a - c);
        const du = dis('u'), dv = dis('v'), gaugeAxis = du.length <= dv.length ? du : dv, rowAxis = gaugeAxis === du ? dv : du;
        if (gaugeAxis.length >= 2) {
          const w = gaugeAxis[gaugeAxis.length - 1] - gaugeAxis[0], rows = rowAxis.length, tens = Math.max(1, Math.ceil(rows / 2)), fb = columnFlangeBending(profiles.host, inp.steel, w, boltFt(bt.d, bt.grade), Fd / tens, !!inp.colStiff?.transverse);
          if (typeof fb === 'string') blockers.push('כיפוף אגף עמוד לא נבדק: ' + fb); else { fb.note += `; ${tens} שורות במתיחה מתוך ${rows} (הנחה)`; colRows.push(fb); }
        } else blockers.push('כיפוף אגף עמוד לא נבדק: לא זוהה מכוון ברגים (לפחות 2 עמודות)');
      }
      for (const r of colRows) if (r.util > 1) blockers.push(`${r.label}: ניצולת ${f1(r.util)} > 1`);
    } else blockers.push('Mj הוזן אך אין מידות פרופיל I/H לעמוד/קורה — רכיבי עמוד לא נבדקו');
  }
  let baseRows: BaseRow[] = [], baseNotes: string[] = [];
  if ((inp.fck ?? 0) > 0 && b.bolts.some((x) => x.anchor)) {
    if (!profiles.host) blockers.push('פלטת בסיס: אין מידות פרופיל I/H לעמוד');
    else { const bi = baseFromBuild(b, profiles.host, inp.steel, inp.fck!, inp.Nb ?? 0, inp.Mj ?? 0, 1, inp.hef && inp.cEdge !== undefined ? { hef: inp.hef, cEdge: inp.cEdge, cracked: inp.cracked ?? true, dh: inp.dh, cV: inp.cV, hC: inp.hC, c2: inp.c2, k8: inp.k8, tGrout: inp.tGrout, la: inp.la, M0Rks: inp.M0Rks, alphaM: inp.alphaM } : undefined);
      if (typeof bi !== 'string') { bi.V = inp.V; bi.holesNotOversized = inp.holesFit; }
      if (typeof bi === 'string') blockers.push('פלטת בסיס לא נבדקה: ' + bi);
      else { const r = basePlateChecks(bi); baseRows = r.rows; baseNotes = r.notes; for (const x of baseRows) if (x.util > 1) blockers.push(`${x.label}: ניצולת ${f1(x.util)} > 1`); } }
  } else if (b.bolts.some((x) => x.anchor)) blockers.push('פלטת בסיס: לא הוזן fck — בדיקת בסיס (בטון/עוגנים/מומנט) לא בוצעה');
  if (cap.maxUtil > 1) blockers.push(`ניצולת מקסימלית ${f1(cap.maxUtil)} > 1`);
  for (const w of cap.warnings) blockers.push(w);
  const q = b.quantities, L: string[] = [];
  L.push(`# חבילת העברה למהנדס — ${doc.name ?? doc.id}`, '',
    '> **טרום-תכן – לאשר מול מהנדס.** מסמך זה אינו אישור הנדסי. הכלי בודק גיאומטריה וקיבולת לפי EN 1993-1-8:2005 בהנחות מוצהרות; האחריות על אישור התכן — של המהנדס החותם.', '',
    `תאריך: ${today} · מפגש: ${joint.label} · אלמנט ראשי: ${joint.main.label} (${joint.main.profile})` + (joint.host ? ` · מארח: ${joint.host.label} (${joint.host.profile})` : '') + ` · זווית: ${f1(joint.angleDeg)}°`, '',
    '## 1. קלטי תכן', '',
    `| פרמטר | ערך |\n|---|---|\n| פלדה | ${inp.steel} (fy=${R.steel.grades[inp.steel].fy}, fu=${R.steel.grades[inp.steel].fu}) |\n| V (גזירה) | ${f1(inp.V)} kN |\n| N (ציר) | ${f1(inp.N)} kN |\n| M (מומנט בקבוצת ברגים) | ${f1(inp.M ?? 0)} kN·m |\n| כיפוף פלטה (T-stub) | ${inp.plateBending ? 'כן' : 'לא'} |\n| Mj (עמוד/בסיס) | ${f1(inp.Mj ?? 0)} kN·m |\n| fck בטון / N בסיס | ${inp.fck ?? '—'} MPa / ${f1(inp.Nb ?? 0)} kN (מתיחה +) |\n| קטגוריית ביצוע | EXC${inp.exc ?? 2} |\n| קטגוריית ברגים | ${inp.category}${inp.category !== 'A' ? ` · משטח חיכוך ${inp.frictionClass ?? 'B'}` : ''} |`, '',
    '**הערה:** העומסים הם קלט המשתמש בלבד; הכלי לא גוזר אותם מהמבנה.', '',
    '## 2. תיאור המחבר', '',
    `- פלטות: ${q.plates.map((p) => `${p.name} ${f1(p.w)}×${f1(p.h)}×${f1(p.t)} (${f1(p.kg)} ק"ג)`).join('; ') || '—'}`,
    `- ברגים: ${q.bolts.map((x) => `${x.spec} ${x.location === 'site' ? 'באתר' : 'במפעל'} ×${x.qty}`).join('; ') || '—'}`,
    `- ריתוכים: ${q.welds.map((w) => `a=${w.a} ${w.location === 'site' ? 'באתר' : 'במפעל'} ${f1(w.totalLen)} מ"מ`).join('; ') || '—'}`,
    `- משקל פלטות: ${f1(q.plateKg)} ק"ג`, '',
    '## 3. ממצאי גיאומטריה מול התקן', '');
  if (!findings.length) L.push('לא נמצאו חריגות.');
  else { L.push('| חומרה | כלל | מקור | מיקום | פירוט |', '|---|---|---|---|---|'); for (const x of findings) L.push(`| ${sev[x.severity]} | ${x.rule} | ${x.ref} | ${x.where} | ${x.message} |`); }
  L.push('', '### אילוצי המחבר', '');
  if (!b.constraints.length) L.push('למחבר אין אילוצים מוצהרים.');
  else for (const c of b.constraints) L.push(`- ${c.ok ? '✅' : c.severity === 'error' ? '🔴' : '🟠'} ${c.label} (\`${c.expr}\`)${c.ok ? '' : ' — ' + (c.message ?? 'לא מתקיים')}`);
  L.push('', '## 4. בדיקת קיבולת', '', '| בדיקה | מקור | דרישה | קיבולת | ניצולת |', '|---|---|---|---|---|');
  for (const r of cap.rows) L.push(`| ${r.label}${r.note ? ' — ' + r.note : ''} | ${r.ref} | ${f1(r.demand)} ${r.unit} | ${f1(r.capacity)} ${r.unit} | **${f1(r.util)}**${r.util > 1 ? ' 🔴' : ''} |`);
  if (!cap.rows.length) L.push('| — | | | | |');
  if (colRows.length) { L.push('', '### רכיבי עמוד (EN 1993-1-8 §6.2.6)', '', '| רכיב | מקור | דרישה | קיבולת | ניצולת |', '|---|---|---|---|---|');
    for (const r of colRows) L.push(`| ${r.label} — ${r.note ?? ''} | ${r.ref} | ${f1(r.demand)} kN | ${f1(r.capacity)} kN | **${f1(r.util)}**${r.util > 1 ? ' 🔴' : ''} |`);
    L.push('', `חיבור חד-צדדי (β=1), Mj=${f1(inp.Mj!)} kN·m, ${inp.colConn ?? 'endplate'}. ${colNote}`); }
  if (baseRows.length) { L.push('', '### פלטת בסיס (EN 1993-1-8 §6.2.5, 6.2.6.9–12, 6.2.8)', '', '| רכיב | מקור | דרישה | קיבולת | ניצולת |', '|---|---|---|---|---|');
    for (const r of baseRows) L.push(`| ${r.label}${r.note ? ' — ' + r.note : ''} | ${r.ref} | ${f1(r.demand)} | ${f1(r.capacity)} | **${f1(r.util)}**${r.util > 1 ? ' 🔴' : ''} |`);
    L.push('', `N=${f1(inp.Nb ?? 0)} kN (מתיחה +), M=${f1(inp.Mj ?? 0)} kN·m, fck=${inp.fck} MPa. ` + baseNotes.join('; ') + '.'); }
  const maxAll = Math.max(cap.maxUtil, ...colRows.map((r) => r.util), ...baseRows.map((r) => r.util));
  L.push('', `ניצולת מקסימלית: **${f1(cap.maxUtil)}** (ברגים וריתוך)${maxAll > cap.maxUtil ? ` · כולל עמוד/בסיס: **${f1(maxAll)}**` : ''}`, '', '### הנחות החישוב', '', ...cap.assumptions.map((a) => '- ' + a),
    '', '## 4ב. דרישות ביצוע (EN 1090-2:2018)', '', ...executionLines(b, inp),
    '', '## 5. מה לא נבדק (באחריות המהנדס)', '', ...cap.notChecked.map((a) => '- ' + a),
    '', '## 6. מקורות ומעמד הכללים', '',
    ...['spacing', 'holeClearance', 'bolts', 'boltAs', 'slip', 'longJoint', 'weldSimplified', 'steel', 'gamma'].map((k) => `- ${k}: ${R[k].source.standard} ${R[k].source.table ?? R[k].source.clause ?? (R[k].source.clauses || []).join(', ')} — ${R[k].status}`),
    '- כלל אצבע לשוק ריתוך מינימלי 6 מ"מ: הנחה (assumed), לא סעיף תקן.', '- הנספח הלאומי ת"י 1225 (1.8 ו-1.1) לא היה זמין; לפי החלטת המשתמש נעשה שימוש בערכי EN המומלצים (γM0=1.0, γM2=γM3=1.25, γM3,ser=1.1). **על המהנדס לאמת מול הנספח הישראלי.**',
    '', '## 7. חסמים לפני העברה', '');
  if (blockers.length) L.push(...blockers.map((x) => '- 🔴 ' + x)); else L.push('לא נמצאו חסמים אוטומטיים. זה אינו אישור: ראו סעיף 5.');
  L.push('', '## 8. אישור מהנדס', '', 'שם: ____________  רישיון: ________  תאריך: ________  חתימה: ________', '', 'סטטוס: ☐ מאושר ☐ מאושר בתנאים ☐ נדחה', '');
  return { markdown: L.join('\n'), blockers, findings, capacity: cap, ready: blockers.length === 0 && maxAllOk(cap, colRows, baseRows), column: colRows, base: baseRows };
}
