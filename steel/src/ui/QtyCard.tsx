import { useMemo } from 'react';
import type { CustomDetail } from '../model/types';
import type { DetailResult } from '../geometry/detail';
import { connQuantities, quantitiesCsv } from '../geometry/connQuantities';

/** כרטיס כמויות למחבר הנוכחי: ברגים, פלטות (עם משקל), ריתוכים; הורדת CSV. */
export function QtyCard({ det, res }: { det: CustomDetail; res: DetailResult }) {
  const q = useMemo(() => connQuantities(res, (id) => { const o = det.ops.find((x) => x.id === id) as { name?: string } | undefined; return o?.name || id; }), [det, res]);
  const download = () => {
    const blob = new Blob([quantitiesCsv(q, `כמויות מחבר — ${det.name}`)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `connector-quantities-${det.id.replace(/[^\w-]+/g, '_')}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <details className="ss-card p6-qty" data-testid="p6-qty">
      <summary data-testid="p6-qty-sum">כמויות · {q.boltCount} ברגים · {q.plateKg} ק״ג פלטות · ריתוך {q.weldLen} מ״מ</summary>
      <table className="p6-qty-t" data-testid="p6-qty-table"><tbody>
        {q.bolts.map((b) => <tr key={b.spec + b.location}><td>בורג</td><td dir="ltr">{b.spec}</td><td>{b.location === 'site' ? 'שטח' : 'מסגריה'}</td><td dir="ltr">×{b.qty}</td></tr>)}
        {q.plates.map((p) => <tr key={p.id}><td>פלטה</td><td dir="ltr">{p.id} · {p.w}×{p.h}×{p.t}</td><td>{p.name}</td><td dir="ltr">{p.kg} ק״ג</td></tr>)}
        {q.welds.map((w) => <tr key={`${w.a}${w.location}`}><td>ריתוך</td><td dir="ltr">a{w.a}</td><td>{w.location === 'site' ? 'שטח' : 'מסגריה'}</td><td dir="ltr">{w.qty}× · {w.totalLen} מ״מ</td></tr>)}
      </tbody></table>
      <p className="muted p6-qty-n">כמויות גיאומטריות בלבד · משקל פלטות בלבד · אינו תכן חוזק</p>
      <button type="button" className="btn small" data-testid="p6-qty-csv" onClick={download}>הורדת CSV</button>
    </details>
  );
}
