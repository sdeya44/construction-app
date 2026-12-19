import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { plateMatrix } from './plateMatrix'
import type { BodyDTO, BuildDTO, Vec3 } from '../studio-core/contract'

const point = (p: Vec3) => new T.Vector3(p.x, p.y, p.z)
const up = new T.Vector3(0, 1, 0)

function model(build: BuildDTO) {
  const group = new T.Group()
  function solid(geometry: T.BufferGeometry, id: string, color: number) {
    const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: .68 }))
    mesh.userData = { id, color }
    const edges = new T.LineSegments(new T.EdgesGeometry(geometry, 25),
      new T.LineBasicMaterial({ color: 0x223d4c, transparent: true, opacity: .65 }))
    mesh.add(edges)
    group.add(mesh)
    return mesh
  }
  function rod(a: T.Vector3, b: T.Vector3, radius: number, id: string, color: number, sides = 16) {
    const axis = b.clone().sub(a)
    if (!axis.lengthSq()) return
    const mesh = solid(new T.CylinderGeometry(radius, radius, axis.length(), sides), id, color)
    mesh.position.lerpVectors(a,b,.5)
    mesh.quaternion.setFromUnitVectors(up, axis.normalize())
  }
  for (const p of build.plates) {
    const shape = new T.Shape(p.poly.map(([x,y]) => new T.Vector2(x,y)))
    const geometry = new T.ExtrudeGeometry(shape, { depth: p.t, bevelEnabled: false })
    geometry.translate(0,0,-p.t/2)
    const mesh = solid(geometry, p.id, 0x93aaba)
    // המטריצה ישירות (לא דרך קוואטרניון): בסיס X,Y,Z של המנוע יכול להיות שמאלי (X×Y = −Z) —
    // פירוק לסיבוב היה מציג את הפלטה בכיוון שגוי, בלי קשר לריתוכים והברגים.
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(plateMatrix(p))
  }
  for (const b of build.bolts) {
    const head = point(b.head)
    const offset = (n: number) => head.clone().addScaledVector(point(b.axis).normalize(), n)
    const parts = build.members.filter(m => b.hardware.some(h => h.memberId === m.id))
    if (!parts.length) {
      rod(head, offset(b.length), b.d/2, b.id, 0x415469)
      rod(offset(-b.d*.6), head, b.d*.85, b.id, 0x415469, 6)
    }
    for (const m of parts) {
      const role = b.hardware.find(h => h.memberId === m.id)?.role
      const hex = role === 'head' || role === 'nut'
      const diameter = Number(m.profile.match(/[\d.]+/)?.[0]) || b.d
      rod(point(m.start),point(m.end),diameter/(hex ? Math.sqrt(3) : 2),b.id,0x485b72,hex ? 6 : 20)
    }
  }
  for (const w of build.welds)
    for (const line of w.lines) rod(point(line.a),point(line.b),w.a/2,w.id,0xe67a26)
  for (const m of build.members) {
    if (build.plates.some(p => m.id===p.memberId) ||
        build.bolts.some(b => b.hardware.some(h=>h.memberId===m.id))) continue
    rod(point(m.start),point(m.end),3,m.id,0x647689)
  }
  return group
}

function contextModel(bodies: BodyDTO[]) {
  const group = new T.Group()
  for (const b of bodies) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(b.triangles,3))
    geometry.computeVertexNormals()
    const color = b.role === 'main' ? 0x8fa3b5 : 0xb7c2cc
    const mesh = new T.Mesh(geometry,new T.MeshStandardMaterial({ color, roughness:.8, transparent:true, opacity:.38, side:T.DoubleSide, depthWrite:false }))
    mesh.userData = { context:true }
    mesh.add(new T.LineSegments(new T.EdgesGeometry(geometry,30),new T.LineBasicMaterial({ color:0x4b6376, transparent:true, opacity:.5 })))
    group.add(mesh)
  }
  return group
}

function viewport(canvas: HTMLCanvasElement, pick: (id: string) => void) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1,1,1,-1,.01,100000)
  camera.up.set(0,0,1)
  const controls = new OrbitControls(camera,canvas)
  controls.minZoom = .15
  controls.maxZoom = 25
  const sun = new T.DirectionalLight(0xffffff,2.1)
  sun.position.set(4,-3,6)
  scene.add(sun,new T.HemisphereLight(0xffffff,0xc6d4e3,1.85))
  let group = new T.Group()
  let ctx = new T.Group()
  scene.add(ctx)
  let frame: T.Vector3 | undefined
  const draw = () => renderer.render(scene,camera)
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w,h,false)
    const scale = frame ? .64 * Math.max(frame.x/w,frame.y/h) : 1
    Object.assign(camera,{ left:-w*scale,right:w*scale,top:h*scale,bottom:-h*scale })
    camera.updateProjectionMatrix()
    draw()
  }
  function fit() {
    const bounds = new T.Box3().setFromObject(group)
    const span = bounds.getSize(new T.Vector3()).length() || 1
    bounds.getCenter(controls.target)
    camera.position.copy(controls.target).addScaledVector(new T.Vector3(1,-.65,.55),span*2)
    camera.zoom = 1
    controls.update()
    camera.updateMatrixWorld()
    frame = bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3())
    if (!frame.lengthSq()) frame.setScalar(1)
    resize()
  }
  function clear() {
    scene.remove(group)
    scene.remove(ctx)
    for (const g of [group,ctx]) g.traverse(o => {
      if (o instanceof T.Mesh || o instanceof T.LineSegments) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  controls.addEventListener('change',draw)
  const origin = new T.Vector2()
  canvas.onpointerdown = e => { origin.set(e.clientX,e.clientY) }
  canvas.onclick = e => {
    if (origin.distanceTo(new T.Vector2(e.clientX,e.clientY)) > 4) return
    const r = canvas.getBoundingClientRect()
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera)
    const hit = ray.intersectObjects(group.children,false)[0]
    if (hit) pick(hit.object.userData.id)
  }
  return {
    fit,
    load(build: BuildDTO, context: BodyDTO[]) {
      clear()
      group = model(build)
      ctx = contextModel(context)
      scene.add(group,ctx)
      if (!frame) fit()
      draw()
    },
    highlight(id: string) {
      for (const mesh of group.children) {
        if (mesh instanceof T.Mesh) mesh.material.color.set(mesh.userData.id === id ? 0x0bafa7 : mesh.userData.color)
      }
      draw()
    },
    dispose() {
      observer.disconnect()
      canvas.onclick = canvas.onpointerdown = null
      controls.dispose()
      clear()
      renderer.dispose()
    }
  }
}

export function Viewport({ build, context = [], selected, pick }: {
  build: BuildDTO; context?: BodyDTO[]; selected: string; pick: (id: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<ReturnType<typeof viewport>>()
  const [failed,setFailed] = useState(false)
  useEffect(() => {
    try { view.current = viewport(canvas.current!,pick) }
    catch { setFailed(true) }
    return () => view.current?.dispose()
  },[pick])
  useEffect(() => { view.current?.load(build,context) },[build,context])
  useEffect(() => { view.current?.highlight(selected) },[build,selected])
  return <div className="viewport">
    {failed ? <p role="alert">התצוגה התלת־ממדית אינה זמינה בדפדפן זה</p> : <>
      <canvas ref={canvas} aria-label="דגם תלת־ממדי של חלקי המחבר"/>
      <button onClick={() => view.current?.fit()}>מיקוד מחדש</button>
      <small>גרירה לסיבוב · גלילה לקירוב · לחיצה לבחירה</small>
    </>}
  </div>
}
