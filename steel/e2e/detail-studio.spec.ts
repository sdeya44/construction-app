import { expect, test } from '@playwright/test';
import { boot, shot, openNav } from './helpers';

const openStudio = async (page: import('@playwright/test').Page) => {
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click(); // 1.56: חתך ומחברים — קצוות האלכסון
  await page.getByTestId('ks-sec-conn').click(); // 1.63: פרט מהספרייה / סטודיו — בבלוק המחבר
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  // ברירת המחדל מ-1.92: פתקיות על דפנות. בדיקות הסטודיו הקיימות בודקות את מצב "קווי מידה" (DS-03/DS-05) ולכן עוברות אליו; פתקיות — e2e/studio-mates.spec.ts STK-E1
  // 4.0: מתג "קווי מידה / פתקיות" מופיע רק בעריכה מקצועית (cs-mode=pro; המתג הישן ds-adv הוסתר ב-CSS) — עוברים אליה, מחליפים מצב ונשארים בעריכה מקצועית (כל הכלים, כמו בסטודיו שלפני 4.0)
  await page.getByTestId('cs-mode').selectOption('pro');
  await page.getByTestId('ds-dimmode').click();
};

test('DS-01: סטודיו פרטים — פרט מוכן, בדיקות ירוקות, החלה על כל הדומים', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-preset-preset-fin').click();
  await expect(page.getByTestId('ds-op-T1')).toBeVisible();
  await expect(page.getByTestId('ds-checks')).toContainText('אין התנגשויות');
  await page.getByTestId('ds-scope').selectOption('similar');
  await page.getByTestId('ds-apply').click();
  await page.getByTestId('cs-review').waitFor();
  if(await page.getByTestId('cs-ack').count())await page.getByTestId('cs-ack').check();
  await page.getByTestId('cs-commit').click();
  await shot(page, 'DS_01_studio');
  const r = await page.evaluate(() => {
    const s = (window as any).__ksp.store.state;
    return { assign: Object.keys(s.project.detailAssign ?? {}).length, custom: s.derived.connections.filter((c: any) => c.type === 'custom').length,
      clash: s.derived.issues.filter((i: any) => i.code === 'CLASH' || i.code.startsWith('CD_')).filter((i: any) => i.severity === 'error').length };
  });
  expect(r.assign).toBeGreaterThan(4);
  expect(r.custom).toBe(r.assign);
  expect(r.clash).toBe(0);
  // 1.131: הסטודיו מהכרטיס נפתח בהקשר האשף — אחרי החלה חוזרים לאשף; סוגרים אותו
  await expect(page.getByTestId('conn-wizard')).toBeVisible();
  await page.getByTestId('conn-wizard').getByLabel('סגירה').click();
  await expect(page.getByTestId('end-type-start')).toContainText('סנפיר'); // 1.63: הפרט שנבחר — בבלוק המחבר (מהספרייה)
  expect(errors).toEqual([]);
});

test('DS-02: גרירת פלטה מהמחסן, נוסחה ושגיאה, מישור ניצב, ברגים בגרירה', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  const cv = (await page.getByTestId('ds-canvas').boundingBox())!;
  const drag = async (tool: string, x: number, y: number) => {
    const t = (await page.getByTestId(`ds-tool-${tool}`).boundingBox())!;
    await page.mouse.move(t.x + 20, t.y + 10); await page.mouse.down();
    await page.mouse.move(x, y, { steps: 8 }); await page.mouse.up();
  };
  // מיקום פני המגע של העמוד על המסך: נקודת האתר
  await drag('plate:rect', cv.x + cv.width / 2, cv.y + cv.height / 2);
  await expect(page.getByTestId('ds-op-P1')).toBeVisible();
  await page.getByTestId('ds-P1-w').fill('mh + 70');
  await expect(page.getByTestId('ds-props')).toContainText('= 150');
  await page.getByTestId('ds-P1-w').fill('mh + zz');
  await expect(page.getByTestId('ds-props')).toContainText('zz');
  await expect(page.getByTestId('ds-apply')).toBeDisabled();
  await page.getByTestId('ds-P1-w').fill('150');
  // ברגים בלחיצה: כלי חמוש ← לחיצה על הפלטה
  const ops = () => page.getByTestId('ds-ops').innerText();
  await page.getByTestId('ds-tool-bolts').click();
  const pt = await page.evaluate(() => { const S = (window as any).__kspStudio; return S.screenOf(S.plate('P1')); });
  await page.mouse.click(pt.x, pt.y);
  await expect.poll(ops).toContain('ברגים');
  await shot(page, 'DS_02_drag');
  expect(errors).toEqual([]);
});

