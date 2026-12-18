import { expect, test } from '@playwright/test';
import { boot, openNav } from './helpers';

/** שלב 3 (ארגון בחירה ושיוך): האשף הוא נקודת הכניסה — מקור השיוך, "ערוך בסטודיו", "צור פרט חדש", חזרה לאשף, ברירת מחדל למשפחה */
const setup = async (page: import('@playwright/test').Page) => {
  await page.evaluate(() => {
    const k = (window as any).__ksp;
    k.store.exec({ label: 't', run: (p: any) => ({ ...p, building: { ...p.building, kneeBraces: { ...(p.building.kneeBraces ?? {}), enabled: true, profile: 'RHS60x60x4', drop: 800, reach: 800, angle: 45, plateT: 10, plateW: 150, plateL: 250, bolt: { d: 16, grade: '8.8', standard: 'ISO 4017', clearance: 2 }, gauge: 80, pitch: 200, weldSize: 5, exclude: [], detail: 'fin', boltsPerEnd: 2 } } }) });
    const d = k.detailPresets().find((x: any) => x.id === 'preset-flange');
    k.store.exec({ label: 'lib', run: (p: any) => ({ ...p, customDetails: [...(p.customDetails ?? []), d] }) });
  });
  const cid = await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.find((c: any) => c.id.startsWith('C.KB.')).id as string);
  await page.evaluate((i) => (window as any).__ksp.store.set({ connWizard: i }), cid);
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  return cid;
};

test('ARCH-E1: מקור השיוך באשף; "ערוך בסטודיו" על פרט סטודיו ← החלה ← חזרה לאשף עם הפרט מסומן ומקור "ידני"', async ({ page }) => {
  const errors = await boot(page);
  await setup(page);
  await expect(page.getByTestId('wiz-source')).toHaveAttribute('data-source', 'default');
  await expect(page.getByTestId('wiz-source')).toContainText('ברירת מחדל');
  await page.getByTestId('wiz-all').click();
  await page.getByTestId('wiz-c-custom:preset-flange').click();
  await page.getByTestId('wiz-studio').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await expect(page.getByTestId('conn-wizard')).toHaveCount(0);
  // הפרט שנבחר באשף נטען לסטודיו (לא פרט ריק)
  await expect(page.getByTestId('ds-name')).toHaveValue(await page.evaluate(() => (window as any).__ksp.store.state.project.customDetails[0].name));
  await expect(page.getByTestId('ds-status')).toContainText('חוזרים לאשף');
  await page.getByTestId('ds-apply').click();
  await page.getByTestId('cs-review').waitFor();
  if(await page.getByTestId('cs-ack').count())await page.getByTestId('cs-ack').check();
  await page.getByTestId('cs-commit').click();
  // חזרה לאשף
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await expect(page.getByTestId('detail-studio')).toHaveCount(0);
  await expect(page.getByTestId('wiz-c-custom:preset-flange')).toHaveClass(/\bon\b/);
  await expect(page.getByTestId('wiz-source')).toHaveAttribute('data-source', 'manual');
  const asg = await page.evaluate(() => Object.values((window as any).__ksp.store.state.project.detailAssign ?? {}));
  expect(asg).toContain('preset-flange');
  expect(errors).toEqual([]);
});

test('ARCH-E2: "צור פרט חדש" פותח סטודיו עם פרט ריק; סגירה חוזרת לאשף; שמירה לספרייה מסמנת את הפרט החדש בחזרה', async ({ page }) => {
  const errors = await boot(page);
  await setup(page);
  await page.getByTestId('wiz-studio-new').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await expect(page.getByTestId('ds-status')).toContainText('פרט חדש לאתר הזה');
  expect(await page.evaluate(() => (window as any).__ksp.store.state.studioReturn?.connId)).toMatch(/^C\.KB\./);
  await page.getByTestId('ds-close').click();
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  // שוב: טוענים פרט מוכן, שומרים לספרייה, סוגרים — הפרט החדש מסומן באשף
  await page.getByTestId('wiz-studio-new').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await page.locator('[data-testid^="ds-preset-"]').first().click();
  await page.getByTestId('ds-name').fill('פרט ARCH חדש');
  await page.getByTestId('ds-save').click();
  const id = await page.evaluate(() => (window as any).__ksp.store.state.project.customDetails.find((x: any) => x.name === 'פרט ARCH חדש')?.id as string);
  expect(id).toBeTruthy();
  await page.getByTestId('ds-close').click();
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await page.getByTestId('wiz-all').click();
  await expect(page.getByTestId(`wiz-c-custom:${id}`)).toHaveClass(/\bon\b/);
  expect(errors).toEqual([]);
});

