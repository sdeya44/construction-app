/**
 * הקובץ היחיד בסטודיו-core שמייבא מהמנוע של התוכנה. כל השאר מדבר JSON.
 * מימוש `StudioApi` מעל מנוע הגיאומטריה הקיים, עם מפגשים לדוגמה (fixtures) ואחסון בזיכרון/מוזרק.
 */
import { synthesizeFinPlate, lintConnector } from './synth';
import { defaultBuilding, newProject } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { defaultKneeBraces } from '../src/geometry/knee';
import { buildDetail, detailPresets, findSite, presetFits, type Site, type DetailResult } from '../src/geometry/detail';
import { connQuantities } from '../src/geometry/connQuantities';
import { checkConn } from '../src/geometry/connCheck';
import { buildHandoff } from './handoff';
import { builtinRow } from '../src/profiles/library';
import { connSheetSvg } from '../src/geometry/connSheet';
import { v3, add, scale, len, sub } from '../src/core/vec';
import { localFrame } from '../src/geometry/frame';
import { memberSolid } from '../src/geometry/solid';
import { clash, aabb } from '../src/geometry/clash';
import { weldStitch } from '../src/connector/appBridge';
import { pickOf, seamFrame, defaultSeam, PICK_TOL, type SeamLine } from '../src/geometry/weldSeam';
import { decide } from './application';
import { crossings } from './layers';
import type { IssueDTO, Vec3, SeamPairDTO, BodyDTO, BoltDTO, HoleDTO } from './contract';
import type { Member } from '../src/model/types';
import { bindInputs } from './inputs';
import { nearby, structural } from '../src/geometry/studioFaces';
import { tryProfile } from '../src/profiles/library';
import type { BuildDTO, CheckDTO, ConnectorDoc, ConnectorSummary, JointDTO, Loads, ReviewDTO, StudioApi } from './contract';

export interface Storage { get(k: string): string | null; set(k: string, v: string): void }
export const memoryStorage = (): Storage => { const m = new Map<string, string>(); return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) }; };

const round = (n: number) => Math.round(n * 100) / 100;
/** Site.ang is already in degrees. Never substitute the solver's clamped ang variable. */
export function jointAngleDegrees(site:Pick<Site,'ang'>) {
  if (!Number.isFinite(site.ang) || site.ang < 0 || site.ang > 90)
    throw Error('זווית המפגש מחוץ לטווח')
  return site.ang
}
const catOf = (d: ConnectorDoc): ConnectorSummary['category'] => { const c = (d as unknown as { category?: string }).category; return c === 'beam' || c === 'cleat' || c === 'base' || c === 'plate' ? c : 'other'; };

/** מפגשים לדוגמה: אלכסון–עמוד, קורה–אגף עמוד, פטה–קורת גג, בסיס עמוד */
function buildScenario() {
  const b = defaultBuilding(); b.columnProfile = 'HEA200'; b.kneeBraces = { ...defaultKneeBraces(), enabled: true, profile: 'RHS80x80x4', angle: 45 };
  const d = generate(newProject('studio-core', b));
  const col = d.members.find((m) => m.kind === 'column' && m.start.x < 1)!;
  const beam: Member = { id: 'T.BEAM', kind: 'beam', label: 'קורת בדיקה', start: v3(2500, col.start.y, 3000), end: v3(col.start.x, col.start.y, 3000), profile: 'IPE200', material: 'S235', rollDeg: 0, mirror: false, anchor: 'center', refUp: v3(0, 0, 1), source: 'manual', manualPlacement: true };
  const members = [...d.members, beam];
  const kb = members.find((m) => m.id.startsWith('KB.'))!, pur = members.find((m) => m.purlin)!, fr = b.frames[1]!.id;
  const raw: [string, string, Site | null][] = [
    ['J1', 'אלכסון ↔ עמוד', findSite(members, kb, 'start')],
    ['J2', 'קורה ↔ אגף עמוד', findSite(members, beam, 'end')],
    ['J3', 'פטה ↔ קורת גג', findSite(members, pur, `x:${fr}`)],
    ['J4', 'בסיס עמוד', findSite(members, col, 'start')],
  ];
  return { members, sites: new Map(raw.filter((r) => r[2]).map((r) => [r[0], { label: r[1], site: r[2]! }])) };
}

