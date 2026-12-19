/** VIEW-01: הפלטה המוצגת (מטריצת התצוגה) יושבת בדיוק על פינות הפלטה שהמנוע מחשב — לכל מחבר × מפגש. */
import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { createEngineStudio, memoryStorage } from '../engine-adapter';
import { plateMatrix } from '../../studio-codex/plateMatrix';

describe('VIEW תצוגה', () => {
  it('VIEW-01 קופסת התצוגה של כל פלטה = קופסת פינות המנוע (ללא היפוך/סיבוב שגוי של בסיס שמאלי)', () => {
    const a = createEngineStudio(memoryStorage()); let checked = 0, leftHanded = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) {
      const b = a.build(j.id, a.getConnector(c.id)!);
      for (const p of b.plates) {
        const m = plateMatrix(p); if (m.determinant() < 0) leftHanded++;
        const want = new T.Box3(), got = new T.Box3();
        for (const [x, y] of p.poly) for (const z of [-p.t / 2, p.t / 2]) {
          want.expandByPoint(new T.Vector3(p.center.x + p.X.x * x + p.Y.x * y + p.Z.x * z, p.center.y + p.X.y * x + p.Y.y * y + p.Z.y * z, p.center.z + p.X.z * x + p.Y.z * y + p.Z.z * z));
          got.expandByPoint(new T.Vector3(x, y, z).applyMatrix4(m));
        }
        for (const k of ['x', 'y', 'z'] as const) { expect(got.min[k]).toBeCloseTo(want.min[k], 3); expect(got.max[k]).toBeCloseTo(want.max[k], 3); }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(30); expect(leftHanded).toBeGreaterThan(0);
  });
});
