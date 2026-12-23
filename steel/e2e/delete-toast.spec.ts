/**
 * T119 (DT-01..): כל דרך מחיקה שנכנסת להיסטוריה מציגה "… נמחק — לשחזור: Ctrl+Z"; בלי בחירה ובמהדורה נעולה — בלי הודעה.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot, openGroup, openNav } from './helpers';

/** חיפוי כבוי כברירת מחדל — מפעילים לפני הוספת פתח */
const openOpenings = async (page: Page) => { await openGroup(page, 'tab-clad'); await openNav(page, 'w:openings'); if (await page.getByTestId('clad-enable').count()) await page.getByTestId('clad-enable').click(); await page.getByTestId('op-add-door').click(); };
const exec = (page: Page, body: string) => page.evaluate((src) => { const k = (window as any).__ksp; k.store.exec({ label: 'בדיקה', run: new Function('p', src) }); }, body);
const select = (page: Page, ids: string[]) => page.evaluate((x) => (window as any).__ksp.store.select(x), ids);
const toasts = (page: Page) => page.getByTestId('toasts');
const expectDeleted = async (page: Page) => expect(toasts(page)).toContainText(/נמחק.*Ctrl\+Z/);
/** קושרת אחת נבחרת */
const pickBrace = (page: Page) => select(page, ['BR.R1.L.1']).then(async () => {
  const id = await page.evaluate(() => (window as any).__ksp.store.state.derived.members.find((m: any) => m.kind === 'brace').id);
  await select(page, [id]);
});

const WAYS: [string, (page: Page) => Promise<void>][] = [
  ['מקש Delete', async (page) => { await pickBrace(page); await page.keyboard.press('Delete'); }],
  ['לוח הפקודות', async (page) => { await pickBrace(page); await page.getByTestId('cmdk-open').click(); await page.getByTestId('cmdk-input').fill('מחיקה'); await page.keyboard.press('Enter'); }],
  ['סרגל הכלים', async (page) => { await pickBrace(page); await page.getByTestId('tool-delete').click(); }],
  ['שורת מסגרת', async (page) => { await openNav(page, 's:geometry'); await page.getByTestId('ks-sec-loc').click(); await page.getByTestId('adv-frames-tbl').evaluate((d) => { (d as HTMLDetailsElement).open = true; }); await page.getByTitle('מחיקת מסגרת').last().click(); }],
  ['שורת תמוכה', async (page) => { await openNav(page, 'b:roof'); await page.getByTestId('ks-sec-geo').click(); await page.getByTestId('rs-add').click(); await page.getByTestId('rs-del-0').click(); }],
  ['פתח בקיר', async (page) => { await openOpenings(page); await page.getByRole('button', { name: 'מחיקת פתח' }).first().click(); }],
  ['הסרת חיפוי', async (page) => { page.on('dialog', (d) => void d.accept()); await openOpenings(page); await page.getByRole('button', { name: 'הסרת חיפוי' }).click(); }],
  ['הסרת כנף', async (page) => { await openNav(page, 'b:wing'); await page.getByTestId('wing-add-gable').click(); await page.getByTestId('wing-remove').click(); }],
  ['מישור גג', async (page) => { await openNav(page, 's:geometry'); await page.locator('[data-testid="fs-adv"] > summary').click(); await page.getByLabel(/גג דו-שיפועי סימטרי/).uncheck(); await page.getByTitle('מחיקת מישור').first().click(); }],
  ['תפר (עורך התפרים)', async (page) => { await exec(page, `return { ...p, splices: { ...p.splices, 'PL.L.03': [10000] } };`); await select(page, ['PL.L.03']); await page.getByTestId('splice-del-0').click(); }],
  ['ניקוי תפרי פטות', async (page) => { await exec(page, `return { ...p, splices: { ...p.splices, 'PL.L.03': [10000] } };`); await openGroup(page, 'tab-roof'); await page.getByRole('button', { name: 'ניקוי', exact: true }).click(); }],
  ['הגדרה שמורה', async (page) => { await exec(page, `return { ...p, connLibrary: [{ id: 'CP1', family: 'knee', detail: 'fin', name: 'בדיקה', params: {} }] };`); await page.evaluate(() => (window as any).__ksp.store.set({ connLibraryOpen: true })); await page.getByTestId('lib-del-CP1').click(); }],
  ['ספריית פרטים', async (page) => { await openNav(page, 'c:library'); await page.getByTestId('lib-add-builtin').click(); const del = page.locator('[data-testid^="lib-del-"]').first(); await del.click(); await page.locator('[data-testid^="lib-del-ok-"]').click(); }],
  ['ליט בעקיבות', async (page) => { await page.getByTestId('mode-production').click(); await page.getByRole('button', { name: 'עקיבות חומר' }).click(); await page.getByTestId('tr-heat').fill('H-1'); await page.getByTestId('tr-profile').fill('IPE300'); await page.getByTestId('tr-material').fill('S235'); await page.getByTestId('tr-add').click(); await page.getByTestId('tr-del-L1').click(); }],
  ['החזרת עמודים (קורה נושאת)', async (page) => { await select(page, ['F2.COL.L', 'F3.COL.L', 'F4.COL.L']); await page.getByTestId('ctx-omit').click(); await page.getByTestId('omit-apply').click(); const id = await page.evaluate(() => (window as any).__ksp.store.state.project.building.transfers[0].id); await openNav(page, 'b:tb'); await page.getByTestId(`tb-restore-${id}`).click(); }],
  ['מחיקת ציר (טבלה)', async (page) => { await openGroup(page, 'tab-structure'); await page.getByTitle('מחיקת ציר').last().click(); }],
  ['מחיקת ציר (חתך המסגרת)', async (page) => { await openNav(page, 's:geometry'); await page.getByTestId('fs-add-axis').click(); await page.getByTestId('fs-bub-0').dispatchEvent('click'); await page.getByTestId('fs-ax-del').click(); }],
];

WAYS.forEach(([name, act], i) => {
  test(`DT-${String(i + 1).padStart(2, '0')}: ${name} — הודעת שחזור`, async ({ page }) => {
    const errors = await boot(page);
    await act(page);
    await expectDeleted(page);
    expect(errors).toEqual([]);
  });
});

test('DT-N1: בלי בחירה — אין הודעת "נמחק"', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  await expect(toasts(page)).not.toContainText('נמחק');
});

test('DT-N2: מהדורה מאושרת — אין הודעת "נמחק"', async ({ page }) => {
  await boot(page);
  await exec(page, `return { ...p, revision: { ...(p.revision ?? { current: 'A', history: [] }), locked: true } };`);
  await pickBrace(page);
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  await expect(toasts(page)).toContainText('נעולה');
  await expect(toasts(page)).not.toContainText('נמחק');
});
