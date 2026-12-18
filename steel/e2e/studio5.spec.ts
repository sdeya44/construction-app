import { expect, test } from '@playwright/test';
import { boot, shot, openNav, pickProfile } from './helpers';

// Connection Studio 5.0 — פריסה חדשה (סרגל עליון, עץ מחבר, ספרייה בחלון, מצב מיקוד). הפריסה הקלאסית נבדקת בשאר קבצי הסטודיו.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { (window as unknown as { __KSP_L5?: boolean }).__KSP_L5 = true; }); });

const openStudio = async (page: import('@playwright/test').Page) => {
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await expect(page.getByTestId('detail-studio')).toHaveAttribute('data-lay', '5');
};
const loadFin = async (page: import('@playwright/test').Page) => {
  await page.getByTestId('tb5-library').click();
  await expect(page.getByTestId('lib5')).toBeVisible();
  await page.getByTestId('ds-preset-preset-fin').click();
  await expect(page.getByTestId('lib5')).toBeHidden();
  await expect(page.getByTestId('t5-row-T1')).toBeVisible();
};

test('S5-01: מבנה המסך — סרגל עליון, עץ מחבר, בלי אריחי כלים קבועים', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  for (const k of ['plates', 'stiff', 'bolts', 'weld', 'cuts', 'place']) await expect(page.getByTestId(`tb5-${k}`)).toBeVisible();
  for (const k of ['select', 'measure', 'library', 'undo', 'redo', 'focus']) await expect(page.getByTestId(`tb5-${k}`)).toBeVisible();
  await expect(page.getByTestId('ds-lib5')).toBeVisible();
  await expect(page.getByTestId('ds-lib')).toHaveCount(0);
  expect(await page.locator('[data-testid^="ds-tool-"]').count()).toBe(0);
  await expect(page.getByTestId('hint5')).not.toBeEmpty();
  await shot(page, 'S5_01_layout');
  expect(errors).toEqual([]);
});

test('S5-02: תפריט משפחת כלים — צעד ראשון, הנחיה וביטול', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('tb5-plates').click();
  await expect(page.getByTestId('tb5-menu-plates')).toBeVisible();
  await expect(page.getByTestId('tb5-menu-plates').locator('small').first()).not.toBeEmpty();
  await page.getByTestId('tb5-it-plate:rect').click();
  await expect(page.getByTestId('tb5-menu-plates')).toHaveCount(0);
  await expect(page.getByTestId('hint5')).toContainText('לחצו במודל');
  await page.getByTestId('hint5-cancel').click();
  await expect(page.getByTestId('hint5')).not.toContainText('לחצו במודל');
  // חיתוכים: כל כלי החיתוך והעיבוד זמינים
  await page.getByTestId('tb5-cuts').click();
  for (const t of ['cut', 'slot', 'vent', 'cope']) await expect(page.getByTestId(`tb5-it-${t}`)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tb5-menu-cuts')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('S5-03: יצירת פלטה מהסרגל — הנחה במודל, הופעה בעץ, ביטול ושחזור', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  page.on('dialog', (d) => d.accept());
  await page.getByTestId('cs-new').click(); // טיוטה ריקה — יצירה מאפס
  await expect(page.getByTestId('t5-empty')).toBeVisible();
  await page.getByTestId('tb5-plates').click();
  await page.getByTestId('tb5-it-plate:rect').click();
  const pt = await page.evaluate(() => { const S = (window as any).__kspStudio; return S.screenOf(S.site()); });
  const before = await page.locator('[data-testid^="t5-row-"]').count();
  await page.mouse.click(pt.x, pt.y);
  await expect(page.locator('[data-testid^="t5-row-"]')).toHaveCount(before + 1);
  await expect(page.getByTestId('t5-g-פלטות')).toBeVisible();
  await page.getByTestId('tb5-undo').click();
  await expect(page.locator('[data-testid^="t5-row-"]')).toHaveCount(before);
  await page.getByTestId('tb5-redo').click();
  await expect(page.locator('[data-testid^="t5-row-"]')).toHaveCount(before + 1);
  expect(errors).toEqual([]);
});

