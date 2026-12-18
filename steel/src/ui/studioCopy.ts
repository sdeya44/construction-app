import type {Project,DerivedModel,CustomDetail} from '../model/types'
import {externalIds} from '../geometry/studioFaces'
import {reviewStudio} from './studioReview'
import type {Plan} from './StudioReviewPanel'

export function copyPlan(project:Project,live:DerivedModel,source:string,target:string,detail:CustomDetail):Plan{
 if(source===target||!target)throw Error('בחרו יעד שונה')
 if(externalIds(detail).length)throw Error('נדרש מיפוי מחדש של האלמנטים הנוספים לפני העתקה')
 if(project.detailAssign?.[target])throw Error('ליעד יש כבר פרט מותאם. פתחו אותו לפני החלפה')
 if(Object.keys(project.detailParams?.[source]??{}).length)throw Error('יש למפות ערכי מופע מקומיים לפני העתקה')
 const copy={...structuredClone(detail),id:'cd-'+crypto.randomUUID(),name:detail.name+' · '+target}
 const report=reviewStudio(project,live,[target],copy)
 const at=(d:DerivedModel,k:string)=>d.connections.find(c=>c.custom?.site===k)
 const origin=at(live,source),after=at(report.projected,source)
 if(JSON.stringify(origin)!==JSON.stringify(after))throw Error('ההעתקה משפיעה על מחבר המקור')
 if(origin)for(const id of [...origin.parts,...origin.members]){
  const a=live.byId.get(id),b=report.projected.byId.get(id)
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error('שינוי בגוף משותף עם המקור · '+id)
 }
 const targetConn=at(report.projected,target)
 const snapshot=(d:DerivedModel,conn:typeof origin)=>conn&&({members:conn.members.map(id=>{const m=d.byId.get(id);return {id,profile:m?.profile,start:m?.start,end:m?.end,cope:m?.cope}}),parts:conn.parts.map(id=>d.byId.get(id)),bolts:conn.bolts,welds:conn.welds,slots:conn.slots})
 const before=origin??live.connections.find(c=>c.id===report.rows[0]?.owner)
 const compare={source,target,before:snapshot(live,before),after:snapshot(report.projected,targetConn),definition:copy}
 return {det:copy,asNew:true,project,keys:[target],report,copy:{source,target,details:JSON.stringify(compare,null,2)}}
}
