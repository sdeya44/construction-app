import { QtyCard } from './QtyCard';
import { CheckCard } from './CheckCard';
import { WeldQuick } from './WeldQuick';
import {ToolArt,PartPrint,toolNames} from './StudioArt';
import { StudioToolbar5, ComponentTree5, type TbGroup, type TreeRow } from './StudioToolbar5';

import {copyPlan} from './studioCopy';
import {translate} from './studioEdit';
import {horizontalBrace} from '../geometry/studioBrace';
import {StudioPattern} from './StudioPattern';
import { StudioSurface } from './StudioSurface';
import { structural, externalIds, nearby, pickFace } from '../geometry/studioFaces';
import { StudioViews, shiftedDimension } from './StudioViews';
import { StudioReviewPanel, type Plan } from './StudioReviewPanel';
import { replacementSet, reviewStudio } from './studioReview';
import './studio2.css';
import './studio4.css';
import './studio5.css';
import {piercedPlate} from './studioBores';
import {modes,finishMetal,readPref,rememberPref,separation,type Finish} from './studioFinish';
import {offsetExpression} from './studioEdit';
import { stackPlate, flushElementTo, growPlate, promoteToParam, type MateResult } from '../geometry/mates';
import { constraintsOf, linkDim, unlinkDim, type DimField } from '../geometry/constraints';
import { Help } from './fields';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { appendValue, FormulaBuilder, noteOf, readable, toTokens, varLabel, type FxTarget } from './FormulaBuilder';
import * as THREE from 'three';
import { add, dot, len, scale, sub, type Vec3 } from '../core/vec';
import { generate } from '../geometry/generate';
import { memberSolid } from '../geometry/solid';
import { blankDetail, buildDetail, detailPresets, findSite, presetFits, parseSiteKey, similarSites, siteKey, stiffenerPlacement, VAR_HELP, type DetailResult, type Site } from '../geometry/detail';
import { assignDetail, saveDetail } from '../commands/commands';
import type { CustomDetail, DetailOp, DetailParam, DetailRef, Member } from '../model/types';
import { store, useStore } from '../store';
import { tryProfile } from '../profiles/library';
import { SectionCards } from './SectionCards';
import { Icon } from './icons';
import { connShot } from '../view/connShot';
import { PlateWizard } from './PlateWizard';
import { actionsFor, faceAt, memberEdges, memberFaces, memberPoints, plateEdges, plateFaces, platePoints, rankEdges, rankPoints, type EdgeC, type PickMode, type Picked5, type PointC, type Preview5, type Proj } from './studioPick5';
import { bar, buildOverlay, disposeOverlay } from './studioOverlay5';
import { Pick5Card, Props5 } from './StudioPick5';
import { SeamCard } from './SeamCard';
import { Panel6 } from './panel6';
import { defaultSeam, matchPicks, pickOf, seamFrame, type SeamLine, type SeamPick } from '../geometry/weldSeam';

/**
 * סטודיו פרטי חיבור: בונים פרט מחלקים — גוררים מהמחסן (פחים, חיתוכים, חורים, ברגים, ריתוך) אל פנים של האלמנט,
 * המארח או פלטה קיימת. כל רכיב "נצמד" לפנים ושומר מרחקים בנוסחאות — לכן הפרט מתעדכן עם החתך, הזווית והצד.
 * מה שרואים כאן = מה שנבנה במודל (אותו מנוע).
 */
export function DetailStudio() {
  const key = useStore((s) => s.detailStudio);
  if (!key) return null;
  return <Studio key={key} siteKey={key} />;
}

