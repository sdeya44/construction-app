
// הנחות: מגבלת הכמות חלה לפני סינון הרשת.
// מרווח בציר יחיד חייב להיות סופי, אך אינו חייב להיות חיובי.
// כפילויות במערך חופשי נבדקות בקואורדינטות המקומיות.

import type { Result, Vec2 } from '../kernel';
import { ok, fail } from '../kernel';

export interface SlotSpec {
  length: number;
  angle: number;
}

export interface LayoutHole {
  p: Vec2;
  slot?: { length: number; angle: number };
}

export type LayoutInput =
  | {
      kind: 'grid';
      rows: number;
      cols: number;
      px: number;
      py: number;
      anchor: 'first' | 'center';
      origin: Vec2;
      angle: number;
      ring?: boolean;
      removed?: readonly (readonly [number, number])[];
      slot?: SlotSpec;
    }
  | {
      kind: 'free';
      pts: readonly Vec2[];
      origin: Vec2;
      angle: number;
      slot?: SlotSpec;
    };

function finitePoint(p: Vec2): boolean {
  return Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

function normalizeAngle(angle: number): number {
  const a = angle % 360;
  const normalized = a < 0 ? a + 360 : a;
  return normalized === 360 || normalized === 0
    ? 0
    : normalized;
}

function round9(value: number): number {
  const scaled = value * 1e9;
  const rounded = Number.isFinite(scaled)
    ? Math.round(scaled) / 1e9
    : value;

  return rounded === 0 ? 0 : rounded;
}

function validCount(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 500;
}

function hasDuplicates(pts: readonly Vec2[]): boolean {
  for (let a = 0; a < pts.length; a++) {
    for (let b = a + 1; b < pts.length; b++) {
      const dx = pts[a][0] - pts[b][0];
      const dy = pts[a][1] - pts[b][1];

      if (Math.hypot(dx, dy) < 0.01) {
        return true;
      }
    }
  }

  return false;
}

export function boltLayout(
  i: LayoutInput
): Result<LayoutHole[]> {
  // בדיקת סופיות קודמת לכל יתר הבדיקות.
  const commonFinite =
    finitePoint(i.origin) &&
    Number.isFinite(i.angle) &&
    (
      i.slot === undefined ||
      (
        Number.isFinite(i.slot.length) &&
        Number.isFinite(i.slot.angle)
      )
    );

  const specificFinite =
    i.kind === 'grid'
      ? (
          Number.isFinite(i.rows) &&
          Number.isFinite(i.cols) &&
          Number.isFinite(i.px) &&
          Number.isFinite(i.py) &&
          (i.removed ?? []).every(finitePoint)
        )
      : i.pts.every(finitePoint);

  if (!commonFinite || !specificFinite) {
    return fail('S7-NUM', 'נמצא ערך מספרי לא סופי');
  }

  // בדיקת כמות לפני סינון.
  if (i.kind === 'grid') {
    if (
      !validCount(i.rows) ||
      !validCount(i.cols) ||
      i.rows * i.cols > 5000
    ) {
      return fail('S7-COUNT', 'כמות הברגים ברשת אינה תקינה');
    }

    if (
      (i.cols > 1 && i.px <= 0) ||
      (i.rows > 1 && i.py <= 0)
    ) {
      return fail('S7-PITCH', 'מרווח הברגים חייב להיות חיובי');
    }
  } else if (i.pts.length < 1 || i.pts.length > 5000) {
    return fail('S7-COUNT', 'כמות הנקודות במערך אינה תקינה');
  }

  if (i.slot !== undefined && i.slot.length <= 0) {
    return fail('S7-SLOT', 'אורך החריץ חייב להיות חיובי');
  }

  const local: Vec2[] = [];

  if (i.kind === 'grid') {
    const removed = new Set<number>();

    for (const [col, row] of i.removed ?? []) {
      if (
        !Number.isInteger(col) ||
        !Number.isInteger(row) ||
        col < 0 ||
        row < 0 ||
        col >= i.cols ||
        row >= i.rows
      ) {
        return fail(
          'S7-REMOVED',
          'אינדקס הבורג להסרה אינו תקין'
        );
      }

      removed.add(row * i.cols + col);
    }

    const offsetX =
      i.anchor === 'center'
        ? ((i.cols - 1) * i.px) / 2
        : 0;

    const offsetY =
      i.anchor === 'center'
        ? ((i.rows - 1) * i.py) / 2
        : 0;

    // סדר קבוע: שורות תחילה, עמודות בסדר עולה.
    for (let row = 0; row < i.rows; row++) {
      for (let col = 0; col < i.cols; col++) {
        const perimeter =
          row === 0 ||
          row === i.rows - 1 ||
          col === 0 ||
          col === i.cols - 1;

        if (i.ring && !perimeter) {
          continue;
        }

        if (removed.has(row * i.cols + col)) {
          continue;
        }

        local.push([
          col * i.px - offsetX,
          row * i.py - offsetY
        ]);
      }
    }

    if (local.length === 0) {
      return fail('S7-EMPTY', 'לא נותרו ברגים לאחר הסינון');
    }
  } else {
    if (hasDuplicates(i.pts)) {
      return fail(
        'S7-DUP',
        'נמצאו נקודות במרחק קטן מ-0.01 מ״מ'
      );
    }

    for (const p of i.pts) {
      local.push([p[0], p[1]]);
    }
  }

  const radians = normalizeAngle(i.angle) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  const slotAngle = i.slot === undefined
    ? 0
    : normalizeAngle(
        normalizeAngle(i.slot.angle) +
        normalizeAngle(i.angle)
      );

  const holes: LayoutHole[] = [];

  // סיבוב נגד כיוון השעון והיסט לראשית הפלטה.
  for (const [x, y] of local) {
    const p: Vec2 = [
      round9(i.origin[0] + x * cos - y * sin),
      round9(i.origin[1] + x * sin + y * cos)
    ];

    if (!finitePoint(p)) {
      return fail(
        'S7-NUM',
        'חישוב מיקום הבורג יצר ערך לא סופי'
      );
    }

    const hole: LayoutHole = { p };

    if (i.slot !== undefined) {
      hole.slot = {
        length: i.slot.length,
        angle: slotAngle
      };
    }

    holes.push(hole);
  }

  return ok(holes);
}

export function layoutBounds(
  h: readonly LayoutHole[]
): {
  min: Vec2;
  max: Vec2;
  width: number;
  height: number;
} {
  if (h.length === 0) {
    return {
      min: [0, 0],
      max: [0, 0],
      width: 0,
      height: 0
    };
  }

  let minX = h[0].p[0];
  let minY = h[0].p[1];
  let maxX = minX;
  let maxY = minY;

  for (const { p } of h) {
    minX = Math.min(minX, p[0]);
    minY = Math.min(minY, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  }

  return {
    min: [minX, minY],
    max: [maxX, maxY],
    width: maxX - minX,
    height: maxY - minY
  };
}
