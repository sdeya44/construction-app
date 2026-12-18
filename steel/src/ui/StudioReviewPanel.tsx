import {useEffect,useRef,useState} from 'react';
import type {Project,CustomDetail} from '../model/types';
import {generate} from '../geometry/generate';
import {reviewStudio} from './studioReview';
export type Plan={copy?:{source:string;target:string;details:string};report:ReturnType<typeof reviewStudio>;det:CustomDetail;asNew:boolean;keys:string[];project:Project};
export function StudioReviewPanel({plan,close,commit}:{plan:Plan;close:()=>void;commit:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const [logs,setLogs]=useState<string[]>([]),[busy,working]=useState(false);
 const [accepted,accept]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[]);
 const {report:r,project:p}=plan;
 async function variations(){
  working(true);setLogs([]);
  const cases:Partial<Project['building']>[]=[...['IPE200','IPE300','IPE400'].map(rafterProfile=>({rafterProfile})),...['HEA200','HEA300'].map(columnProfile=>({columnProfile})),...[5,15,25].map(slopeLeftPct=>({slopeLeftPct}))];
  for(const patch of cases){
   await new Promise(done=>setTimeout(done,30));if(!ref.current)return;
   const label=patch.rafterProfile??patch.columnProfile??('שיפוע שמאל '+patch.slopeLeftPct+'%');
   try{
    const q={...p,building:{...p.building,...patch}},base=generate(q),v=reviewStudio(q,base,plan.keys,plan.det);
    const touched=v.rows.some(row=>row.members.some(id=>{
     const a=r.projected.byId.get(id),b=v.projected.byId.get(id);
     return a&&b&&(a.profile!==b.profile||JSON.stringify([a.start,a.end])!==JSON.stringify([b.start,b.end]));
    }));
    const existing=base.issues.filter(i=>i.severity==='error').length;
    const example=v.critical[0];
    const note=example?' · לפני החלה במודל הניסוי '+existing+' שגיאות · לדוגמה '+example.code+' · '+example.message:'';
    setLogs(l=>[...l,label+' · '+(touched?'':'לא זוהה שינוי בחתך או בצירי המשתתפים · ')+v.critical.length+' שגיאות במודל · '+v.blockers.length+' חסימות החלה '+(v.blockers[0]??'')+note]);
   }catch(e){setLogs(l=>[...l,label+' · הבדיקה נכשלה '+String(e)])}
  }
  working(false)
 }
 return <dialog ref={ref} className="sv-review" dir="rtl" onCancel={close} onKeyDown={e=>e.stopPropagation()} data-testid="cs-review">
 <header><b>בדיקת השפעה על המודל</b><button className="btn small" onClick={close}>חזרה לעריכה</button></header>
 <article>
 <h3>{plan.det.name} · {plan.asNew?'עותק חדש':'שמירה והחלה'}</h3>
 {plan.copy&&<div data-testid="cs-diff"><b>מקור <bdi>{plan.copy.source}</bdi> · יעד <bdi>{plan.copy.target}</bdi></b>
 <p>רק היעד יקבל עותק עצמאי. הפעולות והנוסחאות מועתקות ללא שינוי. בדקו את השיוכים והגיאומטריה המחושבת.</p>
 <details><summary>נתוני מקור ויעד, גופים, ברגים, ריתוכים והגדרות</summary><pre dir="ltr" style={{maxHeight:235,overflow:'auto',textAlign:'left'}}>{plan.copy.details}</pre></details></div>}
 <div className="sv-stats">{[['אתרים',r.rows.length],['הוסרו',r.removed.length],['נוספו',r.added.length],['עודכנו',r.changed.length]].map(([label,n])=><div key={label}><strong>{n}</strong>{label}</div>)}</div>
 {r.blockers.map(t=><p className="sv-error" key={t}>{t}</p>)}
 {r.critical.length>0&&<details><summary>שגיאות במודל אחרי ההחלה · {r.critical.length}</summary>{r.critical.map((x,i)=><p key={i}>{x.message}</p>)}</details>}
 {r.warnings.length>0&&<details open><summary>אזהרות חדשות · {r.warnings.length}</summary>{r.warnings.map((x,i)=><p key={i}>{x.message}</p>)}</details>}
 {r.outside.length>0&&<div className="sv-error"><details open><summary>מחוץ לבחירה השתנו {r.outside.length} אלמנטים. אורכי ציר במ״מ לפני ואחרי</summary>
 <div style={{maxHeight:110,overflow:'auto'}}>{r.outside.map(o=><div key={o.id}><bdi>{o.id} · {o.from} {+o.before.toFixed(2)} → {o.to} {+o.after.toFixed(2)}</bdi></div>)}</div></details>
 <label><input type="checkbox" data-testid="cs-ack" checked={accepted} onChange={e=>accept(e.target.checked)}/> בדקתי את ההשפעה על אלמנטים נוספים ואני מאשר שינוי בטיוטה</label></div>}
 <h4>אתרים ומשתתפים</h4>
 <table><thead><tr><th>אתר</th><th>מחבר קודם</th><th>אלמנטים</th><th>ברגים</th></tr></thead><tbody>{r.rows.map(row=><tr key={row.key}><td><bdi>{row.key}</bdi>{row.linked&&' · מקושר'}</td><td>{row.owner||'חדש'}</td><td>{row.members.join(' / ')}</td><td>{row.count}</td></tr>)}</tbody></table>
 <details><summary>פירוט המחברים שהשתנו</summary>{[r.removed,r.added,r.changed].map((cs,i)=>cs.map(c=><p key={c.id}>{['הסרה','הוספה','עדכון'][i]} · {c.label} · {c.id}</p>))}</details>
 <button className="btn" data-testid="cs-variants" disabled={busy} onClick={variations}>{busy?'בודק '+logs.length+' / 8':'בדיקת 8 וריאציות'}</button>
 <small> בדיקת ברירות המחדל בעותקים זמניים בלבד</small>
 {logs.map(x=><p className="sv-log" key={x}>{x}</p>)}
 </article>
 <footer><span>{error||'טיוטה לבדיקת גיאומטריה בלבד'}</span><button className="btn primary" data-testid="cs-commit" disabled={!!r.blockers.length||busy||(r.outside.length>0&&!accepted)} onClick={()=>{try{commit()}catch(e){setError(String(e))}}}>אישור החלה</button></footer>
 </dialog>
}
