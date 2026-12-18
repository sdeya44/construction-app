/**
 * Connection Studio 5.0 — סרגל כלים עליון ועץ המחבר.
 * רכיבי תצוגה בלבד: כל פעולה מועברת לפונקציות הקיימות של הסטודיו (chooseTool / addOp / patchOp / delOp …);
 * אין כאן מנוע, חישוב או שינוי מודל נתונים.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

export type TbItem = { id: string; label: string; hint: string; art: ReactNode; disabled?: boolean; on?: boolean; onPick: () => void; testId?: string };
export type TbGroup = { key: string; label: string; icon: ReactNode; items: TbItem[]; note?: string };

/** סרגל כלים אופקי: משפחות כלים עם תפריט משני + פעולות ישירות */
export function StudioToolbar5({ groups, armedGroup, left, right }: { groups: TbGroup[]; armedGroup: string | null; left: ReactNode; right: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const [rt, setRt] = useState(0);
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  const g = groups.find((x) => x.key === open);
  return (
    <nav className="tb5" ref={bar} aria-label="כלי יצירה" data-testid="tb5">
      {left}
      {groups.map((x) => (
        <button key={x.key} className={'tb5-fam' + (open === x.key ? ' open' : '') + (armedGroup === x.key ? ' armed' : '')} data-testid={`tb5-${x.key}`} aria-haspopup="menu" aria-expanded={open === x.key}
          onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(), r = bar.current!.getBoundingClientRect(); setRt(Math.max(4, Math.min(r.right - b.right, r.width - 330))); setOpen(open === x.key ? null : x.key); }}>
          <span className="tb5-ic">{x.icon}</span><span>{x.label}</span><i aria-hidden="true">▾</i>
        </button>
      ))}
      <span className="tb5-sp" />
      {right}
      {g && (
        <div className="tb5-menu" style={{ right: rt }} role="menu" data-testid={`tb5-menu-${g.key}`} aria-label={g.label}>
          <h4>{g.label}</h4>
          {g.note && <p className="tb5-note">{g.note}</p>}
          {g.items.map((it) => (
            <button key={it.id} role="menuitem" className={'tb5-it' + (it.on ? ' on' : '')} disabled={it.disabled} data-testid={it.testId ?? `tb5-it-${it.id}`}
              onClick={() => { it.onPick(); setOpen(null); }}>
              <span className="tb5-art">{it.art}</span>
              <span className="tb5-tx"><b>{it.label}</b><small>{it.hint}</small></span>
            </button>
          ))}
        </div>
      )}
    </nav>
  );
}

export type TreeRow = { id: string; kind: string; title: string; desc: string; group: string; hidden: boolean; bad: boolean; clash: boolean; art: ReactNode; deps: string[]; usedBy: string[]; canRename: boolean; canDup: boolean; name: string };

