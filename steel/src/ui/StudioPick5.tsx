/**
 * Connection Studio 5.0 — כרטיס הבחירה (פאה/קצה/נקודה) ופאנל מאפיינים דינמי לפי סוג הרכיב.
 * תצוגה ועריכה דרך `patch` הקיים של הסטודיו; בלי מנוע, חישוב או מודל נתונים חדשים.
 */
import { useState } from 'react';
import type { DetailResult } from '../geometry/detail';
import { getProfile } from '../profiles/library';
import { len, sub } from '../core/vec';
import type { DetailOp, Member } from '../model/types';
import type { Act5, PickMode, Picked5 } from './studioPick5';

const MODE_NAME: Record<PickMode, string> = { face: 'פאה', edge: 'קצה', point: 'נקודה' };
const fmt = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? '—' : String(Math.round(n * 100) / 100));

/** כרטיס הבחירה: מה נבחר, פעולות מתאימות, ותצוגה מקדימה עם אישור/ביטול */
export function Pick5Card({ mode, pk, acts, act, setAct, run, clear }: { mode: PickMode; pk: Picked5 | null; acts: Act5[]; act: string | null; setAct: (id: string | null) => void; run: (a: Act5) => void; clear: () => void }) {
  const item = pk ? (pk.face ?? pk.edge ?? pk.point) : null;
  const cur = acts.find((a) => a.id === act);
  return (
    <section className="ss-card pk5" data-testid="pk5" data-mode={mode} aria-live="polite">
      <h4>בחירת {MODE_NAME[mode]}{pk && <button className="pk5-x" data-testid="pk5-clear" onClick={clear} aria-label="ניקוי הבחירה">✕</button>}</h4>
      {!pk || !item
        ? <p className="muted" data-testid="pk5-empty">{mode === 'face' ? 'רחפו על פאה במודל — היא תודגש. לחיצה בוחרת אותה.' : mode === 'edge' ? 'רחפו ליד קצה — הוא יודגש. לחיצה בוחרת אותו.' : 'רחפו ליד קודקוד או מרכז — הוא יודגש. לחיצה בוחרת אותו.'}</p>
        : <>
            <p className="pk5-lab" data-testid="pk5-label">{item.label}</p>
            <dl className="pk5-info">
              {pk.edge && <><dt>אורך</dt><dd>{fmt(pk.edge.length)} מ״מ</dd></>}
              {pk.face?.area !== undefined && <><dt>שטח</dt><dd>{fmt(pk.face.area)} מ״מ²</dd></>}
              {pk.point && <><dt>מיקום</dt><dd dir="ltr">{fmt(pk.point.p.x)}, {fmt(pk.point.p.y)}, {fmt(pk.point.p.z)}</dd></>}
              {pk.adjFaces.length > 0 && <><dt>פאות סמוכות</dt><dd>{pk.adjFaces.map((f) => f.label.split(' · ').slice(-2).join(' · ')).join(' | ')}</dd></>}
            </dl>
            {!acts.length && <p className="muted" data-testid="pk5-noact">אין פעולה ליצירה על {pk.face?.kind === 'side' ? 'פאת עובי' : 'בחירה זו'} — לשימוש בהקשר אחר בחרו פאה/קצה אחר.</p>}
            {!cur && acts.map((a) => <button key={a.id} className="btn small pk5-act" data-testid={`pk5-act-${a.id.split(':')[0]}`} title={a.hint} onClick={() => setAct(a.id)}>{a.label}</button>)}
            {cur && <div className="pk5-prev" data-testid="pk5-preview"><b>תצוגה מקדימה: {cur.label}</b><span>{cur.preview.note}</span>
              <div><button className="btn small primary" data-testid="pk5-ok" onClick={() => run(cur)}>אישור</button> <button className="btn small" data-testid="pk5-cancel" onClick={() => setAct(null)}>ביטול</button></div></div>}
          </>}
    </section>
  );
}

function Num5({ label, value, onCommit, vkey, res, testId, text }: { label: string; value: string; onCommit: (v: string) => void; vkey?: string; res: DetailResult; testId: string; text?: boolean }) {
  const [v, setV] = useState(value), [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setV(value); }
  const err = vkey ? res.errors[vkey] : undefined;
  return (
    <label className={'p5-f' + (err ? ' bad' : '')}>
      <span>{label}</span>
      <input className="inp mono" dir={text ? 'rtl' : 'ltr'} value={v} data-testid={testId} aria-label={label} spellCheck={false} onChange={(e) => setV(e.target.value)}
        onBlur={() => { if (v !== value) onCommit(v); }} onKeyDown={(e) => { if (e.key === 'Enter') { (e.currentTarget as HTMLInputElement).blur(); } if (e.key === 'Escape') { setV(value); } }} />
      <small>{err ?? (vkey && res.values[vkey] !== undefined ? '= ' + fmt(res.values[vkey]) : '')}</small>
    </label>
  );
}

