// Specs de mouvement : animations CSS réelles, durées et courbes des jetons (--d-*, --ease-*), variante « Réduire les animations ».
import * as L from './lib.mjs';
const { ic, deltaGauge, trace, level, badge, best, lapT, BEST } = L;

const N = 140;
const pts = Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return [100 + 70 * Math.cos(a) + 22 * Math.cos(3 * a), 70 + 42 * Math.sin(a) + 14 * Math.sin(2 * a)]; });
const drawSvg = (cls) => `<svg viewBox="0 0 200 140" width="260" height="182" class="${cls}">${pts.slice(0, N).map((p, i) => `<line class="seg-l" style="--i:${i}" x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${pts[i + 1][0].toFixed(1)}" y2="${pts[i + 1][1].toFixed(1)}" stroke="var(--speed-${Math.min(7, Math.max(1, Math.round(4 + 3 * Math.sin((i / N) * Math.PI * 4))))})" stroke-width="5" stroke-linecap="round"/>`).join('')}<rect x="${pts[0][0] - 2}" y="${pts[0][1] - 10}" width="4" height="20" fill="var(--text)"/></svg>`;

const css = `
.m-sec{margin:40px 0 8px}
.m-grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;align-items:start}
.m-col{display:flex;flex-direction:column;gap:8px}
.m-col>.sc{font:600 12px/16px var(--f-text);letter-spacing:1.4px;text-transform:uppercase;color:var(--textDim)}
.m-box{border-radius:var(--r-md);border:1px solid var(--border);background:var(--bg);color:var(--text);height:240px;position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center}
.spec{width:100%;border-collapse:collapse;font:400 13px/18px var(--f-text);color:var(--text);margin:8px 0 16px}
.spec th,.spec td{border-bottom:1px solid var(--border);padding:6px 8px;text-align:left;vertical-align:top}
.spec th{font:600 12px/16px var(--f-text);letter-spacing:1.4px;text-transform:uppercase;color:var(--textDim);width:160px}
.spec code{font:500 12px var(--f-mono);color:var(--live-accent)}
.t-ctl{display:flex;gap:8px;align-items:center;margin:8px 0}
/* 1. franchissement de ligne : flash 150 ms puis fondu 450 ms vers la couleur d'état */
.live-m{width:100%;height:100%;display:grid;grid-template-columns:1fr 1.6fr 1fr;gap:8px;padding:12px;background:var(--live-neutral);color:#fff}
.live-m .glass{padding:8px;align-items:center;text-align:center}
.live-m .big{font:700 56px/58px var(--f-num);font-variant-numeric:tabular-nums}
.live-m .l{font:600 14px/18px var(--f-text);letter-spacing:1.4px;text-transform:uppercase}
.live-m .gauge i{background:var(--tick-off)} .live-m .gauge i.on{background:var(--tick-on)}
.go .cross{animation:cross 600ms linear both}
@keyframes cross{0%{background:var(--flash-faster)}25%{background:var(--flash-faster);animation-timing-function:var(--ease-standard)}100%{background:var(--live-faster)}}
.go .reduce .cross{animation:crossR var(--d-fast) var(--ease-standard) both}
@keyframes crossR{0%{background:var(--live-neutral)}100%{background:var(--live-faster)}}
/* 2. meilleur tour */
.go .best-bg{animation:bestbg 850ms linear both}
@keyframes bestbg{0%{background:var(--flash-best)}47%{background:var(--flash-best);animation-timing-function:var(--ease-standard)}100%{background:var(--live-neutral)}}
.go .best-star{animation:star var(--d-emphasis) var(--ease-decel) both}
@keyframes star{0%{transform:scale(.6);opacity:0}100%{transform:scale(1);opacity:1}}
.go .reduce .best-bg{animation:none;background:var(--live-neutral)}
.go .reduce .best-star{animation:fade var(--d-fast) var(--ease-standard) both}
@keyframes fade{0%{opacity:0}100%{opacity:1}}
.best-big{font:700 64px/66px var(--f-num);font-variant-numeric:tabular-nums;color:#fff}
/* 3. ouverture d'une session */
.go .open-card{animation:openc var(--d-standard) var(--ease-decel) both}
@keyframes openc{0%{transform:translateY(24px);opacity:0}100%{transform:none;opacity:1}}
.go .open-lap{animation:openc var(--d-standard) var(--ease-decel) both;animation-delay:calc(var(--i)*12ms + 60ms)}
.go .gauge.fill i{animation:tick 100ms var(--ease-standard) both;animation-delay:calc(var(--i)*12ms + 120ms)}
@keyframes tick{0%{background:var(--surfaceAlt)}100%{background:var(--c)}}
.go .reduce .open-card,.go .reduce .open-lap{animation:fade var(--d-fast) var(--ease-standard) both;animation-delay:0ms}
.go .reduce .gauge.fill i{animation:none;background:var(--c)}
/* 4. tracé qui se dessine : durée = tour ÷ 20, bornée 600–1200 ms (ici 42,3 s ÷ 20 → 1200 ms) */
.go .seg-l{animation:drawseg 1ms linear both;animation-delay:calc(var(--i)*(1200ms/140))}
@keyframes drawseg{0%{opacity:0}100%{opacity:1}}
.seg-l{opacity:0}
.go .reduce .seg-l{animation:none;opacity:1}
.static .seg-l{opacity:1}
.m-note{font:400 13px/18px var(--f-text);color:var(--textDim)}
`;

