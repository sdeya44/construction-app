import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { BuildDTO, ConnectorDoc, StudioApi } from '../studio-core/contract'
import { Viewport } from './Viewport'
import './editor.css'

type Props = {
  doc: ConnectorDoc
  joint: string
  build: StudioApi['build']
  change: (doc: ConnectorDoc, dirty: boolean) => void
  children: ReactNode
}
const labels: Record<string,string> = {
  plate:'פלטה', holes:'חורים', bolts:'ברגים', cut:'חיתוך', slot:'חריץ', weld:'ריתוך'
}
const fields: Record<string,string> = {
  w:'רוחב', h:'גובה', t:'עובי', spin:'סיבוב', off:'היסט', ch:'קיטום',
  at:'מיקום חיתוך', rows:'שורות', cols:'עמודות', px:'מרווח עמודות', py:'מרווח שורות',
  d0:'קוטר חור', d:'קוטר בורג', L:'אורך'
}
const number = (v: number) => Number.isFinite(v) ? String(+v.toFixed(3)) : '—'

function parts(result: BuildDTO, doc: ConnectorDoc) {
  return [
    ...result.plates.map((p,i) => {
      const op = doc.ops.find(o => o.id === p.id)
      return { id:p.id, title:op?.k === 'plate' && op.name || 'פלטה '+(i+1),
        info:[p.w,p.h,p.t].map(number).join(' × ')+' מ״מ' }
    }),
    ...result.bolts.map((b,i) => ({ id:b.id, title:'בורג '+(i+1), info:'M'+b.d+' × '+b.length })),
    ...result.welds.map((w,i) => ({ id:w.id, title:'ריתוך '+(i+1), info:number(w.length)+' מ״מ' })),
    ...result.members.filter(m => !result.plates.some(p => m.id.endsWith('.'+p.id)) &&
      !result.bolts.some(b => m.id.startsWith(b.id+'.'))).map(m => ({ id:m.id,title:m.label,info:m.profile }))
  ]
}

