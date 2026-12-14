# מודל נתונים — 002-audit-fixes

## שינויים שנשמרים בקובץ (T111 בלבד)

`SCHEMA_VERSION`: 8 → 9.

| שדה | לפני (v8) | אחרי (v9) |
|---|---|---|
| `building.bracing.rafterStruts.detail` | `endplate` / `fin` / `weld` | `endplate` / `fin` |
| `building.bracing.rafterStruts.rows[].detail` | כנ"ל | כנ"ל |
| `connLibrary[].detail` (משפחה `strut`) | כולל `strut.weld` | `strut.endplate` |
| `detailAssign` / `detailParams` לתמוכות | ייתכן עותק פרט ריתוך | מוסרים |
| `connectionOverrides["C.RS<n>.*"].status` | כלשהו | מוסר לחיבורים שהומרו |
| `revision` (רק אם נעול והייתה המרה) | `locked: true` | מהדורה הבאה, `locked: false`, רשומת `draft` עם הסבר |

### כללים

- רשומות `revision.log` קיימות, כולל `snapshot`, אינן משתנות.
- המיגרציה טהורה על JSON ואינה מריצה `generate`.
- קובץ v9 אינו עובר המרה שוב.
- "שורה הומרה" = `row.detail === 'weld'`, או `row.detail` ריק וברירת המחדל `weld`.
- `nextRev` עובר מ-`commands/commands.ts` למודל, כדי שגם המיגרציה תשתמש בו.

### ניקוי בטעינה (T122, בלי שינוי גרסה)

| שדה | תקף | אחרת |
|---|---|---|
| `settings.stockLength` | סופי ו-≥ 500 | 12000 |
| `settings.stockLengths` | לא ריק, כל ערך תקף | `[6000, 12000]` |

## טיפוסים נגזרים (לא נשמרים)

| ישות | שדות | הערה |
|---|---|---|
| `SpliceInfo.status` | `requires-design` / `bolted` / `welded` | T116 |
| `Connection.spliceRef?` | `"<memberId>\|<t>"` | T116 — תושבת תפר |
| `LoadNotice` | `code: 'STRUT_WELD' \| 'STOCK_LENGTH'`, `rows?: number[]`, `newRevision?: string` | ב-`WeakMap` ליד `migrate` |
| `SlotSpec` | `end: 'A'\|'B'`, `faces`, `length`, `width`, `radius`, `fromEnd`, `fromRef`, `qty` | T118 — נגזר מ-`MarkedPart.slots` וחתך |
| `ValidationIssue` חדשים | `SPLICE_ZONE`, `PLAN_TAPER_ANGLE` (`warning`) | T117, T121 |

## מצב אפליקציה (`store.ts`)

| שדה | תוכן | מעברים |
|---|---|---|
| `notices` | הודעות טעינה | נקבע ב-`loadProject`; נסגר ביד המשתמש או בטעינה אחרת |
| `linkError` | `{ name }` או ריק | כתיבה נכשלה → מוצג; כתיבה הצליחה / גיבוי / פרויקט אחר → ריק |

## היסטוריה (T112)

`לא נעול --approveRevision--> נעול (past=[], future=[])`
`נעול --openNewRevision--> לא נעול` — ביטול מחזיר לנעול, ולא אחורה ממנו.
