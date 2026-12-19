import { createRoot } from 'react-dom/client'
import { useReducer } from 'react'
import type { ConnectorDoc, JointDTO } from '../studio-core/contract'
import { createMock, type CatalogApi } from './mock'
import './style.css'
import { Editor } from './Editor'
import { createEngineStudio } from '../studio-core/engine-adapter'
import type { StudioApi } from '../studio-core/contract'

type State = {
  joint?: string
  draft?: ConnectorDoc
  mode?: 'new' | 'edit' | 'copy'
  query: string
  all: boolean
  copyId?: string
  name: string
  message: string
  dirty: boolean
}
const initial: State = { query: '', all: false, name: '', message: '', dirty: false }
const statuses = { none: 'ללא מחבר', has: 'מחובר', error: 'שגיאה' }

function Profiles({ joint }: { joint: JointDTO }) {
  return <small><bdi>{joint.main.profile}</bdi> · <bdi>{joint.host?.profile ?? 'קצה חופשי'}</bdi></small>
}

function Studio({ api }: { api: CatalogApi & Pick<StudioApi, 'build'> }) {
  const [s, set] = useReducer((state: State, patch: Partial<State>) =>
    ({ ...state, message: '', ...patch }), initial)
  const joints = api.listJoints()
  const j = joints.find(row => row.id === s.joint)
  const items = j ? api.listConnectors(j.id) : []
  const applied = j && api.getApplied(j.id)
  const visible = items.filter(c => (s.all || c.fits) && c.name.includes(s.query.trim()))
  const d = s.draft
  const invalid = !s.name.trim() ? 'נדרש שם חדש' :
    items.some(c => c.name.trim() === s.name.trim()) ? 'השם כבר קיים בספרייה' : ''
  function navigate(patch: Partial<State>) {
    if (s.dirty && !confirm('לצאת בלי לשמור את השינויים?')) return
    set({ ...initial, joint: undefined, draft: undefined, mode: undefined, copyId: undefined, ...patch })
  }
  function attempt(action: () => void) {
    try { action() } catch { set({ message: 'הפעולה נכשלה. יש לבדוק את האחסון בדפדפן.' }) }
  }
  function open(id: string, mode: 'new' | 'copy') {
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
        s.mode === 'copy' ? 'שכפול ועריכה' : s.mode === 'edit' ? 'עריכת חיבור קיים' : 'חיבור חדש'}</p>
      <h1>{j?.label ?? 'מפגשים'}</h1>
      {j && <Profiles joint={j}/>}
      {s.message && <p role="status">{s.message}</p>}
      {!j ? <>
        <p>{joints.length} מפגשים · {joints.filter(row => row.status === 'has').length} מחוברים</p>
        <section>{joints.map((row, i) => <button className="row" key={row.id}
          onClick={() => navigate({ joint: row.id })}>
          <span className="number">{String(i+1).padStart(2,'0')}</span>
          <span><strong>{row.label}</strong><Profiles joint={row}/></span>
          <small>{Math.abs(row.angleDeg) <= 360 ? <bdi>{row.angleDeg}°</bdi> : 'זווית לא תקינה'}</small>
          <span className={row.status}>{statuses[row.status]}</span><span>←</span>
        </button>)}</section>
      </> : d ? <>
        <Editor joint={j.id} doc={d} build={api.build} change={(draft,dirty) => set({ draft,dirty })}>
          {s.mode === 'copy' && <button className="primary" onClick={() => attempt(() => {
            api.saveConnector(d)
            set({ draft: undefined, dirty: false, query: '', message: 'העותק נשמר בספרייה' })
          })}>שמור בספרייה</button>}
          <button className="primary" onClick={() => attempt(() => {
            if (applied && !confirm('להחליף את החיבור המוחל במפגש?')) return
            api.apply(j.id, d)
            set({ draft: undefined, dirty: false, message: 'החיבור הוחל על המפגש' })
          })}>החל על המפגש</button>
        </Editor>
        <button onClick={() => navigate({ joint: j.id })}>חזרה לספרייה</button>
      </> : <>
        {applied && <aside><strong>מחובר · {applied.name}</strong>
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
          <small>{c.source === 'user' ? 'משתמש' : 'ספרייה'} · {c.fits ? 'מתאים למפגש' : 'לא מתאים למפגש'}</small>
          <h2>{c.name}</h2><p>{c.note}</p>
          {c.fits && <footer><button className="primary" onClick={() => open(c.id,'new')}>חיבור חדש</button>
            <button onClick={() => set({ copyId: c.id, name: '' })}>שכפול ועריכה</button></footer>}
        </article>)}</section>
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

createRoot(document.getElementById('root')!).render(<Studio api={{ ...createMock(), build:createEngineStudio().build }}/>)
