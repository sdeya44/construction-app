import { expect, test } from '@playwright/test';
import { boot, selection, setView, shot, pickProfile, openNav, openGroup } from './helpers';

/** חוויה ה׳: סרגל הקשרי, כרטיס פרט חיבור, בחירה מרובה עם "משתנה", תפריט מעגלי, לוח פקודות. */
test('UX-01: סרגל הקשרי וכרטיס חיבור לאלמנט בודד; פתיחת עורך מהכרטיס', async ({ page }) => {
  const errors = await boot(page);
  await page.evaluate(() => (window as any).__ksp.store.select(['F3.RAF.L']));
  await expect(page.getByTestId('ctxbar')).toBeVisible();
  await expect(page.getByTestId('prop-profile')).toHaveValue('IPE300');
  await page.getByTestId('conncard-tag').click();
  await expect(page.getByTestId('conncard')).toBeVisible();
  await expect(page.getByTestId('cc-title')).toContainText('שתי פלטות');
  await shot(page, 'UX-01_single');
  // שינוי חתך מפאנל המאפיינים (מקום אחד לכל ההגדרות)
  await pickProfile(page, 'prop-profile', 'IPE330');
  // היקף "האלמנט הזה" נבחר מראש — השינוי חל רק עליו
  expect(await page.evaluate(() => (window as any).__ksp.store.state.derived.byId.get('F3.RAF.L').profile)).toBe('IPE330');
  // IPE330 (אגף 160) עם M18 ומרווח 200 — חלון בדיקת פלטת ראש העמוד נפתח
  await page.getByTestId('eave-keep').click();
  await page.getByTestId('btn-undo').click();
  // מעבר בין החיבורים בכרטיס ופתיחה בעורך
  await page.getByTestId('cc-next').click();
  await expect(page.getByTestId('cc-title')).toContainText('רכס');
  await page.getByTestId('cc-open').click();
  await expect(page.getByTestId('conn-id')).toHaveText('C.RIDGE.F3');
  await expect(page.getByTestId('conncard')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('UX-02: בחירה מרובה — "משתנה" אינו משנה דבר; ערך חדש חל על כולם בפקודה אחת', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const s = (window as any).__ksp.store;
    s.exec({ label: 't', run: (p: any) => ({ ...structuredClone(p), memberOverrides: { 'F1.RAF.L': { material: 'S355' } } }) });
    s.select(['F1.RAF.L', 'F2.RAF.L', 'F3.RAF.L']);
  });
  await expect(page.getByTestId('ctx-count')).toHaveText('3 נבחרו');
  await expect(page.getByTestId('multi-material')).toHaveValue('');
  await expect(page.getByTestId('multi-material')).toHaveClass(/varies/);
  // חתך משותף — שינוי חל על שלושתם; ביטול אחד מחזיר
  await page.getByTestId('multi-profile').fill('IPE360'); await page.getByTestId('multi-profile').press('Enter');
  // קורה רחבה יותר ⇒ אום מתנגש באגף — חלון בדיקת הפלטה קופץ
  await expect(page.getByTestId('eave-check')).toBeVisible();
  await page.getByTestId('eave-keep').click();
  const prof = () => page.evaluate(() => ['F1.RAF.L', 'F2.RAF.L', 'F3.RAF.L'].map((id) => (window as any).__ksp.store.state.derived.byId.get(id).profile));
  expect(await prof()).toEqual(['IPE360', 'IPE360', 'IPE360']);
  const mats = await page.evaluate(() => ['F1.RAF.L', 'F2.RAF.L'].map((id) => (window as any).__ksp.store.state.derived.byId.get(id).material));
  expect(mats).toEqual(['S355', 'S235']); // החומר ה"משתנה" לא נדרס
  await page.keyboard.press('Control+z');
  expect(await prof()).toEqual(['IPE300', 'IPE300', 'IPE300']);
  // בחר דומים
  await page.getByTestId('ctx-similar').click();
  expect((await selection(page)).length).toBe(12);
  await shot(page, 'UX-02_multi');
});

