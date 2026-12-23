/** T120 (FL-01..03): כישלון כתיבה לקובץ המקושר — באנר קבוע עם "גבה עכשיו" */
import { expect, test, type Page } from '@playwright/test';
import { boot } from './helpers';

const fake = (page: Page, fail: boolean) => page.addInitScript((f) => {
  (window as any).__failWrite = f;
  (window as any).showSaveFilePicker = async () => ({
    name: 'בדיקה.ksp.json', queryPermission: async () => 'granted',
    createWritable: async () => ({ write: async () => { if ((window as any).__failWrite) throw new Error('דיסק'); }, close: async () => {} }),
  });
}, fail);
const change = (page: Page) => page.evaluate(() => { const s = (window as any).__ksp.store; s.exec({ label: 'בדיקה', run: (p: any) => ({ ...p, meta: { ...p.meta, client: `${p.meta.client}.` } }) }); });
const setFail = (page: Page, v: boolean) => page.evaluate((x) => { (window as any).__failWrite = x; }, v);
const banner = (page: Page) => page.getByTestId('link-error');
const saved = (page: Page) => expect.poll(() => page.evaluate(() => (window as any).__ksp.store.state.saveState)).toBe('saved');

test('FL-01: כשל בשמירה אוטומטית — באנר עם שם הקובץ; נעלם אחרי הצלחה', async ({ page }) => {
  await fake(page, false);
  const errors = await boot(page);
  await page.getByTestId('btn-link-file').click();
  await expect(page.getByTestId('toasts')).toContainText('כל שמירה תיכתב');
  await expect(banner(page)).toHaveCount(0);
  await setFail(page, true);
  await change(page);
  await expect(banner(page)).toContainText('בדיקה.ksp.json', { timeout: 5000 });
  await expect(banner(page)).toContainText('גבה עכשיו');
  await saved(page); // השמירה בדפדפן הושלמה
  await setFail(page, false);
  await change(page);
  await expect(banner(page)).toHaveCount(0, { timeout: 5000 });
  expect(errors).toEqual([]);
});

test('FL-02: "גבה עכשיו" כשהכתיבה עדיין נכשלת — מוריד גיבוי והבאנר נשאר; כשהיא מצליחה — הבאנר נסגר', async ({ page }) => {
  await fake(page, false);
  await boot(page);
  await page.getByTestId('btn-link-file').click();
  await setFail(page, true);
  await change(page);
  await expect(banner(page)).toBeVisible({ timeout: 5000 });
  // שם ASCII: ב-locale C ה-Chromium מחזיר "download" לשם קובץ בעברית
  await page.evaluate(() => { const s = (window as any).__ksp.store; s.exec({ label: 'שם', run: (p: any) => ({ ...p, meta: { ...p.meta, name: 'link-test' } }) }); });
  const download = page.waitForEvent('download');
  await page.getByTestId('link-error-backup').click();
  expect((await download).suggestedFilename()).toContain('.ksp.json');
  await expect(banner(page)).toBeVisible();
  await setFail(page, false);
  await page.getByTestId('link-error-backup').click();
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByTestId('toasts')).toContainText('נכתב לקובץ המקושר');
});

test('FL-03: כשל כבר בקישור הראשון — באנר, בלי חיווי הצלחה', async ({ page }) => {
  await fake(page, true);
  await boot(page);
  await page.getByTestId('btn-link-file').click();
  await expect(banner(page)).toContainText('בדיקה.ksp.json', { timeout: 5000 });
  await expect(page.getByTestId('toasts')).not.toContainText('כל שמירה תיכתב');
});
