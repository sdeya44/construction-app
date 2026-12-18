import {kneeFinRecipe} from './convRecipes';
import type {Site} from './detail';
import {tryProfile} from '../profiles/library';
export function horizontalBraceSite(s:Site){
 return !s.cross&&!s.mid&&s.host?.kind==='column'&&Math.abs(s.w.z)>0.9999999&&Math.abs(s.u.z)<1e-7&&['RHS','SHS'].includes(tryProfile(s.main.profile)?.family??'');
}
export function horizontalBrace(){
 const d=kneeFinRecipe('אגד B','studio-horizontal-brace');
 d.name='אגד B · פלטה תחתונה ולשונית אופקית בחריץ';
 d.note='לחתך חלול אופקי מול עמוד. שני ברגים בחפיפה כברירת מחדל. יש לבדוק את המיקום, החריץ והריתוכים.';
 d.horizontalBrace=true;
 for(const op of d.ops)if(op.k==='plate')op.name=op.id==='F1'?'פלטה תחתונה לעמוד':'לשונית עליונה בחריץ';
 return d;
}
