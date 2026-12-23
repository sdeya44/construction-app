import { expect, test } from '@playwright/test';
import { boot, shot, openNav } from './helpers';

test('DEL-E1: מחיקת שני אלכסונים והחזרת אחד מהם מהרשימה — עם הפלטות שלו', async ({ page }) => {
  const errors = await boot(page);
  await openNav(page, 'b:knee'); await page.getByTestId('kb-on').check();
  await page.waitForTimeout(500);
  const st = () => page.evaluate(() => { const d = (window as any).__ksp.store.state.derived; return { kb: d.members.filter((m: any) => m.id.startsWith('KB.')).map((m: any) => m.id), kbPl: d.members.filter((m: any) => m.id.startsWith('C.KB.')).length, del: (window as any).__ksp.store.state.project.deleted }; });
  const s0 = await st();
  const [a, b] = s0.kb;
  await page.evaluate((ids) => (window as any).__ksp.store.select(ids), [a, b]);
  await page.keyboard.press('Delete');
  let s = await st();
  expect(s.kb.length).toBe(s0.kb.length - 2);
  expect(s.kbPl).toBeLessThan(s0.kbPl);
  await page.getByTestId('tool-restore').click();
  await expect(page.getByTestId('deleted-panel')).toBeVisible();
  await shot(page, 'del-e1-list');
  await page.getByTestId(`restore-${a}`).click();
  s = await st();
  expect(s.kb).toContain(a);
  expect(s.kb).not.toContain(b);
  expect(s.del).toEqual([b]);
  await page.getByTestId('restore-all').click();
  s = await st();
  expect(s.kb.length).toBe(s0.kb.length);
  expect(s.kbPl).toBe(s0.kbPl);
  expect(errors).toEqual([]);
});

test('REV-E1: אישור מהדורה אינו נמחק — לא ב-Ctrl+Z ולא בשחזור גרסה שקדמה לו', async ({ page }) => {
  const errors = await boot(page);
  page.on('dialog', (d) => d.accept('אושר לייצור'));
  const rev = () => page.evaluate(() => (window as any).__ksp.store.state.project.revision);
  await page.evaluate(async () => { await (window as any).__ksp.store.saveNow(); }); // גרסה שמורה מלפני האישור
  await page.getByTestId('mode-production').click();
  await page.getByTestId('rev-approve').click();
  await expect(page.getByTestId('rev-locked')).toContainText('נעולה');
  await page.getByTestId('mode-model').click();
  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('toasts')).toContainText('המהדורה מאושרת');
  expect((await rev()).locked).toBe(true);
  await page.evaluate(async () => { await (window as any).__ksp.store.saveNow(); });
  await page.getByTestId('btn-open').click();
  await page.getByTestId('snaps-current').click();
  await page.getByTestId('snap-restore').last().click(); // הגרסה הישנה ביותר — לפני האישור
  await expect(page.getByTestId('toasts')).toContainText('רשומות האישור נשמרו');
  const r = await rev();
  expect(r).toMatchObject({ current: 'B', locked: false });
  expect(r.log.filter((e: any) => e.status === 'approved').length).toBe(1);
  await page.getByTestId('mode-production').click();
  await expect(page.getByTestId('rev-current')).toHaveText('B');
  await shot(page, 'REV_E1_restore');
  expect(errors).toEqual([]);
});