test('ARCH-E3: הגדרה שמורה ← "קבע כברירת מחדל ★" מתוך האשף; החלה על כל המצב ⇒ מקור "ברירת מחדל"', async ({ page }) => {
  const errors = await boot(page);
  page.on('dialog', (dl) => dl.accept('ARCH שמור'));
  const cid = await setup(page);
  await page.getByTestId('wiz-save').click();
  const pr = await page.evaluate(() => (window as any).__ksp.store.state.project.connLibrary?.[0]);
  expect(pr).toBeTruthy();
  await page.getByTestId(`wiz-c-${pr.id}`).click();
  await expect(page.getByTestId('wiz-make-default')).toBeVisible();
  await page.getByTestId('wiz-make-default').click();
  await expect(page.getByTestId('wiz-is-default')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__ksp.store.state.project.connDefaults?.knee)).toBe(pr.id);
  await page.getByTestId('wiz-scope-all').check();
  await page.getByTestId('wiz-apply').click();
  await expect(page.getByTestId('conn-wizard')).toHaveCount(0);
  await page.evaluate((i) => (window as any).__ksp.store.set({ connWizard: i }), cid);
  await expect(page.getByTestId('wiz-source')).toHaveAttribute('data-source', 'default');
  await expect(page.getByTestId('wiz-source')).toContainText('ARCH שמור');
  expect(errors).toEqual([]);
});

test('ARCH-E4 (שלב 4): כרטיס הקצה — שורת סיכום עם מקור השיוך; "שינוי" פותח את האשף על הקצה הזה; הסטודיו מהכרטיס חוזר לאשף', async ({ page }) => {
  const errors = await boot(page);
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  const br = 'KB.F2.L.L.R';
  await page.evaluate((i) => (window as any).__ksp.store.select([i]), br);
  await page.getByTestId('cwin-knee').getByTestId('ks-sec-conn').click();
  await expect(page.getByTestId('cb-src')).toHaveCount(0);
  for (const e of ['start', 'end'] as const) {
    if (e === 'end') await page.getByTestId('ks-end-R').click();
    await expect(page.getByTestId(`et-${e}-cur`)).toHaveAttribute('data-source', 'default');
    await page.getByTestId(`et-${e}-open`).click();
    await expect(page.getByTestId('conn-wizard')).toBeVisible();
    // האשף על הקצה של הכרטיס: "ערוך בסטודיו" פותח את אותו קצה
    await page.getByTestId('wiz-studio').click();
    await expect(page.getByTestId('detail-studio')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__ksp.store.state.detailStudio)).toBe(`${br}|${e}`);
    await page.getByTestId('ds-close').click();
    await expect(page.getByTestId('conn-wizard')).toBeVisible();
    await page.getByTestId('conn-wizard').getByLabel('סגירה').click();
    // קיצור "סטודיו" בכרטיס — אותו מקום, וחזרה לאשף
    await page.getByTestId(`studio-${e}`).click();
    await expect(page.getByTestId('detail-studio')).toBeVisible();
    await page.getByTestId('ds-close').click();
    await expect(page.getByTestId('conn-wizard')).toBeVisible();
    await page.getByTestId('conn-wizard').getByLabel('סגירה').click();
  }
  expect(errors).toEqual([]);
});

test('ARCH-E5 (שלב 5): ברירות מחדל לפי משפחה — סימון ★ בלבד, ואז "החל על כולם": כל חיבורי המשפחה לפי ברירת המחדל; תושבות — היקף השיפוע', async ({ page }) => {
  const errors = await boot(page);
  const alt = await page.evaluate(() => {
    const k = (window as any).__ksp, s = k.store.state;
    const split = s.project.connectionDefaults.eave?.split !== false;
    const det = split ? 'eave.single' : 'eave.split';
    k.store.exec({ label: 'lib', run: (p: any) => ({ ...p, connLibrary: [...(p.connLibrary ?? []), { id: 'CPE2E', family: 'eave', detail: det, name: 'עמוד-קורה E2E', params: { t: 25 } }] }) });
    k.store.set({ connLibraryOpen: true });
    return det;
  });
  void alt;
  await expect(page.getByTestId('fam-defaults')).toBeVisible();
  const total = Number((await page.getByTestId('fd-count-eave').innerText()).split('/')[1]);
  await expect(page.getByTestId('fd-count-eave')).toHaveAttribute('dir', 'ltr'); // תצוגת "נוכחי / סה"כ" לא מתהפכת ב-RTL
  expect(total).toBeGreaterThan(0);
  await expect(page.getByTestId('fd-apply-eave')).toBeDisabled();
  await page.getByTestId('fd-sel-eave').selectOption('CPE2E');
  expect(await page.evaluate(() => (window as any).__ksp.store.state.project.connDefaults?.eave)).toBe('CPE2E');
  await expect(page.getByTestId('fd-count-eave')).toHaveText(`0 / ${total}`); // סימון בלבד — החיבורים לא השתנו
  await page.getByTestId('fd-apply-eave').click();
  await expect(page.getByTestId('fd-count-eave')).toHaveText(`${total} / ${total}`);
  // הבסיסים לא נגעו (הבאג הישן)
  expect(await page.evaluate(() => (window as any).__ksp.store.state.derived.issues.filter((i: any) => i.severity === 'error').length)).toBe(0);
  // חזרה לפרט המובנה כברירת מחדל
  await page.getByTestId('fd-sel-eave').selectOption('');
  expect(await page.evaluate(() => (window as any).__ksp.store.state.project.connDefaults?.eave)).toBeUndefined();
  await page.getByTestId('conn-library').getByLabel('סגירה').first().click();
  // תושבת: "כל התושבות בשיפוע הזה" + "כל התושבות"
  const cc = await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.find((c: any) => c.type === 'purlin-cleat').id);
  await page.evaluate((i) => (window as any).__ksp.store.set({ connWizard: i }), cc);
  await expect(page.getByTestId('wiz-scope-all').locator('..')).toContainText('בשיפוע הזה');
  await page.getByTestId('wiz-scope-every').check();
  await expect(page.getByTestId('wiz-scope-count')).toContainText('כל השיפועים');
  expect(errors).toEqual([]);
});

