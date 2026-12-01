// Composants des maquettes « Cockpit » : fonctions qui renvoient du HTML, avec les classes de .design/system et les jetons de tokens.css.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
const iconDir = path.join(here, '../icons');
export const ICONS = {};
for (const f of fs.readdirSync(iconDir).filter((x) => x.endsWith('.svg')).sort()) {
  ICONS[f.replace('.svg', '')] = fs.readFileSync(path.join(iconDir, f), 'utf8').replace(/^.*?stroke-linejoin="miter">/s, '').replace('</svg>', '').trim();
}
export const ic = (n, cls = 'i', style = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"${style ? ` style="${style}"` : ''}>${ICONS[n] || ''}</svg>`;
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const fr = (n, d = 3) => n.toFixed(d).replace('.', ',');
export const sgn = (n, d = 3) => (n < 0 ? '−' : '+') + fr(Math.abs(n), d);
export const lapT = (s) => { const m = Math.floor(s / 60); return `${m}:${fr(s - m * 60, 3).padStart(6, '0')}`; };

/* ---------- jauge segmentée ---------- */
export const gauge = (n, lit, c, cls = '') => `<div class="gauge ${cls}" style="--c:var(${c})" role="img">${Array.from({ length: n }, (_, i) => `<i class="${lit(i) ? 'on' : ''}"></i>`).join('')}</div>`;
export const deltaGauge = (d, cls = '') => {
  const on = Math.min(12, Math.round(Math.abs(d) / 0.05));
  const lit = d < 0 ? (i) => i >= 12 && i < 12 + on : (i) => i < 12 && i >= 12 - on;
  return gauge(24, d === 0 ? () => false : lit, d < 0 ? '--faster' : '--slower', cls);
};
export const level = (n, on, c, cls = '') => gauge(n, (i) => i < on, c, cls);

/* ---------- briques ---------- */
export const btn = (label, kind = 'primary', o = {}) => {
  const k = { primary: 'b-primary', secondary: 'b-secondary', danger: 'b-danger' }[kind];
  const inner = o.loading ? `<span class="spin"></span>${esc(label)}` : `${o.icon ? ic(o.icon) : ''}${esc(label)}`;
  return `<button class="btn ${k} ${o.disabled ? 'disabled' : ''} ${o.error ? 'error' : ''} ${o.pressed ? 'pressed' : ''}" ${o.go ? `data-go="${o.go}"` : ''} style="${o.block !== false ? 'width:100%;' : ''}${o.style || ''}">${inner}</button>`;
};
export const ibtn = (icon, label, o = {}) => `<button class="btn b-secondary ibtn" aria-label="${esc(label)}" ${o.go ? `data-go="${o.go}"` : ''}>${ic(icon)}</button>`;
export const field = (label, value, o = {}) => `<div class="field ${o.focus ? 'focus' : ''} ${o.err ? 'err' : ''} ${o.dis ? 'dis' : ''}" style="width:100%"><label class="label">${esc(label)}</label><div style="position:relative"><input value="${esc(value || '')}" ${value ? '' : `placeholder="${esc(o.ph || '')}"`} ${o.dis ? 'disabled' : ''} ${o.type ? `type="${o.type}"` : ''} style="width:100%"/>${o.trail ? `<span class="fld-trail">${esc(o.trail)}</span>` : ''}</div>${o.msg ? `<span class="msg">${o.err ? '▲ ' : ''}${esc(o.msg)}</span>` : ''}</div>`;
export const toggle = (on) => `<span class="toggle ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}"></span>`;
export const seg = (items, active, gos = []) => `<div class="seg" style="display:flex">${items.map((x, i) => `<button class="${i === active ? 'on' : ''}" style="flex:1" ${gos[i] ? `data-go="${gos[i]}"` : ''}>${esc(x)}</button>`).join('')}</div>`;
export const chip = (label, on, icon) => `<span class="chip ${on ? 'on' : ''}">${on && icon !== false ? ic('check') : icon ? ic(icon) : ''}${esc(label)}</span>`;
export const badge = (label, color) => `<span class="badge" style="color:var(--${color})">${esc(label)}</span>`;
export const best = () => badge('★ Meilleur tour', 'personalBest');
export const label = (t, s = '') => `<div class="label" style="${s}">${esc(t)}</div>`;
export const cap = (t, s = '') => `<div class="caption" style="${s}">${t}</div>`;
export const card = (inner, s = '', go = '') => `<div class="card" ${go ? `data-go="${go}"` : ''} style="${s}">${inner}</div>`;
export const hr = '<div style="height:1px;background:var(--border)"></div>';
export const sp = (n = 8) => `<div style="height:${n}px;flex:none"></div>`;
export const flex = (inner, s = '') => `<div style="display:flex;${s}">${inner}</div>`;

export const toast = (kind, text) => {
  const m = { ok: ['check', 'faster'], warn: ['warning', 'warning'], err: ['close', 'danger'] }[kind];
  return `<div class="toast" style="width:auto"><span style="color:var(--${m[1]});display:flex">${ic(m[0])}</span><span>${esc(text)}</span></div>`;
};
export const emptyState = (icon, title, text, action, go = '', second = '') => `<div class="empty" style="width:auto;padding:32px 16px">${ic(icon)}<div style="font:600 17px/22px var(--f-text);margin:12px 0 4px">${esc(title)}</div><p class="caption" style="margin:0 0 16px">${esc(text)}</p>${action ? btn(action, 'primary', { go }) : ''}${second ? `<div style="height:8px"></div>${btn(second, 'secondary')}` : ''}</div>`;
export const skel = (w, h, s = '') => `<div class="sk" style="width:${w};height:${h}px;${s}"></div>`;

/* ---------- navigation ---------- */
export const TABS = [['chrono', 'Piste', 'S05a'], ['flag', 'Sessions', 'S06c'], ['track', 'Circuits', 'S12b'], ['settings', 'Réglages', 'S16a']];
export const tabbar = (active) => `<nav class="tabbar" style="width:auto">${TABS.map(([i, l, go], k) => `<div class="tab ${k === active ? 'on' : ''}" data-go="${go}">${ic(i)}<span>${l}</span></div>`).join('')}</nav>`;
export const topbar = (title, o = {}) => `<div class="topbar">${o.back === false ? '<span style="width:44px"></span>' : `<button class="btn b-secondary ibtn bare" aria-label="Retour" ${o.back ? `data-go="${o.back}"` : ''}>${ic('chevronLeft')}</button>`}<div class="tb-title">${esc(title)}</div>${o.right || '<span style="width:44px"></span>'}</div>`;
export const display = (t, sub = '') => `<div style="padding:8px 0 4px"><div class="disp">${esc(t)}</div>${sub ? `<div class="caption">${sub}</div>` : ''}</div>`;
export const stepper = (n, total, labelText) => `<div class="stepper"><div class="caption" style="flex:none">${labelText || `Étape ${n} sur ${total}`}</div>${level(total, n, '--accent', 'sm')}</div>`;

export const row = (icon, title, sub, o = {}) => `<div class="lrow" ${o.go ? `data-go="${o.go}"` : ''}>${icon ? `<span class="lr-ic">${ic(icon)}</span>` : ''}<div class="lr-t"><div class="lr-title">${esc(title)}</div>${sub ? `<div class="caption">${sub}</div>` : ''}</div>${o.right !== undefined ? o.right : ic('chevronRight', 'i', 'color:var(--textFaint)')}</div>`;
export const group = (title, rows, s = '') => `${title ? label(title, 'padding:12px 0 6px') : ''}<div class="card" style="padding:0;${s}">${rows.join('<div style="height:1px;background:var(--border);margin:0 12px"></div>')}</div>`;

/* ---------- données de démonstration ---------- */
export const LAPS = [
  [1, 44.102, 'Sortie'], [2, 43.377], [3, 42.318, 'best'], [4, 42.901], [5, 43.020], [6, 42.744], [7, 43.611, 'inv'], [8, 42.689],
];
export const BEST = 42.318;

/* ---------- tracé ---------- */
const N = 140;
const pts = Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * Math.PI * 2; return [100 + 70 * Math.cos(a) + 22 * Math.cos(3 * a), 70 + 42 * Math.sin(a) + 14 * Math.sin(2 * a)]; });
const kAt = (i) => Math.min(7, Math.max(1, Math.round(4 + 3 * Math.sin((i / N) * Math.PI * 4))));
export const trace = (w, h, o = {}) => {
  const upto = o.upto ?? N;
  let s = '';
  for (let i = 0; i < Math.min(upto, N); i++) s += `<line x1="${pts[i][0].toFixed(1)}" y1="${pts[i][1].toFixed(1)}" x2="${pts[i + 1][0].toFixed(1)}" y2="${pts[i + 1][1].toFixed(1)}" stroke="var(--speed-${kAt(i)})" stroke-width="${o.sw || 5}" stroke-linecap="round"${o.dash ? ' opacity=".9"' : ''}/>`;
  let ex = '';
  if (o.sectors) [[N * 0.33, 1], [N * 0.66, 2]].forEach(([k, n]) => { const p = pts[Math.round(k)]; ex += `<circle cx="${p[0]}" cy="${p[1]}" r="7" fill="var(--surface)" stroke="var(--sector-${n + 1})" stroke-width="3"/><text x="${p[0]}" y="${p[1] + 3.5}" font-size="9" font-weight="700" text-anchor="middle" fill="var(--text)" font-family="var(--f-text)">${n + 1}</text>`; });
  const p0 = pts[0];
  ex += `<rect x="${p0[0] - 2}" y="${p0[1] - 10}" width="4" height="20" fill="var(--text)"/>`;
  if (o.cursor !== undefined) { const p = pts[o.cursor]; ex += `<circle cx="${p[0]}" cy="${p[1]}" r="6" fill="var(--text)" stroke="var(--bg)" stroke-width="2"/>`; }
  if (o.trace2) { let d = ''; pts.forEach((p, i) => { d += (i ? 'L' : 'M') + (p[0] + 3).toFixed(1) + ' ' + (p[1] + 4 + 3 * Math.sin(i / 9)).toFixed(1); }); ex += `<path d="${d}" fill="none" stroke="var(--text)" stroke-width="2.5" stroke-dasharray="1 5" stroke-linecap="round"/>`; }
  return `<svg viewBox="0 0 200 140" width="${w}" height="${h}" role="img" aria-label="Tracé coloré par la vitesse">${s}${ex}</svg>`;
};
export const legend = () => `<div style="display:flex;align-items:center;gap:6px"><span class="caption">lent</span>${[1, 2, 3, 4, 5, 6, 7].map((i) => `<i style="flex:1;height:8px;background:var(--speed-${i});display:block"></i>`).join('')}<span class="caption">rapide</span></div>`;
export const mapBg = (w, h, inner) => `<div class="mapbox" style="width:${w};height:${h}px"><svg class="mapgrid" viewBox="0 0 200 140" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30 L200 52 M0 112 L200 96 M46 0 L58 140 M150 0 L138 140" stroke="var(--border)" stroke-width="2" fill="none"/><path d="M0 70 L200 80" stroke="var(--border)" stroke-width="1" fill="none"/><rect x="70" y="4" width="26" height="16" fill="var(--surface)" opacity=".5"/><rect x="152" y="104" width="30" height="20" fill="var(--surface)" opacity=".5"/></svg>${inner}</div>`;