export function Editor({ doc, joint, build, change, children }: Props) {
  const [advanced,setAdvanced] = useState(false)
  const [selection,pick] = useState('')
  const tree = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selection) tree.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[selection])
  const original = useRef(doc)
  const past = useRef<ConnectorDoc[]>([])
  const future = useRef<ConnectorDoc[]>([])
  const editing = useRef('')
  function edit(next: ConnectorDoc, field = '') {
    if (!field || editing.current !== field) past.current = [...past.current.slice(-49),doc]
    editing.current = field
    future.current = []
    change(next,true)
  }
  function travel(back: boolean) {
    const [from,to] = back ? [past.current,future.current] : [future.current,past.current]
    const next = from.pop()
    if (!next) return
    to.push(doc)
    editing.current = ''
    change(next,next !== original.current)
  }
  useEffect(() => {
    if (doc === original.current) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload',warn)
    return () => window.removeEventListener('beforeunload',warn)
  },[doc])
  const result = useMemo(() => {
    try { return build(joint,doc) } catch { return null }
  },[doc,build,joint])
  const list = result ? parts(result,doc) : []
  const active = list.find(p => p.id === selection) ?? list[0]
  const params = doc.params ?? []
  const errors = new Map(Object.entries(result?.errors ?? {}))
  for (const p of params) {
    const v = result?.values[p.name]
    if (p.kind === 'number' && v !== undefined &&
        (v < (p.min ?? -Infinity) || v > (p.max ?? Infinity)))
      errors.set(p.name,p.label+' מחוץ לטווח המותר')
  }
  for (const v of doc.vars) if (!v.expr.trim()) errors.set(v.name,'נדרש ערך או ביטוי')
  function variable(name: string, expr: string, group = true) {
    edit({ ...doc, vars:doc.vars.map(v => v.name === name ? { ...v,expr } : v) },group ? name : '')
  }
  const invalid = !result?.ok || !!errors.size
  const q = result?.quantities
  return <section className="editor" onBlur={() => { editing.current = '' }}
    onKeyDown={e => {
      if (!(e.ctrlKey || e.metaKey) || !['KeyZ','KeyY'].includes(e.code)) return
      e.preventDefault()
      travel(e.code === 'KeyZ' && !e.shiftKey)
    }}>
    <div className="tools">
      <h2>{doc.name}</h2>
      <button disabled={!past.current.length} onClick={() => travel(true)}>ביטול שינוי</button>
      <button disabled={!future.current.length} onClick={() => travel(false)}>ביצוע חוזר</button>
      {children && <fieldset disabled={invalid}>{children}</fieldset>}
    </div>
    {invalid && <div role="alert">לא ניתן להחיל את הטיוטה. יש לתקן את הערכים.
      {[...errors].map(([id,msg]) => <div key={id}><bdi>{id}</bdi> · {msg}</div>)}
    </div>}
    <div className="bench">
      <div className="tree" ref={tree}>
        <h3>חלקי המחבר</h3>
        {list.map(p => <button key={p.id} aria-pressed={active?.id === p.id}
          onClick={() => pick(p.id)}>{p.title}<small><bdi>{p.info}</bdi></small></button>)}
      </div>
      {result && !invalid ? <Viewport build={result} selected={active?.id ?? ''} pick={pick}/> :
        <div className="empty">התצוגה תתעדכן לאחר תיקון הערכים</div>}
      <div className="properties">
        {active && <h3>{active.title} <small><bdi>{active.info}</bdi></small></h3>}
        <div className="tabs">
          <button aria-pressed={!advanced} onClick={() => setAdvanced(false)}>פשוט</button>
          <button aria-pressed={advanced} onClick={() => setAdvanced(true)}>מתקדם</button>
        </div>
        {!advanced ? <>
          <h3>פרמטרים למחבר</h3>
          {!params.length && <p>המידות זמינות בעריכה מתקדמת</p>}
          {params.map(p => {
            const expr = doc.vars.find(v => v.name === p.name)?.expr ?? ''
            const value = result?.values[p.name]
            const literal = !expr || Number.isFinite(Number(expr))
            return <div className="field" key={p.name}>
              <label>{p.label}
                {p.kind === 'select' ? <select value={value ?? ''} onChange={e => variable(p.name,e.target.value,false)}>
                  {p.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select> : p.kind === 'toggle' ? <input type="checkbox" checked={!!value}
                  onChange={e => variable(p.name,e.target.checked ? '1':'0',false)}/> :
                  <input type="number" step="any" min={p.min} max={p.max}
                    value={literal ? expr : value ?? ''} aria-invalid={errors.has(p.name)}
                    onChange={e => variable(p.name,e.target.value)}/>}
              </label>
              {p.kind === 'number' && <small>{p.unit} <bdi>{p.min}–{p.max}</bdi>
                {!literal && ' · שינוי יחליף נוסחה'}</small>}
              {errors.has(p.name) && <small className="error">{errors.get(p.name)}</small>}
            </div>
          })}
        </> : <>
          <h3>פעולות</h3>
          {doc.ops.map((op,i) => {
            const entries = Object.entries(op).filter(([key,val]) => fields[key] && typeof val === 'string')
            if (!entries.length) return null
            return <details key={op.id} open={active?.id === op.id}>
              <summary>{labels[op.k]} <bdi>{op.id}</bdi></summary>
              {entries.map(([key,val]) => <label className="field" key={key}>{fields[key]}
                <input dir="ltr" value={String(val)} onChange={e => {
                  const ops = doc.ops.slice()
                  ops[i] = { ...op,[key]:e.target.value }
                  edit({ ...doc,ops },op.id+'.'+key)
                }}/>
              </label>)}
            </details>
          })}
          <h3>משתנים ונוסחאות</h3>
          {doc.vars.map(v => <div key={v.name} className="field">
            <label><bdi>{v.name}</bdi> · {v.note}
              <input dir="ltr" aria-label={'נוסחה '+v.name} value={v.expr}
                onChange={e => variable(v.name,e.target.value)}/>
            </label>
            <small>{errors.get(v.name) ?? number(result?.values[v.name] ?? NaN)}</small>
          </div>)}
        </>}
        <label>תיאור החיבור<textarea value={doc.note ?? ''}
          onChange={e => edit({ ...doc,note:e.target.value },'description')}/></label>
      </div>
    </div>
    {q && !invalid && <div className="totals">
      <span>משקל פלטות <strong>{number(q.plateKg)} ק״ג</strong></span>
      <span>ברגים <strong>{q.boltCount}</strong></span>
      <span>אורך ריתוכים <strong>{number(q.weldLen)} מ״מ</strong></span>
    </div>}
    {result?.issues.map((issue,i) => <small key={i}>{issue.message}</small>)}
  </section>
}