type ToolId = 'plate:rect' | 'plate:tri' | 'plate:cham' | 'plate:round' | 'plate:stiff' | 'plate:rib' | 'endplate' | 'cut' | 'slot' | 'vent' | 'cope' | 'holes' | 'bolts' | 'rod' | 'weld' | 'angle';
const TOOLS: [string, [ToolId, string, string][]][] = [
  ['פחים', [['plate:rect', 'פלטה מלבנית', 'rect'], ['plate:tri', 'גוסט משולש', 'tri'], ['plate:cham', 'פלטה עם קיטום', 'cham'], ['plate:round', 'פלטה עגולה', 'round'], ['plate:stiff', 'צלע חיזוק לווב (I)', 'stiff'], ['plate:rib', 'צלע בסיס (טרפז/משולש)', 'rib']]],
  ['פלטות חכמות', [['endplate', 'פלטת קצה (ניצבת לאלמנט)', 'endplate']]],
  ['חיתוכים', [['cut', 'חיתוך במישור', 'cut'], ['slot', 'חריץ בפרופיל', 'slot'], ['vent', 'חורי אוורור', 'vent'], ['cope', 'קיטום קצה קורה (cope)', 'cope']]],
  ['מחברים', [['holes', 'חורים לברגים', 'holes'], ['bolts', 'ברגים', 'bolts'], ['rod', 'מוט הברגה', 'rod'], ['angle', 'זוויתן L', 'angle']]],
  ['ריתוך', [['weld', 'ריתוך (מסגריה)', 'weld']]],
];
const TOOL_ICON: Record<string, ReactNode> = {
  rib: <path d="M5 21V5l16 16z" />, stiff: <path d="M5 4h5l11 5v10l-11 3H5z" />, rect: <rect x="5" y="7" width="16" height="12" />, tri: <path d="M5 20V6l16 14z" />, cham: <path d="M5 6h10l6 6v8H5z" />, round: <circle cx="13" cy="13" r="8" />,
  endplate: <><rect x="4" y="4" width="5" height="18" /><path d="M9 9h13M9 17h13" /></>, cut: <><path d="M4 22L22 4" strokeDasharray="3 2" /><path d="M8 18l10-10" /></>,
  slot: <><rect x="4" y="8" width="18" height="10" /><path d="M4 13h9" strokeWidth="3" /></>, vent: <><rect x="4" y="7" width="18" height="12" /><circle cx="10" cy="13" r="2" /><circle cx="16" cy="13" r="2" /></>,
  cope: <path d="M4 6h8v5h10v9H4z" />, holes: <><rect x="4" y="5" width="18" height="16" /><circle cx="9" cy="13" r="2.4" /><circle cx="17" cy="13" r="2.4" /></>, bolts: <><path d="M13 3v20" /><path d="M9 3h8v4H9zM9 17h8v3H9z" /></>,
  rod: <path d="M13 2v22M10 6l6 2M10 10l6 2M10 14l6 2M10 18l6 2" />, angle: <path d="M7 4v18h16v-5H12V4z" />, weld: <><path d="M4 20h18M4 20V6" /><path d="M4 20l6-6v6z" fill="currentColor" /></>,
};
const HINT: Record<string, string> = {
  plate: 'על כל פנים: האלמנט, המארח או פלטה', endplate: 'על האלמנט — נצמדת לקצה', cut: 'על האלמנט — במקום החיתוך', slot: 'על האלמנט', vent: 'על האלמנט', cope: 'על קורת I — בקצה הזה',
  holes: 'על פלטה', bolts: 'על פלטה (חורים נוספים אוטומטית)', rod: 'על כל פנים', angle: 'על כל פנים: האלמנט, המארח או פלטה', weld: 'על פלטה — מרותכת למה שהיא יושבת עליו',
};
const OPNAME: Record<DetailOp['k'], string> = { plate: 'פלטה', endplate: 'פלטת קצה', cut: 'חיתוך', shift: 'הסטת קצה', slot: 'חריץ', vent: 'אוורור', cope: 'קיטום קצה', holes: 'חורים', bolts: 'ברגים', rod: 'מוט הברגה', weld: 'ריתוך', angle: 'זוויתן' };
const PREFIX: Record<DetailOp['k'], string> = { plate: 'P', endplate: 'E', cut: 'C', shift: 'M', slot: 'S', vent: 'V', cope: 'K', holes: 'H', bolts: 'B', rod: 'R', weld: 'W', angle: 'L' };
const FACE_NAME: Record<string, string> = { end: 'קצה', 'a+': 'דופן במישור +', 'a-': 'דופן במישור −', 'w+': 'דופן צד +', 'w-': 'דופן צד −', hit: 'פני המגע', opp: 'פנים נגדיות', web: 'ווב', 'z+': 'פנים +', 'z-': 'פנים −' };
/** המידות (משתני פרט, מידות אתר ותוצאות פעולות) שהפעולה משתמשת בהן בשדות הביטוי שלה */
function refsOf(op: DetailOp, known: Record<string, number>): string[] {
  const out = new Set<string>();
  const walk = (o: unknown) => {
    if (typeof o === 'string') { for (const t of o.match(/[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?/g) ?? []) if (t in known && !t.startsWith(`${op.id}.`)) out.add(t); }
    else if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o as Record<string, unknown>)) if (!NON_EXPR.has(k)) walk(v);
  };
  walk(op);
  return [...out];
}
const SHAPE_NAME: Record<string, string> = { rect: 'מלבנית', cham: 'עם קיטום', tri: 'משולש', rtri: 'משולש ישר-זווית', round: 'עגולה', stiff: 'צלע חיזוק', rib: 'צלע בסיס' };
const r0 = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? '?' : String(Math.round(n * 10) / 10));
/** תיאור קריא של פעולה ברשימה: מה זה, מידות, ועל איזה אלמנט במודל הוא יושב (שמות האלמנטים האמיתיים) */
function opDesc(o: DetailOp, res: { plates: Map<string, { w: number; h: number; t: number }>; values: Record<string, number> } | null, mainLabel: string, hostLabel: string): string {
  const on = (r: DetailRef) => (r.on === 'main' ? `האלמנט (${mainLabel})` : r.on === 'host' ? `המארח (${hostLabel})` : r.on.startsWith('member:')?r.on.slice(7): `פלטה ${r.on}`);
  const g = res?.plates.get(o.id);
  switch (o.k) {
    case 'plate': return `${SHAPE_NAME[o.shape] ?? 'פלטה'}${g ? ` ${r0(g.w)}×${r0(g.h)}×${r0(g.t)}` : ''} · יושבת על ${on(o.ref)}, ${o.ref.face.startsWith('skin:')?'פאה '+(Number(o.ref.face.split(':')[3])+1):FACE_NAME[o.ref.face] ?? o.ref.face}`;
    case 'endplate': return `פלטת קצה על קצה ${mainLabel}`;
    case 'holes': return `חורים בפלטה/פנים: ${on(o.ref)}`;
    case 'bolts': return `ברגים לפי החורים ${o.holes}`;
    case 'weld': return `ריתוך הפלטה ${o.part} אל ${o.to === 'host' ? `המארח (${hostLabel})` : `האלמנט (${mainLabel})`}`;
    case 'cut': return `חיתוך קצה ${mainLabel}`;
    case 'shift': return `הסטת ציר ${mainLabel}`;
    case 'slot': return `חריץ בקצה ${mainLabel}`;
    case 'cope': return `קיטום קצה ${mainLabel}`;
    default: return 'ref' in o ? `על ${on((o as { ref: DetailRef }).ref)}` : '';
  }
}
const r5 = (x: number) => Math.round(x / 5) * 5;
/** פתיחת בונה הנוסחאות משדה כלשהו */
const FxCtx = createContext<{ open: (t: FxTarget) => void; det: CustomDetail | null }>({ open: () => {}, det: null });
/** תגית מידה: a,b על הגיאומטריה; c = מרכז הבעלים (הקו מוסט הרחק ממנו במסך); grp = פעולה (P1…) או 'site' */
/** `n` = פתקית על דופן: נורמל הדופן (החוצה) ו-`c` נקודת העוגן עליה; מוצגת רק כשהדופן פונה למצלמה. `id` = מפתח ייחודי כשאותה מידה על כמה דפנות. */
interface Tag { k: string; a: Vec3; b: Vec3; c?: Vec3; grp?: string; n?: Vec3; id?: string }
const fmt = (x: number | undefined) => (x === undefined || !Number.isFinite(x) ? '—' : String(Math.round(x * 10) / 10));
/** פעולות (לפי מזהה) שמשתמשות במשתנה — ישירות או דרך משתנים אחרים שנשענים עליו. סורק רק שדות ביטוי (לא שם/צורה/מצב וכד'). */
const NON_EXPR = new Set(['id', 'k', 'name', 'shape', 'mode', 'kind', 'dir', 'grade', 'std', 'site', 'to', 'part', 'holes', 'suffix', 'face', 'on']);
const idents = (x: string) => x.match(/[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?/g) ?? [];
function opsUsing(det: CustomDetail, name: string): string[] {
  const dep = new Set([name]);
  for (let ch = true; ch;) { ch = false; for (const v of det.vars) if (!dep.has(v.name) && idents(v.expr).some((t) => dep.has(t))) { dep.add(v.name); ch = true; } }
  const hit = (o: unknown): boolean => {
    if (typeof o === 'string') return idents(o).some((t) => dep.has(t));
    if (Array.isArray(o)) return o.some(hit);
    if (o && typeof o === 'object') return Object.entries(o as Record<string, unknown>).some(([k, v]) => !NON_EXPR.has(k) && hit(v));
    return false;
  };
  return det.ops.filter((o) => hit(o)).map((o) => o.id);
}

/** הסטודיו נפתח מהאשף: זוכרים את הפרט שנשמר אחרון, כדי לסמן אותו בחזרה לאשף */
function markPick(id: string) { const r = store.state.studioReturn; if (r) store.set({ studioReturn: { ...r, pick: `custom:${id}` } }); }

/** סגירת הסטודיו; אם נפתח מהאשף — חוזרים לאשף על אותו חיבור, או על החיבור שנבנה עכשיו באותו אתר */
export function closeStudio(pick?: string) {
  const r = store.state.studioReturn;
  if (!r) { store.set({ detailStudio: null, studioConn: null }); return; }
  const d = store.state.derived;
  const cid = d.connections.find((c) => c.custom?.site === r.site)?.id ?? (d.connById.has(r.connId) ? r.connId : r.connId);
  store.set({ detailStudio: null, studioConn: null, studioReturn: null, connWizard: cid, wizardSite: r.site.includes('|x:') ? null : r.site, wizardPick: pick ?? r.pick ?? null });
}

function Studio({ siteKey: key }: { siteKey: string }) {
  const project = useStore((s) => s.project);
  const studioConn = useStore((s) => s.studioConn);
  const { id } = parseSiteKey(key);
  // מודל בסיס ללא הפרט המותאם באתר הזה — רואים את האלמנט "נקי"
  const base = useMemo(() => { const a = { ...(project.detailAssign ?? {}) }; delete a[key]; return generate({ ...project, detailAssign: a }); }, [project, key]);
  const assignedId = project.detailAssign?.[key];
  // פרט התחלתי (הפוך לתבנית מהמודל) נטען פעם אחת; אחרת הפרט המוחל באתר, או פרט ריק
  const draft = useRef<CustomDetail | null>(store.state.studioDraft ?? null);
  const [det, setDetRaw] = useState<CustomDetail>(() => structuredClone(draft.current ?? project.customDetails?.find((x) => x.id === assignedId) ?? blankDetail()));
  useEffect(() => { if (store.state.studioDraft) store.set({ studioDraft: null }); }, []);
  const hist=useRef<CustomDetail[]>([]),future=useRef<CustomDetail[]>([]);
  const latest=useRef(det);latest.current=det;
  function remember(d:CustomDetail){
    hist.current.push(d);if(hist.current.length>80)hist.current.shift();future.current=[];
  }
  const setDet=(fn:(d:CustomDetail)=>CustomDetail)=>{
    const d=latest.current,next=fn(structuredClone(d));
    if(JSON.stringify(d)===JSON.stringify(next))return;
    remember(d);latest.current=next;setDetRaw(next)
  };
  function travel(from:CustomDetail[],to:CustomDetail[]){
    const previous=from.pop();if(!previous)return;
    to.push(latest.current);latest.current=previous;setDetRaw(previous);
  }
  const undo=()=>travel(hist.current,future.current),redo=()=>travel(future.current,hist.current);
  // 6.1: לחיצה ממושכת על "לפני השינוי" — מציג את מצב הרכיב בבחירה (תמונת det) בלי לכתוב להיסטוריה; שחרור מחזיר
  const selSnap=useRef<CustomDetail|null>(null),heldAfter=useRef<CustomDetail|null>(null);
  const holdBefore=(on:boolean)=>{
    if(on){if(heldAfter.current||!selSnap.current)return;heldAfter.current=latest.current;latest.current=selSnap.current;setDetRaw(selSnap.current)}
    else if(heldAfter.current){const a=heldAfter.current;heldAfter.current=null;latest.current=a;setDetRaw(a)}
  };
  const [sel, setSel] = useState<string | null>(()=>location.hash==='#studio2'?det.ops.find(x=>x.k==='plate')?.id??null:null);
  useEffect(()=>{if(!heldAfter.current)selSnap.current=structuredClone(latest.current)},[sel]);
  const [catalog,setCatalog]=useState('');
  const matches=(d:CustomDetail)=>[d.name,d.note,d.category,d.family].join(' ').toLowerCase().includes(catalog.trim().toLowerCase());
  const side=useRef<HTMLElement>(null);
  useEffect(()=>{side.current?.scrollTo(0,0)},[sel]);
  const [surface,setSurface]=useState(false);
  const [activeMember,setActiveMember]=useState('');
  const [picking,setPicking]=useState(false);
  const [armed, setArmed] = useState<ToolId | null>(null);
  const [quad,setQuad]=useState(false);
  const [finish,setFinish]=useState<Finish>('steel');
  const [night,tone]=useState(()=>readPref('tone','night')==='night');
  const [fine,quality]=useState(()=>readPref('quality','fine')==='fine');
  const [spread,explode]=useState(78);
  const [query,search]=useState('');
  const [find,showFind]=useState(false);
  const [adjust,adjusting]=useState(false);
  useEffect(()=>{adjusting(false)},[sel]);
  useEffect(()=>{if(armed||picking||surface)setFinish(f=>f==='split'?'steel':f)},[armed,picking,surface]);
  const [wide,setWide]=useState(false);
  const [plan,setPlan]=useState<Plan|null>(null);
  const [excluded,exclude]=useState<string[]>([]);
  const [preview, setPreview] = useState<string>(key);
  const [scope, setScope] = useState<'one' | 'similar' | 'any'>('one');
  const fromWizard = useRef(!!store.state.studioReturn).current;
  const [msg, setMsg] = useState<string>(() => {
    const back = fromWizard ? ' בסגירה או אחרי החלה חוזרים לאשף החיבורים.' : '';
    const fresh = draft.current && !project.customDetails?.some((x) => x.id === draft.current!.id);
    if (fresh && !draft.current!.ops.length) return `פרט חדש לאתר הזה — בונים, שומרים ומחילים.${back}`;
    if (fresh && detailPresets().some((x) => x.id === draft.current!.id)) return `פרט מוכן מהספרייה המובנית: "${draft.current!.name}" — יתווסף לספריית הפרויקט בשמירה או בהחלה.${back}`;
    if (fresh) return `נוצר פרט מפלטות שנבחרו במודל: "${draft.current!.name}". בדקו, ערכו (⚙ הופך מידה לפרמטר) ושמרו.${back}`;
    return fromWizard ? `נפתח מאשף החיבורים —${back}` : '';
  });
  const [dragState, setDragState] = useState<{ x: number; y: number; lbl: string } | null>(null);
  const [adv, setAdv] = useState<boolean>(() => { try { return localStorage.getItem('ksp-studio-adv') === '1'; } catch { return false; } });
  const [guided,guide]=useState(false),[step,go]=useState(0),[hideLib,collapseLib]=useState(false),[hideProps,collapseProps]=useState(false);
  const toggleAdv = () => setAdv((a) => { const n = !a; try { localStorage.setItem('ksp-studio-adv', n ? '1' : '0'); } catch { /* ללא אחסון */ } return n; });
  const [hl, setHl] = useState<string[]>([]);
  const [direct,editDirect]=useState<{x:number;y:number;id:string;field:'w'|'h'|'t';value:number;expr:string}|null>(null);
  useEffect(()=>editDirect(null),[sel,det]);
  const [tagInfo, setTagInfo] = useState<string | null>(null);
  const [tagAt, setTagAt] = useState<{ x: number; y: number } | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  const resizeBase = useRef<{ id: string; field: 'w' | 'h' | 't'; expr: string; v0: number } | null>(null);
  const [fx, setFx] = useState<FxTarget | null>(null);
  const [fxTokens, setFxTokens] = useState<string[]>([]);
  const [showDims, setShowDims] = useState(true);
  const [tagAll, setTagAll] = useState(false); // 1.148: ברירת מחדל — רק מידות הרכיב הנבחר; "הכול" מציג גם מידות האלמנטים והאתר
  const [dimMode, setDimMode] = useState<'stick' | 'lines'>('stick');
  // 5.0: פריסה חדשה (סרגל עליון + עץ מחבר) עם גיבוי לפריסה הקלאסית; מצב מיקוד; הסתרה/בידוד תצוגה בלבד (לא נשמר בפרט)
  const [lay5, setLay5] = useState<boolean>(() => { try { return localStorage.getItem('ksp-studio-l5') !== '0'; } catch { return true; } });
  const [hid, setHid] = useState<string[]>([]);
  const [clipOpen, setClipOpen] = useState(false);
  const [clip, setClip] = useState<{ axis: 'x' | 'y' | 'z'; off: number; flip: boolean } | null>(null);
  const [isolated, setIsolated] = useState<string | null>(null);
  const [libOpen, setLibOpen] = useState(false);
  const [foc5, setFoc5] = useState(false);
  const [props5, setProps5] = useState(false);
  const [partMenu, setPartMenu] = useState<{ role: 'main' | 'host'; x: number; y: number } | null>(null);
  // 5.0 שלב ב': מצב בחירה (פאה/קצה/נקודה), הבחירה והפעולה הממתינה לאישור (תצוגה מקדימה)
  const [pm5, setPm5] = useState<PickMode | null>(null);
  const [pk5, setPk5] = useState<Picked5 | null>(null);
  const [act5, setAct5] = useState<string | null>(null);
  const pKey = parseSiteKey(preview);
  const pMain = base.byId.get(pKey.id);
  const site = useMemo(() => (pMain ? findSite(base.members, pMain, pKey.end) : null), [base, pMain, pKey.end]);
  const others = useMemo(() => { if (!site) return []; const kill = replacementSet(base, site); return base.members.filter((x) => !kill.has(x.id) && x.id !== site.main.id && x.id !== site.host?.id && x.kind !== 'bolt' && ['column', 'rafter', 'purlin', 'cleat', 'plate', 'brace', 'beam', 'girt'].includes(x.kind)
    && Math.min(len(sub(x.start, site.P)), len(sub(x.end, site.P)), len(sub(scale(add(x.start, x.end), 0.5), site.P))) < 900); }, [base, site]);
  const nearMembers=useMemo(()=>site?base.members.filter(x=>structural(x)&&x.id!==site.main.id&&x.id!==site.host?.id&&nearby(x,site.P)):[],[site,base]);
  const neighbors=useMemo(()=>{const ids=externalIds(det);return [...others,...nearMembers.filter(m=>ids.includes(m.id)&&!others.includes(m))]},[others,nearMembers,det]);
  const res = useMemo(() => (site ? buildDetail(site, det, { others:neighbors,material:project.building.material,overrides:project.detailAssign?.[preview]===det.id?project.detailParams?.[preview]:undefined }) : null), [site, det, neighbors,project,preview]);
  const similar = useMemo(() => ({ similar: similarSites(base.members, key, true, base.connections), any: similarSites(base.members, key, false, base.connections) }), [base, key]);
  const tags = useMemo<Tag[]>(() => {
    if (!site || !res) return [];
    const T: Tag[] = [], s = site;
    if (s.cross) {
      // תושבת פטה: גובה הפטה (לאורך נורמל הגג), רוחב האגף, ורוחב אגף הקורה (לאורך הפטה)
      const o = add(s.P, scale(s.w, -Math.max(220, s.mb * 2)));
      T.push({ k: 'mh', a: o, b: add(o, scale(s.u, s.mh)) });
      const o2 = add(add(s.P, scale(s.w, -Math.max(330, s.mb * 3))), scale(s.u, s.mh));
      T.push({ k: 'mb', a: o2, b: add(o2, scale(s.a, -s.mb)) });
      const hb = res.values.hb ?? 0;
      if (hb > 0) { const o3 = add(s.P, scale(s.a, Math.max(160, s.mb * 1.8))); T.push({ k: 'hb', a: add(o3, scale(s.w, -hb / 2)), b: add(o3, scale(s.w, hb / 2)) }); }
      for (const [id2, g] of res.plates) {
        const top = add(g.center, scale(g.Z, g.t / 2));
        T.push({ k: `${id2}.w`, a: add(add(top, scale(g.X, -g.w / 2)), scale(g.Y, -g.h / 2)), b: add(add(top, scale(g.X, g.w / 2)), scale(g.Y, -g.h / 2)), c: g.center, grp: id2 });
        T.push({ k: `${id2}.h`, a: add(add(top, scale(g.Y, -g.h / 2)), scale(g.X, g.w / 2)), b: add(add(top, scale(g.Y, g.h / 2)), scale(g.X, g.w / 2)), c: g.center, grp: id2 });
      }
      return T.map((t) => ({ ...t, c: t.c ?? s.P, grp: t.grp ?? 'site' }));
    }
    const c0 = add(s.P, scale(s.u, res.sEnd + Math.max(140, s.mh * 1.4)));
    T.push({ k: 'mh', a: add(c0, scale(s.a, -s.mh / 2)), b: add(c0, scale(s.a, s.mh / 2)) });
    const c1 = add(c0, scale(s.u, 90));
    T.push({ k: 'mb', a: add(c1, scale(s.w, -s.mb / 2)), b: add(c1, scale(s.w, s.mb / 2)) });
    if (s.host) {
      const fr = res.frame({ on: 'host', face: 'hit' });
      const hb = res.values.hb ?? 0;
      if (fr && hb > 0) { const b0 = add(fr.base, scale(fr.e1, -Math.max(180, s.mh * 2))); T.push({ k: 'hb', a: add(b0, scale(fr.e2, -hb / 2)), b: add(b0, scale(fr.e2, hb / 2)) }); }
      if (fr && s.hd > 0) { const b1 = add(fr.base, scale(fr.e1, -Math.max(320, s.mh * 3))); T.push({ k: 'hd', a: b1, b: add(b1, scale(fr.n, -s.hd)) }); }
    }
    for (const [id, g] of res.plates) {
      const top = add(g.center, scale(g.Z, g.t / 2));
      // 1.70: הנקודות על שפות הפלטה עצמה — ההיסט נקבע במסך, הרחק ממרכז הפלטה
      T.push({ k: `${id}.w`, a: add(add(top, scale(g.X, -g.w / 2)), scale(g.Y, -g.h / 2)), b: add(add(top, scale(g.X, g.w / 2)), scale(g.Y, -g.h / 2)), c: g.center, grp: id });
      T.push({ k: `${id}.h`, a: add(add(top, scale(g.Y, -g.h / 2)), scale(g.X, g.w / 2)), b: add(add(top, scale(g.Y, g.h / 2)), scale(g.X, g.w / 2)), c: g.center, grp: id });
    }
    return T.map((t) => ({ ...t, c: t.c ?? s.P, grp: t.grp ?? 'site' }));
  }, [site, res]);
  /** פתקיות על דפנות (ברירת מחדל): כל מידה על הדופן שהיא מודדת — האלמנט (רוחב על הדופן העליונה, גובה על הדופן הצדדית, עובי על הקצה), הפלטות והמארח */
  const stickTags = useMemo<Tag[]>(() => {
    if (!site || !res || site.cross) return [];
    const s = site, T: Tag[] = [];
    const along = res.sEnd + Math.max(110, s.mh * 1.2);
    const mk = (k: string, c: Vec3, n: Vec3, grp: string, id: string): Tag => ({ k, id, a: c, b: c, c, n, grp });
    for (const sg of [1, -1]) {
      T.push(mk('mb', add(add(s.P, scale(s.u, along)), scale(s.a, (sg * s.mh) / 2)), scale(s.a, sg), 'site', `mb@${sg}`));
      T.push(mk('mh', add(add(s.P, scale(s.u, along + 80)), scale(s.w, (sg * s.mb) / 2)), scale(s.w, sg), 'site', `mh@${sg}`));
    }
    const mt = res.values.mt ?? 0, mtf = res.values.mtf ?? 0, endC = add(s.P, scale(s.u, res.sEnd));
    if (mt > 0) T.push(mk('mt', add(endC, scale(s.a, s.mh / 2 - mt / 2)), scale(s.u, -1), 'site', 'mt@end'));
    if (mtf > 0 && Math.abs(mtf - mt) > 0.01) T.push(mk('mtf', add(add(endC, scale(s.a, s.mh / 2 - mtf / 2)), scale(s.w, -s.mb / 4)), scale(s.u, -1), 'site', 'mtf@end'));
    if (s.host) {
      const fr = res.frame({ on: 'host', face: 'hit' });
      const hb = res.values.hb ?? 0;
      if (fr && hb > 0) T.push(mk('hb', add(fr.base, scale(fr.e1, -Math.max(160, s.mh * 1.6))), fr.n, 'site', 'hb@hit'));
    }
    for (const [id, g] of res.plates) {
      for (const sg of [1, -1]) {
        const face = add(g.center, scale(g.Z, (sg * g.t) / 2));
        T.push(mk(`${id}.w`, add(face, scale(g.Y, g.h / 4)), scale(g.Z, sg), id, `${id}.w@${sg}`));
        T.push(mk(`${id}.h`, add(face, scale(g.Y, -g.h / 4)), scale(g.Z, sg), id, `${id}.h@${sg}`));
        T.push(mk(`${id}.t`, add(g.center, scale(g.X, (sg * g.w) / 2)), scale(g.X, sg), id, `${id}.t@${sg}`));
      }
    }
    return T;
  }, [site, res]);
  const fxGroups = useMemo(() => [
    { title: 'האלמנט', items: ['mh', 'mb', 'mt', 'mtf'] },
    { title: 'המארח', items: site?.host ? ['hb', 'hh', 'htf', 'htw', 'hd'] : [] },
    { title: 'זווית ואורך', items: ['ang', 'send'] },
    { title: 'פלטות', items: det.ops.filter((o) => o.k === 'plate' || o.k === 'endplate').flatMap((o) => [`${o.id}.w`, `${o.id}.h`, `${o.id}.t`]) },
    { title: 'משתנים שלי', items: det.vars.map((v) => v.name) },
  ], [det, site]);
  const openFx = (t: FxTarget) => { setFx(t); setFxTokens(toTokens(t.value)); };
  const onTag = (k: string, at?: DOMRect) => {
    if (fx) { setFxTokens((t) => appendValue(t, k)); return; }
    const st = stageRef.current?.getBoundingClientRect();
    if(!adv&&at&&st&&sel){
      const op=det.ops.find(o=>o.id===sel), f=k.split('.')[1];
      if((op?.k==='plate'||op?.k==='endplate')&&(f==='w'||f==='h'||f==='t')&&k===sel+'.'+f&&res?.plates.has(sel)){
        editDirect({id:sel,field:f,x:Math.max(6,Math.min(st.width-206,at.left-st.left-68)),y:Math.max(6,Math.min(st.height-100,at.top-st.top-30)),value:res.plates.get(sel)![f],expr:op[f]});return
      }
    }
    setTagAt(at && st ? { x: at.left - st.left + at.width / 2, y: at.bottom - st.top + 8 } : null);
    setTagInfo(k); setHl(opsUsing(det, k));
  };
  /** שינוי גודל פלטה בגרירת ידית בשרטוט: ערך מספרי מוחלף; נוסחה נשמרת ומתווספת לה הפרש (כך הקישור לפרמטרים לא נשבר). הגרירה כולה = פעולה אחת בביטול */
  const resizeOp = (id: string, field: 'w' | 'h' | 't', nv: number, v0: number, first: boolean) => {
    if (first) { const o = det.ops.find((x) => x.id === id); if (!o || !('w' in o)) return; resizeBase.current = { id, field, expr: String((o as unknown as Record<string, string>)[field]), v0 }; remember(det); }
    const b = resizeBase.current; if (!b || b.id !== id) return;
    const dlt = Math.round((nv - b.v0) * 10) / 10;
    let expr = b.expr;
    if (dlt !== 0) {
      if (/^-?\d+(\.\d+)?$/.test(b.expr.trim())) expr = String(Math.round((Number(b.expr) + dlt) * 10) / 10);
      else {
        const m = /^(.*\S)\s*([+-])\s*(\d+(?:\.\d+)?)$/.exec(b.expr.trim());
        const base = m ? m[1]! : b.expr.trim(), prev = m ? (m[2] === '-' ? -1 : 1) * Number(m[3]) : 0, tot = Math.round((prev + dlt) * 10) / 10;
        expr = tot === 0 ? base : `${base} ${tot > 0 ? '+' : '-'} ${Math.abs(tot)}`;
      }
    }
    setDetRaw((d) => ({ ...d, ops: d.ops.map((o) => (o.id === id ? ({ ...o, [field]: expr } as DetailOp) : o)) }));
  };
  curOps.current = det.ops;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (plan) return;
      if(find){if(e.key==='Escape')showFind(false);return}
      if(e.key==='Escape'&&finish==='split'){setFinish('steel');return}
      if(e.key==='Escape'&&adjust){adjusting(false);return}
      
      if(e.key==='Escape'&&wide){setWide(false);return}
      if(direct&&e.key==='Escape'){editDirect(null);return}
      if(picking&&e.key==='Escape'){setPicking(false);return}
      if(pm5&&e.key==='Escape'){if(act5)setAct5(null);else if(pk5)setPk5(null);else setPm5(null);return}
      // 6.1: Ctrl+Enter = שמירה והחלה (גם מתוך שדה — השדה נסגר קודם כדי שהערך יישמר)
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && det.ops.length && res && Object.keys(res.errors).length === 0) {
        e.preventDefault(); (e.target as HTMLElement)?.blur?.(); setTimeout(() => apply(!!inLib && changed), 0); return;
      }
      if ((e.target as HTMLElement)?.matches?.('input,select,textarea')) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && sel && lay5) {
        if (e.key.toLowerCase() === 'i') { e.preventDefault(); isolate(sel); return; }
        if (e.key.toLowerCase() === 'h') { e.preventDefault(); toggleHid(sel); return; }
      }
      if (e.key === 'Escape') { if (armed) setArmed(null); else close(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) delOp(sel);
      if ((e.ctrlKey || e.metaKey) && ['z','y'].includes(e.key.toLowerCase())) { e.preventDefault(); (e.shiftKey||e.key.toLowerCase()==='y'?redo:undo)(); }
    };
    const shortcut=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&(e.code==='KeyK'||e.key.toLowerCase()==='k')){
       e.stopImmediatePropagation();e.preventDefault();if(!plan){showFind(!find);search('')}
      }
    };
    window.addEventListener('keydown',shortcut,true);
    window.addEventListener('keydown', k); return () => {window.removeEventListener('keydown', k);window.removeEventListener('keydown',shortcut,true)};
  });
  const usedKeys = Object.entries(project.detailAssign ?? {}).filter(([k, v]) => v === det.id && k !== key).map(([k]) => k);
  const usedBy = usedKeys.length;
  const usedLocal = usedKeys.filter((k) => Object.keys(project.detailParams?.[k] ?? {}).length > 0).length;
  const close = () => closeStudio();
  const main = base.byId.get(id);
  const live = store.state.derived;
  // אשף הפלטה (חלק מהסטודיו): החיבור הרגיל באתר הזה — לפי בחירה, או החיבור של האלמנט הקרוב לקצה
  const stdConn = (studioConn && live.connById.get(studioConn)) || (site ? live.connections.find((c) => c.type !== 'custom' && c.members.includes(id) && c.parts.some((pid) => { const pm = live.byId.get(pid); return !!pm && len(sub(scale(add(pm.start, pm.end), 0.5), site.P)) < 700; })) : undefined);
  if (!main || !site || !res) return (
    <div className="overlay"><div className="dialog wide"><header><h2>סטודיו פרטים{stdConn ? ` — ${stdConn.label}` : ''}</h2><button className="icon-btn" onClick={close} aria-label="סגירה" data-testid="ds-close"><Icon name="x" /></button></header>
      <div className="body">{stdConn ? <div data-testid="ds-plate-wizard"><PlateWizard c={stdConn} /></div> : 'לא נמצא אלמנט לקצה הזה.'}</div></div></div>
  );

  const nextId = (k: DetailOp['k']) => { let i = 1; while (det.ops.some((o) => o.id === `${PREFIX[k]}${i}`)) i++; return `${PREFIX[k]}${i}`; };
  const addOp = (op: DetailOp) => { setDet((d) => ({ ...d, ops: [...d.ops, op] })); setSel(op.id); };
  const patchOp = (opId: string, patch: Partial<DetailOp> & Record<string, unknown>) => setDet((d) => ({ ...d, ops: d.ops.map((o) => (o.id === opId ? ({ ...o, ...patch } as DetailOp) : o)) }));
  const delOp = (opId: string) => setDet((d) => {
    const kill = new Set([opId]);
    for (let ch = true; ch;) { ch = false; for (const o of d.ops) if (!kill.has(o.id) && ((('ref' in o) && kill.has(o.ref.on)) || (o.k === 'bolts' && kill.has(o.holes)) || (o.k === 'weld' && kill.has(o.part)) || (o.k === 'slot' && !!o.for && kill.has(o.for)))) { kill.add(o.id); ch = true; } }
    return { ...d, ops: d.ops.filter((o) => !kill.has(o.id)) };
  });
  const moveOp = (opId: string, dir: -1 | 1) => setDet((d) => { const i = d.ops.findIndex((o) => o.id === opId), j = i + dir; if (j < 0 || j >= d.ops.length) return d; const ops = [...d.ops]; [ops[i], ops[j]] = [ops[j], ops[i]]; return { ...d, ops }; });

  /** הנחת כלי על פגיעה בתלת-ממד */
  const place = (tool: ToolId, hit: Hit): boolean => {
    const err = (m: string) => { setMsg(m); return false; };
    const ref = refFromHit(hit, res, site, tool);
    if (!ref) return err('אי אפשר להניח כאן');
    if (tool === 'plate:stiff') {
      // S4: צלע חיזוק יושבת על ווב האלמנט (לא על הפנים שנלחצו)
      const pl = stiffenerPlacement(site, true);
      if (!pl) return err('צלע חיזוק דורשת אלמנט בפרופיל I (עם ווב ואגפים) באתר הזה');
      addOp({ k: 'plate', id: nextId('plate'), ref: pl.ref, mode: 'stand', spin: pl.spin, off: pl.off, shape: 'stiff', w: '1', h: '1', t: '10', ch: '0', corners: [false, false, false, false], stiff: { inset: '2', gap: '0', clipWeb: '12', clipTip: '0' } });
      return true;
    }
    if (tool.startsWith('plate:')) {
      const shape = tool.split(':')[1] as 'rect' | 'tri' | 'cham' | 'round' | 'stiff' | 'rib';
      const onEnd = ref.on === 'main' && ref.face === 'end';
      addOp({ k: 'plate', id: nextId('plate'), ref, mode: onEnd || shape === 'tri' || shape === 'cham' || shape === 'stiff' || shape === 'rib' ? 'stand' : 'flat', spin: '0', off: '0', shape, ...(shape === 'rib' ? { rib: { hOuter: '0', clip: '10' } } : {}), ...(shape === 'stiff' ? { stiff: { inset: '2', gap: '0', clipWeb: '12', clipTip: '0' } } : {}), w: shape === 'tri' ? '150' : 'max(mb, hb) + 20', h: shape === 'tri' ? '150' : 'r5(mh/sin(ang))', t: '10', ch: shape === 'cham' ? '50' : '0', corners: [shape === 'cham', false, false, false] });
    } else if (site.cross && ['endplate', 'cut', 'slot', 'vent', 'cope'].includes(tool)) {
      return err('בתושבת פטה הפטה רציפה — אין חיתוך, חריץ או פלטת קצה. בונים את התושבת מפחים על פני הקורה ופני הווב');
    } else if (tool === 'endplate') {
      if (hit.role !== 'main') return err(HINT.endplate);
      if (det.ops.some((o) => o.k === 'endplate')) return err('לקצה הזה כבר יש פלטת קצה');
      const ops: DetailOp[] = [];
      if (!det.ops.some((o) => o.k === 'cut')) ops.push({ k: 'cut', id: nextId('cut'), kind: 'perp', at: 'r5(mh/2/tan(ang)) + 20' });
      const eid = nextId('endplate');
      ops.push({ k: 'endplate', id: eid, t: '15', w: 'mh+40', h: 'mb+40', dx: '0', dy: '0' });
      setDet((d) => ({ ...d, ops: [...d.ops, ...ops] })); setSel(eid);
      if (ops.length > 1) setMsg('נוסף גם חיתוך ניצב — פלטת קצה צריכה קצה נקי');
    } else if (tool === 'cut') {
      if (hit.role !== 'main') return err(HINT.cut);
      const at = String(Math.max(10, r5(dot(sub(hit.p, site.P), site.u))));
      const ex = det.ops.find((o) => o.k === 'cut');
      if (ex) { patchOp(ex.id, { at }); setSel(ex.id); } else addOp({ k: 'cut', id: nextId('cut'), kind: 'perp', at });
    } else if (tool === 'slot') {
      if (hit.role !== 'main') return err(HINT.slot);
      addOp({ k: 'slot', id: nextId('slot'), L: '100', w: '12', dir: 'a' });
    } else if (tool === 'cope') {
      if (hit.role !== 'main') return err(HINT.cope);
      if (det.ops.some((o) => o.k === 'cope')) return err('לקצה הזה כבר יש קיטום');
      addOp({ k: 'cope', id: nextId('cope'), topC: '100', topD: '40', botC: '', botD: '', r: '0' });
    } else if (tool === 'vent') {
      if (hit.role !== 'main') return err(HINT.vent);
      addOp({ k: 'vent', id: nextId('vent'), d: '12', at: '30' });
    } else if (tool === 'holes') {
      if (hit.role !== 'plate') return err(HINT.holes);
      addOp({ k: 'holes', id: nextId('holes'), ref, rows: '1', cols: '2', px: '60', py: '60', d0: 'd0' });
    } else if (tool === 'bolts') {
      if (hit.role !== 'plate') return err(HINT.bolts);
      let h = det.ops.find((o) => o.k === 'holes' && o.ref.on === ref.on);
      const ops: DetailOp[] = [];
      if (!h) { h = { k: 'holes', id: nextId('holes'), ref, rows: '1', cols: '2', px: '60', py: '60', d0: 'd0' }; ops.push(h); }
      if (det.ops.some((o) => o.k === 'bolts' && o.holes === h!.id)) return err('לחורים האלה כבר יש ברגים');
      const bid = nextId('bolts');
      ops.push({ k: 'bolts', id: bid, holes: h.id, d: 'd', grade: '8.8', site: true });
      setDet((d) => ({ ...d, ops: [...d.ops, ...ops] })); setSel(bid);
    } else if (tool === 'angle') {
      addOp({ k: 'angle', id: nextId('angle'), name: 'זוויתן', ref, H: '60', B: '60', t: '6', w: '100' });
    } else if (tool === 'rod') {
      addOp({ k: 'rod', id: nextId('rod'), ref, d: '20', L: '200' });
    } else if (tool === 'weld') {
      if (hit.role !== 'plate' || !hit.op) return err(HINT.weld);
      if(det.ops.some(o=>o.k==='weld'&&o.part===hit.op&&!o.to))return err('לריתוך נוסף בחרו פלטה ואז הוסף ריתוך לפלטה ובחרו יעד אחר');
      addOp({ k: 'weld', id: nextId('weld'), part: hit.op, a: '5', site: false });
    }
    setMsg('');
    return true;
  };
  const moveSource=useRef<CustomDetail|null>(null);
  const moveSel=(id:string,u:number,v:number,first:boolean)=>{
   if(first){moveSource.current=latest.current;remember(latest.current)}
   if(moveSource.current)setDetRaw(translate(moveSource.current,id,u,v))
  };

  const eligible = scope === 'one' ? [key] : scope === 'similar' ? similar.similar : similar.any;
  const surfaces=[res.main,...(site.host?[site.host]:[]),...nearMembers];
  const newSkin=(ref:DetailRef)=>{
   addOp({k:'plate',id:nextId('plate'),name:'פלטה על פאה',mode:'flat',ref,shape:'rect',off:'0',spin:'0',w:'80',h:'120',t:'10',ch:'0',corners:[false,false,false,false]});
   setMsg('הפלטה מקושרת לפאה. בדקו את המידות והגדירו חיבור.');
  };
  const bindSkin=(ref:DetailRef)=>{
    const op=det.ops.find(x=>x.id===sel);
    if(op?.k!=='plate'){setMsg('בחרו פלטה בעץ הפעולות');return}
    patchOp(op.id,{ref});setMsg('עודכנה פאת הייחוס של '+op.id);
  };
  const pickSkin=(hit:Hit)=>{
    const m=surfaces.find(x=>x.id===hit.mid);
    const f=m&&pickFace(m,site.P,hit.p,hit.n);
    if(!m||!f){setMsg('בחרו משטח אורך ישר של פרופיל, מחוץ לפלטה או לבורג');return}
    const d=sub(hit.p,f.frame.base);
    newSkin({on:m.id===site.main.id?'main':m.id===site.host?.id?'host':'member:'+m.id,face:f.key,along:String(Math.round(dot(d,f.frame.e1)*10)/10),across:String(Math.round(dot(d,f.frame.e2)*10)/10)});
    setActiveMember(m.id);setPicking(false);
  };
  const acts5 = useMemo(() => (pk5 ? actionsFor(pk5, { ops: det.ops, mainId: site.main.id, hostId: site.host?.id, nextWeldId: nextId('weld') }) : []), [pk5, det.ops, site]); // eslint-disable-line react-hooks/exhaustive-deps
  const pv5 = acts5.find((a) => a.id === act5)?.preview ?? null;
  const run5 = (a: typeof acts5[number]) => {
    const r = a.run;
    if (r.k === 'plate') newSkin(r.ref); else if (r.k === 'weld') { addOp(r.op); setMsg('נוסף ריתוך באורך הקצה. בחרו יעד ובדקו את קו המגע'); } else { patchOp(r.opId, r.patch); setSel(r.opId); setMsg('הקיטום עודכן בפלטה ' + r.opId); }
    setAct5(null); setPk5(null);
  };
  const setMode5 = (m: PickMode | null) => { setPm5(m); setPk5(null); setAct5(null); if (m) { setArmed(null); setPicking(false); setSurface(false); setPartMenu(null); } };
  useEffect(() => { if (armed || picking || surface || fx) setPm5(null); }, [armed, picking, surface, fx]);
  const keysFor=eligible.filter(k=>k===key||!excluded.includes(k));
  const errors = res.issues.filter((i) => i.severity === 'error');
  const inLib = project.customDetails?.find((x) => x.id === det.id);
  const changed = !!inLib && JSON.stringify(inLib) !== JSON.stringify(det);
  const apply = (asNew = false) => {
    if(preview!==key){window.alert('חזרו למקור להחלה רגילה או בחרו בדיקת עותק עצמאי ליעד');return}
    let d = det;
    if (asNew) {
      const names = new Set((project.customDetails ?? []).map((x) => x.name));
      let nm = det.name; if (names.has(nm)) { let k = 2; while (names.has(`${det.name} (${k})`)) k++; nm = `${det.name} (${k})`; }
      d = { ...structuredClone(det), id: `cd-${Date.now().toString(36)}`, name: nm };
    }
    try {
      const report=reviewStudio(project,live,keysFor,d);
      setPlan({report,det:d,asNew,keys:keysFor,project});
    } catch(e) {setMsg('בדיקת ההחלה נכשלה · '+String(e))}
  };
  const commitPlan=()=>{
    if(!plan)return;
    const {det:d,asNew}=plan;
    if(plan.project!==store.state.project)throw Error('המודל השתנה. יש לבדוק שוב');
    if(!store.exec(plan.report.command))throw Error('ההחלה נכשלה. חזרו לעריכה');
    setPlan(null);
    if(plan.copy){setPreview(key);setMsg('עותק עצמאי הוחל על '+plan.copy.target);return}
    if(asNew)setDetRaw(d);
    // נפתח מהאשף: אחרי החלה חוזרים לאשף, עם הפרט שהוחל מסומן
    if (store.state.studioReturn) { closeStudio(`custom:${d.id}`); return; }
    setMsg(`הפרט "${d.name}" ${asNew ? 'נשמר כפרט חדש ו' : ''}הוחל על ${keysFor.length} קצוות${asNew && inLib ? ` — "${inLib.name}" נשאר בספרייה כמו שהיה` : ''}`);
  };
  const loadPreset = (p: CustomDetail, copy: boolean) => { setDet(() => (copy ? { ...structuredClone(p), id: `cd-${Date.now().toString(36)}` } : structuredClone(p))); setSel(null); };
  const mode=guided?'guided':adv?'pro':'quick';
  const stages=['בחרו פאה של אחד המשתתפים','הגדירו חיתוך ומרווח לפי הצורך','הניחו פלטה ובדקו את מידותיה','בחרו פלטה והוסיפו חורים וברגים','בחרו פלטה לריתוך או הוסיפו חיזוק','בדקו את השפעת השינוי לפני אישור'];
  const common=['plate:rect','bolts','weld','cut','holes','plate:tri'];
  const allowed=[[],['cut','cope','slot'],['plate:rect','plate:tri','plate:cham','plate:round','endplate'],['holes','bolts','rod'],['weld','plate:stiff','plate:rib'],[]][step];
  const allTools=TOOLS.flatMap(t=>t[1]);
  const displayed:typeof TOOLS=mode==='pro'?TOOLS:[['כלים',(guided?allowed:common).map(id=>allTools.find(x=>x[0]===id)!)],...(!guided?TOOLS.map(([g,t]):typeof TOOLS[number]=>[g,t.filter(x=>!common.includes(x[0]))]).filter(t=>t[1].length):[])];
  function gotoStage(i:number){
    go(i);setPicking(false);setArmed(null);setSurface(i===0);setWide(false);collapseProps(false);collapseLib(false)
  }
  const plate=sel?res.plates.get(sel):undefined;
  const selectedOp=det.ops.find(x=>x.id===sel);
  const matchesTool=allTools.filter(([id,label])=>(label+' '+(toolNames[id]??'')+' '+id).toLowerCase().includes(query.trim().toLowerCase()));
  function chooseTool(tool:ToolId){setFinish(f=>f==='split'?'steel':f);setArmed(tool);setPicking(false);showFind(false);if(guided)guide(false);setSurface(false)}
  function reveal(which:string){
    setWide(false);collapseProps(false);
    requestAnimationFrame(()=>{const node=side.current?.querySelector<HTMLElement>(which);
      if(node instanceof HTMLDetailsElement)node.open=true;
      node?.scrollIntoView({block:'start'});node?.querySelector('input')?.focus({preventScroll:true})})
  }
  function newDraft(){
    if(det.ops.length&&!window.confirm('לעבור לטיוטה ריקה? השינוי נשאר בסטודיו עד להחלה. ניתן לבטל.'))return;
    setDet(()=>blankDetail());setSel(null);setArmed(null);setPicking(false);setSurface(false);setMsg('בחרו אלמנט ופאה ליצירת חלק ראשון');if(guided)gotoStage(0)
  }
  const selOp=sel?det.ops.find((o) => o.id === sel):undefined;
  // ── ריתוך כתפר בין שני חלקים ──
  const [lt5, setLt5] = useState<number | null>(() => { const v = Number(localStorage.getItem('ksp-studio-lt5')); return v >= 258 && v <= 560 ? v : null; });
  const [mode6, setMode6s] = useState<'simple' | 'adv'>(() => { try { return localStorage.getItem('ksp-studio-mode6') === 'adv' ? 'adv' : 'simple'; } catch { return 'simple'; } });
  const setMode6 = (m: 'simple' | 'adv') => { setMode6s(m); try { localStorage.setItem('ksp-studio-mode6', m); } catch { /* ללא אחסון */ } };
  const setLt = (v: number | null) => { setLt5(v); try { if (v) localStorage.setItem('ksp-studio-lt5', String(v)); else localStorage.removeItem('ksp-studio-lt5'); } catch { /* ללא אחסון */ } };
  const [seamD, setSeamD] = useState<{ a: string; b: string; picks: SeamPick[] } | null>(null);
  const [seamStep, setSeamStep] = useState<'A' | 'B' | 'lines'>('A');
  const [seamHover, setSeamHover] = useState<number | null>(null);
  const seamOp = !seamD && selOp?.k === 'weld' && selOp.seam ? selOp : undefined;
  const seamCtx = useMemo(() => {
    const a = seamD ? seamD.a : seamOp?.part ?? '', b = seamD ? seamD.b : seamOp?.to ?? '';
    if (!seamD && !seamOp) return null;
    const cands: SeamLine[] = a && b ? res.seamLines(a, b) : [];
    const picks = seamD ? seamD.picks : seamOp!.seam!.picks, fr = seamFrame(site.P, site.u, site.a), m = matchPicks(cands, picks, fr);
    return { a, b, cands, picks, fr, on: cands.map((c) => m.lines.includes(c)), draft: !!seamD };
  }, [seamD, seamOp, res, site]);
  const seamParts = useMemo(() => {
    const out: { on: string; label: string }[] = [{ on: 'main', label: `האלמנט · ${main.label}` }];
    if (site.host) out.push({ on: 'host', label: `המארח · ${site.host.label}` });
    for (const [id] of res.plates) { const o = det.ops.find((x) => x.id === id); out.push({ on: id, label: `פלטה ${id}${o?.k === 'plate' && o.name ? ` · ${o.name}` : ''}` }); }
    for (const m of others) if (!['bolt'].includes(m.kind)) out.push({ on: 'member:' + m.id, label: m.label ?? m.id });
    return out;
  }, [res, site, others, det.ops, main.label]);
  const seamSetPicks = (picks: SeamPick[]) => { if (seamD) setSeamD({ ...seamD, picks }); else if (seamOp) patchOp(seamOp.id, { seam: { picks } }); };
  const seamToggle = (i: number) => {
    if (!seamCtx) return;
    const c = seamCtx.cands[i]; if (!c) return;
    if (seamCtx.on[i]) seamSetPicks(seamCtx.picks.filter((pk) => !matchPicks([c], [pk], seamCtx.fr).lines.length));
    else seamSetPicks([...seamCtx.picks, pickOf(seamCtx.fr, c)]);
  };
  const seamPicksOf = (lines: SeamLine[]) => lines.map((l) => pickOf(seamCtx!.fr, l));
  const seamPartAt = (on: string) => {
    if (!seamD || seamStep === 'lines') return;
    if (seamStep === 'A') { setSeamD({ ...seamD, a: on, b: seamD.b === on ? '' : seamD.b, picks: [] }); setSeamStep(seamD.b && seamD.b !== on ? 'lines' : 'B'); }
    else { setSeamD({ ...seamD, b: on, a: seamD.a === on ? '' : seamD.a, picks: [] }); setSeamStep(seamD.a && seamD.a !== on ? 'lines' : 'A'); }
  };
  const seamConfirm = () => {
    if (!seamD || !seamCtx) return;
    // part חייב להיות פלטה או 'main' (מוסכמת הפעולה): אם A הוא אלמנט אחר והשני פלטה — מחליפים
    let { a, b } = seamD; const isPart = (x: string) => x === 'main' || res.plates.has(x);
    if (!isPart(a) && isPart(b)) [a, b] = [b, a];
    addOp({ k: 'weld', id: nextId('weld'), part: a, to: b, a: '4', site: false, seam: { picks: seamD.picks } });
    setSeamD(null); setSeamStep('A'); setMsg('הריתוך נוסף. אפשר לערוך את גודל הגרון ואת הקווים בכרטיס התפר');
  };
  const seamStart = () => { setArmed(null); setPicking(false); setSurface(false); setSeamD({ a: '', b: '', picks: [] }); setSeamStep('A'); setMsg('לחצו על החלק הראשון של הריתוך'); };
  const seamClose = () => { setSeamD(null); setSeamStep('A'); setSeamHover(null); };
  const opPropsEl=(embedded:boolean)=>selOp?<OpProps embedded={embedded} refs={refsOf(selOp, res.values)} onVar={(n) => { setTagInfo(n); setHl(opsUsing(det, n)); }} desc={opDesc(selOp, res, main.label, site.host?.label ?? 'קצה חופשי')} op={selOp} det={det} res={res} patch={(p) => patchOp(sel!, p)} mate={(fn) => { const r = fn(det); if ('error' in r) setMsg(r.error); else { setDet(() => r.det); setSel(r.sel); setMsg(''); } }} />:null;
  const operationTree=(<section className="ss-card k3tree"><h4>רכיבים ופעולות</h4>
            <ol className="ss-ops" data-testid="ds-ops">
              {det.ops.map((o) => (
                <li key={o.id} className={`k-${o.k} ${sel === o.id ? 'sel' : ''}${res.errors[o.id] || Object.keys(res.errors).some((k) => k.startsWith(`${o.id}.`)) ? ' bad' : ''}`} onClick={() => setSel(o.id)} data-testid={`ds-op-${o.id}`} title={opDesc(o, res, main.label, site.host?.label ?? 'קצה חופשי')}>
                  <ToolArt kind={o.k==='plate'?(o.shape==='tri'||o.shape==='rtri'?'plate:tri':'plate:rect'):o.k}/><span className="mono">{o.id}</span> <b>{OPNAME[o.k]}{o.k === 'plate' && o.name ? ` · ${o.name}` : ''}</b>
                  <span className="ss-on">{opDesc(o, res, main.label, site.host?.label ?? 'קצה חופשי')}</span>
                  <span className="ss-btns"><button onClick={(e) => { e.stopPropagation(); moveOp(o.id, -1); }} aria-label="למעלה">▲</button><button onClick={(e) => { e.stopPropagation(); moveOp(o.id, 1); }} aria-label="למטה">▼</button><button onClick={(e) => { e.stopPropagation(); delOp(o.id); if (sel === o.id) setSel(null); }} aria-label="מחיקה">✕</button></span>
                </li>
              ))}
              {!det.ops.length && <li className="ds-steps" data-testid="ds-steps">בחרו כלי ולחצו במודל. הרכיבים שתוסיפו יופיעו כאן.</li>}
            </ol>
          </section>);

  // ───────── 5.0: סרגל כלים עליון, עץ מחבר, ספרייה בחלון — שכבת ממשק בלבד (הפעולות הן אלה הקיימות) ─────────
  const toolArt = (tid: ToolId, ic: string) => toolNames[tid] ? <ToolArt kind={tid} /> : <svg viewBox="0 0 26 26">{TOOL_ICON[ic]}</svg>;
  const toolItem = (tid: ToolId) => { const t = allTools.find((x) => x[0] === tid)!; return { id: tid, label: toolNames[tid] || t[1], hint: HINT[tid.split(':')[0]] ?? '', art: toolArt(tid, t[2]), on: armed === tid, onPick: () => chooseTool(tid) }; };
  const doMate = (fn: (d: CustomDetail) => MateResult) => { const r = fn(det); if ('error' in r) setMsg(r.error); else { setDet(() => r.det); setSel(r.sel); setMsg(''); } };
  const selPlate = selectedOp?.k === 'plate' ? selectedOp : undefined;
  const FAM5: [string, string, ToolId[], ReactNode][] = [
    ['plates', 'פלטות', ['plate:rect', 'plate:tri', 'plate:cham', 'plate:round', 'endplate'], <svg viewBox="0 0 26 26"><rect x="4" y="7" width="18" height="12" /></svg>],
    ['stiff', 'חיזוקים', ['plate:stiff', 'plate:rib', 'angle'], <svg viewBox="0 0 26 26"><path d="M5 21V5l16 16z" /></svg>],
    ['bolts', 'ברגים וחורים', ['holes', 'bolts', 'rod'], <svg viewBox="0 0 26 26"><circle cx="9" cy="13" r="3" /><circle cx="18" cy="13" r="3" /></svg>],
    ['weld', 'ריתוכים', ['weld'], <svg viewBox="0 0 26 26"><path d="M4 21h18M4 21V5" /><path d="M4 21l7-7v7z" fill="currentColor" /></svg>],
    ['cuts', 'חיתוכים ועיבוד', ['cut', 'slot', 'vent', 'cope'], <svg viewBox="0 0 26 26"><path d="M4 22L22 4" strokeDasharray="3 2" /><path d="M8 18l10-10" /></svg>],
  ];
  const groups5: TbGroup[] = [
    ...FAM5.map(([key, label, ids, icon]): TbGroup => ({ key, label, icon, items: ids.map(toolItem) })),
    { key: 'place', label: 'מיקום והצמדות', icon: <svg viewBox="0 0 26 26"><path d="M13 3v20M3 13h20M9 7l4-4 4 4M9 19l4 4 4-4M7 9l-4 4 4 4M19 9l4 4-4 4" /></svg>,
      note: selPlate ? undefined : 'בחרו פלטה במודל או בעץ כדי להפעיל את הפעולות',
      items: [
        { id: 'adjust', label: 'הזזה וסיבוב', hint: 'שינוי ביחס למיקום הנוכחי: לאורך, לרוחב, זווית', art: <svg viewBox="0 0 26 26"><path d="M13 3v20M3 13h20" /></svg>, disabled: !selPlate, onPick: () => { adjusting(true); } },
        { id: 'stack', label: 'פלטה זהה מעליה', hint: 'שכפול צמוד (הצמדה לפאה)', art: <svg viewBox="0 0 26 26"><rect x="4" y="12" width="18" height="8" /><rect x="4" y="5" width="18" height="6" /></svg>, disabled: !selPlate, onPick: () => doMate((d) => stackPlate(d, selPlate!.id)) },
        { id: 'flush', label: 'הצמד קצה אלמנט לפלטה', hint: 'מקצר את האלמנט עד לפלטה', art: <svg viewBox="0 0 26 26"><path d="M4 8h10v10H4zM14 13h8" /></svg>, disabled: !selPlate, onPick: () => doMate((d) => flushElementTo(d, selPlate!.id)) },
        { id: 'constraints', label: 'אילוצים ותלויות', hint: 'רשימת האילוצים, שחרור וקישור מידות', art: <svg viewBox="0 0 26 26"><path d="M5 8h16M5 13h16M5 18h16" /></svg>, disabled: !selOp, onPick: () => { setFoc5(false); setProps5(true); reveal('[data-testid="ds-constraints"], [data-testid="ds-props"]'); } },
        { id: 'faces', label: 'הנחה על פאת פרופיל', hint: 'בחירת פאה של פרופיל ויצירת פלטה עליה', art: <svg viewBox="0 0 26 26"><path d="M4 8l9-4 9 4v10l-9 4-9-4z" /></svg>, onPick: () => { setSurface(true); setPicking(false); setArmed(null); } },
      ] },
  ];
  const armedGroup5 = armed ? (FAM5.find((f) => f[2].includes(armed))?.[0] ?? null) : null;
  const dependsOf = (o: DetailOp): string[] => {
    const r = o as unknown as Record<string, unknown>, out: string[] = [];
    const ref = r.ref as { on?: string } | undefined;
    for (const v of [ref?.on, r.holes, r.part, r.to, r.for]) if (typeof v === 'string' && v !== o.id && det.ops.some((x) => x.id === v) && !out.includes(v)) out.push(v);
    return out;
  };
  const clashOps = new Set(res.issues.filter((i) => i.code === 'CLASH').flatMap((i) => [i.elementId, ...(i.relatedIds ?? [])]).filter(Boolean).map((e) => String(e).slice(res.conn.id.length + 1).split('.')[0]));
  const groupOf = (o: DetailOp) => o.k === 'plate' ? (o.shape === 'stiff' || o.shape === 'rib' ? 'חיזוקים' : 'פלטות') : o.k === 'endplate' ? 'פלטות' : o.k === 'angle' ? 'חיזוקים' : o.k === 'holes' ? 'חורים' : o.k === 'bolts' || o.k === 'rod' ? 'ברגים' : o.k === 'weld' ? 'ריתוכים' : 'חיתוכים';
  const rows5: TreeRow[] = det.ops.map((o) => ({
    id: o.id, kind: o.k, title: OPNAME[o.k] + (o.k === 'plate' && o.name ? ` · ${o.name}` : ''), desc: opDesc(o, res, main.label, site.host?.label ?? 'קצה חופשי'), group: groupOf(o), hidden: hid.includes(o.id),
    bad: !!res.errors[o.id] || Object.keys(res.errors).some((k) => k.startsWith(`${o.id}.`)), clash: clashOps.has(o.id),
    art: <ToolArt kind={o.k === 'plate' ? (o.shape === 'tri' || o.shape === 'rtri' ? 'plate:tri' : 'plate:rect') : o.k} />,
    deps: dependsOf(o), usedBy: det.ops.filter((x) => dependsOf(x).includes(o.id)).map((x) => x.id), canRename: o.k === 'plate' || o.k === 'angle', canDup: o.k === 'plate', name: o.k === 'plate' || o.k === 'angle' ? (o.name ?? '') : '',
  }));
  const toggleHid = (id: string) => { setIsolated(null); setHid((h) => h.includes(id) ? h.filter((x) => x !== id) : [...h, id]); };
  const isolate = (id: string) => {
    if (isolated === id) { setHid([]); setIsolated(null); return; }
    const keep = new Set<string>([id]);
    for (let ch = true; ch;) { ch = false; for (const k of [...keep]) for (const d of dependsOf(det.ops.find((x) => x.id === k)!)) if (!keep.has(d)) { keep.add(d); ch = true; } }
    setHid(det.ops.filter((o) => !keep.has(o.id)).map((o) => o.id)); setIsolated(id);
  };
  const treeAside = (
    <aside className="studio-lib tree5" data-testid="ds-lib5" aria-label="עץ המחבר">
      <ComponentTree5 rows={rows5} parts={[{ id: 'main', label: `אלמנט · ${main.label}`, hidden: hid.includes('main') }, ...(site.host ? [{ id: 'host', label: `מארח · ${site.host.label}`, hidden: hid.includes('host') }] : [])]} sel={sel} isolated={isolated}
        onSelect={(id) => { setSel(id); setArmed(null); setPicking(false); }} onToggle={toggleHid} onIsolate={isolate} onUnisolate={() => { setHid([]); setIsolated(null); }}
        onHover={(id) => setHl(id ? [id] : [])} onRename={(id, name) => patchOp(id, { name: name || undefined })}
        onDup={(id) => doMate((d) => stackPlate(d, id))} onDel={(id) => { delOp(id); if (sel === id) setSel(null); setHid((h) => h.filter((x) => x !== id)); }} />
    </aside>
  );
  const partActions: [ToolId, string][] = partMenu?.role === 'host' ? [['plate:rect', 'פלטה על המארח']] : [['plate:rect', 'פלטה על הפאה'], ['endplate', 'פלטת קצה'], ['cut', 'חיתוך במישור'], ['slot', 'חריץ'], ['cope', 'קיטום קצה (cope)'], ['vent', 'חורי אוורור']];
  const hint5 = (fx || picking || armed ? '' : msg) || (fx ? 'בונה נוסחה: לחצו על תגית מידה בשרטוט כדי להוסיף אותה לנוסחה' : picking ? 'בחרו פאה של פרופיל בתלת־ממד' : armed ? `${toolNames[armed] || allTools.find((t) => t[0] === armed)?.[1]} — ${HINT[armed.split(':')[0]]} · לחצו במודל להנחה · Esc לביטול` : selOp ? `נבחר ${selOp.id} (${OPNAME[selOp.k]}). עריכה במאפיינים או בלחיצה על מידה במודל` : det.ops.length ? 'בחרו רכיב במודל או בעץ, או בחרו כלי בסרגל העליון' : 'התחילו: לחצו על פרופיל במודל לקבלת פעולות מתאימות, או בחרו כלי בסרגל העליון');
  const ends: [string, string][] = site.cross ? [[key, `תושבת פטה על ${site.host?.label ?? ''}`]] : (['start', 'end'] as const).map((e) => { const s = findSite(base.members, main, e); return [siteKey(id, e), `${e === 'start' ? 'קצה התחלה' : 'קצה סוף'} — ${s?.host ? s.host.label : 'קצה חופשי'}`]; });

  return (
    <FxCtx.Provider value={{ open: openFx, det }}>
    <div className="studio k3 k4" data-finish={finish} data-tone={night?"night":"day"} data-mode={mode} data-lay={lay5?'5':'4'} role="dialog" aria-label="סטודיו פרטי חיבור" data-testid="detail-studio">
      <header className="studio-h">
        <div className="studio-title">
          <b className="k3logo" dir="ltr"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path fill="#2ce2c2" d="M1 5L14 0 27 5 14 10ZM1 23L11 19 11 8 17 8 17 19 27 23 14 28Z"/><path fill="#158e97" d="M1 5L14 10 14 14 1 9ZM1 19L14 24V28L1 23Z"/></svg> KAYAN <small>{lay5?'STUDIO 5.0':'STUDIO 4.0'}</small></b>
          <select data-testid="cs-mode" aria-label="מצב עבודה" className="k3mode" value={mode} onChange={e=>{
            const m=e.target.value;guide(m==='guided');if((m==='pro')!==adv)toggleAdv();setArmed(null);setPicking(false);
            if(m==='guided')gotoStage(step);else setSurface(false)
          }}><option value="quick">עריכה מהירה</option><option value="guided">יצירה מודרכת</option><option value="pro">עריכה מקצועית</option></select>
          <input className="inp" value={det.name} onChange={(e) => { const v = e.target.value; setDet((d) => ({ ...d, name: v })); }} aria-label="שם הפרט" data-testid="ds-name" />
          <select className="inp" value={key} onChange={(e) => store.set({ detailStudio: e.target.value })} aria-label="קצה">{ends.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <span className="muted ds-info" title={`${main.label} · ${main.profile}${site.host ? ` → ${site.host.profile}` : ''} · ${Math.round(site.ang)}°`}>{main.label} · {main.profile}{site.host ? ` → ${site.host.profile}` : ''} · {Math.round(site.ang)}°</span>
          <details className="ds-match" data-testid="ds-match"><summary title="באילו חתכים וזוויות הפרט יוצע אוטומטית">התאמה{det.match ? ' ✓' : ''} ▾</summary>
          <label className="row" style={{ gap: 5 }}><input type="checkbox" data-testid="ds-match-on" checked={!!det.match} onChange={(e) => { const on = e.target.checked; setDet((d0) => ({ ...d0, match: on ? { member: [tryProfile(main.profile)?.family ?? ''].filter(Boolean), host: site.host ? [tryProfile(site.host.profile)?.family ?? ''].filter(Boolean) : [], angMin: Math.max(0, Math.round(site.ang) - 15), angMax: Math.min(90, Math.round(site.ang) + 15) } : undefined })); }} />להציע באשף החיבורים במצבים דומים</label>
          {det.match && <span className="ds-match-f">
            אלמנט <input className="inp" style={{ width: 80 }} data-testid="ds-match-member" value={(det.match.member ?? []).join(',')} onChange={(e) => { const v = e.target.value.split(/[,\s]+/).filter(Boolean); setDet((d0) => ({ ...d0, match: { ...d0.match, member: v } })); }} />
            מארח <input className="inp" style={{ width: 80 }} data-testid="ds-match-host" value={(det.match.host ?? []).join(',')} onChange={(e) => { const v = e.target.value.split(/[,\s]+/).filter(Boolean); setDet((d0) => ({ ...d0, match: { ...d0.match, host: v } })); }} />
            זווית <input className="inp num" style={{ width: 52 }} type="number" data-testid="ds-match-a0" value={det.match.angMin ?? 0} onChange={(e) => { const v = Number(e.target.value); setDet((d0) => ({ ...d0, match: { ...d0.match, angMin: v } })); }} />–<input className="inp num" style={{ width: 52 }} type="number" data-testid="ds-match-a1" value={det.match.angMax ?? 90} onChange={(e) => { const v = Number(e.target.value); setDet((d0) => ({ ...d0, match: { ...d0.match, angMax: v } })); }} />°
          </span>}
        </details>
        </div>
        <div className="studio-actions">
          <button className={`btn small${lay5?' on':''}`} data-testid="cs-lay" aria-pressed={lay5} title="פריסה 5.0: סרגל כלים עליון ועץ מחבר. הפריסה הקלאסית נשמרת ללא אובדן פונקציות" onClick={()=>{const n=!lay5;setLay5(n);setFoc5(false);setPartMenu(null);try{localStorage.setItem('ksp-studio-l5',n?'1':'0')}catch{/* ללא אחסון */}}}>{lay5?'פריסה: 5.0':'פריסה: קלאסית'}</button>
          <button className="btn small" data-testid="cs-new" onClick={newDraft}>＋ פרט חדש</button>
          <button className="btn primary small" data-testid="cs-check" title="הצגת שינויים לפני אישור" disabled={!!errors.length||!det.ops.length} onClick={()=>apply(!!inLib&&changed)}>✓ בדיקה והחלה</button>
          <button data-testid="cs-surfaces" className={'btn small'+(surface?' on':'')} onClick={()=>{setSurface(!surface);setPicking(false);setArmed(null)}}>פאות ואלמנטים</button>
          <button data-testid="cs-quad" className={'btn small'+(quad?' on':'')} onClick={()=>setQuad(!quad)}>{quad?'תלת־ממד בלבד':'ארבעה מבטים'}</button>
          <button data-testid="cs-wide" className="btn small" onClick={()=>setWide(!wide)}>{wide?'הצגת לוחות':'הרחבה'}</button>
          <button className={`btn small${adv ? ' on' : ''}`} onClick={()=>{guide(false);toggleAdv()}} data-testid="ds-adv" title="פשוטה: רק המידות העיקריות. מתקדמת: כל המשתנים והנוסחאות, ובחירת הפרמטרים שיופיעו באשף">{adv ? 'תצוגה: מתקדמת' : 'תצוגה: פשוטה'}</button>
          <button className="btn" data-testid="cs-undo" onClick={undo} title="ביטול פעולה אחרונה"><Icon name="undo" /> בטל</button>
          <button className="btn" data-testid="cs-redo" onClick={redo} title="ביצוע מחדש Ctrl+Y">↷ שוב</button>
          <button className="icon-btn" onClick={close} aria-label="סגירה" data-testid="ds-close"><Icon name="x" /></button>
        </div>
      </header>
      {lay5&&<>
        <StudioToolbar5 groups={groups5} armedGroup={armedGroup5}
          left={<>
            <button className={'tb5-sel'+(!armed&&!picking&&!surface&&!pm5?' on':'')} data-testid="tb5-select" aria-pressed={!armed&&!picking&&!surface&&!pm5} onClick={()=>{setArmed(null);setPicking(false);setSurface(false);setPartMenu(null);setMode5(null)}}><svg viewBox="0 0 26 26"><path d="M6 3l14 11-6 1 3 7-3 1-3-7-5 4z"/></svg><span>בחירה</span></button>
            {([['face','פאה','M5 9l8-4 8 4v9l-8 4-8-4z','בחירת פאה: הדגשה בריחוף, לחיצה לבחירה'],['edge','קצה','M5 20L21 6','בחירת קצה: הדגשה בריחוף, לחיצה לבחירה'],['point','נקודה','M13 13m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0','בחירת נקודה (קודקוד/מרכז)']] as const).map(([m,l,d,t])=><button key={m} className={'tb5-sel tb5-pm'+(pm5===m?' on':'')} data-testid={'tb5-pm-'+m} aria-pressed={pm5===m} title={t} onClick={()=>setMode5(pm5===m?null:m)}><svg viewBox="0 0 26 26"><path d={d}/></svg><span>{l}</span></button>)}
          </>}
          right={<>
            <button className={'tb5-dir'+(showDims?' on':'')} data-testid="tb5-measure" aria-pressed={showDims} title="מדידה: הצגת מידות על המודל" onClick={()=>setShowDims(!showDims)}><svg viewBox="0 0 26 26"><rect x="3" y="9" width="20" height="8" rx="1"/><path d="M8 9v4M13 9v3M18 9v4"/></svg><span>מדידה</span></button>
            <button className="tb5-dir" data-testid="tb5-library" onClick={()=>setLibOpen(true)}><svg viewBox="0 0 26 26"><rect x="3" y="4" width="6" height="18" rx="1"/><rect x="11" y="4" width="6" height="18" rx="1"/><path d="M19 5l4-1 2 17-4 1z"/></svg><span>ספריית מחברים</span></button>
            <span className="tb5-sep" />
            <button className="tb5-dir" data-testid="tb5-undo" onClick={undo} title="ביטול פעולה אחרונה (Ctrl+Z)"><svg viewBox="0 0 26 26"><path d="M4 11h11a6 6 0 1 1 0 12M4 11l5-5M4 11l5 5"/></svg><span>בטל</span></button>
            <button className="tb5-dir" data-testid="tb5-redo" onClick={redo} title="ביצוע מחדש (Ctrl+Y)"><svg viewBox="0 0 26 26"><path d="M22 11H11a6 6 0 1 0 0 12M22 11l-5-5M22 11l-5 5"/></svg><span>שחזר</span></button>
            <span className="tb5-sep" />
            <button className={'tb5-dir'+(foc5?' on':'')} data-testid="tb5-focus" aria-pressed={foc5} title="מצב מיקוד: מודל במסך מלא; חלוניות לפי הצורך" onClick={()=>{setFoc5(!foc5);setProps5(false)}}><svg viewBox="0 0 26 26"><path d="M4 10V4h6M16 4h6v6M22 16v6h-6M10 22H4v-6"/></svg><span>{foc5?'יציאה ממיקוד':'מיקוד'}</span></button>
            {foc5&&<button className={'tb5-dir'+(props5?' on':'')} data-testid="tb5-props" aria-pressed={props5} onClick={()=>setProps5(!props5)}><svg viewBox="0 0 26 26"><path d="M4 7h18M4 13h18M4 19h18"/></svg><span>מאפיינים</span></button>}
          </>}/>
        <div className={'hint5'+(armed||picking||pm5?' armed':'')} data-testid="hint5" role="status"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/></svg><span>{pm5?(act5?'בדקו את התצוגה המקדימה ואשרו בכרטיס הבחירה · Esc לביטול':pk5?'נבחר — בחרו פעולה בכרטיס הבחירה או לחצו על פריט אחר · Esc לניקוי':{face:'בחירת פאה: רחפו על פאה במודל ולחצו',edge:'בחירת קצה: רחפו ליד קצה ולחצו',point:'בחירת נקודה: רחפו ליד קודקוד או מרכז ולחצו'}[pm5]):hint5}</span>{(armed||picking||pm5)&&<button data-testid="hint5-cancel" onClick={()=>{setArmed(null);setPicking(false);setMode5(null)}}>ביטול (Esc)</button>}</div>
      </>}
      {lay5&&libOpen&&<div className="lib5-bg" onMouseDown={e=>{if(e.target===e.currentTarget)setLibOpen(false)}}>
        <section className="lib5" role="dialog" aria-modal="true" aria-label="ספריית מחברים" data-testid="lib5">
          <header><h3>ספריית מחברים</h3><input type="search" className="inp" autoFocus placeholder="חיפוש לפי שם, סוג או פרופיל…" aria-label="חיפוש בספרייה" data-testid="lib5-search" value={catalog} onChange={e=>setCatalog(e.target.value)}/><button className="btn" data-testid="lib5-close" onClick={()=>setLibOpen(false)} aria-label="סגירה">✕</button></header>
          <div className="lib5-cats" role="group" aria-label="סוג מחבר" data-testid="lib5-cats">{([['', 'הכל'], ['beam', 'קורה לעמוד'], ['cleat', 'תושבת פטה'], ['base', 'בסיס עמוד'], ['plate', 'פלטה לפלטה']] as const).map(([k, l]) => <button key={k} type="button" className={'chip' + (catalog.trim().toLowerCase() === k ? ' on' : '')} data-testid={`lib5-cat-${k || 'all'}`} aria-pressed={catalog.trim().toLowerCase() === k} onClick={() => setCatalog(k)}>{l}</button>)}<span className="lib5-count" data-testid="lib5-count">{[...detailPresets(), horizontalBrace()].filter((p) => matches(p) && presetFits(p, site)).length} מחברים מתאימים לאתר</span></div>
          <div className="lib5-body">
            <div className="lib5-col"><h4>מחברים מובנים</h4>
              <PresetGallery presets={[...detailPresets(),horizontalBrace()].filter((p) => matches(p)&&presetFits(p, site))} site={site} base={base} siteKey={key} onPick={(p) => {loadPreset(p, true);setLibOpen(false)}} />
            </div>
            <div className="lib5-col"><h4>המחברים שלי {project.customDetails?.length?<small>({project.customDetails.length})</small>:null}</h4>
              {!project.customDetails?.length&&<p className="muted" data-testid="lib5-empty">אין עדיין מחברים שמורים. בנו מחבר ולחצו ״שמור לספרייה״ — הוא יופיע כאן וניתן להפעילו במקומות אחרים במודל.</p>}
              {(project.customDetails??[]).filter(matches).map((p) => <button key={p.id} className={`sl-tool${p.id === det.id ? ' on' : ''}`} data-testid={`lib5-my-${p.id}`} onClick={() => {loadPreset(p, false);setLibOpen(false)}}><span>{p.name}</span>{!!p.params?.length && <small className="sl-badge">⚙ פרמטרי</small>}</button>)}
              <div className="lib5-save"><button className="btn primary" data-testid="lib5-save" disabled={!det.ops.length||!!errors.length} onClick={()=>{if(inLib&&changed){const d={...structuredClone(det),id:`cd-${Date.now().toString(36)}`,name:`${det.name} (עותק)`};if(!store.exec(saveDetail(d)))return;setDetRaw(d);markPick(d.id);setMsg(`נשמר בספרייה כפרט חדש "${d.name}"`)}else{if(!store.exec(saveDetail(det)))return;markPick(det.id);setMsg('נשמר בספרייה')}}}>שמור את המחבר הנוכחי כמחבר פרמטרי</button></div>
            </div>
          </div>
        </section></div>}
      {lay5&&partMenu&&<div className="pm5-bg" onPointerDown={()=>setPartMenu(null)}><div className="pm5" data-testid="pm5" role="menu" aria-label="פעולות לאלמנט" style={{left:Math.max(8,Math.min(partMenu.x-90,window.innerWidth-200)),top:Math.max(8,Math.min(partMenu.y+10,window.innerHeight-260))}} onPointerDown={e=>e.stopPropagation()}>
        <b>{partMenu.role==='host'?'המארח':'האלמנט'} · פעולות</b>
        {partActions.map(([tid,label])=><button key={tid} role="menuitem" data-testid={'pm5-'+tid} onClick={()=>{chooseTool(tid);setPartMenu(null)}}>{label}</button>)}
      </div></div>}
      {find&&<div className="palette4" onMouseDown={e=>{if(e.target===e.currentTarget)showFind(false)}}>
       <section role="dialog" aria-label="חיפוש כלי"><div><input autoFocus data-testid="search4" placeholder="חיפוש כלי או רכיב…" value={query} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&matchesTool[0])chooseTool(matchesTool[0][0])}}/><button onClick={()=>showFind(false)}>סגירה</button></div>
       {matchesTool.map(([id,label])=><button key={id} data-testid={'cmd-'+id} onClick={()=>chooseTool(id)}>{label}<small>{HINT[id.split(':')[0]]}</small></button>)}
       {det.ops.filter(o=>(o.id+' '+OPNAME[o.k]).toLowerCase().includes(query.trim().toLowerCase())).map(o=><button key={o.id} onClick={()=>{setSel(o.id);setArmed(null);setPicking(false);setWide(false);collapseProps(false);showFind(false)}}>{o.id} · {OPNAME[o.k]}</button>)}
       {!matchesTool.length&&!det.ops.some(o=>(o.id+' '+OPNAME[o.k]).toLowerCase().includes(query.trim().toLowerCase()))&&<p>אין התאמה. נסו ״חורים״ או ״פלטה״.</p>}
       </section></div>}
      {guided&&<div className="k3steps"><button className="btn small" disabled={step===0} onClick={()=>gotoStage(step-1)}>הקודם</button><b>{step+1} / 6</b><span>{stages[step]}</span>
        {step<5?<button data-testid="cs-next" className="btn small" onClick={()=>gotoStage(step+1)}>הבא</button>:<button className="btn small" disabled={!!errors.length||!det.ops.length} onClick={()=>apply(!!inLib&&changed)}>בדיקת הטיוטה</button>}</div>}
      {surface&&<StudioSurface site={site} available={surfaces} active={activeMember} change={setActiveMember} choose={bindSkin} place={newSkin} armed={picking} arm={()=>{setPicking(!picking);setArmed(null);setMsg('לחצו על פאה של פרופיל בתלת־ממד להנחת פלטה במיקום הנבחר')}}/>}
      {plan&&<StudioReviewPanel plan={plan} close={()=>setPlan(null)} commit={commitPlan}/>}
      <div style={lay5&&lt5?({'--lt':lt5+'px'} as React.CSSProperties):undefined} className={'studio-body'+(wide?' sv-wide':(hideLib?' no-tools':'')+(hideProps?' no-props':''))+(lay5&&foc5?' foc5'+(props5?' props5':''):'')}>
        {lay5?treeAside:<aside className="studio-lib" data-testid="ds-lib">
          <button className="search4" data-testid="find4" onClick={()=>{showFind(true);search('')}}><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="8" cy="8" r="6"/><path d="M12 12l6 6"/></svg>חיפוש כלים <kbd>Ctrl K</kbd></button>
          {site.host&&(!guided||step===2)&&<details className="k3starter"><summary>פלטה על פני המארח</summary>
            <p>{site.host.label} · פני המגע</p>
            {(['rect','tri'] as const).map(shape=><button key={shape} className="btn small" data-testid={'cs-stand-'+shape} onClick={()=>{
             setArmed(null);setPicking(false);
             addOp({k:'plate',id:nextId('plate'),mode:'stand',shape,ref:{on:'host',face:'hit',along:'0',across:'0'},w:'100',h:'80',t:'8',off:'0',spin:'0',ch:'0',corners:[false,false,false,false]});setMsg('פלטה ניצבת לפני המארח. ערכו מידות ומיקום משמאל')
            }}>{shape==='tri'?'משולש':'מלבן'}</button>)}</details>}
          {displayed.map(([g, ts],idx) => <div key={g} style={{display:'contents'}}>
            {idx===1&&!adv&&!guided&&          operationTree
}
            {ts.length>0&&(
            <div className="sl-grp" key={g}><h4>{g}</h4>
              {ts.map(([tid, lbl, ic]) => (
                <button key={tid} className={`sl-tool${armed === tid ? ' on' : ''}`} data-testid={`ds-tool-${tid}`} title={HINT[tid.split(':')[0]]}
                  onPointerDown={(e) => startDrag(e, tid, lbl)} onClick={() => setArmed(armed === tid ? null : tid)}>
                   {toolNames[tid]?<ToolArt kind={tid}/>:<svg viewBox="0 0 26 26">{TOOL_ICON[ic]}</svg>}<span>{toolNames[tid]||lbl}</span>
                </button>
              ))}
            </div>
          )}</div>)}
          {(adv||guided)&&          operationTree
}
          <div className="sl-grp"><h4>פרטים מוכנים</h4>
            <input type="search" aria-label="חיפוש בספרייה" value={catalog} placeholder="חיפוש בספרייה" style={{width:'100%',padding:6}} onChange={e=>setCatalog(e.target.value)}/>
            <PresetGallery presets={[...detailPresets(),horizontalBrace()].filter((p) => matches(p)&&presetFits(p, site))} site={site} base={base} siteKey={key} onPick={(p) => loadPreset(p, true)} />
          </div>
          {!!project.customDetails?.length && <div className="sl-grp"><h4>הספרייה שלי</h4>
            {project.customDetails.filter(matches).map((p) => <button key={p.id} className={`sl-tool${p.id === det.id ? ' on' : ''}`} onClick={() => loadPreset(p, false)}><span>{p.name}</span>{!!p.params?.length && <small className="sl-badge" title={`פרמטרי: ${p.params.length} מידות מופיעות באשף`}>⚙ פרמטרי</small>}</button>)}
          </div>}
        </aside>}
        <div className={quad?'sv-layout sv-quad':'sv-layout'}>
        <section className="studio-stage" ref={stageRef}>
          <div className="views4" aria-label="סגנון תצוגה">{(Object.keys(modes) as Finish[]).map(f=><button key={f} disabled={f==='split'&&(!res.plates.size||!!armed||picking||!!fx||surface)} data-testid={f==='ray'?'ghost31':'style-'+f} aria-pressed={finish===f} onClick={()=>{setFinish(f===finish?'steel':f);editDirect(null);adjusting(false);setTagInfo(null);setHl([])}}><i className={'v4-'+f}/>{modes[f]}</button>)}</div>
          {finish==='split'&&<div className="split4"><b>המחשת פירוק</b><input type="range" aria-label="מרחק פירוק" min="10" max="155" value={spread} onChange={e=>explode(+e.target.value)}/><button onClick={()=>setFinish('steel')}>חזרה לעריכה</button></div>}
          <Viewer clip={clip} seam={seamCtx?{lines:seamCtx.cands.map((c,i)=>({a:c.a,b:c.b,gap:c.gap,on:seamCtx.on[i]})),hover:seamHover,step:seamCtx.draft?seamStep:'lines',onToggle:seamToggle,onPart:seamPartAt}:null} onPart={(role,x,y)=>{if(lay5&&!armed&&!picking&&!fx&&!pm5)setPartMenu({role,x,y})}} hid={hid} finish={finish} fine={fine} spread={spread} ctxPlate={(() => { const o = det.ops.find((x) => x.id === sel); return o && o.k === 'plate' ? { id: o.id, name: o.name || 'פלטה', w: o.w, h: o.h, t: o.t } : null; })()} onResize={resizeOp} onField={(f, v) => sel && patchOp(sel, { [f]: v })} onDup={() => { const r = stackPlate(det, sel!); if ('error' in r) setMsg(r.error); else { setDet(() => r.det); setSel(r.sel); } }} onDel={() => { if (sel) { delOp(sel); setSel(null); } }} hl={hl} res={res} site={site} others={surface?[...nearMembers,...others.filter(x=>!structural(x))]:neighbors} focusMember={surface?activeMember:''} picking={picking} sel={sel} armed={picking?'plate:rect':armed} onSelect={setSel} onPlace={(h) => { if(picking){pickSkin(h);return} if (armed && place(armed, h)) setArmed(null); }} onMove={moveSel}
            tags={showDims || fx ? (() => { const base = adv && dimMode === 'stick' && stickTags.length ? stickTags : tags; return sel && !fx && !tagAll ? base.filter((t) => t.grp === sel) : base; })() : []} tagLabel={(k) => !adv && !fx ? fmt(res.values[k]) : `${varLabel(k, det)} = ${fmt(res.values[k])}`} onTag={onTag} pickMode={!!fx} pm5={lay5?pm5:null} pk5={pk5} pv5={pv5} onPick5={(p)=>{setPk5(p);setAct5(null)}} />
          <button className={`btn small studio-dims${showDims ? ' on' : ''}`} onClick={() => setShowDims(!showDims)} data-testid="ds-dims">{showDims?'הסתר מידות':'הצג מידות'}</button>{showDims&&sel&&<button className={`btn small studio-tagall${tagAll?' on':''}`} onClick={()=>setTagAll(!tagAll)} data-testid="ds-tagall" title="בחירת היקף המידות על המודל: הרכיב הנבחר בלבד, או כל המידות (כולל האלמנטים והאתר)">{tagAll?'מידות: הכול':'מידות: הנבחר'}</button>}
          {res.issues.some(i=>i.code==='CLASH')&&<button className="clash4" data-testid="ds-clash-badge" onClick={()=>{const c=res.issues.find(i=>i.code==='CLASH');const id=c?.elementId?c.elementId.slice(res.conn.id.length+1).split('.')[0]:'';if(id&&det.ops.some(o=>o.id===id))setSel(id)}} title="מסומנים באדום בבמה — לחיצה בוחרת את הרכיב">⚠ {(n=>n===1?'התנגשות אחת':n+' התנגשויות')(res.issues.filter(i=>i.code==='CLASH').length)}</button>}
          {finish!=='split'&&selectedOp?.k==='plate'&&!armed&&!picking&&!direct&&!fx&&<div className="context4">
            {adjust&&<form className="move4" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);
              const n=(field:string)=>Number(data.get(field));const ref=selectedOp.ref;
              if(['du','dv','da'].every(k=>Number.isFinite(n(k)))){patchOp(selectedOp.id,{ref:{...ref,along:offsetExpression(ref.along,n('du')),across:offsetExpression(ref.across,n('dv'))},spin:offsetExpression(selectedOp.spin,n('da'))});adjusting(false)}
            }}><b>שינוי ביחס למיקום הנוכחי</b>{[['du','לאורך'],['dv','לרוחב'],['da','סיבוב °']].map(([key,label])=><label key={key}>{label}<input dir="ltr" data-testid={'move4-'+key} type="number" name={key} defaultValue="0" step="any" required/></label>)}<button className="btn primary" data-testid="move4-go">אישור</button></form>}
            <b>{selectedOp.id}</b>
            <button data-testid="move4" aria-pressed={adjust} onClick={()=>adjusting(!adjust)}>הזזה וסיבוב</button>
            <button data-testid="size4" onClick={()=>reveal(adv?'[data-testid="ds-props"]':'.k3sizes')}>מידות</button>
            <button data-testid="grid4" onClick={()=>reveal('[data-testid="cs-pattern"]')}>ברגים</button>
            <button data-testid="dup4" onClick={()=>{const r=stackPlate(det,selectedOp.id);if('error'in r)setMsg(r.error);else{setDet(()=>r.det);setSel(r.sel)}}}>שכפול צמוד</button>
            <button className="remove4" onClick={()=>{delOp(selectedOp.id);setSel(null)}}>מחיקה</button>
          </div>}
          {direct&&<form className="edit31" style={{top:direct.y,left:direct.x}} onSubmit={e=>{e.preventDefault();const n=Number(new FormData(e.currentTarget).get('size'));if(n>0&&Number.isFinite(n)){patchOp(direct.id,{[direct.field]:shiftedDimension(direct.expr,direct.value,n)});editDirect(null)}}}>
          <b>{{w:'רוחב',h:'גובה',t:'עובי'}[direct.field]} · {direct.id} · מ״מ</b>
          <input dir="ltr" data-testid="inline31" autoFocus onFocus={e=>e.target.select()} required min="0.001" step="any" type="number" name="size" defaultValue={+direct.value.toFixed(3)} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();editDirect(null)}}}/>
          <button className="btn primary" aria-label="אישור מידה">✓</button><button type="button" className="btn" aria-label="ביטול מידה" onClick={()=>editDirect(null)}>×</button></form>}
          {tagInfo && !fx && <TagPop at={tagAt} k={tagInfo} det={det} res={res} setDet={setDet} onClose={() => { setTagInfo(null); setHl([]); }} onSel={(id) => setSel(id)} />}
          {<SectionCards mainProfile={main.profile} hostProfile={site.host?.profile} values={res.values} det={det} onTag={onTag} />}
          <div className={'ds-clip'+((clipOpen||clip)?' open':'')} data-testid="ds-clip" dir="rtl" role="group" aria-label="חיתוך תצוגה">
            <button type="button" className={'ds-clip-b ds-clip-t' + (clip ? ' on' : '')} data-testid="ds-clip-toggle" aria-expanded={clipOpen || !!clip} title="חיתוך תצוגה בלבד — הגיאומטריה והחישובים לא משתנים" onClick={() => { if (clip) setClip(null); setClipOpen(!clipOpen && !clip); }}>חיתוך ▾</button>
            {(clipOpen || clip) && (['x', 'y', 'z'] as const).map((a) => <button key={a} type="button" className={'ds-clip-b' + (clip?.axis === a ? ' on' : '')} aria-pressed={clip?.axis === a} data-testid={`ds-clip-${a}`} onClick={() => setClip(clip?.axis === a ? null : { axis: a, off: clip?.off ?? 0, flip: clip?.flip ?? false })}>{a.toUpperCase()}</button>)}
            {clip && <>
              <input type="range" min={-400} max={400} step={5} value={clip.off} data-testid="ds-clip-off" aria-label="היסט החיתוך במ״מ" onChange={(e) => setClip({ ...clip, off: +e.target.value })} onDoubleClick={() => setClip({ ...clip, off: 0 })} />
              <bdi className="mono" dir="ltr" data-testid="ds-clip-val">{clip.off} mm</bdi>
              <button type="button" className="ds-clip-b" data-testid="ds-clip-flip" title="הפוך צד חיתוך" onClick={() => setClip({ ...clip, flip: !clip.flip })}>⇄</button>
              <button type="button" className="ds-clip-b" data-testid="ds-clip-off-btn" title="בטל חיתוך" onClick={() => setClip(null)}>✕</button>
            </>}
          </div>
          {adv&&<button className={`btn small studio-dims2${dimMode === 'stick' ? ' on' : ''}`} onClick={() => setDimMode(dimMode === 'stick' ? 'lines' : 'stick')} data-testid="ds-dimmode" title="פתקיות על הדפנות / קווי מידה">{dimMode === 'stick' ? 'פתקיות על דפנות' : 'קווי מידה'}</button>}
          <div className="studio-status" data-testid="ds-status">{msg || (fx ? 'בונה נוסחה: לחצו על תגית מידה בשרטוט כדי להוסיף אותה לנוסחה' : armed ? `כלי: ${TOOLS.flatMap((x) => x[1]).find((t) => t[0] === armed)?.[1]} — ${HINT[armed.split(':')[0]]} · לחיצה = הנחה, גרירה = סיבוב · Esc לביטול` : 'גררו כלי מהמחסן אל המודל, או לחצו על כלי ואז על המודל. גרירה על הרקע = סיבוב, גלגלת = זום')}</div>
          {preview !== key && <div className="studio-preview">תצוגה על קצה אחר: {base.byId.get(pKey.id)?.label} <button className="btn small" onClick={() => setPreview(key)}>חזרה</button></div>}
        </section>
        {quad&&<StudioViews extra={nearMembers.filter(m=>res.conn.members.includes(m.id))} key={preview} result={res} selected={sel} select={setSel} resize={(op,field,v,old)=>{
         const plate=det.ops.find(x=>x.id===op);
         if(plate?.k==='plate'||plate?.k==='endplate')patchOp(op,{[field]:shiftedDimension(plate[field],old,v)});
        }}/>}
        </div>
        <aside className="studio-side" ref={side}>
          {det.ops.length>0&&<nav className="nav4" data-testid="cs-sidenav" aria-label="ניווט בחלונית">{([['part','רכיב'],['dims',`מידות · ${det.vars.length}`],['checks','בדיקות'],['other','קצה אחר'],['save','החלה']] as const).map(([g,t])=>{
            const bad=g==='checks'?errors.length:0,warn=g==='checks'?res.issues.filter(i=>i.severity==='warning').length:0;
            return <button key={g} type="button" className={`${bad?'bad':warn?'warn':''}`} onClick={()=>{const el=side.current?.querySelector<HTMLElement>(`[data-grp="${g}"]`);if(el instanceof HTMLDetailsElement)el.open=true;el?.scrollIntoView({block:'start',behavior:'smooth'})}}>{t}{bad>0&&<i>{bad}</i>}{!bad&&warn>0&&<i>{warn}</i>}</button>})}</nav>}
          {lay5&&pm5&&<Pick5Card mode={pm5} pk={pk5} acts={acts5} act={act5} setAct={setAct5} run={run5} clear={()=>{setPk5(null);setAct5(null)}} />}
          {lay5&&pm5&&(pk5?.face??pk5?.edge??pk5?.point)?.ownerKind==='member'&&<Panel6 simple={mode6 === 'simple'} op={null} title="" det={det} res={res} patchOp={patchOp} select={setSel} setHl={setHl} holdBefore={holdBefore} undo={undo} redo={redo} canUndo={hist.current.length>0} member={[res.main,...(site.host?[site.host]:[]),...others].find(m=>m.id===(pk5?.face??pk5?.edge??pk5?.point)?.owner)??null} memberRole={(pk5?.face??pk5?.edge??pk5?.point)?.owner===site.main.id?'האלמנט':(pk5?.face??pk5?.edge??pk5?.point)?.owner===site.host?.id?'המארח':'אלמנט נוסף'} />}
          {lay5&&(()=>{const firstOf=(ks:string[])=>det.ops.find((o)=>ks.includes(o.k));const cur6=!selOp?0:selOp.k==='plate'?1:2;
            const go=[()=>{setSel(null);},()=>{const o=firstOf(['plate']);if(o)setSel(o.id)},()=>{const o=firstOf(['bolts','weld']);if(o)setSel(o.id)},()=>{if(det.ops.length&&res&&Object.keys(res.errors).length===0)apply(!!inLib&&changed)}];
            return <ol className="p6-steps" data-testid="p6-steps" aria-label="שלבי עבודה">{['בחירת רכיב','מידות','ברגים וריתוך','בדיקה והחלה'].map((t,i)=><li key={t}><button type="button" className={'p6-step'+(i===cur6?' on':'')+(i<cur6?' done':'')} aria-current={i===cur6?'step':undefined} data-testid={`p6-step-${i}`} disabled={i===3&&(!det.ops.length||!res||Object.keys(res.errors).length>0)} onClick={go[i]}><i>{i<cur6?'✓':i+1}</i>{t}</button></li>)}</ol>})()}
          {lay5&&<div className="p6-width" data-testid="p6-width" role="group" aria-label="רוחב החלונית">
            <span className="p6-mode" role="group" aria-label="מצב עריכה" data-testid="p6-mode"><button type="button" className={'btn small'+(mode6==='simple'?' on':'')} aria-pressed={mode6==='simple'} data-testid="p6-mode-simple" onClick={()=>setMode6('simple')}>פשוט</button><button type="button" className={'btn small'+(mode6==='adv'?' on':'')} aria-pressed={mode6==='adv'} data-testid="p6-mode-adv" onClick={()=>setMode6('adv')}>מתקדם</button></span>
            <button type="button" className="btn small" data-testid="p6-narrow" onClick={()=>setLt(Math.max(258,(lt5??Math.round((document.querySelector('.studio-side') as HTMLElement|null)?.offsetWidth??310))-40))}>⇥ צר</button>
            <button type="button" className="btn small" data-testid="p6-wide" onClick={()=>setLt(Math.min(560,(lt5??Math.round((document.querySelector('.studio-side') as HTMLElement|null)?.offsetWidth??310))+60))}>⇤ רחב</button>
            <button type="button" className="btn small" data-testid="p6-width-reset" disabled={!lt5} onClick={()=>setLt(null)}>איפוס</button>
            <button type="button" className="btn small" data-testid="p6-hide" onClick={()=>collapseProps(true)} title="הסתרת החלונית (חזרה: כפתור מאפיינים)">הסתר</button>
          </div>}
          {seamCtx&&<SeamCard draft={seamCtx.draft} parts={seamParts} a={seamCtx.a} b={seamCtx.b} step={seamCtx.draft?seamStep:'lines'} setStep={setSeamStep}
            setA={on=>{if(seamD){setSeamD({...seamD,a:on,picks:[]});setSeamStep(on&&seamD.b?'lines':'B')}else if(seamOp)patchOp(seamOp.id,{part:on,seam:{picks:[]}})}}
            setB={on=>{if(seamD){setSeamD({...seamD,b:on,picks:[]});setSeamStep(on&&seamD.a?'lines':'A')}else if(seamOp)patchOp(seamOp.id,{to:on,seam:{picks:[]}})}}
            rows={seamCtx.cands.map((c,i)=>({length:c.length,gap:c.gap,on:seamCtx.on[i]}))} onToggle={seamToggle} onHover={setSeamHover}
            onAll={()=>seamSetPicks(seamPicksOf(seamCtx.cands))} onNone={()=>seamSetPicks([])} onDefault={()=>seamSetPicks(seamPicksOf(defaultSeam(seamCtx.cands)))}
            onConfirm={seamConfirm} onCancel={seamClose} missing={seamOp?res.errors[seamOp.id]:undefined} />}
          {!seamCtx&&<button className="btn small seam-start" data-testid="cs-seam-start" onClick={seamStart} title="בוחרים שני חלקים, ואז את קווי המגע שבהם מרתכים">ריתוך בין שני חלקים</button>}
          {lay5&&selOp&&(['plate','bolts','weld'].includes(selOp.k)?<Panel6 simple={mode6 === 'simple'} op={selOp} title={OPNAME[selOp.k]} det={det} res={res} patchOp={patchOp} select={setSel} setHl={setHl} holdBefore={holdBefore} undo={undo} redo={redo} canUndo={hist.current.length>0} member={null} memberRole="" extra={selOp.k==='plate'?<WeldQuick op={selOp} det={det} res={res} site={site} mainLabel={main.label} addWeld={(o)=>setDet((d0)=>({...d0,ops:[...d0.ops,o]}))} delWeld={(id)=>delOp(id)} patchWeld={(id,pt)=>patchOp(id,pt)} openLines={(id)=>setSel(id)} nextId={()=>nextId('weld')} />:undefined} />:<Props5 op={selOp} title={OPNAME[selOp.k]} res={res} patch={p=>patchOp(selOp.id,p)} member={null} memberRole="" />)}
          {!det.ops.length&&<section className="intro31"><ToolArt kind="plate:rect"/><h3>מתחילים בפלטה</h3><p>בחרו פאה במודל כדי להצמיד אליה פלטה. אחר כך לחצו על המידות כדי לערוך אותן.</p>
          <button className="btn primary" data-testid="start31" onClick={()=>{setArmed(null);setSurface(true);setPicking(true);setMsg('לחצו על פאה בפרופיל')}}>בחירת פאה במודל</button>
          <button className="btn" onClick={()=>{guide(true);gotoStage(0)}}>יצירה מודרכת</button></section>}
          {plate&&<section className="ss-card k3part" data-grp="part"><b>פלטה <bdi>{plate.id}</bdi></b>
          <PartPrint g={plate} r={res}/>
          {!adv&&<div className="k3sizes">{(['w','h','t'] as const).map(field=>{
            const o=det.ops.find(x=>x.id===sel);if(o?.k!=='plate'&&o?.k!=='endplate')return null;
            if(o.k==='plate'&&(['stiff','rib'].includes(o.shape)&&field!=='t'||o.shape==='round'&&field==='h'))return null;
            const val=plate[field];
            return <label key={field}>{{w:'רוחב',h:'גובה',t:'עובי'}[field]} <input type="number" min=".001" step="any" key={o.id+val} dir="ltr" data-testid={'cs-quick-'+field} defaultValue={+val.toFixed(3)} title={o[field]} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){e.currentTarget.value=String(val);e.stopPropagation()}}} onBlur={e=>{
             const n=e.currentTarget.valueAsNumber;if(!Number.isFinite(n)||n<=0){e.currentTarget.value=String(val);return}
             if(n!==+val.toFixed(3))patchOp(o.id,{[field]:shiftedDimension(o[field],val,n)})
            }}/></label>
          })}</div>}{!adv&&<small>מ״מ · עריכת מידה מקושרת מוסיפה היסט</small>}
          <button className="btn small" data-testid="cs-add-weld" onClick={()=>{addOp({k:'weld',id:nextId('weld'),part:plate.id,a:'4',site:false});setMsg('בחרו יעד לריתוך ובדקו את קו המגע')}}>הוסף ריתוך לפלטה</button>{adv&&opPropsEl(true)}</section>}
          {sel&&res.plates.has(sel)&&<StudioPattern values={res.values} key={JSON.stringify([sel,det.ops,res.values])} g={res.plates.get(sel)!} ops={det.ops} h={nextId("holes")} b={nextId("bolts")} save={items=>{setDet(d=>{for(const item of items){const i=d.ops.findIndex(o=>o.id===item.id);if(i<0)d.ops.push(item);else d.ops[i]=item}return d});setSel(items[0].id)}}/>}
          {fx && <FormulaBuilder target={fx} tokens={fxTokens} setTokens={setFxTokens} vars={res.values} det={det} groups={fxGroups} onClose={() => setFx(null)} />}
          {plate&&!adv&&<section className="ss-card bind4"><h4>מיקום והצמדה</h4>
           <button className="btn" onClick={()=>{setArmed(null);setPicking(false);setSurface(!surface)}}>{surface?'סגירת בחירת פאה':'בחירת פאת ייחוס'}</button>
           <button className="btn" onClick={()=>{const r=flushElementTo(det,plate.id);if('error'in r)setMsg(r.error);else{setDet(()=>r.det);setSel(r.sel)}}}>הצמדת קצה האלמנט לפלטה</button>
          </section>}
          {plate&&!adv&&<div className="overview4"><b>במחבר</b><span>{res.plates.size} פלטות</span><span>{res.conn.bolts.length} ברגים</span><span>{res.conn.welds.length} ריתוכים</span></div>}
          {plate&&!adv&&<details className="ss-card fold4" key={plate.id} data-testid="props4"><summary>פרטי מיקום ונוסחאות</summary>
           {selectedOp&&<OpProps op={selectedOp} det={det} res={res} patch={p=>patchOp(plate.id,p)} mate={fn=>{const r=fn(det);if('error'in r)setMsg(r.error);else{setDet(()=>r.det);setSel(r.sel);setMsg('')}}}/>}
          </details>}
          {!plate&&opPropsEl(false)}
          {adv?<VarsCard adv={adv} det={det} res={res} setDet={setDet} onHover={(n) => setHl(n ? opsUsing(det, n) : [])} />:<details className="ss-card fold4" data-grp="dims"><summary>פרמטרים של המחבר</summary><VarsCard adv={adv} det={det} res={res} setDet={setDet} onHover={n=>setHl(n?opsUsing(det,n):[])}/></details>}
          {adv && <ParamsCard det={det} res={res} setDet={setDet} />}
          <section className="ss-card" data-grp="checks"><h4>בדיקות</h4>
            <ul className="ss-checks" data-testid="ds-checks">
              {res.issues.filter((i) => i.severity !== 'info').map((i, k) => <li key={k} className={i.severity+(i.code==='CLASH'?' clickable':'')} onClick={i.code==='CLASH'?()=>{const id=i.elementId?i.elementId.slice(res.conn.id.length+1).split('.')[0]:'';if(id&&det.ops.some(o=>o.id===id))setSel(id)}:undefined}>{i.message.replace(/^פרט [^:]*: /, '').replace(/< 1\.2·d0 = (\d+) מ"מ/, '— נדרש לפחות $1 מ"מ (1.2 × קוטר החור)')}{i.code === 'CD_BOLT' && <span className="hint" data-testid="ds-hint-bolt"> ← הפלטות כנראה לא נפגשות: "פלטה זהה מעליה" או "הצמד את קצה האלמנט אליה" בפלטה שנבחרה.</span>}{i.studioFix && <> <button className="btn small" data-testid="ds-fix" onClick={() => { const f = i.studioFix!; const r = growPlate(det, f.op, f.field, f.add); if ('error' in r) setMsg(r.error); else { setDet(() => r.det); setSel(r.sel); setMsg(''); } }}>תקן: {i.studioFix.label}</button></>}</li>)}
              {!res.issues.some((i) => i.severity !== 'info') && <li className="ok">אין התנגשויות ואין שגיאות. {res.conn.bolts.length ? `${res.conn.bolts.length} ברגים · ` : ''}{res.conn.welds.filter((w) => w.location === 'shop').length} ריתוכי מסגריה</li>}
            </ul>
          </section>
          <section className="ss-card" data-grp="other"><h4>בדיקה על קצה אחר</h4>
            <select className="inp" value={preview} onChange={(e) => setPreview(e.target.value)} data-testid="ds-preview">
              {[...new Set([key, ...similar.any])].slice(0, 60).map((k) => { const pp = parseSiteKey(k); const m = base.byId.get(pp.id); return <option key={k} value={k}>{m?.label ?? pp.id} · {m?.profile} · {pp.end.startsWith('x:')?pp.end.slice(2):pp.end === 'start' ? 'התחלה' : 'סוף'}</option>; })}
            </select>
            {preview!==key&&<><button className="btn primary" data-testid="cs-copy" disabled={!!errors.length||!det.ops.length||!assignedId||assignedId!==det.id||!!changed} onClick={()=>{try{setPlan(copyPlan(project,live,key,preview,det))}catch(e){setMsg(String(e));window.alert(String(e))}}}>בדיקת עותק עצמאי ליעד</button>
            {(!assignedId||assignedId!==det.id||changed)&&<small>יש להחיל ולשמור את המקור תחילה</small>}</>}
            <div className="hint">הפרט נבנה מחדש על הקצה שנבחר — בודקים שהנוסחאות עובדות גם בחתך/זווית אחרים.</div>
          </section>
          {stdConn && <details className="ss-card" open={!!studioConn} data-testid="ds-plate-wizard"><summary><h4 style={{ display: 'inline' }}>מידות הפלטות של החיבור המובנה — {stdConn.label}</h4></summary>
            <Help>זה לא הפרט שאתם בונים כאן: אלו הפלטות של החיבור הקיים בקצה הזה (לפני הפרט המותאם), לעריכת מידות מהירה. שינוי כאן חל על כל הפלטות מאותו סוג בפרויקט.</Help>
            <PlateWizard c={stdConn} /></details>}
          {lay5&&res&&det.ops.length>0&&<QtyCard det={det} res={res} />}
          {lay5&&res&&det.ops.length>0&&<CheckCard det={det} res={res} />}
          <section className="ss-card ss-save" data-grp="save"><h4>שמירה והחלה</h4>
            <label className="ef"><span className="ef-l">היקף</span><select className="inp" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} data-testid="ds-scope" aria-label="היקף ההחלה">
              <option value="one">רק הקצה הזה</option>
              <option value="similar">כל הקצוות הדומים, אותו חתך ({similar.similar.length})</option>
              <option value="any">כל הקצוות הדומים, כל החתכים ({similar.any.length})</option>
            </select></label>
            {eligible.length>1&&<details><summary>בחירת אתרים · {keysFor.length} מתוך {eligible.length}</summary>
            {eligible.map(k=><label key={k} style={{display:'block'}}><input type="checkbox" disabled={k===key} checked={k===key||!excluded.includes(k)} onChange={e=>exclude(e.target.checked?excluded.filter(x=>x!==k):[...excluded,k])}/><bdi>{k}</bdi></label>)}</details>}
            {inLib && <div className="hint">עורכים את הפרט "{inLib.name}" מהספרייה{usedBy > 0 ? `, שבשימוש ב-${usedBy} קצוות נוספים${usedLocal ? ` (ב-${usedLocal} מהם ערכי פרמטרים מקומיים — הערכים האלה נשמרים)` : ''}` : ''}. "שמור כפרט חדש" משאיר אותו כמו שהוא.</div>}
            <div className="ss-row">
              {errors.length > 0 ? <button className="btn primary" disabled data-testid="ds-apply">לא ניתן להחיל — {errors.length} שגיאות</button> : <>
                <button className="btn primary" disabled={!det.ops.length} onClick={() => apply(!!inLib && changed)} data-testid="ds-apply">{inLib && changed ? `בדיקת עותק חדש (${keysFor.length})` : `בדיקה והחלה (${keysFor.length})`}</button>
                {inLib && changed && <button className="btn" onClick={() => apply(false)} data-testid="ds-update">עדכן את "{inLib.name}"{usedBy ? ` (גם ב-${usedBy} קצוות)` : ''}</button>}
              </>}
              <button className="btn" disabled={!det.ops.length} onClick={() => { if (inLib && changed) { const d = { ...structuredClone(det), id: `cd-${Date.now().toString(36)}`, name: `${det.name} (עותק)` }; if(!store.exec(saveDetail(d)))return; setDetRaw(d); markPick(d.id); setMsg(`נשמר בספרייה כפרט חדש "${d.name}"`); } else { if(!store.exec(saveDetail(det)))return; markPick(det.id); setMsg('נשמר בספרייה'); } }} data-testid="ds-save">{inLib && changed ? 'שמור כעותק בספרייה' : 'שמור לספרייה'}</button>
              {assignedId && <button className="btn" onClick={() => { if(store.exec(assignDetail([key], null))) setMsg('הקצה חזר לפרט הרגיל'); }}>חזרה לפרט הרגיל</button>}
            </div>
          </section>
        </aside>
      </div>
      <div className="k3foot">
       <button className="btn small" onClick={()=>{setWide(false);collapseLib(!hideLib)}}>{hideLib?'הצג כלים':'קפל כלים'}</button>
       <span>{armed?HINT[armed.split(':')[0]]:msg|| (guided?stages[step]:sel?'בחירה · '+sel:'בחרו רכיב או כלי יצירה')}</span>
       <b style={{color:errors.length?'#a42f1c':'#056c70'}}>{errors.length} שגיאות · {res.issues.filter(i=>i.severity==='warning').length} אזהרות</b>
       <button className="btn small" data-testid="tone4" onClick={()=>{tone(!night);rememberPref('tone',night?'day':'night')}}>{night?'רקע בהיר':'רקע כהה'}</button>
       <button className="btn small" data-testid="quality4" onClick={()=>{quality(!fine);rememberPref('quality',fine?'eco':'fine')}}>{fine?'איכות גבוהה':'מצב חסכוני'}</button>
       <span>מ״מ · לבדיקה</span>
       <button className="btn small" onClick={()=>{setWide(false);collapseProps(!hideProps)}}>{hideProps?'הצג מאפיינים':'קפל מאפיינים'}</button>
      </div>
      {dragState && <div className="ghost-chip" style={{ left: dragState.x, top: dragState.y }}>{dragState.lbl}</div>}
    </div>
    </FxCtx.Provider>
  );

  // ---- גרירה מהמחסן ----
  function startDrag(e: React.PointerEvent, tool: ToolId, lbl: string) {
    const sx = e.clientX, sy = e.clientY;
    let moved = false;
    const mv = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) moved = true;
      if (moved) { setDragState({ x: ev.clientX, y: ev.clientY, lbl }); dragTool.current = { tool, hover: true }; }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      setDragState(null);
      if (moved) {
        const h = viewerPick.current?.(ev.clientX, ev.clientY) ?? null;
        dragTool.current = null;
        if (h) place(tool, h); else setMsg('שחררו מעל רכיב במודל');
        suppressClick.current = true; setTimeout(() => { suppressClick.current = false; }, 0);
      }
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
}
// מצב גרירה מהמחסן ובחירה בתלת-ממד (סטודיו יחיד פתוח בכל רגע)
const dragTool: { current: { tool: ToolId; hover: boolean } | null } = { current: null };
const viewerPick: { current: ((x: number, y: number) => Hit | null) | null } = { current: null };
const suppressClick = { current: false };

// ---------------------------------------------------------------
interface Hit { mid?:string;role: 'main' | 'host' | 'plate' | 'other'; op?: string; p: Vec3; n: Vec3 }

function refFromHit(h: Hit, res: DetailResult, s: Site, tool: ToolId): DetailRef | null {
  let on: string, face: string;
  if (h.role === 'main') {
    on = 'main';
    const along = dot(sub(h.p, s.P), s.u);
    if (s.cross) face = dot(h.n, s.a) >= 0 ? 'a+' : 'a-';
    else if (dot(h.n, scale(s.u, -1)) > 0.6 || (tool.startsWith('plate') || tool === 'rod') && along - res.sEnd < 30) face = 'end';
    else if (Math.abs(dot(h.n, s.a)) >= Math.abs(dot(h.n, s.w))) face = dot(h.n, s.a) > 0 ? 'a+' : 'a-';
    else face = dot(h.n, s.w) > 0 ? 'w+' : 'w-';
  } else if (h.role === 'host') { on = 'host'; face = dot(h.n, s.n) < -0.6 ? 'opp' : 'hit'; }
  else if (h.role === 'plate' && h.op) { const g = res.plates.get(h.op); if (!g) return null; on = h.op; face = dot(h.n, g.Z) >= 0 ? 'z+' : 'z-'; }
  else return null;
  const fr = res.frame({ on, face });
  if (!fr) return null;
  const r = sub(h.p, fr.base);
  let across = r5(dot(r, fr.e2)); if (Math.abs(across) < 8) across = 0;
  return { on, face, along: String(r5(dot(r, fr.e1))), across: String(across) };
}

/** שדה נוסחה: טקסט חופשי + הערך המחושב + שגיאה */
function EF({ label, value, onChange, vkey, res, hint, testId, onParam }: { label: string; value: string; onChange: (v: string) => void; vkey: string; res: DetailResult; hint?: string; testId?: string; onParam?: () => void }) {
  const err = res.errors[vkey];
  const fx = useContext(FxCtx);
  const plain = /^-?[0-9.]+$/.test(value.trim());
  return (
    <div className={`ef${err ? ' bad' : ''}`} title={hint}>
      <span className="ef-l">{label}</span>
      <span className="ef-in">
        <input className="inp mono" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} spellCheck={false} aria-label={label} />
        <button className="fx-btn" title="בונה נוסחה בלחצנים" aria-label={`בונה נוסחה — ${label}`} data-testid={testId ? `${testId}-fx` : undefined} onClick={() => fx.open({ title: label, value, apply: onChange })}>ƒ</button>
        {onParam && <button className="fx-btn" title="הפוך לשדה באשף החיבורים (פרמטר) — בלי נוסחה" aria-label={`הפוך לפרמטר — ${label}`} data-testid={testId ? `${testId}-param` : undefined} onClick={onParam}>⚙</button>}
      </span>
      <span className="ef-v">{err ? err : `= ${fmt(res.values[vkey])}`}</span>
      {!plain && !err && value.trim() && <span className="ef-read">{readable(value, fx.det ?? undefined)}</span>}
    </div>
  );
}