test('UX-03: תפריט מעגלי בלחיצה ימנית ולוח פקודות Ctrl+K', async ({ page }) => {
  await boot(page);
  await setView(page, 'front');
  const c = await page.evaluate(() => (window as any).__ksp.viewport.screenOf({ x: 0, y: 0, z: 3000 }, 0));
  await page.mouse.click(c.x, c.y, { button: 'right' });
  await expect(page.getByTestId('marking-menu')).toBeVisible();
  expect(await selection(page)).toEqual(['F1.COL.L']);
  await shot(page, 'UX-03_marking_menu');
  await page.getByTestId('mm-isolate').click();
  expect(await page.evaluate(() => (window as any).__ksp.store.state.isolated)).toEqual(['F1.COL.L']);
  await expect(page.getByTestId('marking-menu')).toHaveCount(0);
  // לוח פקודות: פקודה
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('cmdk')).toBeVisible();
  await page.getByTestId('cmdk-input').fill('הצג הכל');
  await expect(page.getByTestId('cmdk')).toContainText('הצג הכל');
  await page.waitForTimeout(150); // הרשימה מתעדכנת אחרי ההקלדה
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).__ksp.store.state.isolated)).toBeNull();
  // לוח פקודות: חיפוש אלמנט
  await page.keyboard.press('Control+k');
  await page.getByTestId('cmdk-input').fill('PL.R.04');
  await page.getByTestId('cmdk-el-PL.R.04').click();
  expect(await selection(page)).toEqual(['PL.R.04']);
  // ניווט למצב
  await page.getByTestId('cmdk-open').click();
  await page.getByTestId('cmdk-input').fill('ייצור');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('prod-tab-1')).toBeVisible();
});

test('UX-04: לשונית חיבורים — חיבורי המשך ופחי קושרות ברשימה; פתיחה בעורך', async ({ page }) => {
  await boot(page);
  // 1.61: חלון "רשימות" ← חיבורים (במקום לשונית החיבורים בריבון)
  await page.getByTestId('sr-tool-lists').click();
  await page.getByTestId('lists-tab-conn').click();
  await expect(page.getByTestId('lists-ctype-brace-end')).toContainText('32');
  await expect(page.getByTestId('lists-ctype-brace-cross')).toContainText('8');
  await page.getByTestId('lists-ctype-brace-cross').click();
  await page.getByTestId('ctable-brace-cross').locator('tr[title="C.BR.R1.L.X"]').click();
  await expect(page.getByTestId('conn-id')).toHaveText('C.BR.R1.L.X');
  await shot(page, 'UX-04_brace_cross');
});

test('UX-05: עץ תפריטים — בחירת צומת מציגה טבלה; שורה בוחרת אלמנט / פותחת חיבור', async ({ page }) => {
  await boot(page);
  await openGroup(page, 'tab-tree');
  await openNav(page, 'k:column');
  await expect(page.getByTestId('table-column')).toContainText('F1.COL.L');
  await page.getByTestId('table-column').getByText('F3.COL.R', { exact: true }).click();
  expect(await selection(page)).toEqual(['F3.COL.R']);
  await openGroup(page, 'tab-conns');
  await openNav(page, 'c:eave');
  // כרטיס קבוצה (1.34): כל 12 החיבורים זהים — כרטיס אחד; ברשימה המלאה — שמות "מסגרת · ציר"
  await expect(page.getByTestId('cvariants-eave').locator('.conn-var')).toHaveCount(1);
  await expect(page.getByTestId('ctable-eave')).toContainText('מסגרת 2 · ציר א');
  await page.getByTestId('ctable-eave').locator('tr[title="C.EAVE.F2.L"]').click();
  await expect(page.getByTestId('conn-id')).toHaveText('C.EAVE.F2.L');
  await expect(page.getByTestId('cp-split')).toHaveValue('1');
  await openNav(page, 's:geometry');
  await page.getByTestId('ks-sec-loc').click(); // 1.62: המסגרות לאורך המבנה — מיקום במבנה
  await expect(page.getByTestId('frames-table')).toBeVisible(); // אורך ומסגרות — חלק מהגיאומטריה
  await expect(page.getByTestId('columnProfile')).toHaveCount(0); // צומת משני מציג רק את החלק שלו
  await page.getByTestId('bld-length').fill('36'); await page.getByTestId('bld-length').press('Enter');
  expect(await page.evaluate(() => { const f = (window as any).__ksp.store.state.project.building.frames; return f[f.length - 1].y - f[0].y; })).toBe(36000);
  await shot(page, 'UX-05_tree');
});