type Op = ConnectorDoc['ops'][number]
type WeldOp = Extract<Op,{k:'weld'}>
const membersOf = (r:DetailResult) => [r.main,...(r.site.host ? [r.site.host] : []),...r.members]
function weldTarget(r:DetailResult, op:WeldOp) {
  const target = op.to ?? (op.part === 'main' ? 'host' : r.plates.get(op.part)?.target ?? '')
  if (target === r.main.id) return 'main'
  if (target === r.site.host?.id) return 'host'
  return [...r.plates.values()].find(g=>g.memberId===target)?.id ?? target
}
const slotPart = (doc:ConnectorDoc, part:string) => doc.ops.some(o => o.k === 'slot' && o.for === part)
const lineLength = (l:{a:Vec3;b:Vec3}) => len(sub(l.a,l.b))
const sameLine = (a:{a:Vec3;b:Vec3}, b:{a:Vec3;b:Vec3}) =>
  (len(sub(a.a,b.a)) < 1e-5 && len(sub(a.b,b.b)) < 1e-5) ||
  (len(sub(a.a,b.b)) < 1e-5 && len(sub(a.b,b.a)) < 1e-5)

function optionsFor(r:DetailResult, doc:ConnectorDoc, part:string, to:string): SeamPairDTO {
  const { P,u,a } = r.site
  const frame = seamFrame(P,u,a)
  const memberIds: [string,string] = [r.seamMember(part),r.seamMember(to)]
  const available = !!(r.seamBody(part) && r.seamBody(to))
  const lines = available ? r.seamLines(part,to) : []
  const boltedPair = r.plates.has(part) && r.plates.has(to) &&
    r.conn.bolts.some(b=>memberIds.every(id=>b.holesIn.includes(id)))
  const suggested = boltedPair ? [] : defaultSeam(lines.filter(l=>l.gap === 0))
  const current = r.conn.welds.filter(w=>memberIds.every(id=>w.between.includes(id)))
  const slots:SeamLine[] = []
  // The engine creates four longitudinal slot seams outside seamLines().
  // Probe its automatic weld even when no weld operation exists yet.
  if (available && to === 'main' && slotPart(doc,part) && !suggested.length) {
    const id = '__slot_probe__'
    const probe = buildDetail(r.site,{...doc,ops:[...doc.ops.filter(o=>o.k !== 'weld'),
      {id,k:'weld',part,to,a:'4',site:false}]})
    const seam = probe.conn.welds.find(w=>w.id === probe.conn.id+'.'+id)?.seam
    if (seam?.length === 4) for (const l of seam) {
      const line:SeamLine = {...l,length:lineLength(l),side:'A'}
      slots.push(line)
      lines.push(line)
      suggested.push(line)
    }
  }
  const candidates:SeamPairDTO['candidates'] = lines.map(l=>({
    ...l,pick:pickOf(frame,l),suggested:suggested.includes(l),
    selected:current.some(w=>w.seam?.some(s=>sameLine(l,s))),
    kind:slots.includes(l) ? 'slot' : l.gap > 0 ? 'gap' : 'contact'
  }))
  const matches:SeamPairDTO['matches'] = []
  for (const op of doc.ops) {
    if (op.k !== 'weld' || !op.seam || op.part !== part || weldTarget(r,op) !== to) continue
    const used = new Map<number,number>()
    for (const [index,pick] of op.seam.picks.entries()) {
      const ranked = candidates.map(({pick:p},i)=>({i,
        distance:Math.hypot(...p.m.map((v,k)=>v-pick.m[k])),
        parallel:Math.abs(p.d.reduce((s,v,k)=>s+v*pick.d[k],0))
      })).filter(x=>x.distance < PICK_TOL && x.parallel > .95).sort((x,y)=>x.distance-y.distance)
      const first = ranked[0]
      let state:SeamPairDTO['matches'][number]['state'] = first ? 'unique' : 'missing'
      if (first && ranked[1] && ranked[1].distance-first.distance < .01) state='ambiguous'
      if (first && used.has(first.i)) {
        const previous = matches[used.get(first.i)!]
        previous.state='ambiguous'
        previous.candidate=null
        state='ambiguous'
      }
      if (first) used.set(first.i,matches.length)
      matches.push({operationId:op.id,index,state,candidate:state === 'unique' ? first.i : null})
    }
  }
  return {part,to,memberIds,available,candidates,matches}
}

