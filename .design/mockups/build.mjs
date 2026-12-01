// Génère .design/mockups/*.html, frames/*.html (une page par frame, pour les PNG) et frames.json.
// Usage : node .design/mockups/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as L from './lib.mjs';
import { groupA, groupB } from './screens-a.mjs';
import { groupLive, groupAnalyse, groupCircuits } from './screens-b.mjs';
import { groupReglages, groupPartage } from './screens-c.mjs';
import { motionPage } from './motion.mjs';
import { storePages, storeFrames } from './store.mjs';

const out = (f, s) => { fs.mkdirSync(path.dirname(path.join(L.here, f)), { recursive: true }); fs.writeFileSync(path.join(L.here, f), s); };
export const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500&display=swap">';
export const head = (title, up = '') => `<!doctype html><html lang="fr" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${FONTS}<link rel="stylesheet" href="${up}assets/tokens.css"><link rel="stylesheet" href="${up}assets/system.css"><link rel="stylesheet" href="${up}assets/mockup.css"></head>`;

const GROUPS = [groupA, groupB, groupLive, groupAnalyse, groupCircuits, groupReglages, groupPartage];
const NAV = [['index.html', 'Prototype'], ...GROUPS.map((g) => [g.file, g.title]), ['motion.html', 'Mouvement'], ['store-fr.html', 'Stores FR'], ['store-en.html', 'Stores EN'], ['../system/index.html', 'Design system']];
const nav = (cur) => `<div class="pg-h"><h1>Cockpit — maquettes</h1>${NAV.map(([f, t]) => `<a href="${f}" ${f === cur ? 'style="color:var(--text);font-weight:700"' : ''}>${t}</a>`).join('')}</div>`;

const frames = [];
const frameHtml = (f, theme) => (f.raw ? `<div class="rawwrap">${f.html()}</div>` : f.html());

/* ---------- pages de groupe ---------- */
for (const g of GROUPS) {
  let body = nav(g.file) + `<p class="scr-meta">Chaque état est montré en sombre (gauche) puis en clair (droite). Textes : app/src/i18n (fr). Jetons : assets/tokens.css. Clic sur un cadre dans le prototype : index.html.</p>`;
  for (const s of g.screens) {
    body += `<h2 class="scr-h" id="${s.code}">${s.code} · ${s.title}</h2><div class="scr-meta">${s.route}</div><div class="states">`;
    for (const f of s.frames) {
      const themes = f.dark ? ['dark'] : ['dark', 'light'];
      body += `<div class="state" id="${f.id}"><span class="sc">${f.id} — ${f.state}</span><div class="pair">${themes.map((t) => `<figure class="fig" data-theme="${t}"><div data-theme="${t}">${frameHtml(f, t)}</div><figcaption>${f.id}-${t}${f.dark ? ' · toujours sombre' : ''}</figcaption></figure>`).join('')}</div></div>`;
      for (const t of themes) {
        const w = f.raw ? f.w || (f.id === 'S21b' ? 360 : f.id === 'S21c' ? 480 : 820) : f.land ? 844 : 390;
        const h = f.raw ? f.h || (f.id === 'S21b' ? 640 : f.id === 'S21c' ? 480 : 360) : f.land ? 390 : 844;
        const name = `${f.id}-${t}`;
        out(`frames/${name}.html`, `${head(name, '../')}<body style="margin:0;padding:0;background:transparent;width:${w}px;height:${h}px;overflow:hidden" data-theme="${t}"><div data-theme="${t}" style="width:${w}px;height:${h}px;background:${f.raw ? 'transparent' : 'transparent'}">${frameHtml(f, t)}</div></body></html>`);
        frames.push({ name, w, h, dpr: f.dpr || 1, code: s.code, state: f.state, file: g.file + '#' + f.id });
      }
    }
    body += '</div>';
  }
  out(g.file, `${head('Cockpit — ' + g.title)}<body data-theme="dark">${body}</body></html>`);
}

