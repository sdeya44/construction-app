
// הנחות:
// עיגול בעל שתי נקודות ושתי קשתות תקין לפי חוזה S2.
// קיטום ועיגול אינם מאפשרים רגליים חופפות.
// היסט אינו מפצל מתאר למספר מתארים.

import type { Poly, Result, Vec2 } from '../kernel';
import { ok, fail, polyOf } from '../kernel';

const EPS = 1e-9;
const TAU = 2 * Math.PI;

const add = (a: Vec2, b: Vec2): Vec2 =>
  [a[0] + b[0], a[1] + b[1]];

const sub = (a: Vec2, b: Vec2): Vec2 =>
  [a[0] - b[0], a[1] - b[1]];

const mul = (a: Vec2, k: number): Vec2 =>
  [a[0] * k, a[1] * k];

const dot = (a: Vec2, b: Vec2): number =>
  a[0] * b[0] + a[1] * b[1];

const cross = (a: Vec2, b: Vec2): number =>
  a[0] * b[1] - a[1] * b[0];

const len = (a: Vec2): number =>
  Math.hypot(a[0], a[1]);

const dist = (a: Vec2, b: Vec2): number =>
  len(sub(a, b));

const unit = (a: Vec2): Vec2 =>
  mul(a, 1 / len(a));

const left = (a: Vec2): Vec2 =>
  [-a[1], a[0]];

const right = (a: Vec2): Vec2 =>
  [a[1], -a[0]];

const finite = (v: number): boolean =>
  Number.isFinite(v);

const finitePoint = (p: Vec2): boolean =>
  finite(p[0]) && finite(p[1]);

const normalizeAngle = (a: number): number =>
  ((a % TAU) + TAU) % TAU;

interface Arc {
  center: Vec2;
  radius: number;
  theta: number;
  start: number;
}

function arcOf(a: Vec2, b: Vec2, bulge: number): Arc {
  const chord = sub(b, a);
  const theta = 4 * Math.atan(bulge);

  const radius =
    len(chord) * (1 + bulge * bulge) /
    (4 * Math.abs(bulge));

  const center = add(
    add(a, mul(chord, 0.5)),
    mul(left(chord), (1 / bulge - bulge) / 4)
  );

  return {
    center,
    radius,
    theta,
    start: Math.atan2(
      a[1] - center[1],
      a[0] - center[0]
    )
  };
}

function angleOnArc(angle: number, arc: Arc): boolean {
  const delta = arc.theta > 0
    ? normalizeAngle(angle - arc.start)
    : normalizeAngle(arc.start - angle);

  return delta <= Math.abs(arc.theta) + EPS;
}

function validate(
  p: Poly,
  straight: boolean,
  ccw: boolean
): Result<true> {
  const n = p.pts.length;

  if (
    p.pts.some(q => !finitePoint(q)) ||
    p.bulge.some(b => !finite(b))
  ) {
    return fail('S2-NUM', 'ערך לא סופי במתאר');
  }

  if (p.bulge.length !== n) {
    return fail('S2-LEN', 'מספר הקשתות אינו תואם למספר הנקודות');
  }

  if (straight && p.bulge.some(b => b !== 0)) {
    return fail('S2-ARC', 'הפעולה אינה תומכת במתאר עם קשתות');
  }

  if (n < 3) {
    return fail('S2-LEN', 'נדרשות לפחות שלוש נקודות');
  }

  for (let i = 0; i < n; i++) {
    if (dist(p.pts[i], p.pts[(i + 1) % n]) <= EPS) {
      return fail(
        'S2-DEGENERATE',
        `קטע באורך אפס בקודקוד ${i + 1}`
      );
    }
  }

  if (ccw && polyArea(p) <= EPS) {
    return fail('S2-ORIENT', 'נדרש מתאר נגד כיוון השעון');
  }

  return ok(true);
}

export function rectPoly(w: number, h: number): Result<Poly> {
  if (!finite(w) || !finite(h) || w <= 0 || h <= 0) {
    return fail('S2-DIM', 'מידות המלבן חייבות להיות חיוביות וסופיות');
  }

  return ok(polyOf([
    [0, 0],
    [w, 0],
    [w, h],
    [0, h]
  ]));
}