function resolveDetail(site:Site, doc0:ConnectorDoc, others:Member[]=[]) {
  const { doc, errors: inputErrors } = bindInputs(doc0)
  // `others` משמש את המנוע גם לבדיקת התנגשויות — מעבירים רק אלמנטים שקושרו במפורש לקלט
  const bound = new Set(Object.values(doc0.bindings ?? {}))
  const isSlot = (o:WeldOp) => slotPart(doc,o.part) && (!o.to || o.to === 'main')
  const manual = doc.ops.filter((o):o is WeldOp=>o.k==='weld' && !!o.seam)
  const slotOps = new Set(manual.filter(isSlot))
  const r = buildDetail(site,slotOps.size ? {...doc,ops:doc.ops.map(o=>
    o.k==='weld' && slotOps.has(o) ? {...o,seam:undefined} : o)} : doc,{others:others.filter(m=>bound.has(m.id))})
  Object.assign(r.errors,inputErrors)
  for (const op of manual) {
    const pair = optionsFor(r,doc,op.part,weldTarget(r,op))
    const matches = pair.matches.filter(m=>m.operationId===op.id)
    const weld = r.conn.welds.find(w=>w.id===r.conn.id+'.'+op.id)
    if (!matches.length || matches.some(m=>m.state!=='unique') || !weld) {
      r.errors[op.id]='בחירת התפר חסרה או עמומה. יש לבחור מחדש'
      r.conn.welds = r.conn.welds.filter(w=>w!==weld)
      continue
    }
    if (!slotOps.has(op)) continue
    const lines = matches.map(m=>pair.candidates[m.candidate!])
    const raw = lines.reduce((s,l)=>s+l.length,0)
    weld.length=op.exact ? raw : Math.round(raw)
    weld.seam=lines.map(({a,b,gap})=>({a,b,gap}))
    weld.from=lines[0].a
    weld.to=lines[0].b
    delete weld.stitch
    if (op.stitch?.len) {
      const size = Number(r.values[op.id+'.stitchLen'])
      const st = weldStitch(weld.length,size,Number(r.values[op.id+'.stitchGap']))
      if (st && !st.continuous) {
        weld.stitch={n:st.n,len:size,gap:st.gap,of:weld.length}
        weld.length=Math.round(st.effective)
      }
    }
    if (lines.some(l=>l.gap>weld.a))
      r.issues.push({code:'CD_SEAM_GAP',severity:'warning',elementId:weld.id,message:'מרווח התפר גדול מגרון הריתוך'})
  }
  return r
}

const hardwareRoles = {H:'head',S:'shank',N:'nut',W:'washer'} as const
function boltOperation(r:DetailResult,doc:ConnectorDoc,id:string) {
  const group = id.slice(r.conn.id.length+1,id.lastIndexOf('.'))
  return doc.ops.find((o):o is Extract<Op,{k:'bolts'}>=>o.k==='bolts' && o.id===group)
}
function bodyOf(r:DetailResult,doc:ConnectorDoc,m:Member):BodyDTO {
  const g = [...r.plates.values()].find(p=>p.memberId===m.id)
  const bolt = r.conn.bolts.find(b=>m.id.startsWith(b.id+'.'))
  const slots = (r.conn.slots ?? []).filter(s=>s.memberId===m.id)
  const triangles = Array.from(memberSolid(m,slots).tris)
  const {ex,u,v} = localFrame(m)
  return {memberId:m.id,profile:m.profile,triangles,displayClipped:false,slots,
    slotGeometry:!slots.length ? 'none' : slots.length === 1 &&
      memberSolid(m,[]).tris.length!==triangles.length ? 'applied' : 'unchecked',
    frame:{origin:m.start,ex,u,v},holeIds:[],
    role:m===r.main?'main':m===r.site.host?'host':g?'plate':bolt?'hardware':'other',
    ...(g ? {operationId:g.id} : bolt ? {boltId:bolt.id,operationId:boltOperation(r,doc,bolt.id)?.id} : {})}
}