const DIM_HE: Record<DimField, string> = { w: 'רוחב', h: 'גובה', t: 'עובי' };
/** אילוצי פלטה (קישורי מידות, ישיבה, צמידות): רשימה, שחרור לערך קבוע וקישור מידה לפלטה אחרת — `geometry/constraints.ts` */
function ConstraintsCard({ op, det, res, mate, plates }: { op: DetailOp; det: CustomDetail; res: DetailResult; mate: (fn: (d: CustomDetail) => MateResult) => void; plates: string[] }) {
  const list = constraintsOf(det).filter((c) => c.op === op.id || (c.kind === 'flush' && c.plates.includes(op.id)));
  return (
    <div className="ss-card" data-testid="ds-constraints" style={{ margin: '4px 0' }}>
      <h4 style={{ fontSize: 13 }}>אילוצים</h4>
      {list.length === 0 && <div className="muted" data-testid="ds-constr-empty">אין אילוצים — כל המידות קבועות.</div>}
      {list.map((c) => (
        <div className="ss-row" key={c.id} data-testid={`ds-constr-${c.id}`}>
          <span style={{ flex: 1 }}>{c.text}</span>
          {(c.kind === 'dim-link' || c.kind === 'dim-var') && <button className="btn small" data-testid={`ds-unlink-${c.id}`} title="הופך את המידה למספר קבוע (הערך הנוכחי)" onClick={() => mate((d) => unlinkDim(d, c.op, c.field, res.values[`${c.op}.${c.field}`]))}>שחרר</button>}
        </div>
      ))}
      {plates.length > 0 && (
        <div className="ss-row">
          <span className="ef-l">קשר מידה ל…</span>
          {(['w', 'h', 't'] as DimField[]).map((f) => (
            <select key={f} className="inp" data-testid={`ds-link-${f}`} value="" onChange={(e) => { const to = e.target.value; if (to) mate((d) => linkDim(d, op.id, f, to)); }}>
              <option value="">{DIM_HE[f]}</option>{plates.map((x) => <option key={x} value={x}>{DIM_HE[f]} = {x}</option>)}
            </select>
          ))}
        </div>
      )}
    </div>
  );
}