const lapsRows = [[3, 42.318, 'best'], [6, 42.744], [4, 42.901], [5, 43.02]];
const openDemo = (reduce) => `<div class="m-box ${reduce ? 'reduce' : ''}" data-go-demo><div style="width:300px;display:flex;flex-direction:column;gap:6px"><div class="card open-card" style="padding:10px"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Karting des Pins</b><span class="caption">Dim. 29 nov.</span></div><div class="num nm">0:42,318</div><div class="gauge fill" style="--c:var(--accent);margin-top:4px">${Array.from({ length: 16 }, (_, i) => `<i class="${i < 12 ? 'on' : ''}" style="--i:${i}"></i>`).join('')}</div></div>${lapsRows.map(([n, t, k], i) => `<div class="lap card open-lap" style="--i:${i};padding:6px 12px;${k === 'best' ? 'background:var(--accentSoft)' : ''}"><span class="num ns" style="color:var(--textDim)">${n}</span><span class="num ns">${lapT(t)}</span>${k === 'best' ? badge('★', 'personalBest') : '<span></span>'}</div>`).join('')}</div></div>`;

const liveDemo = (reduce) => `<div class="m-box ${reduce ? 'reduce' : ''}" style="padding:0"><div class="live-m cross"><div class="glass"><span class="l">Dernier</span><b class="num" style="font-size:24px">0:42,901</b></div><div class="glass"><span class="l">Écart</span><div class="big">−0,214</div>${deltaGauge(-0.214)}</div><div class="glass"><span class="l">Tour</span><b class="num" style="font-size:24px">7</b></div></div></div>`;
const bestDemo = (reduce) => `<div class="m-box ${reduce ? 'reduce' : ''}" style="padding:0"><div class="live-m best-bg" style="grid-template-columns:1fr;place-items:center"><div style="text-align:center"><span class="best-star badge" style="color:#fff;background:transparent;display:inline-flex">★ Meilleur tour</span><div class="best-big">0:42,189</div><div class="l" style="color:#fff;font:600 14px var(--f-text);letter-spacing:1.4px">▲ −0,129 vs record</div></div></div></div>`;
const drawDemo = (reduce) => `<div class="m-box ${reduce ? 'reduce' : ''}" style="background:var(--surfaceAlt)">${drawSvg('draw')}</div>`;

const block = (id, title, desc, specRows, demo) => `<h2 class="scr-h m-sec" id="${id}">${title}</h2><p class="m-note">${desc}</p>
<table class="spec">${specRows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>
<div class="t-ctl"><button class="chip" data-replay="${id}">▶ Rejouer</button><span class="m-note">Les deux colonnes se jouent ensemble.</span></div>
<div class="m-grid" id="g-${id}"><div class="m-col"><span class="sc">Animations activées</span><div class="demo" data-theme="dark">${demo(false)}</div></div><div class="m-col"><span class="sc">« Réduire les animations »</span><div class="demo" data-theme="dark">${demo(true)}</div></div></div>`;

