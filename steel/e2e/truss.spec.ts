import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { boot, shot, openNav } from './helpers';
import { hasTool } from '../tests/tools';

test('TR-01: מסבכי גג — הפעלה, עריכת שדה וצומת בלחיצה, גובה בלחיצה, ללא שגיאות', async ({ page }) => {
  await boot(page);
  await openNav(page, 'b:truss');
  await page.getByTestId('rt-on').check();
  await page.getByTestId('ks-sec-geo').click(); // 1.58: אשף המסבך — בגיאומטריה
  const st = () => page.evaluate(() => { const d = (window as any).__ksp.store.state.derived; return { err: d.issues.filter((i: any) => i.severity === 'error').map((i: any) => i.message), webs: d.members.filter((m: any) => m.id.startsWith('TR.')).length }; });
  let s = await st();
  expect(s.err).toEqual([]);
  expect(s.webs).toBeGreaterThan(30);
  await page.getByTestId('tw-roof-cell-1').click();
  await page.getByTestId('tw-roof-node-2').click();
  await page.getByTestId('tw-roof-sch').getByTestId('tw-roof-depth').click();
  await page.getByTestId('tw-roof-depth-inp').fill('1300'); await page.getByTestId('tw-roof-depth-inp').press('Enter');
  const spec = await page.evaluate(() => (window as any).__ksp.store.state.project.building.roofTruss.spec);
  expect(spec.depth).toBe(1300);
  expect(spec.pattern).toBe('custom');
  s = await st();
  expect(s.err).toEqual([]);
  await shot(page, 'TR_01_roof');
  // לחיצה על מוט מסבך בתלת-ממד — האשף בפאנל המאפיינים
  await page.evaluate(() => { const k = (window as any).__ksp; k.store.select([k.store.state.derived.members.find((m: any) => m.id.startsWith('TR.')).id]); });
  await page.getByTestId('pscope-asm').click();
  await page.getByTestId('ks-sec-geo').click(); // 1.64: צורה ומידות — גיאומטריה
  await expect(page.getByTestId('psec-shape')).toContainText('מסבך גג');
  await expect(page.getByTestId('props-single').getByTestId('tw-roof-pv-diag')).toBeVisible();
});

test('TR-02: מסבך נושא בדילול עמודים — מעבר "מסבך", חיבור המשך ידני, ללא שגיאות', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).__ksp.store.select(['F2.COL.L', 'F3.COL.L', 'F4.COL.L']));
  await page.getByTestId('ctx-omit').click();
  await page.getByTestId('omit-apply').click();
  await openNav(page, 'b:tb');
  await page.getByTestId('tb-grp-0-edit').click();
  await page.getByTestId('ks-sec-geo').click(); // 1.63: הקורה — גיאומטריה
  const id = await page.evaluate(() => (window as any).__ksp.store.state.project.building.transfers[0].id);
  await page.getByTestId(`tb-kind-truss-${id}`).click();
  await expect(page.getByTestId(`tw-${id}`)).toBeVisible();
  const err = () => page.evaluate(() => (window as any).__ksp.store.state.derived.issues.filter((i: any) => i.severity === 'error').map((i: any) => i.message));
  expect(await err()).toEqual([]);
  await page.getByTestId(`tw-${id}-splice`).selectOption('manual');
  await page.getByTestId(`tw-${id}-spl-3`).click();
  expect(await err()).toEqual([]);
  expect(await page.evaluate(() => (window as any).__ksp.store.state.derived.connections.filter((c: any) => c.id.startsWith('C.RS.TB')).length)).toBe(2);
  await shot(page, 'TR_02_tb');
});

