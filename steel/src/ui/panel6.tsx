/**
 * החלונית השמאלית (קונספט 6.1) בתוך הסטודיו המקורי, לפלטה / ברגים / ריתוך / פרופיל:
 * כותרת · תרשים SVG גדול עם מספרים לחיצים · ערכים בקבוצות · עורך מספרי יחיד (−/+, יחידות, קשר, החזרה) · תחתית "לפני/אחרי".
 * העריכה מיידית (Undo של הסטודיו); הביטוי נשמר כעץ — היסט יחסי מול הבסיס, בלי הצטברות.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DetailResult, PlateGeom } from '../geometry/detail';
import { getProfile } from '../profiles/library';
import { len, sub } from '../core/vec';
import type { CustomDetail, DetailOp, Member } from '../model/types';
import { commitText, diffRows, fieldsFor, holePoints, linksOf, patchOf, shapeName, shiftExpr, type F6 } from './panel6Model';

const fmt = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? '—' : String(Math.round(n * 100) / 100));

/* ───────────── תרשימים ───────────── */
const W = 320, H = 210;
function Badge({ x, y, n, on, onClick, label }: { x: number; y: number; n: number; on: boolean; onClick: () => void; label: string }) {
  return (
    <g className={'p6-badge' + (on ? ' on' : '')} transform={`translate(${x},${y})`} role="button" tabIndex={0} aria-label={label} data-testid={`p6-tag-${n}`}
      onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }}>
      <circle r="9" /><text textAnchor="middle" dy="3.6">{n}</text>
    </g>
  );
}
function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return <path className="p6-dim" d={`M${x1} ${y1}L${x2} ${y2}`} markerStart="url(#p6a)" markerEnd="url(#p6a)" />;
}
const Defs = () => <defs><marker id="p6a" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto-start-reverse"><path d="M1 1L7 4L1 7" fill="none" stroke="#0b6f6b" strokeWidth="1.2" /></marker></defs>;

/** פלטה: מתאר אמיתי (כולל קיטומים/צורה), חורים במיקומם, מידות w/h */
export function PlateDiagram({ g, holes, d0, tags, active, pick, title }: { g: PlateGeom; holes: [number, number][]; d0: number; tags: Record<string, number>; active: string | null; pick: (prop: string) => void; title: string }) {
  const s = Math.min(230 / Math.max(g.w, 1), 120 / Math.max(g.h, 1)), cx = W / 2, cy = 92;
  const P = (x: number, y: number) => `${(cx + x * s).toFixed(1)},${(cy - y * s).toFixed(1)}`;
  const wy = cy + (g.h / 2) * s + 22, hx = cx + (g.w / 2) * s + 26;
  return (
    <svg className="p6-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} data-testid="p6-diagram">
      <Defs />
      <path className="p6-shape" d={'M' + g.poly.map(([x, y]) => P(x, y)).join('L') + 'Z'} />
      <path className="p6-axis" d={`M${cx - g.w / 2 * s - 8} ${cy}H${cx + g.w / 2 * s + 8}M${cx} ${cy - g.h / 2 * s - 8}V${cy + g.h / 2 * s + 8}`} />
      {holes.map(([x, y], i) => <circle key={i} className="p6-hole" cx={cx + x * s} cy={cy - y * s} r={Math.max(2.2, (d0 / 2) * s)} />)}
      {tags.w !== undefined && <><Arrow x1={cx - g.w / 2 * s} y1={wy} x2={cx + g.w / 2 * s} y2={wy} /><text className="p6-val" x={cx} y={wy - 5} textAnchor="middle">{fmt(g.w)}</text><Badge x={cx + g.w / 2 * s + 14} y={wy} n={tags.w} on={active === 'w'} onClick={() => pick('w')} label="רוחב" /></>}
      {tags.h !== undefined && <><Arrow x1={hx} y1={cy + g.h / 2 * s} x2={hx} y2={cy - g.h / 2 * s} /><text className="p6-val" x={hx + 6} y={cy} transform={`rotate(-90 ${hx + 6} ${cy})`} textAnchor="middle">{fmt(g.h)}</text><Badge x={hx} y={cy - g.h / 2 * s - 14} n={tags.h} on={active === 'h'} onClick={() => pick('h')} label="גובה" /></>}
      <g className="p6-side" transform={`translate(10 ${H - 34})`}>
        <rect width="62" height={Math.max(3, Math.min(18, g.t * 1.4))} />
        <text x="68" y="12" className="p6-val">עובי {fmt(g.t)}</text>
        {tags.t !== undefined && <Badge x={-1} y={-8} n={tags.t} on={active === 't'} onClick={() => pick('t')} label="עובי" />}
      </g>
      <text className="p6-cap" x={W - 8} y="14" textAnchor="end">חתך סכמטי · צירי הפלטה X→ Y↑</text>
    </svg>
  );
}

