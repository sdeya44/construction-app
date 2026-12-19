import type { DetailResult } from './detail';

/** כמויות מחבר בודד (6.2): ברגים מקובצים, פלטות עם משקל, ריתוכים מקובצים ואורך כולל. גיאומטריה בלבד — לא תכן חוזק. */
export const STEEL_KG_M3 = 7850;

export interface QtyBolt { spec: string; location: 'site' | 'shop'; qty: number }
export interface QtyPlate { id: string; name: string; w: number; h: number; t: number; areaMm2: number; kg: number }
export interface QtyWeld { a: number; location: 'site' | 'shop'; qty: number; totalLen: number }
export interface ConnQuantities { bolts: QtyBolt[]; plates: QtyPlate[]; welds: QtyWeld[]; boltCount: number; plateKg: number; weldLen: number }

const area = (poly: [number, number][]) => { let s = 0; for (let i = 0; i < poly.length; i++) { const [x1, y1] = poly[i]!, [x2, y2] = poly[(i + 1) % poly.length]!; s += x1 * y2 - x2 * y1; } return Math.abs(s) / 2; };
const r1 = (v: number) => Math.round(v * 10) / 10;

export function connQuantities(res: DetailResult, nameOf: (id: string) => string = (id) => id): ConnQuantities {
  const bg = new Map<string, QtyBolt>();
  for (const b of res.conn.bolts) {
    const spec = b.rod ? `מוט M${b.d} ${b.grade}` : `M${b.d}×${b.length} ${b.grade}`;
    const k = `${spec}|${b.location}`; const e = bg.get(k);
    if (e) e.qty++; else bg.set(k, { spec, location: b.location, qty: 1 });
  }
  const plates: QtyPlate[] = [];
  for (const [id, g] of res.plates) {
    const a = area(g.poly);
    plates.push({ id, name: nameOf(id), w: r1(g.w), h: r1(g.h), t: r1(g.t), areaMm2: Math.round(a), kg: r1((a * g.t * STEEL_KG_M3) / 1e9) });
  }
  const wg = new Map<string, QtyWeld>();
  for (const w of res.conn.welds) {
    const k = `${w.a}|${w.location}`; const e = wg.get(k);
    if (e) { e.qty++; e.totalLen += w.length; } else wg.set(k, { a: w.a, location: w.location, qty: 1, totalLen: w.length });
  }
  const welds = [...wg.values()].map((w) => ({ ...w, totalLen: Math.round(w.totalLen) }));
  return {
    bolts: [...bg.values()], plates, welds,
    boltCount: res.conn.bolts.length, plateKg: r1(plates.reduce((s, p) => s + p.kg, 0)), weldLen: welds.reduce((s, w) => s + w.totalLen, 0),
  };
}

/** CSV עם BOM (נפתח נכון באקסל בעברית) */
export function quantitiesCsv(q: ConnQuantities, title: string): string {
  const L: (string | number)[][] = [[title], [], ['ברגים'], ['מפרט', 'מיקום', 'כמות']];
  for (const b of q.bolts) L.push([b.spec, b.location === 'site' ? 'שטח' : 'מסגריה', b.qty]);
  L.push([], ['פלטות'], ['מזהה', 'שם', 'רוחב', 'גובה', 'עובי', 'שטח מ״מ²', 'משקל ק״ג']);
  for (const p of q.plates) L.push([p.id, p.name, p.w, p.h, p.t, p.areaMm2, p.kg]);
  L.push(['', '', '', '', '', 'סה״כ', q.plateKg], [], ['ריתוכים'], ['גרון a', 'מיקום', 'כמות', 'אורך כולל מ״מ']);
  for (const w of q.welds) L.push([w.a, w.location === 'site' ? 'שטח' : 'מסגריה', w.qty, w.totalLen]);
  L.push([], ['הערה: כמויות גיאומטריות בלבד; משקל פלטות בלבד (ללא ברגים וחומר ריתוך). אינו תכן חוזק.']);
  const esc = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + L.map((r) => r.map(esc).join(',')).join('\r\n');
}