/* ---------- prototype cliquable ---------- */
const FLOWS = [
  ['Onboarding complet', ['S01a', 'S01b', 'S01c', 'S01d', 'S01e', 'S01f', 'S01g', 'S01h', 'S01i', 'S01j', 'S01k', 'S01l', 'S01m', 'S01n', 'S05a']],
  ['Démarrer une session', ['S05a', 'S07a', 'S07b', 'S07c', 'S07d', 'S07e', 'S07f', 'S08a', 'S09a']],
  ['Analyser une session', ['S06c', 'S09a', 'S09c', 'S09d', 'S10a', 'S10b', 'S11a']],
  ['Partager', ['S09a', 'S09e', 'S21a', 'S21b', 'S21c']],
];
const allFrames = new Map();
for (const g of GROUPS) for (const s of g.screens) for (const f of s.frames) allFrames.set(f.id, { ...f, code: s.code });
const NEXT = { S07a: 'S07b', S07b: 'S07c', S07c: 'S07d', S07d: 'S07e', S07e: 'S07b' };
const flowNext = {};
for (const [, ids] of FLOWS) ids.forEach((id, i) => { if (ids[i + 1] && !flowNext[id]) flowNext[id] = ids[i + 1]; });
let screensHtml = '';
for (const [id, f] of allFrames) {
  if (f.raw && id !== 'S21b' && id !== 'S21c') continue;
  let h = f.html();
  if (id.startsWith('S07')) {
    h = h.replace('class="glass" style="align-items:center', `data-go="${NEXT[id] || 'S07b'}" class="glass" style="align-items:center`).replace('class="hold"', `class="hold" data-go="S08a"`);
  }
  if (id === 'S09a') h = h.replace('aria-label="Partager"', 'aria-label="Partager" data-go="S09e"');
  const land = f.land ? 'land' : f.raw ? 'raw' : 'port';
  screensHtml += `<section class="pscreen ${land}" id="p-${id}" data-id="${id}" data-land="${land}">${f.raw ? `<div class="rawwrap" style="display:flex;justify-content:center">${h}</div>` : h}</section>`;
}
const protoCss = `
body{display:flex;gap:32px;padding:24px;align-items:flex-start}
.side{width:280px;flex:none;position:sticky;top:24px;max-height:calc(100vh - 48px);overflow:auto;display:flex;flex-direction:column;gap:12px}
.side h1{font:700 28px/32px var(--f-num);margin:0;color:var(--text)}
.flow{border:1px solid var(--border);border-radius:12px;padding:10px 12px}
.flow h3{font:600 12px/16px var(--f-text);letter-spacing:1.4px;text-transform:uppercase;margin:0 0 6px;color:var(--textDim)}
.flow a{display:inline-block;margin:2px 4px 2px 0;padding:2px 8px;border:1px solid var(--border);border-radius:999px;font:500 12px/18px var(--f-mono);text-decoration:none;color:var(--text)}
.flow a.cur{background:var(--accent);color:var(--onAccent);border-color:var(--accent)}
.stage{flex:1;display:flex;flex-direction:column;align-items:center;gap:12px}
.stage .ctl{display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:center}
.vp{background:var(--bg);color:var(--text);border-radius:40px;position:relative;overflow:hidden}
.pscreen{display:none}.pscreen.on{display:block}
.pscreen .phone{border:0}
.viewport{transform-origin:top center}
.hint{font:400 13px/18px var(--f-text);color:var(--textDim);max-width:520px;text-align:center}
`;
const protoJs = `
const NEXT=${JSON.stringify(flowNext)};
const vp=document.getElementById('vp'),stage=document.getElementById('stage');
let theme='dark';
function show(id){
  const el=document.getElementById('p-'+id)||document.getElementById('p-S01a');id=el.dataset.id;
  document.querySelectorAll('.pscreen').forEach(s=>s.classList.toggle('on',s===el));
  const l=el.dataset.land;
  const dims=l==='land'?[844,390]:l==='raw'?(id==='S21b'?[360,640]:[480,480]):[390,844];
  vp.style.width=dims[0]+'px';vp.style.height=dims[1]+'px';
  const k=Math.min(1,(innerHeight-150)/dims[1],(innerWidth-380)/dims[0]);
  vp.style.transform='scale('+k+')';stage.style.height=(dims[1]*k+4)+'px';
  document.querySelectorAll('.flow a').forEach(a=>a.classList.toggle('cur',a.getAttribute('href')==='#'+id));
  document.getElementById('cur').textContent=id+' · '+el.dataset.id;
}
function route(){show((location.hash||'#S01a').slice(1))}
addEventListener('hashchange',route);addEventListener('resize',route);
document.addEventListener('click',e=>{const t=e.target.closest('[data-go]');if(t&&vp.contains(t)){location.hash=t.dataset.go;e.preventDefault()}});
document.querySelectorAll('[data-theme-set]').forEach(b=>b.onclick=()=>{theme=b.dataset.themeSet;document.documentElement.dataset.theme=theme;vp.dataset.theme=theme;document.querySelectorAll('[data-theme-set]').forEach(x=>x.classList.toggle('on',x===b))});
document.getElementById('nextb').onclick=()=>{const cur=(location.hash||'#S01a').slice(1);if(NEXT[cur])location.hash=NEXT[cur]};
document.getElementById('home').onclick=()=>location.hash='#S01a';
route();
`;
out('index.html', `${head('Cockpit — prototype cliquable')}<body data-theme="dark"><aside class="side"><h1>Prototype</h1><p class="caption" style="color:var(--textDim);margin:0">Touche les boutons, lignes, onglets, bascule de tour (Live) : les liens suivent les 4 parcours. L'écran Live est toujours sombre.</p>
${FLOWS.map(([n, ids]) => `<div class="flow"><h3>${n}</h3>${ids.map((i) => `<a href="#${i}">${i}</a>`).join('')}</div>`).join('')}
<div class="flow"><h3>Autres pages</h3>${NAV.slice(1).map(([f, t]) => `<a href="${f}">${t}</a>`).join('')}</div></aside>
<main class="stage" id="stage"><div class="ctl"><span class="seg"><button data-theme-set="dark" class="on">Sombre</button><button data-theme-set="light">Clair</button></span><button class="chip" id="home">↺ Début</button><button class="chip" id="nextb">Suivant →</button><span class="mono" id="cur" style="color:var(--textDim)"></span></div><div class="viewport" id="vp" data-theme="dark" style="width:390px;height:844px">${screensHtml}</div><p class="hint">Dans « Démarrer une session », touche le centre du Live pour passer de l'attente à un tour en cours, plus rapide, plus lent, puis meilleur tour ; maintiens « Maintenir pour terminer » pour ouvrir le résumé.</p></main>
<style>${protoCss}</style><script>${protoJs}</script></body></html>`);

/* ---------- mouvement, stores ---------- */
out('motion.html', motionPage({ head, nav: nav('motion.html') }));
for (const p of storePages({ head, nav })) out(p.file, p.html);
for (const f of storeFrames({ head })) { out(`frames/${f.name}.html`, f.html); frames.push({ name: f.name, w: f.w, h: f.h, dpr: f.dpr, code: 'S23', state: f.state, file: f.file }); }
out('frames.json', JSON.stringify(frames, null, 1));
console.log('frames', frames.length, 'pages', GROUPS.length + 4);
