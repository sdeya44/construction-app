import { expect, test, type Page } from '@playwright/test';
import { boot, shot, openNav } from './helpers';

// Connection Studio 5.0 — שלב ב': בחירת פאות/קצוות/נקודות עם הדגשה, תצוגה מקדימה לפני אישור, מאפיינים לפי סוג הרכיב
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
/** טיוטה ריקה + פלטה אחת על האלמנט (כמו S5-03). מחזיר את מזהה הפלטה */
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
const rowCount = (page: Page) => page.locator('[data-testid^="t5-row-"]').count();
/** מחפש מועמד (קצה/נקודה) של הפלטה שניתן לבחור בפועל: pick5At במרכזו מחזיר את אותו מזהה */
const findPickable = (page: Page, kind: 'edges' | 'points', owner: string, vertexOnly = false) => page.evaluate(async ([k, o, vo]) => {
  const S = (window as any).__kspStudio, c = S.cand5()[k] as any[];
  for (const e of c) {
    if (!e.id.startsWith(o + '|') || (vo && !e.id.includes('|v'))) continue;
    for (const t of k === 'edges' ? [0.5, 0.3, 0.7, 0.15, 0.85] : [0]) {
      const q = k === 'edges' ? { x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t, z: e.a.z + (e.b.z - e.a.z) * t } : e.p;
      const s = S.screenOf(q); if (!s) continue;
      // הנקודה חייבת להיות על הקנבס עצמו (לא מכוסה בתגית מידה או בכרטיס)
      if (!(document.elementFromPoint(s.x, s.y) as HTMLElement | null)?.matches?.('canvas[data-testid="ds-canvas"]')) continue;
      const h = S.pick5At(s.x, s.y);
      if (h && h.id === e.id) return { id: e.id, x: s.x, y: s.y };
    }
  }
  return null;
}, [kind, owner, vertexOnly] as const);

test('S5-11: בחירת פאה — הדגשה בריחוף, בחירה, תצוגה מקדימה, ביטול ואישור', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  const id = await withPlate(page);
  for (const m of ['face', 'edge', 'point']) await expect(page.getByTestId(`tb5-pm-${m}`)).toBeVisible();
  await page.getByTestId('tb5-pm-face').click();
  await expect(page.getByTestId('pk5-empty')).toBeVisible();
  const c = await page.evaluate((i) => { const S = (window as any).__kspStudio; return S.screenOf(S.plate(i)); }, id);
  await page.mouse.move(c.x - 3, c.y - 3); await page.mouse.move(c.x, c.y);
  await expect.poll(() => page.evaluate(() => (window as any).__kspStudio.hover5()?.id ?? '')).toMatch(new RegExp(`^${id}\\|`));
  expect(await page.evaluate(() => (window as any).__kspStudio.overlay5())).toBeGreaterThan(0);
  await shot(page, 'S5_11_hover_face');
  await page.mouse.move(5, 5); // מחוץ לקנבס — ההדגשה נשארת על הפריט האחרון עד ריחוף אחר; מעבר לריק מבטל
  await page.mouse.move(c.x, c.y);
  await page.mouse.down(); await page.mouse.up();
  await expect(page.getByTestId('pk5-label')).toContainText(`פלטה ${id}`);
  const before = await rowCount(page);
  await page.getByTestId('pk5-act-plate').click();
  await expect(page.getByTestId('pk5-preview')).toBeVisible();
  expect(await rowCount(page)).toBe(before); // תצוגה מקדימה בלבד — עדיין לא נוסף כלום
  await shot(page, 'S5_11_preview');
  await page.getByTestId('pk5-cancel').click();
  expect(await rowCount(page)).toBe(before);
  await page.getByTestId('pk5-act-plate').click();
  await page.getByTestId('pk5-ok').click();
  await expect(page.locator('[data-testid^="t5-row-"]')).toHaveCount(before + 1);
  await page.getByTestId('tb5-undo').click();
  await expect(page.locator('[data-testid^="t5-row-"]')).toHaveCount(before);
  expect(errors).toEqual([]);
});

test('S5-12: בחירת קצה — הדגשה, מידע, הנחת פלטה על פאה סמוכה אחרי תצוגה מקדימה', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  const id = await withPlate(page);
  await page.getByTestId('tb5-pm-edge').click();
  const e = await findPickable(page, 'edges', id);
  expect(e, 'אין קצה פלטה שניתן לבחירה בתצוגה').not.toBeNull();
  await page.mouse.move(e!.x + 1, e!.y + 1); await page.mouse.move(e!.x, e!.y);
  await expect.poll(() => page.evaluate(() => (window as any).__kspStudio.hover5()?.id ?? '')).toBe(e!.id);
  await page.mouse.down(); await page.mouse.up();
  await expect(page.getByTestId('pk5-label')).toContainText('קצה');
  await expect(page.getByTestId('pk5')).toContainText('אורך');
  const len = Number((await page.getByTestId('pk5').locator('dd').first().innerText()).replace(/[^\d.]/g, ''));
  expect(len).toBeGreaterThan(0);
  const before = await rowCount(page);
  // ריתוך על קצה אינו מוצע (המודל לא שומר איזה קצה; ראו 1.150) — מוצעת הנחת פלטה על פאה סמוכה
  await expect(page.getByTestId('pk5-act-weld')).toHaveCount(0);
  await page.locator('[data-testid^="pk5-act-plate"]').first().click();
  await expect(page.getByTestId('pk5-preview')).toBeVisible();
  expect(await rowCount(page)).toBe(before);
  await page.getByTestId('pk5-cancel').click();
  expect(errors).toEqual([]);
});

