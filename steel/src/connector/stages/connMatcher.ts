
// הנחות:
// סדר אימות השגיאות חל על הקטלוג כולו.
// גבולות נבדקים במדויק, ללא סבולות.
// עומק חסר אינו פוסל מחבר, גם כאשר קיימת מגבלת עומק.
// ערכי priority שליליים מותרים כל עוד הם סופיים.

import { ok, fail } from '../kernel';
import type { Result } from '../kernel';

export type SectionKind =
  'I' | 'H' | 'RHS' | 'CHS' | 'L' | 'C' | 'PL';

export type JointKind =
  'beam-web' | 'beam-flange' | 'beam-end' |
  'splice' | 'cross' | 'base';

export interface Encounter {
  kind: JointKind;
  support: SectionKind;
  beam: SectionKind;
  angle: number;
  gap: number;
  beamDepth?: number;
}

export interface Rule {
  id: string;
  nameHe: string;
  kinds: readonly JointKind[];
  supports: readonly SectionKind[];
  beams: readonly SectionKind[];
  angleMin: number;
  angleMax: number;
  gapMax: number;
  minBeamDepth?: number;
  maxBeamDepth?: number;
  priority: number;
}

export type WhyCode =
  | 'S10-KIND'
  | 'S10-SUPPORT'
  | 'S10-BEAM'
  | 'S10-ANGLE'
  | 'S10-GAP'
  | 'S10-DEPTH-MIN'
  | 'S10-DEPTH-MAX';

export interface Why {
  code: WhyCode;
  textHe: string;
  got: string | number;
  want: string;
}

export interface Match {
  id: string;
  ok: boolean;
  score: number;
  reasons: Why[];
  notes: string[];
}

interface RankedMatch {
  match: Match;
  priority: number;
}

function finiteOptional(value: number | undefined): boolean {
  return value === undefined || Number.isFinite(value);
}

function finiteRule(rule: Rule): boolean {
  return (
    Number.isFinite(rule.angleMin) &&
    Number.isFinite(rule.angleMax) &&
    Number.isFinite(rule.gapMax) &&
    Number.isFinite(rule.priority) &&
    finiteOptional(rule.minBeamDepth) &&
    finiteOptional(rule.maxBeamDepth)
  );
}

function validRule(rule: Rule): boolean {
  return (
    rule.kinds.length > 0 &&
    rule.supports.length > 0 &&
    rule.beams.length > 0 &&
    rule.angleMin >= 0 &&
    rule.angleMax <= 180 &&
    rule.angleMin <= rule.angleMax &&
    rule.gapMax >= 0 &&
    (
      rule.minBeamDepth === undefined ||
      rule.maxBeamDepth === undefined ||
      rule.minBeamDepth <= rule.maxBeamDepth
    )
  );
}

function why(
  code: WhyCode,
  textHe: string,
  got: string | number,
  want: string
): Why {
  return { code, textHe, got, want };
}

function roundScore(value: number): number {
  const rounded = Number(value.toFixed(6));
  return rounded === 0 ? 0 : rounded;
}

function calculateScore(e: Encounter, rule: Rule): number {
  const span = rule.angleMax - rule.angleMin;

  const midpoint =
    (rule.angleMin + rule.angleMax) / 2;

  const anglePenalty =
    span === 0
      ? 0
      : Math.abs(e.angle - midpoint) / span * 10;

  const gapPenalty =
    rule.gapMax === 0
      ? 0
      : e.gap / rule.gapMax * 5;

  return roundScore(
    rule.priority - anglePenalty - gapPenalty
  );
}

