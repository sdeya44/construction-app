
import { ok, fail, polyOf } from '../kernel';
import type { Poly, Result, Vec2 } from '../kernel';

// המתאר סגור במשתמע, ללא חזרה על הקודקוד הראשון.
// קיטום אפס אינו יוצר קודקוד נוסף.
// הבדיקות הגאומטריות מבוצעות ללא סבולת ייצור.

export interface StiffenerInput {
  h: number;
  bf: number;
  tf: number;
  tw: number;
  inset: number;
  gap: number;
  clipWeb: number;
  clipTip: number;
}

export function stiffenerOutline(
  i: StiffenerInput
): Result<Poly> {
  const {
    h, bf, tf, tw,
    inset, gap, clipWeb, clipTip
  } = i;

  if (
    ![
      h, bf, tf, tw,
      inset, gap, clipWeb, clipTip
    ].every(Number.isFinite)
  ) {
    return fail('S4-NUM', 'הקלט מכיל ערך לא סופי');
  }

  if (
    h <= 0 || bf <= 0 ||
    tf <= 0 || tw <= 0 ||
    inset < 0 || gap < 0 ||
    clipWeb < 0 || clipTip < 0
  ) {
    return fail('S4-DIM', 'מידות צלע החיזוק אינן תקינות');
  }

  const w = (bf - tw) / 2 - inset;
  const H = h - 2 * tf - 2 * gap;

  if (w <= 0 || H <= 0) {
    return fail(
      'S4-WEB',
      'אין מרווח פנוי מספיק לצלע החיזוק'
    );
  }

  if (
    w - clipWeb - clipTip <= 0 ||
    H - 2 * clipWeb <= 0 ||
    H - 2 * clipTip <= 0
  ) {
    return fail(
      'S4-CLIP',
      'הקיטומים מבטלים לפחות אחת מצלעות המתאר'
    );
  }

  const pts: Vec2[] = [
    [clipWeb, 0],
    [w - clipTip, 0]
  ];

  if (clipTip > 0) {
    pts.push([w, clipTip]);
    pts.push([w, H - clipTip]);
  }

  pts.push([w - clipTip, H]);
  pts.push([clipWeb, H]);

  if (clipWeb > 0) {
    pts.push([0, H - clipWeb]);
    pts.push([0, clipWeb]);
  }

  return ok(polyOf(pts));
}

export interface BeamFlanges {
  top: number;
  bottom: number;
  tf: number;
}

export interface StiffenerLevel {
  flange: 'top' | 'bottom';
  y: number;
}

export function stiffenerLevels(
  b: BeamFlanges
): Result<StiffenerLevel[]> {
  const { top, bottom, tf } = b;

  if (![top, bottom, tf].every(Number.isFinite)) {
    return fail('S4-NUM', 'הקלט מכיל ערך לא סופי');
  }

  if (
    top <= bottom ||
    tf <= 0 ||
    2 * tf >= top - bottom
  ) {
    return fail(
      'S4-BEAM',
      'גבהי אגפי הקורה או עובי האגפים אינם תקינים'
    );
  }

  const yTop = top - tf / 2;
  const yBottom = bottom + tf / 2;

  return ok([
    { flange: 'top', y: yTop },
    { flange: 'bottom', y: yBottom }
  ]);
}

export interface BaseRibInput {
  w: number;
  hRib: number;
  hOuter: number;
  clip: number;
}

export function baseRibOutline(
  i: BaseRibInput
): Result<Poly> {
  const { w, hRib, hOuter, clip } = i;

  if (
    ![w, hRib, hOuter, clip].every(Number.isFinite)
  ) {
    return fail('S4-NUM', 'הקלט מכיל ערך לא סופי');
  }

  if (
    w <= 0 ||
    hRib <= 0 ||
    hOuter < 0 ||
    clip < 0
  ) {
    return fail(
      'S4-DIM',
      'מידות צלע הבסיס אינן תקינות'
    );
  }

  if (hOuter >= hRib) {
    return fail(
      'S4-SHAPE',
      'גובה הקצה החיצוני חייב להיות קטן מגובה הצלע'
    );
  }

  if (clip >= w || clip >= hRib) {
    return fail(
      'S4-CLIP',
      'קיטום צלע הבסיס גדול מדי'
    );
  }

  const pts: Vec2[] = [
    [clip, 0],
    [w, 0]
  ];

  if (hOuter > 0) {
    pts.push([w, hOuter]);
  }

  pts.push([0, hRib]);

  if (clip > 0) {
    pts.push([0, clip]);
  }

  return ok(polyOf(pts));
}
