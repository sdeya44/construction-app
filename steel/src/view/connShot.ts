import * as THREE from 'three';
import { buildModel } from './scene';
import type { Connection, Member } from '../model/types';

/**
 * תמונת פרט של חיבור: מציירים רק את חלקי החיבור (פלטות, ברגים, זוויתנים) והקצה של האלמנטים המחוברים,
 * ממצלמה איזומטרית שממוסגרת סביב החלקים — בלי לצייר את כל המודל. רנדרר אחד משותף, מחזיר PNG (data URL).
 */
let R: THREE.WebGLRenderer | null = null;
const W = 360, H = 240;

export function connShot(conn: Connection, byId: Map<string, Member>): string | null {
  try {
    const parts = conn.parts.map((i) => byId.get(i)).filter((m): m is Member => !!m);
    const hosts = conn.members.map((i) => byId.get(i)).filter((m): m is Member => !!m);
    if (!parts.length && !hosts.length) return null;
    if (!R) {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
      R.setSize(W, H, false); R.setClearColor(0xffffff, 1);
    }
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.65, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x1b2330 });
    const colorOf = (m: Member) => (m.kind === 'plate' || m.kind === 'cleat' ? 0xd0823a : m.kind === 'bolt' ? 0x3a3a3a : undefined);
    const mb = buildModel([...hosts, ...parts], mat, edgeMat, colorOf);
    // מסגור על החלקים בלבד (האלמנטים הארוכים נחתכים ע"י גבולות התמונה)
    const focus = new THREE.Box3();
    if (parts.length) {
      const pb = buildModel(parts, mat, edgeMat, colorOf); focus.copy(pb.box);
      pb.mesh.geometry.dispose(); pb.edges.geometry.dispose();
    } else focus.copy(mb.box);
    const ctr = focus.getCenter(new THREE.Vector3()), size = focus.getSize(new THREE.Vector3());
    const rad = Math.max(size.length() * 1.0, 200);
    const scene = new THREE.Scene();
    scene.add(mb.mesh, mb.edges);
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(1, -1.2, 2); scene.add(sun);
    const cam = new THREE.OrthographicCamera(-rad * (W / H), rad * (W / H), rad, -rad, -1e5, 1e5);
    cam.up.set(0, 0, 1);
    cam.position.copy(ctr).add(new THREE.Vector3(1, -1.1, 0.8).normalize().multiplyScalar(rad * 4));
    cam.lookAt(ctr);
    R.render(scene, cam);
    const url = R.domElement.toDataURL('image/png');
    mb.mesh.geometry.dispose(); mb.edges.geometry.dispose(); mat.dispose(); edgeMat.dispose();
    return url;
  } catch { return null; }
}