test('UX-06: שינוי פרופיל עמוד/קורה — חלון בדיקת פלטת ראש עמוד עם התנגשות והצעה; החלה מתקנת', async ({ page }) => {
  await boot(page);
  await openGroup(page, 'tab-structure');
  await page.getByTestId('columnProfile').fill('HEA300'); await page.getByTestId('columnProfile').press('Enter');
  await expect(page.getByTestId('eave-check')).toBeVisible();
  await expect(page.getByTestId('eave-cur')).toContainText('התנגשות');
  await expect(page.getByTestId('eave-sug')).toContainText('תקין');
  await shot(page, 'UX-06_eave_check');
  await page.getByTestId('eave-apply-default').click();
  await expect(page.getByTestId('eave-check')).toHaveCount(0);
  const n = await page.evaluate(() => (window as any).__ksp.store.state.derived.issues.filter((i: any) => i.code === 'EAVE_FIT').length);
  expect(n).toBe(0);
});

test('SEC-01: חתך מודולרי — תבנית גג מדורג, הוספת ציר, אלכסונים; שגיאה כשמישור עובר דרך עמוד גבוה', async ({ page }) => {
  await boot(page);
  page.on('dialog', (d) => d.accept());
  await openNav(page, 's:geometry');
  await page.getByTestId('tpl-toggle').click();
  await page.getByTestId('tpl-stepped').click();
  const n = () => page.evaluate(() => { const d = (window as any).__ksp.store.state.derived; return { cols: d.members.filter((m: any) => m.kind === 'column').length, side: d.connections.filter((c: any) => c.type === 'rafter-side').length, err: d.issues.filter((i: any) => i.severity === 'error').length, knee: d.connections.filter((c: any) => c.type === 'knee').length }; });
  expect(await n()).toEqual({ cols: 18, side: 6, err: 0, knee: 24 }); // תבנית מדליקה אלכסוני עמוד-קורה
  await page.getByTestId('ks-sec-geo').click(); await page.locator('[data-testid="fs-adv"] > summary').click(); // 1.62: מישורי גג — מתקדם בגיאומטריה
  await page.getByTestId('goto-knee').click(); // מעבר לחיזוקים וקשיחות ← אלכסוני עמוד-קורה
  await expect(page.getByTestId('knee-studio')).toBeVisible(); // 1.56: חלון האלכסונים
  await page.getByTestId('kb-on').uncheck();
  expect((await n()).knee).toBe(0);
  await page.getByTestId('kb-on').check();
  expect((await n()).knee).toBe(24);
  await openNav(page, 's:geometry');
  // 1.62: "+ ציר" בחתך המסגרת — ציר חדש במפתח זהה, מישור הגג הקיצוני מוארך אליו (אין שגיאת טופולוגיה)
  const nl = () => page.evaluate(() => (window as any).__ksp.store.state.project.building.section.lines.length);
  const l0 = await nl();
  await page.getByTestId('fs-add-axis').click();
  expect(await nl()).toBe(l0 + 1);
  expect((await n()).err).toBe(0);
  await page.getByTestId('btn-undo').click();
  expect(await nl()).toBe(l0);
  await setView(page, 'front');
  await shot(page, 'SEC-01_stepped');
});

test('BR-02: סבכה אופקית RHS וחיזוק רכס בשתי השיטות דרך הממשק', async ({ page }) => {
  await boot(page);
  await openGroup(page, 'tab-brace');
  await page.getByTestId('br-roof-ed-tab-sec').click();
  await page.getByTestId('br-roof-type-rhs').click(); // 1.51: אריחים
  const q = () => page.evaluate(() => { const d = (window as any).__ksp.store.state.derived; return { hb: d.members.filter((m: any) => m.id.startsWith('HB.') && m.kind === 'brace').length, x: d.members.filter((m: any) => m.id.startsWith('BR.R')).length, tie: d.connections.filter((c: any) => c.type === 'ridge-tie').length, st: d.members.filter((m: any) => /C\.RIDGE\..*\.ST/.test(m.id)).length, clash: d.issues.filter((i: any) => i.code === 'CLASH').length }; });
  expect(await q()).toMatchObject({ hb: 12, x: 0, clash: 0 });
  await page.getByTestId('ridge-reinf').selectOption('plate');
  expect(await q()).toMatchObject({ st: 12, clash: 0 });
  await page.getByTestId('ridge-reinf').selectOption('tie');
  expect(await q()).toMatchObject({ st: 0, tie: 6, clash: 0 });
});

