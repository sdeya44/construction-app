
// הנחות: tf משמש לאזהרה בלבד; אזהרה אחת לכל קיטום רדוד.
// ללא קיטומים, רדיוס לא שלילי אינו משפיע על המתאר.
// supportTw נבדק לפי התנאים המפורשים בחוזה בלבד.
// בשוויון רדיוס למידת קיטום נשמרים גם קודקודים חופפים.

import { ok, fail } from '../kernel';
import type { Poly, Result, Vec2, Msg } from '../kernel';

export interface CopeNotch {
  c: number;
  d: number;
}

export interface CopeInput {
  h: number;
  L: number;
  top?: CopeNotch;
  bottom?: CopeNotch;
  r: number;
  tf?: number;
}

const INNER_BULGE = -Math.tan(Math.PI / 8);

/** מתאר הקורה במבט צד, נגד כיוון השעון */
export function copeProfile(i: CopeInput): Result<Poly> {
  const { h, L, top, bottom, r, tf } = i;

  const nums = [h, L, r];

  if (top) nums.push(top.c, top.d);
  if (bottom) nums.push(bottom.c, bottom.d);
  if (tf !== undefined) nums.push(tf);

  if (!nums.every(Number.isFinite)) {
    return fail('S3-NUM', 'הקלט מכיל ערך מספרי לא סופי');
  }

  if (
    h <= 0 ||
    L <= 0 ||
    r < 0 ||
    (top && (top.c <= 0 || top.d <= 0)) ||
    (bottom && (bottom.c <= 0 || bottom.d <= 0))
  ) {
    return fail('S3-DIM', 'מידות הקורה או הקיטום אינן תקינות');
  }

  if (
    (top && top.c >= L) ||
    (bottom && bottom.c >= L)
  ) {
    return fail('S3-LEN', 'אורך הקיטום חייב להיות קטן מאורך הקורה');
  }

  if ((top?.d ?? 0) + (bottom?.d ?? 0) >= h) {
    return fail('S3-DEPTH', 'סכום עומקי הקיטומים חייב להיות קטן מגובה הקורה');
  }

  if (
    (top && r > Math.min(top.c, top.d)) ||
    (bottom && r > Math.min(bottom.c, bottom.d))
  ) {
    return fail('S3-RADIUS', 'רדיוס הקיטום גדול מהמידה המותרת');
  }

  const pts: Vec2[] = [];
  const bulge: number[] = [];
  const warnings: Msg[] = [];

  const add = (x: number, y: number, b = 0): void => {
    pts.push([x, y]);
    bulge.push(b);
  };

  // הקיטום התחתון.
  if (bottom) {
    const { c, d } = bottom;

    add(0, d);

    if (r === 0) {
      add(c, d);
    } else {
      add(c - r, d, INNER_BULGE);
      add(c, d - r);
    }

    add(c, 0);
  } else {
    add(0, 0);
  }

  // הדופן התחתונה והקצה הימני.
  add(L, 0);
  add(L, h);

  // הקיטום העליון.
  if (top) {
    const { c, d } = top;

    add(c, h);

    if (r === 0) {
      add(c, h - d);
    } else {
      add(c, h - d + r, INNER_BULGE);
      add(c - r, h - d);
    }

    add(0, h - d);
  } else {
    add(0, h);
  }

  // עובי האגף משמש לאזהרה בלבד.
  if (tf !== undefined) {
    if (top && top.d < tf) {
      warnings.push({
        code: 'S3-SHALLOW',
        text: 'עומק הקיטום העליון קטן מעובי האגף',
      });
    }

    if (bottom && bottom.d < tf) {
      warnings.push({
        code: 'S3-SHALLOW',
        text: 'עומק הקיטום התחתון קטן מעובי האגף',
      });
    }
  }

  return ok({ pts, bulge }, warnings);
}

export interface FlangeCutInput {
  bf: number;
  L: number;
  c: number;
  keep: number;
  r: number;
}

/** מתאר אגף מצומצם וממורכז במבט על */
export function flangeCutProfile(
  i: FlangeCutInput
): Result<Poly> {
  const { bf, L, c, keep, r } = i;

  if (![bf, L, c, keep, r].every(Number.isFinite)) {
    return fail('S3-NUM', 'הקלט מכיל ערך מספרי לא סופי');
  }

  if (bf <= 0 || L <= 0 || c <= 0 || r < 0) {
    return fail('S3-DIM', 'מידות האגף או החיתוך אינן תקינות');
  }

  if (keep <= 0 || keep >= bf) {
    return fail('S3-KEEP', 'רוחב האגף הנשאר חייב להיות חיובי וקטן מרוחב האגף');
  }

  if (c >= L) {
    return fail('S3-LEN', 'אורך החיתוך חייב להיות קטן מאורך הקטע');
  }

  const half = bf / 2;
  const k = keep / 2;
  const d = (bf - keep) / 2;

  if (r > Math.min(c, d)) {
    return fail('S3-RADIUS', 'רדיוס החיתוך גדול מהמידה המותרת');
  }

  const pts: Vec2[] = [];
  const bulge: number[] = [];

  const add = (x: number, y: number, b = 0): void => {
    pts.push([x, y]);
    bulge.push(b);
  };

  add(0, -k);

  // הפינה הפנימית התחתונה.
  if (r === 0) {
    add(c, -k);
  } else {
    add(c - r, -k, INNER_BULGE);
    add(c, -k - r);
  }

  add(c, -half);
  add(L, -half);
  add(L, half);
  add(c, half);

  // הפינה הפנימית העליונה.
  if (r === 0) {
    add(c, k);
  } else {
    add(c, k + r, INNER_BULGE);
    add(c - r, k);
  }

  add(0, k);

  return ok({ pts, bulge });
}

export interface SuggestCopeInput {
  supportBf: number;
  supportTw: number;
  beamTf: number;
  gap: number;
}

/** היוריסטיקה גאומטרית בלבד, ללא משמעות תקנית */
export function suggestCope(
  i: SuggestCopeInput
): Result<{ c: number; d: number }> {
  const { supportBf, supportTw, beamTf, gap } = i;

  if (
    ![supportBf, supportTw, beamTf, gap].every(Number.isFinite)
  ) {
    return fail('S3-NUM', 'הקלט מכיל ערך מספרי לא סופי');
  }

  if (gap < 0 || beamTf <= 0 || supportBf <= 0) {
    return fail('S3-DIM', 'מידות התמיכה או המרווח אינן תקינות');
  }

  if (supportTw >= supportBf) {
    return fail('S3-SUPPORT', 'עובי ווב התמיכה חייב להיות קטן מרוחב האגף');
  }

  const c = (supportBf - supportTw) / 2 + gap;
  const d = beamTf + gap;

  if (!Number.isFinite(c) || !Number.isFinite(d)) {
    return fail('S3-NUM', 'תוצאת החישוב אינה מספר סופי');
  }

  return ok({ c, d });
}
