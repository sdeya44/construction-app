
// הנחות: הקלט תואם לטיפוסים המוצהרים.
// ממצאים שלא נבדקו אינם משתתפים בסיכום או בשער השחרור.
// ממצא ראשון מוחזר כעותק; ערך where ריק אינו מוצג.

export type QaSeverity = 'error' | 'warning' | 'info';
export type QaStatus = 'green' | 'yellow' | 'red' | 'gray';

export interface QaFact {
  code: string;
  severity: QaSeverity;
  where?: string;
  text?: string;
  needsDecision?: boolean;
}

export interface QaInput {
  checked: boolean;
  facts: readonly QaFact[];
}

export interface QaSummary {
  status: QaStatus;
  counts: {
    error: number;
    warning: number;
    info: number;
  };
  codes: Record<string, number>;
  first?: QaFact;
  reasonHe: string;
}

export interface QaCatalogEntry {
  code: string;
  group: string;
  labelHe: string;
  critical: boolean;
}

export const QA_CATALOG: readonly QaCatalogEntry[] =
  Object.freeze(
    ([
      {
        code: 'QA-CLASH',
        group: 'התנגשות',
        labelHe: 'התנגשות בלתי רצויה',
        critical: true,
      },
      {
        code: 'QA-HOLE-OUT',
        group: 'חורים וברגים',
        labelHe: 'קדח מחוץ לחלק',
        critical: true,
      },
      {
        code: 'QA-BOLT-MISS',
        group: 'חורים וברגים',
        labelHe: 'בורג שאינו עובר בחלקים המיועדים',
        critical: true,
      },
      {
        code: 'QA-HOLE-DUP',
        group: 'חורים וברגים',
        labelHe: 'חורים כפולים או חופפים',
        critical: false,
      },
      {
        code: 'QA-PLATE-FREE',
        group: 'חיבור',
        labelHe: 'פלטה שאינה מחוברת',
        critical: true,
      },
      {
        code: 'QA-WELD-NOCONTACT',
        group: 'חיבור',
        labelHe: 'ריתוך ללא מגע מתאים',
        critical: true,
      },
      {
        code: 'QA-CONSTRAINT',
        group: 'אילוצים',
        labelHe: 'אילוצים סותרים',
        critical: true,
      },
      {
        code: 'QA-CUT-MISSING',
        group: 'חיתוך',
        labelHe: 'חיתוך חסר',
        critical: true,
      },
      {
        code: 'QA-GEOM-INVALID',
        group: 'גאומטריה',
        labelHe: 'גאומטריה לא חוקית',
        critical: true,
      },
      {
        code: 'QA-ACCESS',
        group: 'גישה',
        labelHe: 'גישה פיזית לברגים',
        critical: false,
      },
      {
        code: 'QA-PROFILE-CHANGED',
        group: 'עדכניות',
        labelHe: 'שיבוש בעקבות שינוי פרופיל',
        critical: false,
      },
      {
        code: 'QA-REF-LOST',
        group: 'אילוצים',
        labelHe: 'מחבר שאיבד את הייחוס שלו',
        critical: true,
      },
      {
        code: 'QA-DRAWING-STALE',
        group: 'עדכניות',
        labelHe: 'שרטוט שאינו מעודכן',
        critical: false,
      },
    ] satisfies QaCatalogEntry[]).map(
      (entry) => Object.freeze(entry),
    ),
  );

const STATUS_RANK: Readonly<Record<QaStatus, number>> =
  Object.freeze({
    green: 0,
    gray: 1,
    yellow: 2,
    red: 3,
  });

const STATUS_REASON: Readonly<Record<QaStatus, string>> =
  Object.freeze({
    green: 'עבר את הבדיקות הגאומטריות',
    yellow: 'דורש בדיקה או החלטה',
    red: 'שגיאה המחייבת טיפול',
    gray: 'טרם נבדק',
  });

function catalogEntry(
  code: string,
): QaCatalogEntry | undefined {
  return QA_CATALOG.find((entry) => entry.code === code);
}