/** עטיפת עורך הפעולה: כרטיס עצמאי, או — כשהוא משובץ בכרטיס הרכיב — קטע באותו כרטיס (בלי כותרת כפולה) */
function Wrap({ embedded, title, children }: { embedded?: boolean; title: React.ReactNode; children: React.ReactNode }) {
  return embedded ? <div className="op-embed" data-testid="ds-props">{children}</div> : <section className="ss-card" data-testid="ds-props"><h4>{title}</h4>{children}</section>;
}

function OpProps({ embedded, refs, onVar, desc, op, det, res, patch, mate }: { embedded?: boolean; refs?: string[]; onVar?: (n: string) => void; desc?: string; op: DetailOp; det: CustomDetail; res: DetailResult; patch: (p: Record<string, unknown>) => void; mate: (fn: (d: CustomDetail) => MateResult) => void }) {
  const k = (f: string) => `${op.id}.${f}`;
  const plates = det.ops.filter((o) => o.k === 'plate' || o.k === 'endplate' || o.k === 'angle').map((o) => o.id);
  const refEditor = (ref: DetailRef) => (
    <>
      <label className="ef"><span className="ef-l">יושב על</span>
        <select className="inp" value={ref.on} onChange={(e) => { const on = e.target.value; patch({ ref: { ...ref, on, face: on === 'main' ? 'end' : on === 'host' ? 'hit' : 'z+' } }); }}>
          {ref.on.startsWith('member:')&&<option value={ref.on}>נוסף · {ref.on.slice(7)}</option>}<option value="main">האלמנט</option><option value="host">המארח</option>{plates.filter((x) => x !== op.id).map((x) => <option key={x} value={x}>פלטה {x}</option>)}
        </select>
        <select className="inp" value={ref.face} onChange={(e) => patch({ ref: { ...ref, face: e.target.value } })}>
          {ref.face.startsWith('skin:')&&<option value={ref.face}>פאה {Number(ref.face.split(':')[3])+1}</option>}
          {(ref.on.startsWith('member:')?[]:ref.on === 'main' ? ['end', 'a+', 'a-', 'w+', 'w-'] : ref.on === 'host' ? ['hit', 'opp', 'web'] : ['z+', 'z-']).map((f) => <option key={f} value={f}>{FACE_NAME[f]}</option>)}
        </select>
      </label>
      <EF label="לאורך" value={ref.along} onChange={(v) => patch({ ref: { ...ref, along: v } })} vkey={k('along')} res={res} testId={`ds-${op.id}-along`} />
      <EF label="לרוחב" value={ref.across} onChange={(v) => patch({ ref: { ...ref, across: v } })} vkey={k('across')} res={res} testId={`ds-${op.id}-across`} />
      <div className="ss-row"><button className="btn small" onClick={() => patch({ ref: { ...ref, across: '0' } })}>מרכז לרוחב</button><button className="btn small" onClick={() => patch({ ref: { ...ref, along: '0' } })}>מרכז לאורך</button></div>
    </>
  );
  return (
    <Wrap embedded={embedded} title={<>{OPNAME[op.k]} <span className="mono">{op.id}</span></>}>
      {refs && refs.length > 0 && <div className="op-refs" data-testid="ds-op-refs"><span className="muted">מידות שהפעולה משתמשת בהן:</span> {refs.map((n) => <button key={n} className="fx-var" onClick={() => onVar?.(n)} title={n}>{varLabel(n, det)} <small className="mono">{fmt(res.values[n])}</small></button>)}</div>}
      {desc && <div className="ss-desc" data-testid="ds-props-desc">הפעולה הנבחרת: {desc} · חלקים שלה מודגשים בשרטוט</div>}
      {op.k === 'plate' && <>
        <div className="ss-row" data-testid="ds-mates" title="הצמדות — מתרגמות לפעולות קיימות (פלטה על פלטה, חיתוך מקביל למארח)">
          <button className="btn small" data-testid="ds-mate-stack" onClick={() => mate((d) => stackPlate(d, op.id))}>פלטה זהה מעליה</button>
          <button className="btn small" data-testid="ds-mate-flush" onClick={() => mate((d) => flushElementTo(d, op.id))}>הצמד את קצה האלמנט אליה</button>
        </div>
        <ConstraintsCard op={op} det={det} res={res} mate={mate} plates={det.ops.filter((o) => o.k === 'plate' && o.id !== op.id).map((o) => o.id)} />
        <label className="ef"><span className="ef-l">שם</span><input className="inp" value={op.name ?? ''} placeholder="פלטה" onChange={(e) => patch({ name: e.target.value })} /></label>
        <label className="ef"><span className="ef-l">צורה</span><select className="inp" value={op.shape} onChange={(e) => patch({ shape: e.target.value })}><option value="rect">מלבן</option><option value="stiff">צלע חיזוק לווב</option><option value="rib">צלע בסיס</option><option value="cham">מלבן עם קיטום</option><option value="tri">משולש</option><option value="round">עגול</option></select></label>
        {op.shape === 'stiff' && <>
          <Help>צלע חיזוק לווב: הרוחב והגובה נגזרים מהפרופיל (רוחב = (b−tw)/2 − נסיגה; גובה = h − 2·tf − 2·מרווח). יש להניח על פני הווב.</Help>
          <EF label="נסיגה מקצה האגף" value={op.stiff?.inset ?? '0'} onChange={(v) => patch({ stiff: { ...(op.stiff ?? { inset: '0', gap: '0', clipWeb: '0', clipTip: '0' }), inset: v } })} vkey={k('inset')} res={res} testId={`ds-${op.id}-inset`} />
          <EF label="מרווח מהאגף" value={op.stiff?.gap ?? '0'} onChange={(v) => patch({ stiff: { ...(op.stiff ?? { inset: '0', gap: '0', clipWeb: '0', clipTip: '0' }), gap: v } })} vkey={k('gap')} res={res} testId={`ds-${op.id}-gap`} />
          <EF label="קיטום בצד הווב" value={op.stiff?.clipWeb ?? '0'} onChange={(v) => patch({ stiff: { ...(op.stiff ?? { inset: '0', gap: '0', clipWeb: '0', clipTip: '0' }), clipWeb: v } })} vkey={k('clipWeb')} res={res} testId={`ds-${op.id}-clipWeb`} />
          <EF label="קיטום בצד הקצה" value={op.stiff?.clipTip ?? '0'} onChange={(v) => patch({ stiff: { ...(op.stiff ?? { inset: '0', gap: '0', clipWeb: '0', clipTip: '0' }), clipTip: v } })} vkey={k('clipTip')} res={res} testId={`ds-${op.id}-clipTip`} />
        </>}
        {op.shape === 'rib' && <>
          <Help>צלע בסיס: רוחב w = אורך הצלע לאורך הבסיס, גובה h = גובה ליד העמוד. גובה הקצה החיצוני 0 = משולש.</Help>
          <EF label="גובה בקצה החיצוני" value={op.rib?.hOuter ?? '0'} onChange={(v) => patch({ rib: { ...(op.rib ?? { hOuter: '0', clip: '0' }), hOuter: v } })} vkey={k('hOuter')} res={res} testId={`ds-${op.id}-hOuter`} />
          <EF label="קיטום ליד המפגש" value={op.rib?.clip ?? '0'} onChange={(v) => patch({ rib: { ...(op.rib ?? { hOuter: '0', clip: '0' }), clip: v } })} vkey={k('clip')} res={res} testId={`ds-${op.id}-clip`} />
        </>}
        {op.shape !== 'stiff' && <EF label={op.shape === 'round' ? 'קוטר' : 'רוחב w'} value={op.w} onChange={(v) => patch({ w: v })} vkey={k('w')} res={res} testId={`ds-${op.id}-w`} hint="לאורך ציר X של הפלטה" onParam={() => mate((d) => promoteToParam(d, op.id, 'w', res.values[k('w')]))} />}
        {op.shape !== 'round' && op.shape !== 'stiff' && <EF label="גובה h" value={op.h} onChange={(v) => patch({ h: v })} vkey={k('h')} res={res} testId={`ds-${op.id}-h`} onParam={() => mate((d) => promoteToParam(d, op.id, 'h', res.values[k('h')]))} />}
        <EF label="עובי t" value={op.t} onChange={(v) => patch({ t: v })} vkey={k('t')} res={res} testId={`ds-${op.id}-t`} onParam={() => mate((d) => promoteToParam(d, op.id, 't', res.values[k('t')]))} />
        {op.shape === 'cham' && <><EF label="קיטום" value={op.ch} onChange={(v) => patch({ ch: v })} vkey={k('ch')} res={res} />
          {!op.cornerOn && <div className="ss-row">{['↗', '↖', '↙', '↘'].map((s, i) => <button key={i} className={`btn small${op.corners[i] ? ' on' : ''}`} onClick={() => { const c = [...op.corners] as typeof op.corners; c[i] = !c[i]; patch({ corners: c }); }}>{s}</button>)}</div>}
          {op.cornerOn
            ? <>{['↗', '↖', '↙', '↘'].map((s, i) => <EF key={i} label={`קיטום פינה ${s} (≠0 = כן)`} value={op.cornerOn![i]!} onChange={(v) => { const c = [...op.cornerOn!] as typeof op.cornerOn; c![i] = v; patch({ cornerOn: c }); }} vkey={`${op.id}.c${i + 1}`} res={res} testId={`ds-${op.id}-c${i + 1}`} />)}
              <div className="ss-row"><button className="btn small" data-testid={`ds-${op.id}-corner-fixed`} onClick={() => patch({ cornerOn: undefined })}>חזרה לבחירה קבועה</button></div></>
            : <div className="ss-row"><button className="btn small" data-testid={`ds-${op.id}-corner-param`} title="כל פינה נקבעת לפי ביטוי/פרמטר" onClick={() => patch({ cornerOn: op.corners.map((b) => (b ? '1' : '0')) as [string, string, string, string] })}>פינות לפי פרמטר</button></div>}</>}
        <div className="ss-row"><span className="ef-l">מישור</span><button className={`btn small${op.mode === 'flat' ? ' on' : ''}`} onClick={() => patch({ mode: 'flat' })} data-testid={`ds-${op.id}-flat`}>שוכבת על הפנים</button><button className={`btn small${op.mode === 'stand' ? ' on' : ''}`} onClick={() => patch({ mode: 'stand' })} data-testid={`ds-${op.id}-stand`}>ניצבת לפנים</button></div>
        <EF label="סיבוב (°)" value={op.spin} onChange={(v) => patch({ spin: v })} vkey={k('spin')} res={res} />
        <div className="ss-row">{[-90, -15, 15, 90].map((a) => <button key={a} className="btn small" onClick={() => { const cur = Number(op.spin); patch({ spin: Number.isFinite(cur) ? String((cur + a) % 360) : `${op.spin} + ${a}` }); }}>{a > 0 ? `+${a}` : a}</button>)}</div>
        <EF label="היסט מהפנים" value={op.off} onChange={(v) => patch({ off: v })} vkey={k('off')} res={res} hint="שלילי = שקוע לתוך הפנים (לשונית בחריץ)" />
        <div className="ss-row"><label title="קצה הפלטה שליד המארח נחתך במישור פני המארח בזווית האלמנט — פח אלכסון נהיה טרפז; הזווית נגזרת מהאלמנט" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" data-testid={`ds-${op.id}-clipHost`} checked={!!op.clipHost} onChange={(e) => patch({ clipHost: e.target.checked || undefined, clipOff: e.target.checked ? op.clipOff : undefined })} />חתוך קצה לפי המארח (טרפז)</label></div>
        {op.clipHost && <EF label="עומק חיתוך לתוך המארח" value={op.clipOff ?? '0'} onChange={(v) => patch({ clipOff: v })} vkey={k('clipOff')} res={res} testId={`ds-${op.id}-clipOff`} hint="0 = פני המארח; חיובי = לתוך המארח (למשל פני הווב)" />}
        {refEditor(op.ref)}
      </>}
      {op.k === 'endplate' && <>
        <EF label="עובי t" value={op.t} onChange={(v) => patch({ t: v })} vkey={k('t')} res={res} />
        <EF label="רוחב (במישור)" hint="לאורך מישור האלמנט (ברירת מחדל: גובה החתך + 40)" value={op.w} onChange={(v) => patch({ w: v })} vkey={k('w')} res={res} />
        <EF label="גובה (ניצב)" hint="ניצב למישור האלמנט (ברירת מחדל: רוחב החתך + 40)" value={op.h} onChange={(v) => patch({ h: v })} vkey={k('h')} res={res} />
        <EF label="היסט במישור" value={op.dx} onChange={(v) => patch({ dx: v })} vkey={k('dx')} res={res} />
        <EF label="היסט ניצב" value={op.dy} onChange={(v) => patch({ dy: v })} vkey={k('dy')} res={res} />
      </>}
      {op.k === 'cut' && <>
        <div className="ss-row">{([['perp', 'ניצב לציר'], ['host', 'מקביל למארח'], ['vert', 'אנכי'], ['horiz', 'אופקי']] as const).map(([kk, l]) => <button key={kk} className={`btn small${op.kind === kk ? ' on' : ''}`} onClick={() => patch({ kind: kk })}>{l}</button>)}</div>
        <EF label={op.kind === 'host' ? 'מרחק מפני המארח' : 'מרחק לאורך הציר'} value={op.at} onChange={(v) => patch({ at: v })} vkey={k('at')} res={res} testId={`ds-${op.id}-at`} />
      </>}
      {op.k === 'shift' && <EF label="הסטה ניצבת למישור (לאורך w)" value={op.by} onChange={(v) => patch({ by: v })} vkey={k('by')} res={res} hint="למשל חצי עובי הפח+הלשונית — הציר זז, פלטות על 'axis' נשארות" />}
      {op.k === 'slot' && <><EF label="אורך" value={op.L} onChange={(v) => patch({ L: v })} vkey={k('L')} res={res} /><EF label="רוחב" value={op.w} onChange={(v) => patch({ w: v })} vkey={k('w')} res={res} hint="עובי הלשונית + 2" /><label className="ef"><span className="ef-l">משרת פלטה</span><select className="inp" data-testid={`ds-${op.id}-for`} value={op.for ?? ''} onChange={(e) => patch({ for: e.target.value || undefined })}><option value="">ללא (עצמאי)</option>{det.ops.filter((x) => x.k === 'plate' || x.k === 'endplate').map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}</select></label></>}
      {op.k === 'vent' && <><EF label="קוטר" value={op.d} onChange={(v) => patch({ d: v })} vkey={k('d')} res={res} /><EF label="מרחק מהקצה" value={op.at} onChange={(v) => patch({ at: v })} vkey={k('at')} res={res} /></>}
      {op.k === 'cope' && <>
        <EF label="עליון: אורך (ריק = בלי)" value={op.topC} onChange={(v) => patch({ topC: v })} vkey={k('topC')} res={res} testId={`ds-${op.id}-topC`} />
        <EF label="עליון: עומק" value={op.topD} onChange={(v) => patch({ topD: v })} vkey={k('topD')} res={res} testId={`ds-${op.id}-topD`} />
        <EF label="תחתון: אורך (ריק = בלי)" value={op.botC} onChange={(v) => patch({ botC: v })} vkey={k('botC')} res={res} testId={`ds-${op.id}-botC`} />
        <EF label="תחתון: עומק" value={op.botD} onChange={(v) => patch({ botD: v })} vkey={k('botD')} res={res} testId={`ds-${op.id}-botD`} />
        <EF label="רדיוס פינה (לייצור)" value={op.r} onChange={(v) => patch({ r: v })} vkey={k('r')} res={res} />
        <Help>קיטום קצה בקורת I (IPE/HEA/HEB/HEM/INP). אורך = לאורך הקורה מהקצה, עומק = מפני האגף. מופיע במוצק, בסימון ובהערה בשרטוט החלק; אינו מצויר בקווי המתאר של שרטוט החלק.</Help>
      </>}
      {op.k === 'holes' && <>
        <EF label="שורות (לאורך)" value={op.rows} onChange={(v) => patch({ rows: v })} vkey={k('rows')} res={res} />
        <EF label="עמודות (לרוחב)" value={op.cols} onChange={(v) => patch({ cols: v })} vkey={k('cols')} res={res} />
        <EF label="מרווח לרוחב" value={op.px} onChange={(v) => patch({ px: v })} vkey={k('px')} res={res} testId={`ds-${op.id}-px`} />
        <EF label="מרווח לאורך" value={op.py} onChange={(v) => patch({ py: v })} vkey={k('py')} res={res} />
        <EF label="קוטר חור" value={op.d0} onChange={(v) => patch({ d0: v })} vkey={k('d0')} res={res} />
        <label className="ef"><span className="ef-l">הסרת חורים (עמודה,שורה; ...)</span><input className="inp" dir="ltr" placeholder="0,1; 2,0" value={op.removed ?? ''} onChange={(e) => patch({ removed: e.target.value || undefined })} data-testid={`ds-${op.id}-removed`} /></label>
        <label className="ef"><span className="ef-l">מערך חופשי (רוחב,אורך; ...) — במקום הרשת</span><input className="inp" dir="ltr" placeholder="0,0; 60,30" value={op.free ?? ''} onChange={(e) => patch({ free: e.target.value || undefined })} data-testid={`ds-${op.id}-free`} /></label>
        <EF label="סיבוב הפריסה (מעלות)" value={op.rot ?? ''} onChange={(v) => patch({ rot: v === '' ? undefined : v })} vkey={k('rot')} res={res} testId={`ds-${op.id}-rot`} />
        {refEditor(op.ref)}
      </>}
      {op.k === 'bolts' && <>
        <EF label="קוטר בורג" value={op.d} onChange={(v) => patch({ d: v })} vkey={k('d')} res={res} />
        <label className="ef"><span className="ef-l">דרגה</span><select className="inp" value={op.grade} onChange={(e) => patch({ grade: e.target.value })}><option>8.8</option><option>10.9</option><option>5.6</option></select></label>
        <div className="ss-row"><button className={`btn small${op.site ? ' on' : ''}`} onClick={() => patch({ site: true })}>הרכבה בשטח</button><button className={`btn small${!op.site ? ' on' : ''}`} onClick={() => patch({ site: false })}>מסגריה</button></div>
        <Help>אורך הבורג והחורים בכל החלקים שהוא עובר בהם — אוטומטי. {res.conn.bolts.filter((b) => b.id.includes(`.${op.id}.`)).slice(0, 1).map((b) => `M${b.d}×${b.length}, אחיזה ${b.grip}`).join('')}</Help>
      </>}
      {op.k === 'angle' && <>
        <EF label="רגל מוברגת H" value={op.H} onChange={(v) => patch({ H: v })} vkey={k('H')} res={res} testId={`ds-${op.id}-H`} hint="הרגל הצמודה לפנים — לאורך e1 של הפנים" />
        <EF label="רגל בסיס B" value={op.B} onChange={(v) => patch({ B: v })} vkey={k('B')} res={res} testId={`ds-${op.id}-B`} />
        <EF label="עובי t" value={op.t} onChange={(v) => patch({ t: v })} vkey={k('t')} res={res} testId={`ds-${op.id}-t`} />
        <EF label="אורך w" value={op.w} onChange={(v) => patch({ w: v })} vkey={k('w')} res={res} testId={`ds-${op.id}-w`} />
        {refEditor(op.ref)}
      </>}
      {op.k === 'rod' && <><EF label="קוטר" value={op.d} onChange={(v) => patch({ d: v })} vkey={k('d')} res={res} /><EF label="אורך" value={op.L} onChange={(v) => patch({ L: v })} vkey={k('L')} res={res} />{refEditor(op.ref)}</>}
      {op.k === 'weld' && <>
        <EF label="גרון a" value={op.a} onChange={(v) => patch({ a: v })} vkey={k('a')} res={res} />
        <EF label="לסירוגין: אורך קטע (ריק = רציף)" value={op.stitch?.len ?? ''} onChange={(v) => patch({ stitch: v === '' ? undefined : { len: v, gap: op.stitch?.gap ?? '50' } })} vkey={k('stitchLen')} res={res} testId={`ds-${op.id}-stitchLen`} />
        {op.stitch && <EF label="לסירוגין: מרווח מינימלי" value={op.stitch.gap} onChange={(v) => patch({ stitch: { len: op.stitch!.len, gap: v } })} vkey={k('stitchGap')} res={res} testId={`ds-${op.id}-stitchGap`} />}
        <label className="ef"><span className="ef-l">מרותך אל</span><select className="inp" data-testid="cs-weld-target" value={op.to ?? ''} onChange={(e) => patch({ to: e.target.value || undefined })}><option value="">מה שהפלטה יושבת עליו</option><option value="main">האלמנט</option><option value="host">המארח</option>{plates.filter((x) => x !== op.part).map((x) => <option key={x} value={x}>פלטה {x}</option>)}</select></label>
        <div className="ss-row"><button className={`btn small${!op.site ? ' on' : ''}`} onClick={() => patch({ site: false })}>מסגריה</button><button className={`btn small${op.site ? ' on' : ''}`} onClick={() => patch({ site: true })}>שטח</button></div>
      </>}
    </Wrap>
  );
}