test('TR-03: מסבך נושא — חגורות RHS ושינוי אורך שדה בלחיצה על המידה, צמתים על המסגרות', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).__ksp.store.select(['F2.COL.L', 'F3.COL.L', 'F4.COL.L']));
  await page.getByTestId('ctx-omit').click();
  await page.getByTestId('omit-apply').click();
  await openNav(page, 'b:tb');
  await page.getByTestId('tb-grp-0-edit').click();
  await page.getByTestId('ks-sec-geo').click(); // 1.63: הקורה — גיאומטריה
  const id = await page.evaluate(() => (window as any).__ksp.store.state.project.building.transfers[0].id);
  await page.getByTestId(`tb-kind-truss-${id}`).click();
  const st = () => page.evaluate(() => {
    const d = (window as any).__ksp.store.state.derived, t = (window as any).__ksp.store.state.project.building.transfers[0];
    return { err: d.issues.filter((i: any) => i.severity === 'error').map((i: any) => i.message), spec: t.truss, sp: d.members.some((m: any) => /^C\.TBS\..*\.SP$/.test(m.id)) };
  });
  // חגורות RHS
  for (const g of ['top', 'bottom']) {
    await page.getByTestId(`tw-${id}-p-${g}`).fill('RHS200x100x8'); await page.getByTestId(`tw-${id}-p-${g}`).press('Enter');
    await page.waitForTimeout(200);
  }
  let s = await st();
  expect(s.spec.profiles.top).toMatch(/^RHS/);
  expect(s.spec.profiles.bottom).toMatch(/^RHS/);
  expect(s.err).toEqual([]);
  expect(s.sp).toBe(true);
  // אורך שדה 0 → 1500: השאר מתאימים, סכום = מפתח
  await page.getByTestId(`tw-${id}-sch`).getByTestId(`tw-${id}-pl-0`).click();
  await page.getByTestId(`tw-${id}-pl-0-inp`).fill('1500'); await page.getByTestId(`tw-${id}-pl-0-inp`).press('Enter');
  s = await st();
  expect(s.spec.panelLens[0]).toBe(1500);
  expect(s.err).toEqual([]);
  await shot(page, 'TR_03_rhs_panels');
  await page.getByTestId(`tw-${id}-onframes`).click();
  s = await st();
  expect(s.err).toEqual([]);
  expect(await page.evaluate(() => (window as any).__ksp.store.state.derived.issues.some((i: any) => i.message.includes('אינה על צומת')))).toBe(false);
  await page.getByTestId(`tw-${id}-eq`).click();
  s = await st();
  expect(s.spec.panelLens).toBeUndefined();
});

test('TR-04: מסבך נושא — שדות קבועים (שדה שנקבע נשמר, השאר מתחלקים שווה) ומסבך בין העמודים', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).__ksp.store.select(['F2.COL.L', 'F3.COL.L']));
  await page.getByTestId('ctx-omit').click();
  await page.getByTestId('omit-apply').click();
  await openNav(page, 'b:tb');
  await page.getByTestId('tb-grp-0-edit').click();
  await page.getByTestId('ks-sec-geo').click(); // 1.63: הקורה — גיאומטריה
  const id = await page.evaluate(() => (window as any).__ksp.store.state.project.building.transfers[0].id);
  await page.getByTestId(`tb-kind-truss-${id}`).click();
  const st = () => page.evaluate(() => {
    const k = (window as any).__ksp.store.state;
    return { spec: k.project.building.transfers[0].truss, err: k.derived.issues.filter((i: any) => i.severity === 'error').map((i: any) => i.message), d: k.derived };
  });
  // ביטול סימטריה, קביעת שדה 0 ושדה 2
  await page.getByTestId(`tw-${id}-sym`).click();
  const setPl = async (i: number, v: string) => {
    await page.getByTestId(`tw-${id}-sch`).getByTestId(`tw-${id}-pl-${i}`).click();
    await page.getByTestId(`tw-${id}-pl-${i}-inp`).fill(v); await page.getByTestId(`tw-${id}-pl-${i}-inp`).press('Enter');
  };
  await setPl(0, '1500');
  await setPl(2, '3500');
  let s = await st();
  expect(s.spec.panelLens[0]).toBe(1500);
  expect(s.spec.panelLens[2]).toBe(3500);
  const free = s.spec.panelLens.filter((_: number, j: number) => j !== 0 && j !== 2);
  expect(Math.max(...free) - Math.min(...free)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId(`tw-${id}-lock-0`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId(`tw-${id}-lock-1`)).toHaveAttribute('aria-pressed', 'false');
  // שינוי חוזר של שדה 0 — שדה 2 לא זז
  await setPl(0, '2000');
  s = await st();
  expect(s.spec.panelLens[2]).toBe(3500);
  // שחרור שדה 2
  await page.getByTestId(`tw-${id}-lock-2`).click();
  await expect(page.getByTestId(`tw-${id}-lock-2`)).toHaveAttribute('aria-pressed', 'false');
  // מסבך בין העמודים: העמודים התומכים לא מתקצרים
  const colTop = () => page.evaluate(() => (window as any).__ksp.store.state.derived.byId.get('F1.COL.L').end.z);
  const zShort = await colTop();
  await page.getByTestId(`tb-fit-between-${id}`).click();
  s = await st();
  expect(s.err).toEqual([]);
  expect(await colTop()).toBeGreaterThan(zShort + 500);
  expect(await page.evaluate(() => (window as any).__ksp.store.state.derived.issues.filter((i: any) => i.code === 'CLASH').length)).toBe(0);
  await shot(page, 'TR_04_between');
});