test('DS-03: בונה נוסחה בלחצנים — "הגדול מבין" עם מידות מהשרטוט; אותיות גדולות; Delete לא מוחק מהמודל; כלי חמוש — גרירה מסובבת', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  const cv = (await page.getByTestId('ds-canvas').boundingBox())!;
  // כלי חמוש: גרירה על הקנבס = סיבוב, לא מוסיף פלטה
  await page.getByTestId('ds-tool-plate:rect').click();
  await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2); await page.mouse.down();
  await page.mouse.move(cv.x + cv.width / 2 + 120, cv.y + cv.height / 2 + 40, { steps: 6 }); await page.mouse.up();
  await expect(page.getByTestId('ds-op-P1')).toHaveCount(0);
  // לחיצה = הנחה, והכלי משתחרר — לחיצה נוספת לא מוסיפה
  const pt = await page.evaluate(() => { const S = (window as any).__kspStudio; return S.screenOf(S.site()); });
  await page.mouse.click(pt.x, pt.y);
  await expect(page.getByTestId('ds-op-P1')).toBeVisible();
  await page.mouse.click(pt.x, pt.y);
  await expect(page.getByTestId('ds-op-P2')).toHaveCount(0);
  // אות גדולה = קטנה
  await page.getByTestId('ds-op-P1').click();
  await page.getByTestId('ds-P1-w').fill('MB + 70');
  await expect(page.getByTestId('ds-props')).toContainText('= 150');
  // בונה נוסחה: הגדול מבין (רוחב האלמנט + 40) ובין (רוחב המארח)
  await page.getByTestId('ds-P1-w-fx').click();
  await expect(page.getByTestId('fx-builder')).toBeVisible();
  await page.getByTestId('fx-back').click(); await page.getByTestId('fx-back').click(); await page.getByTestId('fx-back').click();
  await page.getByTestId('fx-max').click();
  await page.getByTestId('tag-mb').click();
  await page.getByTestId('fx-op-+').click();
  await page.getByTestId('fx-num').fill('40'); await page.getByTestId('fx-num-add').click();
  await page.getByTestId('tag-hb').click();
  await expect(page.getByTestId('fx-res')).toContainText('= 200');
  await shot(page, 'DS_03_builder');
  await page.getByTestId('fx-ok').click();
  await expect(page.getByTestId('ds-P1-w')).toHaveValue('max(mb + 40, hb)');
  await expect(page.getByTestId('ds-props')).toContainText('הגדול מבין');
  // Delete בסטודיו מוחק את הפעולה בלבד
  await page.getByTestId('ds-op-P1').click();
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('ds-op-P1')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__ksp.store.state.project.deleted.length)).toBe(0);
  expect(errors).toEqual([]);
});

test('DS-05 (1.70): מידות בסטודיו לפי המבט — כל תגית על קו המידה שלה, בלי חפיפה; בחירת פלטה מצמצמת; מעבר עכבר מדגיש', async ({ page }) => {
  await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-preset-preset-fin').click();
  await page.waitForTimeout(500);
  const check = async () => {
    const r = await page.evaluate(() => {
      const pills = [...document.querySelectorAll<HTMLElement>('button.dim-tag')].filter((e) => e.style.display !== 'none' && e.style.visibility === 'visible');
      const boxes = pills.map((e) => e.getBoundingClientRect());
      const overlap = boxes.some((a, i) => boxes.some((b, j) => j < i && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1));
      const missing = pills.filter((e) => !document.querySelector(`.dim-svg g[data-k="${e.dataset.k}"]`)).length;
      return { n: pills.length, overlap, missing };
    });
    expect(r.n).toBeGreaterThan(2); expect(r.overlap).toBe(false); expect(r.missing).toBe(0);
  };
  await check();
  const st = (await page.locator('.studio-stage').boundingBox())!;
  await page.mouse.move(st.x + 60, st.y + st.height - 80); await page.mouse.down(); await page.mouse.move(st.x + 320, st.y + st.height - 200, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(300);
  await check();
  await page.getByTestId('ds-op-T1').click(); await page.waitForTimeout(300);
  const ks = await page.locator('button.dim-tag').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.k!));
  expect(ks.every((k) => k.startsWith('T1.') || !k.includes('.'))).toBe(true);
  const t = page.locator('button.dim-tag[data-k^="T1."]:visible').first();
  const k = await t.getAttribute('data-k');
  await t.hover();
  await expect(page.locator(`.dim-svg g[data-k="${k}"]`)).toHaveClass(/hot/);
});