/** מערך ברגים: חורים על רקע מתאר הפלטה, מרווחים וקוטר */
export function BoltsDiagram({ g, holes, d0, d, rows, cols, px, py, tags, active, pick }: { g: PlateGeom | null; holes: [number, number][]; d0: number; d: number; rows: number; cols: number; px: number; py: number; tags: Record<string, number>; active: string | null; pick: (prop: string) => void }) {
  const xs = holes.map((h) => h[0]), ys = holes.map((h) => h[1]);
  const bx = g ? g.w / 2 : Math.max(...xs.map(Math.abs), 30) + 25, by = g ? g.h / 2 : Math.max(...ys.map(Math.abs), 30) + 25;
  const s = Math.min(230 / (2 * bx), 130 / (2 * by)), cx = W / 2, cy = 96;
  const P = (x: number, y: number) => `${(cx + x * s).toFixed(1)},${(cy - y * s).toFixed(1)}`;
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return (
    <svg className="p6-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="מערך ברגים" data-testid="p6-diagram">
      <Defs />
      {g && <path className="p6-shape faint" d={'M' + g.poly.map(([x, y]) => P(x, y)).join('L') + 'Z'} />}
      {holes.map(([x, y], i) => <g key={i}><circle className="p6-hole" cx={cx + x * s} cy={cy - y * s} r={Math.max(2.5, (d0 / 2) * s)} /><circle className="p6-bolt" cx={cx + x * s} cy={cy - y * s} r={Math.max(1.8, (d / 2) * s)} /></g>)}
      {cols > 1 && holes.length > 1 && <><Arrow x1={cx + minX * s} y1={cy - minY * s + 20} x2={cx + (minX + px) * s} y2={cy - minY * s + 20} /><text className="p6-val" x={cx + (minX + px / 2) * s} y={cy - minY * s + 16} textAnchor="middle">{fmt(px)}</text>{tags.px !== undefined && <Badge x={cx + (minX + px / 2) * s} y={cy - minY * s + 34} n={tags.px} on={active === 'px'} onClick={() => pick('px')} label="מרווח טורים" />}</>}
      {rows > 1 && holes.length > 1 && <><Arrow x1={cx + maxX * s + 20} y1={cy - minY * s} x2={cx + maxX * s + 20} y2={cy - (minY + py) * s} /><text className="p6-val" x={cx + maxX * s + 16} y={cy - (minY + py / 2) * s} textAnchor="end">{fmt(py)}</text>{tags.py !== undefined && <Badge x={cx + maxX * s + 36} y={cy - (minY + py / 2) * s} n={tags.py} on={active === 'py'} onClick={() => pick('py')} label="מרווח שורות" />}</>}
      {tags.d0 !== undefined && holes[0] && <Badge x={cx + holes[0][0] * s - 18} y={cy - holes[0][1] * s - 14} n={tags.d0} on={active === 'd0'} onClick={() => pick('d0')} label="קוטר חור" />}
      <text className="p6-cap" x={W - 8} y="14" textAnchor="end">{rows}×{cols} · בורג Ø{fmt(d)} · חור Ø{fmt(d0)}</text>
      {maxY === minY && null}
    </svg>
  );
}

