import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { BodyDTO, BuildDTO, IssueDTO } from '../studio-core/contract'
import { assembly, contours, point, type Part } from './assembly'

export type Cut = 'off'|'x'|'y'|'z'
export type Settings = {
  selected:string; opacity:number; isolate:boolean; cut:Cut; offset:number; flip:boolean
  clash?:IssueDTO
}
function release(object:T.Object3D) {
  object.removeFromParent()
  object.traverse(child=>{
    if(child instanceof T.Mesh || child instanceof T.LineSegments) {
      child.geometry.dispose()
      child.material.dispose()
    }
  })
}

export function viewer(canvas:HTMLCanvasElement,pick:(id:string)=>void) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  renderer.localClippingEnabled=true
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,200000)
  camera.up.set(0,0,1)
  const scene=new T.Scene()
  const controls=new OrbitControls(camera,canvas)
  controls.minZoom=.03
  controls.maxZoom=120
  const light=new T.DirectionalLight(0xfffaf0,2.05)
  light.position.set(4,-3,6)
  scene.add(light,new T.HemisphereLight(0xffffff,0xb2c7df,1.85))
  let parts:Part[]=[]
  let lines:ReturnType<typeof contours>|undefined
  let clip:T.Plane|undefined
  let state:Settings|undefined
  let frame=new T.Vector3()
  const draw=()=>renderer.render(scene,camera)
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight
    if (!w||!h) return
    renderer.setSize(w,h,false)
    const scale=.63*Math.max(frame.x/w,frame.y/h)||1
    Object.assign(camera,{left:-w*scale,right:w*scale,top:h*scale,bottom:-h*scale})
    camera.updateProjectionMatrix()
    draw()
  }
  function bounds(items:Part[]) {
    const box=new T.Box3()
    for (const mesh of items) box.expandByObject(mesh)
    return box
  }
  const detail=()=>parts.filter(p=>!p.userData.context)
  function fit(all=false) {
    const pair=state?.clash
    const visible=parts.filter(p=>p.visible)
    const target=state?.isolate||all ? visible : pair ?
      visible.filter(p=>pair.memberIds.includes(p.userData.member) && !p.userData.context) : detail()
    const box=bounds(target.length?target:visible)
    if (box.isEmpty()) return
    box.getCenter(controls.target)
    const direction=new T.Vector3(1,-.82,.55)
    if (state?.cut==='x') direction.set(state.flip?-1:1,-.45,.32)
    if (state?.cut==='y') direction.set(.45,state.flip?1:-1,.32)
    if (state?.cut==='z') direction.set(.42,-.42,state.flip?-1:1)
    if (pair?.focus && !all) controls.target.copy(point(pair.focus))
    camera.position.copy(controls.target).addScaledVector(direction.normalize(),50000)
    camera.zoom=1
    controls.update()
    camera.updateMatrixWorld()
    frame=box.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3())
    if (pair && !all) {
      const width=Math.max(80,Math.min(320,frame.length()))
      frame.set(width,width*.8,width)
    }
    resize()
  }
  function update(s:Settings) {
    const previous=state
    state=s
    const selected=parts.filter(m=>m.userData.id===s.selected)
    // For long structural members, keep the section at the joint unless isolated.
    const box=bounds(selected.length && (s.isolate || !selected[0].userData.context) ? selected : detail())
    const anchor=box.getCenter(new T.Vector3())
    clip=undefined
    if (lines) { release(lines); lines=undefined }
    if (s.cut!=='off') {
      const axis=s.cut
      const n=new T.Vector3()
      n[axis]=(axis==='y'?1:-1)*(s.flip?-1:1)
      anchor[axis]+=s.offset
      clip=new T.Plane().setFromNormalAndCoplanarPoint(n,anchor)
    }
    for (const m of parts) {
      const {id,member,color,context}=m.userData
      const match=s.clash?.memberIds.includes(member)
      m.visible=!s.isolate || id===s.selected
      const opacity=s.clash ? (match ? .86 : .09) : context && !s.isolate ? s.opacity/100 : 1
      if (!opacity) m.visible=false
      const plateColor=s.clash ? (match?0xe23220:color) : id===s.selected?0x09aaa1:color
      const edge=m.children[0] as T.LineSegments<T.EdgesGeometry,T.LineBasicMaterial>
      m.material.color.set(plateColor)
      edge.material.color.set(match?0x971906:0x233d50)
      for (const mat of [m.material,edge.material]) {
        mat.opacity=opacity
        mat.transparent=opacity<1
        mat.depthWrite=opacity===1
        mat.clippingPlanes=clip?[clip]:[]
        mat.needsUpdate=true
      }
      m.renderOrder=match?2:0
      edge.renderOrder=match?3:1
    }
    if (clip) {
      lines=contours(parts,clip)
      const v=clip.normal.clone().multiplyScalar(.035)
      lines.position.copy(v)
      scene.add(lines)
    }
    if (!previous || s.clash!==previous.clash || s.isolate!==previous.isolate ||
        s.cut!==previous.cut || s.flip!==previous.flip || (s.isolate && s.selected!==previous.selected)) fit()
    else draw()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(canvas)
  controls.addEventListener('change',draw)
  const start=new T.Vector2()
  canvas.onpointerdown=e=>{ start.set(e.clientX,e.clientY) }
  canvas.onclick=e=>{
    if (start.distanceTo(new T.Vector2(e.clientX,e.clientY))>4) return
    const r=canvas.getBoundingClientRect()
    const ray=new T.Raycaster()
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera)
    const hits=ray.intersectObjects(parts.filter(m=>m.visible),false)
      .filter(h=>!clip || clip.distanceToPoint(h.point)>=0)
    const hit=hits.find(h=>h.object.material.opacity>=.8)??hits[0]
    if (hit) pick(hit.object.userData.id)
  }
  return {
    update,fit,
    load(build:BuildDTO,bodies:BodyDTO[]) {
      parts.forEach(release)
      parts=assembly(build,bodies)
      for (const part of parts) scene.add(part)
    },
    dispose() {
      observer.disconnect()
      canvas.onclick=canvas.onpointerdown=null
      controls.dispose()
      parts.forEach(release)
      if (lines) release(lines)
      renderer.dispose()
    }
  }
}
