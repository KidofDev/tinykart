import fs from 'node:fs';
import { launch, ctxState, ids, shot, BASE, TAG, PORTRAIT } from './lib.mjs';
const scheme = process.argv[2]; const tag = TAG[scheme];
const only = process.argv[3]; // optional: run one block
const stateFile = `${process.env.TEMP}/state-${scheme}.json`;
const b = await launch();
const { c, page } = await ctxState(b, scheme, stateFile, { viewport: PORTRAIT });
page.setDefaultTimeout(30000);

const snap = (name) => shot(page, `${name}-${tag}`);
const go = async (route, wait = 2500) => { await page.goto(BASE + route, { waitUntil: 'load' }); await page.waitForTimeout(wait); };
const tid = (id) => page.locator(`[data-testid="${id}"]`).first();
const click = async (id, wait = 1000) => {
  try { await tid(id).click({ timeout: 4000 }); } catch { await tid(id).dispatchEvent('click'); }
  await page.waitForTimeout(wait);
};
const has = async (id) => (await page.locator(`[data-testid="${id}"]`).count()) > 0;
const idl = async (f) => (await ids(page)).filter(f);
// scroll the biggest scrollable container to its bottom (RN-web scrolls an inner div, not the document)
const scrollBottom = async () => {
  await page.evaluate(() => {
    let best = null; let area = 0;
    document.querySelectorAll('*').forEach((e) => {
      const s = getComputedStyle(e);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 40) {
        const a = e.clientWidth * e.clientHeight; if (a > area) { area = a; best = e; }
      }
    });
    if (best) best.scrollTop = best.scrollHeight;
  });
  await page.waitForTimeout(900);
};
const step = async (name, fn) => {
  if (only && only !== name) return;
  try { await fn(); console.log(tag, 'ok', name); } catch (e) { console.log(tag, 'FAIL', name, String(e.message).split('\n')[0].slice(0, 160)); }
};

// ---------- S05 accueil
await step('home', async () => {
  await go('/');
  await snap('S05-accueil');
  await click('home-track-picker');
  console.log('home sheet ids', (await idl((x) => x.startsWith('home-track'))).join(' '));
  await snap('S05-accueil-choix-circuit');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
});

// ---------- S06 sessions
let firstSession = null;
await step('sessions', async () => {
  await go('/sessions');
  firstSession = (await idl((x) => x.startsWith('sessions-card-')))[0]?.replace('sessions-card-', '');
  await snap('S06-sessions-liste');
  await scrollBottom(); await snap('S06-sessions-liste-bas');
});
if (firstSession) fs.writeFileSync(`${process.env.TEMP}/first-${scheme}.txt`, firstSession);

// ---------- S08 resume
await step('summary', async () => {
  const id = firstSession ?? fs.readFileSync(`${process.env.TEMP}/first-${scheme}.txt`, 'utf8');
  await go(`/summary/${id}`, 3500);
  await snap('S08-resume-fin-session');
  await click('summary-setup-toggle', 1200);
  console.log('setup ids', (await idl((x) => x.startsWith('setup-'))).join(' '));
  await snap('S08-resume-reglages-deplies');
  await scrollBottom(); await snap('S08-resume-reglages-deplies-bas');
});