test('CHEEK-E1: מסבך גג — לחיות צומת מהאשף: הפעלה מוסיפה פלטות, שינוי עובי, כיבוי מחזיר, ללא שגיאות', async ({ page }) => {
  await boot(page);
  await openNav(page, 'b:truss');
  await page.getByTestId('rt-on').check();
  await page.getByTestId('ks-sec-geo').click();
  const st = () => page.evaluate(() => { const d = (window as any).__ksp.store.state.derived; return { err: d.issues.filter((i: any) => i.severity === 'error').map((i: any) => i.message), cheeks: d.members.filter((m: any) => /^TR\..*\.G\d+[TB][12]$/.test(m.id)).length, prof: d.members.find((m: any) => /^TR\..*\.G\d+[TB][12]$/.test(m.id))?.profile }; });
  expect((await st()).cheeks).toBe(0);
  await page.getByTestId('tw-roof-cheeks-on').check();
  let s = await st();
  expect(s.cheeks).toBeGreaterThan(10); expect(s.err).toEqual([]); expect(s.prof).toBe('PL100x8');
  await page.getByTestId('tw-roof-cheek-t').fill('10'); await page.getByTestId('tw-roof-cheek-t').press('Enter');
  s = await st();
  expect(s.prof).toBe('PL100x10'); expect(s.err).toEqual([]);
  // ערך שאינו חוקי (שלילי) — מוגבל למינימום והשדה מציג את הערך שנשמר
  await page.getByTestId('tw-roof-cheek-t').fill('-3'); await page.getByTestId('tw-roof-cheek-t').press('Enter');
  await expect(page.getByTestId('tw-roof-cheek-t')).toHaveValue('4');
  expect((await st()).prof).toBe('PL100x4');
  await page.getByTestId('tw-roof-cheeks-on').uncheck();
  expect((await st()).cheeks).toBe(0);
});

test('TPLAN-PDF: תוכנית מסבך — ייצוא PDF כולל תוכן בעברית ומידות', async ({ page }) => {
  await boot(page);
  await openNav(page, 'b:truss');
  await page.getByTestId('rt-on').check();
  await page.getByTestId('mode-drawings').click();
  await page.getByTestId('dwg-search').fill('T-');

  const trussDrawing = page.getByTestId('dwg-D-TRUSS-1');
  await expect(trussDrawing).toBeVisible();
  await trussDrawing.click();
  await expect(page.getByTestId('dwg-title')).toContainText('תוכנית מסבך');
  await shot(page, 'TPLAN_PDF_preview');

  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('dwg-pdf').click();
  const download = await downloadPromise;
  const pdfPath = 'e2e-results/evidence/truss-plan.pdf';
  fs.mkdirSync('e2e-results/evidence', { recursive: true });
  await download.saveAs(pdfPath);

  const pdfinfo = hasTool('pdfinfo'), pdftotext = hasTool('pdftotext');
  if (pdfinfo.ok) expect(execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' })).toMatch(/Pages:\s+1/);
  if (pdftotext.ok) {
    const text = execFileSync('pdftotext', ['-enc', 'UTF-8', pdfPath, '-'], { encoding: 'utf8' });
    expect(text).toContain('מבט במישור המסבך');
    expect(text).toContain('פיתוח חיתוך');
    expect(text).toContain('רשימת חלקים');
    expect(text).toMatch(/\d{3,}/);
  }
  const missing = [pdfinfo, pdftotext].flatMap((t) => (t.ok ? [] : [t.reason]));
  test.skip(missing.length > 0, `חלק מהבדיקות לא בוצעו: ${missing.join(' · ')}`);
});
