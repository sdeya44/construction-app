import * as THREE from 'three';
import { buildModel } from './scene';
import type { Connection, Member } from '../model/types';

/**
 * תמונת פרט של חיבור: מציירים רק את חלקי החיבור (פלטות, ברגים, זוויתנים) והקצה של האלמנטים המחוברים,
 * ממצלמה איזומטרית שממוסגרת סביב החלקים — בלי לצייר את כל המודל. רנדרר אחד משותף, מחזיר PNG (data URL).
 */
let R: THREE.WebGLRenderer | null = null;
const W = 360, H = 240;

export function connShot(conn: Connection, byId: Map<string, Member>, near?: { x: number; y: number; z: number } | null): string | null {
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
    // האלמנטים הראשיים (קורה/עמוד) שקופים למחצה — כך רואים חומרה שמאחוריהם מכל זווית קבועה
    const partIds = new Set(parts.map((m) => m.id));
    // תמוכת קורות (RS) היא האלמנט המתחבר — מוצגת מלאה, לא כרפאים
    const hostOnly = hosts.filter((m) => !partIds.has(m.id) && !/^RS\d+\.\d+$/.test(m.id));
    for (const m of hosts) if (/^RS\d+\.\d+$/.test(m.id) && !partIds.has(m.id)) parts.push(m);
    const ghostMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.65, side: THREE.DoubleSide, transparent: true, opacity: 0.32, depthWrite: false });
    const ghostEdge = new THREE.LineBasicMaterial({ color: 0x1b2330, transparent: true, opacity: 0.35 });
    const gb = hostOnly.length ? buildModel(hostOnly, ghostMat, ghostEdge, colorOf) : null;
    const mb = buildModel(parts, mat, edgeMat, colorOf);
    // מסגור על החלקים בלבד (האלמנטים הארוכים נחתכים ע"י גבולות התמונה)
    const focus = new THREE.Box3();
    const scene = new THREE.Scene();
    // מסגור על החומרה בלבד (פלטות, ברגים, עוגנים) — לא על אלכסון/אלמנט ארוך שנכלל בחלקי החיבור
    const hw = parts.filter((m) => m.kind === 'plate' || m.kind === 'cleat' || m.kind === 'bolt' || m.kind === 'anchor');
    let seedC: THREE.Vector3 | null = null;
    let fp = hw.length || conn.bolts?.length ? hw : parts;
    // חיבור עם שני קצוות (אלכסון: עמוד + קורה) — מצלמים קצה אחד: זה שליד האתר, או הראשון
    if (fp.length > 1) {
      const mid = (m: Member) => new THREE.Vector3((m.start.x + m.end.x) / 2, (m.start.y + m.end.y) / 2, (m.start.z + m.end.z) / 2);
      const nv = near ? new THREE.Vector3(near.x, near.y, near.z) : null;
      const seed = nv ? fp.reduce((a, c) => (mid(c).distanceTo(nv) < mid(a).distanceTo(nv) ? c : a), fp[0]!) : fp[0]!;
      const sc = mid(seed);
      fp = fp.filter((m) => mid(m).distanceTo(sc) <= 450);
      seedC = sc;
    }
    if (fp.length) {
      const pb = buildModel(fp, mat, edgeMat, colorOf); focus.copy(pb.box);
      pb.mesh.geometry.dispose(); pb.edges.geometry.dispose();
    } else if (!conn.bolts?.length) focus.copy(mb.box);
    // ברגים אינם אלמנטים במודל (BoltInfo) — מציירים אותם בנפרד: גוף + ראש, רק אלה שליד הקצה שמצולם
    const bolts = (conn.bolts ?? []).filter((b) => !seedC || new THREE.Vector3(b.p.x, b.p.y, b.p.z).distanceTo(seedC) <= 450);
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.4, roughness: 0.5 });
    const boltGeos: THREE.BufferGeometry[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const b of bolts) {
      const ax = new THREE.Vector3(b.axis.x, b.axis.y, b.axis.z).normalize(), p0 = new THREE.Vector3(b.p.x, b.p.y, b.p.z);
      const q = new THREE.Quaternion().setFromUnitVectors(up, ax);
      const mk = (r: number, h: number, off: number) => {
        const g = new THREE.CylinderGeometry(r, r, h, 12); boltGeos.push(g);
        const m = new THREE.Mesh(g, boltMat); m.quaternion.copy(q); m.position.copy(p0).addScaledVector(ax, off); scene.add(m);
      };
      mk(b.d / 2, b.length, b.length / 2);
      mk(b.d * 0.85, b.d * 0.65, -b.d * 0.3);
      focus.expandByPoint(p0); focus.expandByPoint(p0.clone().addScaledVector(ax, Math.min(b.length, 120)));
    }
    const ctr = focus.getCenter(new THREE.Vector3()), size = focus.getSize(new THREE.Vector3());
    // כשיש נקודת אתר — אותו מרכז ואותו קנה מידה לכל המועמדים (אפשר להשוות כרטיס מול כרטיס)
    // אותו מרכז ואותו קנה מידה לכל המועמדים: נקודת האתר, ואם אין — מרכז החומרה שבקצה שנבחר
    const mid0 = (m: Member) => new THREE.Vector3((m.start.x + m.end.x) / 2, (m.start.y + m.end.y) / 2, (m.start.z + m.end.z) / 2);
    // נקודת האתר רחוקה מהחומרה (למשל חיבור שהאתר שלו על קצה האלמנט, והחומרה במרכז) — ממרכזים על החומרה
    const nearV = near ? new THREE.Vector3(near.x, near.y, near.z) : null;
    const hwC = seedC ?? (fp.length === 1 ? mid0(fp[0]!) : null);
    const anchor = nearV && (!hwC || hwC.distanceTo(nearV) <= 400) ? nearV : hwC;
    const rad = anchor ? 300 : Math.max(size.length() * 0.85, 120);
    if (anchor) ctr.copy(anchor);
    if (gb) { gb.mesh.renderOrder = 2; gb.edges.renderOrder = 2; scene.add(gb.mesh, gb.edges); }
    scene.add(mb.mesh, mb.edges);
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(1, -1.2, 2); scene.add(sun);
    const cam = new THREE.OrthographicCamera(-rad * (W / H), rad * (W / H), rad, -rad, -1e5, 1e5);
    cam.up.set(0, 0, 1);
    cam.position.copy(ctr).add(new THREE.Vector3(1, -1.1, 0.8).normalize().multiplyScalar(rad * 4));
    cam.lookAt(ctr);
    R.render(scene, cam);
    const url = R.domElement.toDataURL('image/png');
    boltGeos.forEach((g) => g.dispose()); boltMat.dispose();
    mb.mesh.geometry.dispose(); mb.edges.geometry.dispose(); mat.dispose(); edgeMat.dispose();
    if (gb) { gb.mesh.geometry.dispose(); gb.edges.geometry.dispose(); } ghostMat.dispose(); ghostEdge.dispose();
    return url;
  } catch { return null; }
}