test('S5-13: בחירת נקודה — קיטום פינה אחרי תצוגה מקדימה; מאפיינים הפלטה מתעדכנים', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  const id = await withPlate(page);
  await page.getByTestId('tb5-pm-point').click();
  const v = await findPickable(page, 'points', id, true);
  expect(v, 'אין נקודת פלטה שניתן לבחור בפועל').not.toBeNull();
  await page.mouse.move(v!.x + 1, v!.y + 1); await page.mouse.move(v!.x, v!.y);
  await expect.poll(() => page.evaluate(() => (window as any).__kspStudio.hover5()?.id ?? '')).toBe(v!.id);
  await page.mouse.down(); await page.mouse.up();
  await expect(page.getByTestId('pk5-label')).toContainText('קודקוד');
  await page.getByTestId('pk5-act-corner').click();
  await expect(page.getByTestId('pk5-preview')).toContainText('קיטום');
  await page.getByTestId('pk5-ok').click();
  await expect(page.getByTestId('p5')).toHaveAttribute('data-kind', 'plate');
  await expect(page.getByTestId('t5-row-' + id)).toContainText('קיטום');
  await page.getByTestId('tb5-undo').click();
  expect(errors).toEqual([]);
});

test('S5-14: מאפיינים דינמיים לפי סוג — פלטה, ברגים, ריתוך, פרופיל; עריכה אמיתית', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('tb5-library').click();
  await page.getByTestId('ds-preset-preset-flange').click();
  await expect(page.getByTestId('lib5')).toBeHidden();
  const kinds = new Map<string, string>();
  for (const row of await page.locator('[data-testid^="t5-row-"]').all()) {
    const rid = (await row.getAttribute('data-testid'))!.slice(7);
    await row.locator('.t5-lab').click();
    await expect(page.getByTestId('p5').first()).toBeVisible();
    kinds.set(rid, (await page.getByTestId('p5').first().getAttribute('data-kind'))!);
  }
  const seen = new Set(kinds.values());
  expect(seen.has('plate'), JSON.stringify([...kinds])).toBe(true);
  expect(seen.has('bolts') || seen.has('weld') || seen.has('other')).toBe(true);
  // עריכה אמיתית: רוחב פלטה
  const pid = [...kinds].find(([, k]) => k === 'plate')![0];
  await page.getByTestId(`t5-row-${pid}`).locator('.t5-lab').click();
  const calc = async () => Number((await page.getByTestId('p6-chip-w').locator('b').innerText()).replace(/[^\d.\-]/g, ''));
  await page.getByTestId('p6-chip-w').click();
  const orig = await page.getByTestId('p6-edit').inputValue(), v0 = await calc();
  expect(Number.isFinite(v0)).toBe(true);
  await page.getByTestId('p6-edit').fill(`(${orig}) + 20`); await page.getByTestId('p6-edit').press('Enter');
  await expect.poll(calc).toBeCloseTo(v0 + 20, 3);
  await page.getByTestId('tb5-undo').click();
  await expect.poll(calc).toBeCloseTo(v0, 3);
  // פרופיל: בחירת פאה של האלמנט
  await page.getByTestId('tb5-pm-face').click();
  await page.getByTestId('t5-eye-' + pid).click();
  const pt = await page.evaluate(() => {
    const S = (window as any).__kspStudio, c = S.screenOf(S.site());
    for (let r = 0; r <= 240; r += 12) for (let a = 0; a < 360; a += 30) {
      const x = c.x + r * Math.cos((a * Math.PI) / 180), y = c.y + r * Math.sin((a * Math.PI) / 180), h = S.pick5At(x, y);
      if (h && h.id.includes('|skin:') && (document.elementFromPoint(x, y) as HTMLElement | null)?.matches?.('canvas[data-testid="ds-canvas"]')) return { x, y };
    }
    return null;
  });
  expect(pt, 'לא נמצאה פאת פרופיל לבחירה').not.toBeNull();
  await page.mouse.move(pt!.x + 1, pt!.y + 1); await page.mouse.move(pt!.x, pt!.y);
  await page.mouse.down(); await page.mouse.up();
  await expect(page.locator('[data-testid=p5][data-kind=profile]')).toBeVisible();
  await expect(page.getByTestId('pk5-label')).toBeVisible();
  expect(errors).toEqual([]);
});

test('S5-15: ריתוך פלטה אל האלמנט — הקו בחיבור (היקף חתך האלמנט על הפלטה), לא בהיקף הפלטה', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('tb5-library').click();
  await page.getByTestId('ds-preset-preset-flange').click();
  await expect(page.getByTestId('t5-row-W1')).toContainText('ריתוך');
  // חרוזי ריתוך: היקף הפלטה = 4 קטעים; היקף חתך RHS (עם פינות מעוגלות) = יותר מ-4, וכולם על מישור הפלטה
  const r = await page.evaluate(() => { const S = (window as any).__kspStudio; return { beads: S.beads() as number, pts: S.beadPts('P1') as { d: number }[] }; });
  expect(r.beads).toBeGreaterThan(4);
  expect(r.pts.every((x) => Math.abs(x.d) < 1.5)).toBe(true);
  expect(errors).toEqual([]);
});
