import { expect, test, type Page } from '@playwright/test';
import { boot, shot, openNav } from './helpers';

// בדיקות קבלה ל-Connection Studio 5.0: 7 (זווית ותלויות) · 9 (בחירה ועריכה בכל מבט) · 12 (מחבר שמור במיקום אחר) · השוואת פעולות עכבר קלאסי/5.0
const L5 = async (page: Page) => { await page.addInitScript(() => { (window as unknown as { __KSP_L5?: boolean }).__KSP_L5 = true; }); };
const open = async (page: Page, id = 'KB.F2.L.L.R', pro = false) => {
  await openNav(page, 'b:knee');
  await page.getByTestId('kb-on').check();
  await page.evaluate((i) => (window as any).__ksp.store.select([i]), id);
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('ks-sec-conn').click();
  await page.getByTestId('studio-start').click();
  await expect(page.getByTestId('detail-studio')).toBeVisible();
  if (pro) await page.getByTestId('cs-mode').selectOption('pro');
};
const weldLens = (page: Page) => page.evaluate(() => ((window as any).__kspStudio.welds() as { id: string; length: number }[]).map((w) => [w.id.split('.').pop()!, Math.round(w.length * 10) / 10] as const));
/** מידה מחושבת של שדה במאפיינים (הערך אחרי "="), כי ערכי הפרטים הם ביטויים */
/** 1.152: החלונית השמאלית 6.1 — הערך המחושב על הצ'יפ (p6-chip-<שדה>); העורך היחיד: p6-edit */
const prop = (id: string) => id.replace(/^p5-/, '');
const calc = async (page: Page, id: string) => Number((await page.getByTestId('p6-chip-' + prop(id)).locator('b').innerText()).replace(/[^\d.\-]/g, ''));
/** עריכה בביטוי: מוסיפה delta למידה המחושבת, ומחכה לערך החדש */
const bump = async (page: Page, id: string, delta: number) => {
  await page.getByTestId('p6-chip-' + prop(id)).click();
  const orig = await page.getByTestId('p6-edit').inputValue(), v0 = await calc(page, id);
  await page.getByTestId('p6-edit').fill(`(${orig}) + ${delta}`); await page.getByTestId('p6-edit').press('Enter');
  await expect.poll(() => calc(page, id)).toBeCloseTo(v0 + delta, 3);
  return { v0, v1: v0 + delta };
};
const closeStudio = async (page: Page) => {
  await page.getByTestId('ds-close').click();
  await expect(page.getByTestId('detail-studio')).toHaveCount(0);
  const wz = page.getByTestId('conn-wizard');
  if (await wz.isVisible().catch(() => false)) await wz.getByLabel('סגירה').click();
};
const setAngle = (page: Page, angle: number) => page.evaluate((a) => { const k = (window as any).__ksp; k.store.exec({ label: 't', run: (p: any) => ({ ...p, building: { ...p.building, kneeBraces: { ...(p.building.kneeBraces ?? {}), enabled: true, angle: a } } }) }); }, angle);