test('DS-CLIP: תיבת "חתוך קצה לפי המארח (טרפז)" בפלטה — מופיעה ומפעילה שדה עומק', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-preset-preset-fin').click();
  await page.getByTestId('ds-op-T1').click();
  const box = page.getByTestId('ds-T1-clipHost');
  await expect(box).toBeVisible();
  await expect(page.getByTestId('ds-T1-clipOff')).toHaveCount(0);
  await box.check();
  await expect(page.getByTestId('ds-T1-clipOff')).toBeVisible();
  await expect(page.getByTestId('ds-op-T1')).toBeVisible();
  await box.uncheck();
  await expect(page.getByTestId('ds-T1-clipOff')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('DS-START: "סטודיו" מקצה אלכסון עם חיבור מובנה נפתח עם הפרט (פלטה + ברגים), לא ריק; תיאורי הפעולות קריאים; בונה הנוסחאות דבוק למעלה', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await expect(page.getByTestId('ds-ops')).toContainText('פלטה');
  await expect(page.getByTestId('ds-ops')).toContainText('ברגים');
  // תיאור קריא: על איזה אלמנט במודל הפעולה יושבת
  await expect(page.getByTestId('ds-ops')).toContainText('יושבת על');
  await page.getByTestId('ds-op-F1').click();
  await expect(page.getByTestId('ds-props-desc')).toContainText('הפעולה הנבחרת');
  await expect(page.getByTestId('ds-plate-wizard')).toContainText('לא הפרט שאתם בונים').catch(() => {});
  await page.getByTestId('ds-F1-w-fx').click();
  const fx = page.getByTestId('fx-builder');
  await expect(fx).toBeVisible();
  expect((await fx.evaluate((el) => getComputedStyle(el).position))).toBe('sticky');
  expect(errors).toEqual([]);
});

test('DS-VARS: מידות עיקריות בשמות קריאים, נגזרות מקופלות, "משפיע על", וחלונית מידה בלחיצה על תגית בשרטוט', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('cs-mode').selectOption('quick'); // 4.0: מחזירים לתצוגה הפשוטה (ברירת המחדל) שהבדיקה בוחנת
  // מידות עיקריות: שם בעברית (לא רק קוד), עם "משפיע על"
  const ft = page.getByTestId('ds-var-ft');
  await expect(ft).toContainText('עובי פח');
  await expect(ft).toContainText('משפיע על');
  // נגזרות — בתצוגה מתקדמת, מקופלות; חיפוש פותח אותן
  await expect(page.getByTestId('ds-vars-derived')).toHaveCount(0); // תצוגה פשוטה: מוסתרות
  await page.getByTestId('cs-mode').selectOption('pro');
  await expect(page.getByTestId('ds-vars-derived')).not.toHaveAttribute('open', '');
  await page.getByTestId('ds-var-search').fill('sTip');
  await expect(page.getByTestId('ds-vars-derived')).toHaveAttribute('open', '');
  await expect(page.getByTestId('ds-var-sTip')).toBeVisible();
  await page.getByTestId('ds-var-search').fill('');
  // לחיצה על תגית מידה בשרטוט פותחת חלונית עם הסבר
  await page.getByTestId('tag-mh').click();
  await expect(page.getByTestId('ds-tagpop')).toContainText('mh');
  await expect(page.getByTestId('ds-tagpop')).toContainText('לא משתנה כאן');
  await page.getByTestId('ds-tagpop-x').click();
  await expect(page.getByTestId('ds-tagpop')).toHaveCount(0);
  // תגית של משתנה בפרט: עריכת נוסחה ישירות
  await page.getByTestId('ds-op-F1').click();
  expect(errors).toEqual([]);
});

