import { Ray, Vector3 } from 'three'
import type { BodyDTO, LayerDTO, Vec3 } from './contract'

const vector = ({x,y,z}:Vec3) => new Vector3(x,y,z)
const plain = ({x,y,z}:Vector3):Vec3 => ({x,y,z})

// Intersect an infinite centreline with the closed, undrilled cut body.
// Coalesce duplicate triangles on shared edges before pairing entry/exit faces.
export function crossings(body:BodyDTO, head:Vec3, axis:Vec3, length:number) {
  const dir = vector(axis).normalize(), origin = vector(head)
  const rays = [new Ray(origin,dir),new Ray(origin,dir.clone().negate())]
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3()
  const ts:number[] = []
  const triangles = body.triangles
  for (let i=0;i<triangles.length;i+=9) {
    a.fromArray(triangles,i)
    b.fromArray(triangles,i+3)
    c.fromArray(triangles,i+6)
    if (rays.some(ray => ray.intersectTriangle(a,b,c,false,hit)))
      ts.push(hit.sub(origin).dot(dir))
  }
  const sorted = ts.sort((x,y)=>x-y).filter((t,i,all)=> !i || t-all[i-1] > 1e-5)
  const spans:{lo:number; hi:number; layer:LayerDTO}[] = []
  if (sorted.length % 2) return null
  const at = (t:number) => plain(origin.clone().addScaledVector(dir,t))
  for (let i=0;i<sorted.length;i+=2) {
    const lo = sorted[i], hi = sorted[i+1]
    if (hi <= .001 || lo >= length-.001) continue
    spans.push({lo,hi,layer:{ memberId:body.memberId, entry:at(lo), exit:at(hi),
      thickness:hi-lo, holeId:null, clamped:false }})
  }
  return spans
}