/** ריתוך: חתך הגרון (משולש a) ומבט לאורך התפר */
export function WeldDiagram({ a, length, seams, stitch, tags, active, pick, source }: { a: number; length: number | undefined; seams: number; stitch: boolean; tags: Record<string, number>; active: string | null; pick: (prop: string) => void; source: string }) {
  const k = 3.2, leg = Math.max(6, Math.min(40, a * k));
  const x0 = 70, y0 = 120;
  return (
    <svg className="p6-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="ריתוך" data-testid="p6-diagram">
      <Defs />
      <text className="p6-cap" x="10" y="14">חתך הגרון</text>
      <rect className="p6-shape" x={x0 - 40} y={y0} width="130" height="14" />
      <rect className="p6-shape" x={x0} y={y0 - 70} width="14" height="70" />
      <path className="p6-weld" d={`M${x0 + 14} ${y0}h${leg}L${x0 + 14} ${y0 - leg}Z`} />
      <text className="p6-val" x={x0 + 14 + leg + 6} y={y0 - 4}>a = {fmt(a)}</text>
      {tags.a !== undefined && <Badge x={x0 + 14 + leg + 36} y={y0 - 24} n={tags.a} on={active === 'a'} onClick={() => pick('a')} label="גרון" />}
      <text className="p6-cap" x="180" y="14">מבט לאורך התפר</text>
      {stitch
        ? [0, 1, 2, 3].map((i) => <rect key={i} className="p6-weld" x={176 + i * 34} y="100" width="22" height="9" />)
        : <rect className="p6-weld" x="176" y="100" width="132" height="9" />}
      <Arrow x1={176} y1={128} x2={308} y2={128} />
      <text className="p6-val" x="242" y="146" textAnchor="middle" data-testid="p6-weldlen">{length !== undefined ? `L = ${fmt(length)} מ״מ` : 'אין תפר בנוי'}</text>
      {tags.stitchLen !== undefined && <Badge x={312} y={128} n={tags.stitchLen} on={active === 'stitchLen'} onClick={() => pick('stitchLen')} label="אורך קטע" />}
      <text className="p6-cap" x="176" y="176">{source}{seams ? ` · ${seams} קווים` : ''}</text>
    </svg>
  );
}

/** פרופיל: חתך אמיתי מהקטלוג */
export function ProfileDiagram({ member }: { member: Member }) {
  const pr = getProfile(member.profile), o = pr.outline;
  const us = o.outer.map((p) => p.u), vs = o.outer.map((p) => p.v), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
  const s = Math.min(150 / Math.max(u1 - u0, 1), 150 / Math.max(v1 - v0, 1)), cx = W / 2 - ((u0 + u1) / 2) * s, cy = 100 + ((v0 + v1) / 2) * s;
  const path = (r: { u: number; v: number }[]) => 'M' + r.map((p) => `${(cx + p.u * s).toFixed(1)},${(cy - p.v * s).toFixed(1)}`).join('L') + 'Z';
  return (
    <svg className="p6-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`חתך ${member.profile}`} data-testid="p6-diagram">
      <Defs />
      <path className="p6-shape" fillRule="evenodd" d={path(o.outer) + o.holes.map(path).join('')} />
      <Arrow x1={cx + u0 * s} y1={cy - v0 * s + 16} x2={cx + u1 * s} y2={cy - v0 * s + 16} />
      <text className="p6-val" x={cx + ((u0 + u1) / 2) * s} y={cy - v0 * s + 30} textAnchor="middle">{fmt(u1 - u0)}</text>
      <Arrow x1={cx + u1 * s + 16} y1={cy - v0 * s} x2={cx + u1 * s + 16} y2={cy - v1 * s} />
      <text className="p6-val" x={cx + u1 * s + 22} y={cy - ((v0 + v1) / 2) * s} transform={`rotate(-90 ${cx + u1 * s + 22} ${cy - ((v0 + v1) / 2) * s})`} textAnchor="middle">{fmt(v1 - v0)}</text>
      <text className="p6-cap" x={W - 8} y="14" textAnchor="end">חתך סכמטי · {member.profile}</text>
    </svg>
  );
}