function FxBtn({ title, value, apply }: FxTarget) { const fx = useContext(FxCtx); return <button className="fx-btn" title="בונה נוסחה בלחצנים" onClick={() => fx.open({ title, value, apply })}>ƒ</button>; }

/** פרמטרים שמוצגים באשף (מתכון v2): בוחרים אילו משתנים הופכים לשדה, ומגדירים תווית, סוג פקד, יחידה וטווח */
function ParamsCard({ det, res, setDet }: { det: CustomDetail; res: DetailResult; setDet: (fn: (d: CustomDetail) => CustomDetail) => void }) {
  const get = (name: string) => det.params?.find((q) => q.name === name);
  const edit = (name: string, fn: (q: DetailParam) => void) => setDet((d) => { const q = d.params?.find((y) => y.name === name); if (q) fn(q); return d; });
  const toggle = (name: string, on: boolean) => setDet((d) => {
    const list = d.params ?? [];
    if (!on) d.params = list.filter((q) => q.name !== name);
    else if (!list.some((q) => q.name === name)) d.params = [...list, { name, label: d.vars.find((v) => v.name === name)?.note || name, kind: 'number', unit: 'מ"מ' }];
    return d;
  });
  const vars = det.vars.filter((v) => v.name);
  const rowOf = (v: { name: string; expr: string; note?: string }) => {
    const q = get(v.name);
    return (
            <div key={v.name} className="ss-var" data-testid={`dsp-${v.name}`} style={{ flexWrap: 'wrap' }}>
              <label className="ss-radio"><input type="checkbox" checked={!!q} data-testid={`dsp-on-${v.name}`} onChange={(e) => toggle(v.name, e.target.checked)} /><span>{noteOf(v.name, det) || <span className="mono">{v.name}</span>}</span>{noteOf(v.name, det) && <small className="mono muted"> {v.name}</small>}</label>
              {q && <>
                <input className="inp" value={q.label} aria-label="תווית" onChange={(e) => { const x = e.target.value; edit(v.name, (y) => { y.label = x; }); }} />
                <select className="inp" value={q.kind} aria-label="סוג פקד" onChange={(e) => { const k = e.target.value as DetailParam['kind']; edit(v.name, (y) => { y.kind = k; if (k === 'toggle') { y.options = undefined; y.unit = undefined; } if (k === 'select' && !y.options?.length) y.options = [{ value: res.values[v.name] ?? 0, label: String(res.values[v.name] ?? 0) }]; }); }}>
                  <option value="number">מספר</option><option value="select">בחירה</option><option value="toggle">מתג (כן/לא)</option>
                </select>
                {q.kind === 'number' && <>
                  <input className="inp num" style={{ width: 64 }} value={q.unit ?? ''} placeholder="יחידה" aria-label="יחידה" onChange={(e) => { const x = e.target.value; edit(v.name, (y) => { y.unit = x || undefined; }); }} />
                  <input className="inp num" style={{ width: 70 }} type="number" value={q.min ?? ''} placeholder="מינ׳" aria-label="מינימום" onChange={(e) => { const x = e.target.value; edit(v.name, (y) => { y.min = x === '' ? undefined : Number(x); }); }} />
                  <input className="inp num" style={{ width: 70 }} type="number" value={q.max ?? ''} placeholder="מקס׳" aria-label="מקסימום" onChange={(e) => { const x = e.target.value; edit(v.name, (y) => { y.max = x === '' ? undefined : Number(x); }); }} />
                </>}
                {q.kind === 'select' && <input className="inp mono" style={{ minWidth: 160 }} value={(q.options ?? []).map((o) => `${o.value}=${o.label}`).join(', ')} placeholder="ערך=תווית, ערך=תווית" aria-label="אפשרויות"
                  onChange={(e) => { const x = e.target.value; edit(v.name, (y) => { y.options = x.split(',').map((t) => t.trim()).filter(Boolean).map((t) => { const [a, ...b] = t.split('='); const n = Number(a); return { value: Number.isFinite(n) ? n : 0, label: (b.join('=') || a).trim() }; }); }); }} />}
                <input className="inp" style={{ width: 90 }} value={q.group ?? ''} placeholder="קבוצה" aria-label="קבוצה" onChange={(e) => { const x = e.target.value; edit(v.name, (y) => { y.group = x || undefined; }); }} />
              </>}
            </div>
    );
  };
  const chosen = vars.filter((v) => get(v.name)), other = vars.filter((v) => !get(v.name));
  return (
    <section className="ss-card" data-testid="ds-params"><h4>פרמטרים באשף</h4>
      <div className="hint">משתנה שמסומן כאן יופיע כשדה באשף החיבורים; ערך שמשנים באשף נשמר לקצה הזה בלבד (או לתבנית), והנוסחה כאן נשארת ברירת המחדל.</div>
      <div className="ss-vars">{chosen.map(rowOf)}</div>
      {!chosen.length && <div className="hint">עדיין לא נבחרו מידות לאשף — סמנו למטה.</div>}
      <details className="vr-grp" open={!chosen.length}><summary className="vr-h">מידות נוספות שאפשר להציג באשף ({other.length}) — סמנו כדי להוסיף</summary>
        <div className="ss-vars">{other.map(rowOf)}</div>
      </details>
    </section>
  );
}

