import { useMemo } from 'react';
import type { CustomDetail, DetailOp } from '../model/types';
import type { DetailResult, Site } from '../geometry/detail';
import { defaultSeam, GAP_MAX, pickOf, seamFrame } from '../geometry/weldSeam';

/**
 * ריתוך פשוט (1.159): לפלטה הנבחרת — שורה לכל חלק שהיא נוגעת בו (האלמנט, המארח, פלטות אחרות).
 * מתג אחד = ריתוך/בלי ריתוך בין שני החלקים (תפר אוטומטי: קווי המגע החיצוניים); גרון a בשדה; "קווים" פותח בחירת קווים ידנית.
 */
export function WeldQuick(p: {
  op: Extract<DetailOp, { k: 'plate' }>; det: CustomDetail; res: DetailResult; site: Site; mainLabel: string;
  addWeld: (op: DetailOp) => void; delWeld: (id: string) => void; patchWeld: (id: string, patch: Record<string, unknown>) => void; openLines: (id: string) => void; nextId: () => string;
}) {
  const { op, det, res, site } = p;
  const legacyTarget = op.ref.on === 'host' ? 'host' : 'main';
  const rows = useMemo(() => {
    const neighbors: { on: string; label: string }[] = [{ on: 'main', label: `האלמנט · ${p.mainLabel}` }];
    if (site.host) neighbors.push({ on: 'host', label: `המארח · ${site.host.label}` });
    for (const [id] of res.plates) if (id !== op.id) { const o = det.ops.find((x) => x.id === id); neighbors.push({ on: id, label: `פלטה ${id}${o?.k === 'plate' && o.name ? ` · ${o.name}` : ''}` }); }
    const out: { on: string; label: string; cands: ReturnType<DetailResult['seamLines']>; weld?: Extract<DetailOp, { k: 'weld' }>; legacy: boolean; len?: number; gap: number }[] = [];
    for (const n of neighbors) {
      let cands: ReturnType<DetailResult['seamLines']> = [];
      try { cands = res.seamLines(op.id, n.on).filter((c) => c.gap <= GAP_MAX); } catch { cands = []; }
      const weld = det.ops.find((o): o is Extract<DetailOp, { k: 'weld' }> => o.k === 'weld' && ((o.part === op.id && (o.to ?? legacyTarget) === n.on) || (o.part === n.on && o.to === op.id)));
      if (!cands.length && !weld) continue;
      const w = weld ? res.conn.welds.find((x) => x.id === `${res.conn.id}.${weld.id}`) : undefined;
      out.push({ ...n, cands, weld, legacy: !!weld && !weld.seam, len: w ? Math.round(w.length) : undefined, gap: cands.length ? Math.min(...cands.map((c) => c.gap)) : NaN });
    }
    return out;
  }, [op, det, res, site, p.mainLabel, legacyTarget]);
  const turnOn = (n: (typeof rows)[number]) => {
    const fr = seamFrame(site.P, site.u, site.a), picks = defaultSeam(n.cands).map((l) => pickOf(fr, l));
    p.addWeld({ k: 'weld', id: p.nextId(), part: op.id, to: n.on, a: '4', site: false, seam: { picks } } as DetailOp);
  };
  if (!rows.length) return null;
  return (
    <div className="wq" data-testid="wq" role="group" aria-label="ריתוך הפלטה">
      <b className="wq-h">ריתוך הפלטה</b>
      {rows.map((r) => (
        <div key={r.on} className={'wq-row' + (r.weld ? ' on' : '')} data-testid={`wq-row-${r.on}`}>
          <label className="wq-sw"><input type="checkbox" checked={!!r.weld} data-testid={`wq-sw-${r.on}`} onChange={(e) => (e.target.checked ? turnOn(r) : r.weld && p.delWeld(r.weld.id))} /><span>{r.label}</span></label>
          {r.weld ? (
            <span className="wq-ctl">
              <input className="inp mono" dir="ltr" inputMode="decimal" aria-label="גרון a" title="גרון a (מ״מ)" data-testid={`wq-a-${r.on}`} defaultValue={r.weld.a} key={r.weld.id + r.weld.a} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== r.weld!.a) p.patchWeld(r.weld!.id, { a: v }); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <small dir="ltr">{r.len !== undefined ? `${r.len} מ״מ` : ''}</small>
              {r.legacy ? <small className="wq-leg" title="ריתוך מהמתכון בלי תפר מפורש">מתכון</small> : <button type="button" className="btn small" data-testid={`wq-lines-${r.on}`} onClick={() => p.openLines(r.weld!.id)}>קווים</button>}
            </span>
          ) : (
            <small className="wq-info">{Number.isNaN(r.gap) ? '' : r.gap === 0 ? 'יש מגע' : `מרווח ${Math.round(r.gap * 10) / 10} מ״מ`}</small>
          )}
        </div>
      ))}
      <p className="muted wq-n">סימון = ריתוך לאורך קווי המגע החיצוניים. "קווים" לבחירה ידנית של קטעי התפר.</p>
    </div>
  );
}
