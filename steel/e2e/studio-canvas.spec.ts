import { expect, test } from '@playwright/test';
import { boot, shot } from './helpers';

/** S3/S4 בהנחה אמיתית על הקנבס: כלי הקיטום וצלע החיזוק על קורת I (F1.RAF.L), החלה, ומצב המודל הנגזר */
test('CANVAS-S: קיטום וצלע חיזוק — הנחה בלחיצה, החלה, מודל נגזר ללא שגיאות', async ({ page }) => {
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
  // החלה ומצב המודל הנגזר
  await page.getByTestId('ds-apply').click();
  await page.getByTestId('ds-close').click();
  const st = await page.evaluate(() => {
    const d = (window as any).__ksp.store.state.derived;
    const m = d.members.find((x: any) => x.id === 'F1.RAF.L');
    const pl = d.members.filter((x: any) => x.kind === 'plate' && /\.P1$/.test(x.id) && x.contour);
    return { cope: m?.cope ?? null, plates: pl.length, errs: d.issues.filter((i: any) => i.severity === 'error' && i.code !== 'CLASH').map((i: any) => i.code) };
  });
  expect(st.cope?.start?.top ?? st.cope?.end?.top).toBeTruthy();
  expect(st.plates).toBeGreaterThan(0);
  expect(st.errs).toEqual([]);
  expect(errors).toEqual([]);
});