test('ARCH-E6: כרטיסי המועמדים באשף מציגים תמונת פרט אמיתית של החיבור (לא איור סכמטי קבוע); פרטי סטודיו נבדלים מהמובנים', async ({ page }) => {
  const errors = await boot(page);
  await setup(page);
  await page.getByTestId('wiz-all').click();
  const real = page.locator('[data-testid^="wiz-pic-"][data-real="1"]');
  await expect.poll(async () => real.count(), { timeout: 30000 }).toBeGreaterThan(1);
  const srcs = await real.locator('img').evaluateAll((els) => els.map((e) => (e as HTMLImageElement).src));
  expect(srcs.every((s) => s.startsWith('data:image/png'))).toBe(true);
  expect(new Set(srcs).size).toBeGreaterThan(1); // תמונות שונות למועמדים שונים
  expect(errors).toEqual([]);
});

test('ARCH-E7: נעילה אופקית — גם "פח + לשונית" (מזהה חיבור שונה מהפלטה) מקבל תמונת פרט אמיתית', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await boot(page);
  await page.evaluate(() => {
    const k = (window as any).__ksp;
    k.store.exec({ label: 't', run: (p: any) => ({ ...p, building: { ...p.building, bracing: { ...p.building.bracing, walls: { ...p.building.bracing.walls, enabled: true, type: 'truss', truss: { chord: 'RHS80x80x4', diag: 'RHS80x80x4', height: 1000, position: 'above', conn: 'plate', plateT: 10, bolt: { d: 16, grade: '8.8', standard: 'ISO 4017', clearance: 2 }, weldSize: 4, gap: 100, diags: 0, continuous: true } } } } }) });
  });
  const id = await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.find((c: any) => c.id.startsWith('C.LT.') && !c.id.endsWith('.TR')).id as string);
  await page.evaluate((i) => (window as any).__ksp.store.set({ connWizard: i }), id);
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await page.getByTestId('wiz-all').click();
  const tongue = page.getByTestId('wiz-pic-lock.tongue');
  await expect(tongue).toHaveAttribute('data-real', '1', { timeout: 60000 });
  expect(errors).toEqual([]);
});

test('ARCH-E8: "ערוך בסטודיו" על פרט מובנה פותח את הסטודיו עם הפרט (פעולות ופרמטרים), לא ריק', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await boot(page);
  await setup(page);
  await page.getByTestId('wiz-all').click();
  await page.getByTestId('wiz-c-knee.fin').click();
  await page.getByTestId('wiz-studio').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  // הסטודיו נפתח עם טיוטה לא ריקה: שם הפרט ב-ds-name וקיימות פעולות
  await expect(page.getByTestId('ds-name')).not.toHaveValue('');
  await expect(page.getByTestId('ds-apply')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('ARCH-E9: פרט מובנה בלי מתכון שקול (אלכסון: פלטה אל אגף) — הסטודיו נפתח עם נקודת פתיחה דומה, מסומנת "לא שקול"', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await boot(page);
  await setup(page);
  await page.getByTestId('wiz-all').click();
  await page.getByTestId('wiz-c-knee.flange').click();
  await page.getByTestId('wiz-studio').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await expect(page.getByTestId('ds-name')).toHaveValue(/לא שקול למובנה/);
  expect(errors).toEqual([]);
});

test('ARCH-E10: ראש עמוד — "ערוך בסטודיו" פותח את מתכון הפלטה-על-פלטה (פלטה, חיתוך, חורים, ברגים)', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await boot(page);
  const cid = await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.find((c: any) => c.id.startsWith('C.EAVE.')).id as string);
  await page.evaluate((i) => (window as any).__ksp.store.set({ connWizard: i }), cid);
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await page.getByTestId('wiz-studio').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await expect(page.getByTestId('ds-name')).toHaveValue(/מבוסס על המובנה/);
  await expect(page.getByTestId('ds-ops')).toContainText('פלטה');
  await expect(page.getByTestId('ds-ops')).toContainText('ברגים');
  expect(errors).toEqual([]);
});
