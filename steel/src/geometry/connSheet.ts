import { tryExpr } from '../core/expr';
import type { CustomDetail, DetailOp } from '../model/types';
import type { DetailResult, PlateGeom } from './detail';
import { holePoints } from '../ui/panel6Model';
import { connQuantities } from './connQuantities';

/**
 * דף ייצור למחבר (6.2): SVG לכל פלטה — קו מתאר, חורים (קוטר), מידות כוללות ושרשרת מרחקי חורים — וטבלאות כמויות.
 * גיאומטריה בלבד, לפי המודל הנוכחי; אינו שרטוט ייצור מאושר ואינו תכן חוזק.
 */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const r1 = (v: number) => Math.round(v * 10) / 10;
const num = (v: number) => String(r1(v));
const val = (e: string, vars: Record<string, number>) => { const r = tryExpr(e, vars); return r.err ? undefined : r.v; };

interface PlateView { id: string; name: string; g: PlateGeom; holes: { x: number; y: number; d: number }[] }

export function plateViews(det: CustomDetail, res: DetailResult): PlateView[] {
  const out: PlateView[] = [];
  for (const [id, g] of res.plates) {
    const holes: PlateView['holes'] = [];
    for (const o of det.ops as DetailOp[]) {
      if (o.k !== 'holes' || o.ref.on !== id) continue;
      const d = val(o.d0, res.values) ?? 0;
      for (const [x, y] of holePoints(res, o, g)) holes.push({ x, y, d });
    }
    const op = det.ops.find((x) => x.id === id) as { name?: string } | undefined;
    out.push({ id, name: op?.name || id, g, holes });
  }
  return out;
}

const uniq = (xs: number[]) => [...new Set(xs.map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);

function plateSvg(v: PlateView, ox: number, oy: number, cw: number, ch: number): string {
  const xs = v.g.poly.map((p) => p[0]), ys = v.g.poly.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), W = x1 - x0, H = y1 - y0;
  const pad = 46, k = Math.min((cw - 2 * pad) / W, (ch - 2 * pad - 24) / H);
  const X = (x: number) => ox + pad + (x - x0) * k;
  const top = oy + 24 + ch - pad - H * k;
  const Yp = (y: number) => top + (y1 - y) * k;
  const pts = v.g.poly.map(([x, y]) => `${num(X(x))},${num(Yp(y))}`).join(' ');
  let s = `<g data-plate="${esc(v.id)}"><text x="${ox + 6}" y="${oy + 16}" class="t">${esc(v.id)} · ${esc(v.name)} — ${num(W)}×${num(H)}×${num(v.g.t)}</text>`;
  s += `<polygon points="${pts}" fill="#f3f7fb" stroke="#10243c" stroke-width="1.4"/>`;
  for (const h of v.holes) s += `<circle cx="${num(X(h.x))}" cy="${num(Yp(h.y))}" r="${num((h.d / 2) * k)}" fill="#fff" stroke="#10243c" stroke-width="1" data-hole="1"/><path d="M${num(X(h.x) - 3)} ${num(Yp(h.y))}h6M${num(X(h.x))} ${num(Yp(h.y) - 3)}v6" stroke="#b02a2a" stroke-width=".6"/>`;
  // מידות כוללות
  const dimH = (xa: number, xb: number, yy: number, txt: string) => `<g class="d"><path d="M${num(xa)} ${num(yy)}H${num(xb)}M${num(xa)} ${num(yy - 3)}v6M${num(xb)} ${num(yy - 3)}v6"/><text x="${num((xa + xb) / 2)}" y="${num(yy - 3)}" text-anchor="middle">${txt}</text></g>`;
  const dimV = (ya: number, yb: number, xx: number, txt: string) => `<g class="d"><path d="M${num(xx)} ${num(ya)}V${num(yb)}M${num(xx - 3)} ${num(ya)}h6M${num(xx - 3)} ${num(yb)}h6"/><text x="${num(xx + 4)}" y="${num((ya + yb) / 2)}" transform="rotate(-90 ${num(xx + 4)} ${num((ya + yb) / 2)})" text-anchor="middle">${txt}</text></g>`;
  const bottom = top + H * k;
  s += dimH(X(x0), X(x1), bottom + 34, num(W)) + dimV(Yp(y0), Yp(y1), X(x1) + 30, num(H));
  // שרשרת מרחקי חורים: מהשפה השמאלית דרך עמודות החורים, ומהשפה התחתונה דרך שורות
  if (v.holes.length) {
    const hx = uniq(v.holes.map((h) => h.x)), hy = uniq(v.holes.map((h) => h.y));
    const cx = [x0, ...hx, x1]; for (let i = 0; i < cx.length - 1; i++) { const d = cx[i + 1]! - cx[i]!; if (d > 0.5) s += dimH(X(cx[i]!), X(cx[i + 1]!), bottom + 16, num(d)); }
    const cy = [y0, ...hy, y1]; for (let i = 0; i < cy.length - 1; i++) { const d = cy[i + 1]! - cy[i]!; if (d > 0.5) s += dimV(Yp(cy[i]!), Yp(cy[i + 1]!), X(x0) - 14, num(d)); }
    s += `<text x="${ox + 6}" y="${oy + 32}" class="n">חורים: ${v.holes.length} × Ø${num(v.holes[0]!.d)}</text>`;
  }
  return s + '</g>';
}

