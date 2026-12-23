/**
 * TXT-01..03: כל טקסט בכל גיליון בגובה 2.5 מ"מ לפחות על הנייר (ביקורת T114), בלי חפיפות חדשות ובלי חריגה מהמסגרת.
 * BASE — מספר ממצאי הקריאות (חפיפות טקסט + מידה על קו; טקסט מחוץ למסגרת) שנמדד אחרי התיקון. רק להוריד.
 *   ב-1.161.0 לפני התיקון: דו-שיפועי 1 · A3 2 · חד 2 · כפול 32 · L 33 · מסבכים 125 · אגד B 4 · קורה נושאת 3 · תמוכות 1 · נעילה 1 · קיטום 5 (והטקסט 1.5–2.4 מ"מ).
 * TXT-04: לכל תו שמודפס בגיליון יש גליף בגופן ה-PDF (רגיל/מודגש) — תו חסר מודפס כריבוע ריק.
 */
import { readFileSync } from 'node:fs';
import fontkit from '@pdf-lib/fontkit';
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { defaultCladding } from '../src/geometry/cladding';
import { defaultWing } from '../src/geometry/wing';
import { defaultLockTruss } from '../src/geometry/lockTruss';
import { defaultPortal } from '../src/geometry/portal';
import { defaultRafterStruts } from '../src/geometry/rafterStruts';
import { defaultTrussSpec } from '../src/geometry/truss';
import { SECTION_TEMPLATES } from '../src/model/section';
import { computeFabrication } from '../src/fab/marks';
import { computeBom } from '../src/fab/bom';
import { numberParts } from '../src/commands/commands';
import { buildSheet, drawingCatalog } from '../src/drawing/views';
import { sheetToDxf } from '../src/drawing/dxf';
import { auditSheet, textBox } from '../src/drawing/layoutAudit';
import type { Sheet } from '../src/drawing/sheet';
import type { BuildingParams, Project } from '../src/model/types';

const MIN = 2.5;
type Font = { layout: (s: string) => { advanceWidth: number }; unitsPerEm: number; hasGlyphForCodePoint: (c: number) => boolean };
const fk = fontkit as unknown as { create: (b: Buffer) => Font };
const reg = fk.create(readFileSync('src/drawing/font/KSPSans.ttf')), bold = fk.create(readFileSync('src/drawing/font/KSPSans-Bold.ttf'));
const measure = (s: string, h: number, b?: boolean) => { const f = b ? bold : reg; return (f.layout(s).advanceWidth / f.unitsPerEm) * h; };

const full = (b: BuildingParams) => { b.kneeBraces = { ...defaultKneeBraces(), enabled: true }; b.cladding = defaultCladding(); b.bracing.walls.enabled = true; return b; };
const mono = () => ({ ...defaultBuilding(), roofType: 'mono' as const, eaveRight: 7500, purlins: { ...defaultBuilding().purlins, left: { ...defaultBuilding().purlins.left, first: 0 } } });

const CASES: Record<string, () => { b: BuildingParams; paper?: 'A4' | 'A3' }> = {
  'דו-שיפועי': () => ({ b: full(defaultBuilding()) }),
  'דו-שיפועי A3': () => ({ b: full(defaultBuilding()), paper: 'A3' }),
  'חד-שיפועי': () => ({ b: full(mono()) }),
  'כפול': () => ({ b: full({ ...defaultBuilding(), section: SECTION_TEMPLATES.find((t) => t.id === 'twin-gable')!.make() }) }),
  'L': () => { const b = full(defaultBuilding()); b.wing = defaultWing(b, 'gable'); return { b }; },
  'מסבכים': () => { const b = full(defaultBuilding()); b.roofTruss = { enabled: true, frames: 'all', shape: 'flat', spec: defaultTrussSpec(8, 1000, { top: b.rafterProfile }) }; return { b }; },
  'אגד B': () => { const b = full(defaultBuilding()); b.bracing.walls = { ...b.bracing.walls, enabled: true, type: 'portal', portal: defaultPortal() }; return { b }; },
  'קורה נושאת': () => { const b = full(defaultBuilding()); const f = [...b.frames].sort((x, y) => x.y - y.y); b.transfers = [{ id: 'T1', lineId: 'L', from: f[1]!.id, to: f[3]!.id, removed: [f[2]!.id], profile: 'IPE600', support: 'A1', seat: 'B1' }]; return { b }; },
  'תמוכות וחריצים': () => { const b = full(defaultBuilding()); b.bracing.rafterStruts = { ...defaultRafterStruts(), detail: 'fin', rows: [{ id: 'r1', from: 'L', toward: 'R', dist: 4000 }] }; return { b }; },
  'נעילה אופקית': () => { const b = full(defaultBuilding()); b.bracing.walls = { ...b.bracing.walls, enabled: true, type: 'truss', truss: { ...defaultLockTruss(), conn: 'plate', position: 'above' } }; return { b }; },
  'קיטום (cope)': () => ({ b: full(defaultBuilding()) }),
};