test('S5-04: ספרייה בחלון — מחבר מוכן, חיפוש, שמירה כמחבר שלי', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('tb5-library').click();
  await page.getByTestId('lib5-search').fill('zzzz-אין-כזה');
  await expect(page.locator('[data-testid^="ds-preset-"]')).toHaveCount(0);
  await page.getByTestId('lib5-search').fill('');
  await expect(page.getByTestId('ds-preset-preset-fin')).toBeVisible();
  await expect(page.getByTestId('lib5-empty')).toBeVisible();
  await page.getByTestId('ds-preset-preset-fin').click();
  await expect(page.getByTestId('t5-row-T1')).toBeVisible();
  await page.getByTestId('tb5-library').click();
  await page.getByTestId('lib5-save').click();
  await expect(page.locator('[data-testid^="lib5-my-"]')).toHaveCount(1);
  await shot(page, 'S5_04_library');
  await page.getByTestId('lib5-close').click();
  expect(errors).toEqual([]);
});

test('S5-05: עץ המחבר — בחירה, הסתרה, בידוד, שם, תלויות, מחיקה', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await loadFin(page);
  const shown = () => page.evaluate(() => (window as any).__kspStudio.shown() as string[]);
  const ops = await page.locator('[data-testid^="t5-row-"]').count();
  expect(ops).toBeGreaterThan(3);
  // בחירה בעץ מדגישה ופותחת פעולות הקשר
  await page.getByTestId('t5-row-T1').locator('.t5-lab').click();
  await expect(page.getByTestId('t5-iso-T1')).toBeVisible();
  await expect(page.getByTestId('t5-deps-T1')).toContainText('משמש את');
  // הסתרה
  expect(await shown()).toContain('T1');
  await page.getByTestId('t5-eye-T1').click();
  await expect.poll(shown).not.toContain('T1');
  await page.getByTestId('t5-eye-T1').click();
  await expect.poll(shown).toContain('T1');
  // בידוד
  await page.getByTestId('t5-iso-T1').click();
  await expect(page.getByTestId('t5-isobar')).toBeVisible();
  await expect.poll(async () => (await shown()).filter((x) => /^[A-Z]\d+$/.test(x)).length).toBeLessThan(ops);
  await page.getByTestId('t5-unisolate').click();
  await expect(page.getByTestId('t5-isobar')).toHaveCount(0);
  await expect.poll(shown).toContain('T1');
  // שינוי שם
  await page.getByTestId('t5-ren-T1').click();
  await page.getByTestId('t5-rename-input-T1').fill('לשונית בדיקה');
  await page.getByTestId('t5-rename-ok-T1').click();
  await expect(page.getByTestId('t5-row-T1')).toContainText('לשונית בדיקה');
  // אלמנטים משתתפים: הסתרה
  await page.getByTestId('t5-eye-main').click();
  await expect.poll(shown).not.toContain('main');
  await page.getByTestId('t5-eye-main').click();
  // מחיקה ושחזור
  await page.getByTestId('t5-row-T1').locator('.t5-lab').click();
  await expect(page.getByTestId('t5-del-T1')).toBeVisible();
  await page.getByTestId('t5-del-T1').click();
  await expect(page.getByTestId('t5-row-T1')).toHaveCount(0);
  await page.getByTestId('tb5-undo').click();
  await expect(page.getByTestId('t5-row-T1')).toBeVisible();
  await shot(page, 'S5_05_tree');
  expect(errors).toEqual([]);
});