test('VIS-01: שכבות תצוגה — הסתרת תומכים מוסיפה חיווי; "הצג הכל" מחזיר; הכל מוצג כברירת מחדל', async ({ page }) => {
  await boot(page);
  const shown = () => page.evaluate(() => { const vp = (window as any).__ksp.viewport; return vp.model.ids.length; });
  const all = await shown();
  const total = await page.evaluate(() => (window as any).__ksp.store.state.derived.members.length);
  expect(all).toBe(total); // כל האלמנטים מוצגים, כולל תומכים, פלטות וברגים
  await expect(page.getByTestId('layers-flag')).toHaveCount(0);
  await page.getByTestId('layers-btn').click();
  await page.getByTestId('layer-cleat').uncheck();
  expect(await shown()).toBe(total - 84);
  await page.getByTestId('layers-btn').click();
  await expect(page.getByTestId('layers-flag')).toContainText('תומכי פטות');
  await page.getByTestId('layers-flag').getByText('הצג הכל').click();
  expect(await shown()).toBe(total);
  await expect(page.getByTestId('layers-flag')).toHaveCount(0);
});

test('PURL-FIX: מרחק ראשון 0 — תיקון אוטומטי, הצעה בלחיצה; שינוי ערכים אינו נחסם', async ({ page }) => {
  await boot(page);
  await openNav(page, 'r:left');
  await page.getByTestId('sch-left-s0').first().dispatchEvent('click');
  await page.getByTestId('sch-left-s0-inp').fill('0'); await page.getByTestId('sch-left-s0-inp').press('Enter');
  const issues = () => page.evaluate(() => (window as any).__ksp.store.state.derived.issues.map((i: any) => i.code));
  expect(await issues()).toContain('PURLIN_FIRST_AUTO');
  expect(await issues()).not.toContain('PURLIN_RIDGE');
  const cleats = await page.evaluate(() => (window as any).__ksp.store.state.derived.members.filter((m: any) => m.kind === 'cleat').length);
  expect(cleats).toBeGreaterThan(80); // המודל לא נפגע — כל התומכים נבנים
  await page.getByTestId('side-fix-PURLIN_FIRST_AUTO').click();
  expect(await issues()).not.toContain('PURLIN_FIRST_AUTO');
  expect(await page.evaluate(() => (window as any).__ksp.store.state.project.building.purlins.left.first)).toBe(95);
});

test('UX-MM: כל 9 הפעולות בתפריט המעגלי, כולל "מחק" — בתוך המסך, בלי חפיפה, ומחיקה עם הודעת שחזור', async ({ page }) => {
  await boot(page);
  await setView(page, 'front');
  const c = await page.evaluate(() => (window as any).__ksp.viewport.screenOf({ x: 0, y: 0, z: 3000 }, 0));
  await page.mouse.click(c.x, c.y, { button: 'right' });
  const items = page.locator('.mm-item');
  await expect(items).toHaveCount(9);
  const vp = page.viewportSize()!;
  const bx = await items.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  for (const [i, a] of bx.entries()) {
    expect(a.l >= 0 && a.t >= 0 && a.r <= vp.width && a.b <= vp.height).toBe(true);
    for (const b of bx.slice(i + 1)) expect(a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1).toBe(false);
  }
  await shot(page, 'UX-MM_delete');
  const has = () => page.evaluate(() => (window as any).__ksp.store.state.derived.members.some((m: any) => m.id === 'F1.COL.L'));
  expect(await has()).toBe(true);
  await page.getByTestId('mm-delete').click();
  await expect.poll(has).toBe(false);
  await expect(page.getByText('לשחזור: Ctrl+Z').first()).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect.poll(has).toBe(true);
});
