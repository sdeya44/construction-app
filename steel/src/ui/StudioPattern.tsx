import {readGrid,mergeGrid} from './studioEdit';
import {useState} from 'react';
import type {PlateGeom} from '../geometry/detail';
import type {DetailOp} from '../model/types';
import {pattern} from '../geometry/studioPattern';
export function StudioPattern({g,ops,h,b,save,values}:{values:Record<string,number>;g:PlateGeom;ops:DetailOp[];h:string;b:string;save:(ops:DetailOp[])=>void}){
 const {v:initial,locked}=readGrid(g,ops,values);
 const [v,set]=useState(initial);
 const groups=ops.filter(o=>o.k==='holes'&&o.ref.on===g.id);
 const old=groups[0],links=old?ops.filter(o=>'holes'in o&&o.holes===old.id):[];
 const bolt=links[0];
 const p=pattern(g,v.map(Number),old?.id??h,bolt?.id??b);

 return <details className="ss-card" data-testid="cs-pattern"><summary style={{cursor:'pointer',fontWeight:700}}>מערך ברגים סימטרי · {g.id}</summary>
 {locked?<p>לעריכת קבוצות מורכבות בחרו פעולת חורים בעץ.</p>:<>
 <p>מרכז החור נמדד מהקצה במ״מ. שורה או עמודה יחידה ממורכזת.</p>
 <div className="cs-pattern">{['עמודות','שורות','מקצה צד','מקצה עליון','קוטר בורג','קוטר חור'].map((label,i)=><label key={i}>{label}<input type="number" min="1" dir="ltr" disabled={i===2&&+v[0]===1||i===3&&+v[1]===1} data-testid={'cs-grid-'+i} value={v[i]} onChange={e=>set(v.map((a,j)=>i===j?e.target.value:a))}/></label>)}</div>
 {p.ops?<><svg width="100%" height="104" viewBox={[-g.w/2-3,-g.h/2-3,g.w+6,g.h+6].join(' ')}><g transform="scale(1,-1)"><polygon points={g.poly.join(' ')} fill="#deeeed" stroke="#106661"/>{p.centers.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={+v[5]/2} stroke="#106661" fill="white"/>)}</g></svg>
 <div>פסיעה לרוחב {+p.px.toFixed(2)} · לאורך {+p.py.toFixed(2)}</div>
 <p>{bolt?.k==='bolts'?(bolt.site?'אתר ':'מסגרייה ')+bolt.grade:'ברגי אתר 8.8'} · בדיקת גאומטריה בלבד. {old?'עריכת מרווח או כמות מחליפה את נוסחת הפסיעה בציר הערוך בלבד.':''}</p>
 <button className="btn small primary" data-testid="cs-grid-save" disabled={!!old&&v.every((a,i)=>a===initial[i])} onClick={()=>save(mergeGrid(p.ops,ops,initial,v))}>{old?'החלף את '+old.id+' ו־'+bolt.id:'הוסף מערך'}</button></>:<p role="alert">{p.error}</p>}
 </>}</details>
}