function detailing(r:DetailResult,doc:ConnectorDoc,full=false) {
  const members = membersOf(r)
  const bodies = members.filter(m=>full || m.kind!=='bolt').map(m=>bodyOf(r,doc,m))
  const plates = [...r.plates.values()]
  const byId = new Map(members.map(m=>[m.id,m]))
  const opsFor = (id:string) => {
    const g = plates.find(p=>p.memberId===id)
    const bolt = r.conn.bolts.find(b=>id===b.id || id.startsWith(b.id+'.'))
    return g?.id ?? (bolt ? boltOperation(r,doc,bolt.id)?.id : undefined)
  }
  const issues:IssueDTO[] = r.issues.map(i=>{
    const memberIds = [...new Set([...(i.relatedIds ?? []),...(i.elementId && byId.has(i.elementId)?[i.elementId]:[])])]
    const operationIds = [...new Set(memberIds.map(opsFor).filter((v):v is string=>!!v))]
    if (i.studioFix?.op && !operationIds.includes(i.studioFix.op)) operationIds.push(i.studioFix.op)
    const issue:IssueDTO = {code:i.code,message:i.message,severity:i.severity,memberIds,operationIds,...(i.constraintId?{constraintId:i.constraintId}:{})}
    const x = byId.get(memberIds[0]), y = byId.get(memberIds[1])
    if (i.at && i.code!=='CLASH') issue.focus = v3(i.at.x,i.at.y,i.at.z)
    if (i.code==='CLASH' && x && y) {
      issue.stage='beforeSlots'
      const hit = clash(x,y)
      if (hit) issue.depth=hit.depth
      const a = aabb(x), b = aabb(y)
      const center = (k:keyof Vec3) => (Math.max(a.min[k],b.min[k])+Math.min(a.max[k],b.max[k]))/2
      issue.focus = v3(center('x'),center('y'),center('z'))
    }
    return issue
  })
  const holes:HoleDTO[] = (r.conn.holes ?? []).map(h=>({id:h.id,memberId:h.memberId,
    center:h.p,axis:h.axis,diameter:h.d,source:'independent',...(h.slot ? {slotLength:h.slot} : {})}))
  // The engine emits one CD_BOLT per non-anchor single-part bolt, in build order.
  const singles=issues.filter(i=>i.code==='CD_BOLT')
  const bolts:BoltDTO[] = r.conn.bolts.map(b=>{
    const op = boltOperation(r,doc,b.id)
    const hardware:BoltDTO['hardware'] = []
    for (const suffix of Object.keys(hardwareRoles) as (keyof typeof hardwareRoles)[]) {
      const memberId=b.id+'.'+suffix
      if (byId.has(memberId)) hardware.push({memberId,role:hardwareRoles[suffix]})
    }
    const intended = [...b.holesIn]
    const unknown:string[] = []
    const spans = bodies.filter(m=>m.role!=='hardware').flatMap(body=>{
      const hits=crossings(body,b.p,b.axis,b.length)
      if (!hits || body.slotGeometry==='unchecked') unknown.push(body.memberId)
      return hits ?? []
    }).sort((a,b)=>a.lo-b.lo)
    const outsideGrip:string[]=[]
    const seen=new Set<string>()
    const layers=spans.map(({lo,hi,layer})=>{
      if (intended.includes(layer.memberId) && !seen.has(layer.memberId) && lo>=-.05) {
        seen.add(layer.memberId)
        layer.holeId = b.id+'/hole/'+layer.memberId
        holes.push({id:layer.holeId,memberId:layer.memberId,center:scale(add(layer.entry,layer.exit),.5),
          axis:b.axis,diameter:b.hole,source:'bolt',boltId:b.id,operationId:op?.holes})
        // The engine rounds grip to a whole millimetre. Anchor origins include thread lead.
        if (hi>b.length+.01 || (!op?.anchor && hi>b.grip+.51)) outsideGrip.push(layer.memberId)
        layer.clamped = intended.length>1 && !op?.anchor && !outsideGrip.includes(layer.memberId)
          && !unknown.includes(layer.memberId)
      }
      return layer
    })
    const missing=intended.filter(id=>!layers.some(l=>l.memberId===id && l.holeId))
    const unexpected=[...new Set(layers.filter(l=>!l.holeId).map(l=>l.memberId))]
    if (layers.filter(l=>l.clamped).length<2) for (const layer of layers) layer.clamped=false
    const clamped=layers.filter(l=>l.clamped).map(l=>l.memberId)
    const operationIds=op?[op.id,op.holes]:[]
    if (intended.length<2 && !op?.anchor) {
      const warning=singles.shift()
      if (warning) Object.assign(warning,{memberIds:[b.id,...intended],operationIds,focus:b.p})
    }
    const report=(code:string,message:string,ids:string[])=>issues.push({
      code,message,severity:'warning',memberIds:[b.id,...ids],operationIds,focus:b.p})
    if (missing.length) report('LAYER_MISSING','לא אותרה שכבת קידוח לאורך הבורג',missing)
    if (outsideGrip.length) report('LAYER_GRIP','שכבה חורגת מטווח האחיזה של הבורג',outsideGrip)
    if (unexpected.length) report('LAYER_EXTRA','ציר הבורג חוצה חומר ללא חור משויך',unexpected)
    if (unknown.length) report('LAYER_UNKNOWN','לא ניתן לאמת את כל חציות הציר של בורג '+b.id,unknown)
    return {id:b.id,d:b.d,holeD:b.hole,grade:b.grade,length:b.length,location:b.location,
      head:b.p,axis:b.axis,grip:b.grip,operationId:op?.id ?? '',holeGroupId:op?.holes ?? '',
      anchor:!!op?.anchor,hardware,intended,layers,clamped,unexpected,missing,outsideGrip,unchecked:unknown,access:'unchecked'}
  })
  for (const body of bodies) body.holeIds=holes.filter(h=>h.memberId===body.memberId).map(h=>h.id)
  return {issues,holes,bolts,bodies}
}

