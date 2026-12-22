// בנקודת אורך אפס של dist/equal משתמשים בנגזרת המרכזית (אפס).
// קרבה היא מקומית לפי צעדי LM; אין חיפוש גלובלי בין ענפי פתרון.
import { fail, ok } from '../kernel';
import type { Result, Vec2 } from '../kernel';

export interface SPoint { id: string; x: number; y: number }

export type Constraint =
  | { k: 'fix';      p: string; x: number; y: number }
  | { k: 'dist';     a: string; b: string; d: number }
  | { k: 'horiz';    a: string; b: string }
  | { k: 'vert';     a: string; b: string }
  | { k: 'coinc';    a: string; b: string }
  | { k: 'parallel'; a1: string; a2: string; b1: string; b2: string }
  | { k: 'perp';     a1: string; a2: string; b1: string; b2: string }
  | { k: 'equal';    a1: string; a2: string; b1: string; b2: string }
  | { k: 'angle';    a1: string; a2: string; b1: string; b2: string; deg: number };

export type SolveStatus = 'ok' | 'under' | 'redundant' | 'conflict';

export interface SolveResult {
  points: Record<string, Vec2>;
  dof: number;
  status: SolveStatus;
  residual: number;
  redundant: number[];
  worst: number | null;
  iterations: number;
}

type Term = readonly [number, number];
interface Row { owner: number; f: number; j: Term[] }
interface Evaluation {
  rows: Row[];
  sum: number;
  norm: number;
  max: number;
  worst: number | null;
}
type EvaluationResult = Evaluation | 'degen' | 'numeric';

const MIN_DAMPING = 1e-12;
const STOP = 1e-10;
const CONFLICT = 1e-6;
const RANK_TOL = 1e-9;

function references(c: Constraint): string[] {
  switch (c.k) {
    case 'fix': return [c.p];
    case 'dist': case 'horiz': case 'vert': case 'coinc':
      return [c.a, c.b];
    default: return [c.a1, c.a2, c.b1, c.b2];
  }
}

function finiteParams(c: Constraint): boolean {
  switch (c.k) {
    case 'fix': return Number.isFinite(c.x) && Number.isFinite(c.y);
    case 'dist': return Number.isFinite(c.d);
    case 'angle': return Number.isFinite(c.deg);
    default: return true;
  }
}

function directional(
  c: Constraint
): c is Extract<Constraint, { k: 'parallel' | 'perp' | 'angle' }> {
  return c.k === 'parallel' || c.k === 'perp' || c.k === 'angle';
}

function samePosition(x: Float64Array, a: number, b: number): boolean {
  return x[a] === x[b] && x[a + 1] === x[b + 1];
}

function wrap(angle: number): number {
  const t = angle % (2 * Math.PI);
  return t <= -Math.PI ? t + 2 * Math.PI :
    t > Math.PI ? t - 2 * Math.PI : t;
}

// מיזוג עמודות כאשר אותה נקודה מופיעה בכמה תפקידים.
function row(owner: number, f: number, terms: Term[]): Row {
  const merged = new Map<number, number>();

  for (const [i, v] of terms) {
    merged.set(i, (merged.get(i) ?? 0) + v);
  }

  const j = [...merged]
    .filter(([, v]) => v !== 0)
    .sort((a, b) => a[0] - b[0]);

  return { owner, f, j };
}

function gradient(
  a: number,
  b: number,
  gx: number,
  gy: number
): Term[] {
  return [[a, -gx], [a + 1, -gy], [b, gx], [b + 1, gy]];
}

