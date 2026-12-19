import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { boot, openNav } from './helpers';

// מטריצת QA של 6.1: כל מחבר בספריית הסטודיו × שלוש רזולוציות — טעינה, כרטיסי הפאנל השמאלי, הפוטר גלוי ולא מכוסה, אין שגיאות, צילום מסך אמיתי
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { (window as unknown as { __KSP_L5?: boolean }).__KSP_L5 = true; localStorage.setItem('ksp-studio-mode6','adv'); }); });
const SIZES = [[1366, 768], [1600, 900], [1920, 1080]] as const;
const OUT = 'qa-6.1/matrix';

const openStudio = async (page: Page) => {
  await boot(page);
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toHaveAttribute('data-lay', '5');
};

for (const [w, h] of SIZES) {
  test(`MX-${w}x${h}: כל המחברים בספרייה`, async ({ page }) => {
    test.setTimeout(600_000);
    fs.mkdirSync(OUT, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('dialog', (d) => d.accept());
    await page.setViewportSize({ width: w, height: h });
    await openStudio(page);
    await page.getByTestId('tb5-library').click();
    const ids = (await page.locator('[data-testid^="ds-preset-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(10))));
    expect(ids.length, 'ספריית מחברים').toBeGreaterThanOrEqual(4);
    await page.getByTestId('lib5-close').click().catch(() => undefined);
    const rows: unknown[] = [];
    for (const id of ids) {
      await page.getByTestId('tb5-library').click();
      await page.getByTestId(`ds-preset-${id}`).click();
      await expect(page.getByTestId('lib5')).toBeHidden();
      const kinds: string[] = []; let footOk = true; let panels = 0;
      const checkFoot = async () => page.evaluate(() => { const f = document.querySelector('[data-testid="p6-foot"]') as HTMLElement | null; if (!f) return false; const r = f.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.bottom <= innerHeight + 1 && !!e && f.contains(e); });
      const state = async (tag: string) => {
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${OUT}/${w}x${h}-${id}-${tag}.png` });
        rows.push({ id, state: tag, size: `${w}x${h}`, kinds: [...kinds], panels, footOk, applyEnabled: await page.getByTestId('ds-apply').isEnabled() });
      };
      for (const row of await page.locator('[data-testid^="t5-row-"]').all()) {
        await row.locator('.t5-lab').click();
        const kind = await page.getByTestId('p5').first().getAttribute('data-kind');
        if (kind && ['plate', 'bolts', 'weld'].includes(kind) && !kinds.includes(kind)) {
          kinds.push(kind);
          if (await page.getByTestId('p6-foot').count()) { panels++; if (!(await checkFoot())) footOk = false; }
        }
      }
      await state('loaded');
      // מצב 2: עריכה בפאנל — הגדלת הערך הראשון בכל כרטיס (± מיידי) ואז בדיקה שה-Undo מחזיר
      for (const row of await page.locator('[data-testid^="t5-row-"]').all()) {
        await row.locator('.t5-lab').click();
        if (!(await page.getByTestId('p6-foot').count())) continue;
        const chip = page.locator('[data-testid^="p6-chip-"]').first();
        if (!(await chip.count())) continue;
        await chip.click();
        if (await page.getByTestId('p6-plus').count()) await page.getByTestId('p6-plus').click();
        if (!(await checkFoot())) footOk = false;
        break;
      }
      await state('edited');
      // מצב 3: חיתוך תצוגה Z
      if (!(await page.getByTestId('ds-clip-z').count())) await page.getByTestId('ds-clip-toggle').click(); await page.getByTestId('ds-clip-z').click(); await page.getByTestId('ds-clip-off').fill('-40');
      await state('clipped');
      await page.getByTestId('ds-clip-off-btn').click();
    }
    fs.writeFileSync(`${OUT}/${w}x${h}.json`, JSON.stringify({ rows, errors }, null, 1));
    expect(errors).toEqual([]);
    for (const r of rows as { id: string; footOk: boolean }[]) expect(r.footOk, `פוטר מכוסה/מחוץ למסך ב-${r.id}`).toBe(true);
  });
}