export function createEngineStudio(storage: Storage = memoryStorage()): StudioApi {
  const { sites, members: scenarioMembers } = buildScenario();
  const lib = detailPresets();
  const override = (id: string): ConnectorDoc | null => { const o = storage.get('override:' + id); return o ? JSON.parse(o) : null; };
  const hiddenIds = (): string[] => JSON.parse(storage.get('hidden-ids') || '[]');
  const userIds = (): string[] => JSON.parse(storage.get('user-ids') ?? '[]');
  const getUser = (id: string): ConnectorDoc | null => { const s = storage.get('user:' + id); return s ? JSON.parse(s) : null; };
  const applied = (jid: string): ConnectorDoc | null => { const s = storage.get('applied:' + jid); return s ? JSON.parse(s) : null; };
  const site = (jid: string) => { const s = sites.get(jid); if (!s) throw new Error('מפגש לא קיים: ' + jid); return s.site; };
  const run = (jid: string, doc: ConnectorDoc): DetailResult => resolveDetail(site(jid),doc,scenarioMembers);
  const statusOf = (jid: string): JointDTO['status'] => {
    try {
      const a = applied(jid)
      if (!a) return 'none'
      const state = build(jid,a).application.state
      return state==='blocked'?'error':state==='confirm'?'warning':'has'
    } catch { return 'error' }
  };

  const calculate = (jid:string,doc:ConnectorDoc): BuildDTO => {
    const r = run(jid,doc)
    const {issues,holes,bolts} = detailing(r,doc)
    const values = Object.fromEntries(Object.entries(r.values).filter(([,v])=>typeof v==='number')) as Record<string,number>
    const application = decide(jid,doc,values,r.errors,issues,presetFits(doc,r.site))
    const q = connQuantities(r, (id) => id);
    return {
      ok: Object.keys(r.errors).length === 0, errors: { ...r.errors },
      issues, constraints:r.constraints, values, application, holes, bolts, plateMassBasis:'contourBeforeDrilling',
      members: r.members.map((m) => ({ id: m.id, label: m.label, profile: m.profile, start: m.start, end: m.end })),
      plates: [...r.plates.values()].map((g) => ({ id: g.id, memberId:g.memberId, name: g.id, center: g.center, X: g.X, Y: g.Y, Z: g.Z, t: round(g.t), w: round(g.w), h: round(g.h), poly: g.poly })),
      welds: r.conn.welds.map((w) => ({ id: w.id, a: w.a, length: w.length, location: w.location, between: w.between, lines: (w.seam ?? []).map((l) => ({ a: l.a, b: l.b, gap: l.gap })) })),
      quantities: { boltCount: q.boltCount, plateKg: q.plateKg, weldLen: q.weldLen, bolts: q.bolts, plates: q.plates.map((p) => ({ id: p.id, name: p.name, w: p.w, h: p.h, t: p.t, kg: p.kg })), welds: q.welds },
    };
  };

  const build = (jid:string,doc:ConnectorDoc):BuildDTO => {
    site(jid)
    try { return structuredClone(calculate(jid,doc)) }
    catch (error) {
      const errors={build:error instanceof Error ? error.message : 'בניית הגאומטריה נכשלה'}
      return {ok:false,errors,application:decide(jid,doc,{},errors,[],true),
        members:[],holes:[],bolts:[],welds:[],plates:[],issues:[],constraints:[],values:{},
        plateMassBasis:'contourBeforeDrilling',
        quantities:{boltCount:0,plateKg:0,weldLen:0,plates:[],bolts:[],welds:[]}}
    }
  }
  const reviewOf = (jid:string,doc:ConnectorDoc):ReviewDTO => {
    const {application,issues}=build(jid,doc)
    const warnings=issues.filter(i=>i.severity==='warning').map(({code,message})=>({code,message}))
    return { blocked:application.state==='blocked',warnings,
      token:application.warningKey ?? JSON.stringify([jid,doc,issues,application]) }
  }
  const assertApplicable = (jid:string,doc:ConnectorDoc,key?:string) => {
    const review=reviewOf(jid,doc)
    if (review.blocked) throw Error('ההחלה נחסמה עקב שגיאות')
    if (review.warnings.length && key!==review.token)
      throw Error('נדרש אישור אזהרות עדכני')
  }
  return {
    listJoints: () => [...sites].map(([id, { label, site: s }]) => ({
      id, label, end: s.end, angleDeg: jointAngleDegrees(s),
      main: { id: s.main.id, profile: s.main.profile, label: s.main.label },
      host: s.host ? { id: s.host.id, profile: s.host.profile, label: s.host.label } : null,
      status: statusOf(id), connectorId: applied(id)?.id,
    })),
    listConnectors: (jid) => {
      const s = site(jid);
      const one = (d: ConnectorDoc, source: 'library' | 'user'): ConnectorSummary => ({ id: d.id, name: d.name, note: d.note, category: catOf(d), source, fits: presetFits(d, s) });
      return [...lib.filter((d) => !hiddenIds().includes(d.id)).map((d) => ({ ...one(override(d.id) ?? d, 'library'), modified: !!override(d.id) })), ...userIds().map(getUser).filter((d): d is ConnectorDoc => !!d).map((d) => one(d, 'user'))];
    },
    getConnector: (id) => { const l = lib.find((d) => d.id === id); return l ? structuredClone(override(id) ?? l) : getUser(id); },
    resetConnector: (id) => { if (!lib.some((d) => d.id === id)) throw new Error('רק מחבר ספרייה ניתן לשחזור'); storage.set('override:' + id, ''); },
    getApplied: (jid) => applied(jid),
    listCandidates: (jid, role, doc) => {
      const s = site(jid), inp = (doc.inputs ?? []).find(i => i.role === role)
      if (!inp) throw Error('תפקיד קלט לא מוצהר: ' + role)
      return scenarioMembers.filter(m => m.id !== s.main.id && m.id !== s.host?.id && structural(m) && nearby(m, s.P)
        && (!inp.family?.length || inp.family.includes(tryProfile(m.profile)?.family ?? '')))
        .map(m => ({ id: m.id, label: m.label, profile: m.profile, start: m.start, end: m.end }))
    },
    build, assertApplicable, review:reviewOf,
    bodies: (jid,doc) => structuredClone(detailing(run(jid,doc),doc,true).bodies),
    seamOptions: (jid,doc,part) => {
      const r=run(jid,doc)
      const refs=['main',...(r.site.host?['host']:[]),...r.plates.keys()]
      if (!refs.includes(part)) throw Error('חלק לא קיים במפגש')
      return structuredClone(refs.filter(to=>to!==part).map(to=>optionsFor(r,doc,part,to)))
    },
    handoff: (jid, doc, input) => {
      const e = sites.get(jid); if (!e) throw new Error('מפגש לא נמצא: ' + jid);
      const s = e.site, joint: JointDTO = { id: jid, label: e.label, end: s.end, angleDeg: jointAngleDegrees(s), main: { id: s.main.id, profile: s.main.profile, label: s.main.label }, host: s.host ? { id: s.host.id, profile: s.host.profile, label: s.host.label } : null, status: statusOf(jid), connectorId: applied(jid)?.id };
      const prof = (n?: string) => { const r = n ? builtinRow(n) as any : null; return r && r.tw && r.tf ? r : null; };
      const ph = prof(joint.host ? joint.host.profile : joint.main.profile), pm = prof(joint.main.profile);
      const r = buildHandoff(joint, doc, build(jid, doc), input, undefined, { host: ph ? { h: ph.h, b: ph.b, tw: ph.tw, tf: ph.tf, r: ph.r, A: ph.A, Wel: ph.Wy } : null, main: pm ? { h: pm.h, tf: pm.tf, Wel: pm.Wy } : null }); return { markdown: r.markdown, blockers: r.blockers, ready: r.ready, maxUtil: r.capacity.maxUtil };
    },
    check: (jid, doc, loads: Loads): CheckDTO => { const c = checkConn(doc, run(jid, doc), loads); return { rows: c.rows.map((r) => ({ id: r.id, label: r.label, demand: r.demand, capacity: r.capacity, util: r.util })), maxUtil: c.maxUtil, ok: c.ok, warnings: c.warnings, verified: c.verified }; },
    sheetSvg: (jid, doc) => connSheetSvg(doc, run(jid, doc), { title: doc.name }),
    apply: (jid, doc, key) => { assertApplicable(jid,doc,key); storage.set('applied:' + jid, JSON.stringify(doc)); },
    clear: (jid) => { site(jid); storage.set('applied:' + jid, ''); },
    duplicate: (id, newName) => {
      const src = (lib.some((d) => d.id === id) ? override(id) ?? lib.find((d) => d.id === id) : getUser(id)); if (!src) throw new Error('מחבר לא קיים: ' + id);
      if (!newName.trim()) throw new Error('שם חדש חובה');
      const nid = 'user-' + (userIds().length + 1) + '-' + Date.now().toString(36);
      const copy = { ...structuredClone(src), id: nid, name: newName.trim() };
      storage.set('user:' + nid, JSON.stringify(copy)); storage.set('user-ids', JSON.stringify([...userIds(), nid])); return nid;
    },
    deleteConnector: (id) => {
      const isLib = lib.some((d) => d.id === id);
      if (!isLib && !userIds().includes(id)) throw new Error('מחבר לא קיים: ' + id);
      for (const j of sites.keys()) if (applied(j)?.id === id) throw new Error('המחבר מוחל על מפגש — הסר אותו מהמפגש לפני המחיקה');
      if (isLib) { storage.set('hidden-ids', JSON.stringify([...new Set([...hiddenIds(), id])])); return 'hidden'; }
      storage.set('user:' + id, ''); storage.set('user-ids', JSON.stringify(userIds().filter((x) => x !== id))); return 'deleted';
    },
    hiddenCount: () => hiddenIds().length,
    restoreHidden: () => storage.set('hidden-ids', '[]'),
    synthesize: (spec) => synthesizeFinPlate(spec),
    lint: (doc) => lintConnector(doc),
    saveConnector: (doc) => {
      if (lib.some((d) => d.id === doc.id)) { storage.set('override:' + doc.id, JSON.stringify(doc)); return; }
      storage.set('user:' + doc.id, JSON.stringify(doc)); if (!userIds().includes(doc.id)) storage.set('user-ids', JSON.stringify([...userIds(), doc.id]));
    },
  };
}