function VarsCard({ det, res, setDet, onHover, adv }: { det: CustomDetail; res: DetailResult; setDet: (fn: (d: CustomDetail) => CustomDetail) => void; onHover: (n: string | null) => void; adv: boolean }) {
  const [help, setHelp] = useState(false);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const paramSet = new Set((det.params ?? []).map((x) => x.name));
  const label = (n: string) => det.params?.find((x) => x.name === n)?.label || noteOf(n, det);
  const match = (n: string) => !q.trim() || `${n} ${label(n)}`.toLowerCase().includes(q.trim().toLowerCase());
  const editor = (v: { name: string; expr: string; note?: string }, i: number) => (
    <div className={`ss-var${res.errors[`var.${v.name}`] ? ' bad' : ''}`}>
      <input className="inp mono" value={v.name} aria-label="שם משתנה" onChange={(e) => { const x = e.target.value.replace(/[^A-Za-z0-9_]/g, ''); setDet((d) => { const was = d.vars[i].name; d.vars[i].name = x; const q = d.params?.find((y) => y.name === was); if (q) q.name = x; return d; }); }} />
      <span>=</span>
      <span className="ef-in"><input className="inp mono" value={v.expr} aria-label="נוסחה" title={v.note} onChange={(e) => { const x = e.target.value; setDet((d) => { d.vars[i].expr = x; return d; }); }} />
        <FxBtn title={v.note || v.name} value={v.expr} apply={(x) => setDet((d) => { d.vars[i].expr = x; return d; })} /></span>
      <span className="ef-v">{res.errors[`var.${v.name}`] ?? fmt(res.values[v.name])}</span>
      <button className="icon-btn" onClick={() => setDet((d) => { const [gone] = d.vars.splice(i, 1); if (d.params) d.params = d.params.filter((y) => y.name !== gone.name); return d; })} aria-label="מחיקת משתנה">✕</button>
    </div>
  );
  /** שורה: שם קריא + ערך; ריחוף מדגיש בשרטוט את מה שהמשתנה משפיע עליו; לחיצה פותחת עריכת נוסחה */
  const line = (v: { name: string; expr: string; note?: string }, i: number, always: boolean) => {
    const err = res.errors[`var.${v.name}`];
    const open = always || openRow === v.name || !!err;
    const used = opsUsing(det, v.name);
    return (
      <div key={v.name + i} className={`vr${err ? ' bad' : ''}${openRow === v.name ? ' on' : ''}`} onMouseEnter={() => onHover(v.name)} onMouseLeave={() => onHover(null)} data-testid={`ds-var-${v.name}`}>
        <button className="vr-sum" onClick={() => setOpenRow(openRow === v.name ? null : v.name)} aria-expanded={open}>
          <span className="vr-name">{label(v.name) || <span className="mono">{v.name}</span>}{label(v.name) && <small className="mono"> {v.name}</small>}</span>
          <span className="vr-val mono">{err ? '⚠' : fmt(res.values[v.name])}</span>
        </button>
        <div className="vr-used"><span className={`vr-kind ${/^-?[0-9.]+$/.test(v.expr.trim()) ? 'fixed' : 'calc'}`} title={/^-?[0-9.]+$/.test(v.expr.trim()) ? 'ערך קבוע שהוזן ידנית' : 'מחושב מנוסחה'}>{/^-?[0-9.]+$/.test(v.expr.trim()) ? 'קבוע' : 'מחושב'}</span>{used.length > 0 ? <> משפיע על: {used.join(' · ')}</> : <span className="vr-unused" title="אף פעולה לא משתמשת במשתנה הזה — אפשר למחוק (במצב מתקדם)"> · לא בשימוש</span>}</div>
        {always && !err && openRow !== v.name
          ? <span className="ef-in" onMouseEnter={() => onHover(v.name)}><input className="inp mono" value={v.expr} aria-label="נוסחה" title={v.note} onChange={(e) => { const x = e.target.value; setDet((d) => { d.vars[i].expr = x; return d; }); }} />
            <FxBtn title={v.note || v.name} value={v.expr} apply={(x) => setDet((d) => { d.vars[i].expr = x; return d; })} /></span>
          : open && editor(v, i)}
      </div>
    );
  };
  const idx = det.vars.map((v, i) => ({ v, i })).filter(({ v }) => match(v.name));
  const main = idx.filter(({ v }) => paramSet.has(v.name)), rest = idx.filter(({ v }) => !paramSet.has(v.name));
  const full = adv || main.length === 0; // פרט בלי פרמטרים (נבנה ידנית) — מציגים הכול גם במצב פשוט
  return (
    <section className="ss-card" data-grp="dims"><h4>מידות ונוסחאות</h4>
      {full && <input className="inp" placeholder="חיפוש מידה…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="חיפוש משתנה" data-testid="ds-var-search" />}
      {main.length > 0 && <div className="vr-grp"><div className="vr-h">מידות עיקריות — אלה שמופיעות באשף ({main.length})</div>{main.map(({ v, i }) => line(v, i, true))}</div>}
      {!full && rest.length > 0 && <div className="hint" data-testid="ds-vars-hidden">עוד {rest.length} מידות נגזרות אוטומטית — מוצגות בתצוגה "מתקדמת" (הכפתור למעלה).</div>}
      {full && <details className="vr-grp" open={!!q.trim() || main.length === 0} data-testid="ds-vars-derived"><summary className="vr-h">נגזר אוטומטית מהמידות ומהאלמנטים ({rest.length}) — לחיצה על שורה פותחת את הנוסחה</summary>
        <div className="ss-vars">{rest.map(({ v, i }) => line(v, i, false))}</div>
      </details>}
      {full && <div className="ss-row"><button className="btn small" onClick={() => setDet((d) => { let n = 1; while (d.vars.some((x) => x.name === `v${n}`)) n++; d.vars.push({ name: `v${n}`, expr: '0' }); return d; })}>+ משתנה</button>
        <button className="btn small" onClick={() => setHelp(!help)}>{help ? 'הסתר' : 'מה אפשר לכתוב?'}</button></div>}
      {help && <div className="ss-help">
        <div>מידות האתר:</div>
        {VAR_HELP.map(([n, l]) => <div key={n}><span className="mono">{n}</span> = {fmt(res.values[n])} — {l}</div>)}
        <div>תוצאות פעולות: <span className="mono">P1.w P1.h P1.t H1.px B1.d send</span></div>
        <div>פונקציות: <span className="mono">min max abs sqrt r5 round ceil sin cos tan if(c,a,b)</span> · זוויות במעלות</div>
      </div>}
    </section>
  );
}

// ---------------------------------------------------------------
type SeamV = { lines: { a: Vec3; b: Vec3; gap: number; on: boolean }[]; hover: number | null; step: 'A' | 'B' | 'lines'; onToggle: (i: number) => void; onPart: (on: string) => void };
function Viewer({ clip, seam, onPart,hid,finish,fine,spread,picking,focusMember,ctxPlate, onResize, onField, onDup, onDel, hl, res, site, others, sel, armed, onSelect, onPlace, onMove, tags, tagLabel, onTag, pickMode, pm5, pk5, pv5, onPick5 }: { clip?: { axis: 'x' | 'y' | 'z'; off: number; flip: boolean } | null; seam?: SeamV | null; pm5?: PickMode | null; pk5?: Picked5 | null; pv5?: Preview5 | null; onPick5?: (p: Picked5 | null) => void; onPart?:(role:'main'|'host',x:number,y:number)=>void;hid:string[];finish:Finish;fine:boolean;spread:number;picking:boolean;focusMember:string;ctxPlate: { id: string; name: string; w: string; h: string; t: string } | null; onResize: (id: string, field: 'w' | 'h' | 't', nv: number, v0: number, first: boolean) => void; onField: (f: string, v: string) => void; onDup: () => void; onDel: () => void; hl: string[]; res: DetailResult; site: Site; others: Member[]; sel: string | null; armed: ToolId | null; onSelect: (id: string | null) => void; onPlace: (h: Hit) => void; onMove: (op: string, along: number, across: number,first:boolean) => void; tags: Tag[]; tagLabel: (k: string) => string; onTag: (k: string, at?: DOMRect) => void; pickMode: boolean }) {
  const tagBox = useRef<HTMLDivElement>(null);
  const ovBox = useRef<HTMLDivElement>(null);
  const cbsResize = useRef(onResize); cbsResize.current = onResize;
  const tagsRef = useRef<Tag[]>(tags);
  tagsRef.current = tags;
  const cvRef = useRef<HTMLCanvasElement>(null);
  const ctx = useRef<{ R: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; world: THREE.Group; marker: THREE.Mesh; orbit: { th: number; ph: number; r: number }; dirty: boolean; raf: number } | null>(null);
  const ghost=finish==='ray', split=finish==='split';
  const splitRef=useRef(split);splitRef.current=split;
  const [lost,setLost]=useState(false);
  const [dragLab,setDragLab]=useState<{x:number;y:number;t:string}|null>(null);
  const [faults,report]=useState<string[]>([]);
  const target=useRef<Vec3|null>(null);
  const [, force] = useState(0);
  function clearMeshes(group:THREE.Group){
    const materials=new Set<THREE.Material>();
    for(const child of group.children){
      const mesh=child as THREE.Mesh;mesh.geometry?.dispose();
      if(mesh.material)for(const m of [mesh.material].flat())materials.add(m)
    }
    materials.forEach(m=>m.dispose());group.clear()
  }
  const cbs = useRef({ onSelect, onPlace, onMove, armed, sel, res, site, onPart });
  cbs.current = { onSelect, onPlace, onMove, armed, sel, res, site, onPart };
  // 5.0: בחירת פאה/קצה/נקודה — מועמדים, הדגשת ריחוף ובחירה (תצוגה בלבד)
  const pm5Ref = useRef<PickMode | null>(null); pm5Ref.current = pm5 ?? null;
  const onPick5Ref = useRef(onPick5); onPick5Ref.current = onPick5;
  const othersRef = useRef(others); othersRef.current = others;
  const hov5 = useRef<Picked5 | null>(null);
  const ov5 = useRef<THREE.Group | null>(null);
  const cand5 = useMemo(() => {
    const edges: EdgeC[] = [], points: PointC[] = [];
    if (!pm5 || pm5 === 'face') return { edges, points };
    for (const [id, g] of res.plates) if (!hid.includes(id)) { edges.push(...plateEdges(g)); points.push(...platePoints(g)); }
    for (const m of [res.main, ...(site.host ? [site.host] : []), ...others]) if (!hid.includes(m.id)) { try { edges.push(...memberEdges(m, site.P)); points.push(...memberPoints(m, site.P)); } catch { /* פרופיל ללא חתך */ } }
    return { edges, points };
  }, [pm5, res, site, others, hid]);
  const cand5Ref = useRef(cand5); cand5Ref.current = cand5;
  const drawOv = () => {
    const c = ctx.current; if (!c) return;
    if (ov5.current) { c.scene.remove(ov5.current); disposeOverlay(ov5.current); ov5.current = null; }
    if (!pm5Ref.current) { c.dirty = true; return; }
    const g = buildOverlay(hov5.current, pk5 ?? null, pv5 ?? null); c.scene.add(g); ov5.current = g; c.dirty = true;
  };
  const drawOvRef = useRef(drawOv); drawOvRef.current = drawOv;
  useEffect(() => { if (!pm5) hov5.current = null; drawOv(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pm5, pk5, pv5, res]);
  // קווי תפר: מועמדים (סגול), נבחרו (ירוק), ריחוף (ענבר)
  const seamRef = useRef(seam ?? null); seamRef.current = seam ?? null;
  const seamG = useRef<THREE.Group | null>(null);
  useEffect(() => {
    const c = ctx.current; if (!c) return;
    if (seamG.current) { c.scene.remove(seamG.current); disposeOverlay(seamG.current); seamG.current = null; }
    if (seam && seam.step === 'lines') {
      const g = new THREE.Group();
      seam.lines.forEach((l, i) => g.add(bar(l.a, l.b, i === seam.hover ? 0xffc83d : l.on ? 0x1fb86a : 0xb36bff, l.on || i === seam.hover ? 3.4 : 2.2)));
      c.scene.add(g); seamG.current = g;
    }
    c.dirty = true;
  }, [seam]);

  // 6.1: חיתוך תצוגה (X/Y/Z + היסט ממרכז הפרט) — מישור חיתוך גלובלי במצלמה; לא משנה את הגיאומטריה
  useEffect(() => {
    const c = ctx.current; if (!c) return;
    if (!clip) c.R.clippingPlanes = [];
    else {
      const n = new THREE.Vector3(clip.axis === 'x' ? 1 : 0, clip.axis === 'y' ? 1 : 0, clip.axis === 'z' ? 1 : 0).multiplyScalar(clip.flip ? -1 : 1);
      const at = (site.P as any)[clip.axis] + clip.off;
      c.R.clippingPlanes = [new THREE.Plane(n, -n.dot(new THREE.Vector3(clip.axis === 'x' ? at : 0, clip.axis === 'y' ? at : 0, clip.axis === 'z' ? at : 0)))];
    }
    c.dirty = true;
  }, [clip, site]);
  useEffect(() => {
    const cv = cvRef.current!;
    let R: THREE.WebGLRenderer;
    try { R = new THREE.WebGLRenderer({ canvas: cv, antialias: true,alpha:true }); } catch {setLost(true); return; }
    const lostContext=()=>setLost(true);cv.addEventListener('webglcontextlost',lostContext);
    R.setPixelRatio(Math.min(2, devicePixelRatio));
    R.localClippingEnabled = true;
    R.setClearColor(0xe9eff9,0);
    const scene = new THREE.Scene();
    R.shadowMap.enabled=true;
    R.shadowMap.type=THREE.PCFShadowMap;
    R.shadowMap.autoUpdate=false;
    const cam = new THREE.PerspectiveCamera(32, 1, 5, 50000);
    cam.up.set(0, 0, 1);
    const hl = new THREE.HemisphereLight(0xffffff, 0xc4d8f7, 1.5); hl.position.set(0, 0, 1); scene.add(hl);
    scene.add(new THREE.AmbientLight(0xffffff, .62));
    const dl = new THREE.DirectionalLight(0xfff8ee, 1.62); dl.position.set(1, -2, 3); scene.add(dl);
    const dl2 = new THREE.DirectionalLight(0xffffff, 0.3); dl2.position.set(-2, 1, 1); scene.add(dl2);
    const world = new THREE.Group(); scene.add(world);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), new THREE.MeshBasicMaterial({ color: 0x1f5a3f }));
    marker.visible = false; scene.add(marker);
    // כיוון מבט התחלתי: ניצב למישור הפרט, מעט מהצד
    const w = site.w;
    const th0 = Math.atan2(w.x, -w.y) + (site.cross?-1.01:0.5);
    const origin=new THREE.Vector3().copy(site.P);
    dl.target.position.copy(origin);scene.add(dl.target);
    dl.position.copy(origin).add(new THREE.Vector3(620*Math.sin(th0+.18),-620*Math.cos(th0+.18),910));
    dl.castShadow=true;
    Object.assign(dl.shadow.camera,{left:-530,right:530,top:530,bottom:-530,near:15,far:2300});
    dl.shadow.camera.updateProjectionMatrix();
    dl.shadow.mapSize.set(1024,1024);dl.shadow.bias=-.00018;dl.shadow.normalBias=.6;dl.shadow.radius=3;
    const keyLight=new THREE.PointLight(0xeaf5ff,195000,1300,2);
    keyLight.position.copy(origin).add(new THREE.Vector3(295*Math.sin(th0-1.1),-295*Math.cos(th0-1.1),295));
    scene.add(keyLight);
    ctx.current = { R, scene, cam, world, marker, orbit: { th: th0, ph: 0.42, r: site.cross?680:1950 }, dirty: true, raf: 0 };
    const loop = () => {
      const c = ctx.current; if (!c) return;
      if (c.dirty) {
        const { th, ph, r } = c.orbit, P = {...(target.current??cbs.current.site.P)};if(!target.current&&cbs.current.site.cross)P.z+=75;
        const radius=splitRef.current?r*1.65:r;
        cam.position.set(P.x + radius * Math.cos(ph) * Math.sin(th), P.y - radius * Math.cos(ph) * Math.cos(th), P.z + radius * Math.sin(ph));
        cam.lookAt(P.x, P.y, P.z);
        R.render(scene, cam); c.dirty = false;
        // תגיות מידות (HTML) מעל קווי המידה
        // 1.70: מידות תלויות-מבט — קו מידה בניצב לקטע במסך, מוסט הרחק ממרכז הבעלים (הפלטה), קווי עזר לנקודות;
        // תגית שחופפת לתגית אחרת עוברת לשורה הבאה (עד 4), אחרת מוסתרת. מעבר עכבר — הדגשה.
        const box = tagBox.current, svgEl = box?.querySelector('svg');
        if (box && svgEl) {
          const W = cv.clientWidth, H = cv.clientHeight;
          const scr = (p: Vec3) => { const m = new THREE.Vector3(p.x, p.y, p.z).project(cam); return { x: ((m.x + 1) / 2) * W, y: ((1 - m.y) / 2) * H, ok: m.z < 1 }; };
          const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
          const parts: string[] = [];
          const f1 = (v: number) => v.toFixed(1);
          const byK = new Map(tagsRef.current.map((t) => [t.id ?? t.k, t]));
          box.querySelectorAll<HTMLElement>('button.dim-tag[data-k]').forEach((el) => {
            const tg = byK.get(el.dataset.id ?? el.dataset.k ?? ''); if (!tg) { el.style.display = 'none'; return; }
            el.style.display = ''; // למדידת הרוחב (תגית חדשה מתחילה מוסתרת — visibility)
            if (tg.n && tg.c) {
              // פתקית על דופן: נראית רק כשהדופן פונה למצלמה; נדחפת למעלה/למטה אם חופפת פתקית אחרת; נקודת עוגן + קו קצר כשהוזזה
              const Pw = tg.c, dx = cam.position.x - Pw.x, dy = cam.position.y - Pw.y, dz = cam.position.z - Pw.z, dl = Math.hypot(dx, dy, dz) || 1;
              const fv = (tg.n.x * dx + tg.n.y * dy + tg.n.z * dz) / dl;
              const S = scr(Pw);
              if (fv < 0.16 || !S.ok) { el.style.display = 'none'; return; }
              el.classList.add('sticker');
              const hw = el.offsetWidth / 2 + 3, hh = el.offsetHeight / 2 + 2;
              let oy = NaN;
              for (const lv of [0, 1, -1, 2, -2, 3, -3]) {
                const qy = S.y + lv * (hh * 2 + 2), r = { x0: S.x - hw, x1: S.x + hw, y0: qy - hh, y1: qy + hh };
                if (!placed.some((z) => r.x0 < z.x1 && r.x1 > z.x0 && r.y0 < z.y1 && r.y1 > z.y0)) { placed.push(r); oy = qy; break; }
              }
              if (Number.isNaN(oy)) { el.style.display = 'none'; return; }
              const hotS = el.matches(':hover') ? ' hot' : '';
              parts.push(`<g class="sd-stk${hotS}" data-k="${tg.k}"><circle cx="${f1(S.x)}" cy="${f1(S.y)}" r="3.2"/>${Math.abs(oy - S.y) > 1 ? `<line x1="${f1(S.x)}" y1="${f1(S.y)}" x2="${f1(S.x)}" y2="${f1(oy)}"/>` : ''}</g>`);
              el.style.left = `${S.x}px`; el.style.top = `${oy}px`; el.style.opacity = String(Math.min(1, 0.4 + fv * 1.1)); el.style.visibility = 'visible';
              return;
            }
            el.classList.remove('sticker'); el.style.opacity = '';
            const A = scr(tg.a), B = scr(tg.b), Cc = scr(tg.c ?? tg.a);
            const L = Math.hypot(B.x - A.x, B.y - A.y);
            if (!A.ok || !B.ok || L < 18) { el.style.display = 'none'; return; }
            const ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;
            let nx = -uy, ny = ux;
            const Mx = (A.x + B.x) / 2, My = (A.y + B.y) / 2;
            if ((Mx - Cc.x) * nx + (My - Cc.y) * ny < 0) { nx = -nx; ny = -ny; }
            const hw = el.offsetWidth / 2 + 3, hh = el.offsetHeight / 2 + 2;
            let off = -1;
            for (let lv = 0; lv < 4 && off < 0; lv++) {
              const o = 36 + lv * 24, qx = Mx + nx * o, qy = My + ny * o;
              const r = { x0: qx - hw, x1: qx + hw, y0: qy - hh, y1: qy + hh };
              if (!placed.some((z) => r.x0 < z.x1 && r.x1 > z.x0 && r.y0 < z.y1 && r.y1 > z.y0)) { placed.push(r); off = o; }
            }
            if (off < 0 || My+ny*off<hh || My+ny*off>H-hh || Mx+nx*off<hw || Mx+nx*off>W-hw) { el.style.display = 'none'; return; }
            const A2 = { x: A.x + nx * off, y: A.y + ny * off }, B2 = { x: B.x + nx * off, y: B.y + ny * off };
            const hot = el.matches(':hover') ? ' hot' : '';
            const tk = (P: { x: number; y: number }) => `<line x1="${f1(P.x - (ux + nx) * 4)}" y1="${f1(P.y - (uy + ny) * 4)}" x2="${f1(P.x + (ux + nx) * 4)}" y2="${f1(P.y + (uy + ny) * 4)}"/>`;
            parts.push(`<g class="sd${hot}" data-k="${tg.k}"><line class="x" x1="${f1(A.x + nx * 3)}" y1="${f1(A.y + ny * 3)}" x2="${f1(A2.x + nx * 4)}" y2="${f1(A2.y + ny * 4)}"/><line class="x" x1="${f1(B.x + nx * 3)}" y1="${f1(B.y + ny * 3)}" x2="${f1(B2.x + nx * 4)}" y2="${f1(B2.y + ny * 4)}"/><line x1="${f1(A2.x)}" y1="${f1(A2.y)}" x2="${f1(B2.x)}" y2="${f1(B2.y)}"/>${tk(A2)}${tk(B2)}<circle cx="${f1(A.x)}" cy="${f1(A.y)}" r="3"/><circle cx="${f1(B.x)}" cy="${f1(B.y)}" r="3"/></g>`);
            el.style.left = `${(A2.x + B2.x) / 2}px`; el.style.top = `${(A2.y + B2.y) / 2}px`;
            el.style.visibility = 'visible';
          });
          svgEl.innerHTML = parts.join('');
        }
        // ידיות שינוי גודל ופס הקשר של הפלטה הנבחרת
        const ov = ovBox.current;
        if (ov) {
          const g = cbs.current.sel ? cbs.current.res.plates.get(cbs.current.sel) : undefined;
          const Wv = cv.clientWidth, Hv = cv.clientHeight;
          const scr2 = (p: Vec3) => { const m = new THREE.Vector3(p.x, p.y, p.z).project(cam); return { x: ((m.x + 1) / 2) * Wv, y: ((1 - m.y) / 2) * Hv, ok: m.z < 1 }; };
          const hys: number[] = [];
          ov.querySelectorAll<HTMLElement>('.ds-handle').forEach((el) => {
            if (!g) { el.style.visibility = 'hidden'; return; }
            const hd = el.dataset.h!; const ax = hd[0] === 'w' ? g.X : hd[0] === 't' ? g.Z : g.Y, sg = hd[1] === '+' ? 1 : -1, half = (hd[0] === 'w' ? g.w : hd[0] === 't' ? g.t : g.h) / 2;
            const S = scr2(hd[0] === 't' ? add(add(add(g.center, scale(g.Z, g.t / 2)), scale(g.Y, g.h / 2)), scale(g.X, g.w / 4)) : add(g.center, scale(ax, sg * half)));
            el.style.left = `${S.x}px`; el.style.top = `${S.y}px`; el.style.visibility = S.ok ? 'visible' : 'hidden'; hys.push(S.y);
          });
          const cb = ov.querySelector<HTMLElement>('.ds-ctx');
          if (cb) {
            if (!g) { cb.style.visibility = 'hidden'; }
            else {
              const ctr = scr2(g.center);
              const bw = cb.offsetWidth || 260, bh = cb.offsetHeight || 40;
              const x = Math.max(bw / 2 + 6, Math.min(Wv - bw / 2 - 6, ctr.x));
              // מעל כל הידיות (כדי לא לכסות אותן); אם אין מקום למעלה — מתחתיהן
              const hy0 = hys.length ? Math.min(...hys) : ctr.y, hy1 = hys.length ? Math.max(...hys) : ctr.y;
              const y = hy0 - bh - 16 >= 6 ? hy0 - bh - 16 : Math.min(Hv - bh - 6, hy1 + 18);
              cb.style.left = `${x}px`; cb.style.top = `${y}px`; cb.style.visibility = 'visible';
            }
          }
        }
      }
      c.raf = requestAnimationFrame(loop);
    };
    loop();
    const ro = new ResizeObserver(() => { const W = cv.clientWidth, H = cv.clientHeight; R.setSize(W, H, false); cam.aspect = W / Math.max(1, H); cam.updateProjectionMatrix(); if (ctx.current) ctx.current.dirty = true; });
    ro.observe(cv);
    force((x) => x + 1);
    return () => { cancelAnimationFrame(ctx.current?.raf ?? 0); ro.disconnect();cv.removeEventListener("webglcontextlost",lostContext);clearMeshes(world);marker.geometry.dispose();marker.material.dispose();dl.shadow.dispose(); R.dispose(); ctx.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // בניית הסצנה מחדש בכל שינוי
  useEffect(() => {
    const c = ctx.current; if (!c) return;
    const { world } = c;
    const failed:string[]=[];c.marker.visible=false;
    clearMeshes(world);c.R.shadowMap.needsUpdate=true;
    const pr=Math.min(fine?2:1,devicePixelRatio);if(c.R.getPixelRatio()!==pr)c.R.setPixelRatio(pr);
    const ink=finish==='ink', steel=finish==='steel'||split;
    c.R.shadowMap.enabled=fine&&!ink&&!ghost;
    const mats = {
      host: new THREE.MeshStandardMaterial({ color: site.cross?0x205aaa:0xcad6e6, metalness: .19, roughness: .46, side: THREE.DoubleSide }),
      main: new THREE.MeshStandardMaterial({ color: site.cross?0xcad6e6:0x205aaa, metalness: .14, roughness: .5, side: THREE.DoubleSide }),
      plate: new THREE.MeshStandardMaterial({ color: 0xff8514, metalness: .14, roughness: .5, side: THREE.DoubleSide }),
      sel: new THREE.MeshStandardMaterial({ color: 0x1f5a3f, metalness: .14, roughness: .5, side: THREE.DoubleSide }),
      bolt: new THREE.MeshStandardMaterial({ color: 0xffc42d, metalness: .24, roughness: .29, side: THREE.DoubleSide }),
      rib: new THREE.MeshStandardMaterial({color:0x08bfaf,metalness:.28,roughness:.4,side:THREE.DoubleSide}),
      nut: new THREE.MeshStandardMaterial({color:0x566880,side:THREE.DoubleSide}),
      other: new THREE.MeshStandardMaterial({ color: 0xd9d4c8, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
      clash: new THREE.MeshStandardMaterial({ color: 0xc0392b, metalness: 0.1, roughness: 0.6, side: THREE.DoubleSide }),
    };
    if(steel){
      mats.host.color.set(site.cross?0x23507c:0xc1cedb);
      mats.main.color.set(site.cross?0xbbc7d4:0x23507c);
      mats.plate.color.set(0xd87a28);mats.bolt.color.set(0xf3c575);mats.rib.color.set(0x19998f);
      for(const m of [mats.host,mats.main,mats.plate,mats.rib,mats.nut,mats.bolt]){
        m.roughness=.36;m.metalness=.21;if(fine)finishMetal(m,res,!split);
      }
    }
    if(ink)for(const m of Object.values(mats)){
      m.color.set(0x000000);m.metalness=0;m.roughness=1;m.emissive.set(m===mats.clash?0xffb5b5:0xffffff);
      m.polygonOffset=true;m.polygonOffsetFactor=1;m.polygonOffsetUnits=1;
    }
    if(ghost)for(const m of [mats.main,mats.host]){m.transparent=true;m.opacity=.18;m.depthWrite=false}
    const clashIds = new Set(res.issues.filter((i) => i.code === 'CLASH').flatMap((i) => [i.elementId, ...(i.relatedIds ?? [])]));
    const add3 = (m: Member, mat: THREE.Material, ud: Record<string, unknown>, edges = true) => {
      if ((ud.op && hid.includes(String(ud.op))) || (ud.role === 'main' && hid.includes('main')) || (ud.role === 'host' && hid.includes('host'))) return; // 5.0: הסתרה — תצוגה בלבד
      let s; try { s = memberSolid(m, res.conn.slots?.filter((x) => x.memberId === m.id)); } catch {failed.push(m.id); return; }
      const pg=ud.role==='plate'?res.plates.get(String(ud.op)):null;
      let drilled;
      if(pg&&m.id===pg.memberId){try{drilled=piercedPlate(pg,res)}catch{failed.push('קידוח '+pg.id)}}
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(drilled?.tris??s.tris, 3)); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat); mesh.castShadow=!mat.transparent;mesh.receiveShadow=!mat.transparent;mesh.userData = ud; world.add(mesh);mesh.userData.mid=m.id;
      const delta=separation(res,m.id,String(ud.op??''),split?spread:0);
      mesh.position.copy(delta);
      if(delta.lengthSq()&&ud.role==='plate'){
        const p=res.plates.get(String(ud.op));if(p){
          const anchor=new THREE.Vector3().copy(p.center);
          const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints([anchor,anchor.clone().add(delta)]),new THREE.LineDashedMaterial({dashSize:6,gapSize:4,color:0x22d3b5}));
          guide.computeLineDistances();world.add(guide);
        }
      }
      if(edges){
        const eg=new THREE.BufferGeometry();eg.setAttribute('position',new THREE.Float32BufferAttribute(drilled?.edges??s.edges,3));
        const line=new THREE.LineSegments(eg,new THREE.LineBasicMaterial({color:ink?0x122c42:ud.op&&ud.op===sel?0xffd288:steel?0x101e30:0x1b314b,transparent:true,opacity:ink?1:ghost&&!ud.op?0.2:steel?.48:.67}));
        line.position.copy(delta);world.add(line);
      }
    };
    const crop = (m: Member): Member => {
      // אלמנט ארוך — רק האזור שליד הפרט (1.2 מ' מכל צד)
      const d = sub(m.end, m.start), L = len(d); if (L < 2600) return m;
      const ex = scale(d, 1 / L), t = dot(sub(site.P, m.start), ex), a = Math.max(0, t - 1200), b = Math.min(L, t + 1200);
      return { ...m, start: add(m.start, scale(ex, a)), end: add(m.start, scale(ex, b)), startCut: a > 1 ? undefined : m.startCut, endCut: b < L - 1 ? undefined : m.endCut };
    };
    if (site.host) add3(crop(site.host), clashIds.has(site.host.id) ? mats.clash : mats.host, { role: 'host' });
    add3(crop(res.main), clashIds.has(res.main.id) ? mats.clash : mats.main, { role: 'main' });
    for (const m of res.members) {
      const op = m.id.slice(res.conn.id.length + 1).split('.')[0];
      if (m.kind === 'bolt') { const bop = op; add3(m, [sel, ...hl].some((q) => q && res.conn.bolts.some((b) => b.id.startsWith(`${res.conn.id}.${q}.`) && m.id.startsWith(b.id))) ? mats.sel : /\.(N|W|W2)$/.test(m.id)?mats.nut:mats.bolt, { role: 'bolt', op: bop }, true); continue; }
      add3(m, clashIds.has(m.id) ? mats.clash : hl.includes(op)?mats.sel:curOps.current.some(o=>o.id===op&&o.k==='plate'&&['tri','rtri','rib','stiff'].includes(o.shape))?mats.rib:mats.plate, { role: m.kind === 'anchor' ? 'rod' : 'plate', op });
    }
    if(!split)for (const o of others) add3(crop(o), o.id===focusMember||res.conn.members.includes(o.id)?mats.host:mats.other, { role: 'other' }, o.id===focusMember);
    // ריתוכים
    if(!split)for (const wd of res.conn.welds) {
      if (hid.some((h) => wd.id === `${res.conn.id}.${h}` || wd.id.startsWith(`${res.conn.id}.${h}.`))) continue;
      if (wd.seam) {
        // ריתוך כתפר: חרוז לאורך כל קו שנבחר
        const colS=wd.location==='shop'?0x9c50dc:0xe073e0,rS=Math.max(2,wd.a*.8);
        for(const l of wd.seam){const m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(l.a.x,l.a.y,l.a.z),new THREE.Vector3(l.b.x,l.b.y,l.b.z)),1,rS,8,false),new THREE.MeshStandardMaterial({color:ink?0x253544:steel?0xaebacd:colS,emissive:colS,emissiveIntensity:.35,metalness:.2,roughness:.4}));m.userData.bead=true;world.add(m)}
        continue;
      }
      if (len(sub(wd.to, wd.from)) < 1) {
        // ריתוך בלי קו מגע מחושב (נקודה אחת) — תצוגה בלבד: חרוז לאורך שפת הפלטה (קצה ההצמדה לפלטת-עמידה; היקף לפלטה שטוחה/פלטת קצה)
        const wop=curOps.current.find(o=>o.k==='weld'&&`${res.conn.id}.${o.id}`===wd.id),g=wop&&wop.k==='weld'?res.plates.get(wop.part):undefined;
        if(!g||!g.poly.length)continue;
        const pop=curOps.current.find(o=>o.id===g.id),stand=pop?.k==='plate'&&pop.mode==='stand';
        // 1.150: ריתוך הפלטה אל האלמנט הראשי — הקו בחיבור בין החלקים הקבועים (היקף חתך האלמנט על פני הפלטה), לא בהיקף הפלטה.
        // רק כשחתך הקצה של האלמנט אכן שוכב על אחד מפני הפלטה; אחרת נשארת התצוגה הקודמת (שפת הפלטה)
        if(pop?.k==='plate'&&pop.mode==='flat'&&wop&&wop.k==='weld'&&(wop.to?wop.to==='main':g.target===res.main.id)){
          let ring:Vec3[]=[];try{const sd=memberSolid(res.main);ring=site.end==='start'?sd.startRing:sd.endRing}catch{ring=[]}
          const onFace=ring.length>2&&ring.every(q=>{const d=(q.x-g.center.x)*g.Z.x+(q.y-g.center.y)*g.Z.y+(q.z-g.center.z)*g.Z.z;return Math.abs(Math.abs(d)-g.t/2)<1.5});
          if(onFace){
            const col2=wd.location==='shop'?0x9c50dc:0xe073e0,r2=Math.max(2,wd.a*.8);
            for(let i=0;i<ring.length;i++){
              const a=ring[i]!,b=ring[(i+1)%ring.length]!;
              const m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(a.x,a.y,a.z),new THREE.Vector3(b.x,b.y,b.z)),1,r2,8,false),new THREE.MeshStandardMaterial({color:ink?0x253544:steel?0xaebacd:col2,emissive:col2,emissiveIntensity:.35,metalness:.2,roughness:.4}));
              m.userData.bead=true;world.add(m);
            }
            continue;
          }
        }
        const P=(x:number,y:number,z:number)=>new THREE.Vector3(g.center.x+g.X.x*x+g.Y.x*y+g.Z.x*z,g.center.y+g.X.y*x+g.Y.y*y+g.Z.y*z,g.center.z+g.X.z*x+g.Y.z*y+g.Z.z*z);
        const x0=-g.w/2,col=wd.location==='shop'?0x9c50dc:0xe073e0,r=Math.max(2,wd.a*.8);
        for(let i=0;i<g.poly.length;i++){
          const a=g.poly[i],b=g.poly[(i+1)%g.poly.length];
          if(stand&&!(Math.abs(a[0]-x0)<.5&&Math.abs(b[0]-x0)<.5))continue;
          for(const z of stand?[-g.t/2,g.t/2]:[g.t/2]){
            const m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(P(a[0],a[1],z),P(b[0],b[1],z)),1,r,8,false),new THREE.MeshStandardMaterial({color:ink?0x253544:steel?0xaebacd:col,emissive:col,emissiveIntensity:.35,metalness:.2,roughness:.4}));
            m.userData.bead=true;world.add(m);
          }
        }
        continue;
      }

      const from=new THREE.Vector3().copy(wd.from),to=new THREE.Vector3().copy(wd.to);
      const n=wd.stitch?.n??1, length=from.distanceTo(to);
      const gap=wd.stitch?.gap??0, run=(length-gap*(n-1))/n;
      if(run>0)for(let i=0;i<n;i++){
        const u=i*(gap+run)/length;
        const path=new THREE.LineCurve3(from.clone().lerp(to,u),from.clone().lerp(to,u+run/length));
        world.add(new THREE.Mesh(new THREE.TubeGeometry(path,1,Math.max(1,wd.a*.88),10,false),new THREE.MeshStandardMaterial({color:ink?0x253544:steel?0xaebacd:wd.location==='shop'?0x9c50dc:0xe073e0,metalness:.28,roughness:.37})))
      }
    }
    // קווי המידות מצוירים במסך (שכבת SVG) — לפי המבט
    report(prev=>prev.join()===failed.join()?prev:failed);
    c.dirty = true;
  }, [res, sel, hl, site, others, tags,focusMember,ghost,finish,fine,split,spread,hid]);

  const startResize = (e: React.PointerEvent, hd: string) => {
    e.stopPropagation(); e.preventDefault();
    const c = ctx.current, cv = cvRef.current, sl = cbs.current.sel, g = sl ? cbs.current.res.plates.get(sl) : undefined;
    if (!c || !cv || !g || !sl) return;
    const Wv = cv.clientWidth, Hv = cv.clientHeight;
    const scr = (p: Vec3) => { const m = new THREE.Vector3(p.x, p.y, p.z).project(c.cam); return { x: ((m.x + 1) / 2) * Wv, y: ((1 - m.y) / 2) * Hv }; };
    const axis = hd[0] === 'w' ? g.X : hd[0] === 't' ? g.Z : g.Y, sg = hd[1] === '+' ? 1 : -1, field = hd[0] === 'w' ? 'w' as const : hd[0] === 't' ? 't' as const : 'h' as const, v0 = field === 'w' ? g.w : field === 't' ? g.t : g.h;
    const a = scr(g.center), b = scr(add(g.center, scale(axis, 100)));
    const sx = b.x - a.x, sy = b.y - a.y, L2 = sx * sx + sy * sy;
    if (L2 < 4) return;
    const x0 = e.clientX, y0 = e.clientY; let first = true;
    const mv = (ev: PointerEvent) => {
      const mm = (((ev.clientX - x0) * sx + (ev.clientY - y0) * sy) / L2) * 100 * sg;
      const nv = field === 't' ? Math.max(3, Math.round(v0 + 2 * mm)) : Math.max(20, r5(v0 + 2 * mm));
      cbsResize.current(sl, field, nv, v0, first); first = false;
      const rc = cv.getBoundingClientRect(); setDragLab({ x: ev.clientX - rc.left, y: ev.clientY - rc.top, t: `${field === 'w' ? 'רוחב' : field === 't' ? 'עובי' : 'גובה'} ${v0} → ${nv}` });
    };
    const up = () => { setDragLab(null); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const surfacePick=useRef(picking);surfacePick.current=picking;
  const pick = (x: number, y: number): Hit | null => {
    const c = ctx.current, cv = cvRef.current; if (!c || !cv) return null;
    if(splitRef.current)return null;
    const r = cv.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), c.cam);
    const hs = ray.intersectObjects(c.world.children.filter((o) => (o as THREE.Mesh).isMesh && o.userData.role && (pm5Ref.current?!['bolt','rod'].includes(o.userData.role):surfacePick.current?['main','host','other'].includes(o.userData.role):o.userData.role !== 'other')), false);
    const h = hs[0]; if (!h) return null;
    const n = h.face ? h.face.normal.clone() : new THREE.Vector3(0, 0, 1);
    if (n.dot(ray.ray.direction) > 0) n.negate();
    const role = h.object.userData.role as string;
    return { mid:h.object.userData.mid,role: role === 'rod' || role === 'bolt' ? 'plate' : (role as Hit['role']), op: h.object.userData.op, p: { x: h.point.x, y: h.point.y, z: h.point.z }, n: { x: n.x, y: n.y, z: n.z } };
  };
  viewerPick.current = pick;
  /** לחיצה במצב תפר: בשלב בחירת חלק — החלק שנפגע; בשלב הקווים — הקו הקרוב ביותר (עד 9 פיקסלים) */
  const seamLineAt = (x: number, y: number): number | null => {
    const sm = seamRef.current, c = ctx.current, cv = cvRef.current; if (!sm || !c || !cv) return null;
    const r = cv.getBoundingClientRect(); c.cam.updateMatrixWorld();
    const sc = (p: Vec3) => { const v = new THREE.Vector3(p.x, p.y, p.z).project(c.cam); return { x: ((v.x + 1) / 2) * r.width + r.left, y: ((1 - v.y) / 2) * r.height + r.top }; };
    let best: number | null = null, bd = 9;
    sm.lines.forEach((l, i) => {
      const a = sc(l.a), b = sc(l.b), dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)) : 0;
      const d = Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)); if (d < bd) { bd = d; best = i; }
    });
    return best;
  };
  const seamClick = (x: number, y: number) => {
    const sm = seamRef.current; if (!sm) return;
    if (sm.step === 'lines') { const i = seamLineAt(x, y); if (i !== null) sm.onToggle(i); return; }
    const h = pick(x, y); if (!h) return;
    const { res: rs, site: st } = cbs.current;
    const on = h.role === 'plate' && h.op ? h.op : h.mid === rs.main.id ? 'main' : h.mid === st.host?.id ? 'host' : h.mid ? 'member:' + h.mid : '';
    if (on) sm.onPart(on);
  };
  const seamClickRef = useRef(seamClick); seamClickRef.current = seamClick;
  const pick5At = (x: number, y: number): Picked5 | null => {
    const mode = pm5Ref.current, c = ctx.current, cv = cvRef.current; if (!mode || !c || !cv || splitRef.current) return null;
    const r = cv.getBoundingClientRect(); if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
    const px = x - r.left, py = y - r.top, { res: rs, site: st } = cbs.current;
    const members = [rs.main, ...(st.host ? [st.host] : []), ...othersRef.current];
    if (mode === 'face') {
      const h = pick(x, y); if (!h) return null;
      if (h.role === 'plate' && h.op) { const g = rs.plates.get(h.op), f = g && faceAt(plateFaces(g), h.p, h.n); return f ? { mode, at: h.p, face: f, adjFaces: [] } : null; }
      const m = members.find((q) => q.id === h.mid), f = m && faceAt(memberFaces(m, st.P, h.p), h.p, h.n);
      return f ? { mode, at: h.p, face: f, adjFaces: [] } : null;
    }
    c.cam.updateMatrixWorld();
    const proj: Proj = (p) => { const q = new THREE.Vector3(p.x, p.y, p.z), d = c.cam.position.distanceTo(q); q.project(c.cam); return q.z > 1 ? null : { x: ((q.x + 1) / 2) * r.width, y: ((1 - q.y) / 2) * r.height, depth: d }; };
    const visible = (p: Vec3) => {
      const s = proj(p); if (!s) return false;
      const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((s.x / r.width) * 2 - 1, -(s.y / r.height) * 2 + 1), c.cam);
      const hs = ray.intersectObjects(c.world.children.filter((o) => (o as THREE.Mesh).isMesh && o.userData.role && !['bolt', 'rod'].includes(o.userData.role)), false);
      return !hs[0] || hs[0].distance > s.depth - 4;
    };
    const adjOf = (owner: string, kind: 'plate' | 'member', adj: string[], at: Vec3) => {
      if (kind === 'plate') { const g = rs.plates.get(owner); return g ? plateFaces(g).filter((f) => adj.includes(f.id)) : []; }
      const m = members.find((q) => q.id === owner); return m ? memberFaces(m, st.P, at).filter((f) => f.face && adj.includes(f.face)) : [];
    };
    if (mode === 'edge') {
      for (const { edge: e, t } of rankEdges(cand5Ref.current.edges, proj, px, py)) {
        const q = { x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t, z: e.a.z + (e.b.z - e.a.z) * t };
        if (visible(q)) return { mode, at: q, edge: e, adjFaces: adjOf(e.owner, e.ownerKind, e.adj, q) };
      }
      return null;
    }
    for (const { point: p } of rankPoints(cand5Ref.current.points, proj, px, py)) if (visible(p.p)) return { mode, at: p.p, point: p, adjFaces: adjOf(p.owner, p.ownerKind, p.adj, p.p) };
    return null;
  };
  // נקודת חיבור לבדיקות: מיקום מסך של נקודת עולם ומרכזי הפלטות
  (window as unknown as { __kspStudio?: unknown }).__kspStudio = {
    screenOf: (p: Vec3) => { const c = ctx.current, cv = cvRef.current; if (!c || !cv) return null; c.cam.updateMatrixWorld(); const v = new THREE.Vector3(p.x, p.y, p.z).project(c.cam); const r = cv.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; },
    hl: () => hl,
    beads: () => ctx.current?.world.children.filter(o=>o.userData.bead).length??0,
    beadPts: (id: string) => { const g=cbs.current.res.plates.get(id); if(!g)return []; return (ctx.current?.world.children??[]).filter(o=>o.userData.bead).map(o=>{const geo=(o as THREE.Mesh).geometry;geo.computeBoundingSphere();const c=geo.boundingSphere!.center;return {d:Math.abs((c.x-g.center.x)*g.Z.x+(c.y-g.center.y)*g.Z.y+(c.z-g.center.z)*g.Z.z)-g.t/2}}); },
    shown: () => [...new Set((ctx.current?.world.children??[]).filter(o=>(o as THREE.Mesh).isMesh&&!o.userData.bead).map(o=>String(o.userData.op??o.userData.role)))],
    welds: () => res.conn.welds.map(w=>({id:w.id,a:w.a,from:w.from,to:w.to,loc:w.location,length:w.length,seam:w.seam?.length??0})),
    seam: () => { const sm = seamRef.current, cv = cvRef.current, c = ctx.current; if (!sm || !cv || !c) return null; const r = cv.getBoundingClientRect(); c.cam.updateMatrixWorld(); return { step: sm.step, lines: sm.lines.map((l) => { const m = new THREE.Vector3((l.a.x + l.b.x) / 2, (l.a.y + l.b.y) / 2, (l.a.z + l.b.z) / 2).project(c.cam); return { on: l.on, gap: l.gap, x: ((m.x + 1) / 2) * r.width + r.left, y: ((1 - m.y) / 2) * r.height + r.top }; }) }; },
    plate: (id: string) => res.plates.get(id)?.center ?? null,
    site: () => cbs.current.site.P,
    pick5At: (x: number, y: number) => { const h = pick5At(x, y); return h ? { mode: h.mode, id: (h.face ?? h.edge ?? h.point)?.id, at: h.at } : null; },
    hover5: () => { const h = hov5.current; return h ? { mode: h.mode, id: (h.face ?? h.edge ?? h.point)?.id } : null; },
    cand5: () => ({ edges: cand5Ref.current.edges.map((e) => ({ id: e.id, a: e.a, b: e.b })), points: cand5Ref.current.points.map((q) => ({ id: q.id, p: q.p })) }),
    overlay5: () => ov5.current?.children.length ?? 0,
    hitAt: (x: number, y: number) => { const h = pick(x, y); return h ? { role: h.role, op: h.op ?? null } : null; },
    values: () => cbs.current.res.values,
  };

  // אינטראקציה: סיבוב, בחירה, הנחה, הזזה
  useEffect(() => {
    const cv = cvRef.current!;
    let orbit: { x: number; y: number } | null = null;
    let pan:{x:number;y:number;p:THREE.Vector3}|null=null;
    const contextMenu=(e:MouseEvent)=>e.preventDefault();
    let tint:THREE.Mesh|undefined;
    function highlight(hit:Hit|null){
      const c=ctx.current;if(!c)return;
      if(tint){c.world.remove(tint);tint.geometry.dispose();(tint.material as THREE.Material).dispose();tint=undefined}
      if(!hit||!surfacePick.current)return;
      const source=c.world.children.find(o=>o.userData.mid===hit.mid) as THREE.Mesh|undefined;
      if(!source)return;
      const attr=source.geometry.getAttribute('position');
      const n=new THREE.Vector3().copy(hit.n),o=new THREE.Vector3().copy(hit.p);
      const out:number[]=[],a=new THREE.Vector3();
      for(let i=0;i<attr.count;i+=3){
        const start=out.length;
        for(let j=i;j<i+3;j++){
          a.fromBufferAttribute(attr,j);if(Math.abs(n.dot(a.sub(o)))>.025){out.length=start;break}
          out.push(attr.getX(j),attr.getY(j),attr.getZ(j));
        }
      }
      if(!out.length)return;
      tint=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(out,3)),new THREE.MeshBasicMaterial({color:0x19efce,opacity:.46,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1,side:THREE.DoubleSide}));
      c.world.add(tint);
    }
    let pend: { x: number; y: number; h: Hit | null } | null = null;
    let pend5: { x: number; y: number } | null = null;
    let pendS: { x: number; y: number } | null = null;
    let partDown: { role: 'main' | 'host'; x: number; y: number } | null = null;
    let mv: { op: string; plane: THREE.Plane; base: Vec3; e1: Vec3; e2: Vec3; on: boolean; started?:boolean; sx: number; sy: number } | null = null;
    const down = (e: PointerEvent) => {
      if (suppressClick.current) return;
      cv.setPointerCapture(e.pointerId);
      const { armed: a, sel: s, res: rs } = cbs.current;
      if(e.button===1||e.button===2||e.shiftKey){
        e.preventDefault();const p=new THREE.Vector3().copy(target.current??cbs.current.site.P);
        if(!target.current&&cbs.current.site.cross)p.z+=75;
        pan={x:e.clientX,y:e.clientY,p};cv.style.cursor='grabbing';return
      }
      if(splitRef.current){orbit={x:e.clientX,y:e.clientY};return}
      if(seamRef.current){pendS={x:e.clientX,y:e.clientY};orbit={x:e.clientX,y:e.clientY};return}
      if(pm5Ref.current){pend5={x:e.clientX,y:e.clientY};orbit={x:e.clientX,y:e.clientY};return}
      const h = pick(e.clientX, e.clientY);
      // כלי חמוש: לחיצה (בלי תזוזה) = הנחה; גרירה = סיבוב התצוגה
      if (a) { pend = { x: e.clientX, y: e.clientY, h }; orbit = { x: e.clientX, y: e.clientY }; return; }
      const opId = h?.op && (h.role === 'plate') ? h.op : null;
      if (opId) {
        if (s !== opId) cbs.current.onSelect(opId);
        // הזזה על הפנים שהרכיב יושב עליהן (ברגים — דרך קבוצת החורים שלהם)
        const bo = curOps.current.find((o) => o.id === opId);
        const opRef = findRef(bo?.k === 'bolts' ? bo.holes : opId);
        const mvOp = bo?.k === 'bolts' ? bo.holes : opId;
        if (opRef) { const fr = rs.frame(opRef); if (fr) mv = { op: mvOp, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(fr.n.x, fr.n.y, fr.n.z), new THREE.Vector3(fr.base.x, fr.base.y, fr.base.z)), base: fr.base, e1: fr.e1, e2: fr.e2, on: false, sx: e.clientX, sy: e.clientY }; }
        return;
      }
      if (h && h.role !== 'other') { cbs.current.onSelect(null); if (h.role === 'main' || h.role === 'host') partDown = { role: h.role, x: e.clientX, y: e.clientY }; }
      orbit = { x: e.clientX, y: e.clientY };
    };
    const findRef = (opId: string): DetailRef | null => { const o = curOps.current.find((x) => x.id === opId); return o && 'ref' in o ? o.ref : null; };
    const move = (e: PointerEvent) => {
      const c = ctx.current; if (!c) return;
      if(pan){
        const k=2*c.cam.position.distanceTo(pan.p)*Math.tan(c.cam.fov*Math.PI/360)/Math.max(1,cv.clientHeight);
        const pos=pan.p.clone().addScaledVector(new THREE.Vector3().setFromMatrixColumn(c.cam.matrixWorld,0),(pan.x-e.clientX)*k).addScaledVector(new THREE.Vector3().setFromMatrixColumn(c.cam.matrixWorld,1),(e.clientY-pan.y)*k);
        target.current={x:pos.x,y:pos.y,z:pos.z};c.dirty=true;return
      }
      if (mv) {
        if (!mv.on && Math.hypot(e.clientX - mv.sx, e.clientY - mv.sy) > 4) mv.on = true;
        if (!mv.on) return;
        const r = cv.getBoundingClientRect(); const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), c.cam);
        const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(mv.plane, p)) return;
        const originRay=new THREE.Raycaster();
        originRay.setFromCamera(new THREE.Vector2((mv.sx-r.left)*2/r.width-1,1-(mv.sy-r.top)*2/r.height),c.cam);
        const origin=new THREE.Vector3();
        if(!originRay.ray.intersectPlane(mv.plane,origin))return;
        const q = sub(p,origin);
        let ac = r5(dot(q, mv.e2)); if (Math.abs(ac) < 8) ac = 0;
        const du=r5(dot(q,mv.e1));
        if(!mv.started&&!du&&!ac)return;
        cbs.current.onMove(mv.op,du,ac,!mv.started);mv.started=true;
        return;
      }
      if (pend && Math.hypot(e.clientX - pend.x, e.clientY - pend.y) > 5) pend = null;
      if (pend5 && Math.hypot(e.clientX - pend5.x, e.clientY - pend5.y) > 5) pend5 = null;
      if (pendS && Math.hypot(e.clientX - pendS.x, e.clientY - pendS.y) > 5) pendS = null;
      if (pm5Ref.current && !orbit) { const h = pick5At(e.clientX, e.clientY), a = hov5.current; if ((h?.face ?? h?.edge ?? h?.point)?.id !== (a?.face ?? a?.edge ?? a?.point)?.id) { hov5.current = h; drawOvRef.current(); } }
      if (orbit) { c.orbit.th -= (e.clientX - orbit.x) * 0.006; c.orbit.ph = Math.max(-1.45, Math.min(1.45, c.orbit.ph + (e.clientY - orbit.y) * 0.006)); orbit = { x: e.clientX, y: e.clientY }; c.dirty = true; return; }
      if (cbs.current.armed || dragTool.current?.hover) {
        if(splitRef.current)return;
        const h = pick(e.clientX, e.clientY);highlight(h);
        c.marker.visible = !!h; if (h) c.marker.position.set(h.p.x, h.p.y, h.p.z); c.dirty = true;
      }
    };
    const cancel=()=>{pendS=null;pend5=null;partDown=null;pan=null;cv.style.cursor='';pend=null;orbit=null;mv=null;highlight(null);if(ctx.current){ctx.current.marker.visible=false;ctx.current.dirty=true}};
    const up = (ev: PointerEvent) => { if (pendS && Math.hypot(ev.clientX - pendS.x, ev.clientY - pendS.y) < 5) seamClickRef.current(ev.clientX, ev.clientY); pendS = null; if (pend5 && Math.hypot(ev.clientX - pend5.x, ev.clientY - pend5.y) < 5) onPick5Ref.current?.(pick5At(ev.clientX, ev.clientY)); if (pend?.h) cbs.current.onPlace(pend.h); else if (partDown && Math.hypot(ev.clientX - partDown.x, ev.clientY - partDown.y) < 5) cbs.current.onPart?.(partDown.role, ev.clientX, ev.clientY); cancel(); };
    const wheel = (e: WheelEvent) => { e.preventDefault(); const c = ctx.current; if (!c) return; c.orbit.r = Math.max(250, Math.min(8000, c.orbit.r * (1 + Math.sign(e.deltaY) * 0.1))); c.dirty = true; };
    cv.addEventListener('contextmenu',contextMenu);cv.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);
    cv.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); cv.addEventListener('wheel', wheel, { passive: false });
    return () => {cv.removeEventListener('contextmenu',contextMenu);cv.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel); cv.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); cv.removeEventListener('wheel', wheel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      {(armed||picking)&&<div className="action31" role="status">{picking?'לחצו על פאה ישרה בפרופיל':HINT[armed!.split(':')[0]]} · Esc לביטול</div>}
      <div className="compass31" dir="ltr">
       <svg viewBox="0 0 72 75" aria-label="מבטים לפי צירי העולם">{['M5 20L36 4L67 20 36 36Z','M5 20L36 36V71L5 53Z','M36 36L67 20V53L36 71Z'].map((d,i)=>{
        function orient(){const c=ctx.current;if(c){c.orbit.th=[0,0,Math.PI/2][i];c.orbit.ph=i===0?Math.PI/2-.0001:0;c.dirty=true}}
        return <g role="button" tabIndex={0} key={i} data-testid={'axis31-'+i} onClick={orient} onKeyDown={e=>{if(e.key==='Enter')orient()}}><title>{['מבט על','חזית','צד'][i]}</title><path d={d}/><text x={[36,21,52][i]} y={[24,50,50][i]}>{['Z','−Y','X'][i]}</text></g>
       })}</svg></div>
       <div className="view31">
       {ctxPlate&&<button data-testid="focus31" onClick={()=>{const c=ctx.current,g=res.plates.get(ctxPlate.id);if(!c||!g)return;target.current={...g.center};c.orbit.r=Math.max(250,Math.hypot(g.h,g.w)*2.55/Math.min(1,c.cam.aspect||1));const z=g.Z;const sign=(c.cam.position.x-g.center.x)*z.x+(c.cam.position.y-g.center.y)*z.y+(c.cam.position.z-g.center.z)*z.z<0?-1:1;
       c.orbit.th=Math.atan2(z.x*sign,-z.y*sign);c.orbit.ph=Math.asin(Math.max(-.999999,Math.min(.999999,z.z*sign)));c.dirty=true}}>מיקוד בפלטה</button>}
       <button data-testid="reverse4" onClick={()=>{const c=ctx.current;if(c){c.orbit.th+=Math.PI;c.dirty=true}}}>מבט הפוך</button></div>
       {(lost||faults.length>0)&&<div role="alert" className="fault4">{lost?'תצוגת WebGL אינה זמינה. שמרו את העבודה ובדקו האצת חומרה.':'תצוגה חלקית · '+faults.join(', ')}</div>}
      <div className="k3zoom" dir="ltr">{[0.8,1.25,0].map((z,i)=><button type="button" key={z} aria-label={['הגדלה','הקטנה','מבט התחלתי'][i]} onClick={()=>{const c=ctx.current;if(!c)return;if(z)c.orbit.r=Math.min(8000,Math.max(250,c.orbit.r*z));else {target.current=null;c.orbit={th:Math.atan2(site.w.x,-site.w.y)+(site.cross?-1.01:0.5),ph:.42,r:site.cross?680:1950}};c.dirty=true}}>{['+','−','⌂'][i]}</button>)}</div>
      <canvas ref={cvRef} title="גרירה לסיבוב · גלגלת לזום · לחצן ימני לגרירת המבט" className="studio-cv" data-testid="ds-canvas" data-pm5={pm5 ?? ''} style={pm5 ? { cursor: 'crosshair' } : undefined} />
      <div ref={ovBox} className="ds-ov">
        {dragLab && <div className="ds-draglab" data-testid="ds-draglab" dir="ltr" style={{ left: dragLab.x + 14, top: dragLab.y - 34 }}>{dragLab.t}</div>}
        {ctxPlate && ['w+', 'w-', 'h+', 'h-', 't+'].map((hd) => <span key={hd} className="ds-handle" data-h={hd} data-testid={`ds-handle-${hd}`} style={{ visibility: 'hidden' }} title={`גרירה משנה את ${hd[0] === 'w' ? 'הרוחב w' : hd[0] === 't' ? 'העובי t' : 'הגובה h'} (סימטרי סביב המרכז)`} onPointerDown={(e) => startResize(e, hd)} />)}
        {ctxPlate && <div className="ds-ctx" data-testid="ds-ctx" style={{ visibility: 'hidden' }}>
          <b title={ctxPlate.id}>{ctxPlate.name}</b>
          {(['w', 'h', 't'] as const).map((f) => <label key={f} className="ds-ctx-f"><span>{f}</span><input className="inp mono" value={ctxPlate[f]} data-testid={`ds-ctx-${f}`} aria-label={`${f} של ${ctxPlate.name}`} onChange={(e) => onField(f, e.target.value)} /></label>)}
          <button className="btn small" onClick={onDup} data-testid="ds-ctx-dup" title="פלטה זהה מעליה">שכפל</button>
          <button className="btn small" onClick={onDel} data-testid="ds-ctx-del" title="מחיקת הפלטה">מחק</button>
        </div>}
      </div>
      <div ref={tagBox} className={`dim-tags${pickMode ? ' pick' : ''}`}>
        <svg className="dim-svg" />
        {tags.map((t) => <button key={t.id ?? t.k} data-k={t.k} data-id={t.id ?? t.k} className={`dim-tag${t.n ? ' sticker' : ''}`} style={{ visibility: 'hidden' }} onClick={(e) => onTag(t.k, e.currentTarget.getBoundingClientRect())} data-testid={`tag-${t.k}`} title={t.k}
          onPointerEnter={() => { if (ctx.current) ctx.current.dirty = true; }} onPointerLeave={() => { if (ctx.current) ctx.current.dirty = true; }}>{tagLabel(t.k)} <span className="mono">{t.k}</span></button>)}
      </div>
    </>
  );
}
const curOps: { current: DetailOp[] } = { current: [] };

