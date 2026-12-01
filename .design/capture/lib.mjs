import { chromium } from 'playwright-core';
import fs from 'node:fs';
export const BASE = 'http://localhost:8081';
export const OUT = process.env.OUT_DIR ?? '.design/before';
export async function launch() {
  return chromium.launch({
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true,
  });
}
export async function ctx(browser, { scheme = 'dark', landscape = false, locale = 'fr-FR' } = {}) {
  const viewport = landscape ? { width: 844, height: 390 } : { width: 390, height: 844 };
  const c = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: scheme,
    locale,
  });
  await c.addInitScript(() => {
    const add = () => {
      const s = document.createElement('style');
      s.textContent = '#error-toast{display:none!important}';
      document.documentElement.appendChild(s);
    };
    if (document.documentElement) add();
    else document.addEventListener('DOMContentLoaded', add);
  });
  const page = await c.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
  return { c, page };
}
export const ids = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')),
  );
export const shot = (page, name) => {
  fs.mkdirSync(OUT, { recursive: true });
  return page.screenshot({ path: `${OUT}/${name}.png` });
};
export async function hold(page, id, ms = 2200) {
  const box = await page.locator(`[data-testid="${id}"]`).first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
export const TAG = { dark: 'sombre', light: 'clair' };
export const PORTRAIT = { width: 390, height: 844 };
export const LAND = { width: 844, height: 390 };
export async function ctxState(browser, scheme, stateFile, extra = {}) {
  const fsx = fs.existsSync(stateFile) ? { storageState: stateFile } : {};
  const c = await browser.newContext({
    viewport: PORTRAIT,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: scheme,
    locale: 'fr-FR',
    ...fsx,
    ...extra,
  });
  await c.addInitScript(() => {
    const add = () => {
      const s = document.createElement('style');
      s.textContent = '#error-toast{display:none!important}';
      document.documentElement.appendChild(s);
    };
    if (document.documentElement) add();
    else document.addEventListener('DOMContentLoaded', add);
  });
  const page = await c.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 200)));
  return { c, page };
}
export const idsF = async (page, f = () => true) => (await ids(page)).filter(f);
// Hide Expo's dev error toast (shadow-DOM host #error-toast) in every page of the context.
export const HIDE_TOAST = () => {
  const add = () => {
    const s = document.createElement('style');
    s.textContent = '#error-toast{display:none!important}';
    document.documentElement.appendChild(s);
  };
  if (document.documentElement) add();
  else document.addEventListener('DOMContentLoaded', add);
};