/* ───────────── החלונית ───────────── */
export interface Panel6Props {
  op: DetailOp | null;
  member: Member | null;
  memberRole: string;
  title: string;
  det: CustomDetail;
  res: DetailResult;
  patchOp: (id: string, p: Record<string, unknown>) => void;
  select: (id: string) => void;
  setHl: (ids: string[]) => void;
  /** לחיצה ממושכת על "לפני": מציג את מצב הבחירה בלי לכתוב */
  holdBefore: (on: boolean) => void;
  /** מצב פשוט: בלי ביטויים, משתנים וקשרים */
  simple?: boolean;
  /** תוכן נוסף מעל הפוטר (למשל ריתוך מהיר לפלטה) */
  extra?: React.ReactNode;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
}

export function Panel6(p: Panel6Props) {
  const { op, member, res, det } = p;
  const fields = useMemo(() => (op ? fieldsFor(op, det, res) : []), [op, det, res]);
  const fkey = op ? op.id : member ? 'm:' + member.id : '';
  const [active, setActive] = useState<string | null>(null);
  const [before, setBefore] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const base = useRef<{ key: string; expr: string; val: number | undefined } | null>(null);
  const editRef = useRef<HTMLInputElement>(null);
  const seenKey = useRef('');
  // בחירה חדשה: תמונת "לפני" של שדות הרכיב, והאפסת העורך
  useEffect(() => {
    if (seenKey.current === fkey) return;
    seenKey.current = fkey;
    setBefore(Object.fromEntries(fields.map((f) => [f.key, f.expr])));
    const first = fields.find((f) => f.tag !== undefined) ?? null;
    setActive(first?.key ?? null); base.current = null;
  }, [fkey, fields]);
  const cur = fields.find((f) => f.key === active) ?? null;
  // טקסט העורך עוקב אחרי הערך הנוכחי של השדה הפעיל (אלא אם המשתמש באמצע הקלדה)
  const [held, setHeld] = useState(false);
  const hold = (on: boolean) => { setHeld(on); p.holdBefore(on); };
  const typing = useRef(false);
  // התחתית הדביקה של החלונית יושבת מעל כרטיס "שמירה והחלה" הדביק (גובהו נמדד)
  const rootRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const aside = rootRef.current?.closest('.studio-side') as HTMLElement | null, sv = aside?.querySelector('.ss-save') as HTMLElement | null;
    if (!aside || !sv) return;
    const set = () => aside.style.setProperty('--p6-save', sv.offsetHeight + 4 + 'px');
    set(); const ro = new ResizeObserver(set); ro.observe(sv); return () => ro.disconnect();
  });
  useEffect(() => { if (!typing.current) setText(cur?.expr ?? ''); }, [cur?.key, cur?.expr]);
  const errs = op ? Object.entries(res.errors).filter(([k]) => k === op.id || k.startsWith(op.id + '.') || (cur && (k === cur.target || k.startsWith(cur.target + '.')))).map(([, v]) => v) : [];
  const apply = (f: F6, value: string) => { p.patchOp(f.target, patchOf(f, p.det.ops.find((o) => o.id === f.target), value)); };
  const arm = (f: F6) => { if (!base.current || base.current.key !== f.key) base.current = { key: f.key, expr: f.expr, val: f.num }; };
  const pickField = (f: F6) => { typing.current = false; setActive(f.key); base.current = null; requestAnimationFrame(() => editRef.current?.select()); };
  const commit = () => {
    if (!cur || cur.kind === 'select' || cur.kind === 'toggle') return;
    typing.current = false;
    if (text.trim() === cur.expr.trim()) return;
    arm(cur);
    apply(cur, cur.kind === 'text' ? text : commitText(text, cur.expr, cur.num));
  };
  const nudge = (dir: 1 | -1, big: boolean) => {
    if (!cur || cur.num === undefined) return;
    arm(cur);
    const b = base.current!, step = cur.step * (big ? 10 : 1);
    let next = (cur.num) + dir * step;
    if (cur.min !== undefined) next = Math.max(cur.min, next);
    if (cur.max !== undefined) next = Math.min(cur.max, next);
    typing.current = false;
    apply(cur, b.val === undefined ? String(next) : shiftExpr(b.expr, b.val, next));
  };
  const restore = () => { if (!cur) return; const was = before[cur.key] ?? cur.expr; typing.current = false; apply(cur, was); base.current = null; };

  /* ───── רכיב: פרופיל ───── */
  if (member && !op) {
    const pr = getProfile(member.profile), L = Math.round(len(sub(member.end, member.start)));
    return (
      <section className="ss-card p6" data-testid="p5" data-kind="profile" data-p6="1">
        <header className="p6-head"><b>{p.memberRole} · פרופיל</b><span className="mono" dir="ltr">{member.profile}</span></header>
        <ProfileDiagram member={member} />
        <dl className="p6-ro"><dt>חומר</dt><dd>{member.material}</dd><dt>אורך</dt><dd dir="ltr">{L} מ״מ</dd><dt>משפחה</dt><dd>{pr.family}</dd>
          {Object.entries(pr.dims).slice(0, 6).map(([k, v]) => <span key={k} className="p6-ro-i"><dt>{k}</dt><dd dir="ltr">{fmt(v as number)}</dd></span>)}</dl>
        <p className="muted">החתך והזווית הם נתוני האלמנט במודל הראשי — עורכים אותם בעורך האלמנט, והמחבר נבנה מחדש לפיהם (אין כאן מקור נתונים כפול).</p>
      </section>
    );
  }
  if (!op) return null;

  const g = res.plates.get(op.id) ?? null;
  const tags: Record<string, number> = Object.fromEntries(fields.filter((f) => f.tag !== undefined).map((f) => [f.prop, f.tag!]));
  const groups = [...new Set(fields.map((f) => f.group))];
  const links = op.k === 'plate' ? linksOf(det, op.id) : null;
  let diagram: React.ReactNode = null;
  if (op.k === 'plate' && g) {
    const hs = links!.holes[0], pts = hs ? holePoints(res, hs, g) : [], d0 = hs ? res.values[`${hs.id}.d0`] ?? 18 : 18;
    diagram = <PlateDiagram g={g} holes={pts} d0={d0} tags={tags} active={cur?.prop ?? null} pick={(prop) => { const f = fields.find((x) => x.prop === prop); if (f) pickField(f); }} title={`פלטה ${op.id}`} />;
  } else if (op.k === 'bolts') {
    const h = det.ops.find((o): o is Extract<DetailOp, { k: 'holes' }> => o.k === 'holes' && o.id === op.holes), pg = h ? res.plates.get(h.ref.on) ?? null : null;
    if (h && pg) {
      const pts = holePoints(res, h, pg), v = res.values;
      diagram = <BoltsDiagram g={pg} holes={pts} d0={v[`${h.id}.d0`] ?? 18} d={v[`${op.id}.d`] ?? 16} rows={Math.max(1, Math.round(Number(fields.find((f) => f.prop === 'rows')?.num ?? 1)))} cols={Math.max(1, Math.round(Number(fields.find((f) => f.prop === 'cols')?.num ?? 1)))} px={v[`${h.id}.px`] ?? 0} py={v[`${h.id}.py`] ?? 0} tags={tags} active={cur?.prop ?? null} pick={(prop) => { const f = fields.find((x) => x.prop === prop); if (f) pickField(f); }} />;
    }
  } else if (op.k === 'weld') {
    const w = res.conn.welds.find((x) => x.id.endsWith('.' + op.id)), a = res.values[`${op.id}.a`] ?? Number(op.a);
    const source = w?.seam ? 'מקור האורך: קווי תפר שנבחרו' : op.len ? 'מקור האורך: ערך מפורש' : 'מקור האורך: נגזר מהפלטה/מגע';
    diagram = <WeldDiagram a={Number.isFinite(a) ? a : 4} length={w?.length} seams={w?.seam?.length ?? 0} stitch={!!op.stitch} tags={tags} active={cur?.prop ?? null} pick={(prop) => { const f = fields.find((x) => x.prop === prop); if (f) pickField(f); }} source={source} />;
  }
  const diffs = diffRows(before, fields);
  const summary = op.k === 'plate' && g ? `${fmt(g.w)}×${fmt(g.h)}×${fmt(g.t)} · ${shapeName(op.shape)}` : op.k === 'bolts' ? `${res.conn.bolts.filter((b) => b.id.startsWith(`${res.conn.id}.${op.id}.`)).length} ברגים` : op.k === 'weld' ? `${fmt(res.conn.welds.find((x) => x.id.endsWith('.' + op.id))?.length)} מ״מ` : '';
  const refs = cur ? (cur.expr.match(/[A-Za-z_][A-Za-z0-9_.]*/g) ?? []).filter((t) => t in res.values) : [];

  return (
    <section ref={rootRef} className="ss-card p6" data-testid="p5" data-kind={op.k === 'plate' ? 'plate' : op.k === 'bolts' ? 'bolts' : op.k === 'weld' ? 'weld' : 'other'} data-p6="1" data-mode={p.simple ? 'simple' : 'adv'}
      onMouseEnter={() => p.setHl([op.id])} onMouseLeave={() => p.setHl([])}>
      <header className="p6-head"><b>{p.title}</b><span className="mono" dir="ltr">{op.id}</span><em data-testid="p6-summary" dir="ltr">{summary}</em></header>
      {diagram ?? <p className="muted">אין תרשים לרכיב זה — העריכה המלאה בכרטיס הפעולה שמתחת.</p>}
      {groups.map((gr) => (
        <fieldset key={gr} className="p6-grp"><legend>{gr}</legend>
          <div className="p6-chips">
            {fields.filter((f) => f.group === gr).map((f) => f.kind === 'select' ? (
              <label key={f.key} className="p6-sel"><span>{f.label}</span><select className="inp" data-testid={`p6-sel-${f.prop}`} value={f.expr} onChange={(e) => apply(f, e.target.value)}>{f.opts!.map((o) => <option key={o}>{o}</option>)}</select></label>
            ) : f.kind === 'toggle' ? (
              <div key={f.key} className="p6-sel"><span>{f.label}</span><div className="p6-seg" role="group" aria-label={f.label}>{f.opts!.map((o, i) => <button key={o} type="button" className={f.expr === String(i) ? 'on' : ''} data-testid={`p6-tg-${f.prop}-${i}`} aria-pressed={f.expr === String(i)} onClick={() => apply(f, String(i))}>{o}</button>)}</div></div>
            ) : (
              <button key={f.key} type="button" className={'p6-chip' + (active === f.key ? ' on' : '') + (res.errors[`${f.target}.${f.prop}`] ? ' bad' : '')} data-testid={`p6-chip-${f.prop}`} aria-pressed={active === f.key} onClick={() => pickField(f)}>
                {f.tag !== undefined && <i>{f.tag}</i>}<span>{f.label}</span><b dir="ltr">{f.kind === 'text' ? (f.expr || '—') : fmt(f.num)}</b>{f.unit && <small>{f.unit}</small>}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      {cur && (
        <div className="p6-edit" data-testid="p6-editor">
          <label htmlFor="p6-in">{cur.label}{cur.unit ? ` (${cur.unit})` : ''}</label>
          <div className="p6-row">
            {cur.kind !== 'text' && <button type="button" className="btn small" data-testid="p6-minus" aria-label="הפחתה" onClick={(e) => nudge(-1, e.shiftKey)}>−</button>}
            <input id="p6-in" ref={editRef} className="inp mono" dir={cur.kind === 'text' ? 'rtl' : 'ltr'} data-testid="p6-edit" value={text} spellCheck={false}
              onChange={(e) => { typing.current = true; setText(e.target.value); }} onBlur={commit}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') { e.stopPropagation(); typing.current = false; setText(cur.expr); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey); } e.stopPropagation(); }} />
            {cur.kind !== 'text' && <button type="button" className="btn small" data-testid="p6-plus" aria-label="הגדלה" onClick={(e) => nudge(1, e.shiftKey)}>+</button>}
            <button type="button" className="btn small" data-testid="p6-restore" title="החזרת הערך שהיה בבחירה" disabled={(before[cur.key] ?? cur.expr) === cur.expr} onClick={restore}>↺</button>
          </div>
          <div className="p6-info" data-testid="p6-info">
            {cur.num !== undefined && <span>= <bdi dir="ltr"><b>{fmt(cur.num)}</b> {cur.unit}</bdi></span>}
            {cur.min !== undefined && <span>טווח: מ-<bdi dir="ltr">{cur.min}</bdi>{cur.max !== undefined && <> עד <bdi dir="ltr">{cur.max}</bdi></>}</span>}
            {cur.hint && <span>{cur.hint}</span>}
            {!p.simple && refs.length > 0 && <span>קשור ל: {refs.slice(0, 4).map((r) => <bdi key={r} dir="ltr" className="mono">{r}={fmt(res.values[r])} </bdi>)}</span>}
            {!p.simple && !/^-?\d+(\.\d+)?$/.test(cur.expr.trim()) && cur.expr !== '' && cur.kind !== 'text' && <span>ביטוי מקושר — מספר שתקלידו יישמר כהיסט</span>}
          </div>
        </div>
      )}
      {!p.simple && links && (links.holes.length + links.bolts.length + links.welds.length > 0) && (
        <div className="p6-links" data-testid="p6-links"><b>קשרים</b>
          {[...links.holes.map((o) => [o.id, 'חורים']), ...links.bolts.map((o) => [o.id, 'ברגים']), ...links.welds.map((o) => [o.id, 'ריתוך'])].map(([id, t]) => <button key={id} type="button" className="p6-link" data-testid={`p6-link-${id}`} onClick={() => p.select(id!)}>{t} {id}</button>)}
        </div>
      )}
      {p.extra}
      <footer className="p6-foot" data-testid="p6-foot">
        {errs.length > 0 && <ul className="p6-errs" data-testid="p6-errs">{errs.slice(0, 3).map((e, i) => <li key={i}>{e}</li>)}</ul>}
        {diffs.length > 0
          ? <details className="p6-diffs" open={diffs.length <= 3}><summary data-testid="p6-diffsum">שינויים · {diffs.length}</summary><ul className="p6-diff" data-testid="p6-diff">{diffs.map((d) => <li key={d.label}><span>{d.label}</span><s dir="ltr">{d.from}</s> <b dir="ltr">{d.to}</b></li>)}</ul></details>
          : <p className="muted p6-nochg" data-testid="p6-nochg">אין שינויים מאז הבחירה · עריכה מיידית · Ctrl+Z מחזיר</p>}
        <div className="p6-acts">
          <button type="button" className="btn small" data-testid="p6-before" disabled={diffs.length === 0 && !held} title="החזיקו לחוץ: המודל מציג את המצב שלפני השינוי"
            onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); hold(true); }} onPointerUp={() => hold(false)} onPointerCancel={() => hold(false)} onLostPointerCapture={() => hold(false)} onBlur={() => hold(false)}>לפני השינוי (החזקה)</button>
          <button type="button" className="btn small" data-testid="p6-undo" disabled={!p.canUndo} onClick={p.undo}>↶ בטל</button>
          <button type="button" className="btn small" data-testid="p6-redo" onClick={p.redo}>↷ שחזר</button>
        </div>
      </footer>
    </section>
  );
}