// ---------- S09 detail / S10 compare / S21 partage / S22 feuilles
await step('detail', async () => {
  const id = firstSession ?? fs.readFileSync(`${process.env.TEMP}/first-${scheme}.txt`, 'utf8');
  await go(`/session/${id}`, 4500);
  await snap('S09-detail-session');
  await scrollBottom(); await snap('S09-detail-session-bas');
  await page.evaluate(() => { document.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0) e.scrollTop = 0; }); });
  await click('session-lap-2', 1200); await snap('S09-detail-session-tour-2');
  await click('session-view-sectors', 1500); await snap('S09-detail-secteurs');
  await click('session-view-map', 2500); await snap('S11-carte-detail');
  await click('session-view-lap', 800);
  await click('session-share', 2000);
  console.log('share ids', (await idl((x) => x.startsWith('share') || x.startsWith('sheet'))).join(' '));
  await snap('S21-partage-feuille');
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  await click('session-more', 1200); await snap('S22-feuille-actions');
  await click('session-export', 1200); await snap('S22-feuille-export');
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  await click('session-more', 1200);
  await click('session-rename', 1200); await snap('S22-feuille-renommer');
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
});
await step('compare', async () => {
  const id = firstSession ?? fs.readFileSync(`${process.env.TEMP}/first-${scheme}.txt`, 'utf8');
  await go(`/session/${id}`, 3500);
  await click('session-compare', 3000);
  console.log('compare url', page.url().replace(/.*8081/, ''));
  await snap('S10-comparaison-tours');
  await scrollBottom(); await snap('S10-comparaison-tours-bas');
});

// ---------- S12/S13 circuits
await step('tracks', async () => {
  await go('/tracks'); await snap('S12-circuits-liste');
  await click('tracks-item-demo-track', 3500);
  console.log('track url', page.url().replace(/.*8081/, ''));
  await snap('S13-circuit-detail');
  await scrollBottom(); await snap('S13-circuit-detail-bas');
});
await step('track-editor', async () => {
  await go('/track/edit', 3000);
  await snap('S13-editeur-ligne-a-pied');
  await click('editor-mode-split', 1000); await snap('S13-editeur-ligne-secteurs');
  await click('editor-mode-start', 600);
  await click('tip-editor-line-close', 400).catch(() => {});
  // place the line with two taps on the map
  const box = await tid('editor-map').boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.5); await page.waitForTimeout(500);
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5); await page.waitForTimeout(800);
    await snap('S13-editeur-ligne-placee');
  }
});

// ---------- S16 reglages, S15 profil
await step('settings', async () => {
  await go('/settings'); await snap('S16-reglages');
  await scrollBottom(); await snap('S16-reglages-bas');
  await page.evaluate(() => { document.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0) e.scrollTop = 0; }); });
  await click('settings-advanced', 1200);
  console.log('advanced ids', (await idl((x) => /settings-(min|max|delta|source|map)/.test(x))).join(' '));
  await scrollBottom(); await snap('S16-reglages-avance');
  await go('/settings');
  await click('settings-profile', 1500);
  console.log('profile ids', (await idl((x) => x.startsWith('profile'))).join(' '));
  await snap('S15-profil-feuille');
});

// ---------- S14 kartbox, S17 karts, S18, S19, S20
await step('kartbox', async () => {
  await go('/kartbox'); await snap('S14-kartbox-etat-initial');
  await click('kartbox-scan', 2500);
  console.log('kartbox ids', (await ids(page)).filter((x) => x.startsWith('kartbox')).join(' '));
  await snap('S14-kartbox-recherche');
});
await step('karts', async () => {
  await go('/karts'); await snap('S17-karts-vide');
  await click('karts-add', 1200);
  console.log('karts ids', (await idl((x) => x.startsWith('karts'))).join(' '));
  await snap('S17-karts-ajout');
  await tid('karts-name').fill('Kart du club'); await tid('karts-chassis').fill('Tony Kart Racer'); await tid('karts-engine').fill('Rotax Max');
  await snap('S17-karts-ajout-rempli');
  await click('karts-save', 1500); await snap('S17-karts-liste');
});
await step('simulator', async () => { await go('/simulator'); await snap('S18-simulateur'); });
await step('permission', async () => { await go('/permissions/background'); await snap('S19-permission-arriere-plan'); });
await step('about', async () => { await go('/about'); await snap('S20-a-propos'); await scrollBottom(); await snap('S20-a-propos-bas'); });

await page.waitForTimeout(800);
await c.storageState({ path: stateFile });
await b.close();
