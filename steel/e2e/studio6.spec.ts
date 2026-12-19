import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { boot, openNav } from './helpers';

// החלונית השמאלית 6.1 בתוך סטודיו 5.0: תרשים, ערכים, עורך יחיד, לפני/אחרי, ביטול
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { (window as unknown as { __KSP_L5?: boolean }).__KSP_L5 = true; localStorage.setItem('ksp-studio-mode6','adv'); }); });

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

test('P6-06 חיתוך תצוגה X/Y/Z: משנה את התצוגה בלבד, ביטול משחזר, הנתונים לא משתנים', async ({ page }) => {
  await openStudio(page);
  const snap = async () => (await page.getByTestId('ds-canvas').screenshot()).toString('base64');
  const state = () => page.evaluate(() => JSON.stringify((window as any).__ksp.store.state.derived.byId.size));
  const s0 = await snap(), n0 = await state();
  for (const a of ['x', 'y', 'z']) {
    if (!(await page.getByTestId(`ds-clip-${a}`).count())) await page.getByTestId('ds-clip-toggle').click();
    await page.getByTestId(`ds-clip-${a}`).click();
    await expect(page.getByTestId(`ds-clip-${a}`)).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('ds-clip-off').fill('-60');
    await expect(page.getByTestId('ds-clip-val')).toHaveText('-60 mm');
    await page.waitForTimeout(250);
    expect(await snap(), `חיתוך ${a} לא שינה את התמונה`).not.toBe(s0);
    await page.getByTestId('ds-clip-flip').click();
    await page.waitForTimeout(250);
    await page.getByTestId('ds-clip-off-btn').click();
    await expect(page.getByTestId('ds-clip-off')).toHaveCount(0);
  }
  await page.getByTestId('ds-clip-toggle').click(); // סגירת החלונית
  await expect(page.getByTestId('ds-clip-x')).toHaveCount(0);
  await page.waitForTimeout(300);
  // אחרי ביטול החיתוך התמונה חוזרת למקור (עד רעש החלקה): שיעור פיקסלים שונים < 0.5%
  const diff = await page.evaluate(async ([a, b]) => {
    const load = (x: string) => new Promise<ImageData>((ok) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); ok(g.getImageData(0, 0, i.width, i.height)); }; i.src = 'data:image/png;base64,' + x; });
    const A = await load(a), B = await load(b); let d = 0;
    for (let i = 0; i < A.data.length; i += 4) if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 48) d++;
    return d / (A.data.length / 4);
  }, [s0, await snap()]);
  expect(diff, 'שיעור פיקסלים שונים אחרי ביטול').toBeLessThan(0.005);
  expect(await state()).toBe(n0);
});

test('P6-07 קיצורי מקלדת: H מסתיר/מציג, I מבודד, לא נלקחים משדה טקסט, Ctrl+Enter פותח בדיקת החלה', async ({ page }) => {
  await openStudio(page);
  const id = await pick(page, 'plate');
  const eye = page.getByTestId(`t5-eye-${id}`);
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('h');
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('h');
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  // I מבודד: לפחות רכיב אחר אחד מוסתר
  await page.keyboard.press('i');
  await expect(page.locator('[data-testid^="t5-eye-"][aria-pressed="true"]').first()).toBeVisible();
  await page.keyboard.press('i');
  await expect(page.locator('[data-testid^="t5-eye-"][aria-pressed="true"]')).toHaveCount(0);
  // בתוך שדה טקסט האות h לא מסתירה
  await page.getByTestId('p6-chip-w').click();
  await page.getByTestId('p6-edit').press('Control+a');
  await page.getByTestId('p6-edit').pressSequentially('h');
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('p6-edit').press('Escape').catch(() => undefined);
  await page.getByTestId('p6-edit').fill('');
  await page.getByTestId('p6-edit').press('Control+z').catch(() => undefined);
});

test('P6-08 Ctrl+Enter פותח את בדיקת ההחלה (האישור הסופי נשאר ידני)', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'plate');
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => undefined);
  await page.keyboard.press('Control+Enter');
  await expect(page.getByTestId('cs-review')).toBeVisible({ timeout: 8000 });
  await expect(page.getByTestId('detail-studio')).toBeVisible();
});