/** חלונית מידה: נפתחת בלחיצה על תגית מידה בשרטוט — שם קריא, ערך, הסבר, מה היא משפיעה עליו, ועריכה ישירה אם היא משתנה של הפרט */
function TagPop({ at, k, det, res, setDet, onClose, onSel }: { at: { x: number; y: number } | null; k: string; det: CustomDetail; res: DetailResult; setDet: (fn: (d: CustomDetail) => CustomDetail) => void; onClose: () => void; onSel: (id: string) => void }) {
  const vi = det.vars.findIndex((v) => v.name === k);
  const v = vi >= 0 ? det.vars[vi] : undefined;
  const help = VAR_HELP.find(([n]) => n === k)?.[1] ?? noteOf(k, det);
  const fm = /^([A-Za-z]\w*)\.(w|h|t)$/.exec(k);
  const fop = fm ? det.ops.find((o) => o.id === fm[1] && (o.k === 'plate' || o.k === 'endplate')) : undefined;
  const used = [...new Set([...(fop ? [fop.id] : []), ...opsUsing(det, k)])];
  return (
    <div className="tag-pop" data-testid="ds-tagpop" role="dialog" aria-label="פרטי מידה" style={at ? { insetInlineEnd: 'auto', left: Math.max(8, at.x - 135), top: at.y } : undefined}>
      <div className="tp-h"><b>{varLabel(k, det)}</b><button className="icon-btn" onClick={onClose} aria-label="סגירה" data-testid="ds-tagpop-x"><Icon name="x" /></button></div>
      <div className="tp-val mono">{k} = {fmt(res.values[k])}</div>
      {help && <div className="tp-help">{help}</div>}
      {fop && fm ? <label className="ef"><span className="ef-l">ערך / נוסחה</span><input className="inp mono" data-testid="ds-tagpop-expr" value={String((fop as unknown as Record<string, string>)[fm[2]!])} onChange={(e) => { const x = e.target.value; setDet((d) => ({ ...d, ops: d.ops.map((o) => (o.id === fop.id ? ({ ...o, [fm[2]!]: x } as DetailOp) : o)) })); }} /></label>
        : v ? <label className="ef"><span className="ef-l">נוסחה</span><input className="inp mono" value={v.expr} data-testid="ds-tagpop-expr" onChange={(e) => { const x = e.target.value; setDet((d) => { d.vars[vi].expr = x; return d; }); }} /></label>
        : <div className="tp-help">{k.includes('.') ? 'תוצאה של פעולה בפרט — משתנה דרך שדות הפעולה.' : 'מידה של האלמנט או המארח במודל — לא משתנה כאן.'}</div>}
      <div className="tp-used">{used.length ? <>משפיע על: {used.map((id) => <button key={id} className="btn small" onClick={() => onSel(id)}>{id}</button>)}</> : 'אף פעולה בפרט לא משתמשת בה כרגע.'}</div>
    </div>
  );
}

