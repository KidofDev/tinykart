import fs from 'node:fs';
import { launch, ctxState, shot, hold, BASE, TAG, LAND } from './lib.mjs';
const scheme = process.argv[2];
const tag = TAG[scheme];
const stateFile = `${process.env.TEMP}/state-${scheme}.json`;
const b = await launch();

async function simRun({ capture, total, params }) {
  const { c, page } = await ctxState(b, scheme, stateFile, { viewport: LAND });
  await page.goto(`${BASE}/simulator?${params}`, { waitUntil: 'load' });
  const seen = new Set();
  const t0 = Date.now();
  await page.waitForTimeout(1500);
  while (Date.now() - t0 < total) {
    if (capture) {
      const info = await page.evaluate(() => {
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        const d = q('live-delta');
        const f = q('live-flash');
        const bn = q('live-banner');
        return {
          delta: d?.getAttribute('aria-label') ?? '',
          flash: f ? Number(getComputedStyle(f).opacity) : 0,
          banner: bn?.textContent ?? '',
        };
      });
      const key = [];
      if (info.flash > 0.25) key.push('flash-tour');
      else if (/Écart\s*[−-]/.test(info.delta)) key.push('plus-rapide');
      else if (/Écart\s*\+\s*0[.,]([1-9]|0[5-9])/.test(info.delta)) key.push('plus-lent');
      else if (info.delta.includes('—')) key.push('attente');
      for (const k of key) {
        if (!seen.has(k)) {
          seen.add(k);
          await shot(page, `S07-live-${k}-${tag}`);
          console.log(tag, 'shot', k, JSON.stringify(info).slice(0, 160));
        }
      }
    }
    await page.waitForTimeout(350);
  }
  await hold(page, 'live-stop');
  await page.waitForTimeout(3000);
  console.log(tag, 'after stop', page.url().replace(/.*8081/, ''));
  await page.waitForTimeout(800);
  await c.storageState({ path: stateFile });
  await c.close();
}

// run 1: captures Live states (and records a session); flash held 2.5 s so it stays visible
await simRun({ capture: true, total: 58000, params: 'autostart=1&speed=4&flashHoldMs=2500' });
// run 2: one more session for history / progression
await simRun({ capture: false, total: 52000, params: 'autostart=1&speed=4' });
await b.close();
