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
  /** מעלות מול מישור החיבור, 0–90, ללא חסם המינימום של משתנה הבנייה. */
  angleDeg: number;
  /** warning = חיבור עם אזהרות, error = חיבור שמור שחסום כעת להחלה */
  status: 'none' | 'has' | 'warning' | 'error';
  connectorId?: string;
}

/** פריט בספרייה (מחבר מוכן או של המשתמש) */
export interface ConnectorSummary {
  id: string;
  /** מחבר ספרייה שנערך במקום (קיימת גרסה ערוכה; resetConnector מחזיר לברירת המחדל) */
  modified?: boolean;
  name: string;
  note?: string;
  category: Category;
  source: 'library' | 'user';
  /** האם מתאים למפגש שנשאל עליו */
  fits: boolean;
}

export interface PlateDTO { id: string; memberId:string; name: string; center: Vec3; X: Vec3; Y: Vec3; Z: Vec3; t: number; w: number; h: number; poly: [number, number][] }
export interface HoleDTO {
  id: string; memberId: string; center: Vec3; axis: Vec3; diameter: number
  slotLength?:number
  source: 'bolt' | 'independent'; boltId?: string; operationId?: string
}
export interface LayerDTO {
  memberId: string; entry: Vec3; exit: Vec3; thickness: number
  holeId: string | null; clamped: boolean
}
export interface BoltDTO {
  id: string; d: number; holeD: number; grade: string; length: number; location: 'site' | 'shop'
  head: Vec3; axis: Vec3; grip: number; operationId: string; holeGroupId: string
  /** intended = יעד הקידוח של המנוע. clamped = שכבות שלמות בתחום האחיזה לפי המודל בלבד. */
  intended: string[]; layers: LayerDTO[]; clamped: string[]; unexpected: string[]; unchecked:string[]
  missing: string[]; outsideGrip:string[]; access: 'unchecked'; anchor: boolean
  hardware: { memberId: string; role:'head'|'shank'|'washer'|'nut' }[]
}
export interface IssueDTO {
  code: string; severity: 'error'|'warning'|'info'; message: string
  memberIds: string[]; operationIds: string[]; focus?: Vec3
  depth?: number; stage?: 'beforeSlots'
  /** CD_CONSTRAINT: מזהה האילוץ במסמך (`constraints[].id`) */
  constraintId?: string
}
export interface ConstraintDTO { id: string; label: string; expr: string; ok: boolean; severity: 'error'|'warning'; message?: string; error?: string }
export interface ApplicationDTO {
  state: 'blocked'|'confirm'|'ready'; fieldErrors: Record<string,string>
  /** מפתח השוואה לטיוטה ולממצאים, אינו אישור הנדסי או אסימון אבטחה */
  warningKey?: string
  strength: 'unverified'; production: 'unchecked'
}
export type SeamPickDTO = { m: [number,number,number]; d: [number,number,number] }
export interface SeamPairDTO {
  part: string; to: string; memberIds: [string,string]; available: boolean
  candidates: { a:Vec3; b:Vec3; length:number; gap:number; side:'A'|'B'
    pick:SeamPickDTO; selected:boolean; suggested:boolean; kind:'contact'|'gap'|'slot' }[]
  matches: { operationId:string; index:number; state:'unique'|'missing'|'ambiguous'; candidate:number|null }[]
}
export interface BodyDTO {
  memberId:string; role:'main'|'host'|'plate'|'hardware'|'other'; operationId?:string
  profile:string; frame:{origin:Vec3; ex:Vec3; u:Vec3; v:Vec3}
  /** משולשים במרחב העולם, לפני קידוח. אין קיטום לצורכי תצוגה. */
  triangles:number[]; displayClipped:false; holeIds:string[]; boltId?:string
  slots:{p:Vec3;axis:Vec3;nrm:Vec3;L:number;w:number}[]
  slotGeometry:'none'|'applied'|'unchecked'
}
export interface WeldDTO { id: string; a: number; length: number; location: 'site' | 'shop'; between: [string, string]; lines: { a: Vec3; b: Vec3; gap: number }[] }
export interface MemberDTO { id: string; label: string; profile: string; start: Vec3; end: Vec3 }

export interface QuantitiesDTO { boltCount: number; plateKg: number; weldLen: number; bolts: { spec: string; location: 'site' | 'shop'; qty: number }[]; plates: { id: string; name: string; w: number; h: number; t: number; kg: number }[]; welds: { a: number; location: 'site' | 'shop'; qty: number; totalLen: number }[] }
export interface CheckDTO { rows: { id: string; label: string; demand: number; capacity: number; util: number }[]; maxUtil: number; ok: boolean; warnings: string[]; /** תמיד false עד אימות מהנדס */ verified: boolean }

