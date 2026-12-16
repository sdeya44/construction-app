
// הנחות:
// סדר קדימות השגיאות חל על כלל הווריאנטים, ובכל בדיקה לפי סדר הקלט.
// מתאר בן שתי נקודות מותר במפורש לפי חוזה S12.
// השוואת גבול הסבולת כוללת תיקון מזערי לשגיאות נקודה צפה.
// חתימה קנונית אינה תחליף להשוואה באמצעות סבולת.

import { ok, fail } from '../kernel';
import type { Poly, Result, Vec3 } from '../kernel';

export interface PlateSig {
  kind: 'plate';
  id: string;
  t: number;
  origin: Vec3;
  x: Vec3;
  z: Vec3;
  poly: Poly;
}

export interface BoltSig {
  kind: 'bolt';
  id: string;
  d: number;
  grade: string;
  p: Vec3;
  axis: Vec3;
  length: number;
}

export interface WeldSig {
  kind: 'weld';
  id: string;
  type: 'fillet' | 'butt';
  a: number;
  length: number;
  from: Vec3;
  to: Vec3;
}

export type PartSig = PlateSig | BoltSig | WeldSig;

export interface VariantSig {
  id: string;
  parts: readonly PartSig[];
}

export interface FieldDiff {
  path: string;
  a: string | number;
  b: string | number;
  delta?: number;
}

export interface PartDiff {
  id: string;
  kind: PartSig['kind'];
  changes: FieldDiff[];
}

export interface VariantDiff {
  same: boolean;
  added: string[];
  removed: string[];
  changed: PartDiff[];
  maxDelta: number;
}

export interface DiffOptions {
  tol?: number;
}

const DEFAULT_TOL = 0.1;
const DIRECTION_TOL = 1e-4;

function compareId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function finiteVector(v: readonly number[]): boolean {
  return v.every(Number.isFinite);
}

function finitePart(p: PartSig): boolean {
  switch (p.kind) {
    case 'plate':
      return (
        Number.isFinite(p.t) &&
        finiteVector(p.origin) &&
        finiteVector(p.x) &&
        finiteVector(p.z) &&
        p.poly.pts.every(finiteVector) &&
        p.poly.bulge.every(Number.isFinite)
      );

    case 'bolt':
      return (
        Number.isFinite(p.d) &&
        finiteVector(p.p) &&
        finiteVector(p.axis) &&
        Number.isFinite(p.length)
      );

    case 'weld':
      return (
        Number.isFinite(p.a) &&
        Number.isFinite(p.length) &&
        finiteVector(p.from) &&
        finiteVector(p.to)
      );
  }
}

// בדיקת תקינות לפי סדר הקדימות המחייב.
function validate(
  vs: readonly VariantSig[],
  tol: number,
  checkVariantIds: boolean
): Result<void> {
  for (const v of vs) {
    for (const p of v.parts) {
      if (!finitePart(p)) {
        return fail(
          'S12-NUM',
          `ערך מספרי לא סופי בחלק ${p.id}, בווריאנט ${v.id}`
        );
      }
    }
  }

  if (!Number.isFinite(tol) || tol <= 0) {
    return fail(
      'S12-TOL',
      'הסבולת חייבת להיות מספר סופי וחיובי'
    );
  }

  for (const v of vs) {
    const ids = new Set<string>();

    for (const p of v.parts) {
      if (ids.has(p.id)) {
        return fail(
          'S12-DUP',
          `מזהה חלק כפול ${p.id} בווריאנט ${v.id}`
        );
      }

      ids.add(p.id);
    }
  }

  for (const v of vs) {
    for (const p of v.parts) {
      if (
        p.kind === 'plate' &&
        (
          p.poly.pts.length < 2 ||
          p.poly.bulge.length !== p.poly.pts.length
        )
      ) {
        return fail(
          'S12-POLY',
          `מתאר לא תקין בפלטה ${p.id}, בווריאנט ${v.id}`
        );
      }
    }
  }

  if (checkVariantIds) {
    const ids = new Set<string>();

    for (const v of vs) {
      if (ids.has(v.id)) {
        return fail(
          'S12-DUPV',
          `מזהה וריאנט כפול ${v.id}`
        );
      }

      ids.add(v.id);
    }
  }

  return ok(undefined);
}

