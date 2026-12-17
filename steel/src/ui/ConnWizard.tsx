import { ConnPreview } from './ConnPreview';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { store, useStore } from '../store';
import { generate } from '../geometry/generate';
import { blankDetail, detailParamValues, detailPresets } from '../geometry/detail';
import { uid } from '../core/ids';
import { applyDetail, ASSIGN_SOURCE_HE, candidates, customParamDefs, detailInfo, readCurrent, resolveAssignmentFor, situationOf, type ConnFamily, type ConnPreset, type ParamDef, type Params } from '../model/connRegistry';
import type { CustomDetail, Project } from '../model/types';
import { Dialog } from './Dialogs';
import { PIC } from './DetailPicker';
import { pickFile } from '../persist/files';
import { filterCands, loadFavs, saveFavs, toggleFav } from './connFavs';

/** בדיקה חיה של פרט מועמד: בונים את המודל עם הפרט ובודקים התנגשויות ושגיאות (גיאומטריה בלבד) */
function evalCandidate(p: Project, next: Project, family: ConnFamily) {
  const PRE: Record<ConnFamily, RegExp> = { knee: /^C\.KB\.|^KB\./, strut: /^C\.RS\d|^RS\d/, base: /^C\.BASE\./, eave: /^C\.EAVE\./, ridge: /^C\.RIDGE/, side: /^C\.SIDE/, roofx: /^(C\.)?BR\.R/, wallx: /^(C\.)?BR\.W/, portal: /^(C\.)?BB\./, cleat: /^C\.PC\.|^CL\./, psplice: /^C\.PS|^PL\./, bsplice: /SPL|splice/i, tbsup: /^(C\.)?TB|^C\.KT/, tbseat: /^(C\.)?TB/, lock: /^(C\.)?LT\./ };
  const pre = PRE[family];
  const d = generate(next);
  const rel = d.issues.filter((i) => (i.severity !== 'info') && (pre.test(i.elementId ?? '') || /אלכסון|תמוכה|בסיס|בורג|שפה|התנגשות/.test(i.message)) && (i.code !== 'CLASH' || pre.test(i.elementId ?? '') || pre.test(i.message.split(' ')[1] ?? '')));
  const clash = d.issues.filter((i) => i.code === 'CLASH' && (pre.test(i.message.split(' ')[1] ?? '') || pre.test(i.message.split(' ')[3] ?? '') || pre.test(i.elementId ?? ''))).length;
  void p;
  return { clash, warn: rel.filter((i) => i.code !== 'CLASH'), errors: d.issues.filter((i) => i.severity === 'error').length };
}

/**
 * אשף החיבורים (1.42): נפתח מכל כפתור "פרט ✎". מצב שזוהה ← פרטים מוצעים (מדורגים, עם סיבה ובדיקה) ← פרמטרים והחלה
 * (החיבור הזה / כל החיבורים באותו מצב). שמירה לספריית החיבורים של הפרויקט הפתוח; פתיחה בסטודיו.
 */
export function ConnWizard() {
  const connId = useStore((s) => s.connWizard ?? null);
  if (!connId) return null;
  return <WizardBody key={connId} connId={connId} />;
}

