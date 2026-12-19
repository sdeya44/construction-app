import { expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

export const EVIDENCE = path.resolve('e2e-results/evidence');
fs.mkdirSync(EVIDENCE, { recursive: true });

export async function boot(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  // בבדיקות: קטעי "מתקדם" פתוחים וסטודיו 4.0 במצב "עריכה מקצועית" (כל הכלים, כמו בסטודיו שלפניו); בדיקות של מצב פשוט בוחרות "עריכה מהירה" במפורש
  await page.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k: string) { if (k === 'ksp-studio-l5') return (window as unknown as { __KSP_L5?: boolean }).__KSP_L5 ? '1' : '0'; return k.startsWith('ksp-adv-') || k === 'ksp-panel' || k === 'ksp-studio-adv' ? '1' : k === 'ksp-studio-mode6' ? 'adv' : g.call(this, k); }; });
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).__ksp?.viewport?.model);
  // 1.45: היקף ברירת מחדל בבדיקות — "האלמנט הזה", בלי בידוד תלת-ממד (בדיקות של היקף אחר בוחרות אותו במפורש)
  await page.evaluate(() => { (window as any).__ksp.store.set({ propScope: 'one', scopeIsolate: false }); localStorage.setItem('ksp-prop-scope', 'one'); });
  await page.waitForTimeout(300);
  return errors;
}

/** 1.54: ריבון — פותח את לשונית התחום של הכלי (אם צריך) ולוחץ על הכלי. במסך צר — העץ (אותו testid). */
export async function openNav(page: Page, key: string) {
  // 1.61: במסך רחב אין ריבון — הכניסה דרך הניווט של האפליקציה (כמו סרגל השלבים / חיפוש); במסך צר — העץ (אותו testid)
  const tool = page.getByTestId(`nav-${key}`).first();
  if (await tool.isVisible().catch(() => false)) { await tool.click(); return; }
  await page.evaluate((k) => window.dispatchEvent(new CustomEvent('ksp-nav', { detail: k })), key);
  await page.waitForTimeout(150);
}

/** 1.61: לשוניות הריבון שהוסרו — אלמנטים/חיבורים/בדיקות נפתחים בחלון "רשימות"; תחומים — הניווט */
export async function openGroup(page: Page, grp: string) {
  const map: Record<string, string> = { 'tab-tree': 'lists', 'tab-conns': 'lists', 'tab-issues': 'issues', 'tab-structure': 'structure', 'tab-roof': 'roof', 'tab-brace': 'brace', 'tab-clad': 'clad', 'tab-special': 'special' };
  const t = page.getByTestId(grp).first();
  if (await t.isVisible().catch(() => false)) { await t.click(); return; }
  await page.evaluate((k) => window.dispatchEvent(new CustomEvent('ksp-nav', { detail: k })), map[grp] ?? grp);
  await page.waitForTimeout(150);
  if (grp === 'tab-conns' && await page.getByTestId('lists-tab-conn').count()) await page.getByTestId('lists-tab-conn').click();
}

export async function shot(page: Page, name: string) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(EVIDENCE, `${name}.png`) });
}

/** מיקום מסך של נקודת עולם (mm) בחלונית 0. */
export function screenOf(page: Page, p: { x: number; y: number; z: number }, pane = 0) {
  return page.evaluate(([pt, pn]) => (window as any).__ksp.viewport.screenOf(pt, pn), [p, pane] as const);
}

export async function setView(page: Page, view: string, projection: 'ortho' | 'persp' = 'ortho') {
  await page.getByTestId(`proj-${projection}`).click();
  await page.getByTestId(`view-${view}`).click();
  await page.waitForTimeout(200);
}

export const selection = (page: Page) => page.evaluate(() => (window as any).__ksp.store.state.selection as string[]);
export const paneRect = (page: Page, i = 0) => page.evaluate((n) => {
  const r = (window as any).__ksp.viewport.panes[n].el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}, i);

export async function expectInside(page: Page, pts: { x: number; y: number }[]) {
  const r = await paneRect(page);
  for (const p of pts) {
    expect(p.x).toBeGreaterThan(r.left); expect(p.x).toBeLessThan(r.right);
    expect(p.y).toBeGreaterThan(r.top); expect(p.y).toBeLessThan(r.bottom);
  }
}

/** בחירת חתך בחלונית בורר הפרופיל (1.34): פתיחה ← סוג ← גודל */
export async function pickProfile(page: Page, testId: string, name: string, family?: string) {
  await page.getByTestId(`${testId}-open`).click();
  const fam = family ?? name.match(/^[A-Z]+/)![0];
  await page.getByTestId(`${testId}-fam-${fam}`).click();
  await page.getByTestId(`${testId}-opt-${name}`).click();
  await page.waitForTimeout(150);
}

/** רשימת הגדלים במשפחה הנוכחית של בורר הפרופיל */
export async function profileSizes(page: Page, testId: string): Promise<string[]> {
  await page.getByTestId(`${testId}-open`).click();
  const ids = await page.getByTestId(`${testId}-pop`).locator('.pp-opt').evaluateAll((os) => os.map((o) => (o as HTMLElement).dataset.testid ?? ''));
  await page.getByTestId(`${testId}-open`).click();
  return ids.map((x) => x.replace(/^.*-opt-/, ''));
}