function evaluate(
  x: Float64Array,
  cs: readonly Constraint[],
  refs: readonly number[][]
): EvaluationResult {
  const rows: Row[] = [];

  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    const [a, b, p, q] = refs[i];

    if (c.k === 'fix') {
      rows.push(
        row(i, x[a] - c.x, [[a, 1]]),
        row(i, x[a + 1] - c.y, [[a + 1, 1]])
      );
      continue;
    }

    const ux = x[b] - x[a];
    const uy = x[b + 1] - x[a + 1];

    if (c.k === 'vert' || c.k === 'coinc') {
      rows.push(row(i, ux, gradient(a, b, 1, 0)));
    }

    if (c.k === 'horiz' || c.k === 'coinc') {
      rows.push(row(i, uy, gradient(a, b, 0, 1)));
    }

    if (c.k === 'vert' || c.k === 'horiz' || c.k === 'coinc') {
      continue;
    }

    const lu = Math.hypot(ux, uy);
    const unx = lu === 0 ? 0 : ux / lu;
    const uny = lu === 0 ? 0 : uy / lu;

    if (c.k === 'dist') {
      rows.push(row(i, lu - c.d, gradient(a, b, unx, uny)));
      continue;
    }

    const vx = x[q] - x[p];
    const vy = x[q + 1] - x[p + 1];
    const lv = Math.hypot(vx, vy);
    const vnx = lv === 0 ? 0 : vx / lv;
    const vny = lv === 0 ? 0 : vy / lv;

    if (c.k === 'equal') {
      rows.push(row(i, lu - lv, [
        ...gradient(a, b, unx, uny),
        ...gradient(p, q, -vnx, -vny)
      ]));
      continue;
    }

    if (lu === 0 || lv === 0) return 'degen';

    const cross = unx * vny - uny * vnx;
    const dot = unx * vnx + uny * vny;

    // נגזרת הזווית החתומה: arg(v) פחות arg(u).
    const factor =
      c.k === 'parallel' ? dot :
      c.k === 'perp' ? -cross : 1;

    const f =
      c.k === 'parallel' ? cross :
      c.k === 'perp' ? dot :
      wrap(Math.atan2(cross, dot) - (c.deg % 360) * Math.PI / 180);

    rows.push(row(i, f, [
      ...gradient(a, b, factor * uny / lu, -factor * unx / lu),
      ...gradient(p, q, -factor * vny / lv, factor * vnx / lv)
    ]));
  }

  let max = 0;
  let worst: number | null = null;
  let sum = 0;

  for (const r of rows) {
    if (!Number.isFinite(r.f) ||
        r.j.some(([, v]) => !Number.isFinite(v))) {
      return 'numeric';
    }

    const magnitude = Math.abs(r.f);

    if (worst === null || magnitude > max) {
      max = magnitude;
      worst = r.owner;
    }

    sum += r.f * r.f;
  }

  const norm = Number.isFinite(sum)
    ? Math.sqrt(sum)
    : Math.hypot(...rows.map(r => r.f));

  return { rows, max, worst, sum, norm };
}

function sparseDot(a: readonly Term[], b: readonly Term[]): number {
  let i = 0;
  let j = 0;
  let sum = 0;

  while (i < a.length && j < b.length) {
    if (a[i][0] === b[j][0]) {
      sum += a[i++][1] * b[j++][1];
    } else if (a[i][0] < b[j][0]) {
      i++;
    } else {
      j++;
    }
  }

  return sum;
}

interface System {
  size: number;
  lower: Float64Array;
  rhs: Float64Array;
  dual: boolean;
}

// מערכת כפולה או מערכת שקולה וקטנה יותר.
function system(rows: readonly Row[], n: number): System {
  const dual = rows.length <= n;
  const size = dual ? rows.length : n;
  const lower = new Float64Array(size * size);
  const rhs = new Float64Array(size);

  if (dual) {
    for (let i = 0; i < size; i++) {
      rhs[i] = -rows[i].f;

      for (let j = 0; j <= i; j++) {
        lower[i * size + j] = sparseDot(rows[i].j, rows[j].j);
      }
    }
  } else {
    for (const r of rows) {
      for (let i = 0; i < r.j.length; i++) {
        const [a, u] = r.j[i];
        rhs[a] -= u * r.f;

        for (let j = 0; j <= i; j++) {
          const [b, v] = r.j[j];
          lower[a * size + b] += u * v;
        }
      }
    }
  }

  return { size, lower, rhs, dual };
}