/** תוצאת בנייה: מה שהעורך מצייר ומציג */
export interface BuildDTO {
  ok: boolean;
  /** שגיאה לפי מזהה פעולה/משתנה במסמך */
  errors: Record<string, string>;
  issues: IssueDTO[];
  /** כל האילוצים המוצהרים של המחבר, גם אלה שמתקיימים */
  constraints: ConstraintDTO[];
  application: ApplicationDTO;
  holes: HoleDTO[];
  plateMassBasis: 'contourBeforeDrilling';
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

export interface HandoffInputDTO { steel: 'S235' | 'S275' | 'S355'; V: number; N: number; category: 'A' | 'B' | 'C'; frictionClass?: 'A' | 'B' | 'C' | 'D'; /** kN·m בטווח מישור הברגים */ M?: number; /** פלטת קצה/אגף מתכופפת: T-stub */ plateBending?: boolean; /** מומנט הקורה בחיבור לעמוד (kN·m) לבדיקת רכיבי עמוד §6.2.6 */ exc?: 1 | 2 | 3 | 4; /** MPa — פלטת בסיס */ fck?: number; /** מ"מ — עומק קבורה/מרחק לקצה בטון/סדוק/קוטר ראש — עוגנים */ hef?: number; cEdge?: number; cracked?: boolean; dh?: number; /** גזירת עוגנים: מרחק לקצה בכיוון הגזירה, עובי אלמנט בטון, מרחק לקצים צדדיים, k8 מ-ETA */ la?: number; M0Rks?: number; alphaM?: number; holesFit?: boolean; /** לוח גיבוי ב-T-stub (מ"מ) */ backingPlateT?: number; /** אקסצנטריות ריתוך: e מ"מ, Mw kN·m */ weldEcc?: { e: number; Mw?: number }; /** עמוד מוקשח */ colStiff?: { transverse?: boolean; bst?: number; tst?: number; supp?: { bs: number; ts: number; sides: 1 | 2 } }; /** עייפות: טווחי כוח שקולים ל-2·10^6 (kN), γMf */ fatigue?: { dV: number; dN: number; gammaMf?: number; gammaFf?: number; joint?: 'preloaded2' | 'preloaded1' | 'bearing' }; cV?: number; hC?: number; c2?: number; k8?: number; tGrout?: number; /** kN, מתיחה חיובית, בסיס */ Nb?: number; Mj?: number; colConn?: 'welded' | 'endplate' }
export interface HandoffDTO { markdown: string; blockers: string[]; ready: boolean; maxUtil: number }

export interface FinSpecDTO { id?: string; name?: string; d: 12 | 16 | 20 | 24; grade?: '8.8' | '10.9'; rows: number; t?: number; a?: number }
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
  seamOptions(jointId:string, doc:ConnectorDoc, part:string): SeamPairDTO[];
  bodies(jointId:string, doc:ConnectorDoc): BodyDTO[];
  assertApplicable(jointId:string, doc:ConnectorDoc, warningKey?:string): void;
  check(jointId: string, doc: ConnectorDoc, loads: Loads): CheckDTO;
  /** חבילת העברה למהנדס (Markdown): ממצאי תקן, קיבולת, הנחות, מה לא נבדק. טרום-תכן בלבד */
  handoff(jointId: string, doc: ConnectorDoc, input: HandoffInputDTO): HandoffDTO;
  /** דף ייצור SVG */
  sheetSvg(jointId: string, doc: ConnectorDoc): string;
  // ── שמירה ──
  /** חיבור חדש / עריכה: מחיל מסמך על המפגש */
  apply(jointId: string, doc: ConnectorDoc, warningKey?:string): void;
  /** סקירה לפני החלה. האסימון זהה למפתח האזהרות של אותה תוצאה כאשר נדרש אישור. */
  review(jointId: string, doc: ConnectorDoc): ReviewDTO;
  /** אלמנטים במפגש שאפשר לקשר לתפקיד קלט (`doc.inputs[].role`): מבניים, קרובים למפגש, לא הראשי/המארח, ובמשפחת החתך המותרת */
  listCandidates(jointId: string, role: string, doc: ConnectorDoc): MemberDTO[];
  /** מחבר סנפיר פרמטרי חדש מ-spec (טהור, לא נשמר): כל מידה נגזרת מ-d בשרשרת משתנים + אילוצי תכן. לשמירה: saveConnector */
  synthesize(spec: FinSpecDTO): ConnectorDoc;
  /** בדיקת מבנה (תלויות, הפניות, אילוצים) של מחבר */
  lint(doc: ConnectorDoc): { issues: { severity: 'error' | 'warning' | 'info'; code: string; message: string }[]; order: string[] };
  /** הסרת המחבר מהמפגש */
  clear(jointId: string): void;
  /** שכפול: יוצר מחבר משתמש חדש מהמקור (המקור לא משתנה) ומחזיר את המזהה */
  duplicate(connectorId: string, newName: string): string;
  /** שמירת מחבר משתמש לספרייה (id קיים = דריסה, רק למקור 'user') */
  /** שמירה במקום: מחבר משתמש — מעדכן; מחבר ספרייה — נשמרת גרסה ערוכה במקומו (ללא שכפול) */
  saveConnector(doc: ConnectorDoc): void;
  /** מחבר ספרייה ערוך חוזר לגרסת המקור */
  resetConnector(id: string): void;
  /** מחיקת מחבר משתמש; מחבר ספרייה מוסתר (ניתן לשחזור). נחסם כל עוד הוחל על מפגש. */
  deleteConnector(id: string): 'deleted' | 'hidden';
  /** כמה מחברי ספרייה מוסתרים כעת */
  hiddenCount(): number;
  restoreHidden(): void;
}