/** מאפיינים לפי סוג הרכיב: פלטה · ברגים · ריתוך · פרופיל. שדות מחוברים ל-`patch` הקיים. */
export function Props5({ op, title, res, patch, member, memberRole }: { op: DetailOp | null; title: string; res: DetailResult; patch: (p: Record<string, unknown>) => void; member: Member | null; memberRole: string }) {
  if (member && !op) {
    const pr = getProfile(member.profile), L = Math.round(len(sub(member.end, member.start)));
    return (
      <section className="ss-card p5" data-testid="p5" data-kind="profile">
        <h4>{memberRole} · פרופיל</h4>
        <dl className="pk5-info"><dt>חתך</dt><dd>{member.profile}</dd><dt>חומר</dt><dd>{member.material}</dd><dt>אורך</dt><dd>{L} מ״מ</dd><dt>משפחה</dt><dd>{pr.family}</dd>
          {pr.dims.h !== undefined && <><dt>גובה</dt><dd>{pr.dims.h} מ״מ</dd></>}{pr.dims.b !== undefined && <><dt>רוחב</dt><dd>{pr.dims.b} מ״מ</dd></>}{pr.dims.tf !== undefined && <><dt>אגף</dt><dd>{pr.dims.tf} מ״מ</dd></>}{pr.dims.tw !== undefined && <><dt>ווב</dt><dd>{pr.dims.tw} מ״מ</dd></>}</dl>
        <p className="muted">הפרופיל נקבע מחוץ לסטודיו (בעורך האלמנט); כאן לקריאה בלבד.</p>
      </section>
    );
  }
  if (!op) return null;
  const k = (f: string) => `${op.id}.${f}`;
  if (op.k === 'plate') return (
    <section className="ss-card p5" data-testid="p5" data-kind="plate">
      <h4>{title} · פלטה <span className="mono">{op.id}</span></h4>
      <div className="p5-grid">
        <Num5 label="שם" value={op.name ?? ''} text testId="p5-name" res={res} onCommit={(v) => patch({ name: v || undefined })} />
        {op.shape !== 'stiff' && <Num5 label={op.shape === 'round' ? 'קוטר' : 'רוחב'} value={op.w} vkey={k('w')} res={res} testId="p5-w" onCommit={(v) => patch({ w: v })} />}
        {op.shape !== 'stiff' && op.shape !== 'round' && <Num5 label="גובה" value={op.h} vkey={k('h')} res={res} testId="p5-h" onCommit={(v) => patch({ h: v })} />}
        <Num5 label="עובי" value={op.t} vkey={k('t')} res={res} testId="p5-t" onCommit={(v) => patch({ t: v })} />
        <Num5 label="היסט" value={op.off} vkey={k('off')} res={res} testId="p5-off" onCommit={(v) => patch({ off: v })} />
        <Num5 label="סיבוב °" value={op.spin} vkey={k('spin')} res={res} testId="p5-spin" onCommit={(v) => patch({ spin: v })} />
      </div>
      <p className="muted p5-on">יושבת על {op.ref.on === 'main' ? 'האלמנט' : op.ref.on === 'host' ? 'המארח' : op.ref.on} · פאה {op.ref.face.startsWith('skin:') ? Number(op.ref.face.split(':')[3]) + 1 : op.ref.face}</p>
    </section>
  );
  if (op.k === 'bolts') {
    const n = res.conn.bolts.filter((b) => b.id.startsWith(`${res.conn.id}.${op.id}.`)).length;
    return (
      <section className="ss-card p5" data-testid="p5" data-kind="bolts">
        <h4>{title} <span className="mono">{op.id}</span></h4>
        <div className="p5-grid">
          <Num5 label="קוטר d" value={op.d} vkey={k('d')} res={res} testId="p5-d" onCommit={(v) => patch({ d: v })} />
          <label className="p5-f"><span>דרגה</span><select className="inp" data-testid="p5-grade" value={op.grade} onChange={(e) => patch({ grade: e.target.value })}><option>8.8</option><option>10.9</option><option>5.6</option></select></label>
          <label className="p5-f"><span>מקום</span><select className="inp" data-testid="p5-site" value={op.site ? '1' : '0'} onChange={(e) => patch({ site: e.target.value === '1' })}><option value="1">באתר</option><option value="0">בסדנה</option></select></label>
        </div>
        <p className="muted p5-on">{n} ברגים · קבוצת חורים {op.holes}</p>
      </section>
    );
  }
  if (op.k === 'weld') {
    const w = res.conn.welds.find((x) => x.id.endsWith('.' + op.id));
    return (
      <section className="ss-card p5" data-testid="p5" data-kind="weld">
        <h4>{title} <span className="mono">{op.id}</span></h4>
        <div className="p5-grid">
          <Num5 label="גודל a" value={op.a} vkey={k('a')} res={res} testId="p5-a" onCommit={(v) => patch({ a: v })} />
          <Num5 label="אורך (ריק = לפי הפלטה)" value={op.len ?? ''} vkey={k('len')} res={res} testId="p5-len" onCommit={(v) => patch({ len: v.trim() ? v : undefined })} />
          <label className="p5-f"><span>מקום</span><select className="inp" data-testid="p5-wsite" value={op.site ? '1' : '0'} onChange={(e) => patch({ site: e.target.value === '1' })}><option value="1">באתר</option><option value="0">בסדנה</option></select></label>
        </div>
        <p className="muted p5-on">{w ? `אורך בפועל ${fmt(w.length)} מ״מ · בין ${w.between.join(' ⇄ ')}` : 'הריתוך אינו נבנה (בדקו יעד/פלטה)'} · חלק {op.part}</p>
      </section>
    );
  }
  return (
    <section className="ss-card p5" data-testid="p5" data-kind="other"><h4>{title} <span className="mono">{op.id}</span></h4><p className="muted">עריכה מלאה בכרטיס הפעולה שמתחת.</p></section>
  );
}
