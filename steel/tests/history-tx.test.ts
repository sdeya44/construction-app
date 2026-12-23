import { expect, it } from 'vitest';
import { approveRevision, openNewRevision, setCleat, setPurlinSide } from '../src/commands/commands';
import { keepApprovals } from '../src/model/revision';
import { generate } from '../src/geometry/generate';
import { History } from '../src/commands/history';
import { newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';

/** TX-01 (1.57): טרנזקציה של אשף — שינוי חי; אישור = צעד Undo אחד; ביטול = חזרה למצב שלפני, בלי "בצע שוב" */
const setW = (w: number) => ({ label: `רוחב ${w}`, run: (p: Project) => ({ ...p, building: { ...p.building, width: w } }) });
it('TX-01: אישור מאחד צעדים, ביטול מחזיר', () => {
  const h = new History(newProject());
  const w0 = h.current.building.width;
  h.exec(setW(10000));
  h.txBegin();
  h.exec(setW(11000)); h.exec(setW(12000)); h.exec(setW(13000));
  expect(h.txSteps).toBe(3);
  h.txCommit('אשף: קשיחות קירות');
  expect(h.current.building.width).toBe(13000);
  expect(h.undoLabel).toBe('אשף: קשיחות קירות');
  h.undo();
  expect(h.current.building.width).toBe(10000); // צעד אחד מחזיר את כל האשף
  // ביטול
  h.txBegin();
  h.exec(setW(15000)); h.exec(setW(16000));
  expect(h.txCancel()).toBe(true);
  expect(h.current.building.width).toBe(10000);
  expect(h.canRedo).toBe(false);
  // ביטול בלי שינויים — לא עושה כלום
  h.txBegin(); expect(h.txCancel()).toBe(false);
  // אישור בלי שינויים — לא נוסף צעד
  h.txBegin(); h.txCommit('x'); expect(h.undoLabel).toBe('רוחב 10000');
  void w0;
});

const approved = (h: History) => h.current.revision.log.filter((e) => e.status === 'approved').length;

it('TX-02: אחרי אישור — 200 ביטולים ו"בצע שוב" לא פותחים את הנעילה ולא מוחקים את הרשומה', () => {
  const h = new History(newProject());
  h.exec(setW(10000));
  h.exec(approveRevision('אושר'));
  for (let i = 0; i < 200; i++) {
    h.undo();
    expect(h.current.revision.locked).toBe(true);
    expect(approved(h)).toBe(1);
  }
  expect(h.canRedo).toBe(false);
  expect(h.redo()).toBeNull();
  expect(h.undoBlocked).toBe(true);
  expect(h.current.building.width).toBe(10000);
});

it('TX-03: במהדורה חדשה הביטול עוצר במצב המאושר והנעול', () => {
  const h = new History(newProject());
  h.exec(approveRevision('אושר'));
  h.exec(openNewRevision('שינוי'));
  h.exec(setW(11000)); h.exec(setW(12000));
  for (let i = 0; i < 10; i++) { h.undo(); expect(approved(h)).toBe(1); }
  expect(h.current.revision).toMatchObject({ current: 'A', locked: true });
  expect(h.undoBlocked).toBe(true);
});

it('TX-04: אישור בזמן אשף פתוח — ביטול האשף לא מבטל את האישור', () => {
  const h = new History(newProject());
  h.txBegin();
  h.exec(setW(11000));
  h.exec(approveRevision('אושר'));
  h.txCancel();
  expect(h.current.revision.locked).toBe(true);
  expect(approved(h)).toBe(1);
  expect(h.current.building.width).toBe(11000);
});

it('TX-05: לפני אישור ראשון הביטול עובד כרגיל', () => {
  const h = new History(newProject());
  const w0 = h.current.building.width;
  h.exec(setW(11000));
  expect(h.undoBlocked).toBe(false);
  h.undo();
  expect(h.current.building.width).toBe(w0);
  expect(h.undoBlocked).toBe(false);
});

it('TX-06: שחזור גרסה שקדמה לאישור — היומן נשמר ונפתחת טיוטה חדשה; גרסה עם כל הרשומות חוזרת כפי שהיא', () => {
  const h = new History(newProject());
  const before = h.exec(setW(10000));
  const locked = h.exec(approveRevision('אושר'));
  const r = keepApprovals(locked.revision, before);
  expect(r.building.width).toBe(10000);
  expect(r.revision.log.slice(0, locked.revision.log.length)).toEqual(locked.revision.log);
  expect(r.revision).toMatchObject({ current: 'B', locked: false });
  expect(r.revision.log.at(-1)).toMatchObject({ rev: 'B', status: 'draft', note: 'שוחזרה גרסה שמורה' });
  expect(keepApprovals(locked.revision, locked)).toBe(locked);
  expect(keepApprovals(before.revision, before)).toBe(before);
});

it('TX-07: אישור עם CLASH עדיין נחסם (1.119.0), והכישלון לא מוחק את היסטוריית הביטול', () => {
  const h = new History(newProject());
  h.exec(setW(10000));
  h.exec(setPurlinSide('left', { profile: 'Z200x70x20x2.5' }));
  const bad = h.exec(setCleat('left', { height: 200 }));
  const clash = generate(bad).issues.some((i) => i.code === 'CLASH' && i.severity === 'error');
  expect(clash).toBe(true);
  expect(() => h.exec(approveRevision('x'))).toThrow(/התנגשו/);
  expect(h.current.revision.locked).toBe(false);
  expect(h.canUndo).toBe(true);
  h.undo(); h.undo();
  h.exec(approveRevision('אחרי תיקון'));
  expect(h.current.revision.locked).toBe(true);
  expect(h.canUndo).toBe(false);
});