// תיקון שגיאת ייצוג בגבול הסבולת בלבד.
function withinTolerance(
  a: number,
  b: number,
  tol: number
): boolean {
  const delta = Math.abs(b - a);

  if (delta <= tol) {
    return true;
  }

  if (!Number.isFinite(delta)) {
    return false;
  }

  const epsilon = Math.min(
    Number.EPSILON * Math.max(Math.abs(a), Math.abs(b), tol),
    tol * 1e-9
  );

  return delta - tol <= epsilon;
}

function compareNumber(
  changes: FieldDiff[],
  path: string,
  a: number,
  b: number,
  tol: number
): void {
  if (!withinTolerance(a, b, tol)) {
    changes.push({
      path,
      a,
      b,
      delta: Math.abs(b - a)
    });
  }
}

function compareString(
  changes: FieldDiff[],
  path: string,
  a: string,
  b: string
): void {
  if (a !== b) {
    changes.push({ path, a, b });
  }
}

function compareVector(
  changes: FieldDiff[],
  path: string,
  a: Vec3,
  b: Vec3,
  tol: number
): void {
  compareNumber(changes, `${path}.x`, a[0], b[0], tol);
  compareNumber(changes, `${path}.y`, a[1], b[1], tol);
  compareNumber(changes, `${path}.z`, a[2], b[2], tol);
}

function comparePoly(
  changes: FieldDiff[],
  a: Poly,
  b: Poly,
  tol: number
): void {
  const n = a.pts.length;

  if (n !== b.pts.length) {
    changes.push({
      path: 'poly.n',
      a: n,
      b: b.pts.length,
      delta: Math.abs(b.pts.length - n)
    });

    return;
  }

  for (let i = 0; i < n; i++) {
    compareNumber(
      changes,
      `poly.pts[${i}].x`,
      a.pts[i][0],
      b.pts[i][0],
      tol
    );

    compareNumber(
      changes,
      `poly.pts[${i}].y`,
      a.pts[i][1],
      b.pts[i][1],
      tol
    );
  }

  for (let i = 0; i < n; i++) {
    compareNumber(
      changes,
      `poly.bulge[${i}]`,
      a.bulge[i],
      b.bulge[i],
      DIRECTION_TOL
    );
  }
}

function comparePart(
  a: PartSig,
  b: PartSig,
  tol: number
): FieldDiff[] {
  const changes: FieldDiff[] = [];

  if (a.kind !== b.kind) {
    return [{
      path: 'kind',
      a: a.kind,
      b: b.kind
    }];
  }

  if (a.kind === 'plate' && b.kind === 'plate') {
    compareNumber(changes, 't', a.t, b.t, tol);

    compareVector(
      changes, 'origin', a.origin, b.origin, tol
    );

    compareVector(
      changes, 'x', a.x, b.x, DIRECTION_TOL
    );

    compareVector(
      changes, 'z', a.z, b.z, DIRECTION_TOL
    );

    comparePoly(changes, a.poly, b.poly, tol);

  } else if (a.kind === 'bolt' && b.kind === 'bolt') {
    compareNumber(changes, 'd', a.d, b.d, tol);
    compareString(changes, 'grade', a.grade, b.grade);
    compareVector(changes, 'p', a.p, b.p, tol);

    compareVector(
      changes, 'axis', a.axis, b.axis, DIRECTION_TOL
    );

    compareNumber(
      changes, 'length', a.length, b.length, tol
    );

  } else if (a.kind === 'weld' && b.kind === 'weld') {
    compareString(changes, 'type', a.type, b.type);
    compareNumber(changes, 'a', a.a, b.a, tol);

    compareNumber(
      changes, 'length', a.length, b.length, tol
    );

    compareVector(changes, 'from', a.from, b.from, tol);
    compareVector(changes, 'to', a.to, b.to, tol);
  }

  return changes;
}

function indexParts(v: VariantSig): Map<string, PartSig> {
  const parts = new Map<string, PartSig>();

  for (const p of v.parts) {
    parts.set(p.id, p);
  }

  return parts;
}

