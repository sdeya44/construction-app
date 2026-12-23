import * as T from 'three'
import type { BodyDTO, BuildDTO, PlateDTO, Vec3 } from '../studio-core/contract'
import { plateMatrix } from './plateMatrix'

export const point = (v:Vec3) => new T.Vector3(v.x,v.y,v.z)
export type Part = T.Mesh<T.BufferGeometry,T.MeshStandardMaterial> & {
  userData: { id:string; member:string; context:boolean; color:number }
}

// Only subtract circular through-holes normal to a plate and strictly within its contour.
function plate(p:PlateDTO,build:BuildDTO) {
  const frame=plateMatrix(p), local=frame.clone().invert()
  const polygon=p.poly.map(([x,y])=>new T.Vector2(x,y))
  const shape=new T.Shape(polygon)
  const cut:{center:T.Vector2;radius:number}[]=[]
  for (const h of build.holes) {
    if (h.memberId!==p.memberId || h.slotLength || Math.abs(point(h.axis).dot(point(p.Z)))<.99999) continue
    const {x,y}=point(h.center).applyMatrix4(local)
    const center=new T.Vector2(x,y),radius=h.diameter/2
    let inside=false,clear=true
    polygon.forEach((a,i)=>{
      const b=polygon[(i+1)%polygon.length],edge=b.clone().sub(a)
      if ((a.y>y)!==(b.y>y) && x<a.x+(y-a.y)*edge.x/edge.y) inside=!inside
      const t=T.MathUtils.clamp(center.clone().sub(a).dot(edge)/(edge.lengthSq()||1),0,1)
      if (a.clone().addScaledVector(edge,t).distanceTo(center)<=radius) clear=false
    })
    if (!inside || !clear || cut.some(c=>c.center.distanceTo(center)<=radius+c.radius)) continue
    cut.push({center,radius})
    const path=new T.Path()
    path.absarc(x,y,radius,0,Math.PI*2,true)
    shape.holes.push(path)
  }
  return new T.ExtrudeGeometry(shape,{depth:p.t,bevelEnabled:false,curveSegments:18})
    .translate(0,0,-p.t/2).applyMatrix4(frame)
}

export function assembly(build:BuildDTO,bodies:BodyDTO[]) {
  const parts:Part[]=[]
  function add(geometry:T.BufferGeometry,id:string,member:string,color:number,context=false) {
    const mesh = new T.Mesh(geometry,new T.MeshStandardMaterial({
      color,side:T.DoubleSide,roughness:.75,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1
    })) as Part
    mesh.userData={id,member,color,context}
    mesh.add(new T.LineSegments(new T.EdgesGeometry(geometry,25),new T.LineBasicMaterial({color:0x283f51})))
    parts.push(mesh)
  }
  for (const p of build.plates) add(plate(p,build),p.id,p.memberId,0x94b4c9)
  for (const body of bodies) {
    if (build.plates.some(p=>p.memberId===body.memberId)) continue
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(body.triangles,3))
    geo.computeVertexNormals()
    const context=body.role==='main'||body.role==='host'
    const color=body.role==='main'?0x829bb0:body.role==='host'?0xb5c5cd:body.boltId?0x425975:0x70889c
    add(geo,body.boltId??body.memberId,body.memberId,color,context)
  }
  for (const w of build.welds) for (const l of w.lines) {
    const dir=point(l.b).sub(point(l.a)), length=dir.length()
    if (!length) continue
    const middle=point(l.a).lerp(point(l.b),.5)
    const rot=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize())
    const geo=new T.CylinderGeometry(w.a/2,w.a/2,length,12).applyQuaternion(rot)
    add(geo.translate(middle.x,middle.y,middle.z),w.id,w.id,0xf68b27)
  }
  return parts
}

// Intersect world-space triangles, not their bounding boxes. The lines mark the
// cut without inventing material inside hollow sections or bolt holes.
export function contours(parts:Part[],plane:T.Plane) {
  const coords:number[]=[]
  const vertices=[new T.Vector3(),new T.Vector3(),new T.Vector3()]
  const hit=new T.Vector3()
  for (const part of parts) {
    if (!part.visible) continue
    const {index,attributes:{position}}=part.geometry
    for (let i=0;i<(index?.count??position.count);i+=3) {
      for (let j=0;j<3;j++) vertices[j].fromBufferAttribute(position,index?index.getX(i+j):i+j)
      for (let j=0;j<3;j++) {
        const a=vertices[j],b=vertices[(j+1)%3]
        const d=plane.distanceToPoint(a),e=plane.distanceToPoint(b)
        if ((d<0)===(e<0)) continue
        hit.lerpVectors(a,b,d/(d-e))
        coords.push(hit.x,hit.y,hit.z)
      }
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  return new T.LineSegments(geometry,new T.LineBasicMaterial({color:0xc24a08}))
}