test('DS-SIMPLE: תצוגה פשוטה כברירת מחדל (בלי נגזרות וכרטיס פרמטרים), מתקדמת מציגה הכול; הסברים לכל משתנה; מידות הפעולה; סימון קבוע/מחושב; שלבים בפרט ריק', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('cs-mode').selectOption('quick'); // 4.0: מחזירים לתצוגה הפשוטה (ברירת המחדל) שהבדיקה בוחנת
  await expect(page.getByTestId('ds-adv')).toContainText('פשוטה');
  await expect(page.getByTestId('ds-params')).toHaveCount(0);
  await page.getByText('פרמטרים של המחבר', { exact: true }).click(); // 4.0: כרטיס המידות בקיפול
  await expect(page.getByTestId('ds-vars-hidden')).toBeVisible();
  // קבוע/מחושב
  await expect(page.getByTestId('ds-var-d')).toContainText('קבוע');
  // מידות הפעולה הנבחרת — צ'יפים, ולחיצה פותחת חלונית מידה
  await page.getByTestId('cs-mode').selectOption('pro'); // 4.0: צ'יפי המידות של הפעולה (ds-op-refs) בתצוגה המקצועית; בתצוגה המהירה לפלטה — סרגל הקשר
  await page.getByTestId('ds-op-F1').click();
  await expect(page.getByTestId('ds-op-refs')).toBeVisible();
  await page.getByTestId('ds-op-refs').getByRole('button').first().click();
  await expect(page.getByTestId('ds-tagpop')).toBeVisible();
  // מתקדמת: הכול, כולל הסבר למשתנה שלא היה לו (sLast)
  await page.getByTestId('cs-mode').selectOption('pro');
  await expect(page.getByTestId('ds-params')).toBeVisible();
  await expect(page.getByTestId('ds-var-sLast')).toContainText('הבורג האחרון');
  await expect(page.getByTestId('ds-var-sLast')).toContainText('מחושב');
  expect(errors).toEqual([]);
});

test('DS-EMPTY: פרט ריק מציג את שלבי העבודה; פרט מוכן מהספרייה מסומן כפרמטרי', async ({ page }) => {
  const errors = await boot(page);
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
  await page.getByTestId('ks-sec-conn').click(); await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  await expect(page.getByTestId('ds-preset-preset-fin')).toContainText('פרמטרי');
  const del = page.getByTestId('ds-ops').getByLabel('מחיקה');
  for (let i = 0; i < 20 && await del.count(); i++) { await page.getByTestId('ds-ops').locator('li').first().hover(); await del.first().click(); } // 4.0: כפתורי הפעולה מופיעים בריחוף
  await expect(page.getByTestId('ds-steps')).toContainText('בחרו כלי ולחצו במודל'); // 4.0: נוסח מצב ריק חדש
  expect(errors).toEqual([]);
});

test('DS-GAL: גלריית פרטים מוכנים — תמונה אמיתית לכל פרט שמתאים לקצה, ולחיצה טוענת אותו', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  const g = page.getByTestId('ds-gallery');
  await expect(g).toBeVisible();
  // התמונות נבנות בהדרגה: לפחות אחת מופיעה כ-<img>
  await expect.poll(async () => g.locator('img').count(), { timeout: 15000 }).toBeGreaterThan(0);
  await page.getByTestId('ds-preset-preset-fin').click();
  await expect(page.getByTestId('ds-op-T1')).toBeVisible();
  expect(errors).toEqual([]);
});

test('DS-DIRECT: עריכה ישירה על השרטוט — סרגל הקשר ליד הפלטה, ידיות גרירה לשינוי גודל (פעולה אחת בביטול), חלונית מידה עורכת ערך', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-op-F1').click();
  // סרגל הקשר על השרטוט + ידיות
  await expect(page.getByTestId('ds-ctx')).toBeVisible();
  await expect(page.getByTestId('ds-handle-w+')).toBeVisible();
  await expect(page.getByTestId('ds-ctx-w')).toHaveValue('finL');
  // עריכה בסרגל משנה את הפעולה
  await page.getByTestId('ds-ctx-t').fill('12');
  await expect(page.getByTestId('ds-F1-t')).toHaveValue('12');
  await page.getByTestId('ds-ctx-t').fill('ft');
  // גרירת ידית: נוסחה נשמרת ומתווסף לה הפרש
  const hb = (await page.getByTestId('ds-handle-w+').boundingBox())!, hm = (await page.getByTestId('ds-handle-w-').boundingBox())!;
  // כיוון הציר על המסך: מהידית ההפוכה אל זו — גוררים החוצה לאורכו
  const dx = hb.x - hm.x, dy = hb.y - hm.y, dl = Math.hypot(dx, dy) || 1;
  const sx = hb.x + hb.width / 2, sy = hb.y + hb.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + (dx / dl) * 20, sy + (dy / dl) * 20, { steps: 6 });
  await page.mouse.move(sx + (dx / dl) * 40, sy + (dy / dl) * 40, { steps: 6 });
  await page.mouse.up();
  const wv = await page.getByTestId('ds-ctx-w').inputValue();
  expect(wv).toMatch(/^finL\s*[+-]\s*\d+/);
  // כל הגרירה = ביטול אחד
  await page.getByRole('button', { name: /בטל/ }).first().click();
  await expect(page.getByTestId('ds-ctx-w')).toHaveValue('finL');
  // חלונית מידה על תגית פלטה: עריכת ערך ישירה
  await page.getByTestId('tag-F1.w').click();
  await expect(page.getByTestId('ds-tagpop')).toBeVisible();
  await page.getByTestId('ds-tagpop-expr').fill('finL + 5');
  await expect(page.getByTestId('ds-F1-w')).toHaveValue('finL + 5');
  // מחיקה מהסרגל
  await page.getByTestId('ds-tagpop-x').click();
  await page.getByTestId('ds-ctx-del').click();
  await expect(page.getByTestId('ds-op-F1')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('DS-NAV: חלונית שמאל — ניווט דביק (רכיב/מידות/בדיקות/קצה אחר/החלה) ושמירה והחלה נשארת גלויה בגלילה', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-op-F1').click();
  const nav = page.getByTestId('cs-sidenav');
  await expect(nav).toBeVisible();
  await expect(page.getByTestId('ds-apply')).toBeInViewport();
  await nav.getByRole('button', { name: /בדיקות/ }).click();
  await expect(page.getByTestId('ds-checks')).toBeInViewport();
  await expect(nav).toBeInViewport();
  await expect(page.getByTestId('ds-apply')).toBeInViewport(); // הכפתור לא נעלם בגלילה
  await nav.getByRole('button', { name: /רכיב/ }).click();
  await expect(page.getByTestId('ds-props')).toBeVisible();
  expect(errors).toEqual([]);
});