/** גלריית פרטים מוכנים: תמונה אמיתית של הפרט על הקצה הנוכחי (נבנית בהדרגה, נשמרת במטמון) */
const thumbCache = new Map<string, string | null>();
function PresetGallery({ presets, site, base, siteKey: sk, onPick }: { presets: CustomDetail[]; site: Site; base: { members: Member[] }; siteKey: string; onPick: (p: CustomDetail) => void }) {
  const [, force] = useState(0);
  const ids = presets.map((p) => p.id).join();
  const kOf = (p: CustomDetail) => `${sk}|${p.id}|${site.main.profile}|${site.host?.profile ?? ''}|${Math.round(site.ang)}`;
  useEffect(() => {
    let dead = false, i = 0;
    const next = () => {
      if (dead) return;
      const p = presets[i++]; if (!p) return;
      const k = kOf(p);
      if (!thumbCache.has(k)) {
        let url: string | null = null;
        try {
          const r = buildDetail(site, p);
          const byId = new Map<string, Member>();
          for (const m of [...base.members, r.main, ...r.members]) byId.set(m.id, m);
          url = connShot(r.conn, byId, site.P);
        } catch { url = null; }
        thumbCache.set(k, url); force((x) => x + 1);
      }
      setTimeout(next, 25);
    };
    const t = setTimeout(next, 60);
    return () => { dead = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sk, ids]);
  return (
    <div className="pg" data-testid="ds-gallery">
      {presets.map((p) => {
        const img = thumbCache.get(kOf(p));
        return (
          <button key={p.id} className="pg-card" title={p.note} data-testid={`ds-preset-${p.id}`} onClick={() => onPick(p)}>
            <span className="pg-img">{img ? <img src={img} alt="" /> : <span className="pg-ph">{img === null ? '—' : '…'}</span>}</span>
            <span className="pg-name">{p.name}</span>
            {!!p.params?.length && <small className="sl-badge" title={`פרמטרי: ${p.params.length} מידות מופיעות באשף`}>⚙ פרמטרי</small>}
          </button>
        );
      })}
    </div>
  );
}
