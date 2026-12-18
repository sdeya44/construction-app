import {useState} from 'react';
import type {Member,DetailRef} from '../model/types';
import {type Site} from '../geometry/detail';
import {faceList} from '../geometry/studioFaces';
import {dot,sub} from '../core/vec';
export function StudioSurface({site,available,active,change,place,choose,armed,arm}:{site:Site;available:Member[];active:string;change:(id:string)=>void;place:(ref:DetailRef)=>void;choose:(ref:DetailRef)=>void;armed:boolean;arm:()=>void}){
 const [face,setFace]=useState('');
 const [along,offset]=useState('');
 const target=available.find(x=>x.id===active)??site.main;
 const surfaces=faceList(target,site.P);
 const current=surfaces.find(f=>f.key===face)??surfaces.slice().sort((a,b)=>b.width-a.width)[0];
 const on=target.id===site.main.id?'main':target.id===site.host?.id?'host':'member:'+target.id;
 function ref(){
 const f=current.frame;
 const start=dot(sub(target.start,f.base),f.e1),end=dot(sub(target.end,f.base),f.e1);
 const pad=Math.min(65,Math.max(0,(end-start)/2));
 return {on,face:current.key,along:along||String(Math.round(Math.max(start+pad,Math.min(0,end-pad))*100)/100),across:'0'}
 }
 return <div className="cs-surface">
 <label>אלמנט <select value={target.id} data-testid="cs-member" onChange={e=>{change(e.target.value);setFace('');offset('')}}>{available.map(m=><option key={m.id} value={m.id}>{m.id===site.main.id?'ראשי':m.id===site.host?.id?'מארח':'נוסף'} · {m.label} · {m.profile} · {m.id}</option>)}</select></label>
 <label>פאה <select value={current?.key??''} data-testid="cs-face" onChange={e=>setFace(e.target.value)}>{surfaces.map(f=><option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
 <label>לאורך במ״מ <input data-testid="cs-along" dir="ltr" style={{width:74}} placeholder={current?ref().along:''} value={along} onChange={e=>offset(e.target.value)}/></label>
 <button className={'btn small'+(armed?' on':'')} onClick={arm} data-testid="cs-pick">{armed?'ביטול בחירה':'בחירה בתלת־ממד'}</button>
 <button className="btn small" data-testid="cs-bind-face" disabled={!current} onClick={()=>choose(ref())}>הצמד פלטה נבחרת</button>
 <button className="btn small primary" data-testid="cs-add-face" disabled={!current} onClick={()=>place(ref())}>הוסף פלטה לפאה</button>
 </div>
}
