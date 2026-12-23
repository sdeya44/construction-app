import { useSyncExternalStore } from 'react';
import { History } from './commands/history';
import { CommandError, deleteMembers, type Command } from './commands/commands';
import { generate } from './geometry/generate';
import { newProject } from './model/defaults';
import { loadNotices, strutConvertedCount, type LoadNotice } from './model/migrate';
import type { DerivedModel, MemberKind, Project } from './model/types';
import { saveProject } from './persist/idb';
import { linkedName, writeLinked, type LinkResult } from './persist/fileLink';

export type ViewName = 'iso' | 'front' | 'back' | 'left' | 'right' | 'top';
export type Tool = 'select' | 'measure';

export interface ViewState {
  projection: 'ortho' | 'persp';
  render: 'solid' | 'wire';
  grid: boolean;
  dims: boolean;
  labels: boolean;
  split: boolean;
  /** הצגת משטחי החיפוי (שקופים) */
  cladding: boolean;
  clip: { enabled: boolean; axis: 'X' | 'Y' | 'Z'; pos: number; flip: boolean };
}

export interface Toast { id: number; kind: 'ok' | 'error' | 'info'; text: string }

export interface AppState {
  project: Project;
  derived: DerivedModel;
  selection: string[];
  hidden: string[];
  isolated: string[] | null;
  filter: Record<MemberKind, boolean>;
  tool: Tool;
  view: ViewState;
  toasts: Toast[];
  /** T120: הכתיבה לקובץ המקושר נכשלה — באנר עד להצלחה / גיבוי / פרויקט אחר */
  linkError?: { name: string } | null;
  saveState: 'saved' | 'dirty' | 'saving' | 'error';
  canUndo: boolean; canRedo: boolean;
  undoLabel?: string; redoLabel?: string;
  /** חיבור פתוח בעורך החיבורים */
  activeConn: string | null;
  /** הצומת הפתוח בעץ התפריטים (למניעת כפילות עם פאנל האלמנט) */
  navKey?: string;
  /** חלון בדיקת פלטת ראש עמוד (מזהה חיבור) */
  eaveCheck: string | null;
  /** סטודיו פרטי חיבור: מפתח האתר (קצה אלמנט) הפתוח לעריכה */
  detailStudio: string | null;
  /** חיבור שהפלטות שלו נערכות בסטודיו (אשף הפלטה כחלק מהסטודיו) */
  studioConn?: string | null;
  /** פרט התחלתי לסטודיו (הפוך לתבנית מהמודל): נטען פעם אחת בפתיחה ואז מתנקה */
  studioDraft?: import('./model/types').CustomDetail | null;
  /** אשף החיבורים פתוח על חיבור (1.42) */
  connWizard?: string | null;
  /** הסטודיו נפתח מהאשף: בסגירה חוזרים לאשף על החיבור (או על החיבור החדש באותו אתר); `pick` = הפרט שנשמר/הוחל אחרון */
  studioReturn?: { connId: string; site: string; pick?: string } | null;
  /** מועמד לבחירה מראש כשהאשף נפתח (חזרה מהסטודיו) — נקרא פעם אחת */
  wizardPick?: string | null;
  /** קצה מבוקש לאשף (`אלמנט|start/end`) — כשהחיבור מכסה כמה קצוות */
  wizardSite?: string | null;
  /** ספריית החיבורים פתוחה */
  connLibraryOpen?: boolean;
  /** היקף העבודה בלחיצה על אלמנט (1.45): one / asm / line / frame / similar */
  propScope?: 'one' | 'asm' | 'asmall' | 'line' | 'frame' | 'similar' | null;
  /** להציג בתלת-ממד רק את ההיקף שנבחר */
  scopeIsolate?: boolean;
  /** לחיצה נוספת באותה נקודה בתלת-ממד תבחר את זה (רמז בסרגל הצף); 'gutter' = המזחלה שלפני */
  pickNext?: string | null;
  /** 1.57: צעדים שבוצעו מאז פתיחת האשף (טרנזקציה) */
  txSteps?: number;
  /** 1.55.2: חלון רכיב פתוח — לחיצה במודל מעדיפה את אלמנטי הרכיב (לפני חגורות/פטות שלפניהם) */
  pickPrefer?: string | null;
  /** הדגשת ההיקף שנבחר בחלון האלמנט (כתום) */
  scopeHi?: string[] | null;
  /** המבט מוקרב לצומת (עריכת חיבור) — מוצג כפתור "חזרה למודל המלא" */
  viewFocused?: boolean;
  scopeIsoOwned?: boolean;
  /** שרטוט לפתיחה במצב שרטוטים */
  drawingFocus?: string | null;
  /** מזחלה שנבחרה בלחיצה (מזהה המישור) — פותח את אשף המזחלה */
  activeGutter?: string | null;
  measure: { a?: { x: number; y: number; z: number }; b?: { x: number; y: number; z: number } };
  /** צביעת המודל: לפי סוג (רגיל) או לפי הערכת גדלים */
  colorMode: 'kind' | 'sizing';
  revision: number;
  /** הודעות טעינה (שינויים שנעשו בפתיחת קובץ ישן) — נשארות עד סגירה ביד או טעינה אחרת */
  notices?: string[];
}