export function diffVariants(
  a: VariantSig,
  b: VariantSig,
  o?: DiffOptions
): Result<VariantDiff> {
  const tol = o?.tol ?? DEFAULT_TOL;
  const validation = validate([a, b], tol, false);

  if (!validation.ok) {
    return validation;
  }

  const mapA = indexParts(a);
  const mapB = indexParts(b);

  const added: string[] = [];
  const removed: string[] = [];
  const changed: PartDiff[] = [];

  let maxDelta = 0;

  for (const [id, partA] of mapA) {
    const partB = mapB.get(id);

    if (partB === undefined) {
      removed.push(id);
      continue;
    }

    const changes = comparePart(partA, partB, tol);

    if (changes.length > 0) {
      changed.push({
        id,
        kind: partA.kind,
        changes
      });

      for (const change of changes) {
        if (change.delta !== undefined) {
          maxDelta = Math.max(maxDelta, change.delta);
        }
      }
    }
  }

  for (const id of mapB.keys()) {
    if (!mapA.has(id)) {
      added.push(id);
    }
  }

  added.sort(compareId);
  removed.sort(compareId);
  changed.sort((a, b) => compareId(a.id, b.id));

  return ok({
    same:
      added.length === 0 &&
      removed.length === 0 &&
      changed.length === 0,
    added,
    removed,
    changed,
    maxDelta
  });
}

// בדיקת זהות עם עצירה מוקדמת, לאחר אימות הקלט.
function sameParts(
  a: ReadonlyMap<string, PartSig>,
  b: ReadonlyMap<string, PartSig>,
  tol: number
): boolean {
  if (a.size !== b.size) {
    return false;
  }

  for (const [id, partA] of a) {
    const partB = b.get(id);

    if (
      partB === undefined ||
      comparePart(partA, partB, tol).length !== 0
    ) {
      return false;
    }
  }

  return true;
}

export function groupIdentical(
  vs: readonly VariantSig[],
  o?: DiffOptions
): Result<string[][]> {
  const tol = o?.tol ?? DEFAULT_TOL;
  const validation = validate(vs, tol, true);

  if (!validation.ok) {
    return validation;
  }

  const groups: string[][] = [];
  const representatives: Map<string, PartSig>[] = [];

  for (const v of vs) {
    const parts = indexParts(v);
    let groupIndex = -1;

    for (let i = 0; i < representatives.length; i++) {
      if (sameParts(representatives[i], parts, tol)) {
        groupIndex = i;
        break;
      }
    }

    if (groupIndex === -1) {
      representatives.push(parts);
      groups.push([v.id]);
    } else {
      groups[groupIndex].push(v.id);
    }
  }

  return ok(groups);
}

// עיגול לשלוש ספרות ללא גלישה בכפל מספרים גדולים.
function round3(n: number): number {
  const rounded = Number(n.toFixed(3));

  return Object.is(rounded, -0) ? 0 : rounded;
}

function roundVector(v: Vec3): Vec3 {
  return [
    round3(v[0]),
    round3(v[1]),
    round3(v[2])
  ];
}

function canonicalPart(p: PartSig): PartSig {
  switch (p.kind) {
    case 'plate':
      return {
        kind: 'plate',
        id: p.id,
        t: round3(p.t),
        origin: roundVector(p.origin),
        x: roundVector(p.x),
        z: roundVector(p.z),
        poly: {
          pts: p.poly.pts.map(
            (q): readonly [number, number] => [
              round3(q[0]),
              round3(q[1])
            ]
          ),
          bulge: p.poly.bulge.map(round3)
        }
      };

    case 'bolt':
      return {
        kind: 'bolt',
        id: p.id,
        d: round3(p.d),
        grade: p.grade,
        p: roundVector(p.p),
        axis: roundVector(p.axis),
        length: round3(p.length)
      };

    case 'weld':
      return {
        kind: 'weld',
        id: p.id,
        type: p.type,
        a: round3(p.a),
        length: round3(p.length),
        from: roundVector(p.from),
        to: roundVector(p.to)
      };
  }
}

export function signature(
  v: VariantSig
): Result<string> {
  const validation = validate([v], DEFAULT_TOL, false);

  if (!validation.ok) {
    return validation;
  }

  const parts = [...v.parts]
    .sort((a, b) => compareId(a.id, b.id))
    .map(canonicalPart);

  return ok(JSON.stringify({ parts }));
}
