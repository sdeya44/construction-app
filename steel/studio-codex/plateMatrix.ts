import * as T from 'three'
import type { Vec3 } from '../studio-core/contract'

/**
 * מטריצת מקום של פלטה בעולם. הבסיס X,Y,Z של המנוע יכול להיות שמאלי (X×Y = −Z), ולכן
 * משתמשים במטריצה עצמה ולא בקוואטרניון (פירוק מטריצה שמאלית לסיבוב מציג פלטה בכיוון שגוי).
 */
export function plateMatrix(p: { center: Vec3; X: Vec3; Y: Vec3; Z: Vec3 }) {
  const v = (a: Vec3) => new T.Vector3(a.x, a.y, a.z)
  return new T.Matrix4().makeBasis(v(p.X), v(p.Y), v(p.Z)).setPosition(v(p.center))
}