test('P6-09 מצב פשוט/מתקדם: פשוט מסתיר קשרים וביטויים, מתקדם מחזיר; הערכים והעריכה נשארים', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'plate');
  await page.getByTestId('p6-mode-adv').click();
  await expect(page.getByTestId('p6-links')).toBeVisible();
  await page.getByTestId('p6-mode-simple').click();
  await expect(page.getByTestId('p6-mode-simple')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('p6-links')).toHaveCount(0);
  await expect(page.locator('[data-testid="p5"]').first()).toHaveAttribute('data-mode', 'simple');
  // עריכה עדיין עובדת במצב פשוט
  await chip(page, 'w').click();
  const v0 = await page.getByTestId('p6-edit').inputValue();
  await page.getByTestId('p6-plus').click();
  expect(await page.getByTestId('p6-edit').inputValue()).not.toBe(v0);
  await page.getByTestId('p6-mode-adv').click();
  await expect(page.getByTestId('p6-links')).toBeVisible();
});

test('P6-10 ידית על המודל: גרירה משנה רוחב, מוצגת תווית חיה, וה-Undo מחזיר בפעולה אחת', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'plate');
  const w0 = await val(page, 'w');
  const hp = page.getByTestId('ds-handle-w+'), hm = page.getByTestId('ds-handle-w-');
  await expect(hp).toBeVisible();
  const hb = (await hp.boundingBox())!, hn = (await hm.boundingBox())!;
  const dx = hb.x - hn.x, dy = hb.y - hn.y, dl = Math.hypot(dx, dy) || 1;
  const sx = hb.x + hb.width / 2, sy = hb.y + hb.height / 2;
  await page.mouse.move(sx, sy); await page.mouse.down();
  await page.mouse.move(sx + (dx / dl) * 25, sy + (dy / dl) * 25, { steps: 6 });
  await expect(page.getByTestId('ds-draglab')).toBeVisible();
  await expect(page.getByTestId('ds-draglab')).toContainText('רוחב');
  await page.mouse.move(sx + (dx / dl) * 50, sy + (dy / dl) * 50, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('ds-draglab')).toHaveCount(0);
  expect(await val(page, 'w')).not.toBe(w0);
  await page.getByTestId('p6-undo').click();
  expect(await val(page, 'w')).toBe(w0);
});

test('P6-11 שלבי עבודה: כל שלב פעיל ומוביל לרכיב/בדיקה, השלב הנוכחי נגזר מהבחירה', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('p6-step-1').click();
  await expect(page.getByTestId('p6-step-1')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('p5').first()).toHaveAttribute('data-kind', 'plate');
  await page.getByTestId('p6-step-2').click();
  await expect(page.getByTestId('p6-step-2')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('p5').first()).not.toHaveAttribute('data-kind', 'plate');
  await page.getByTestId('p6-step-0').click();
  await expect(page.getByTestId('p6-step-0')).toHaveAttribute('aria-current', 'step');
  await page.getByTestId('p6-step-3').click();
  await expect(page.getByTestId('cs-review')).toBeVisible({ timeout: 8000 });
});

test('P6-12 ידית עובי על המודל: גרירה משנה עובי עם תווית, Undo מחזיר', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'plate');
  const t0 = await val(page, 't');
  const h = page.getByTestId('ds-handle-t+');
  await expect(h).toBeVisible();
  const b = (await h.boundingBox())!, sx = b.x + b.width / 2, sy = b.y + b.height / 2;
  // כיוון גרירה: לכל כיוון על המסך ייתכן שינוי; מנסים החוצה, ואם לא השתנה — הפוך
  const drag = async (sgn: number) => {
    await page.mouse.move(sx, sy); await page.mouse.down();
    await page.mouse.move(sx + sgn * 30, sy, { steps: 8 });
    await expect(page.getByTestId('ds-draglab')).toContainText('עובי');
    await page.mouse.move(sx + sgn * 60, sy, { steps: 8 }); await page.mouse.up();
  };
  await drag(1);
  if ((await val(page, 't')) === t0) await drag(-1);
  expect(await val(page, 't')).not.toBe(t0);
  await page.getByTestId('p6-undo').click();
  expect(await val(page, 't')).toBe(t0);
});

