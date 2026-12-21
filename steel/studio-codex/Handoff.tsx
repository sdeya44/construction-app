import { useState } from 'react'
import type { ConnectorDoc, HandoffDTO, HandoffInputDTO, StudioApi } from '../studio-core/contract'

/** חבילת העברה למהנדס: קלטי עומס → דוח Markdown להורדה. טרום-תכן בלבד, לא אישור. */
export function Handoff({ api, jointId, doc }: { api: StudioApi; jointId: string; doc: ConnectorDoc }) {
  const [inp, setInp] = useState<HandoffInputDTO>({ steel: 'S355', V: 0, N: 0, category: 'A', frictionClass: 'B' })
  const [res, setRes] = useState<HandoffDTO | null>(null), [err, setErr] = useState('')
  const num = (k: 'V' | 'N' | 'M') => <input type="number" min={0} step="any" value={inp[k] ?? 0} aria-label={k === 'V' ? 'גזירה V בקילוניוטון' : k === 'N' ? 'כוח צירי N בקילוניוטון' : 'מומנט M בקילוניוטון-מטר'}
    onChange={e => { setInp({ ...inp, [k]: Math.max(0, +e.target.value || 0) }); setRes(null) }}/>
  const run = () => { try { setErr(''); setRes(api.handoff(jointId, doc, inp)) } catch (e) { setErr((e as Error).message) } }
  const download = () => {
    if (!res) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([res.markdown], { type: 'text/markdown;charset=utf-8' }))
    a.download = 'handoff-' + (doc.id || 'connector') + '.md'; a.click(); URL.revokeObjectURL(a.href)
  }
  return <details className="handoff"><summary>חבילה למהנדס (טרום-תכן)</summary>
    <div className="handoffForm">
      <label>פלדה <select value={inp.steel} onChange={e => { setInp({ ...inp, steel: e.target.value as HandoffInputDTO['steel'] }); setRes(null) }}>
        {['S235', 'S275', 'S355'].map(s => <option key={s}>{s}</option>)}</select></label>
      <label>V (kN) {num('V')}</label><label>N (kN) {num('N')}</label><label>M (kN·m) {num('M')}</label>
      <label><input type="checkbox" checked={!!inp.plateBending} onChange={e => { setInp({ ...inp, plateBending: e.target.checked }); setRes(null) }}/> פלטה מתכופפת תחת מתיחה (T-stub)</label>
      <label>קטגוריה <select value={inp.category} onChange={e => { setInp({ ...inp, category: e.target.value as HandoffInputDTO['category'] }); setRes(null) }}>
        <option value="A">A — גזירה/מעיכה</option><option value="B">B — אי-החלקה (SLS)</option><option value="C">C — אי-החלקה (ULS)</option></select></label>
      {inp.category !== 'A' && <label>משטח חיכוך <select value={inp.frictionClass} onChange={e => { setInp({ ...inp, frictionClass: e.target.value as HandoffInputDTO['frictionClass'] }); setRes(null) }}>
        {['A', 'B', 'C', 'D'].map(s => <option key={s}>{s}</option>)}</select></label>}
      <label>EXC <select value={inp.exc ?? 2} aria-label="קטגוריית ביצוע" onChange={e => { setInp({ ...inp, exc: +e.target.value as 1 | 2 | 3 | 4 }); setRes(null) }}>{[1, 2, 3, 4].map(x => <option key={x} value={x}>EXC{x}</option>)}</select></label>
      <label>Mj עמוד (kN·m) <input type="number" min={0} step="any" value={inp.Mj ?? 0} aria-label="מומנט קורה בחיבור לעמוד בקילוניוטון-מטר" onChange={e => { setInp({ ...inp, Mj: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>fck בטון (MPa) <input type="number" min={0} step="any" value={inp.fck ?? 0} aria-label="חוזק בטון fck במגפסקל" onChange={e => { setInp({ ...inp, fck: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>N בסיס (kN, מתיחה +) <input type="number" step="any" value={inp.Nb ?? 0} aria-label="כוח צירי בסיס בקילוניוטון" onChange={e => { setInp({ ...inp, Nb: +e.target.value || 0 }); setRes(null) }}/></label>
      <label>hef עוגנים (מ"מ) <input type="number" min={0} step="any" value={inp.hef ?? 0} aria-label="עומק קבורת עוגנים במילימטר" onChange={e => { setInp({ ...inp, hef: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>מרחק לקצה בטון (מ"מ) <input type="number" min={0} step="any" value={inp.cEdge ?? 0} aria-label="מרחק לקצה בטון במילימטר" onChange={e => { setInp({ ...inp, cEdge: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>מרחק לקצה בכיוון הגזירה c1 (מ"מ) <input type="number" min={0} step="any" value={inp.cV ?? 0} aria-label="מרחק לקצה בטון בכיוון הגזירה במילימטר" onChange={e => { setInp({ ...inp, cV: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>עובי אלמנט בטון h (מ"מ) <input type="number" min={0} step="any" value={inp.hC ?? 0} aria-label="עובי אלמנט הבטון במילימטר" onChange={e => { setInp({ ...inp, hC: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>k8 pry-out (מ-ETA, 0=הנחה) <input type="number" min={0} step="any" value={inp.k8 ?? 0} aria-label="מקדם k8 לפרי-אאוט" onChange={e => { setInp({ ...inp, k8: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>עובי גראוט (מ"מ, 0=ללא) <input type="number" min={0} step="any" value={inp.tGrout ?? 0} aria-label="עובי גראוט מתחת לפלטה" onChange={e => { setInp({ ...inp, tGrout: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>זרוע גזירה la (מ"מ) <input type="number" min={0} step="any" value={inp.la ?? 0} aria-label="זרוע גזירה לעוגנים במילימטר" onChange={e => { setInp({ ...inp, la: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>M0Rk,s עוגן (N·mm, מ-ETA) <input type="number" min={0} step="any" value={inp.M0Rks ?? 0} aria-label="מומנט כשל פלדה אופייני לעוגן מתקן ETA" onChange={e => { setInp({ ...inp, M0Rks: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label><input type="checkbox" checked={inp.holesFit ?? false} onChange={e => { setInp({ ...inp, holesFit: e.target.checked }); setRes(null) }}/> חורי עוגנים לא מוגדלים (נספרים בגזירת בסיס)</label>
      <label>dh קוטר ראש עוגן (מ"מ, 0=ללא) <input type="number" min={0} step="any" value={inp.dh ?? 0} aria-label="קוטר ראש העוגן במילימטר" onChange={e => { setInp({ ...inp, dh: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>ΔV עייפות (kN, שיא-לשיא) <input type="number" min={0} step="any" value={inp.fatigue?.dV ?? 0} aria-label="טווח גזירה שקול לעייפות בקילוניוטון" onChange={e => { setInp({ ...inp, fatigue: { dV: 0, dN: 0, ...inp.fatigue, dV: Math.max(0, +e.target.value || 0) } }); setRes(null) }}/></label>
      <label>ΔN עייפות (kN, שיא-לשיא) <input type="number" min={0} step="any" value={inp.fatigue?.dN ?? 0} aria-label="טווח כוח צירי שקול לעייפות בקילוניוטון" onChange={e => { setInp({ ...inp, fatigue: { dV: 0, dN: 0, ...inp.fatigue, dN: Math.max(0, +e.target.value || 0) } }); setRes(null) }}/></label>
      <label>γMf עייפות <select value={inp.fatigue?.gammaMf ?? 1.15} aria-label="מקדם בטיחות לעייפות" onChange={e => { setInp({ ...inp, fatigue: { dV: 0, dN: 0, ...inp.fatigue, gammaMf: +e.target.value } }); setRes(null) }}><option value={1}>1.00 (damage tolerant, השלכה נמוכה)</option><option value={1.15}>1.15</option><option value={1.35}>1.35 (safe life, השלכה גבוהה)</option></select></label>
      <label>אקסצנטריות ריתוך e (מ"מ) <input type="number" min={0} step="any" value={inp.weldEcc?.e ?? 0} aria-label="אקסצנטריות הכוח ביחס למרכז הריתוכים במילימטר" onChange={e => { setInp({ ...inp, weldEcc: { ...inp.weldEcc, e: Math.max(0, +e.target.value || 0) } }); setRes(null) }}/></label>
      <label>Mw ריתוך (kN·m) <input type="number" min={0} step="any" value={inp.weldEcc?.Mw ?? 0} aria-label="מומנט נוסף על קבוצת הריתוכים" onChange={e => { setInp({ ...inp, weldEcc: { e: 0, ...inp.weldEcc, Mw: Math.max(0, +e.target.value || 0) } }); setRes(null) }}/></label>
      <label><input type="checkbox" checked={!!inp.colStiff?.transverse} onChange={e => { setInp({ ...inp, colStiff: { ...inp.colStiff, transverse: e.target.checked } }); setRes(null) }}/> עמוד מוקשח: צלעות רוחביות</label>
      <label>צלע bst (מ"מ) <input type="number" min={0} step="any" value={inp.colStiff?.bst ?? 0} aria-label="רוחב בליטת צלע העמוד במילימטר" onChange={e => { setInp({ ...inp, colStiff: { ...inp.colStiff, bst: Math.max(0, +e.target.value || 0) } }); setRes(null) }}/></label>
      <label>צלע tst (מ"מ) <input type="number" min={0} step="any" value={inp.colStiff?.tst ?? 0} aria-label="עובי צלע העמוד במילימטר" onChange={e => { setInp({ ...inp, colStiff: { ...inp.colStiff, tst: Math.max(0, +e.target.value || 0) } }); setRes(null) }}/></label>
      <label>לוח ווב משלים bs (מ"מ) <input type="number" min={0} step="any" value={inp.colStiff?.supp?.bs ?? 0} aria-label="רוחב לוח ווב משלים במילימטר" onChange={e => { setInp({ ...inp, colStiff: { ...inp.colStiff, supp: { ts: 0, sides: 1, ...inp.colStiff?.supp, bs: Math.max(0, +e.target.value || 0) } } }); setRes(null) }}/></label>
      <label>לוח ווב משלים ts (מ"מ) <input type="number" min={0} step="any" value={inp.colStiff?.supp?.ts ?? 0} aria-label="עובי לוח ווב משלים במילימטר" onChange={e => { setInp({ ...inp, colStiff: { ...inp.colStiff, supp: { bs: 0, sides: 1, ...inp.colStiff?.supp, ts: Math.max(0, +e.target.value || 0) } } }); setRes(null) }}/></label>
      <label>לוח גיבוי T-stub (מ"מ, 0=ללא) <input type="number" min={0} step="any" value={inp.backingPlateT ?? 0} aria-label="עובי לוח גיבוי בפלטה מתכופפת במילימטר" onChange={e => { setInp({ ...inp, backingPlateT: Math.max(0, +e.target.value || 0) }); setRes(null) }}/></label>
      <label>סוג חיבור לעייפות פלטות <select value={inp.fatigue?.joint ?? ''} aria-label="סוג חיבור ברגים לעייפות פלטות" onChange={e => { setInp({ ...inp, fatigue: { dV: 0, dN: 0, ...inp.fatigue, joint: (e.target.value || undefined) as 'preloaded2' | 'preloaded1' | 'bearing' | undefined } }); setRes(null) }}><option value="">ללא</option><option value="preloaded2">מכוסה כפול, מורכב מראש (112)</option><option value="preloaded1">חד-צדדי, מורכב מראש (90)</option><option value="bearing">ברגים רגילים, ללא היפוך (50, נטו)</option></select></label>
      <label><input type="checkbox" checked={inp.cracked ?? true} onChange={e => { setInp({ ...inp, cracked: e.target.checked }); setRes(null) }}/> בטון סדוק</label>
      <button onClick={run}>בדוק והפק דוח</button>
    </div>
    {err && <p role="alert" className="error">{err}</p>}
    {res && <div role="status">
      <p><strong>ניצולת מקסימלית {+res.maxUtil.toFixed(2)}</strong> · {res.ready ? 'אין חסמים אוטומטיים (זה אינו אישור)' : res.blockers.length + ' חסמים לפני העברה'}</p>
      {res.blockers.length > 0 && <ul>{res.blockers.map((b, i) => <li key={i}>{b}</li>)}</ul>}
      <button className="primary" onClick={download}>הורד דוח (Markdown)</button>
    </div>}
  </details>
}
