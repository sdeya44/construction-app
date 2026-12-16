
import type { Poly, Result, Vec2 } from '../kernel';
import { ok, fail } from '../kernel';

export type NcFace = 'v' | 'o' | 'u' | 'h';

export interface Nc1Contour {
  kind: 'AK' | 'IK';
  face: NcFace;
  poly: Poly;
}

// הנחות: סבולת סגירה נבדקת בכל ציר בנפרד.
// פאה אחידה בכל בלוק; שורות ריקות מסיימות בלוק.
// הקריאה משמרת כיוון ואינה מתקנת אותו.

const FLAT = 1e-12;
const AREA_TOL = 1e-9;
const CLOSE_TOL = 0.005;

function isFace(value: string): value is NcFace {
  return value === 'v'
    || value === 'o'
    || value === 'u'
    || value === 'h';
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function formatNumber(n: number): string {
  const s = n.toFixed(2);
  return (s === '-0.00' ? '0.00' : s).padStart(10);
}

function normalizedBulge(b: number): number {
  return Math.abs(b) < FLAT ? 0 : b;
}

// חישוב יציב של ההפרש עבור זוויות קטנות.
function thetaMinusSin(theta: number): number {
  if (Math.abs(theta) < 0.01) {
    const t2 = theta * theta;

    return theta * t2 * (
      1 / 6 - t2 / 120 + t2 * t2 / 5040
    );
  }

  return theta - Math.sin(theta);
}

// שטח חתום כולל שטחי המקטעים המעגליים.
function signedArea(poly: Poly): number {
  const n = poly.pts.length;
  const origin = poly.pts[0];

  let sum = 0;
  let correction = 0;

  for (let i = 0; i < n; i++) {
    const p = poly.pts[i];
    const q = poly.pts[(i + 1) % n];
    const b = normalizedBulge(poly.bulge[i]);

    const px = p[0] - origin[0];
    const py = p[1] - origin[1];
    const qx = q[0] - origin[0];
    const qy = q[1] - origin[1];

    let term = (px * qy - qx * py) / 2;

    if (b !== 0) {
      const c = distance(p, q);
      const theta = 4 * Math.atan(b);

      const r =
        c * (1 + b * b) / (4 * Math.abs(b));

      term +=
        0.5 * r * r * thetaMinusSin(theta);
    }

    const adjusted = term - correction;
    const next = sum + adjusted;

    correction = (next - sum) - adjusted;
    sum = next;
  }

  return sum;
}

// היפוך כיוון תוך שמירת נקודת ההתחלה.
function reversePoly(poly: Poly): Poly {
  const n = poly.pts.length;

  const pts: Vec2[] = [
    [poly.pts[0][0], poly.pts[0][1]],
  ];

  const bulge: number[] = [];

  for (let i = n - 1; i >= 1; i--) {
    pts.push([
      poly.pts[i][0],
      poly.pts[i][1],
    ]);
  }

  for (let i = n - 1; i >= 0; i--) {
    bulge.push(
      normalizedBulge(-poly.bulge[i]),
    );
  }

  return { pts, bulge };
}

function radiusOf(
  p: Vec2,
  q: Vec2,
  rawBulge: number,
): number {
  const b = normalizedBulge(rawBulge);

  if (b === 0) {
    return 0;
  }

  const c = distance(p, q);

  return Math.sign(b)
    * c
    * (1 + b * b)
    / (4 * Math.abs(b));
}

function dataLine(
  face: NcFace,
  point: Vec2,
  radius: number,
): string {
  return `  ${face} ${formatNumber(point[0])} ${formatNumber(point[1])} ${formatNumber(radius)}`;
}

function parseNumber(token: string): number {
  // מספר עשרוני, לרבות כתיב מדעי.
  const decimal =
    /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

  if (!decimal.test(token)) {
    return NaN;
  }

  return Number(token);
}

export function writeContours(
  cs: readonly Nc1Contour[],
): Result<string> {
  const lines: string[] = [];

  for (const contour of cs) {
    const poly = contour.poly;
    const n = poly.pts.length;

    if (
      poly.pts.some(
        p =>
          !Number.isFinite(p[0])
          || !Number.isFinite(p[1]),
      )
      || poly.bulge.some(
        b => !Number.isFinite(b),
      )
    ) {
      return fail(
        'S13-NUM',
        'ערך מספרי לא סופי במתאר',
      );
    }

    if (
      n < 2
      || poly.bulge.length !== n
      || (
        n === 2
        && poly.bulge.some(
          b => normalizedBulge(b) === 0,
        )
      )
    ) {
      return fail(
        'S13-POLY',
        'מבנה המתאר אינו תקין',
      );
    }

    const area = signedArea(poly);

    if (!Number.isFinite(area)) {
      return fail(
        'S13-NUM',
        'לא ניתן לחשב שטח סופי למתאר',
      );
    }

    if (Math.abs(area) <= AREA_TOL) {
      return fail(
        'S13-POLY',
        'שטח המתאר החתום שווה לאפס',
      );
    }

    if (poly.bulge.some(b => Math.abs(b) > 1)) {
      return fail(
        'S13-MAJOR',
        'קשת הגדולה מחצי מעגל אינה נתמכת',
      );
    }

    if (!isFace(contour.face)) {
      return fail(
        'S13-FACE',
        'אות הפאה אינה תקינה',
      );
    }

    const shouldReverse =
      contour.kind === 'AK'
        ? area < 0
        : area > 0;

    const oriented = shouldReverse
      ? reversePoly(poly)
      : poly;

    lines.push(contour.kind);

    lines.push(
      dataLine(
        contour.face,
        oriented.pts[0],
        0,
      ),
    );

    for (let i = 0; i < n; i++) {
      const p = oriented.pts[i];
      const q = oriented.pts[(i + 1) % n];

      const radius = radiusOf(
        p,
        q,
        oriented.bulge[i],
      );

      if (!Number.isFinite(radius)) {
        return fail(
          'S13-NUM',
          'רדיוס הקשת אינו מספר סופי',
        );
      }

      lines.push(
        dataLine(contour.face, q, radius),
      );
    }
  }

  return ok(
    lines.length === 0
      ? ''
      : lines.join('\r\n') + '\r\n',
  );
}

interface ParsedRow {
  point: Vec2;
  radius: number;
}

function bulgeOf(
  p: Vec2,
  q: Vec2,
  radius: number,
): Result<number> {
  if (radius === 0) {
    return ok(0);
  }

  const c = distance(p, q);
  const absR = Math.abs(radius);

  // בדיקת הסבולת ביחידות מ"מ למניעת גלישה.
  if (c / 2 - absR > CLOSE_TOL) {
    return fail(
      'S13-RADIUS',
      'רדיוס הקשת קטן מהנדרש עבור המיתר',
    );
  }

  const s = Math.min(1, (c / 2) / absR);
  const theta = 2 * Math.asin(s);

  return ok(
    normalizedBulge(
      Math.sign(radius) * Math.tan(theta / 4),
    ),
  );
}

function isClosed(a: Vec2, b: Vec2): boolean {
  return (
    Math.abs(a[0] - b[0]) <= CLOSE_TOL
    && Math.abs(a[1] - b[1]) <= CLOSE_TOL
  );
}

export function readContours(
  text: string,
): Result<Nc1Contour[]> {
  const lines = text.split(/\r\n|\n/);
  const contours: Nc1Contour[] = [];

  let i = 0;

  while (i < lines.length) {
    const header = lines[i];

    if (header !== 'AK' && header !== 'IK') {
      i++;
      continue;
    }

    const kind = header;

    const rows: ParsedRow[] = [];
    const bulge: number[] = [];

    let face: NcFace | undefined;

    i++;

    while (
      i < lines.length
      && /^[ \t]/.test(lines[i])
    ) {
      const fields = lines[i].trim().split(/\s+/);

      if (fields.length !== 4) {
        return fail(
          'S13-FORMAT',
          `מספר שדות שגוי בשורה ${i + 1}`,
        );
      }

      const [rawFace, sx, sy, sr] = fields;

      const x = parseNumber(sx);
      const y = parseNumber(sy);
      const radius = parseNumber(sr);

      if (
        !Number.isFinite(x)
        || !Number.isFinite(y)
        || !Number.isFinite(radius)
      ) {
        return fail(
          'S13-FORMAT',
          `ערך מספרי שגוי בשורה ${i + 1}`,
        );
      }

      if (rows.length === 0 && radius !== 0) {
        return fail(
          'S13-FORMAT',
          'הרדיוס בנקודה הראשונה חייב להיות אפס',
        );
      }

      if (!isFace(rawFace)) {
        return fail(
          'S13-FACE',
          `אות פאה שגויה בשורה ${i + 1}`,
        );
      }

      if (face === undefined) {
        face = rawFace;
      } else if (face !== rawFace) {
        return fail(
          'S13-FACE',
          'לא ניתן לשלב פאות שונות באותו מתאר',
        );
      }

      const point: Vec2 = [x, y];

      if (rows.length > 0) {
        const previous = rows[rows.length - 1];

        const result = bulgeOf(
          previous.point,
          point,
          radius,
        );

        if (!result.ok) {
          return result;
        }

        bulge.push(result.value);
      }

      rows.push({ point, radius });

      i++;
    }

    if (rows.length < 3 || face === undefined) {
      return fail(
        'S13-FORMAT',
        'בלוק מתאר דורש לפחות שלוש שורות נתונים',
      );
    }

    const first = rows[0].point;
    const last = rows[rows.length - 1].point;

    if (!isClosed(first, last)) {
      return fail(
        'S13-FORMAT',
        'המתאר אינו סגור',
      );
    }

    // הקשת האחרונה מסתיימת בנקודת ההתחלה.
    const closing = bulgeOf(
      rows[rows.length - 2].point,
      first,
      rows[rows.length - 1].radius,
    );

    if (!closing.ok) {
      return closing;
    }

    bulge[bulge.length - 1] = closing.value;

    const pts: Vec2[] = rows
      .slice(0, -1)
      .map(row => row.point);

    contours.push({
      kind,
      face,
      poly: { pts, bulge },
    });
  }

  return ok(contours);
}