// פירוק כולסקי מרוסן ופתרון שתי מערכות משולשות.
function linearSolve(s: System, lambda: number): Float64Array | null {
  const n = s.size;
  const L = s.lower.slice();
  const y = s.rhs.slice();
  const active = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    L[i * n + i] += lambda;
  }

  // עדכון עמודות לא אפסיות.
  for (let i = 0; i < n; i++) {
    const d = L[i * n + i];

    if (!(d > 0) || !Number.isFinite(d)) return null;

    const root = Math.sqrt(d);
    L[i * n + i] = root;
    let count = 0;

    for (let j = i + 1; j < n; j++) {
      const ji = j * n + i;

      if (L[ji] !== 0) {
        L[ji] /= root;
        active[count++] = j;
      }
    }

    for (let j = 0; j < count; j++) {
      const offset = active[j] * n;
      const v = L[offset + i];

      for (let k = 0; k <= j; k++) {
        const col = active[k];
        L[offset + col] -= v * L[col * n + i];
      }
    }
  }

  for (let i = 0; i < n; i++) {
    let v = y[i];

    for (let j = 0; j < i; j++) {
      v -= L[i * n + j] * y[j];
    }

    y[i] = v / L[i * n + i];
  }

  for (let i = n - 1; i >= 0; i--) {
    let v = y[i];

    for (let j = i + 1; j < n; j++) {
      v -= L[j * n + i] * y[j];
    }

    y[i] = v / L[i * n + i];
  }

  return y.every(Number.isFinite) ? y : null;
}

function step(
  s: System,
  rows: readonly Row[],
  n: number,
  lambda: number
): Float64Array | null {
  const y = linearSolve(s, lambda);

  if (y === null || !s.dual) return y;

  const dx = new Float64Array(n);

  for (let i = 0; i < rows.length; i++) {
    for (const [j, v] of rows[i].j) {
      dx[j] += v * y[i];
    }
  }

  return dx.every(Number.isFinite) ? dx : null;
}

function rank(
  rows: readonly Row[],
  n: number
): { dof: number; redundant: number[] } {
  const basis: Float64Array[] = [];
  const dependent = new Set<number>();

  for (const r of rows) {
    if (basis.length === n) {
      dependent.add(r.owner);
      continue;
    }

    const v = new Float64Array(n);

    for (const [i, value] of r.j) {
      v[i] = value;
    }

    const original = Math.hypot(...v);

    if (original <= RANK_TOL) {
      dependent.add(r.owner);
      continue;
    }

    // שני מעברי גרם-שמידט לשיפור היציבות הנומרית.
    for (let pass = 0; pass < 2; pass++) {
      for (const u of basis) {
        let dot = 0;

        for (let i = 0; i < n; i++) {
          dot += v[i] * u[i];
        }

        if (dot !== 0) {
          for (let i = 0; i < n; i++) {
            v[i] -= dot * u[i];
          }
        }
      }
    }

    const remaining = Math.hypot(...v);

    if (remaining <= RANK_TOL * Math.max(1, original)) {
      dependent.add(r.owner);
    } else {
      for (let i = 0; i < n; i++) {
        v[i] /= remaining;
      }

      basis.push(v);
    }
  }

  return {
    dof: n - basis.length,
    redundant: [...dependent]
  };
}

function round9(x: number): number {
  const r = Number(x.toFixed(9));
  return r === 0 ? 0 : r;
}

function outputPoints(
  points: readonly SPoint[],
  x: Float64Array
): Record<string, Vec2> {
  const entries = points.map((p, i): [string, Vec2] => [
    p.id,
    [round9(x[2 * i]), round9(x[2 * i + 1])]
  ]);

  const result: Record<string, Vec2> = Object.fromEntries(entries);
  const order = entries.map(([id]) => id);

  if (Object.keys(result).every((id, i) => id === order[i])) {
    return result;
  }

  // שמירת סדר הקלט גם עבור מזהים מספריים.
  return new Proxy(result, {
    ownKeys(target) {
      const keys = Reflect.ownKeys(target);
      const inOrder = order.filter(id => keys.includes(id));

      return [
        ...inOrder,
        ...keys.filter(
          key => typeof key !== 'string' || !order.includes(key)
        )
      ];
    }
  });
}

