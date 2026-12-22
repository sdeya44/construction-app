
// הנחות: המתאר הוא מצולע פשוט וסגור במשתמע.
// כיוון עומס תקין מנורמל לפני השימוש.
// חורים מחוץ למתאר אינם משתתפים בבדיקות זוגיות.
// בשוויון בין שכנים קרובים נבחר האינדקס הקטן ביותר.

import { ok, fail, checkPoly } from '../kernel';
import type { Poly, Result, RuleSource, Vec2 } from '../kernel';

export interface BoltRuleTable {
  source: RuleSource;
  e1Min: number;
  e2Min: number;
  p1Min: number;
  p2Min: number;
  edgeMaxExposedK: number;
  edgeMaxExposedAdd: number;
  pitchMaxK: number;
  pitchMaxAbs: number;
  clearance: readonly {
    upTo: number;
    clearance: number;
  }[];
}

export interface BoltGroupInput {
  d: number;
  d0: number;
  t: number;
  exposed: boolean;
  holes: readonly Vec2[];
  outline: Poly;
  loadDir?: Vec2;
  table: BoltRuleTable;
}

export type BoltViolationCode =
  | 'S1-EDGE-MIN'
  | 'S1-EDGE-MAX'
  | 'S1-PITCH1-MIN'
  | 'S1-PITCH2-MIN'
  | 'S1-PITCH-MAX'
  | 'S1-OUTSIDE';

export interface BoltViolation {
  code: BoltViolationCode;
  hole: number;
  other?: number;
  measured: number;
  limit: number;
  text: string;
}

const EPS = 1e-9;

const positive = (n: number): boolean =>
  Number.isFinite(n) && n > 0;

const nonNegative = (n: number): boolean =>
  Number.isFinite(n) && n >= 0;

const finitePoint = (p: Vec2): boolean =>
  Number.isFinite(p[0]) && Number.isFinite(p[1]);

const below = (a: number, b: number): boolean =>
  a < b - EPS;

const above = (a: number, b: number): boolean =>
  a > b + EPS;

const fmt = (n: number): string =>
  String(Number(n.toFixed(6)));

function validateTable(table: BoltRuleTable): string | null {
  const source = table.source;

  if (
    !source ||
    !source.standard.trim() ||
    !source.edition.trim() ||
    !source.clause.trim()
  ) {
    return 'חסר מקור לטבלת הכללים';
  }

  const positiveValues = [
    table.e1Min,
    table.e2Min,
    table.p1Min,
    table.p2Min,
    table.pitchMaxK,
    table.pitchMaxAbs,
  ];

  if (
    !positiveValues.every(positive) ||
    !nonNegative(table.edgeMaxExposedK) ||
    !nonNegative(table.edgeMaxExposedAdd)
  ) {
    return 'טבלת הכללים מכילה ערכים לא תקינים';
  }

  if (table.clearance.length === 0) {
    return 'טבלת רווחי החורים ריקה';
  }

  let previous = 0;

  for (const row of table.clearance) {
    if (
      !positive(row.upTo) ||
      !nonNegative(row.clearance) ||
      row.upTo <= previous
    ) {
      return 'טבלת רווחי החורים אינה תקינה או אינה ממוינת';
    }

    previous = row.upTo;
  }

  return null;
}

export function holeDiameter(
  d: number,
  table: BoltRuleTable
): Result<number> {
  if (!positive(d)) {
    return fail('S1-D', 'קוטר הבורג חייב להיות חיובי וסופי');
  }

  const tableError = validateTable(table);

  if (tableError !== null) {
    return fail('S1-TABLE', tableError);
  }

  const row = table.clearance.find(
    (entry) => d <= entry.upTo
  );

  if (!row) {
    return fail(
      'S1-TABLE',
      'קוטר הבורג אינו מכוסה בטבלת רווחי החורים'
    );
  }

  const diameter = d + row.clearance;

  if (!positive(diameter)) {
    return fail('S1-TABLE', 'קוטר החור המחושב אינו תקין');
  }

  return ok(diameter);
}