export function circlePoly(r: number): Result<Poly> {
  if (!finite(r)) {
    return fail('S2-NUM', 'רדיוס העיגול אינו סופי');
  }

  if (r <= 0) {
    return fail('S2-DIM', 'רדיוס העיגול חייב להיות חיובי');
  }

  return ok({
    pts: [[-r, 0], [r, 0]],
    bulge: [1, 1]
  });
}

export function polyArea(p: Poly): number {
  let area = 0;
  const n = p.pts.length;

  if (n === 0) return 0;

  const origin = p.pts[0];

  for (let i = 0; i < n; i++) {
    const a = p.pts[i];
    const b = p.pts[(i + 1) % n];
    const bulge = p.bulge[i];

    area += cross(sub(a, origin), sub(b, origin)) / 2;

    if (bulge !== 0) {
      const arc = arcOf(a, b, bulge);
      const t = arc.theta;

      // פיתוח טיילור למניעת ביטול ספרות בקשת קטנה.
      const segment = Math.abs(t) < 1e-3
        ? t * t * t *
          (1 / 6 - t * t / 120 + t ** 4 / 5040)
        : t - Math.sin(t);

      area += arc.radius ** 2 * segment / 2;
    }
  }

  return area;
}

export function polyPerimeter(p: Poly): number {
  let total = 0;
  const n = p.pts.length;

  for (let i = 0; i < n; i++) {
    const a = p.pts[i];
    const b = p.pts[(i + 1) % n];
    const bulge = p.bulge[i];

    if (bulge === 0) {
      total += dist(a, b);
    } else {
      const arc = arcOf(a, b, bulge);
      total += arc.radius * Math.abs(arc.theta);
    }
  }

  return total;
}

export function polyBounds(
  p: Poly
): { min: Vec2; max: Vec2 } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (q: Vec2): void => {
    minX = Math.min(minX, q[0]);
    minY = Math.min(minY, q[1]);
    maxX = Math.max(maxX, q[0]);
    maxY = Math.max(maxY, q[1]);
  };

  const n = p.pts.length;

  for (let i = 0; i < n; i++) {
    const a = p.pts[i];
    const b = p.pts[(i + 1) % n];

    include(a);

    if (p.bulge[i] === 0) continue;

    const arc = arcOf(a, b, p.bulge[i]);
    const [cx, cy] = arc.center;
    const r = arc.radius;

    const extrema: readonly {
      angle: number;
      point: Vec2;
    }[] = [
      { angle: 0, point: [cx + r, cy] },
      { angle: Math.PI / 2, point: [cx, cy + r] },
      { angle: Math.PI, point: [cx - r, cy] },
      { angle: 3 * Math.PI / 2, point: [cx, cy - r] }
    ];

    for (const e of extrema) {
      if (angleOnArc(e.angle, arc)) {
        include(e.point);
      }
    }
  }

  return {
    min: [minX, minY],
    max: [maxX, maxY]
  };
}

function orient(a: Vec2, b: Vec2, c: Vec2): number {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const v = cross(ab, ac);
  const tol = EPS * len(ab);

  return v > tol ? 1 : v < -tol ? -1 : 0;
}

function onSegment(a: Vec2, b: Vec2, q: Vec2): boolean {
  return (
    orient(a, b, q) === 0 &&
    q[0] >= Math.min(a[0], b[0]) - EPS &&
    q[0] <= Math.max(a[0], b[0]) + EPS &&
    q[1] >= Math.min(a[1], b[1]) - EPS &&
    q[1] <= Math.max(a[1], b[1]) + EPS
  );
}

function intersects(
  a: Vec2,
  b: Vec2,
  c: Vec2,
  d: Vec2
): boolean {
  if (
    Math.max(a[0], b[0]) + EPS < Math.min(c[0], d[0]) ||
    Math.max(c[0], d[0]) + EPS < Math.min(a[0], b[0]) ||
    Math.max(a[1], b[1]) + EPS < Math.min(c[1], d[1]) ||
    Math.max(c[1], d[1]) + EPS < Math.min(a[1], b[1])
  ) {
    return false;
  }

  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);

  if (o1 * o2 < 0 && o3 * o4 < 0) return true;

  return (
    (o1 === 0 && onSegment(a, b, c)) ||
    (o2 === 0 && onSegment(a, b, d)) ||
    (o3 === 0 && onSegment(c, d, a)) ||
    (o4 === 0 && onSegment(c, d, b))
  );
}