test('S5-06: לחיצה על פרופיל במודל מציעה פעולות מתאימות', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  const pt = await page.evaluate(() => { const S = (window as any).__kspStudio; return S.screenOf(S.site()); });
  // סורקים נקודות סביב מקום החיבור עד שהלחיצה פוגעת בפרופיל (ולא בפלטה או ברקע)
  let hit = false;
  for (const r of [60, 110, 160, 220]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    await page.mouse.click(pt.x + dx * r, pt.y + dy * r);
    if (await page.getByTestId('pm5').count()) { hit = true; break; }
  }
  expect(hit).toBe(true);
  await expect(page.getByTestId('pm5')).toBeVisible();
  await page.getByTestId('pm5-plate:rect').click();
  await expect(page.getByTestId('pm5')).toHaveCount(0);
  await expect(page.getByTestId('hint5')).toContainText('לחצו במודל');
  await shot(page, 'S5_06_part_actions');
  expect(errors).toEqual([]);
});

test('S5-07: מצב מיקוד ומעבר פריסה קלאסית — אותם נתונים', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await loadFin(page);
  const n = await page.locator('[data-testid^="t5-row-"]').count();
  await page.getByTestId('tb5-focus').click();
  const stage = await page.getByTestId('ds-canvas').boundingBox();
  expect(stage!.width).toBeGreaterThan(1100);
  await page.getByTestId('tb5-props').click();
  await expect(page.locator('.studio-side')).toBeVisible();
  await page.getByTestId('tb5-focus').click();
  // פריסה קלאסית: כל הפעולות באותו פרט
  await page.getByTestId('cs-lay').click();
  await expect(page.getByTestId('detail-studio')).toHaveAttribute('data-lay', '4');
  await expect(page.locator('[data-testid^="ds-op-"]')).toHaveCount(n);
  await expect(page.getByTestId('ds-tool-plate:rect')).toBeVisible();
  await page.getByTestId('cs-lay').click();
  await expect(page.getByTestId('t5-row-T1')).toBeVisible();
  expect(errors).toEqual([]);
});

test('S5-08: רזולוציות 1366×768 · 1600×900 · 1920×1080 — אין גלישה אופקית וכלי העבודה גלויים', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await loadFin(page);
  for (const [w, h] of [[1366, 768], [1600, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, cv: document.querySelector<HTMLElement>('[data-testid=ds-canvas]')!.getBoundingClientRect().height }));
    expect(m.sw, `${w}`).toBeLessThanOrEqual(m.iw + 1);
    expect(m.cv, `canvas ${w}`).toBeGreaterThan(h * 0.45);
    for (const k of ['plates', 'library', 'undo']) await expect(page.getByTestId(`tb5-${k}`)).toBeVisible();
    await shot(page, `S5_08_${w}x${h}`);
  }
  expect(errors).toEqual([]);
});

test('S5-09: ריחוף על רכיב בעץ מדגיש אותו במודל (לפני בחירה)', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await loadFin(page);
  await page.getByTestId('t5-row-T1').locator('.t5-lab').hover();
  await expect.poll(() => page.evaluate(() => (window as any).__kspStudio.hl() as string[])).toEqual(['T1']);
  await page.mouse.move(700, 450);
  await expect.poll(() => page.evaluate(() => (window as any).__kspStudio.hl() as string[])).toEqual([]);
  expect(errors).toEqual([]);
});

test('S5-10: התאמת המחבר לחתך אחר של האלכסון — הסטודיו נפתח תקין, בלי התנגשות ושגיאות', async ({ page }) => {
  const errors = await boot(page);
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('pscope-one').click(); await page.getByTestId('ks-sec-conn').click();
  await pickProfile(page, 'prop-profile', 'SHS100x5', 'SHS');
  expect(await page.evaluate(() => (window as any).__ksp.store.state.derived.byId.get('KB.F2.L.L.R')?.profile)).toBe('SHS100x5');
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toHaveAttribute('data-lay', '5');
  await expect(page.locator('.ds-info')).toContainText('SHS100x5');
  await expect(page.locator('[data-testid^="t5-row-"]').first()).toBeVisible();
  await expect(page.getByTestId('ds-clash-badge')).toHaveCount(0);
  await expect(page.locator('[data-testid="ds-checks"] li.error')).toHaveCount(0);
  await shot(page, 'S5_10_other_profile');
  expect(errors).toEqual([]);
});
