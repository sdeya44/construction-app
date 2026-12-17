/**
 * מתאמים בין טיפוסי הליבה (`kernel.ts`) לבין המודל האמיתי של האפליקציה.
 * הכלל: שלבים חיצוניים לא מייבאים קובץ זה — רק אני, בהטמעה. כל המרה כאן חייבת הלוך-חזור נבדק
 * (tests/connector-kernel.test.ts).
 */
import type { Vec3 as AppVec3 } from '../core/vec';
import { platePoly } from '../geometry/detail';
import { polyOf, type Poly, type Vec3 } from './kernel';

export const toKernelVec3 = (v: AppVec3): Vec3 => [v.x, v.y, v.z];
export const fromKernelVec3 = (v: Vec3): AppVec3 => ({ x: v[0], y: v[1], z: v[2] });

/** קונטור פלטה של האפליקציה (`platePoly`, קואורדינטות מקומיות) כמתאר ליבה (ללא קשתות) */
export function plateContour(shape: string, w: number, h: number, ch: number, corners: boolean[]): Poly {
  return polyOf(platePoly(shape, w, h, ch, corners).map(([x, y]) => [x, y] as const));
}

/** מתאר ליבה ישר־קטעים בחזרה לצורה של האפליקציה; מחזיר null אם יש קשתות (האפליקציה עדיין לא תומכת) */
export function toAppPoly(p: Poly): [number, number][] | null {
  if (p.bulge.some((b) => b !== 0)) return null;
  return p.pts.map(([x, y]) => [x, y] as [number, number]);
}