// מרחק מנקודה לקטע סופי.
function pointSegmentDistance(
  p: Vec2,
  a: Vec2,
  b: Vec2
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);

  if (length === 0) {
    return Math.hypot(
      p[0] - a[0],
      p[1] - a[1]
    );
  }

  const ux = dx / length;
  const uy = dy / length;

  const projection =
    (p[0] - a[0]) * ux +
    (p[1] - a[1]) * uy;

  const s = Math.max(0, Math.min(length, projection));

  return Math.hypot(
    p[0] - (a[0] + s * ux),
    p[1] - (a[1] + s * uy)
  );
}

// בדיקת זוגיות ומרחק שפה באותו מעבר.
function locatePoint(
  p: Vec2,
  outline: Poly
): { inside: boolean; distance: number } {
  let inside = false;
  let distance = Infinity;

  const pts = outline.pts;

  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];

    distance = Math.min(
      distance,
      pointSegmentDistance(p, a, b)
    );

    if ((a[1] > p[1]) !== (b[1] > p[1])) {
      const x =
        a[0] +
        ((p[1] - a[1]) / (b[1] - a[1])) *
          (b[0] - a[0]);

      if (p[0] < x) {
        inside = !inside;
      }
    }
  }

  return {
    inside: inside && distance > EPS,
    distance,
  };
}

function violation(
  code: BoltViolationCode,
  hole: number,
  measured: number,
  limit: number,
  other?: number
): BoltViolation {
  const prefix =
    other === undefined
      ? `חור ${hole + 1}`
      : `חורים ${hole + 1} ו-${other + 1}`;

  let description: string;

  switch (code) {
    case 'S1-EDGE-MIN':
      description = 'מרחק שפה קטן מהמינימום';
      break;

    case 'S1-EDGE-MAX':
      description = 'מרחק שפה גדול מהמקסימום';
      break;

    case 'S1-PITCH1-MIN':
      description = 'מרחק מרכזים בשורה קטן מהמינימום';
      break;

    case 'S1-PITCH2-MIN':
      description = 'מרחק מרכזים ניצב קטן מהמינימום';
      break;

    case 'S1-PITCH-MAX':
      description = 'מרחק מרכזים גדול מהמקסימום';
      break;

    case 'S1-OUTSIDE':
      description = 'מרכז החור נמצא על השפה או מחוץ למתאר';
      break;
  }

  const text =
    code === 'S1-OUTSIDE'
      ? `${prefix}: ${description}`
      : `${prefix}: ${description}. נמדד ${fmt(measured)} מ"מ, גבול ${fmt(limit)} מ"מ`;

  if (other === undefined) {
    return { code, hole, measured, limit, text };
  }

  return { code, hole, other, measured, limit, text };
}

