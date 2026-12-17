/**
 * טבלת כללי ברגים לשימוש האפליקציה (קלט לשלב S1 `checkBoltGroup`).
 * סטטוס: **ממתין לאישור המשתמש מול נוסח התקן** — הערכים הוזנו מהכרות עם EN 1993-1-8 טבלה 3.3 ו-EN 1090-2 טבלה 11,
 * ללא גישה לנוסח התקן בסביבת הפיתוח. המינימומים (1.2/1.2/2.2/2.4) זהים לקבועים שהיו קיימים באפליקציה (`edgeChecks`,
 * `CD_EDGE`) ולכן לא משנים התנהגות. המקסימומים (4t+40, min(14t,200)) מוגדרים אך אינם מוצגים כאזהרות — ראו `appBridge.ts`.
 * כל שינוי ערך כאן = שינוי תקנון: רק באישור המשתמש.
 */
import type { BoltRuleTable } from './stages/boltRules';

export const BOLT_TABLE_VERIFIED = false;

export const BOLT_TABLE: BoltRuleTable = Object.freeze({
  source: { standard: 'EN 1993-1-8 / EN 1090-2', edition: '2005+A1 / 2018 (לא אומת מול הנוסח)', clause: 'טבלה 3.3 / טבלה 11' },
  e1Min: 1.2, e2Min: 1.2, p1Min: 2.2, p2Min: 2.4,
  edgeMaxExposedK: 4, edgeMaxExposedAdd: 40,
  pitchMaxK: 14, pitchMaxAbs: 200,
  clearance: Object.freeze([{ upTo: 14, clearance: 1 }, { upTo: 24, clearance: 2 }, { upTo: 1e9, clearance: 3 }]),
}) as BoltRuleTable;