export function labelOf(code: string): string {
  return catalogEntry(code)?.labelHe ?? code;
}

function emptyCounts(): QaSummary['counts'] {
  return {
    error: 0,
    warning: 0,
    info: 0,
  };
}

// הגנה מפני קודים המתנגשים במאפייני Object.
function addCode(
  codes: Record<string, number>,
  code: string,
  amount: number,
): void {
  if (Object.prototype.hasOwnProperty.call(codes, code)) {
    codes[code] += amount;
    return;
  }

  Object.defineProperty(codes, code, {
    value: amount,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

function makeSummary(
  status: QaStatus,
  counts: QaSummary['counts'],
  codes: Record<string, number>,
  first?: QaFact,
): QaSummary {
  return {
    status,
    counts,
    codes,
    ...(first === undefined ? {} : { first: { ...first } }),
    reasonHe: STATUS_REASON[status],
  };
}

export function summarize(input: QaInput): QaSummary {
  const counts = emptyCounts();
  const codes: Record<string, number> = {};

  if (!input.checked) {
    return makeSummary('gray', counts, codes);
  }

  let firstError: QaFact | undefined;
  let firstWarning: QaFact | undefined;
  let firstDecision: QaFact | undefined;

  for (const fact of input.facts) {
    addCode(codes, fact.code, 1);

    switch (fact.severity) {
      case 'error':
        counts.error += 1;
        firstError ??= fact;
        break;

      case 'warning':
        counts.warning += 1;
        firstWarning ??= fact;
        break;

      case 'info':
        counts.info += 1;
        break;
    }

    if (fact.needsDecision === true) {
      firstDecision ??= fact;
    }
  }

  const status: QaStatus =
    firstError !== undefined
      ? 'red'
      : firstWarning !== undefined ||
          firstDecision !== undefined
        ? 'yellow'
        : 'green';

  return makeSummary(
    status,
    counts,
    codes,
    firstError ?? firstWarning ?? firstDecision,
  );
}

export function aggregate(
  items: readonly QaSummary[],
): QaSummary {
  const counts = emptyCounts();
  const codes: Record<string, number> = {};

  if (items.length === 0) {
    return makeSummary('gray', counts, codes);
  }

  let selected: QaSummary | undefined;

  for (const item of items) {
    counts.error += item.counts.error;
    counts.warning += item.counts.warning;
    counts.info += item.counts.info;

    for (const code of Object.keys(item.codes)) {
      addCode(codes, code, item.codes[code]);
    }

    // בשוויון נשמר הפריט הראשון לפי סדר הקלט.
    if (
      selected === undefined ||
      STATUS_RANK[item.status] >
        STATUS_RANK[selected.status]
    ) {
      selected = item;
    }
  }

  return makeSummary(
    selected?.status ?? 'gray',
    counts,
    codes,
    selected?.first,
  );
}

export interface GateBlocker {
  id: string;
  code: string;
  text: string;
}

export function releaseGate(
  items: readonly {
    id: string;
    input: QaInput;
  }[],
  opts?: {
    blockUnchecked?: boolean;
  },
): {
  allowed: boolean;
  blockers: GateBlocker[];
} {
  const blockers: GateBlocker[] = [];

  for (const item of items) {
    if (!item.input.checked) {
      if (opts?.blockUnchecked === true) {
        blockers.push({
          id: item.id,
          code: 'QA-UNCHECKED',
          text: 'טרם נבדק',
        });
      }

      continue;
    }

    for (const fact of item.input.facts) {
      if (fact.severity !== 'error') {
        continue;
      }

      // קוד לא מוכר נחשב קריטי מטעמי בטיחות.
      const critical =
        catalogEntry(fact.code)?.critical ?? true;

      if (!critical) {
        continue;
      }

      const label = labelOf(fact.code);

      blockers.push({
        id: item.id,
        code: fact.code,
        text: fact.where
          ? `${label} \u2014 ${fact.where}`
          : label,
      });
    }
  }

  return {
    allowed: blockers.length === 0,
    blockers,
  };
}
