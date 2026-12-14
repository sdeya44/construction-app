/**
 * T118 — מידות מלאות לחריצים: מקור יחיד לגיליון החלק ולרשימות (XLSX/CSV).
 * נגזר מ-`MarkedPart.slots` והחתך; המוצק, החיבור, `SlotCut` והחתימה לא משתנים.
 * קצה החריץ מעוגל ברדיוס רוחב/2 ועובר את העומק (overcut), כדי שהלשונית תיכנס במלואה.
 */
import { getProfile } from '../profiles/library';
import type { MarkedPart } from './marks';

export interface SlotSpec {
  end: 'A' | 'B';
  view: 'u' | 'v';
  /** הפאות שנחתכות */
  faces: string;
  /** אורך כולל = עומק + רדיוס */
  length: number;
  depth: number;
  width: number;
  radius: number;
  /** מקצה החלק עד תחתית הקשת */
  fromEnd: number;
  /** מצלע הייחוס עד ציר החריץ (חריץ מלמעלה: צלע u תחתונה; בצדדים: תחתית החתך) */
  fromRef: number;
  /** מספר החריצים בפאות (כל חיתוך עובר בשתי פאות נגדיות) */
  qty: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function slotSpecs(part: Pick<MarkedPart, 'slots' | 'profile' | 'length'>): SlotSpec[] {
  if (!part.slots.length) return [];
  const pr = getProfile(part.profile);
  const groups = new Map<string, SlotSpec>();
  for (const x of part.slots) {
    const end: 'A' | 'B' = Math.abs(x.t0) <= Math.abs(part.length - x.t0) ? 'A' : 'B';
    const depth = Math.abs(x.t1 - x.t0), radius = x.w / 2;
    const fromEnd = (end === 'A' ? x.t1 : part.length - x.t1) + radius;
    const fromRef = x.c + (x.view === 'u' ? pr.props.b : pr.props.h) / 2;
    const faces = pr.family === 'CHS' ? 'שני צדדים נגדיים' : x.view === 'u' ? 'פאות עליונה+תחתונה' : 'שתי פאות הצד';
    const s: SlotSpec = { end, view: x.view, faces, length: r1(depth + radius), depth: r1(depth), width: r1(x.w), radius: r1(radius), fromEnd: r1(fromEnd), fromRef: r1(fromRef), qty: 2 };
    const k = [s.end, s.view, s.length, s.width, s.fromEnd, s.fromRef].join('|');
    const g = groups.get(k);
    if (g) g.qty += 2; else groups.set(k, s);
  }
  return [...groups.values()].sort((a, b) => a.end.localeCompare(b.end) || a.view.localeCompare(b.view) || a.fromRef - b.fromRef);
}

export function slotText(s: SlotSpec): string {
  return `קצה ${s.end} · ${s.faces} · אורך ${s.length} (עומק ${s.depth} + R${s.radius}) · רוחב ${s.width} · מקצה ${s.end} ${s.fromEnd} · מצלע ייחוס ${s.fromRef} · ×${s.qty}`;
}
