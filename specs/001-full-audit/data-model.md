# Phase 1: מבנה רשומת הראיה

זהו מודל של **תיעוד הביקורת**, לא של נתוני האפליקציה.

## EvidenceRecord

| שדה | ערכים | חובה |
|---|---|---|
| `ac` | `AC-XXX-NN` או `EC-NN` | כן |
| `method` | `RUN` / `NT` / `M` / `DEC` | כן |
| `ref` | קובץ ושם בדיקה, `NT-xx`, `M-xx` או `DEC-xx` | כן |
| `version` | גרסת התוכנה שנבדקה (למשל 1.117.0) | כן |
| `commit` | hash | כן |
| `date` | YYYY-MM-DD | כן |
| `result` | `pass` / `fail` / `skipped` / `blocked` | כן |
| `evidence` | פלט, או שם קובץ פלט, או תיאור מדידה | כן |
| `env` | מחשב, דפדפן, תוכנה חיצונית וגרסתה | ל-`M` |
| `note` | — | לא |

## כללים

- `pass` לבדיקה שחזרה מוקדם אסור; נרשם `skipped`.
- ראיה מגרסה קודמת אינה תקפה אם קובצי המקור של המודול השתנו מאז (לפי `tests/modules.mjs`).
- בלי נתוני לקוחות, מחירים או קבצי ספק בתוך `evidence` (עיקרון II).

## מעברי סטטוס של קריטריון

```text
CODE / NOT-VERIFIED ──pass──▶ UNIT | E2E | UNIT+E2E | MANUAL
                    ──fail──▶ FAILED (ממצא; תיקון רק בבקשה מפורשת)
                    ──skipped/blocked──▶ ללא שינוי
                    ──DEC──▶ ממתין להחלטה ← ואז נבדק מול ההחלטה
UNIT | E2E | MANUAL ──שינוי במקור המודול──▶ דורש הרצה חוזרת
```

`MANUAL` ו-`FAILED` הם ערכים חדשים ביחס למקרא ב-[spec.md](./spec.md).

## היכן רושמים

`specs/001-full-audit/evidence.md` — נוצר בשלב הביצוע, שורה לכל `EvidenceRecord`.