export function isSimple(p: Poly): Result<boolean> {
  const valid = validate(p, true, false);
  if (!valid.ok) return valid;

  const n = p.pts.length;

  for (let i = 0; i < n; i++) {
    const a = p.pts[i];
    const b = p.pts[(i + 1) % n];
    const c = p.pts[(i + 2) % n];

    // מניעת חפיפה בין קטעים סמוכים בכיוונים הפוכים.
    if (
      orient(a, b, c) === 0 &&
      dot(sub(b, a), sub(c, b)) < 0
    ) {
      return ok(false);
    }

    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;

      if (intersects(
        a,
        b,
        p.pts[j],
        p.pts[(j + 1) % n]
      )) {
        return ok(false);
      }
    }
  }

  return ok(true);
}

function validateEditable(p: Poly): Result<true> {
  const valid = validate(p, true, true);
  if (!valid.ok) return valid;

  const simple = isSimple(p);
  if (!simple.ok) return simple;

  if (!simple.value) {
    return fail('S2-SELF', 'המתאר מכיל חיתוך עצמי');
  }

  return ok(true);
}

function cornerOperation(
  p: Poly,
  values: readonly number[],
  rounded: boolean
): Result<Poly> {
  if (values.some(v => !finite(v))) {
    return fail('S2-NUM', 'ערך לא סופי במידות הפינות');
  }

  const valid = validateEditable(p);
  if (!valid.ok) return valid;

  const n = p.pts.length;

  if (values.length !== n) {
    return fail('S2-LEN', 'מספר המידות אינו תואם למספר הקודקודים');
  }

  const legs: number[] = [];
  const arcs: number[] = [];

  for (let i = 0; i < n; i++) {
    const value = values[i];

    if (value < 0) {
      return fail('S2-DIM', `מידה שלילית בקודקוד ${i + 1}`);
    }

    if (value === 0) {
      legs.push(0);
      arcs.push(0);
      continue;
    }

    const prev = p.pts[(i + n - 1) % n];
    const curr = p.pts[i];
    const next = p.pts[(i + 1) % n];

    const incoming = unit(sub(curr, prev));
    const outgoing = unit(sub(next, curr));

    const turn = Math.atan2(
      cross(incoming, outgoing),
      dot(incoming, outgoing)
    );

    if (
      Math.abs(turn) <= EPS ||
      Math.PI - Math.abs(turn) <= EPS
    ) {
      return fail(
        'S2-DEGENERATE',
        `לא ניתן לעבד את קודקוד ${i + 1}`
      );
    }

    const leg = rounded
      ? value * Math.tan(Math.abs(turn) / 2)
      : value;

    if (!finite(leg)) {
      return fail('S2-NUM', `מידה לא סופית בקודקוד ${i + 1}`);
    }

    legs.push(leg);
    arcs.push(rounded ? Math.tan(turn / 4) : 0);
  }

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const edgeLength = dist(p.pts[i], p.pts[j]);

    if (legs[i] + legs[j] > edgeLength + EPS) {
      return fail(
        'S2-TOO-BIG',
        `המידה גדולה מדי בקודקוד ${i + 1} או ${j + 1}`
      );
    }
  }

  const pts: Vec2[] = [];
  const bulge: number[] = [];

  const append = (q: Vec2, b: number): void => {
    const last = pts.length - 1;

    // איחוד נקודות משיק שנפגשות בדיוק.
    if (last >= 0 && dist(pts[last], q) <= EPS) {
      bulge[last] = b;
      return;
    }

    pts.push(q);
    bulge.push(b);
  };

  for (let i = 0; i < n; i++) {
    const prev = p.pts[(i + n - 1) % n];
    const curr = p.pts[i];
    const next = p.pts[(i + 1) % n];

    if (legs[i] === 0) {
      append([curr[0], curr[1]], 0);
      continue;
    }

    const q1 = add(
      curr,
      mul(unit(sub(prev, curr)), legs[i])
    );

    const q2 = add(
      curr,
      mul(unit(sub(next, curr)), legs[i])
    );

    append(q1, arcs[i]);
    append(q2, 0);
  }

  if (
    pts.length > 1 &&
    dist(pts[0], pts[pts.length - 1]) <= EPS
  ) {
    pts.pop();
    bulge.pop();
  }

  if (pts.some(q => !finitePoint(q))) {
    return fail('S2-NUM', 'התקבל ערך לא סופי במתאר');
  }

  const result: Poly = { pts, bulge };

  if (pts.length < 2 || polyArea(result) <= EPS) {
    return fail('S2-COLLAPSE', 'המתאר קרס לאחר עיבוד הפינות');
  }

  if (!rounded) {
    const simple = isSimple(result);

    if (!simple.ok || !simple.value) {
      return fail('S2-SELF', 'הקיטום יצר מתאר לא פשוט');
    }
  }

  return ok(result);
}

