/** T122 (SL-01/02): ערך פסול באורך חומר הגלם ובאורכי המלאי — הודעה, והשדה חוזר לערך הקודם */
import { expect, test, type Page } from '@playwright/test';
import { boot, openNav } from './helpers';

const settings = (page: Page) => page.evaluate(() => (window as any).__ksp.store.state.project.settings);
const type = async (field: import('@playwright/test').Locator, v: string) => { await field.fill(v); await field.press('Enter'); };

test('SL-01: שדה "אורך חומר גלם"', async ({ page }) => {
  const errors = await boot(page);
  await openNav(page, 's:project');
  const inp = page.getByTestId('stock-length').filter({ visible: true }).first();
  await expect(inp).toHaveValue('12');
  for (const v of ['0.005', '', 'abc', '0.499']) {
    await type(inp, v);
    await expect(page.getByTestId('toasts'), `"${v}"`).toContainText('לפחות 500');
    await expect(inp).toHaveValue('12');
    expect((await settings(page)).stockLength).toBe(12000);
  }
  await type(inp, '0.5');
  await expect(inp).toHaveValue('0.5');
  expect((await settings(page)).stockLength).toBe(500);
  expect(errors).toEqual([]);
});

test('SL-02: שדה "אורכי מלאי"', async ({ page }) => {
  await boot(page);
  await page.getByTestId('mode-production').click();
  const inp = page.getByTestId('stock-lengths');
  await expect(inp).toHaveValue('6, 12');
  for (const v of ['0.005', '', 'abc', '6, 0.3']) {
    await type(inp, v);
    await expect(page.getByTestId('toasts'), `"${v}"`).toContainText('לפחות 500');
    await expect(inp).toHaveValue('6, 12');
  }
  expect((await settings(page)).stockLengths).toEqual([6000, 12000]);
});