/** עץ המחבר: קבוצות, בחירה, הסתרה, בידוד, שינוי שם, שכפול, מחיקה, תלויות */
export function ComponentTree5({ rows, parts, sel, isolated, onSelect, onToggle, onIsolate, onRename, onDup, onDel, onUnisolate, onHover }: {
  onHover?: (id: string | null) => void;
  rows: TreeRow[]; parts: { id: string; label: string; hidden: boolean }[]; sel: string | null; isolated: string | null;
  onSelect: (id: string) => void; onToggle: (id: string) => void; onIsolate: (id: string) => void; onRename: (id: string, name: string) => void;
  onDup: (id: string) => void; onDel: (id: string) => void; onUnisolate: () => void;
}) {
  const [q, setQ] = useState('');
  const [ren, setRen] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const groups: string[] = [];
  for (const r of rows) if (!groups.includes(r.group)) groups.push(r.group);
  const match = (r: TreeRow) => !q.trim() || `${r.id} ${r.title} ${r.desc}`.toLowerCase().includes(q.trim().toLowerCase());
  const row = (r: TreeRow) => {
    const s = sel === r.id;
    return (
      <li key={r.id} className={'t5-row' + (s ? ' sel' : '') + (r.hidden ? ' hid' : '') + (r.bad ? ' bad' : '') + (r.clash ? ' clash' : '')} data-testid={`t5-row-${r.id}`} onClick={() => onSelect(r.id)} onMouseEnter={() => onHover?.(r.id)} onMouseLeave={() => onHover?.(null)}>
        <div className="t5-main">
          <span className="t5-art">{r.art}</span>
          <span className="t5-lab"><b><span className="mono">{r.id}</span> · {r.title}</b><small>{r.desc}</small></span>
          <button className="t5-eye" data-testid={`t5-eye-${r.id}`} aria-pressed={r.hidden} title={r.hidden ? 'הצגה' : 'הסתרה'} aria-label={(r.hidden ? 'הצגת ' : 'הסתרת ') + r.id}
            onClick={(e) => { e.stopPropagation(); onToggle(r.id); }}>{r.hidden ? '◌' : '◉'}</button>
        </div>
        {s && (
          <div className="t5-act" onClick={(e) => e.stopPropagation()}>
            {ren === r.id
              ? <form onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('nm') ?? '').trim(); onRename(r.id, v); setRen(null); }}>
                  <input name="nm" autoFocus dir="rtl" defaultValue={r.name} data-testid={`t5-rename-input-${r.id}`} onKeyDown={(e) => { if (e.key === 'Escape') setRen(null); }} aria-label="שם הרכיב" />
                  <button className="btn small primary" data-testid={`t5-rename-ok-${r.id}`}>אישור</button>
                </form>
              : <>
                  <button data-testid={`t5-iso-${r.id}`} onClick={() => onIsolate(r.id)} aria-pressed={isolated === r.id}>בידוד</button>
                  <button data-testid={`t5-ren-${r.id}`} disabled={!r.canRename} title={r.canRename ? 'שינוי שם' : 'שם ניתן לפלטות וזוויתנים בלבד'} onClick={() => setRen(r.id)}>שם</button>
                  <button data-testid={`t5-dup-${r.id}`} disabled={!r.canDup} title={r.canDup ? 'פלטה זהה מעליה' : 'שכפול זמין לפלטות'} onClick={() => onDup(r.id)}>שכפול</button>
                  <button className="danger" data-testid={`t5-del-${r.id}`} onClick={() => onDel(r.id)}>מחיקה</button>
                </>}
            <div className="t5-deps" data-testid={`t5-deps-${r.id}`}>
              <span>תלוי ב: {r.deps.length ? r.deps.join(', ') : '—'}</span>
              <span>משמש את: {r.usedBy.length ? r.usedBy.join(', ') : '—'}</span>
            </div>
          </div>
        )}
      </li>
    );
  };
  return (
    <>
      <div className="t5-head"><strong>עץ המחבר</strong><span className="muted">{rows.length} רכיבים</span></div>
      <input className="inp t5-q" type="search" placeholder="חיפוש רכיב…" aria-label="חיפוש ברכיבי המחבר" data-testid="t5-search" value={q} onChange={(e) => setQ(e.target.value)} />
      {isolated && <div className="t5-iso" data-testid="t5-isobar">מצב בידוד: {isolated} <button data-testid="t5-unisolate" onClick={onUnisolate}>הצג הכול</button></div>}
      <div className="t5-grp" data-testid="t5-g-parts">
        <h4>אלמנטים משתתפים <span>{parts.length}</span></h4>
        <ul>{parts.map((p) => (
          <li key={p.id} className={'t5-row part' + (p.hidden ? ' hid' : '')} data-testid={`t5-part-${p.id}`}>
            <div className="t5-main"><span className="t5-lab"><b>{p.label}</b></span>
              <button className="t5-eye" data-testid={`t5-eye-${p.id}`} aria-pressed={p.hidden} aria-label={(p.hidden ? 'הצגת ' : 'הסתרת ') + p.label} onClick={() => onToggle(p.id)}>{p.hidden ? '◌' : '◉'}</button></div>
          </li>))}</ul>
      </div>
      {groups.map((g) => {
        const list = rows.filter((r) => r.group === g && match(r));
        if (!list.length) return null;
        const c = collapsed.includes(g);
        return (
          <div className="t5-grp" key={g} data-testid={`t5-g-${g}`}>
            <h4 onClick={() => setCollapsed(c ? collapsed.filter((x) => x !== g) : [...collapsed, g])} role="button" aria-expanded={!c} tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCollapsed(c ? collapsed.filter((x) => x !== g) : [...collapsed, g]); } }}>{c ? '▸' : '▾'} {g} <span>{list.length}</span></h4>
            {!c && <ul>{list.map(row)}</ul>}
          </div>
        );
      })}
      {!rows.length && <p className="t5-empty" data-testid="t5-empty">אין עדיין רכיבים. בחרו כלי בסרגל העליון ולחצו על פאה במודל.</p>}
    </>
  );
}
