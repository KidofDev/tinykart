import fs from 'node:fs';
import { launch, ctxState, ids, shot, BASE, TAG, PORTRAIT, OUT } from './lib.mjs';
const scheme = process.argv[2];
const tag = TAG[scheme];
const only = process.argv[3];
const b = await launch();
const snapOn = (page) => (name) => shot(page, `${name}-${tag}`);
const mk = async (stateFile, extra = {}) => {
  const { c, page } = await ctxState(b, scheme, stateFile, { viewport: PORTRAIT, ...extra });
  page.setDefaultTimeout(30000);
  const tid = (id) => page.locator(`[data-testid="${id}"]`).first();
  const click = async (id, wait = 1000) => {
    try {
      await tid(id).click({ timeout: 4000 });
    } catch {
      await tid(id).dispatchEvent('click');
    }
    await page.waitForTimeout(wait);
  };
  const go = async (route, wait = 2500) => {
    await page.goto(BASE + route, { waitUntil: 'load' });
    await page.waitForTimeout(wait);
  };
  const idl = async (f) => (await ids(page)).filter(f);
  return { c, page, tid, click, go, idl, snap: snapOn(page) };
};
const step = async (name, fn) => {
  if (only && only !== name) return;
  try {
    await fn();
    console.log(tag, 'ok', name);
  } catch (e) {
    console.log(tag, 'FAIL', name, String(e.message).split('\n')[0].slice(0, 200));
  }
};

// ---- C1: fresh install (no data): first run, empty states
await step('empty', async () => {
  const { c, page, click, go, snap, idl } = await mk(`${process.env.TEMP}/nostate-${scheme}.json`);
  await go('/', 3000);
  for (let i = 0; i < 14 && page.url().includes('onboarding'); i++) {
    const n = await page.locator('[data-testid="onboarding-skip"]').count();
    console.log(
      'skip',
      i,
      n,
      (await ids(page))
        .filter((x) => x.startsWith('onboarding-') && x.split('-').length < 4)
        .join(',')
        .slice(0, 120),
    );
    if (!n) break;
    await click('onboarding-skip', 900);
  }
  await page.waitForTimeout(1500);
  if (page.url().includes('onboarding')) await click('onboarding-finish', 1500);
  console.log('after skips', page.url().replace(/.*8081/, ''));
  await snap('S05-accueil-premier-lancement');
  await go('/sessions');
  await snap('S06-sessions-vide');
  await go('/tracks');
  await snap('S12-circuits-vide');
  await go('/karts');
  await snap('S17-karts-vide');
  await go('/session/inconnu', 3500);
  await snap('S22-erreur-session-introuvable');
  console.log('err ids', (await idl((x) => /error|retry|empty|load/.test(x))).join(' '));
  await c.close();
});

// ---- C2: skeletons (CPU throttled so loaders stay visible)
await step('skeleton', async () => {
  const { c, page, snap, idl } = await mk(`${process.env.TEMP}/state-${scheme}.json`);
  const cdp = await c.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 12 });
  for (const [route, name, probe] of [
    ['/sessions', 'S06-sessions-squelette', 'sessions-skeleton'],
    ['/tracks', 'S12-circuits-squelette', 'tracks-skeleton'],
  ]) {
    page.goto(BASE + route, { waitUntil: 'commit' }).catch(() => {});
    let got = false;
    for (let i = 0; i < 60 && !got; i++) {
      await page.waitForTimeout(150);
      got = (await page.locator(`[data-testid="${probe}"]`).count()) > 0;
    }
    if (got) {
      await snap(name);
      console.log(tag, 'skeleton shot', name);
    } else console.log(tag, 'skeleton not seen', probe);
    await page.waitForTimeout(6000);
  }
  const first = fs.readFileSync(`${process.env.TEMP}/first-${scheme}.txt`, 'utf8');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  page.goto(`${BASE}/session/${first}`, { waitUntil: 'commit' }).catch(() => {});
  let got = false;
  for (let i = 0; i < 80 && !got; i++) {
    await page.waitForTimeout(150);
    got = (await page.locator('[data-testid="session-detail-skeleton"]').count()) > 0;
  }
  if (got) {
    await snap('S09-detail-squelette');
    console.log(tag, 'skeleton shot detail');
  } else console.log(tag, 'skeleton not seen detail');
  await c.close();
});

// ---- C3: with data — share card, toast after delete (state not saved)
await step('toast-share', async () => {
  const { c, page, tid, click, go, snap, idl } = await mk(
    `${process.env.TEMP}/state-${scheme}.json`,
  );
  const first = fs.readFileSync(`${process.env.TEMP}/first-${scheme}.txt`, 'utf8');
  await go(`/session/${first}`, 4500);
  await click('session-share', 2500);
  await tid('share-card').screenshot({ path: `${OUT}/S21-image-de-partage-${tag}.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  await go('/karts', 2500);
  const del = (await idl((x) => x.startsWith('karts-delete-')))[0];
  if (del) {
    await click(del, 1200);
    console.log(
      'post-delete ids',
      (await idl((x) => /toast|confirm|alert|sheet/.test(x))).join(' '),
    );
    await snap('S22-toast-annuler');
  }
  await c.close();
});

await b.close();
