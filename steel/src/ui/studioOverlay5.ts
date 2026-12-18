/** Connection Studio 5.0 — שכבת הדגשה לבחירה (ריחוף/נבחר/תצוגה מקדימה). תצוגה בלבד: אובייקטי three זמניים, בלי נגיעה במודל. */
import * as THREE from 'three';
import { add, scale, dot, sub, type Vec3 } from '../core/vec';
import type { FaceC, Picked5, Preview5 } from './studioPick5';

export const C5 = { hover: 0x19efce, sel: 0xffc83d, ghost: 0xff7a00, weld: 0x1fb86a } as const;
const v = (p: Vec3) => new THREE.Vector3(p.x, p.y, p.z);
const flat = (mat: THREE.Material) => { mat.depthWrite = false; return mat; };

export function faceFill(f: FaceC, color: number, opacity: number): THREE.Mesh {
  const base = f.frame.base, e1 = f.frame.e1, e2 = f.frame.e2, lift = scale(f.frame.n, .35);
  const pts = f.outline.map((p) => new THREE.Vector2(dot(sub(p, base), e2), dot(sub(p, base), e1)));
  let tris: number[][] = [];
  try { tris = THREE.ShapeUtils.triangulateShape(pts.slice(), []); } catch { tris = []; }
  if (!tris.length) for (let i = 1; i < pts.length - 1; i++) tris.push([0, i, i + 1]);
  const arr: number[] = [];
  for (const t of tris) for (const i of t) { const q = add(f.outline[i]!, lift); arr.push(q.x, q.y, q.z); }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  const m = new THREE.Mesh(g, flat(new THREE.MeshBasicMaterial({ color, opacity, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  m.renderOrder = 20; return m;
}
export function faceRim(f: FaceC, color: number): THREE.LineLoop {
  const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(f.outline.map((p) => v(add(p, scale(f.frame.n, .5))))), new THREE.LineBasicMaterial({ color, depthTest: false }));
  l.renderOrder = 22; return l;
}
export function bar(a: Vec3, b: Vec3, color: number, r = 2.4): THREE.Mesh {
  const d = sub(b, a), L = Math.hypot(d.x, d.y, d.z) || 1e-6;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 10), flat(new THREE.MeshBasicMaterial({ color, depthTest: false })));
  m.position.copy(v(add(a, scale(d, .5)))); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(d.x / L, d.y / L, d.z / L)); m.renderOrder = 24; return m;
}
export function ball(p: Vec3, color: number, r = 5): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), flat(new THREE.MeshBasicMaterial({ color, depthTest: false })));
  m.position.copy(v(p)); m.renderOrder = 25; return m;
}
function shapes(p: Picked5, color: number, op: number): THREE.Object3D[] {
  if (p.mode === 'face' && p.face) return [faceFill(p.face, color, op), faceRim(p.face, color)];
  if (p.mode === 'edge' && p.edge) return [bar(p.edge.a, p.edge.b, color)];
  if (p.mode === 'point' && p.point) return [ball(p.point.p, color)];
  return [];
}
/** קבוצת הדגשה: ריחוף (טורקיז), נבחר (ענבר), תצוגה מקדימה (רפאים כתום / ריתוך ירוק) */
export function buildOverlay(hover: Picked5 | null, sel: Picked5 | null, pv: Preview5 | null): THREE.Group {
  const g = new THREE.Group();
  if (hover) for (const o of shapes(hover, C5.hover, .42)) g.add(o);
  if (sel) for (const o of shapes(sel, C5.sel, .5)) g.add(o);
  if (pv?.lines) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pv.lines, 3)), new THREE.LineBasicMaterial({ color: C5.ghost, depthTest: false })); l.renderOrder = 23; g.add(l); }
  if (pv?.seg) g.add(bar(pv.seg[0], pv.seg[1], C5.weld, 3));
  if (pv?.pt) g.add(ball(pv.pt, C5.ghost, 6));
  return g;
}
export function disposeOverlay(g: THREE.Group) {
  g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); if (m.material) for (const x of [m.material].flat()) x.dispose(); });
  g.clear();
}
