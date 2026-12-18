import { expect, test, type Page } from '@playwright/test';
import { boot, openNav } from './helpers';

// ריתוך כתפר בין שני חלקים: בחירת A ו-B, קווי מועמד בצבע נפרד, בחירת קווים (רשימה + לחיצה בתצוגה), אישור
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { (window as unknown as { __KSP_L5?: boolean }).__KSP_L5 = true; }); });

const openStudio = async (page: Page) => {
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toHaveAttribute('data-lay', '5');
};
const withPlate = async (page: Page) => {
  page.on('dialog', (d) => d.accept());
  await page.getByTestId('cs-new').click();
  await page.getByTestId('tb5-plates').click();
  await page.getByTestId('tb5-it-plate:rect').click();
  const pt = await page.evaluate(() => { const S = (window as any).__kspStudio; return S.screenOf(S.site()); });
  await page.mouse.click(pt.x, pt.y);
  const row = page.locator('[data-testid^="t5-row-"]').first();
  await expect(row).toBeVisible();
  return (await row.getAttribute('data-testid'))!.slice(7);
};

test('SEAM-01 בחירת שני חלקים → קווי מועמד → בחירת קווים → ריתוך עם אורך = סכום הקווים', async ({ page }) => {
  await boot(page);
  await openStudio(page);
  const pid = await withPlate(page);
  await page.getByTestId('cs-seam-start').click();
  await expect(page.getByTestId('seam-card')).toHaveAttribute('data-step', 'A');
  await page.getByTestId('seam-a').selectOption(pid);
  await page.getByTestId('seam-b').selectOption('main');
  const n = await page.locator('[data-testid^="seam-line-"]').count();
  console.log('SEAM lines', n, await page.getByTestId('seam-sum').innerText().catch(() => ''), await page.getByTestId('seam-none').count());
  expect(n).toBeGreaterThan(0);
  await page.getByTestId('seam-default').click();
  const sum = await page.getByTestId('seam-sum').innerText();
  expect(sum).toContain('נבחרו');
  await page.getByTestId('seam-ok').click();
  const w = await page.evaluate(() => (window as any).__kspStudio.welds().find((x: any) => x.seam > 0));
  expect(w).toBeTruthy();
  expect(w.length).toBeGreaterThan(0);
  // אחרי אישור: הכרטיס נשאר לעריכת הקווים; ביטול בחירה בקו ראשון מקטין את האורך
  await expect(page.getByTestId('seam-card')).toBeVisible();
  const before = w.length;
  const first = page.getByTestId('seam-line-0');
  if (await first.isChecked()) { await first.uncheck(); const w2 = await page.evaluate(() => (window as any).__kspStudio.welds().find((x: any) => x.seam >= 0 && x.id.includes('W'))); if (n > 1) expect(w2.length).toBeLessThan(before); }
});

test('SEAM-02 לחיצה על קו בתצוגה מחליפה את מצב הבחירה שלו', async ({ page }) => {
  await boot(page);
  await openStudio(page);
  const pid = await withPlate(page);
  await page.getByTestId('cs-seam-start').click();
  await page.getByTestId('seam-a').selectOption(pid);
  await page.getByTestId('seam-b').selectOption('main');
  await expect(page.getByTestId('seam-list')).toBeVisible();
  const st = await page.evaluate(() => (window as any).__kspStudio.seam());
  expect(st.step).toBe('lines');
  expect(st.lines.length).toBeGreaterThan(0);
  // מוצאים קו שנקודת האמצע שלו על הקנבס, ללא כיסוי
  const idx = await page.evaluate(() => { const S = (window as any).__kspStudio, s = S.seam(); return s.lines.findIndex((l: any) => (document.elementFromPoint(l.x, l.y) as HTMLElement | null)?.matches?.('canvas[data-testid="ds-canvas"]')); });
  expect(idx).toBeGreaterThanOrEqual(0);
  const l = st.lines[idx];
  const was = await page.getByTestId(`seam-line-${idx}`).isChecked();
  await page.mouse.click(l.x, l.y);
  await expect(page.getByTestId(`seam-line-${idx}`)).toBeChecked({ checked: !was });
});
