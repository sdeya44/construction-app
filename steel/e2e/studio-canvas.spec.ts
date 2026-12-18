import { expect, test } from '@playwright/test';
import { boot, shot } from './helpers';

/** S3/S4 בהנחה אמיתית על הקנבס: כלי הקיטום וצלע החיזוק על קורת I (F1.RAF.L), החלה, ומצב המודל הנגזר */
test('CANVAS-S: קיטום וצלע חיזוק — הנחה בלחיצה, חסימת החלפת עמוד בפטה ושמירה על המודל', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate((k) => (window as any).__ksp.store.set({ detailStudio: k }), 'F1.RAF.L|start');
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await page.waitForTimeout(800);
  // קיטום קצה: לחיצה על הקורה
  await page.getByTestId('ds-tool-cope').click();
  await page.mouse.click(960, 408); // 1.139.0: הכותרת נמוכה יותר — הקנבס זז כ-12–23px למעלה
  await expect(page.getByTestId('ds-op-K1')).toBeVisible();
  await expect(page.getByTestId('ds-op-K1')).not.toHaveClass(/bad/);
  // צלע חיזוק: מונחת על הווב (לא על הפנים שנלחצו); הנחה גאומטרית נבדקת ב-STIFF-09
  await page.getByTestId('ds-tool-plate:stiff').click();
  await page.mouse.click(940, 428);
  await expect(page.getByTestId('ds-op-P1')).toBeVisible();
  await expect(page.getByTestId('ds-op-P1')).not.toHaveClass(/bad/);
  await shot(page, 'CANVAS_S_studio');
  await expect(page.getByTestId('ds-apply')).toBeDisabled();
  await expect(page.getByTestId('ds-checks')).toContainText('התנגשות');
  await page.getByTestId('ds-P1-along').fill('400');
  await expect(page.getByTestId('ds-apply')).toBeEnabled();
  // החלה ומצב המודל הנגזר
  await page.getByTestId('ds-apply').click();
  await page.getByTestId('cs-review').waitFor();
  await expect(page.getByTestId('cs-review')).toContainText('המשתתפים אינם תואמים');
  await expect(page.getByTestId('cs-commit')).toBeDisabled();
  await page.keyboard.press('Escape');
  const st = await page.evaluate(() => {
    const s = (window as any).__ksp.store.state;
    return {assigned:s.project.detailAssign?.['F1.RAF.L|start'],owner:s.derived.connById.get('C.EAVE.F1.L')?.members};
  });
  expect(st.assigned).toBeUndefined();
  expect(st.owner).toContain('F1.COL.L');
  expect(st.owner).toContain('F1.RAF.L');
  expect(errors).toEqual([]);
});