function WizardBody({ connId }: { connId: string }) {
  const p = useStore((s) => s.project), d = useStore((s) => s.derived);
  const close = () => store.set({ connWizard: null, wizardSite: null });
  const wsite = useStore((s) => s.wizardSite ?? null);
  const sit = useMemo(() => situationOf(p, d, connId, wsite), [p, d, connId, wsite]);
  const cur = sit ? readCurrent(p, sit) : null;
  const cands = useMemo(() => (sit ? candidates(p, sit) : []), [p, sit]);
  const [showAll, setShowAll] = useState(false);
  const [q, setQ] = useState('');
  const [favs, setFavs] = useState<Set<string>>(() => loadFavs());
  const [hov, setHov] = useState<string | null>(null);
  const star = (id: string) => setFavs((f) => { const n = toggleFav(f, id); saveFavs(n); return n; });
  const [sel, setSel] = useState<string>(() => {
    // חזרה מהסטודיו: הפרט שנשמר/הוחל שם נבחר מראש
    const wp = store.state.wizardPick;
    if (wp) { setTimeout(() => store.set({ wizardPick: null }), 0); const c = cands.find((x) => x.id === wp); if (c) return c.id; }
    return cands.find((c) => c.detail === cur?.detail && !c.preset)?.id ?? cands[0]?.id;
  });
  const pick = cands.find((c) => c.id === sel) ?? cands[0];
  const [params, setParams] = useState<Params>(() => ({ ...(cur?.params ?? {}) }));
  const [scope, setScope] = useState<'all' | 'one'>(sit?.oneLabel !== null ? 'one' : 'all'); // REV-F07: כניסה מחיבור מסוים — ברירת המחדל היא החיבור הזה בלבד
  const [check, setCheck] = useState<ReturnType<typeof evalCandidate> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (pick?.preset) setParams({ ...(cur?.params ?? {}), ...pick.preset.params }); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  // פרט מהסטודיו (מתכון v2): שדות דינמיים מההגדרות של הפרט; ערכי המופע הקיימים — רק אם זה הפרט המשויך כרגע
  // פרט מוכן מהספרייה המובנית (שלב 4) — עוד לא בפרויקט; נקרא מהספרייה המובנית
  const detCustom = pick?.studio ? (p.customDetails ?? []).find((x) => `custom:${x.id}` === pick.detail) ?? (pick.fromLib ? detailPresets().find((x) => `custom:${x.id}` === pick.detail) : undefined) : undefined;
  const cdefs = useMemo(() => (detCustom ? customParamDefs(detCustom) : []), [detCustom]);
  const cinfo = useMemo(() => (detCustom && sit?.site ? detailParamValues(d.members, sit.site.key, detCustom, params as Record<string, number>) : null), [detCustom, sit, d, params]);
  useEffect(() => { if (pick?.studio && !pick.preset && sit?.site) setParams(p.detailAssign?.[sit.site.key] === pick.detail.slice(7) ? { ...(p.detailParams?.[sit.site.key] ?? {}) } : {}); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const next = useMemo(() => (sit && pick && pick.fit.status !== 'no' ? applyDetail(p, sit, pick.detail, params, scope) : null), [p, sit, pick, params, scope]);
  useEffect(() => {
    if (!next || !sit) { setCheck(null); return; }
    setBusy(true);
    const t = setTimeout(() => { try { setCheck(evalCandidate(p, next, sit.family)); } finally { setBusy(false); } }, 30);
    return () => clearTimeout(t);
  }, [next]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!sit || !cur) return <Dialog title="אשף חיבורים" onClose={close}><div className="hint">לסוג החיבור הזה אין עדיין סוגי פרט באשף — פתחו את עורך החיבור.</div></Dialog>;
  const dt = detailInfo(p, pick?.detail ?? '');
  const vis = filterCands(showAll ? cands : cands.filter((c) => c.fit.status !== 'no'), q, favs);
  const hc = cands.find((c) => c.id === (hov ?? pick?.id));
  const apply = () => { if (!next) return; store.exec({ label: `אשף חיבורים: ${pick!.title}${scope === 'one' ? ' (מיקום זה)' : ''}`, run: () => next }); close(); };
  const save = () => {
    const name = prompt('שם להגדרה השמורה', `${dt?.title ?? ''} — ${Object.entries(params).filter(([k]) => dt?.params.some((q) => q.key === k)).map(([, v]) => v).join(' / ')}`);
    if (!name) return;
    const pr: ConnPreset = { id: uid('CP'), family: sit.family, detail: pick!.detail, name, params: Object.fromEntries(Object.entries(params).filter(([k]) => dt?.params.some((q) => q.key === k))) };
    store.exec({ label: `הגדרה שמורה: ${name}`, run: (pp) => ({ ...pp, connLibrary: [...(pp.connLibrary ?? []), pr] }) });
  };
  const asg = resolveAssignmentFor(p, sit);
  const asgPreset = asg.presetId ? (p.connLibrary ?? []).find((x) => x.id === asg.presetId) : undefined;
  /** פתיחת הסטודיו מהאשף עם הקשר מלא; בסגירה/החלה חוזרים לאשף */
  const toStudio = (draft: CustomDetail | null) => {
    const key = sit.site?.key ?? sit.assignKey;
    if (!key) return;
    store.set({ connWizard: null, detailStudio: key, studioConn: connId, studioDraft: draft, studioReturn: { connId, site: key } });
  };
  const editInStudio = () => toStudio(pick?.studio && detCustom ? detCustom : null);
  const newInStudio = () => toStudio({ ...blankDetail(), id: `cd-${Date.now().toString(36)}` });
  const makeDefault = () => { if (!pick?.preset) return; const id = pick.preset.id; store.exec({ label: `ברירת מחדל: ${pick.title}`, run: (pp) => ({ ...pp, connDefaults: { ...(pp.connDefaults ?? {}), [sit.family]: id } }) }); };
  const TAG: Record<string, string> = { ok: 'מתאים', warn: 'עם הערה', no: 'לא מתאים' };
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="dialog wiz" role="dialog" aria-label="אשף חיבורים" data-testid="conn-wizard">
        <header><h2>אשף חיבורים <small style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 13 }}>· {sit.title}</small></h2>
          <button className="btn small" data-testid="wiz-library" onClick={() => store.set({ connWizard: null, connLibraryOpen: true })}>הגדרות שמורות לחיבורים</button>
          <button className="icon-btn" onClick={close} aria-label="סגירה">✕</button></header>
        <div className="wiz-body">
          <section className="wiz-col">
            <h3>המצב שזוהה אוטומטית</h3>
            <dl className="kv">{sit.facts.map((f) => <Fragment key={f.k}><dt>{f.k}</dt><dd>{f.v}</dd></Fragment>)}</dl>
            <div className="sum-pills"><span className={`sum-pill${asg.source === 'manual' ? ' warn' : ''}`} data-testid="wiz-source" data-source={asg.source} title="מאיפה נקבע הפרט באתר הזה">מקור השיוך: {ASSIGN_SOURCE_HE[asg.source]}{asgPreset ? ` · ${asgPreset.name}` : ''}{asg.source === 'default' && !asgPreset ? ' (הפרט המובנה)' : ''}</span><span className="sum-pill muted" data-testid="wiz-same">אותו מצב בפרויקט: {sit.sameCount} חיבורים</span>{cur.local && <span className="sum-pill warn">למיקום הזה יש חריג</span>}</div>
            <div className="hint">המצב נקבע מהמודל: סוג המארח, האלמנט והזווית — לא בוחרים סוג חיבור ידנית.</div>
            <h3 style={{ marginTop: 10 }}>הפרט כפי שהוא עכשיו</h3>
            <ConnPreview connId={connId} compact />
            {hc && <div className="wiz-hover" data-testid="wiz-hover">
              <h3>תצוגה מקדימה (איור הפרט) — {hc.title}</h3>
              <div className="wiz-hover-pic">{PIC[hc.pic as keyof typeof PIC]}</div>
              <small>{hc.desc}</small>
              <small className={`fit-${hc.fit.status}`}>{hc.fit.status === 'ok' ? '✓' : hc.fit.status === 'warn' ? '⚠' : '✗'} {hc.fit.reason}</small>
              <div className="hint">איור סכמטי של סוג הפרט — לא שרטוט של החיבור הזה. התוצאה בפועל נבדקת בבדיקה שבעמודה השמאלית אחרי הבחירה.</div>
            </div>}
          </section>
          <section className="wiz-col mid">
            <div className="row" style={{ justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>פרטים מוצעים</h3>
              <div className="seg"><button className={`tbtn${!showAll ? ' on' : ''}`} onClick={() => setShowAll(false)}>מתאימים ({cands.filter((c) => c.fit.status !== 'no').length})</button><button className={`tbtn${showAll ? ' on' : ''}`} data-testid="wiz-all" onClick={() => setShowAll(true)}>הכל ({cands.length})</button></div></div>
            <input className="inp" style={{ width: '100%', marginTop: 8 }} type="search" placeholder="חיפוש פרט (שם, תיאור, סיבה)…" aria-label="חיפוש פרט" data-testid="wiz-search" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="hint" data-testid="wiz-fit-note" style={{ marginTop: 6 }}>"מתאים" לפי סוג החתך, המארח והזווית בלבד — התנגשויות ושגיאות גיאומטריה נבדקות בפועל אחרי הבחירה (עמודה שמאלית).</div>
            {!vis.length && <div className="hint" data-testid="wiz-empty" style={{ marginTop: 8 }}>{q.trim() ? `אין פרט שמתאים ל-"${q.trim()}".` : 'אין פרטים להצגה.'}</div>}
            {vis.map((c) => (
              <div key={c.id} className="wiz-row" onMouseEnter={() => setHov(c.id)} onMouseLeave={() => setHov(null)}>
              <button className={`wiz-star${favs.has(c.id) ? ' on' : ''}`} data-testid={`wiz-fav-${c.id}`} aria-pressed={favs.has(c.id)} aria-label={favs.has(c.id) ? 'הסר ממועדפים' : 'הוסף למועדפים'} title={favs.has(c.id) ? 'הסר ממועדפים' : 'הוסף למועדפים'} onClick={() => star(c.id)}>{favs.has(c.id) ? '★' : '☆'}</button>
              <button className={`wiz-card${c.id === pick?.id ? ' on' : ''}${c.fit.status === 'no' ? ' no' : ''}`} data-testid={`wiz-c-${c.id}`} onFocus={() => setHov(c.id)} onBlur={() => setHov(null)} onClick={() => c.fit.status !== 'no' && setSel(c.id)}>
                <span className="wiz-pic">{PIC[c.pic as keyof typeof PIC]}</span>
                <span className="wiz-txt"><b>{c.title} {c.studio ? <span className="sum-pill" style={{ background: '#f1e9f7', color: '#6b3f8a' }}>מסטודיו</span> : c.preset ? <span className="sum-pill">{c.isDefault ? 'ברירת מחדל ★' : 'שמור'}</span> : <span className="sum-pill muted">מובנה</span>}{c.detail === cur.detail && !c.preset && <span className="sum-pill">נוכחי</span>}</b>
                  <small>{c.desc}</small><small className={`fit-${c.fit.status}`}>{c.fit.status === 'ok' ? '✓' : c.fit.status === 'warn' ? '⚠' : '✗'} {c.fit.reason}</small></span>
                <span className={`sum-pill ${c.fit.status === 'ok' ? '' : c.fit.status === 'warn' ? 'warn' : 'bad'}`}>{TAG[c.fit.status]}</span>
              </button>
              </div>
            ))}
          </section>
          <section className="wiz-col">
            <h3>{pick?.title ?? ''} — פרמטרים ובדיקה</h3>
            {dt?.builtin && dt.params.map((q) => (
              <div className="field" key={q.key}><label>{q.label}</label>
                {q.options
                  ? <select className="inp" data-testid={`wiz-p-${q.key}`} value={String(params[q.key] ?? '')} onChange={(e) => setParams({ ...params, [q.key]: Number(e.target.value) })}>{(() => { const curV = params[q.key]; const has = curV === undefined || curV === '' || q.options!.some((o) => String(o.v) === String(curV)); return (has ? q.options! : [...q.options!, { v: curV as string | number, t: `${q.key === 'boltD' ? `M${curV}` : curV} (ערך קיים, מחוץ לרשימה)` }]).map((o) => <option key={o.v} value={o.v}>{o.t}</option>); })()}</select>
                  : <input className="inp num" data-testid={`wiz-p-${q.key}`} type="number" defaultValue={String(params[q.key] ?? '')} key={`${sel}-${q.key}`} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setParams({ ...params, [q.key]: Math.max(q.min ?? -Infinity, v) }); }} />}
              </div>))}
            {dt?.builtin && !dt.params.length && <div className="hint">לפרט הזה אין פרמטרים.</div>}
            {cdefs.map((q) => {
              const val = cinfo?.values[q.key] ?? 0, dflt = cinfo?.defaults[q.key] ?? 0, own = q.key in params;
              const set = (v: number) => { const x = Math.min(q.max ?? Infinity, Math.max(q.min ?? -Infinity, v)); const n = { ...params }; if (Math.abs(x - dflt) < 1e-9) delete n[q.key]; else n[q.key] = x; setParams(n); };
              return (
                <div className="field" key={q.key} data-testid={`wiz-cf-${q.key}`}><label>{q.label}{q.unit ? ` (${q.unit})` : ''}{own && <span className="sum-pill" style={{ marginInlineStart: 6 }}>שונה</span>}</label>
                  {q.toggle
                    ? <input type="checkbox" checked={val >= 0.5} data-testid={`wiz-p-${q.key}`} onChange={(e) => set(e.target.checked ? 1 : 0)} />
                    : q.options
                      ? <select className="inp" data-testid={`wiz-p-${q.key}`} value={String(val)} onChange={(e) => set(Number(e.target.value))}>{!q.options.some((o) => Number(o.v) === val) && <option value={String(val)}>{val}</option>}{q.options.map((o) => <option key={o.v} value={String(o.v)}>{o.t}</option>)}</select>
                      : <input className="inp num" type="number" data-testid={`wiz-p-${q.key}`} min={q.min} max={q.max} defaultValue={String(Math.round(val * 100) / 100)} key={`${sel}-${q.key}-${Math.round(val * 100)}`} onBlur={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v)) set(v); }} />}
                  {q.hint && <small className="hint">{q.hint}</small>}
                </div>);
            })}
            {pick?.studio && <div className="hint" data-testid="wiz-studio-note">פרט מהסטודיו — המידות והברגים מוגדרים בפרט עצמו. {scope === 'all' ? `יוחל על ${sit.site?.similar.length ?? 0} קצוות דומים.` : 'יוחל על הקצה הזה.'} לעריכה: "פתח בסטודיו".</div>}
            <div className="wiz-check" data-testid="wiz-check">
              {busy ? <div className="hint">בודק…</div> : check && <>
                <div className={check.clash ? 'fit-no' : 'fit-ok'}>● התנגשויות: {check.clash}</div>
                <div className={check.errors ? 'fit-no' : 'fit-ok'}>● שגיאות במודל: {check.errors}</div>
                {check.warn.slice(0, 3).map((w, i) => <div key={i} className="fit-warn">● {w.message}</div>)}
              </>}
              <div className="hint">● בדיקת חוזק — אינה מבוצעת (גיאומטריה בלבד)</div>
            </div>
          </section>
        </div>
        <footer>
          <b>החל על:</b>
          {sit.oneLabel !== null && <label className="ss-radio"><input type="radio" data-testid="wiz-scope-one" checked={scope === 'one'} onChange={() => setScope('one')} />{sit.family === 'knee' ? 'המיקום הזה (כל המסגרות)' : sit.family === 'strut' ? 'שורת התמוכות הזו' : sit.oneLabel ?? 'החיבור הזה'}</label>}
          <label className="ss-radio"><input type="radio" data-testid="wiz-scope-all" checked={scope === 'all'} onChange={() => setScope('all')} />כל החיבורים באותו מצב ({sit.sameCount})</label>
          <span className="hint" style={{ margin: 0 }} data-testid="wiz-scope-count"><b>{scope === 'all' ? `יוחלו ${sit.sameCount} חיבורים (חריגים קיימים נשמרים)` : 'יוחל על חיבור זה בלבד'}</b></span>
          <span style={{ marginInlineStart: 'auto' }} />
          <button className="btn" data-testid="wiz-save" disabled={!pick || pick.fit.status === 'no'} onClick={save}>שמור כהגדרה שמורה</button>
          {pick?.preset && (pick.isDefault ? <span className="sum-pill" data-testid="wiz-is-default">ברירת מחדל ★</span> : <button className="btn" data-testid="wiz-make-default" disabled={pick.fit.status === 'no'} onClick={makeDefault} title="ההגדרה השמורה תוצע ראשונה במצבים מהמשפחה הזו. כדי להחיל אותה על החיבורים הקיימים: &quot;כל החיבורים באותו מצב&quot; ואז החל">קבע כברירת מחדל ★</button>)}
          {sit.site || sit.assignKey ? <>
            <button className="btn" data-testid="wiz-studio" onClick={editInStudio} title={pick?.studio ? `עריכת "${pick.title}" בסטודיו. "שמור כפרט חדש" משאיר את המקור כמו שהוא` : 'עריכת הפרט באתר הזה בסטודיו'}>ערוך בסטודיו ✎</button>
            <button className="btn" data-testid="wiz-studio-new" onClick={newInStudio} title="אין פרט מתאים? בונים פרט חדש לאתר הזה, ובסיום חוזרים לאשף">＋ צור פרט חדש</button>
          </> : <span className="hint" data-testid="wiz-studio-na" style={{ margin: 0 }}>לסוג החיבור הזה אין עריכה בסטודיו (REV-F04: לא פותחים קצה שאינו שלו)</span>}
          <button className="btn primary" data-testid="wiz-apply" disabled={!next} onClick={apply}>החל</button>
        </footer>
      </div>
    </div>
  );
}

