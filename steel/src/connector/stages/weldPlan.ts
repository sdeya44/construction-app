
// הנחות:
// קצוות באורך אפס אינם משתתפים בחישוב המגעים.
// אורך מגע שהתקבל ב-planWelds הוא האורך הקובע.
// מגע באורך שאינו חיובי נחשב לקלט שגוי.
// מרחק בין קצוות נבדק בשני הכיוונים לשמירת סימטריה.

import type { Poly, Result, Vec2 } from '../kernel';
import { TOL, ok, fail } from '../kernel';

export interface Contact {
  a: number;
  b: number;
  p0: Vec2;
  p1: Vec2;
  length: number;
}

export type WeldPattern =
  | { kind: 'continuous' }
  | { kind: 'intermittent'; len: number; gap: number };

export interface WeldSegment {
  contact: number;
  p0: Vec2;
  p1: Vec2;
  length: number;
}

export interface WeldPlan {
  segments: WeldSegment[];
  sides: 1 | 2;
  size: number;
  totalLength: number;
}

const ANG_EPS = 1e-6;

function round9(n: number): number {
  const r = Number(n.toFixed(9));
  return r === 0 ? 0 : r;
}

function finitePoint(p: Vec2): boolean {
  return Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

function roundPoint(p: Vec2): Vec2 {
  return [round9(p[0]), round9(p[1])];
}

function sub(a: Vec2, b: Vec2): Vec2 {
  return [a[0] - b[0], a[1] - b[1]];
}

function dot(a: Vec2, b: Vec2): number {
  return a[0] * b[0] + a[1] * b[1];
}

function cross(a: Vec2, b: Vec2): number {
  return a[0] * b[1] - a[1] * b[0];
}

function pointAt(p: Vec2, u: Vec2, t: number): Vec2 {
  return [
    p[0] + u[0] * t,
    p[1] + u[1] * t,
  ];
}

interface Edge {
  p0: Vec2;
  p1: Vec2;
  u: Vec2;
  length: number;
}

function makeEdges(p: Poly): (Edge | null)[] {
  return p.pts.map((p0, i) => {
    const p1 = p.pts[(i + 1) % p.pts.length];
    const d = sub(p1, p0);
    const length = Math.hypot(d[0], d[1]);

    if (length === 0) return null;

    return {
      p0,
      p1,
      u: [d[0] / length, d[1] / length],
      length,
    };
  });
}

function finitePoly(p: Poly): boolean {
  return (
    p.pts.every(finitePoint) &&
    p.bulge.every(Number.isFinite)
  );
}

function validPoly(p: Poly): boolean {
  return (
    p.pts.length >= 3 &&
    p.bulge.length === p.pts.length &&
    p.bulge.every((b) => b === 0)
  );
}

function overlap(
  a: Edge,
  b: Edge,
): readonly [number, number] {
  const t0 = dot(sub(b.p0, a.p0), a.u);
  const t1 = dot(sub(b.p1, a.p0), a.u);

  return [
    Math.max(0, Math.min(t0, t1)),
    Math.min(a.length, Math.max(t0, t1)),
  ];
}

function closeEdges(a: Edge, b: Edge): boolean {
  if (Math.abs(cross(a.u, b.u)) > ANG_EPS) {
    return false;
  }

  // בדיקת מרחק ניצב סימטרית.
  return (
    Math.abs(cross(a.u, sub(b.p0, a.p0))) <= TOL.len &&
    Math.abs(cross(a.u, sub(b.p1, a.p0))) <= TOL.len &&
    Math.abs(cross(b.u, sub(a.p0, b.p0))) <= TOL.len &&
    Math.abs(cross(b.u, sub(a.p1, b.p0))) <= TOL.len
  );
}

export function findContacts(
  A: Poly,
  B: Poly,
): Result<Contact[]> {
  if (!finitePoly(A) || !finitePoly(B)) {
    return fail('S8-NUM', 'ערך מספרי לא סופי במתאר');
  }

  if (!validPoly(A) || !validPoly(B)) {
    return fail(
      'S8-POLY',
      'נדרש מתאר תקין הכולל לפחות שלוש נקודות וקטעים ישרים בלבד',
    );
  }

  const edgesA = makeEdges(A);
  const edgesB = makeEdges(B);

  if (
    edgesA.some((e) => e !== null && !Number.isFinite(e.length)) ||
    edgesB.some((e) => e !== null && !Number.isFinite(e.length))
  ) {
    return fail('S8-NUM', 'אורך קצה אינו סופי');
  }

  const contacts: Contact[] = [];

  // סדר הלולאות מבטיח מיון לפי a ואז לפי b.
  for (let i = 0; i < edgesA.length; i++) {
    const a = edgesA[i];

    if (a === null || a.length <= TOL.len) continue;

    for (let j = 0; j < edgesB.length; j++) {
      const b = edgesB[j];

      if (b === null || b.length <= TOL.len) continue;
      if (!closeEdges(a, b)) continue;

      const [start, end] = overlap(a, b);
      const length = end - start;

      if (length <= TOL.len) continue;

      // בדיקה הפוכה לשמירת קבוצת מגעים סימטרית.
      const [reverseStart, reverseEnd] = overlap(b, a);

      if (reverseEnd - reverseStart <= TOL.len) continue;

      const p0 = pointAt(a.p0, a.u, start);
      const p1 = pointAt(a.p0, a.u, end);

      if (
        !finitePoint(p0) ||
        !finitePoint(p1) ||
        !Number.isFinite(length)
      ) {
        return fail('S8-NUM', 'תוצאת חישוב מגע אינה סופית');
      }

      contacts.push({
        a: i,
        b: j,
        p0: roundPoint(p0),
        p1: roundPoint(p1),
        length: round9(length),
      });
    }
  }

  return ok(contacts);
}

function contactPoint(c: Contact, t: number): Vec2 {
  if (t === 0) return roundPoint(c.p0);
  if (t === c.length) return roundPoint(c.p1);

  const r = t / c.length;

  return roundPoint([
    c.p0[0] * (1 - r) + c.p1[0] * r,
    c.p0[1] * (1 - r) + c.p1[1] * r,
  ]);
}

export function planWelds(
  contacts: readonly Contact[],
  o: {
    pattern: WeldPattern;
    sides: 1 | 2;
    size: number;
  },
): Result<WeldPlan> {
  const pattern = o.pattern;

  // קדימות ראשונה: ערכים מספריים לא סופיים.
  if (
    !Number.isFinite(o.size) ||
    (
      pattern.kind === 'intermittent' &&
      (
        !Number.isFinite(pattern.len) ||
        !Number.isFinite(pattern.gap)
      )
    ) ||
    contacts.some(
      (c) =>
        !Number.isFinite(c.length) ||
        !finitePoint(c.p0) ||
        !finitePoint(c.p1),
    )
  ) {
    return fail('S8-NUM', 'ערך מספרי לא סופי בתכנית הריתוך');
  }

  if (o.sides !== 1 && o.sides !== 2) {
    return fail('S8-SIDES', 'מספר צדדי הריתוך חייב להיות 1 או 2');
  }

  if (
    o.size <= 0 ||
    (
      pattern.kind === 'intermittent' &&
      (pattern.len <= 0 || pattern.gap < 0)
    ) ||
    contacts.some((c) => c.length <= 0)
  ) {
    return fail('S8-PARAM', 'פרמטרי ריתוך או אורך מגע אינם תקינים');
  }

  const segments: WeldSegment[] = [];
  const warnings: { code: string; text: string }[] = [];

  let total = 0;
  let compensation = 0;

  // סכימה מפוצה לצמצום שגיאות נקודה צפה.
  function addLength(length: number): void {
    const y = length - compensation;
    const t = total + y;

    compensation = (t - total) - y;
    total = t;
  }

  function addSegment(
    index: number,
    c: Contact,
    start: number,
    end: number,
    length: number,
  ): void {
    segments.push({
      contact: index,
      p0: contactPoint(c, start),
      p1: contactPoint(c, end),
      length: round9(length),
    });

    addLength(length);
  }

  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i];
    const L = c.length;

    if (pattern.kind === 'continuous') {
      addSegment(i, c, 0, L, L);
      continue;
    }

    const { len, gap } = pattern;

    if (L < 2 * len + gap) {
      addSegment(i, c, 0, L, L);

      warnings.push({
        code: 'S8-W-CONTINUOUS',
        text: `מגע ${i + 1}: האורך אינו מספיק לריתוך מקוטע ולכן נבחר ריתוך רציף`,
      });

      continue;
    }

    const n = Math.floor((L + gap) / (len + gap));

    if (!Number.isSafeInteger(n) || n < 2) {
      return fail('S8-NUM', 'מספר קטעי הריתוך אינו ניתן לחישוב תקין');
    }

    const actualGap = (L - n * len) / (n - 1);
    const step = len + actualGap;

    if (!Number.isFinite(actualGap) || !Number.isFinite(step)) {
      return fail('S8-NUM', 'מרווח הריתוך המחושב אינו סופי');
    }

    for (let k = 0; k < n; k++) {
      // הצמדה מדויקת של הקטע האחרון לסוף המגע.
      const start = k === n - 1 ? L - len : k * step;
      const end = k === n - 1 ? L : start + len;

      addSegment(i, c, start, end, len);
    }
  }

  const totalLength = total * o.sides;

  if (!Number.isFinite(totalLength)) {
    return fail('S8-NUM', 'אורך הריתוך הכולל אינו סופי');
  }

  return ok(
    {
      segments,
      sides: o.sides,
      size: o.size,
      totalLength: round9(totalLength),
    },
    warnings,
  );
}
