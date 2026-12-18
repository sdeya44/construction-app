import { expect, test } from '@playwright/test';
import { boot, shot, openNav } from './helpers';

const st = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const s = (window as any).__ksp.store.state, d = s.derived;
  const cl = d.connections.filter((c: any) => c.type === 'purlin-cleat');
  return { cleats: cl.length, profiles: [...new Set(cl.map((c: any) => d.byId.get(c.parts[0])?.profile))], splices: d.connections.filter((c: any) => c.type === 'purlin-splice').length,
    custom: d.connections.filter((c: any) => c.type === 'custom').length, err: d.issues.filter((i: any) => i.severity === 'error').length, lib: (s.project.customDetails ?? []).length };
});

test('CT-01: תושבת פטה — בחירת סוג בכרטיסים (זוויתן עומד / פלטה + משולש), תושבת תפר, פרט מוכן וסטודיו', async ({ page }) => {
  const errors = await boot(page);
  const cl = await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.find((c: any) => c.type === 'purlin-cleat').parts[0]);
  await page.evaluate((i) => (window as any).__ksp.store.select([i]), cl);
  await expect(page.getByTestId('cleat-type')).toBeVisible();
  await page.getByTestId('ct-scope-all').click();
  await page.getByTestId('ct-stand').click();
  let s = await st(page);
  expect(s.profiles).toEqual(['L40x4']);
  expect(s.err).toBe(0);
  await page.getByTestId('ct-splice').check();
  s = await st(page);
  expect(s.splices).toBe(0);
  expect(s.err).toBe(0);
  await shot(page, 'CT_01_stand');
  // פרט מוכן מהספרייה על כל התושבות ← הופך לפרט מותאם; ואז פתיחה בסטודיו
  const cl2 = await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.find((c: any) => c.type === 'purlin-cleat').parts[0]);
  await page.evaluate((i) => (window as any).__ksp.store.select([i]), cl2);
  // 1.131: פרט מוכן לתושבת — באשף החיבורים
  await page.getByTestId('ct-wizard').click();
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await page.getByTestId('wiz-all').click();
  await page.getByTestId('wiz-c-custom:preset-cleat-plate').click();
  await page.getByTestId('wiz-scope-every').check(); // 1.132: "כל התושבות" ("כל החיבורים באותו מצב" = השיפוע הזה)
  await page.getByTestId('wiz-apply').click();
  s = await st(page);
  expect(s.custom).toBeGreaterThan(0);
  if (s.err) console.log('ERRS', await page.evaluate(() => (window as any).__ksp.store.state.derived.issues.filter((i: any) => i.severity === 'error').slice(0, 3).map((i: any) => i.message)));
  expect(s.err).toBe(0);
  expect(s.lib).toBe(1);
  // חזרה לסוג מובנה מבטלת את הפרט המותאם
  const part = await page.evaluate(() => (window as any).__ksp.store.state.derived.members.find((m: any) => m.connId?.startsWith('C.CD.') && m.kind === 'plate').id);
  await page.evaluate((i) => (window as any).__ksp.store.select([i]), part);
  await page.getByTestId('ct-scope-all').click();
  await page.getByTestId('ct-plate').click();
  s = await st(page);
  expect(s.custom).toBe(0);
  expect(s.cleats).toBeGreaterThan(0);
  const cl3 = await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.find((c: any) => c.type === 'purlin-cleat').parts[0]);
  await page.evaluate((i) => (window as any).__ksp.store.select([i]), cl3);
  await page.getByTestId('ct-studio').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await shot(page, 'CT_01_studio');
  expect(errors).toEqual([]);
});

test('ET-01: קצה אלמנט — בחירת פרט מוכן בכרטיס, ושמירה כפרט חדש בסטודיו לא דורסת את הקיים', async ({ page }) => {
  const errors = await boot(page);
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click();
  // 1.131: "שינוי" בשורת הסיכום פותח את אשף החיבורים; הפרט המוכן נבחר שם, "כל החיבורים באותו מצב"
  await page.getByTestId('et-start-open').click();
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await page.getByTestId('wiz-all').click();
  await page.getByTestId('wiz-c-custom:preset-fin').click();
  await page.getByTestId('wiz-scope-all').check();
  await page.getByTestId('wiz-apply').click();
  const lib = () => page.evaluate(() => (window as any).__ksp.store.state.project.customDetails.map((x: any) => x.name));
  expect(await lib()).toEqual(['סנפיר על המארח + לשונית בחריץ']);
  await expect(page.getByTestId('et-start-cur')).toHaveAttribute('data-source', 'manual');
  // עריכה בסטודיו: שינוי משתנה ושמירה כפרט חדש — הישן נשאר; אחרי ההחלה חוזרים לאשף
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await page.getByTestId('ds-name').fill('סנפיר 12');
  await page.getByTestId('ds-apply').click();
  await page.getByTestId('cs-review').waitFor();
  if(await page.getByTestId('cs-ack').count())await page.getByTestId('cs-ack').check();
  await page.getByTestId('cs-commit').click();
  expect(await lib()).toEqual(['סנפיר על המארח + לשונית בחריץ', 'סנפיר 12']);
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await expect(page.getByTestId('detail-studio')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('STEP-01: גג מדורג — זיז לקורה העליונה מעבר לעמוד בדירוג', async ({ page }) => {
  const errors = await boot(page);
  page.on('dialog', (d) => d.accept());
  await openNav(page, 's:geometry');
  await page.getByTestId('tpl-toggle').click();
  await page.getByTestId('tpl-stepped').click();
  await page.getByTestId('ks-sec-geo').click(); await page.locator('[data-testid="fs-adv"] > summary').click(); // 1.62: מישורי גג — מתקדם בגיאומטריה
  const inp = page.getByTestId('ovh-step-1');
  await expect(inp).toBeVisible();
  await inp.fill('0.6'); await inp.press('Enter');
  const r = await page.evaluate(() => { const s = (window as any).__ksp.store.state; return { x0: s.project.building.section.planes.find((p: any) => p.id === 'P2').x0, err: s.derived.issues.filter((i: any) => i.severity === 'error').length }; });
  expect(r).toEqual({ x0: 9400, err: 0 });
  await shot(page, 'STEP_01');
  expect(errors).toEqual([]);
});

test('CT-02: תיבת "בנה ממתכון" בתושבות הפטה — תושבות הזוויתן נבנות ממתכון ובכיבוי חוזרות לקוד הישן', async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole('button', { name: /שלב 4: פטות ותושבות/ }).click();
  await page.getByRole('tab', { name: /חתך ומחברים/ }).click();
  const custom = () => page.evaluate(() => (window as any).__ksp.store.state.derived.connections.filter((c: any) => c.custom && c.custom.site.includes('|x:')).length);
  expect(await custom()).toBe(0);
  const box = page.getByTestId('cleat-recipe').first();
  await box.check();
  expect(await custom()).toBeGreaterThan(10);
  await box.uncheck();
  expect(await custom()).toBe(0);
  expect(errors).toEqual([]);
});