test.describe('5.0', () => {
  test.beforeEach(async ({ page }) => L5(page));

  test('ACC-07: שינוי זווית האלמנט ובדיקת תלויות — מחבר נבנה מחדש בלי שגיאות; שינוי מידה מעדכן ריתוך תלוי בלבד', async ({ page }) => {
    const errors = await boot(page);
    page.on('dialog', (d) => d.accept());
    const seen: number[] = [];
    for (const a of [30, 60]) {
      await openNav(page, 'b:knee');
      await page.getByTestId('kb-on').check();
      await setAngle(page, a);
      await page.evaluate(() => (window as any).__ksp.store.select(['KB.F2.L.L.R']));
      await page.getByTestId('ks-sec-conn').click(); await page.getByTestId('ks-sec-conn').click();
      await page.getByTestId('studio-start').click();
      await expect(page.getByTestId('detail-studio')).toHaveAttribute('data-lay', '5');
      await page.getByTestId('tb5-library').click();
      await page.getByTestId('ds-preset-preset-plate-plate').click();
      await expect(page.getByTestId('t5-row-P1')).toBeVisible();
      await expect(page.locator('[data-testid="ds-checks"] li.error')).toHaveCount(0);
      seen.push(await page.evaluate(() => Math.round((window as any).__kspStudio.values().ang * 10) / 10));
      if (a === 60) {
        await page.getByTestId('t5-row-P1').locator('.t5-lab').click();
        await expect(page.getByTestId('t5-deps-P1')).toContainText('משמש את:');
        await expect(page.getByTestId('t5-deps-P1')).toContainText('W1');
        const before = await weldLens(page);
        await bump(page, 'p5-w', 20);
        await page.waitForTimeout(800);
        const after = await weldLens(page), d = (id: string) => after.find((x) => x[0] === id)![1] - before.find((x) => x[0] === id)![1];
        // 1.151: האורך הוא קו המגע בפועל — הרחבת הפלטה לא משנה אותו (קודם: היקף הפלטה)
        expect(Math.abs(d('W1'))).toBeLessThan(0.2);
        expect(Math.abs(d('W2'))).toBeLessThan(0.2);
      }
      await closeStudio(page);
    }
    expect(new Set(seen).size, JSON.stringify(seen)).toBe(2);
    expect(errors).toEqual([]);
  });

  test('ACC-09: בחירה ועריכה בכל אחד מארבעת המבטים (תלת־ממד + חזית + צד + מבט קצה)', async ({ page }) => {
    test.setTimeout(80_000);
    const errors = await boot(page);
    page.on('dialog', (d) => d.accept());
    await open(page);
    await page.getByTestId('tb5-library').click();
    await page.getByTestId('ds-preset-preset-plate-plate').click();
    await expect(page.getByTestId('t5-row-P2')).toBeVisible();
    await page.getByTestId('cs-quad').click();
    for (const i of [0, 1, 2]) await expect(page.getByTestId(`cs-view-${i}`)).toBeVisible();
    const selected = async () => (await page.getByTestId('p5').first().locator('h4 .mono, .p6-head .mono').innerText()).trim();
    const res: Record<string, string> = {};
    // 3D: בחירה דרך לחיצה על הפלטה במודל, עריכה במאפיינים
    // 3D: לחיצה על מרכז כל פלטה במודל (אחת עשויה להיות מוסתרת מאחורי השנייה במבט ברירת המחדל) — לפחות הגלויה נבחרת
    const hit3d: string[] = [];
    for (const [target, other] of [['P1', 'P2'], ['P2', 'P1']]) {
      await page.getByTestId(`t5-row-${other}`).locator('.t5-lab').click();
      // נקודת מסך שבה הקרן פוגעת בפלטה היעד עצמה (לא בפרופיל ולא בבורג)
      const pt = await page.evaluate((i) => {
        const S = (window as any).__kspStudio, c = S.screenOf(S.plate(i));
        for (let r = 0; r <= 160; r += 6) for (let a = 0; a < 360; a += 20) { const x = c.x + r * Math.cos((a * Math.PI) / 180), y = c.y + r * Math.sin((a * Math.PI) / 180), h = S.hitAt(x, y); if (h && h.role === 'plate' && h.op === i && (document.elementFromPoint(x, y) as HTMLElement | null)?.matches?.('canvas[data-testid="ds-canvas"]')) return { x, y }; }
        return null;
      }, target);
      if (!pt) continue; // הפלטה מוסתרת לגמרי במבט הנוכחי
      await page.mouse.click(pt.x, pt.y);
      if ((await selected().catch(() => '?')) === target) hit3d.push(target);
    }
    res['3D בחירה'] = hit3d.join(',') || 'אין';
    // מבטים 2D: בחירה בלחיצה על הפלטה בשרטוט
    for (const i of [0, 1, 2]) {
      await page.getByTestId('t5-row-P1').locator('.t5-lab').click();
      const view = page.getByTestId(`cs-view-${i}`);
      const shape = view.locator('g.sv-plate').filter({ has: page.locator('title', { hasText: 'P2' }) }).first();
      if (await shape.count()) { await shape.locator('path').last().click({ force: true }); res[`מבט ${i} בחירה`] = await selected().catch(() => '?'); } else res[`מבט ${i} בחירה`] = 'אין צורה';
    }
    // עריכה: 3D (מאפיינים) ומבט קצה (מידה בשרטוט)
    await page.getByTestId('t5-row-P1').locator('.t5-lab').click();
    const e3 = await bump(page, 'p5-w', 10);
    res['3D עריכה'] = 'עבר';
    await page.getByTestId('cs-size-w').click();
    const inp = page.getByTestId('cs-view-2').locator('input[name=size]');
    await inp.fill(String(e3.v1 + 15)); await inp.press('Enter');
    await expect.poll(() => calc(page, 'p5-w')).toBeCloseTo(e3.v1 + 15, 3);
    res['מבט קצה עריכה'] = 'עבר';
    await shot(page, 'ACC09_four_views');
    test.info().annotations.push({ type: 'ACC-09', description: JSON.stringify(res) });
    expect(hit3d.length, JSON.stringify(res)).toBeGreaterThan(0);
    for (const k of ['מבט 0 בחירה', 'מבט 1 בחירה', 'מבט 2 בחירה']) expect(res[k], JSON.stringify(res)).toBe('P2');
    expect(errors).toEqual([]);
  });

  test('ACC-12: מחבר שמור מופעל במיקום אחר — ערכי העריכה נשמרים, אין שגיאות, המקור לא משתנה', async ({ page }) => {
    const errors = await boot(page);
    page.on('dialog', (d) => d.accept());
    await open(page, 'KB.F2.L.L.R');
    await page.getByTestId('tb5-library').click();
    await page.getByTestId('ds-preset-preset-plate-plate').click();
    await page.getByTestId('t5-row-P1').locator('.t5-lab').click();
    const { v1: w1 } = await bump(page, 'p5-w', 14);
    await page.getByTestId('tb5-library').click();
    await page.getByTestId('lib5-save').click();
    await expect(page.locator('[data-testid^="lib5-my-"]')).toHaveCount(1);
    const savedId = (await page.locator('[data-testid^="lib5-my-"]').first().getAttribute('data-testid'))!.slice(8);
    await page.getByTestId('lib5-close').click();
    await closeStudio(page);
    // מיקום אחר: אלכסון וקצה אחרים
    const other = await page.evaluate(() => { const m = [...(window as any).__ksp.store.state.derived.byId.keys()].filter((k: string) => k.startsWith('KB.') && k !== 'KB.F2.L.L.R'); return m[0] as string; });
    expect(other).toBeTruthy();
    await open(page, other);
    await page.getByTestId('tb5-library').click();
    await page.getByTestId(`lib5-my-${savedId}`).click();
    await expect(page.getByTestId('t5-row-P1')).toBeVisible();
    await page.getByTestId('t5-row-P1').locator('.t5-lab').click();
    expect(await calc(page, 'p5-w')).toBeCloseTo(w1, 3); // הערך שנשמר, לא ברירת המחדל
    await expect(page.locator('[data-testid="ds-checks"] li.error')).toHaveCount(0);
    await page.getByTestId('ds-scope').selectOption('one');
    await page.getByTestId('ds-apply').click();
    await page.getByTestId('cs-review').waitFor();
    if (await page.getByTestId('cs-ack').count()) await page.getByTestId('cs-ack').check();
    await page.getByTestId('cs-commit').click();
    const st = await page.evaluate(([sid, o]) => {
      const s = (window as any).__ksp.store.state, a = s.project.detailAssign ?? {};
      const mine = Object.entries(a).filter(([, v]) => v === sid).map(([k]) => k);
      const pl = s.derived.members.filter((m: any) => m.kind === 'plate' && /\.CD\./.test(m.id) && m.id.endsWith('.P1')).map((m: any) => m.id);
      return { mine, pl, other: o, errors: s.derived.issues.filter((i: any) => i.severity === 'error' && i.code !== 'CLASH').length };
    }, [savedId, other] as const);
    expect(st.mine.length, JSON.stringify(st)).toBe(1);
    expect(st.mine[0]!.startsWith(other)).toBe(true);
    expect(st.pl.length).toBeGreaterThan(0);
    expect(st.errors).toBe(0);
    expect(errors).toEqual([]);
  });
});