export function connSheetSvg(det: CustomDetail, res: DetailResult, opts: { title?: string } = {}): string {
  const views = plateViews(det, res), q = connQuantities(res, (id) => views.find((v) => v.id === id)?.name ?? id);
  const W = 1188, H = 840, cols = Math.min(3, Math.max(1, views.length)), rows = Math.max(1, Math.ceil(views.length / cols));
  const cw = (W - 40) / cols, ch = Math.min(300, (H - 330) / rows);
  let body = '';
  views.forEach((v, i) => { body += plateSvg(v, 20 + (i % cols) * cw, 70 + Math.floor(i / cols) * (ch + 30), cw, ch); });
  const ty = 70 + rows * (ch + 30) + 10;
  let t = `<text x="20" y="${ty}" class="h">כמויות</text>`;
  let y = ty + 16;
  const row = (a: string, b: string, c: string) => { t += `<text x="20" y="${y}" class="n">${esc(a)}</text><text x="300" y="${y}" class="n">${esc(b)}</text><text x="560" y="${y}" class="n">${esc(c)}</text>`; y += 14; };
  for (const b of q.bolts) row('בורג', b.spec, `${b.location === 'site' ? 'שטח' : 'מסגריה'} ×${b.qty}`);
  for (const p of q.plates) row('פלטה', `${p.id} ${p.w}×${p.h}×${p.t}`, `${p.kg} ק״ג`);
  for (const w of q.welds) row('ריתוך', `a${w.a} (${w.location === 'site' ? 'שטח' : 'מסגריה'})`, `${w.qty}× · ${w.totalLen} מ״מ`);
  t += `<text x="20" y="${H - 14}" class="n">${esc('גיאומטריה בלבד, לפי המודל הנוכחי · משקל פלטות בלבד · אינו שרטוט ייצור מאושר ואינו תכן חוזק')}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Arial, sans-serif" data-sheet="conn">
<style>.t{font:600 13px Arial}.h{font:700 15px Arial}.n{font:12px Arial;fill:#233}.d path{stroke:#0a6a66;stroke-width:.8;fill:none}.d text{font:10px Arial;fill:#0a6a66}</style>
<rect width="${W}" height="${H}" fill="#fff"/><rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="none" stroke="#10243c" stroke-width="1.5"/>
<text x="20" y="40" class="h">${esc(opts.title ?? det.name)} — דף מחבר</text>
${body}${t}</svg>`;
}