function evaluateRule(e: Encounter, rule: Rule): Match {
  const reasons: Why[] = [];
  const notes: string[] = [];

  // סדר הסיבות קבוע בהתאם לחוזה.

  if (!rule.kinds.includes(e.kind)) {
    reasons.push(
      why(
        'S10-KIND',
        'סוג המפגש אינו מתאים למחבר',
        e.kind,
        rule.kinds.join(', ')
      )
    );
  }

  if (!rule.supports.includes(e.support)) {
    reasons.push(
      why(
        'S10-SUPPORT',
        'סוג חתך האלמנט התומך אינו מתאים למחבר',
        e.support,
        rule.supports.join(', ')
      )
    );
  }

  if (!rule.beams.includes(e.beam)) {
    reasons.push(
      why(
        'S10-BEAM',
        'סוג חתך האלמנט הנתמך אינו מתאים למחבר',
        e.beam,
        rule.beams.join(', ')
      )
    );
  }

  if (
    e.angle < rule.angleMin ||
    e.angle > rule.angleMax
  ) {
    reasons.push(
      why(
        'S10-ANGLE',
        'זווית המפגש מחוץ לטווח המותר',
        e.angle,
        `${rule.angleMin}–${rule.angleMax}`
      )
    );
  }

  if (e.gap > rule.gapMax) {
    reasons.push(
      why(
        'S10-GAP',
        'המרווח בין האלמנטים גדול מהמותר',
        e.gap,
        `≤ ${rule.gapMax}`
      )
    );
  }

  if (e.beamDepth === undefined) {
    if (
      rule.minBeamDepth !== undefined ||
      rule.maxBeamDepth !== undefined
    ) {
      notes.push('S10-DEPTH-UNKNOWN');
    }
  } else {
    if (
      rule.minBeamDepth !== undefined &&
      e.beamDepth < rule.minBeamDepth
    ) {
      reasons.push(
        why(
          'S10-DEPTH-MIN',
          'גובה חתך הקורה קטן מהגובה המזערי',
          e.beamDepth,
          `≥ ${rule.minBeamDepth}`
        )
      );
    }

    if (
      rule.maxBeamDepth !== undefined &&
      e.beamDepth > rule.maxBeamDepth
    ) {
      reasons.push(
        why(
          'S10-DEPTH-MAX',
          'גובה חתך הקורה גדול מהגובה המרבי',
          e.beamDepth,
          `≤ ${rule.maxBeamDepth}`
        )
      );
    }
  }

  const accepted = reasons.length === 0;

  return {
    id: rule.id,
    ok: accepted,
    score: accepted ? calculateScore(e, rule) : 0,
    reasons,
    notes
  };
}

function compareDescending(a: number, b: number): number {
  if (a > b) return -1;
  if (a < b) return 1;
  return 0;
}

function compareId(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function compareMatches(
  a: RankedMatch,
  b: RankedMatch
): number {
  // מתאימים תמיד לפני נדחים.

  if (a.match.ok !== b.match.ok) {
    return a.match.ok ? -1 : 1;
  }

  if (a.match.ok) {
    const byScore = compareDescending(
      a.match.score,
      b.match.score
    );

    if (byScore !== 0) return byScore;
  } else {
    const byReasons =
      a.match.reasons.length -
      b.match.reasons.length;

    if (byReasons !== 0) return byReasons;
  }

  const byPriority = compareDescending(
    a.priority,
    b.priority
  );

  if (byPriority !== 0) return byPriority;

  return compareId(a.match.id, b.match.id);
}

export function matchConnectors(
  e: Encounter,
  rules: readonly Rule[]
): Result<Match[]> {

  // שלב 1: ערכים מספריים סופיים.

  if (
    !Number.isFinite(e.angle) ||
    !Number.isFinite(e.gap) ||
    !finiteOptional(e.beamDepth)
  ) {
    return fail(
      'S10-NUM',
      'תיאור המפגש מכיל ערך מספרי לא סופי'
    );
  }

  for (const rule of rules) {
    if (!finiteRule(rule)) {
      return fail(
        'S10-NUM',
        `כלל המחבר ${rule.id} מכיל ערך מספרי לא סופי`
      );
    }
  }

  // שלב 2: טווח זווית המפגש.

  if (e.angle < 0 || e.angle > 180) {
    return fail(
      'S10-ANGLE-RANGE',
      'זווית המפגש חייבת להיות בטווח 0 עד 180 מעלות'
    );
  }

  // שלב 3: תקינות מידות המפגש.

  if (
    e.gap < 0 ||
    (
      e.beamDepth !== undefined &&
      e.beamDepth <= 0
    )
  ) {
    return fail(
      'S10-DIM',
      'המרווח חייב להיות אי שלילי וגובה הקורה חייב להיות חיובי'
    );
  }

  // שלב 4: מזהים ייחודיים.

  const ids = new Set<string>();

  for (const rule of rules) {
    if (ids.has(rule.id)) {
      return fail(
        'S10-DUP',
        `מזהה מחבר כפול בקטלוג: ${rule.id}`
      );
    }

    ids.add(rule.id);
  }

  // שלב 5: תקינות כללי הקטלוג.

  for (const rule of rules) {
    if (!validRule(rule)) {
      return fail(
        'S10-RULE',
        `כלל התאמה פגום עבור המחבר ${rule.id}`
      );
    }
  }

  // שלב 6: הערכת כל המחברים ללא שינוי הקלט.

  const ranked: RankedMatch[] = rules.map(rule => ({
    match: evaluateRule(e, rule),
    priority: rule.priority
  }));

  // שלב 7: דירוג דטרמיניסטי.

  ranked.sort(compareMatches);

  return ok(ranked.map(item => item.match));
}
