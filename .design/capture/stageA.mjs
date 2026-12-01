import fs from 'node:fs';
import { launch, ctxState, ids, shot, hold, BASE, TAG, PORTRAIT, LAND } from './lib.mjs';
const scheme = process.argv[2];
const tag = TAG[scheme];
const stateFile = `${process.env.TEMP}/state-${scheme}.json`;
const metaFile = `${process.env.TEMP}/meta-${scheme}.json`;
fs.rmSync(stateFile, { force: true });
const b = await launch();
let n = 1;
const N = () => String(n++).padStart(2, '0');

async function run(viewport, fn) {
  const { c, page } = await ctxState(b, scheme, stateFile, { viewport });
  const click = async (id) => {
    const l = page.locator(`[data-testid="${id}"]`).first();
    try {
      await l.click({ timeout: 4000 });
    } catch {
      await l.dispatchEvent('click');
    }
    await page.waitForTimeout(1100);
  };
  const snap = (name) => shot(page, `${name}-${tag}`);
  await fn({ page, click, snap });
  await page.waitForTimeout(800);
  await c.storageState({ path: stateFile });
  await c.close();
}

// A1 — portrait: onboarding up to the trial step
await run(PORTRAIT, async ({ page, click, snap }) => {
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  await snap(`S01-onboarding-${N()}-presentation-1`);
  await click('onboarding-next');
  await snap(`S01-onboarding-${N()}-presentation-2`);
  await click('onboarding-next');
  await snap(`S01-onboarding-${N()}-presentation-3`);
  await click('onboarding-next');
  await snap(`S01-onboarding-${N()}-profil`);
  await click('onboarding-profile-next');
  await snap(`S01-onboarding-${N()}-localisation`);
  await click('onboarding-location-skip');
  await snap(`S01-onboarding-${N()}-ecran-allume`);
  await click('onboarding-permissions-next');
  await snap(`S01-onboarding-${N()}-source`);
  await click('onboarding-source-kartbox');
  await snap(`S01-onboarding-${N()}-source-kartbox`);
  await click('onboarding-source-next');
  await snap(`S01-onboarding-${N()}-appairage`);
  await click('onboarding-pairing-later');
  await snap(`S01-onboarding-${N()}-circuit`);
  await click('onboarding-track-learn');
  await snap(`S01-onboarding-${N()}-essai`);
});

// A2 — landscape: guided tour on Live, then stop (records a first session)
let summaryUrl = '';
await run(LAND, async ({ page, click, snap }) => {
  await page.goto(`${BASE}/live?trackId=demo-track&tour=1`, { waitUntil: 'load' });
  await page.waitForTimeout(3500);
  for (let i = 1; i <= 5; i++) {
    await snap(`S01-onboarding-${N()}-visite-live-${i}`);
    if (i < 5) await click('live-tour-next');
  }
  await click('live-tour-next').catch(() => {});
});
await run(LAND, async ({ page }) => {
  await page.goto(`${BASE}/simulator?autostart=1&speed=4`, { waitUntil: 'load' });
  await page.waitForTimeout(52000);
  await hold(page, 'live-stop');
  await page.waitForTimeout(3000);
  summaryUrl = page.url();
  console.log('summary', summaryUrl);
});
fs.writeFileSync(metaFile, JSON.stringify({ summaryUrl }));

// A3 — portrait: summary, back to onboarding, finish
await run(PORTRAIT, async ({ page, click, snap }) => {
  await page.goto(summaryUrl, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  await snap('S08-resume-fin-session-premiere');
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  console.log('resume url', page.url().replace(/.*8081/, ''));
  await snap(`S01-onboarding-${N()}-reprise`);
  const ADV = [
    'onboarding-trial-next',
    'onboarding-trial-done',
    'onboarding-finish',
    'onboarding-launch',
    'onboarding-done',
    'onboarding-whats-new-close',
    'onboarding-permissions-next',
    'onboarding-skip',
  ];
  for (let k = 0; k < 6 && page.url().includes('onboarding'); k++) {
    const l = await ids(page);
    console.log(
      'step',
      k,
      l
        .filter((x) => x.startsWith('onboarding-'))
        .slice(-8)
        .join(','),
    );
    const nx = ADV.find((x) => l.includes(x));
    if (!nx) break;
    await click(nx);
    await snap(`S01-onboarding-${N()}-apres-${nx.replace('onboarding-', '')}`);
  }
  console.log('end', page.url().replace(/.*8081/, ''));
});
await b.close();
