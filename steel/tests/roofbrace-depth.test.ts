/**
 * RBD — קושרות גג בין קורות בגבהים שונים: מישור הקושרות נקבע לפי הקורה הרדודה במפתח (חתך אישי נמוך מהכללי),
 * ולא לפי חתך הקורה הכללי — אחרת המישור יוצא בשפת/אגף התחתון של הקורה הרדודה. גיאומטריה בלבד.
 */
import { describe, expect, it } from 'vitest';
import { defaultBuilding, newProject, framesFromSpacings } from '../src/model/defaults';
import { generate } from '../src/geometry/generate';
import { getProfile } from '../src/profiles/library';

const build = (override?: string) => {
  const b = defaultBuilding(); b.frames = framesFromSpacings([6000, 6000]); b.bracing.roof.enabled = true; b.rafterProfile = 'IPE400';
  const p = newProject('rbd', b);
  const raf = generate(p).members.filter((m) => m.kind === 'rafter');
  const r1 = raf.find((m) => m.frameId === b.frames[1].id && m.side === raf[0].side)!;
  if (override) p.memberOverrides[r1.id] = { profile: override } as never;
  const d = generate(p);
  const r0 = d.byId.get(raf.find((m) => m.frameId === b.frames[0].id && m.side === r1.side)!.id)!, rr = d.byId.get(r1.id)!;
  const dx = r0.end.x - r0.start.x, dz = r0.end.z - r0.start.z, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
  const dist = (q: { x: number; z: number }, r: typeof r0) => -((q.x - r.start.x) * nx + (q.z - r.start.z) * nz);
  const br = d.members.filter((m) => /^BR\.R1\.L\.[12]$/.test(m.id) && m.kind === 'brace');
  return { d, r0, rr, br, depth0: br.map((m) => dist(m.start, r0)), depth1: br.map((m) => dist(m.end, rr)), leg: getProfile(br[0]!.profile).props.b };
};

describe('RBD מישור קושרות גג לפי הקורה הרדודה', () => {
  it('RBD-01 בלי חתך אישי: המישור באמצע הקורה הכללית (כמו קודם)', () => {
    const a = build();
    for (const v of [...a.depth0, ...a.depth1]) expect(Math.abs(v - getProfile(a.r0.profile).props.h / 2)).toBeLessThan(15);
  });
  it('RBD-02 קורה אישית נמוכה (IPE200 מול IPE400 הכללית): הקושרת בתוך הווב של הרדודה — לא בשפה/אגף התחתון', () => {
    const a = build('IPE200');
    expect(a.rr.profile).toBe('IPE200');
    const sh = getProfile('IPE200'), h = sh.props.h, tf = sh.dims.tf ?? 8;
    for (const v of [...a.depth0, ...a.depth1]) {
      expect(v - a.leg / 2).toBeGreaterThan(tf - 1); // לא עולה על האגף העליון
      expect(v + a.leg / 2).toBeLessThan(h - tf + 1); // לא יורד לתוך האגף התחתון
    }
  });
  it('RBD-03 המישור זהה בשני צדי המפתח (קושרת אחת, לא שבורה בין הקורות)', () => {
    const a = build('IPE200');
    expect(Math.abs(a.depth0[0]! - a.depth1[0]!)).toBeLessThan(2);
  });
});
