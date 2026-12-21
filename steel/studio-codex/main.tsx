import { createRoot } from 'react-dom/client'
import { useMemo, useReducer } from 'react'
import { assess } from './assessment'
import type { ConnectorDoc, JointDTO } from '../studio-core/contract'
import type { CatalogApi } from './mock'
import './style.css'
import { Editor } from './Editor'
import { Handoff } from './Handoff'
import { createEngineStudio } from '../studio-core/engine-adapter'
import type { StudioApi } from '../studio-core/contract'

type State = {
  joint?: string
  draft?: ConnectorDoc
  mode?: 'new' | 'edit' | 'copy' | 'userEdit'
  query: string
  all: boolean
  copyId?: string
  name: string
  message: string
  dirty: boolean
}
const initial: State = { query: '', all: false, name: '', message: '', dirty: false }
const statuses = { none: 'ללא מחבר', has: 'מחובר', warning: 'מחובר עם אזהרות', error: 'נדרש תיקון' }

function Profiles({ joint }: { joint: Pick<JointDTO,'main'|'host'> }) {
  return <small><bdi>{joint.main.profile}</bdi> · <bdi>{joint.host?.profile ?? 'קצה חופשי'}</bdi></small>
}

function Studio({ api }: { api: CatalogApi & Pick<StudioApi, 'build' | 'review' | 'bodies' | 'deleteConnector' | 'resetConnector' | 'hiddenCount' | 'restoreHidden'> }) {
  const [s, set] = useReducer((state: State, patch: Partial<State>) =>
    ({ ...state, message: '', ...patch }), initial)
  const d = s.draft
  const review = useMemo(() => d && s.joint ? assess(api.build,s.joint,d) : null,[api,d,s.joint])
  const context = useMemo(() => { try { return d && s.joint ? api.bodies(s.joint,d).filter(b => b.role==='main' || b.role==='host') : [] } catch { return [] } },[api,d,s.joint])
  const joints = api.listJoints()
  const j = joints.find(row => row.id === s.joint)
  const items = j ? api.listConnectors(j.id) : []
  const catalogStatus = useMemo(() => {
    const states = new Map<string,'error'|'warning'|'has'>()
    if (!s.joint || d) return states
    for (const item of api.listConnectors(s.joint)) {
      if (!item.fits) continue
      const doc = api.getConnector(item.id)
      if (doc) states.set(item.id,assess(api.build,s.joint,doc).status)
    }
    return states
  },[api,s.joint,d])
  const applied = j && api.getApplied(j.id)
  const visible = items.filter(c => (s.all || c.fits) && c.name.includes(s.query.trim()))
  const invalid = !s.name.trim() ? 'נדרש שם חדש' :
    items.some(c => c.name.trim() === s.name.trim()) ? 'השם כבר קיים בספרייה' : ''
  function navigate(patch: Partial<State>) {
    if (s.dirty && !confirm('לצאת בלי לשמור את השינויים?')) return
    set({ ...initial, joint: undefined, draft: undefined, mode: undefined, copyId: undefined, ...patch })
  }
  function attempt(action: () => void) {
    try { action() } catch { set({ message: 'הפעולה נכשלה. יש לבדוק את האחסון בדפדפן.' }) }
  }
  function open(id: string, mode: 'new' | 'copy' | 'userEdit') {
    const draft = api.getConnector(id)
    if (draft) set({ draft, mode, copyId: undefined, dirty: false })
  }
  return <>
    <header><strong><span aria-hidden="true">◈</span> סטודיו מחברים</strong>
      <small>סביבת הדגמה</small></header>
    <main className={d ? "workspace" : undefined}>
      {j && <nav><button onClick={() => navigate({})}>→ כל המפגשים</button>
        {d && <button onClick={() => navigate({ joint: j.id })}>ספריית המחברים</button>}</nav>}
      <p className="step">{!j ? 'שלב 1 · בחירת מפגש' : !d ? 'שלב 2 · ספריית מחברים' :
        s.mode === 'copy' ? 'שכפול ועריכה' : s.mode === 'userEdit' ? 'עריכת מחבר' : s.mode === 'edit' ? 'עריכת חיבור קיים' : 'חיבור חדש'}</p>
      <h1>{j?.label ?? 'מפגשים'}</h1>
      {j && <Profiles joint={j}/>}
      {j && !(Math.abs(j.angleDeg) <= 360) && <small className="angleNote">זווית המפגש לא תקינה בנתוני המקור</small>}
      {s.message && <p role="status">{s.message}</p>}
      {!j ? <>
        <p>{joints.length} מפגשים · {joints.filter(row => row.status !== 'none').length} עם חיבור · {joints.filter(row => row.status === 'error').length} לתיקון</p>
        <section>{joints.map((row, i) => <button className="row" key={row.id}
          onClick={() => navigate({ joint: row.id })}>
          <span className="number">{String(i+1).padStart(2,'0')}</span>
          <span><strong>{row.label}</strong><Profiles joint={row}/></span>
          <small>{Math.abs(row.angleDeg) <= 360 ? <bdi>{+row.angleDeg.toFixed(3)}°</bdi> : 'זווית לא תקינה'}</small>
          <span className={row.status}>{statuses[row.status]}</span><span>←</span>
        </button>)}</section>
      </> : d && review ? <>
        <Editor doc={d} review={review} context={context} change={(draft,dirty) => set({ draft,dirty })}>
          {(s.mode === 'copy' || s.mode === 'userEdit') && <button className="primary" onClick={() => attempt(() => {
            api.saveConnector(d)
            set({ draft: undefined, dirty: false, query: '', message: review.blocked ?
              'השינויים נשמרו כטיוטה לתיקון בלבד ולא הוחלו' : s.mode === 'userEdit' ? 'השינויים נשמרו במחבר' : 'העותק נשמר בספרייה' })
          })}>{review.blocked ? 'שמור כטיוטה לתיקון' : s.mode === 'userEdit' ? 'שמור שינויים' : 'שמור בספרייה'}</button>}
          <button className="primary" disabled={review.blocked} onClick={() => attempt(() => {
            if (review.blocked) return
            const prompt = [
              applied && 'פעולה זו תחליף את החיבור הקיים במפגש.',
              review.warnings.length > 0 && 'אזהרות שטרם נפתרו ('+review.warnings.length+')\n'+
                review.warnings.map(w => w.message).join('\n')
            ].filter(Boolean).join('\n')
            if (prompt && !confirm(prompt+'\nלהחיל את החיבור על המפגש?')) return
            api.apply(j.id, d, review.result?.application.warningKey)
            set({ draft: undefined, dirty: false, message: 'החיבור הוחל על המפגש' })
          })}>החל על המפגש</button>
          <Handoff api={api} jointId={j.id} doc={d}/>
        </Editor>
        <button onClick={() => navigate({ joint: j.id })}>חזרה לספרייה</button>
      </> : <>
        {applied && <aside className={j.status}><strong>{statuses[j.status]} · {applied.name}</strong>
          <button onClick={() => set({ draft: applied, mode: 'edit' })}>עריכת חיבור קיים</button>
          <button onClick={() => attempt(() => {
            if (confirm('להסיר את החיבור מהמפגש?')) {
              api.clear(j.id)
              set({ message: 'החיבור הוסר' })
            }
          })}>הסרת חיבור</button></aside>}
        <div className="filters">
          <input type="search" placeholder="חיפוש לפי שם מחבר" aria-label="חיפוש לפי שם מחבר"
            value={s.query} onChange={e => set({ query: e.target.value })}/>
          <label><input type="checkbox" checked={s.all} onChange={e => set({ all: e.target.checked })}/>
            כולל מחברים שאינם מתאימים</label>
        </div>
        <section className="cards">{visible.map(c => <article key={c.id}>
          <small>{c.source === 'user' ? 'משתמש' : c.modified ? 'ספרייה · ערוך' : 'ספרייה'} · {c.fits ? 'מתאים לפי כללי הספרייה' : 'לא מתאים למפגש'}</small>
          <h2>{c.name}</h2><p>{c.note}</p>
          {catalogStatus.get(c.id) === 'error' && <strong className="error">נדרש תיקון לפני החלה</strong>}
          {catalogStatus.get(c.id) === 'warning' && <strong className="warning">יש אזהרות לבחינה</strong>}
          <footer>
            {c.fits && <button className="primary" onClick={() => open(c.id,'new')}>חיבור חדש</button>}
            {c.fits && <button onClick={() => set({ copyId: c.id, name: '' })}>שכפול ועריכה</button>}
            {c.fits && <button onClick={() => open(c.id,'userEdit')}>עריכה</button>}
            {c.modified && <button onClick={() => { if (confirm(`לשחזר את "${c.name}" לגרסת המקור? העריכות יימחקו.`)) { api.resetConnector(c.id); set({ message: 'המחבר שוחזר לגרסת המקור' }) } }}>שחזור למקור</button>}
            <button className="danger" onClick={() => {
              const lib = c.source !== 'user'
              if (!confirm(lib ? `להסתיר את "${c.name}" מהספרייה? אפשר לשחזר מחברים מוסתרים.` : `למחוק את "${c.name}" לצמיתות?`)) return
              try { const r = api.deleteConnector(c.id); set({ message: r === 'hidden' ? 'המחבר הוסתר מהספרייה' : 'המחבר נמחק' }) }
              catch (e) { set({ message: e instanceof Error ? e.message : 'המחיקה נכשלה' }) }
            }}>{c.source === 'user' ? 'מחיקה' : 'הסתרה מהספרייה'}</button>
          </footer>
        </article>)}</section>
        {api.hiddenCount() > 0 && <button onClick={() => { api.restoreHidden(); set({ message: 'מחברי הספרייה המוסתרים שוחזרו' }) }}>שחזור מחברים מוסתרים ({api.hiddenCount()})</button>}
        {!visible.length && <p>לא נמצאו מחברים לחיפוש הזה</p>}
      </>}
      {s.copyId && <dialog aria-label="שכפול ועריכה" ref={el => { if (el && !el.open) el.showModal() }}
        onCancel={() => set({ copyId: undefined })}>
        <form onSubmit={e => {
          e.preventDefault()
          if (!invalid) attempt(() => open(api.duplicate(s.copyId!, s.name.trim()), 'copy'))
        }}>
          <h2>שכפול ועריכה</h2>
          <label>שם חדש<input autoFocus value={s.name} onChange={e => set({ name: e.target.value })}/></label>
          <p aria-live="polite">{s.message || invalid || 'העותק יתווסף לספרייה כעת'}</p>
          <footer><button className="primary" disabled={!!invalid}>צור עותק</button>
            <button type="button" onClick={() => set({ copyId: undefined })}>ביטול</button></footer>
        </form>
      </dialog>}
    </main>
  </>
}

const persist = { get:(k:string)=>localStorage.getItem('studio-engine.'+k), set:(k:string,v:string)=>localStorage.setItem('studio-engine.'+k,v) }
const engine=createEngineStudio(persist)
createRoot(document.getElementById('root')!).render(<Studio api={engine}/>)