/** [חפיפות טקסט + מידה על קו, טקסט מחוץ למסגרת] */
const BASE: Record<string, [number, number]> = {
  'דו-שיפועי': [0, 0], 'דו-שיפועי A3': [0, 0], 'חד-שיפועי': [0, 0], 'כפול': [7, 0], 'L': [0, 0], 'מסבכים': [8, 0], 'אגד B': [3, 0], 'קורה נושאת': [0, 0], 'תמוכות וחריצים': [0, 0], 'נעילה אופקית': [0, 0], 'קיטום (cope)': [4, 0],
};

const cache = new Map<string, { id: string; sh: Sheet }[]>();
function sheets(name: string) {
  const hit = cache.get(name);
  if (hit) return hit;
  const { b, paper } = CASES[name]!();
  let p: Project = newProject('t', b);
  if (paper) p.settings.paper = paper;
  p = numberParts().run(p);
  const d = generate(p);
  if (name.includes('cope')) for (const m of d.members) if (m.kind === 'rafter') m.cope = { start: { top: { c: 100, d: 40 }, bottom: { c: 60, d: 30 } }, end: { top: { c: 80, d: 35 } } };
  const fab = computeFabrication(p, d), bom = computeBom(d, fab);
  const out = drawingCatalog(p, d, fab).map((def) => ({ id: def.id, sh: buildSheet(def, p, d, fab, bom) }));
  cache.set(name, out);
  return out;
}
const textsOf = (sh: Sheet) => sh.ents.flatMap((e) => (e.k === 'text' && e.s.trim() ? [e] : []));

function readability(name: string) {
  const issues: string[] = [], outside: string[] = [];
  for (const { id, sh } of sheets(name)) {
    for (const x of auditSheet(sh, measure)) if (x.kind !== 'text-outside') issues.push(`${id} ${x.kind}: ${x.a}${x.b ? ` ↔ ${x.b}` : ''}`);
    for (const e of textsOf(sh)) {
      const t = textBox(e, measure);
      if (t.x < 19.5 || t.r > sh.w - 9.5 || t.y < 9.5 || t.t > sh.h - 9.5) outside.push(`${id}: ${e.s}`);
    }
  }
  return { issues, outside };
}

describe('TXT גובה טקסט בגיליונות', () => {
  for (const name of Object.keys(CASES)) {
    it(`TXT-01 ${name}: אין טקסט מתחת ל-${MIN} מ"מ`, () => {
      const small = sheets(name).flatMap(({ id, sh }) => textsOf(sh).filter((e) => e.h < MIN - 1e-9).map((e) => `${id} h=${e.h} "${e.s}"`));
      expect(small.slice(0, 25)).toEqual([]);
      expect(small.length).toBe(0);
    }, 180_000);
    it(`TXT-02 ${name}: ב-DXF כל TEXT בגובה ≥ ${MIN}×קנ"מ`, () => {
      const bad: string[] = [];
      for (const { id, sh } of sheets(name)) {
        const l = sheetToDxf(sh).split('\r\n');
        for (let i = 0; i + 1 < l.length; i += 2) {
          if (l[i] !== '0' || l[i + 1] !== 'TEXT') continue;
          for (let j = i + 2; j + 1 < l.length && l[j] !== '0'; j += 2) if (l[j] === '40' && Number(l[j + 1]) < MIN * sh.scale - 1e-6) bad.push(`${id}: ${l[j + 1]}`);
        }
      }
      expect(bad.slice(0, 10)).toEqual([]);
    }, 180_000);
    it(`TXT-03 ${name}: בלי חריגה מהמסגרת ובלי חפיפות חדשות`, () => {
      const r = readability(name);
      const [cap, capOut] = BASE[name]!;
      expect(r.outside.length, r.outside.slice(0, 20).join('\n')).toBeLessThanOrEqual(capOut);
      expect(r.issues.length, r.issues.slice(0, 30).join('\n')).toBeLessThanOrEqual(cap);
    }, 180_000);
    it(`TXT-04 ${name}: לכל תו יש גליף בגופן ה-PDF`, () => {
      const missing = new Set<string>();
      for (const { id, sh } of sheets(name)) for (const e of textsOf(sh)) for (const c of e.s) if (!/[\u0000-\u001f\u200e\u200f\u2066-\u2069]/.test(c) && !(e.bold ? bold : reg).hasGlyphForCodePoint(c.codePointAt(0)!)) missing.add(`${id.replace(/-[^-]*$/, '')} ${c} U+${c.codePointAt(0)!.toString(16)}`);
      expect([...missing]).toEqual([]);
    }, 180_000);
  }
});