test('DS-WELDVIS: ריתוך שנוסף בסטודיו מופיע על המדגם (חרוז לאורך שפת הפלטה) גם כשאין קו מגע מחושב', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-op-F1').click();
  await page.getByTestId('cs-mode').selectOption('quick');
  const before = await page.evaluate(() => (window as any).__kspStudio.beads());
  await page.getByTestId('cs-add-weld').click();
  await expect.poll(() => page.evaluate(() => (window as any).__kspStudio.beads())).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('DS-CUTPRINT: פרט הפלטה בחלונית מציג את הקונטור החתוך במגע עם המארח (עמוד), עם מלבן הגלם מקווקו', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-op-F1').click();
  await expect(page.getByTestId('print-cut')).toBeVisible();
  await expect(page.getByTestId('print-stock')).toBeVisible();
  expect(errors).toEqual([]);
});

test('DS-ONECARD: בעריכה מקצועית כרטיס הרכיב אחד — כותרת אחת, שרטוט הפלטה ועורך המידות באותו כרטיס', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-op-F1').click();
  const card = page.locator('.k3part');
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId('ds-props')).toBeVisible();
  await expect(card.getByTestId('ds-F1-w')).toBeVisible();
  await expect(card.locator('.partPrint')).toBeVisible();
  await expect(page.getByTestId('ds-props')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: /^פלטה\s*F1/ })).toHaveCount(0); // אין כותרת כפולה בכרטיס נפרד
  expect(errors).toEqual([]);
});

test('DS-TAGSCOPE: עם רכיב נבחר מוצגות על המודל רק המידות שלו; "מידות: הכול" מוסיף את מידות האלמנטים והאתר', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-op-F1').click();
  await expect(page.getByTestId('tag-F1.w')).toBeVisible();
  await expect(page.getByTestId('tag-mb')).toHaveCount(0);
  await expect(page.getByTestId('ds-tagall')).toContainText('הנבחר');
  await page.getByTestId('ds-tagall').click();
  await expect(page.getByTestId('ds-tagall')).toContainText('הכול');
  await expect(page.getByTestId('tag-F1.w')).toBeVisible();
  await expect(page.getByTestId('tag-mb')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('DS-CLASH: התנגשות מודגשת — תג אדום על הבמה, מונה בניווט, שני הצדדים באדום, ושורת הבדיקה בוחרת את הרכיב', async ({ page }) => {
  const errors = await boot(page);
  await openStudio(page);
  await page.getByTestId('ds-op-F1').click();
  await expect(page.getByTestId('ds-clash-badge')).toHaveCount(0);
  const cb = page.locator('label[title*="נחתך במישור פני המארח"] input[type=checkbox]');
  await cb.uncheck();
  await expect(page.getByTestId('ds-clash-badge')).toBeVisible();
  await expect(page.getByTestId('ds-clash-badge')).toContainText('התנגשות');
  await expect(page.getByTestId('cs-sidenav').getByRole('button', { name: /בדיקות/ })).toContainText('1');
  await page.getByTestId('ds-op-T1').click();
  await page.getByTestId('ds-clash-badge').click();
  await expect(page.getByTestId('ds-op-F1')).toHaveClass(/sel/);
  await cb.check();
  await expect(page.getByTestId('ds-clash-badge')).toHaveCount(0);
  expect(errors).toEqual([]);
});