test.describe('השוואת פעולות עכבר — קלאסי מול 5.0 (אותה משימה, מונה pointerdown אמיתי; ההכנה לא נספרת)', () => {
  const counter = (page: Page) => page.evaluate(() => { (window as any).__pd = 0; document.addEventListener('pointerdown', () => { (window as any).__pd++; }, true); });
  const n = (page: Page) => page.evaluate(() => (window as any).__pd as number);
  const reset = (page: Page) => page.evaluate(() => { (window as any).__pd = 0; });
  const site = (page: Page) => page.evaluate(() => { const S = (window as any).__kspStudio; return S.screenOf(S.site()); });
  const plateAt = (page: Page, id: string) => page.evaluate((i) => { const S = (window as any).__kspStudio; return S.screenOf(S.plate(i)); }, id);
  const out: Record<string, { classic?: number; v5?: number }> = {};

  test('קלאסי', async ({ page }) => {
    const errors = await boot(page);
    await open(page, 'KB.F2.L.L.R', true);
    page.on('dialog', (d) => d.accept());
    await page.getByTestId('cs-new').click();
    await counter(page);
    // משימה 1: פלטה על האלמנט
    await reset(page);
    await page.getByTestId('ds-tool-plate:rect').click();
    const s = await site(page); await page.mouse.click(s.x, s.y);
    await expect.poll(() => page.getByTestId('ds-ops').innerText()).toContain('פלטה');
    out['הנחת פלטה'] = { classic: await n(page) };
    // משימה 2: ריתוך לפלטה
    await reset(page);
    await page.getByTestId('ds-tool-weld').click();
    const p2 = await plateAt(page, 'P1'); await page.mouse.click(p2.x, p2.y);
    await expect.poll(() => page.getByTestId('ds-ops').innerText()).toContain('ריתוך');
    out['ריתוך לפלטה'] = { classic: await n(page) };
    // משימה 3: ברגים על הפלטה
    await reset(page);
    await page.getByTestId('ds-tool-bolts').click();
    const p = await plateAt(page, 'P1'); await page.mouse.click(p.x, p.y);
    await expect.poll(() => page.getByTestId('ds-ops').innerText()).toContain('ברגים');
    out['ברגים על פלטה'] = { classic: await n(page) };
    test.info().annotations.push({ type: 'classic', description: JSON.stringify(out) });
    expect(errors).toEqual([]);
    expect(Object.values(out).every((v) => (v.classic ?? 0) > 0)).toBe(true);
    console.log('CLASSIC ' + JSON.stringify(out));
  });

  test('5.0', async ({ page }) => {
    await L5(page).catch(() => undefined);
    const errors = await boot(page);
    await open(page, 'KB.F2.L.L.R');
    page.on('dialog', (d) => d.accept());
    await page.getByTestId('cs-new').click();
    await counter(page);
    await reset(page);
    await page.getByTestId('tb5-plates').click(); await page.getByTestId('tb5-it-plate:rect').click();
    const s = await site(page); await page.mouse.click(s.x, s.y);
    await expect(page.locator('[data-testid^="t5-row-"]').first()).toBeVisible();
    const id = (await page.locator('[data-testid^="t5-row-"]').first().getAttribute('data-testid'))!.slice(7);
    out['הנחת פלטה'] = { v5: await n(page) };
    await reset(page);
    await page.getByTestId('tb5-weld').click(); await page.getByTestId('tb5-it-weld').click();
    const p2 = await plateAt(page, id); await page.mouse.click(p2.x, p2.y);
    await expect.poll(() => page.locator('[data-testid^="t5-row-"]').allInnerTexts().then((a) => a.join('|'))).toContain('ריתוך');
    out['ריתוך לפלטה'] = { v5: await n(page) };
    await reset(page);
    await page.getByTestId('tb5-bolts').click(); await page.getByTestId('tb5-it-bolts').click();
    const p = await plateAt(page, id); await page.mouse.click(p.x, p.y);
    await expect.poll(() => page.locator('[data-testid^="t5-row-"]').count()).toBeGreaterThan(1);
    out['ברגים על פלטה'] = { v5: await n(page) };
    // משימה 4 (5.0 בלבד): בחירת פאה ← פעולה ← אישור
    await reset(page);
    await page.getByTestId('tb5-pm-face').click();
    const hit = await page.evaluate(() => { const S = (window as any).__kspStudio, c = S.screenOf(S.site()); for (let r = 0; r <= 240; r += 12) for (let a = 0; a < 360; a += 30) { const x = c.x + r * Math.cos((a * Math.PI) / 180), y = c.y + r * Math.sin((a * Math.PI) / 180), h = S.pick5At(x, y); if (h && h.id.includes('|skin:') && (document.elementFromPoint(x, y) as HTMLElement | null)?.matches?.('canvas[data-testid="ds-canvas"]')) return { x, y }; } return null; });
    expect(hit).not.toBeNull();
    await page.mouse.click(hit!.x, hit!.y);
    await page.getByTestId('pk5-act-plate').click(); await page.getByTestId('pk5-ok').click();
    out['פלטה על פאת פרופיל (בחירת פאה)'] = { v5: await n(page) };
    console.log('V5 ' + JSON.stringify(out));
    test.info().annotations.push({ type: 'v5', description: JSON.stringify(out) });
    expect(errors).toEqual([]);
  });
});
