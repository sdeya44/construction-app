import {useId} from 'react';
import {plateHoles} from './studioBores';
import type {DetailResult,PlateGeom} from '../geometry/detail';
import {cutOutline} from './studioCut';

export const toolNames:Record<string,string>={'plate:rect':'פלטה','plate:tri':'חיזוק',bolts:'ברגים',weld:'ריתוך',holes:'חורים',cut:'חיתוך'};
export function ToolArt({kind}:{kind:string}){
 const key=useId().replace(/:/g,'');
 const fill=(n:number)=>'url(#'+key+n+')';
 const plate=kind==='plate:rect'||kind==='holes';
 const weld=kind==='weld';
 return <svg viewBox="0 0 80 54" aria-hidden="true" style={{stroke:'#233952',strokeWidth:1.2,strokeLinejoin:'round'}}>
 <defs>{[['#ffd690','#ff9517','#e45f09'],['#f7fbff','#c7d5e8','#8294ac'],['#ffdf70','#e29b0b','#94620b'],['#8ffcf2','#15c6bb','#048982']].map(([a,b,c],i)=><linearGradient id={key+i} key={i} x2=".4" y2="1"><stop stopColor={a}/><stop offset=".65" stopColor={b}/><stop offset="1" stopColor={c}/></linearGradient>)}</defs>
 {plate?<><path d="M10 22L22 17 64 4 70 8 70 34 16 51 10 47Z" fill={kind==='holes'?'#889bae':'#b75309'}/><path d="M10 22L64 4 70 8 16 26Z" fill={kind==='holes'?'white':'#ffe4a5'}/><path d="M16 26L70 8V34L16 51Z" fill={fill(kind==='holes'?1:0)}/>{[28,55].map(x=><ellipse key={x} cx={x} cy={47-x*.315} rx="4.3" ry="5" fill="#46536b" stroke="white"/>)}</>:
 kind==='plate:tri'?<><path fill="#037977" d="M9 38L55 4 62 7V37L29 50 9 43Z"/><path fill={fill(3)} d="M12 39L62 7V36L32 46Z"/><path fill="#7bfff4" d="M8 38L30 45 65 33 71 36 30 51 8 43Z"/></>:
 kind==='bolts'?<g transform="rotate(-23 40 27)"><path d="M21 10H65L70 17 65 24H21Z" fill={fill(2)}/>{[43,47,51,55,59,63].map(x=><path key={x} d={'M'+x+' 10l-3 14'} stroke="#825810"/>)}<path d="M7 9L17 3H28L35 11V25L26 32H15L7 24Z" fill={fill(2)}/><path fill="#ffcb43" d="M7 9L17 3 25 10V24L15 32 7 24Z"/><path fill={fill(1)} d="M37 37L46 31H58L66 37V46L58 52H46L37 46Z"/><path fill="#f4f8ff" d="M37 37L46 31H58L66 37 58 43H46Z"/><ellipse cx="51" cy="37" rx="6" ry="3.3" fill="#69778a"/></g>:
 weld?<><path fill={fill(1)} d="M6 34L50 20 74 29V34L30 50 6 40Z"/><path d="M14 35V17L57 3 62 6V24L20 38Z" fill={fill(1)}/><path d="M20 38V20L62 6" fill="none"/><path d="M20 39L64 24" stroke="#7c3cc5" strokeWidth="5"/><path d="M20 39L64 24" stroke="#ebbcff" strokeDasharray="1.4 2" strokeWidth="4"/></>:
 <><path fill={fill(1)} d="M6 25L53 6 74 12V16L65 19V31L74 34V38L26 53 6 47V43L15 40V32L6 29Z"/><path fill="none" d="M6 25L26 31 74 12M26 31V35L18 33V46L26 49 74 34"/><path d="M30 5L51 14V50L30 41Z" fill="#ff6d534a" stroke="#e94d38" strokeDasharray="4 2" strokeWidth="2"/></>}
 </svg>
}
export function PartPrint({g,r}:{g:PlateGeom;r:DetailResult}){
 const cut=cutOutline(g,r),k=Math.min(154/g.w,94/g.h),w=g.w*k/2,h=g.h*k/2;
 return <svg viewBox="-92 -76 220 146" direction="ltr" className="partPrint">
 <defs><linearGradient id="printOrange" x2=".2" y2="1"><stop stopColor="#ffb449"/><stop offset="1" stopColor="#ff8422"/></linearGradient></defs>
 <g transform={'scale('+k+','+(-k)+')'}>{cut&&<polygon points={g.poly.join(' ')} stroke="#8a97a8" strokeDasharray={5/k+' '+4/k} strokeWidth={1/k} fill="none" data-testid="print-stock"/>}<polygon points={(cut??g.poly).join(' ')} stroke="#723e15" strokeWidth={1.3/k} fill={g.poly.length===3?'#20c8b6':'url(#printOrange)'} data-testid={cut?'print-cut':undefined}/>
 {plateHoles(g,r).map(b=>b&&<circle key={b.id} cx={b.x} cy={b.y} r={b.r} fill="white" stroke="#394a60" strokeWidth={1/k}/>)}</g>
 <g stroke="#27384f" fill="none"><path d={`M${-w} ${-h-4}v-15m0 6H${w}m0 -6v15M${w+4} ${-h}h16m-5 0V${h}m5 0h-16`}/>{[-1,1].map(s=><path key={s} d={`M${s*w-3} ${-h-10}l6 -6M${w+12} ${s*h+3}l6 -6`}/>)}</g>
 <g fontSize="13" textAnchor="middle" fontWeight="bold" fill="#153154"><text y={-h-17}>{+g.w.toFixed(2)}</text><text x={w+34} y="4">{+g.h.toFixed(2)}</text></g>
 {cut&&<text x="18" y="68" fontSize="7.5" textAnchor="middle" fill="#4b677d" direction="rtl">חתוכה במגע עם המארח · המידות של מלבן הגלם</text>}
 </svg>
}
