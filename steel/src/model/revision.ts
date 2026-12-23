/** כללי מספור מהדורות — משותף לפקודות (`commands.ts`), למיגרציה (`migrate.ts`) ולשחזור גרסה */
import type { Project, RevisionEntry, RevisionState } from './types';

export const nextRev = (r: string) => (/^[A-Y]$/.test(r) ? String.fromCharCode(r.charCodeAt(0) + 1) : `${r}1`);

/**
 * שחזור גרסה שמורה אינו מסיר אישור בשקט (החלטת בעלים 14.12): אם בגרסה המשוחזרת חסרות רשומות אישור של הפרויקט,
 * כל היומן הנוכחי נשמר ונפתחת מהדורה חדשה בטיוטה.
 */
export function keepApprovals(current: RevisionState, restored: Project): Project {
  const has = (e: RevisionEntry) => restored.revision.log.some((r) => r.status === 'approved' && r.rev === e.rev && r.date === e.date);
  if (current.log.every((e) => e.status !== 'approved' || has(e))) return restored;
  const rev = nextRev(current.current);
  return { ...restored, revision: { current: rev, locked: false, log: [...current.log, { rev, date: new Date().toISOString(), note: 'שוחזרה גרסה שמורה', status: 'draft' }] } };
}
