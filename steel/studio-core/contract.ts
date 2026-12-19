/**
 * חוזה הסטודיו (studio-core). JSON בלבד: מספרים, מחרוזות, מערכים. יחידות: מ"מ, מעלות. מערכת עולם Z-up.
 * ממשק משתמש חדש מדבר *רק* דרך `StudioApi`. הוא לא מייבא דבר מ-`../src` — אסור.
 * `ConnectorDoc` הוא ה-`CustomDetail` של התוכנה כלשונו: זה פורמט השמירה, ולכן הטבעה חזרה אינה דורשת המרה.
 */
import type { CustomDetail } from '../src/model/types';

export type Vec3 = { x: number; y: number; z: number };
export type ConnectorDoc = CustomDetail;
export type Category = 'beam' | 'cleat' | 'base' | 'plate' | 'other';

/** מפגש בין אלמנטים (שורה ברשימת המפגשים) */
export interface JointDTO {
  id: string;
  label: string;
  main: { id: string; profile: string; label: string };
  host: { id: string; profile: string; label: string } | null; // null = קצה חופשי (למשל בסיס עמוד)
  end: string; // 'start' | 'end' | 'x:<מזהה>' (אתר באמצע אלמנט)
  angleDeg: number;
  /** none = אין מחבר · has = יש מחבר שנבנה תקין · error = יש מחבר עם שגיאות */
  status: 'none' | 'has' | 'error';
  connectorId?: string;
}

/** פריט בספרייה (מחבר מוכן או של המשתמש) */
export interface ConnectorSummary {
  id: string;
  name: string;
  note?: string;
  category: Category;
  source: 'library' | 'user';
  /** האם מתאים למפגש שנשאל עליו */
  fits: boolean;
}

export interface PlateDTO { id: string; name: string; center: Vec3; X: Vec3; Y: Vec3; Z: Vec3; t: number; w: number; h: number; poly: [number, number][] }
export interface BoltDTO { id: string; d: number; holeD: number; grade: string; length: number; location: 'site' | 'shop'; head: Vec3; axis: Vec3 }
export interface WeldDTO { id: string; a: number; length: number; location: 'site' | 'shop'; between: [string, string]; lines: { a: Vec3; b: Vec3; gap: number }[] }
export interface MemberDTO { id: string; label: string; profile: string; start: Vec3; end: Vec3 }

export interface QuantitiesDTO { boltCount: number; plateKg: number; weldLen: number; bolts: { spec: string; location: 'site' | 'shop'; qty: number }[]; plates: { id: string; name: string; w: number; h: number; t: number; kg: number }[]; welds: { a: number; location: 'site' | 'shop'; qty: number; totalLen: number }[] }
export interface CheckDTO { rows: { id: string; label: string; demand: number; capacity: number; util: number }[]; maxUtil: number; ok: boolean; warnings: string[]; /** תמיד false עד אימות מהנדס */ verified: boolean }

/** תוצאת בנייה: מה שהעורך מצייר ומציג */
export interface BuildDTO {
  ok: boolean;
  /** שגיאה לפי מזהה פעולה/משתנה במסמך */
  errors: Record<string, string>;
  issues: { code: string; severity: string; message: string }[];
  /** ערכי הנוסחאות: משתנים ותוצאות פעולות */
  values: Record<string, number>;
  members: MemberDTO[]; // האלמנטים אחרי חיתוך (לציור)
  plates: PlateDTO[];
  bolts: BoltDTO[];
  welds: WeldDTO[];
  quantities: QuantitiesDTO;
}

export interface ReviewDTO {
  /** true = apply ייכשל תמיד (שגיאת בנייה או ממצא error) */
  blocked: boolean;
  warnings: { code: string; message: string }[];
  /** נדרש ל-apply כש-warnings לא ריק. משתנה עם כל שינוי במסמך, במפגש או בממצאים — אישור ישן לא תקף */
  token: string;
}

export interface Loads { V: number; N: number; steel: 'S235' | 'S275' | 'S355' }

export interface StudioApi {
  // ── מפגשים ──
  listJoints(): JointDTO[];
  // ── ספרייה ──
  listConnectors(jointId: string): ConnectorSummary[];
  /** המסמך המלא של מחבר מהספרייה או של המשתמש */
  getConnector(connectorId: string): ConnectorDoc | null;
  /** המחבר המוחל כרגע על המפגש (null אם אין) */
  getApplied(jointId: string): ConnectorDoc | null;
  // ── עריכה (טהור: לא שומר דבר) ──
  build(jointId: string, doc: ConnectorDoc): BuildDTO;
  check(jointId: string, doc: ConnectorDoc, loads: Loads): CheckDTO;
  /** דף ייצור SVG */
  sheetSvg(jointId: string, doc: ConnectorDoc): string;
  // ── שמירה ──
  /** חיבור חדש / עריכה: מחיל מסמך על המפגש */
  apply(jointId: string, doc: ConnectorDoc, ackToken?: string): void;
  /** סקירה לפני החלה: חסימה, האזהרות, ואסימון אישור קשור למסמך ולממצאים כפי שהם עכשיו */
  review(jointId: string, doc: ConnectorDoc): ReviewDTO;
  /** הסרת המחבר מהמפגש */
  clear(jointId: string): void;
  /** שכפול: יוצר מחבר משתמש חדש מהמקור (המקור לא משתנה) ומחזיר את המזהה */
  duplicate(connectorId: string, newName: string): string;
  /** שמירת מחבר משתמש לספרייה (id קיים = דריסה, רק למקור 'user') */
  saveConnector(doc: ConnectorDoc): void;
}