export const motionPage = ({ head, nav }) => `${head('Cockpit — mouvement')}<body data-theme="dark"><style>${css}</style>${nav}
<p class="scr-meta">Toutes les durées et courbes viennent des jetons : <span class="mono">--d-fast 150 · --d-standard 250 · --d-emphasis 400 · --d-live 450</span>, <span class="mono">--ease-standard (.2,0,0,1) · --ease-decel (0,0,0,1) · --ease-accel (.3,0,1,1)</span>. Pas de halo, de flou ni de dégradé. Sur Live : aucune animation de jauge, mise à jour instantanée, 10 Hz maximum.</p>
<table class="spec"><tr><th>Jeton</th><th>Valeur</th><th>Usage</th></tr>
<tr><td><code>fast</code></td><td>150 ms · standard</td><td>retour d'appui, remplacement du flash en mode réduit</td></tr>
<tr><td><code>standard</code></td><td>250 ms · standard / decel</td><td>entrées et sorties d'écran, feuilles</td></tr>
<tr><td><code>emphasis</code></td><td>400 ms · decel</td><td>meilleur tour (étoile), tracé</td></tr>
<tr><td><code>live</code></td><td>450 ms · standard</td><td>fondu du fond Live vers la couleur d'état</td></tr></table>
${block('flash', '1 · Franchissement de ligne (Live)',
  'À la ligne, le fond prend la couleur de flash (vert si plus rapide), tous les chiffres passent en blanc, puis il revient à la couleur d\'état en 450 ms. Le delta et la jauge se mettent à jour sans animation.',
  [['Déclencheur', 'Passage de la ligne ou d\'un secteur (iTOW GPS)'], ['Séquence', 'flash <code>liveFlashColors</code> 150 ms → fondu 450 ms (<code>live</code>, <code>standard</code>) vers <code>liveColors.faster / slower</code>'], ['Jauge delta', 'instantanée (24 graduations, 0,05 s chacune), 10 Hz max'], ['Réduire', 'pas de flash : fondu de 150 ms (<code>fast</code>) du fond neutre vers la couleur d\'état']], liveDemo)}
${block('best', '2 · Nouveau meilleur tour',
  'Fond violet « meilleur tour » 400 ms, badge ★ qui apparaît en échelle .6 → 1 (400 ms, <code>decel</code>), temps en blanc, puis retour au fond neutre. Annonce vocale en parallèle.',
  [['Déclencheur', 'Tour valide plus rapide que le record ou le meilleur de la session'], ['Séquence', 'flash <code>flash-best</code> 400 ms · étoile 400 ms <code>decel</code> · retour 450 ms'], ['Couleur', '<code>personalBest</code> ≠ <code>accent</code> (52° d\'écart de teinte)'], ['Réduire', 'badge ★ en fondu de 150 ms, fond inchangé']], bestDemo)}
${block('open', '3 · Ouverture d\'une session',
  'La carte monte de 24 px en fondu (250 ms, <code>decel</code>) ; chaque ligne de tour suit avec 12 ms de décalage ; la jauge de progression s\'allume graduation par graduation (100 ms chacune, 12 ms de décalage, total ≤ 400 ms).',
  [['Déclencheur', 'Touche d\'une carte de session (liste) ou de la fiche de circuit'], ['Séquence', 'carte 250 ms · lignes 250 ms, décalage 12 ms · voyants 100 ms par graduation'], ['Plafond', 'les 8 premières lignes seulement s\'animent'], ['Réduire', 'tout apparaît en fondu de 150 ms ; jauge pleine d\'un coup']], openDemo)}
${block('draw', '4 · Tracé qui se dessine',
  'Le tracé, déjà coloré par la vitesse, se dessine du départ à l\'arrivée, segment par segment.',
  [['Déclencheur', 'Ouverture de la carte d\'un tour, partage'], ['Durée', 'temps du tour ÷ 20, bornée 600–1200 ms (ici 42,3 s → 1200 ms)'], ['Courbe', 'linéaire (le tracé suit la distance)'], ['Réduire', 'tracé affiché d\'un coup, sans dessin']], drawDemo)}
<script>
document.querySelectorAll('.m-grid').forEach(g=>{});
function play(id){const g=document.getElementById('g-'+id);g.classList.remove('go');void g.offsetWidth;g.classList.add('go')}
document.querySelectorAll('[data-replay]').forEach(b=>b.onclick=()=>play(b.dataset.replay));
['flash','best','open','draw'].forEach(id=>play(id));
</script></body></html>`;
