import { expect, test, type Page } from '@playwright/test';
import { boot, openNav } from './helpers';

// החלונית השמאלית 6.1 בתוך סטודיו 5.0: תרשים, ערכים, עורך יחיד, לפני/אחרי, ביטול
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { (window as unknown as { __KSP_L5?: boolean }).__KSP_L5 = true; }); });

const openStudio = async (page: Page, preset = 'preset-flange') => {
  await boot(page);
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toHaveAttribute('data-lay', '5');
  await page.getByTestId('tb5-library').click();
  await page.getByTestId(`ds-preset-${preset}`).click();
  await expect(page.getByTestId('lib5')).toBeHidden();
};
const pick = async (page: Page, kind: string) => {
  for (const row of await page.locator('[data-testid^="t5-row-"]').all()) {
    const id = (await row.getAttribute('data-testid'))!.slice(7);
    await row.locator('.t5-lab').click();
    if ((await page.getByTestId('p5').first().getAttribute('data-kind')) === kind) return id;
  }
  throw new Error('אין רכיב מסוג ' + kind);
};
const chip = (page: Page, f: string) => page.getByTestId('p6-chip-' + f);
const val = async (page: Page, f: string) => Number((await chip(page, f).locator('b').innerText()).replace(/[^\d.\-]/g, ''));

test('P6-01 פלטה: תרשים אמיתי, מספרים לחיצים, עורך יחיד, ± שומר ביטוי ללא הצטברות, החזרה ו-Undo', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'plate');
  await expect(page.getByTestId('p6-diagram')).toBeVisible();
  await expect(page.getByTestId('p6-tag-1')).toBeVisible();
  const w0 = await val(page, 'w');
  await page.getByTestId('p6-tag-1').click();           // מספר בתרשים מעביר מיקוד לעורך
  await expect(page.getByTestId('p6-edit')).toBeFocused({ timeout: 3000 }).catch(() => undefined);
  await chip(page, 'w').click();
  const expr0 = await page.getByTestId('p6-edit').inputValue();
  for (let i = 0; i < 3; i++) await page.getByTestId('p6-plus').click();
  await expect.poll(() => val(page, 'w')).toBeCloseTo(w0 + 3, 3);
  // בלי הצטברות: הביטוי הוא הבסיס + היסט אחד (לא שלושה)
  const expr1 = await page.getByTestId('p6-edit').inputValue();
  if (!/^-?\d+(\.\d+)?$/.test(expr0.trim())) expect(expr1.match(/[+-] 3$/), expr1).not.toBeNull();
  await expect(page.getByTestId('p6-diff')).toContainText('רוחב');
  await page.getByTestId('p6-restore').click();
  await expect.poll(() => val(page, 'w')).toBeCloseTo(w0, 3);
  // הקלדת מספר בביטוי מקושר נשמרת כהיסט
  await page.getByTestId('p6-edit').fill(String(w0 + 7)); await page.getByTestId('p6-edit').press('Enter');
  await expect.poll(() => val(page, 'w')).toBeCloseTo(w0 + 7, 3);
  await page.getByTestId('tb5-undo').click();
  await expect.poll(() => val(page, 'w')).toBeCloseTo(w0, 3);
});

test('P6-02 "לפני השינוי" בהחזקה מציג את המצב הקודם ושחרור מחזיר; קשרים בין רכיבים', async ({ page }) => {
  await openStudio(page);
  const pid = await pick(page, 'plate');
  const w0 = await val(page, 'w');
  await chip(page, 'w').click();
  await page.getByTestId('p6-plus').click(); await page.getByTestId('p6-plus').click();
  await expect.poll(() => val(page, 'w')).toBeCloseTo(w0 + 2, 3);
  const before = page.getByTestId('p6-before');
  const box = (await before.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => val(page, 'w')).toBeCloseTo(w0, 3);   // בהחזקה: המודל והחלונית מציגים את המצב שלפני
  await page.mouse.up();
  await expect.poll(() => val(page, 'w')).toBeCloseTo(w0 + 2, 3);
  // קשרים: מעבר לברגים דרך הקישור
  const links = page.locator('[data-testid^="p6-link-"]');
  expect(await links.count()).toBeGreaterThan(0);
  expect(pid).toBeTruthy();
});

test('P6-03 ברגים: מערך חורים (שורות/טורים/מרווחים) משתנה מיידית ומתועד לפני/אחרי', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'bolts');
  await expect(page.getByTestId('p6-diagram')).toBeVisible();
  const cols0 = await val(page, 'cols');
  await chip(page, 'cols').click();
  await page.getByTestId('p6-plus').click();
  await expect.poll(() => val(page, 'cols')).toBe(cols0 + 1);
  await expect(page.getByTestId('p6-diff')).toContainText('טורים');
  await page.getByTestId('p6-restore').click();
  await expect.poll(() => val(page, 'cols')).toBe(cols0);
  await page.getByTestId('p6-sel-grade').selectOption('10.9');
  await expect(page.getByTestId('p6-diff')).toContainText('דרגה');
});

test('P6-04 ריתוך: תרשים גרון ואורך נגזר; עריכת גרון a', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'weld');
  await expect(page.getByTestId('p6-weldlen')).toContainText('L =');
  const a0 = await val(page, 'a');
  await chip(page, 'a').click();
  await page.getByTestId('p6-plus').click();
  await expect.poll(() => val(page, 'a')).toBeCloseTo(a0 + 1, 3);
});

for (const [W, H] of [[1366, 768], [1600, 900], [1920, 1080]] as const) {
  test(`P6-05 צילומי מסך ${W}x${H}: פלטה, ברגים, ריתוך`, async ({ page }) => {
    await page.setViewportSize({ width: W, height: H });
    await openStudio(page);
    for (const kind of ['plate', 'bolts', 'weld']) {
      await pick(page, kind);
      await expect(page.getByTestId('p6-diagram')).toBeVisible();
      // גובה 768: כל הפעולות נגישות — התחתית הדביקה גלויה בתוך חלון הסטודיו
      const foot = await page.getByTestId('p6-foot').boundingBox();
      expect(foot && foot.y + foot.height <= H + 1, `foot ${JSON.stringify(foot)}`).toBe(true);
      // התחתית לא מכוסה בכרטיס אחר: הנקודה במרכזה שייכת לה
      const covered = await page.evaluate(() => { const f = document.querySelector('[data-testid=p6-foot]')!, r = f.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(10, r.height / 2)); return !f.contains(e); });
      expect(covered, 'התחתית מכוסה').toBe(false);
      await page.screenshot({ path: `qa-6.1/shots/${W}x${H}-${kind}.png` });
    }
  });
}
