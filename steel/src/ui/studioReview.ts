import {externalIds} from '../geometry/studioFaces';
import type { CustomDetail, DerivedModel, Project, Connection } from '../model/types';
import { assignDetail, type Command } from '../commands/commands';
import {len,sub} from '../core/vec';
import {auditIssues} from '../geometry/audit';
import { generate } from '../geometry/generate';
import { findSite, parseSiteKey, siteOwner, partsToReplace, type Site } from '../geometry/detail';

export function replacementSet(base:DerivedModel,site:Site){
 const explicit=site.cross?.conn??site.mid?.conn;
 const owner=explicit?{ids:[explicit]}:siteOwner(base.connections,base.byId,site.main,site);
 const kill=new Set<string>();
 if('ids' in owner)for(const id of owner.ids)for(const p of partsToReplace(base.members,base.connections,site.main,site.E,site.O,explicit,base.byId,explicit?undefined:id))kill.add(p);
 return kill;
}
function shared(c:Connection,base:DerivedModel){
 return c.bolts.flatMap(b=>b.holesIn.filter(x=>!c.parts.includes(x)&&!c.members.includes(x)&&base.byId.get(x)?.kind==='plate').map(x=>({x,b})));
}
export function reviewStudio(p:Project,base:DerivedModel,keys:string[],det:CustomDetail){
 const targets=[...new Set(keys)];
 const op=assignDetail(targets,structuredClone(det)), next=op.run(p);
 const projected=generate(next), blockers:string[]=[];
 const removed=base.connections.filter(c=>!projected.connById.has(c.id));
 const added=projected.connections.filter(c=>!base.connById.has(c.id));
 const changed=projected.connections.filter(c=>base.connById.has(c.id)&&JSON.stringify(c)!==JSON.stringify(base.connById.get(c.id)));
 const impacted=Object.entries(p.detailAssign??{}).filter(([k,v])=>v===det.id&&!targets.includes(k)&&JSON.stringify(p.customDetails?.find(d=>d.id===v))!==JSON.stringify(det)).map(([k])=>k);
 if(!targets.length||!det.ops.length)blockers.push('חסרים אתרים או פעולות');
 const all=[...targets,...impacted];
 if(all.length>1&&externalIds(det).length)blockers.push('מחבר עם אלמנט נוסף דורש שיוך נפרד לכל אתר');
 const owners=new Set<string>();
 const rows=all.map(key=>{
  const {id,end}=parseSiteKey(key),m=base.byId.get(id);
  const current=base.connections.find(c=>c.custom?.site===key);
  const site=m&&findSite(base.members,m,end,{splices:p.splices});
  const explicit=current?.id??site?.cross?.conn??site?.mid?.conn;
  const owner=explicit?{ids:[explicit]}:site?siteOwner(base.connections,base.byId,site.main,site):{ids:[]};
  const list='ids' in owner?owner.ids:[];
  if('error' in owner)blockers.push(key+' · '+owner.error);
  list.forEach(x=>owners.add(x));
  const conn=projected.connections.find(c=>c.custom?.site===key&&c.custom.detailId===det.id);
  if(!conn)blockers.push(key+' · לא נוצר מחבר תואם');
  for(const member of list){
   const old=base.connById.get(member);
   if(!old||!conn)continue;
   if(['eave','ridge'].includes(old.type)&&old.members.some(x=>!conn.members.includes(x)))blockers.push(key+' · המשתתפים אינם תואמים למחבר המקורי '+old.id+' · חסר '+old.members.filter(x=>!conn.members.includes(x)).join(', ')+' · פתחו את המחבר מהצד של האלמנט החסר');
   const remaining=shared(conn,projected);
   for(const {x,b} of shared(old,base)){
    const j=remaining.findIndex(v=>{
     const a=v.b.axis,d={x:v.b.p.x-b.p.x,y:v.b.p.y-b.p.y,z:v.b.p.z-b.p.z};
     const along=d.x*a.x+d.y*a.y+d.z*a.z;
     return v.x===x&&b.hole===v.b.hole&&b.slots?.[x]===v.b.slots?.[x]&&Math.abs(a.x*b.axis.x+a.y*b.axis.y+a.z*b.axis.z)>.999999&&Math.hypot(d.x-a.x*along,d.y-a.y*along,d.z-a.z*along)<.01
    });
    if(j<0)blockers.push(key+' · שינוי בקידוח משותף '+x+' · '+b.id);else remaining.splice(j,1);
   }
  }
  return {key,owner:list.join(', '),members:conn?.members??[],count:conn?.bolts.length??0,linked:impacted.includes(key)};
 });
 for(const c of removed)if(!owners.has(c.id))blockers.push('הוסר מחבר מחוץ להיקף · '+c.id);
 const signature=(i:DerivedModel['issues'][number])=>JSON.stringify([i.code,i.elementId,i.severity,i.message]);
 const issues=(d:DerivedModel)=>[...d.issues,...d.hiddenIssues??[],...auditIssues(d)];
 const combined=issues(projected);
 const oldIssues=issues(base).map(signature),fresh=combined.filter(i=>{const j=oldIssues.indexOf(signature(i));if(j<0)return true;oldIssues.splice(j,1);return false});
 const critical=combined.filter(i=>i.severity==='error'||['CD_BOLT','AUDIT_WELD','AUDIT_BOLT','CD_MISSING'].includes(i.code));
 for(const i of critical)if(fresh.includes(i)||['CD_OWNER','CD_MISSING'].includes(i.code)||rows.some(row=>i.elementId===projected.connections.find(c=>c.custom?.site===row.key)?.id))blockers.push(i.message);
 if(p.revision?.locked)blockers.push('המהדורה נעולה');
 for(const row of rows){
  const member=row.key.split('|')[0];
  const slotCuts=projected.connections.flatMap(c=>c.slots??[]).filter(slot=>slot.memberId===member);
  if(slotCuts.some((slot,i)=>slotCuts.slice(0,i).some(x=>len(sub(slot.p,x.p))<.01)))blockers.push(member+' · נמצאו חריצים כפולים באותה נקודה');
  if(/^RS\d+\.\d+$/.test(member)&&!row.owner&&base.connections.some(c=>c.type==='brace'&&c.members.includes(member)))blockers.push(member+' · תמוכה עם מחבר קיים ללא זיהוי בעלות. נדרשת בדיקה במנוע הראשי');
 }
 const targetsIds=new Set(rows.flatMap(row=>row.members));
 const outside=projected.members.flatMap(m=>{
  const old=base.byId.get(m.id);
  if(!old||targetsIds.has(m.id)||!['rafter','column','brace','beam','purlin','girt'].includes(m.kind))return [];
  if(len(sub(m.start,old.start))<.001&&len(sub(m.end,old.end))<.001&&old.profile===m.profile&&JSON.stringify([old.startCut,old.endCut])===JSON.stringify([m.startCut,m.endCut]))return [];
  return [{id:m.id,before:len(sub(old.end,old.start)),after:len(sub(m.end,m.start)),from:old.profile,to:m.profile}];
 });
 const command:Command={label:op.label,run:live=>{
  if(live!==p)throw Error('הפרויקט השתנה. יש לבדוק מחדש');
  if(blockers.length)throw Error(blockers[0]);
  return structuredClone(next);
 }};
 return {command,outside,rows,added,removed,changed,blockers:[...new Set(blockers)],critical,warnings:fresh.filter(i=>i.severity==='warning'),projected};
}