export function solve2d(
  points: readonly SPoint[],
  constraints: readonly Constraint[]
): Result<SolveResult> {
  if (
    points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y)) ||
    constraints.some(c => !finiteParams(c))
  ) {
    return fail('S5-NUM', 'הקלט מכיל ערך מספרי לא סופי');
  }

  if (
    points.length === 0 ||
    points.length > 200 ||
    constraints.length > 1000
  ) {
    return fail('S5-COUNT', 'מספר הנקודות או האילוצים חורג מהטווח המותר');
  }

  const ids = new Map<string, number>();
  let x = new Float64Array(2 * points.length);

  for (let i = 0; i < points.length; i++) {
    const p = points[i];

    if (ids.has(p.id)) {
      return fail('S5-DUP', 'מזהה נקודה כפול');
    }

    ids.set(p.id, 2 * i);
    x[2 * i] = p.x;
    x[2 * i + 1] = p.y;
  }

  const refs: number[][] = [];

  for (const c of constraints) {
    const indices: number[] = [];

    for (const id of references(c)) {
      const index = ids.get(id);

      if (index === undefined) {
        return fail('S5-REF', 'האילוץ מפנה לנקודה שאינה קיימת');
      }

      indices.push(index);
    }

    refs.push(indices);
  }

  if (constraints.some(c => c.k === 'dist' && c.d < 0)) {
    return fail('S5-PARAM', 'מרחק אינו יכול להיות שלילי');
  }

  for (let i = 0; i < constraints.length; i++) {
    if (!directional(constraints[i])) continue;

    const [a, b, p, q] = refs[i];

    if (samePosition(x, a, b) || samePosition(x, p, q)) {
      return fail('S5-DEGEN', 'אילוץ כיוון דורש שני קווים באורך חיובי');
    }
  }

  const initial = evaluate(x, constraints, refs);

  if (initial === 'degen') {
    return fail('S5-DEGEN', 'אילוץ כיוון דורש שני קווים באורך חיובי');
  }

  if (initial === 'numeric') {
    return fail('S5-NUM', 'החישוב חורג מטווח המספרים הנתמך');
  }

  let current = initial;
  let lambda = MIN_DAMPING;
  let iterations = 0;
  let degenerated = false;

  while (current.max > STOP && iterations < 100) {
    const s = system(current.rows, x.length);
    let accepted = false;

    for (let attempt = 0; attempt < 60; attempt++) {
      const dx = step(s, current.rows, x.length, lambda);

      if (dx !== null) {
        const next = x.map((v, i) => v + dx[i]);

        if (next.every(Number.isFinite)) {
          const trial = evaluate(next, constraints, refs);

          if (trial === 'degen') {
            degenerated = true;
            break;
          }

          if (
            trial !== 'numeric' &&
            (
              trial.sum < current.sum ||
              (
                trial.sum === Infinity &&
                current.sum === Infinity &&
                trial.norm < current.norm
              )
            )
          ) {
            x = next;
            current = trial;
            iterations++;
            lambda = Math.max(MIN_DAMPING, lambda / 10);
            accepted = true;
            break;
          }
        }
      }

      lambda *= 10;
    }

    if (!accepted) break;
  }

  const { dof, redundant } = rank(current.rows, x.length);

  const status: SolveStatus =
    degenerated || current.max > CONFLICT ? 'conflict' :
    redundant.length > 0 ? 'redundant' :
    dof > 0 ? 'under' : 'ok';

  return ok({
    points: outputPoints(points, x),
    dof,
    status,
    residual: current.max,
    redundant: status === 'redundant' ? redundant : [],
    worst: status === 'conflict' ? current.worst : null,
    iterations
  });
}
