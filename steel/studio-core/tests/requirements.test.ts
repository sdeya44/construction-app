import { describe, expect, it } from 'vitest'
import { createEngineStudio, memoryStorage, jointAngleDegrees } from '../engine-adapter'
import { decide } from '../application'
import type { ConnectorDoc, SeamPickDTO } from '../contract'

const plate = 'preset-plate-plate'
function select(doc:ConnectorDoc, id:string, picks:SeamPickDTO[]) {
  const op = doc.ops.find(o=>o.id===id)
  if (op?.k!=='weld') throw Error(id)
  op.seam={picks}
}

describe('Stage 2b',()=>{
  it('reports degrees and no phantom host',()=>{
    const api=createEngineStudio()
    const joints=api.listJoints()
    expect(jointAngleDegrees({ang:.004})).toBe(.004)
    expect(()=>jointAngleDegrees({ang:2578.31})).toThrow()
    expect(joints.map(j=>Math.round(j.angleDeg))).toEqual([45,90,90,90])
    expect(joints[2].end).toMatch(/^x:/)
    expect(joints[3].host).toBeNull()
    expect(api.bodies('J4',api.getConnector('lib-base-plate')!).some(b=>b.role==='host')).toBe(false)
    const mid=api.bodies('J3',api.getConnector('preset-cleat-plate')!)
    expect(mid.find(m=>m.role==='main')?.memberId).toBe(joints[2].main.id)
    expect(mid.find(m=>m.role==='host')?.memberId).toBe(joints[2].host?.id)
  })
  it('blocks real clashes before writing and retains previously saved invalid details',()=>{
    const storage=memoryStorage(),api=createEngineStudio(storage)
    const bad=api.getConnector('preset-fin')!
    const original=api.getConnector('preset-flange')!
    api.apply('J2',original)
    const r=api.build('J2',bad)
    expect(r.ok).toBe(true)
    const collisions=r.issues.filter(i=>i.code==='CLASH')
    expect(collisions).toHaveLength(7)
    expect(r.bolts.every(b=>b.intended.length===1 && !b.clamped.length && b.unchecked.includes('T.BEAM'))).toBe(true)
    expect(r.issues.filter(i=>i.code==='CD_BOLT').map(i=>i.memberIds[0])).toEqual(r.bolts.map(b=>b.id))
    expect(collisions.every(c=>c.depth!>0 && c.memberIds.length===2 && c.focus && c.operationIds.length && c.stage==='beforeSlots')).toBe(true)
    expect(r.application.state).toBe('blocked')
    expect(()=>api.apply('J2',bad,'anything')).toThrow()
    expect(api.getApplied('J2')).toEqual(original)
    const raw=JSON.stringify(bad)
    storage.set('applied:J2',raw)
    expect(createEngineStudio(storage).listJoints()[1].status).toBe('error')
    expect(storage.get('applied:J2')).toBe(raw)
  })
  it('uses fresh warning consent only, including after reload',()=>{
    const st=memoryStorage(),api=createEngineStudio(st)
    const doc=api.getConnector('preset-flange')!
    const result=api.build('J4',doc)
    expect(result.application.state).toBe('confirm')
    expect(()=>api.apply('J4',doc)).toThrow()
    const key=result.application.warningKey
    expect(()=>api.apply('J4',{...doc,note:'עריכה'},key)).toThrow()
    expect(api.getApplied('J4')).toBeNull()
    api.apply('J4',doc,key)
    expect(createEngineStudio(st).listJoints()[3].status).toBe('warning')
    expect(api.getApplied('J4')).toEqual(doc)
    const base=api.build('J4',api.getConnector('lib-base-plate')!)
    expect(base.bolts.every(b=>b.anchor && b.layers[0].holeId && !b.clamped.length)).toBe(true)
    expect(base.application.state).toBe('ready')
  })
  it('rejects invalid parameters and unknown severity, independently of build success',()=>{
    const api=createEngineStudio(),doc=api.getConnector(plate)!
    const r=api.build('J1',doc)
    expect(decide('J1',doc,r.values,{},[{severity:'new' as never,code:'?',message:'',operationIds:[],memberIds:[]}],true).state).toBe('blocked')
    doc.vars.find(v=>v.name==='t')!.expr='80'
    expect(()=>api.apply('J1',doc)).toThrow()
    doc.vars.find(v=>v.name==='t')!.expr='missingVariable'
    expect(api.build('J1',doc).ok).toBe(false)
    expect(()=>api.apply('J1',doc)).toThrow()
  })
  it('returns undrilled solids, part-owned holes, hardware and ordered geometric grip',()=>{
    const api=createEngineStudio(),doc=api.getConnector(plate)!
    for(const t of [12,20]) {
      doc.vars.find(v=>v.name==='t')!.expr=String(t)
      const r=api.build('J1',doc), bodies=api.bodies('J1',doc)
      expect(bodies.every(b=>b.triangles.length>0 && b.triangles.length%9===0 && b.triangles.every(Number.isFinite))).toBe(true)
      expect(bodies.filter(b=>b.role==='main'||b.role==='host')).toHaveLength(2)
      const ids=['P1','P2'].map(id=>bodies.find(b=>b.operationId===id)!.memberId)
      expect(r.holes).toHaveLength(8)
      expect(r.bolts).toHaveLength(4)
      for(const b of r.bolts) {
        expect(b.clamped).toEqual(ids)
        expect(b.layers.map(l=>l.memberId)).toEqual(ids)
        expect(b.unexpected).toEqual([])
        expect(b.missing).toEqual([])
        expect(b.grip).toBe(2*t)
        expect(b.hardware.map(h=>h.role).sort()).toEqual(['head','nut','shank','washer'])
        expect(b.access).toBe('unchecked')
        for (const l of b.layers) {
          expect(l.thickness).toBeCloseTo(t,3)
          expect(bodies.find(m=>m.memberId===l.memberId)?.holeIds).toContain(l.holeId)
          expect(r.holes.find(h=>h.id===l.holeId)).toMatchObject({diameter:18,boltId:b.id,memberId:l.memberId})
        }
      }
      expect(r.welds.map(w=>w.between)).toEqual([[ids[0],bodies.find(m=>m.role==='host')!.memberId],
        [ids[1],bodies.find(m=>m.role==='main')!.memberId]])
    }
  })
  it('distinguishes missing hole operations, insufficient grip and unintended crossings',()=>{
    const api=createEngineStudio(),doc=api.getConnector(plate)!
    const op=doc.ops.find(o=>o.k==='bolts')!
    op.grip='12'
    const short=api.build('J1',doc)
    expect(short.bolts).toHaveLength(4)
    expect(short.bolts.every(b=>b.outsideGrip.length===1 && !b.clamped.length && !b.unexpected.length)).toBe(true)
    expect(short.issues.some(i=>i.code==='LAYER_GRIP')).toBe(true)
    delete op.grip
    const grid=doc.ops.find(o=>o.k==='holes')!
    grid.px='76'
    const inside=api.build('J1',doc)
    expect(inside.bolts.some(b=>b.unexpected.includes(api.listJoints()[0].main.id))).toBe(true)
    doc.ops=doc.ops.filter(o=>o.k!=='holes')
    const missing=api.build('J1',doc)
    expect(missing.errors[op.id]).toBeTruthy()
    expect(missing.application.state).toBe('blocked')
  })
  it('queries unselected neighbors and resolves local picks without mutating inputs',()=>{
    const api=createEngineStudio(),doc=api.getConnector(plate)!
    const options=()=>api.seamOptions('J1',doc,'P1')
    const pair=()=>options().find(p=>p.to==='host')!
    const chosen=pair().candidates.filter(c=>c.selected)
    expect(chosen).toHaveLength(4)
    expect(options().find(p=>p.to==='P2')?.candidates.some(c=>c.selected || c.suggested)).toBe(false)
    expect(api.seamOptions('J1',doc,'host').find(p=>p.to==='P1')?.candidates.some(c=>c.selected)).toBe(true)
    const original=api.build('J1',doc)
    select(doc,'W1',chosen.slice(1).map(c=>c.pick))
    const short=api.build('J1',doc)
    expect(short.quantities.weldLen).toBeLessThan(original.quantities.weldLen)
    expect(pair().matches.every(m=>m.state==='unique')).toBe(true)
    api.apply('J1',doc,short.application.warningKey)
    expect(api.build('J1',api.getApplied('J1')!).quantities).toEqual(short.quantities)
    const thickness=doc.vars.find(v=>v.name==='t')!
    thickness.expr='16'
    expect(pair().matches.map(m=>m.state)).toEqual(['unique','unique','unique'])
    expect(pair().candidates.filter(c=>c.selected)).toHaveLength(3)
    thickness.expr='12'
    select(doc,'W1',chosen.map(c=>c.pick))
    expect(api.build('J1',doc).quantities.weldLen).toBe(original.quantities.weldLen)
    select(doc,'W1',[chosen[0].pick,chosen[0].pick])
    expect(pair().matches[0].state).toBe('ambiguous')
    expect(()=>api.apply('J1',doc)).toThrow()
    select(doc,'W1',[{m:[1e6,0,0],d:[1,0,0]}])
    expect(pair().matches[0].state).toBe('missing')
    expect(()=>api.apply('J1',doc)).toThrow()
    doc.ops=doc.ops.filter(o=>o.k!=='weld')
    expect(pair().candidates.filter(c=>c.suggested && !c.selected)).toHaveLength(4)
  })
  it('exposes slot openings, four default lines and a selectable subset',()=>{
    const api=createEngineStudio(),doc=api.getConnector('preset-fin')!
    const main=api.bodies('J1',doc).find(m=>m.role==='main')!
    expect(main.slotGeometry).toBe('applied')
    const pair=()=>api.seamOptions('J1',doc,'T1').find(p=>p.to==='main')!
    const slots=pair().candidates.filter(c=>c.kind==='slot')
    expect(slots.filter(s=>s.selected)).toHaveLength(4)
    select(doc,'W1',slots.slice(1).map(c=>c.pick))
    expect(api.build('J1',doc).welds[0].lines).toHaveLength(3)
    expect(pair().candidates.filter(c=>c.selected)).toHaveLength(3)
    doc.ops=doc.ops.filter(o=>o.k!=='weld')
    expect(pair().candidates.filter(c=>c.kind==='slot' && !c.selected)).toHaveLength(4)
  })
  it('keeps the quantity and member references when the plate rotates',()=>{
    const api=createEngineStudio(),doc=api.getConnector(plate)!
    const body=()=>api.bodies('J1',doc).find(m=>m.operationId==='P1')!
    const before=body()
    const op=doc.ops.find(o=>o.k==='plate')!
    op.spin='180'
    const after=body()
    expect(after.memberId).toBe(before.memberId)
    expect(after.frame.ex.y).toBeCloseTo(-before.frame.ex.y)
    expect(api.build('J1',doc).quantities.plates.some(p=>p.id===after.operationId)).toBe(true)
    expect(JSON.parse(JSON.stringify(after))).toEqual(after)
  })
})