type Listener = () => void;

class Store {
  private history: History;
  private listeners = new Set<Listener>();
  private toastNo = 0;
  private saveTimer: number | undefined;
  state: AppState;

  constructor(p: Project) {
    this.history = new History(p);
    this.state = {
      project: p, derived: generate(p), selection: [], hidden: [], isolated: null,
      filter: { column: true, rafter: true, beam: true, brace: true, purlin: true, girt: true, cleat: true, plate: true, bolt: true, anchor: true },
      tool: 'select',
      view: {
        projection: 'persp', render: 'solid', grid: true, dims: true, labels: true, split: false, cladding: true,
        clip: { enabled: false, axis: 'Y', pos: 0, flip: false },
      },
      toasts: [], saveState: 'saved', canUndo: false, canRedo: false, measure: {}, revision: 0, activeConn: null, eaveCheck: null, detailStudio: null, colorMode: 'kind', propScope: (() => { try { const v = localStorage.getItem('ksp-prop-scope'); return v === 'one' || v === 'asm' || v === 'asmall' || v === 'line' || v === 'frame' || v === 'similar' ? v : null; } catch { return null; } })(),
    };
  }

  subscribe = (l: Listener) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  private emit() { for (const l of this.listeners) l(); }
  set(patch: Partial<AppState>) {
    this.state = { ...this.state, ...patch, revision: this.state.revision + 1 };
    this.emit();
  }

  private syncHistory(project: Project, dirty = true) {
    const derived = generate(project);
    const exists = new Set(derived.members.map((m) => m.id));
    this.set({
      project, derived,
      selection: this.state.selection.filter((id) => exists.has(id)),
      canUndo: this.history.canUndo, canRedo: this.history.canRedo,
      undoLabel: this.history.undoLabel, redoLabel: this.history.redoLabel, txSteps: this.history.txSteps,
      saveState: dirty ? 'dirty' : this.state.saveState,
    });
    if (dirty) this.scheduleSave();
  }

  /** מריץ פקודה; כשל מוצג כהודעה והמודל אינו משתנה. מחזיר true בהצלחה. */
  exec(cmd: Command): boolean {
    try {
      const p = this.history.exec(cmd);
      this.syncHistory(p);
      return true;
    } catch (e) {
      const msg = e instanceof CommandError ? e.message : `שגיאה: ${(e as Error).message}`;
      this.toast('error', msg);
      return false;
    }
  }
  /** T119: מחיקה — הודעת שחזור רק אם המודל באמת השתנה (נעילה / פקודה ריקה — בלי הודעה) */
  execDelete(cmd: Command, what: string, kind: Toast['kind'] = 'info', extra = ''): boolean {
    const before = this.history.current;
    const ok = this.exec(cmd);
    if (ok && this.history.current !== before) this.toast(kind, `${what} — לשחזור: Ctrl+Z${extra}`);
    return ok;
  }
  /** מחיקת אלמנטים (מקש, לוח פקודות, תפריט הקשר, סרגל) */
  deleteElements(ids: string[]): boolean {
    const by = this.state.derived.byId;
    if (!ids.length) return false;
    const cols = ids.filter((x) => by.get(x)?.kind === 'column').length, rafs = ids.filter((x) => by.get(x)?.kind === 'rafter').length;
    const main = cols || rafs ? ` (כולל ${[cols ? `${cols} עמודים` : '', rafs ? `${rafs} קורות גג` : ''].filter(Boolean).join(' ו-')})` : '';
    return this.execDelete(deleteMembers(ids), ids.length === 1 ? `נמחק אלמנט אחד${main}` : `נמחקו ${ids.length} אלמנטים${main}`, main ? 'error' : 'info', ', או "שחזור" בסרגל הכלים');
  }
  // 1.57: טרנזקציה של אשף (ראו History)
  txBegin() { this.history.txBegin(); this.set({ txSteps: 0 }); }
  txCommit(label: string) { this.history.txCommit(label); this.syncHistory(this.history.current); this.set({ txSteps: 0 }); }
  txCancel() { if (this.history.txCancel()) { this.syncHistory(this.history.current, true); this.toast('info', 'השינויים בוטלו'); } this.set({ txSteps: 0 }); }
  /** שחזור בתוך האשף — רק צעדים שבוצעו מאז שנפתח */
  txUndo() { if (this.history.txSteps > 0) this.undo(); }
  undo() {
    if (this.history.undoBlocked) { this.toast('info', 'המהדורה מאושרת; לשינוי יש לפתוח מהדורה חדשה.'); return; }
    const l = this.history.undo(); if (l) { this.syncHistory(this.history.current); this.toast('info', `בוטל: ${l}`); }
  }
  redo() { const l = this.history.redo(); if (l) { this.syncHistory(this.history.current); this.toast('info', `בוצע שוב: ${l}`); } }