export function checkBoltGroup(
  input: BoltGroupInput
): Result<BoltViolation[]> {
  const {
    d,
    d0,
    t,
    exposed,
    holes,
    outline,
    loadDir,
    table,
  } = input;

  if (!positive(d)) {
    return fail('S1-D', 'קוטר הבורג אינו תקין');
  }

  if (!positive(d0) || d0 < d) {
    return fail('S1-D0', 'קוטר החור אינו תקין');
  }

  if (!positive(t)) {
    return fail('S1-T', 'עובי הפלטה חייב להיות חיובי וסופי');
  }

  const tableError = validateTable(table);

  if (tableError !== null) {
    return fail('S1-TABLE', tableError);
  }

  const polyErrors = checkPoly(outline);

  if (polyErrors.length > 0) {
    return fail(
      'S1-POLY',
      polyErrors.map((error) => error.text).join('; ')
    );
  }

  if (outline.bulge.some((b) => b !== 0)) {
    return fail('S1-ARC', 'מתאר הכולל קשתות אינו נתמך');
  }

  if (!holes.every(finitePoint)) {
    return fail('S1-HOLE', 'מרכז חור מכיל ערך לא סופי');
  }

  let direction: Vec2 | undefined;

  if (loadDir !== undefined) {
    if (!finitePoint(loadDir)) {
      return fail('S1-LOADDIR', 'כיוון העומס אינו תקין');
    }

    const length = Math.hypot(loadDir[0], loadDir[1]);

    if (!positive(length)) {
      return fail('S1-LOADDIR', 'כיוון העומס אינו תקין');
    }

    direction = [
      loadDir[0] / length,
      loadDir[1] / length,
    ];
  }

  const edgeMin = Math.max(table.e1Min, table.e2Min) * d0;

  const edgeMax =
    table.edgeMaxExposedK * t +
    table.edgeMaxExposedAdd;

  const pitch1Min = table.p1Min * d0;
  const pitch2Min = table.p2Min * d0;

  const pitchMax = Math.min(
    table.pitchMaxK * t,
    table.pitchMaxAbs
  );

  const limits = [
    edgeMin,
    edgeMax,
    pitch1Min,
    pitch2Min,
    pitchMax,
  ];

  if (!limits.every(Number.isFinite)) {
    return fail('S1-TABLE', 'גבולות הבדיקה אינם סופיים');
  }

  const violations: BoltViolation[] = [];
  const valid: number[] = [];

  // בדיקת מיקום ומרחקי שפה.
  for (let i = 0; i < holes.length; i++) {
    const location = locatePoint(holes[i], outline);

    if (!Number.isFinite(location.distance)) {
      return fail('S1-GEOM', 'מרחק השפה המחושב אינו סופי');
    }

    if (!location.inside) {
      violations.push(
        violation('S1-OUTSIDE', i, location.distance, 0)
      );
      continue;
    }

    valid.push(i);

    if (below(location.distance, edgeMin)) {
      violations.push(
        violation(
          'S1-EDGE-MIN',
          i,
          location.distance,
          edgeMin
        )
      );
    }

    if (exposed && above(location.distance, edgeMax)) {
      violations.push(
        violation(
          'S1-EDGE-MAX',
          i,
          location.distance,
          edgeMax
        )
      );
    }
  }

  const nearestIndex: number[] =
    new Array<number>(holes.length).fill(-1);

  const nearestDistance: number[] =
    new Array<number>(holes.length).fill(Infinity);

  function updateNearest(
    i: number,
    j: number,
    distance: number
  ): void {
    if (
      distance < nearestDistance[i] ||
      (
        distance === nearestDistance[i] &&
        j < nearestIndex[i]
      )
    ) {
      nearestIndex[i] = j;
      nearestDistance[i] = distance;
    }
  }

  // מינימום לכל זוג, ומציאת שכן קרוב באותו מעבר.
  for (let a = 0; a < valid.length; a++) {
    const i = valid[a];

    for (let b = a + 1; b < valid.length; b++) {
      const j = valid[b];

      const dx = holes[j][0] - holes[i][0];
      const dy = holes[j][1] - holes[i][1];

      const distance = Math.hypot(dx, dy);

      if (!Number.isFinite(distance)) {
        return fail('S1-GEOM', 'מרחק המרכזים אינו סופי');
      }

      if (exposed) {
        updateNearest(i, j, distance);
        updateNearest(j, i, distance);
      }

      let measured = distance;
      let limit = pitch1Min;
      let code: BoltViolationCode = 'S1-PITCH1-MIN';

      if (direction !== undefined) {
        const longitudinal = Math.abs(
          dx * direction[0] +
          dy * direction[1]
        );

        if (below(longitudinal, 0.5 * d0)) {
          measured = Math.abs(
            -dx * direction[1] +
            dy * direction[0]
          );

          limit = pitch2Min;
          code = 'S1-PITCH2-MIN';
        }
      }

      if (below(measured, limit)) {
        violations.push(
          violation(code, i, measured, limit, j)
        );
      }
    }
  }

  // מקסימום נבדק רק מול השכן הקרוב ביותר.
  if (exposed) {
    const reported = new Set<string>();

    for (const i of valid) {
      const j = nearestIndex[i];

      if (j < 0 || !above(nearestDistance[i], pitchMax)) {
        continue;
      }

      const first = Math.min(i, j);
      const second = Math.max(i, j);
      const key = `${first}:${second}`;

      if (reported.has(key)) {
        continue;
      }

      reported.add(key);

      violations.push(
        violation(
          'S1-PITCH-MAX',
          first,
          nearestDistance[i],
          pitchMax,
          second
        )
      );
    }
  }

  violations.sort((a, b) => {
    if (a.hole !== b.hole) {
      return a.hole - b.hole;
    }

    if (a.code !== b.code) {
      return a.code < b.code ? -1 : 1;
    }

    return (a.other ?? -1) - (b.other ?? -1);
  });

  return ok(violations);
}