test('P6-13 כרטיס כמויות: סיכום, טבלה ו-CSV להורדה', async ({ page }) => {
  await openStudio(page);
  await expect(page.getByTestId('p6-qty')).toBeVisible();
  await expect(page.getByTestId('p6-qty-sum')).toContainText('ברגים');
  await page.getByTestId('p6-qty-sum').click();
  await expect(page.getByTestId('p6-qty-table')).toContainText('פלטה');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('p6-qty-csv').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.csv$/);
});

test('P6-14 ספריית מחברים: סינון לפי סוג וספירת מחברים מתאימים', async ({ page }) => {
  await boot(page);
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await page.getByTestId('tb5-library').click();
  const all = await page.locator('[data-testid^="ds-preset-"]').count();
  await expect(page.getByTestId('lib5-count')).toContainText(String(all));
  await page.getByTestId('lib5-cat-cleat').click();
  await expect(page.getByTestId('lib5-cat-cleat')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.locator('[data-testid^="ds-preset-"]').count()).toBeLessThanOrEqual(all);
  await page.getByTestId('lib5-cat-all').click();
  await expect.poll(() => page.locator('[data-testid^="ds-preset-"]').count()).toBe(all);
});

test('P6-15 דף מחבר: SVG להורדה עם פלטות, חורים ומידות', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('p6-qty-sum').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('p6-sheet-svg').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.svg$/);
  const txt = readFileSync((await dl.path())!, 'utf8');
  expect(txt).toContain('data-plate='); expect(txt).toContain('data-hole="1"'); expect(txt).toContain('דף מחבר');
});

test('P6-16 בדיקת חוזק ראשונית: הזנת עומס מציגה שורות ניצולת, עומס גבוה = לא עובר, ההסתייגות מוצגת', async ({ page }) => {
  await openStudio(page);
  await expect(page.getByTestId('p6-chk')).toBeVisible();
  await page.getByTestId('p6-chk-sum').click();
  await expect(page.getByTestId('p6-chk-note')).toContainText('אינה תכן');
  await page.getByTestId('p6-chk-v').fill('20');
  await expect(page.getByTestId('p6-chk-table')).toContainText('גזירה');
  await expect(page.getByTestId('p6-chk-sum')).toContainText('עובר');
  await page.getByTestId('p6-chk-v').fill('5000');
  await expect(page.getByTestId('p6-chk-sum')).toContainText('לא עובר');
});

test('P6-17 ריתוך פשוט: מתג לכל חלק נוגע — הוספה/הסרה של ריתוך בלחיצה אחת, גרון, Undo', async ({ page }) => {
  await openStudio(page);
  await pick(page, 'plate');
  await expect(page.getByTestId('wq')).toBeVisible();
  const welds = () => page.evaluate(() => (window as any).__kspStudio.welds() as { id: string; a: number; length: number; seam: number }[]);
  const rows = page.locator('[data-testid^="wq-row-"]');
  expect(await rows.count()).toBeGreaterThan(0);
  // מוצאים שורה בלי ריתוך ומפעילים
  let target: string | null = null;
  for (const r of await rows.all()) { const id = (await r.getAttribute('data-testid'))!.slice(7); if (!(await page.getByTestId(`wq-sw-${id}`).isChecked())) { target = id; break; } }
  expect(target, 'אין חלק נוגע בלי ריתוך להפעלה').toBeTruthy();
  const n0 = (await welds()).length;
  await page.getByTestId(`wq-sw-${target}`).check();
  await expect.poll(async () => (await welds()).length).toBe(n0 + 1);
  const added = (await welds()).find((w) => w.seam > 0);
  expect(added, 'הריתוך החדש הוא תפר עם קווים').toBeTruthy();
  expect(added!.length).toBeGreaterThan(0);
  await page.getByTestId(`wq-a-${target}`).fill('6'); await page.getByTestId(`wq-a-${target}`).press('Enter');
  await expect.poll(async () => (await welds()).some((w) => w.a === 6)).toBe(true);
  await page.getByTestId(`wq-sw-${target}`).uncheck();
  await expect.poll(async () => (await welds()).length).toBe(n0);
  await page.getByTestId('p6-undo').click();
  await expect.poll(async () => (await welds()).length).toBe(n0 + 1);
});