export function chamferCorners(
  p: Poly,
  ch: readonly number[]
): Result<Poly> {
  return cornerOperation(p, ch, false);
}

export function filletCorners(
  p: Poly,
  r: readonly number[]
): Result<Poly> {
  return cornerOperation(p, r, true);
}

function lineIntersection(
  a: Vec2,
  u: Vec2,
  b: Vec2,
  v: Vec2
): Vec2 | undefined {
  const denominator = cross(u, v);

  if (Math.abs(denominator) <= EPS) {
    return undefined;
  }

  const t = cross(sub(b, a), v) / denominator;
  return add(a, mul(u, t));
}

export function offsetPoly(
  p: Poly,
  d: number
): Result<Poly> {
  if (!finite(d)) {
    return fail('S2-NUM', 'מרחק ההיסט אינו סופי');
  }

  const valid = validateEditable(p);
  if (!valid.ok) return valid;

  const n = p.pts.length;

  if (d === 0) {
    return ok(polyOf(
      p.pts.map((q): Vec2 => [q[0], q[1]])
    ));
  }

  const dirs: Vec2[] = [];
  const shifted: Vec2[] = [];
  const pts: Vec2[] = [];

  for (let i = 0; i < n; i++) {
    const direction = unit(
      sub(p.pts[(i + 1) % n], p.pts[i])
    );

    dirs.push(direction);
    shifted.push(
      add(p.pts[i], mul(right(direction), d))
    );
  }

  for (let i = 0; i < n; i++) {
    const prev = (i + n - 1) % n;

    let q = lineIntersection(
      shifted[prev],
      dirs[prev],
      shifted[i],
      dirs[i]
    );

    if (q === undefined) {
      if (dot(dirs[prev], dirs[i]) > 0) {
        q = shifted[i];
      } else {
        return fail(
          'S2-COLLAPSE',
          `לא ניתן לחשב היסט בקודקוד ${i + 1}`
        );
      }
    }

    if (!finitePoint(q)) {
      return fail('S2-NUM', 'התקבלה נקודת היסט לא סופית');
    }

    pts.push(q);
  }

  // זיהוי קטע שהתאפס או התהפך בעקבות ההיסט.
  for (let i = 0; i < n; i++) {
    const edge = sub(pts[(i + 1) % n], pts[i]);

    if (dot(edge, dirs[i]) <= EPS) {
      return fail(
        'S2-COLLAPSE',
        `המתאר קרס בקטע ${i + 1}`
      );
    }
  }

  const result = polyOf(pts);
  const area = polyArea(result);
  const originalArea = polyArea(p);

  if (
    !finite(area) ||
    area <= EPS ||
    (d < 0 && area >= originalArea) ||
    (d > 0 && area <= originalArea)
  ) {
    return fail('S2-COLLAPSE', 'המתאר קרס או התהפך בעקבות ההיסט');
  }

  const simple = isSimple(result);

  if (!simple.ok || !simple.value) {
    return fail('S2-COLLAPSE', 'ההיסט יצר מתאר בעל חיתוך עצמי');
  }

  return ok(result);
}