/** ספריית החיבורים (פרויקט פתוח): הגדרות שמורות — שינוי שם, מחיקה, ברירת מחדל, ייצוא/ייבוא סטנדרט חברה */
export function ConnLibrary() {
  const open = useStore((s) => !!s.connLibraryOpen);
  const p = useStore((s) => s.project), d = useStore((s) => s.derived);
  if (!open) return null;
  const lib = p.connLibrary ?? [];
  const close = () => store.set({ connLibraryOpen: false });
  const FAM: Record<ConnFamily, string> = { knee: 'אלכסוני עמוד-קורה', strut: 'תמוכות בין הקורות', base: 'בסיסים', eave: 'עמוד-קורה', ridge: 'רכס', side: 'קורה לצד עמוד', roofx: 'קושרות גג', wallx: 'קושרות קיר', portal: 'אגד B', cleat: 'תושבות פטה', psplice: 'חיבורי המשך פטות', bsplice: 'חיבורי המשך קורות/עמודים', tbsup: 'קורה נושאת ↔ עמוד', tbseat: 'קורת גג על קורה נושאת', lock: 'מסבך נעילה' };
  const setLib = (l: ConnPreset[], label: string, extra?: (pp: Project) => Project) => store.exec({ label, run: (pp) => { const n = { ...pp, connLibrary: l }; return extra ? extra(n) : n; } });
  const makeDefault = (x: ConnPreset) => {
    const firstConn = d.connections.find((c) => (x.family === 'knee' ? c.id.startsWith('C.KB.') : x.family === 'strut' ? /^C\.RS\d+\./.test(c.id) : c.type === 'base'));
    const sit = firstConn ? situationOf(p, d, firstConn.id) : null;
    store.exec({ label: `ברירת מחדל: ${x.name}`, run: (pp) => { let n: Project = { ...pp, connDefaults: { ...(pp.connDefaults ?? {}), [x.family]: x.id } }; if (sit) n = applyDetail(n, sit, x.detail, { ...readCurrent(n, sit).params, ...x.params }, 'all'); return n; } });
  };
  const exportLib = () => {
    const blob = new Blob([JSON.stringify({ kind: 'ksp-conn-library', version: 1, presets: lib }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'connection-standard.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importLib = async () => {
    const f = await pickFile('.json'); if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const add: ConnPreset[] = (j.presets ?? []).filter((x: ConnPreset) => x && detailInfo(p, x.detail));
      setLib([...lib, ...add.map((x) => ({ ...x, id: uid('CP') }))], `ייבוא ${add.length} הגדרות חיבור`);
    } catch { store.toast('error', 'קובץ לא תקין'); }
  };
  return (
    <Dialog title="הגדרות שמורות לחיבורים — הפרויקט הפתוח" onClose={close} wide testId="conn-library"
      footer={<><span className="hint" style={{ margin: 0 }}>שינוי בהגדרה חל על הפרויקט הפתוח בלבד. סטנדרט החברה מתעדכן רק בייצוא.</span><span style={{ marginInlineStart: 'auto' }} /><button className="btn" data-testid="cp-import" onClick={importLib}>ייבוא סטנדרט חברה</button><button className="btn" data-testid="cp-export" disabled={!lib.length} onClick={exportLib}>ייצוא סטנדרט חברה</button></>}>
      <div className="hint" data-testid="cp-explain">הגדרה שמורה = פרט (מובנה, או מ"ספריית פרטים") + ערכי הפרמטרים שנבחרו לו. היא אינה פרט בפני עצמה: מחיקת הפרט מספריית הפרטים מסמנת אותה "הפרט חסר בפרויקט". גיאומטריה בלבד — לא תכן חוזק.</div>
      {(Object.keys(FAM) as ConnFamily[]).map((f) => {
        const items = lib.filter((x) => x.family === f);
        return <div key={f} style={{ marginBottom: 12 }}>
          <div className="sum-group">{FAM[f]} ({items.length})</div>
          {!items.length && <div className="hint">אין הגדרות שמורות — שומרים מתוך אשף החיבורים ("שמור כהגדרה שמורה").</div>}
          {items.map((x) => { const t = detailInfo(p, x.detail) ?? { id: x.detail, title: `${x.detail} (הפרט חסר בפרויקט)`, pic: 'flange', params: [] as ParamDef[], builtin: false }; const isDef = p.connDefaults?.[f] === x.id; return (
            <div key={x.id} className="sum-card" data-testid={`lib-${x.id}`}>
              <div className="sum-main" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span>{PIC[t.pic as keyof typeof PIC]}</span>
                <div><input className="inp" style={{ fontWeight: 700, minWidth: 220 }} defaultValue={x.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== x.name) setLib(lib.map((q) => (q.id === x.id ? { ...q, name: v } : q)), 'שינוי שם הגדרה'); }} />
                  <div className="sum-sub">{t.title} · {Object.entries(x.params).map(([k, v]) => `${t.params.find((q) => q.key === k)?.label ?? k}: ${v}`).join(' · ') || 'ללא פרמטרים'}</div></div>
                {isDef && <span className="sum-pill">ברירת מחדל ★</span>}
              </div>
              <div className="row" style={{ gap: 4 }}>
                {!isDef && <button className="btn small" data-testid={`lib-def-${x.id}`} onClick={() => makeDefault(x)}>קבע כברירת מחדל</button>}
                <button className="btn small" onClick={() => setLib([...lib, { ...x, id: uid('CP'), name: `${x.name} (עותק)` }], 'שכפול הגדרה')}>שכפל</button>
                <button className="btn small" data-testid={`lib-del-${x.id}`} onClick={() => setLib(lib.filter((q) => q.id !== x.id), 'מחיקת הגדרה', (pp) => ({ ...pp, connDefaults: Object.fromEntries(Object.entries(pp.connDefaults ?? {}).filter(([, v]) => v !== x.id)) }))}>מחק</button>
              </div>
            </div>); })}
        </div>;
      })}
    </Dialog>
  );
}