  loadProject(p: Project, dirty = false) {
    const found = loadNotices(p);
    const save = dirty || found.length > 0; // המרה בטעינה נשמרת, כדי שלא תחזור
    this.history.reset(p);
    this.set({ selection: [], hidden: [], isolated: null, measure: {}, notices: [], ...(p.id !== this.state.project.id ? { linkError: null } : {}) });
    this.syncHistory(p, save);
    if (found.length) this.set({ notices: found.flatMap((n) => noticeText(n, this.state.derived.connections)) });
    if (!save) this.set({ saveState: 'saved' });
  }

  /** גזירה מחדש של המודל (למשל אחרי ייבוא קטלוג חתכים) בלי לשנות היסטוריה. */
  rederive() { this.syncHistory(this.history.current, false); }

  select(ids: string[], mode: 'replace' | 'toggle' | 'add' = 'replace') {
    let sel: string[];
    if (mode === 'replace') sel = ids;
    else if (mode === 'add') sel = [...new Set([...this.state.selection, ...ids])];
    else {
      const s = new Set(this.state.selection);
      for (const id of ids) { if (s.has(id)) s.delete(id); else s.add(id); }
      sel = [...s];
    }
    // REV-F09: עורך חיבור פתוח נשאר רק כשהבחירה החדשה שייכת לחיבור (חלקיו/אלמנטיו); בחירה אחרת או ריקה — העורך נסגר ומוצגים מאפייני הבחירה
    const ac = this.state.activeConn;
    const conn = ac ? this.state.derived.connById.get(ac) : undefined;
    const keep = !!conn && sel.length > 0 && sel.every((id) => conn.parts.includes(id) || conn.members.includes(id));
    this.set({ selection: sel, pickNext: null, ...(ac && !keep ? { activeConn: null } : {}) });
  }

  setView(patch: Partial<ViewState>) { this.set({ view: { ...this.state.view, ...patch } }); }

  toast(kind: Toast['kind'], text: string) {
    const t = { id: ++this.toastNo, kind, text };
    this.set({ toasts: [...this.state.toasts, t] });
    setTimeout(() => this.set({ toasts: this.state.toasts.filter((x) => x.id !== t.id) }), kind === 'error' ? 7000 : 3500);
  }

  private linkSeq = 0;
  private linkDone = 0;
  nextLinkSeq() { return ++this.linkSeq; }
  /** תוצאה של כתיבה ישנה שהסתיימה אחרי חדשה — לא דורסת */
  linkResult(projectId: string, name: string | null, r: LinkResult, seq = this.nextLinkSeq()) {
    if (seq < this.linkDone || r === 'none' || projectId !== this.state.project.id) return;
    this.linkDone = seq;
    this.set({ linkError: r === 'failed' && name ? { name } : null });
  }

  private scheduleSave() {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.saveNow('שמירה אוטומטית'), 800);
  }
  async saveNow(reason = 'שמירה'): Promise<boolean> {
    window.clearTimeout(this.saveTimer);
    this.set({ saveState: 'saving' });
    const snap = this.state.project;
    try {
      await saveProject(snap, reason);
      const seq = this.nextLinkSeq();
      void writeLinked(snap).then((r) => this.linkResult(snap.id, linkedName(snap.id), r, seq));
      // שינוי שנעשה בזמן השמירה — עדיין לא נשמר: נשארים "לא שמור" והשמירה המתוזמנת תשמור אותו
      if (this.state.project !== snap) { this.set({ saveState: 'dirty' }); this.scheduleSave(); return true; }
      this.set({ saveState: 'saved' });
      return true;
    } catch (e) {
      this.set({ saveState: 'error' });
      this.toast('error', `השמירה נכשלה: ${(e as Error).message}`);
      return false;
    }
  }
}

function noticeText(n: LoadNotice, conns: DerivedModel['connections']): string[] {
  if (n.code === 'STOCK_LENGTH') return ['אורך חומר הגלם בקובץ לא תקין — הוחלף בברירת המחדל (12 מ\').'];
  if (n.code !== 'STRUT_WELD') return [];
  const out = [`הומרו ${strutConvertedCount(n, conns)} חיבורי תמוכה מריתוך ישיר לפלטת קצה מוברגת.`];
  if (n.newRevision) out.push(`החיבור השתנה — נפתחה מהדורה ${n.newRevision} בטיוטה ונדרש אישור מחדש. רשומת האישור הקודמת נשמרה.`);
  return out;
}

export const store = new Store(newProject());

export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(store.subscribe, () => sel(store.state), () => sel(store.state));
}

declare global { interface Window { __ksp?: any } }
