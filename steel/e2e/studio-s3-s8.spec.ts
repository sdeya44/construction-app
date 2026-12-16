import { expect, test } from '@playwright/test';
import { boot, openNav } from './helpers';

/** S3/S4/S7/S8 בסטודיו: הכלים החדשים קיימים, והשדות החדשים נפתחים ושומרים ערך בלי שגיאות קונסול */
test('STUDIO-S: כלי קיטום/צלעות ושדות סירוגין והסרת חורים בסטודיו', async ({ page }) => {
  const errors = await boot(page);
  await openNav(page, 'b:knee'); await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click(); await page.getByTestId('ks-sec-conn').click(); await page.getByTestId('cb-lib').click(); await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await page.getByTestId('ds-preset-preset-plate-plate').click();
  await expect(page.getByTestId('ds-op-P1')).toBeVisible();
  // הכלים החדשים בסרגל
  for (const t of ['ds-tool-cope', 'ds-tool-plate:stiff', 'ds-tool-plate:rib']) await expect(page.getByTestId(t)).toBeVisible();
  // S7: הסרת חורים — שדה ושמירת ערך
  await page.getByTestId('ds-op-H1').click();
  const rm = page.getByTestId('ds-H1-removed');
  await expect(rm).toBeVisible();
  await rm.fill('0,0'); await rm.blur();
  await expect(rm).toHaveValue('0,0');
  await rm.fill('9,9'); await rm.blur(); // מחוץ לרשת ⇒ שגיאה בעברית בפעולה
  await expect(page.getByTestId('ds-op-H1')).toHaveClass(/bad/);
  await rm.fill(''); await rm.blur();
  await expect(page.getByTestId('ds-op-H1')).not.toHaveClass(/bad/);
  // S8: ריתוך לסירוגין
  await page.getByTestId('ds-op-W1').click();
  const sl = page.getByTestId('ds-W1-stitchLen');
  await expect(sl).toBeVisible();
  await sl.fill('40'); await sl.blur();
  await expect(page.getByTestId('ds-W1-stitchGap')).toBeVisible();
  // S4: צורת צלע חיזוק בפלטה — שדות המתאר נפתחים
  await page.getByTestId('ds-op-P1').click();
  await page.locator('select.inp').filter({ has: page.locator('option[value="stiff"]') }).first().selectOption('stiff');
  await expect(page.getByTestId('ds-P1-clipWeb')).toBeVisible();
  await page.locator('select.inp').filter({ has: page.locator('option[value="rib"]') }).first().selectOption('rib');
  await expect(page.getByTestId('ds-P1-hOuter')).toBeVisible();
  expect(errors).toEqual([]);
});