/* ---------- graphes ---------- */
const prof = (x) => { let v = 0.92; [[.12,.55],[.3,.4],[.5,.65],[.68,.35],[.88,.5]].forEach(([c,d]) => { const t = x - c; v -= d * (t < 0 ? Math.max(0, 1 + t / .04) : Math.max(0, 1 - t / .11)); }); return Math.max(.08, v + 0.015 * Math.sin(x * 90)); };
export const speedChart = (W = 340, H = 110, cursor) => {
  let s = '', px = 0, py = 0;
  for (let i = 0; i < 120; i++) { const v = prof(i / 119); const x = (i * W) / 119, y = H - 8 - v * (H - 16), k = Math.min(7, Math.max(1, Math.round(1 + v * 6))); if (i) s += `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--speed-${k})" stroke-width="3" stroke-linecap="round"/>`; px = x; py = y; }
  const cur = cursor ? `<line x1="${cursor}" x2="${cursor}" y1="0" y2="${H}" stroke="var(--text)" stroke-width="1.5"/><circle cx="${cursor}" cy="${H - 8 - prof(cursor / W) * (H - 16)}" r="5" fill="var(--text)" stroke="var(--bg)" stroke-width="2"/>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Vitesse selon la distance"><line x1="0" x2="${W}" y1="${H - 4}" y2="${H - 4}" stroke="var(--border)"/>${s}${cur}</svg>`;
};
export const deltaChart = (W = 340, H = 110, two = false) => {
  let d = '', d2 = '';
  for (let i = 0; i < 70; i++) { const v = 0.28 * (i / 70) * Math.sin((i / 70) * 7.3) + 0.06 * Math.sin(i * 0.9) * (i / 70); const x = (i * W) / 69, y = H / 2 - v * H * 1.3; d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); const w2 = 0.2 * (i / 70) * Math.sin((i / 70) * 5.1 + 1); d2 += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (H / 2 - w2 * H * 1.3).toFixed(1); }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Écart cumulé"><rect x="0" y="0" width="${W}" height="${H / 2}" fill="var(--faster)" opacity=".12"/><rect x="0" y="${H / 2}" width="${W}" height="${H / 2}" fill="var(--slower)" opacity=".12"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="var(--textFaint)" stroke-dasharray="4 4"/><path d="${d}" fill="none" stroke="var(--text)" stroke-width="2.5"/>${two ? `<path d="${d2}" fill="none" stroke="var(--textDim)" stroke-width="2" stroke-dasharray="2 4"/>` : ''}</svg>`;
};
export const gChart = (S = 150) => {
  let gs = '';
  for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 6; gs += `<circle cx="${(75 + Math.cos(a) * (18 + i * 0.35) * Math.cos(i * 0.2)).toFixed(1)}" cy="${(75 + Math.sin(a) * (10 + i * 0.3)).toFixed(1)}" r="1.8" fill="var(--accent)"/>`; }
  return `<svg viewBox="0 0 150 150" width="${S}" height="${S}" role="img" aria-label="Cercle d'adhérence"><circle cx="75" cy="75" r="64" fill="none" stroke="var(--border)"/><circle cx="75" cy="75" r="32" fill="none" stroke="var(--border)"/><line x1="8" x2="142" y1="75" y2="75" stroke="var(--border)"/><line x1="75" x2="75" y1="8" y2="142" stroke="var(--border)"/>${gs}</svg>`;
};
export const progressChart = (W = 340, H = 100) => {
  const v = [43.9, 43.6, 43.4, 43.5, 43.0, 42.8, 42.5, 42.318];
  const mn = 42, mx = 44;
  const P = v.map((x, i) => [8 + (i * (W - 16)) / (v.length - 1), 8 + ((x - mn) / (mx - mn)) * (H - 24)]);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Meilleur tour de chaque session"><line x1="0" x2="${W}" y1="${H - 6}" y2="${H - 6}" stroke="var(--border)"/><path d="${P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>${P.map((p, i) => `<rect x="${p[0] - 4}" y="${p[1] - 4}" width="8" height="8" fill="${i === P.length - 1 ? 'var(--personalBest)' : 'var(--surface)'}" stroke="${i === P.length - 1 ? 'var(--personalBest)' : 'var(--accent)'}" stroke-width="2"/>`).join('')}</svg>`;
};

/* ---------- cartes / cellules ---------- */
export const tile = (l, v, u, sub, subColor) => `<div class="card tile" style="width:auto;flex:1">${label(l)}<span class="num nm">${v}${u ? ` <small class="caption">${u}</small>` : ''}</span>${sub ? `<span class="caption" style="color:var(--${subColor || 'textDim'})">${sub}</span>` : ''}</div>`;
export const sessionCard = (name, date, meta, time, o = {}) => `<div class="card sess" style="width:auto" ${o.go ? `data-go="${o.go}"` : ''}><div class="row"><h3>${esc(name)}</h3><span class="caption">${esc(date)}</span></div><div class="caption">${esc(meta)}</div><div style="display:flex;gap:12px;align-items:flex-end"><div style="flex:1;display:flex;flex-direction:column;gap:4px;align-items:flex-start"><div class="label">Meilleur</div><div class="num nm">${time}</div>${o.pb ? best() : ''}</div><div style="width:84px;height:58px;flex:none">${trace(84, 58, { sw: 6 })}</div></div></div>`;
export const lapRow = (n, t, k, i) => `<div class="lap ${k === 'best' ? 'best' : ''} ${k === 'sel' ? 'sel' : ''}"><span class="num ns" style="color:var(--textDim)">${n}</span><span class="num ns" ${k === 'inv' ? 'style="color:var(--textFaint);text-decoration:line-through"' : ''}>${lapT(t)}</span><span>${k === 'best' ? badge('★', 'personalBest') : k === 'inv' ? '<span class="caption" style="color:var(--warning)">▲ Invalide</span>' : `<span class="caption" style="color:var(--${t > BEST + 0.4 ? 'slower' : 'faster'})">${t > BEST + 0.4 ? '▼ +' : '▲ +'}${fr(t - BEST)}</span>`}</span></div>`;
export const lapList = (sel = -1) => `<div class="card laps" style="width:auto">${LAPS.map(([n, t, k], i) => lapRow(n, t, i === sel ? 'sel' : k === 'Sortie' ? '' : k, i)).join('')}</div>`;

/* ---------- cadres ---------- */
export const statusBar = () => `<div class="sbar"><span>9:41</span><span class="sb-r">${level(4, 4, '--text', 'xs')}${level(5, 4, '--text', 'xs')}</span></div>`;
export const phone = (inner, o = {}) => `<div class="phone ${o.land ? 'land' : ''}" ${o.theme ? `data-theme="${o.theme}"` : ''}>${o.land ? '' : statusBar()}<div class="scr ${o.pad === false ? 'nopad' : ''}">${inner}</div>${o.tab !== undefined ? tabbar(o.tab) : ''}${o.land ? '' : '<div class="home"><i></i></div>'}${o.overlay || ''}</div>`;
export const sheetOverlay = (inner) => `<div class="scrim"><div class="sheet" style="width:auto;position:absolute;left:0;right:0;bottom:0"><div class="grab"></div>${inner}<div style="height:24px"></div></div></div>`;
