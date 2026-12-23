import { useCallback, useEffect, useRef, useState } from 'react'
import type { BodyDTO, BuildDTO } from '../studio-core/contract'
import { viewer, type Cut } from './viewer'
import './viewport.css'

export function Viewport({build,context=[],selected,pick,clash,inspect}:{
  build:BuildDTO; context?:BodyDTO[]; selected:string; pick:(id:string)=>void
  clash:number; inspect:(index:number)=>void
}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const view=useRef<ReturnType<typeof viewer>>()
  const [failed,setFailed]=useState(false)
  const [opacity,setOpacity]=useState(100)
  const [isolated,isolate]=useState(false)
  const [cut,setCut]=useState<Cut>('off')
  const [offset,shift]=useState(0)
  const [flip,reverse]=useState(false)
  const clashes=build.issues.filter(i=>i.code==='CLASH' && i.severity==='error')
  const pair=clashes[clash]
  const choose=useCallback((id:string)=>{inspect(-1);pick(id)},[inspect,pick])
  useEffect(()=>{
    try { view.current=viewer(canvas.current!,choose) }
    catch { setFailed(true) }
    return ()=>view.current?.dispose()
  },[choose])
  useEffect(()=>{ view.current?.load(build,context) },[build,context])
  useEffect(()=>{ shift(0) },[selected])
  useEffect(()=>{
    view.current?.update({selected,opacity,isolate:!pair && isolated,cut:pair?'off':cut,
      offset,flip,clash:pair})
  },[build,context,selected,opacity,isolated,cut,offset,flip,pair])
  const bolt=build.bolts.find(b=>b.id===selected)
  const canIsolate=!build.welds.some(w=>w.id===selected && !w.lines.length)
  useEffect(()=>{ if (!canIsolate) isolate(false) },[canIsolate])
  const span=Math.ceil(Math.max(100,...build.plates.map(p=>Math.max(p.w,p.h))))
  if (failed || !context.length) return <div className="empty" role="alert">
    {failed?'התצוגה התלת־ממדית אינה זמינה בדפדפן זה':'לא התקבלו גופי המכלול לתצוגה'}
  </div>
  return <div className="assembly">
    <div className="viewTools">
      {pair ? <>
        <strong>התנגשות {clash+1} מתוך {clashes.length}</strong>
        {clashes.length>1 && <>
          <button onClick={()=>inspect((clash+clashes.length-1)%clashes.length)}>הקודמת</button>
          <button onClick={()=>inspect((clash+1)%clashes.length)}>הבאה</button>
        </>}
        <button onClick={()=>inspect(-1)}>חזרה למכלול</button>
      </> : <>
        <button onClick={()=>view.current?.fit()}>מיקוד מחדש</button>
        {!isolated && <button onClick={()=>view.current?.fit(true)}>הצג הכול</button>}
        {canIsolate && <button aria-pressed={isolated} onClick={()=>isolate(!isolated)}>{isolated?'ביטול בידוד':'בודד בחירה'}</button>}
        {!isolated && <button aria-pressed={opacity!==100} onClick={()=>setOpacity(opacity===100?28:100)}>שקיפות</button>}
        <button aria-pressed={cut!=='off'} onClick={()=>{
          setCut(cut==='off'?'z':'off');shift(0);reverse(false)
        }}>חתך</button>
        {!!clashes.length && <button className="clashButton" onClick={()=>inspect(0)}>התנגשויות ({clashes.length})</button>}
      </>}
    </div>
    {!pair && !isolated && opacity!==100 && <div className="adjust">
      <label>אטימות האלמנטים <input type="range" min="0" max="99" value={opacity}
        onChange={e=>setOpacity(+e.target.value)}/></label>
      <output>{opacity}%</output>
    </div>}
    {!pair && cut!=='off' && <div className="adjust">
      <select aria-label="מישור חתך" value={cut} onChange={e=>{setCut(e.target.value as Cut);shift(0)}}>
        <option value="z">אופקי · גובה</option><option value="x">אנכי · אורך</option><option value="y">אנכי · רוחב</option>
      </select>
      <label>היסט <input type="range" min={-span} max={span} value={offset} onChange={e=>shift(+e.target.value)}/></label>
      <output><bdi>{offset}</bdi> מ״מ</output>
      <button aria-pressed={flip} onClick={()=>reverse(!flip)}>הפוך צד</button>
      {offset!==0 && <button onClick={()=>shift(0)}>מרכז בחירה</button>}
    </div>}
    <div className="viewport">
      <canvas ref={canvas} aria-label="דגם תלת־ממדי של המכלול"/>
      {pair ? <div className="viewKey danger">החלקים המתנגשים באדום · לפני הפחתת חריצים
        {pair.depth!==undefined && <> · חדירה {+pair.depth.toFixed(2)} מ״מ</>}</div> :
       <div className="viewKey">{isolated?'בידוד בחירה':cut!=='off'?'חתך דרך הבחירה':opacity===0?'מחבר בלבד':'מכלול'}
         {bolt && <> · אחיזה {bolt.grip} מ״מ · {bolt.clamped.length} חלקים מהודקים בדגם</>}</div>}
    </div>
    <div className="viewFoot">
      {pair ? pair.message : cut!=='off' ? 'קווי חיתוך בכתום כהה · חורים עגולים ניצבים בפלטות בלבד' :
       'גרירה לסיבוב · גלילה לקירוב · לחיצה לבחירה'}
      {context.some(b=>b.slotGeometry==='unchecked') && <b> · גאומטריית החריץ לא מאומתת</b>}
    </div>
  </div>
}
