/**
 * כרטיס "ריתוך בין שני חלקים": בוחרים חלק A וחלק B (מרשימה או בלחיצה בתצוגה), התוכנה מציגה את כל קווי המגע/המרווח
 * (בצבע נפרד), ולוחצים על הקווים שבהם יהיה ריתוך. אין גישה לכל קו — לכן הבחירה ידנית.
 */
export interface SeamPart { on: string; label: string }
export interface SeamRow { length: number; gap: number; on: boolean }
export interface SeamCardProps {
  draft: boolean;
  parts: SeamPart[];
  a: string; b: string;
  step: 'A' | 'B' | 'lines';
  setStep: (s: 'A' | 'B' | 'lines') => void;
  setA: (on: string) => void; setB: (on: string) => void;
  rows: SeamRow[];
  onToggle: (i: number) => void;
  onHover: (i: number | null) => void;
  onAll: () => void; onNone: () => void; onDefault: () => void;
  onConfirm?: () => void; onCancel: () => void;
  missing?: string;
}

export function SeamCard(p: SeamCardProps) {
  const sel = rows(p.rows), total = p.rows.filter((r) => r.on).reduce((s, r) => s + r.length, 0), maxGap = Math.max(0, ...p.rows.filter((r) => r.on).map((r) => r.gap));
  return (
    <section className="ss-card seam" data-testid="seam-card" data-step={p.step} dir="rtl">
      <b>{p.draft ? 'ריתוך בין שני חלקים' : 'תפר הריתוך'}</b>
      <div className="seam-parts">
        <label className={p.step === 'A' ? 'on' : ''}><span>חלק A</span>
          <select className="inp" data-testid="seam-a" value={p.a} onChange={(e) => p.setA(e.target.value)} onFocus={() => p.setStep('A')}>
            <option value="">— בחרו —</option>{p.parts.map((x) => <option key={x.on} value={x.on} disabled={x.on === p.b}>{x.label}</option>)}
          </select></label>
        <label className={p.step === 'B' ? 'on' : ''}><span>חלק B</span>
          <select className="inp" data-testid="seam-b" value={p.b} onChange={(e) => p.setB(e.target.value)} onFocus={() => p.setStep('B')}>
            <option value="">— בחרו —</option>{p.parts.map((x) => <option key={x.on} value={x.on} disabled={x.on === p.a}>{x.label}</option>)}
          </select></label>
      </div>
      {p.step !== 'lines' && <small data-testid="seam-hint">{p.step === 'A' ? 'לחצו על החלק הראשון בתצוגה (או בחרו מהרשימה)' : 'לחצו על החלק השני בתצוגה (או בחרו מהרשימה)'}</small>}
      {p.a && p.b && <>
        {!p.rows.length
          ? <small className="bad" data-testid="seam-none">אין מגע או מרווח עבודה (עד 40 מ״מ) בין שני החלקים</small>
          : <>
            <small>קווים אפשריים בסגול · נבחרו בירוק. לחצו על קו בתצוגה או ברשימה.</small>
            <div className="seam-act">
              <button type="button" className="btn small" data-testid="seam-default" onClick={p.onDefault}>ברירת מחדל</button>
              <button type="button" className="btn small" data-testid="seam-all" onClick={p.onAll}>הכל</button>
              <button type="button" className="btn small" data-testid="seam-none-btn" onClick={p.onNone}>נקה</button>
            </div>
            <ol className="seam-list" data-testid="seam-list">
              {p.rows.map((r, i) => (
                <li key={i} className={r.on ? 'on' : ''} onMouseEnter={() => p.onHover(i)} onMouseLeave={() => p.onHover(null)}>
                  <label><input type="checkbox" data-testid={`seam-line-${i}`} checked={r.on} onChange={() => p.onToggle(i)} /> קו {i + 1} · {Math.round(r.length * 10) / 10} מ״מ{r.gap > 0 && <em> · מרווח {Math.round(r.gap * 10) / 10}</em>}</label>
                </li>))}
            </ol>
            <div className="seam-sum" data-testid="seam-sum">נבחרו {sel} קווים · אורך תפר <b dir="ltr">{Math.round(total * 10) / 10}</b> מ״מ{maxGap > 0 && <span className="warn"> · גישור מרווח {Math.round(maxGap * 10) / 10} מ״מ</span>}</div>
          </>}
      </>}
      {p.missing && <small className="bad">{p.missing}</small>}
      <div className="seam-act">
        {p.draft && <button type="button" className="btn primary" data-testid="seam-ok" disabled={!p.rows.some((r) => r.on)} onClick={p.onConfirm}>הוסף ריתוך</button>}
        <button type="button" className="btn" data-testid="seam-cancel" onClick={p.onCancel}>{p.draft ? 'ביטול' : 'סיום'}</button>
      </div>
    </section>
  );
}
const rows = (r: SeamRow[]) => r.filter((x) => x.on).length;
