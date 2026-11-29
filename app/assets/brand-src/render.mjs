#!/usr/bin/env node
/**
 * Rasterises the brand SVG sources of this folder into the PNGs referenced by app.json.
 *
 *   node app/assets/brand-src/render.mjs
 *
 * No sharp / resvg in node_modules, so this uses CanvasKit (canvaskit-wasm, already installed as
 * a dependency of @shopify/react-native-skia) and a deliberately tiny SVG reader that supports
 * the subset used by the sources: <svg viewBox>, <g transform="translate() scale()">, <rect>
 * (rx), <circle>, <line>, <path d> with fill / stroke / stroke-width / stroke-linecap.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'images');
const require = createRequire(import.meta.url);
const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');

/** source → [output, size px] */
const JOBS = [
  ['icon.svg', 'icon.png', 1024],
  ['android-icon-foreground.svg', 'android-icon-foreground.png', 1024],
  ['android-icon-background.svg', 'android-icon-background.png', 1024],
  ['android-icon-monochrome.svg', 'android-icon-monochrome.png', 1024],
  ['splash-icon.svg', 'splash-icon.png', 1024],
  ['favicon.svg', 'favicon.png', 48],
];

function attrs(tag) {
  const a = {};
  for (const m of tag.matchAll(/([a-zA-Z0-9:-]+)="([^"]*)"/g)) a[m[1]] = m[2];
  return a;
}

function parseColor(ck, v) {
  if (!v || v === 'none') return null;
  const h = v.replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6), 16);
  const alpha = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
  return ck.Color((n >> 16) & 255, (n >> 8) & 255, n & 255, alpha);
}

function render(ck, svg, size) {
  const root = attrs(svg.match(/<svg[^>]*>/)[0]);
  const [, , vw] = (root.viewBox ?? `0 0 ${root.width} ${root.height}`).split(/\s+/).map(Number);
  const surface = ck.MakeSurface(size, size);
  const canvas = surface.getCanvas();
  canvas.clear(ck.TRANSPARENT);
  canvas.scale(size / vw, size / vw);

  const paints = (a) => {
    const list = [];
    const fill = parseColor(ck, a.fill ?? (a.stroke ? 'none' : '#000000'));
    if (fill) {
      const p = new ck.Paint();
      p.setAntiAlias(true);
      p.setStyle(ck.PaintStyle.Fill);
      p.setColor(fill);
      list.push(p);
    }
    const stroke = parseColor(ck, a.stroke);
    if (stroke) {
      const p = new ck.Paint();
      p.setAntiAlias(true);
      p.setStyle(ck.PaintStyle.Stroke);
      p.setStrokeWidth(Number(a['stroke-width'] ?? 1));
      p.setStrokeCap(
        a['stroke-linecap'] === 'round'
          ? ck.StrokeCap.Round
          : a['stroke-linecap'] === 'square'
            ? ck.StrokeCap.Square
            : ck.StrokeCap.Butt,
      );
      p.setStrokeJoin(a['stroke-linejoin'] === 'round' ? ck.StrokeJoin.Round : ck.StrokeJoin.Miter);
      p.setColor(stroke);
      list.push(p);
    }
    return list;
  };

  for (const m of svg.matchAll(/<(\/?)([a-z]+)([^>]*?)(\/?)>/g)) {
    const [, closing, name, rest] = m;
    if (name === 'svg') continue;
    if (name === 'g') {
      if (closing) {
        canvas.restore();
        continue;
      }
      canvas.save();
      const tr = attrs(rest).transform ?? '';
      for (const t of tr.matchAll(/(translate|scale)\(([^)]*)\)/g)) {
        const nums = t[2]
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        if (t[1] === 'translate') canvas.translate(nums[0], nums[1] ?? 0);
        else canvas.scale(nums[0], nums[1] ?? nums[0]);
      }
      continue;
    }
    if (closing) continue;
    const a = attrs(rest);
    for (const p of paints(a)) {
      if (name === 'rect') {
        const r = ck.XYWHRect(+a.x || 0, +a.y || 0, +a.width, +a.height);
        const rx = Number(a.rx ?? 0);
        if (rx > 0) canvas.drawRRect(ck.RRectXY(r, rx, rx), p);
        else canvas.drawRect(r, p);
      } else if (name === 'circle') {
        canvas.drawCircle(+a.cx, +a.cy, +a.r, p);
      } else if (name === 'line') {
        canvas.drawLine(+a.x1, +a.y1, +a.x2, +a.y2, p);
      } else if (name === 'path') {
        const path = ck.Path.MakeFromSVGString(a.d);
        canvas.drawPath(path, p);
        path.delete();
      }
      p.delete();
    }
  }
  const img = surface.makeImageSnapshot();
  const bytes = img.encodeToBytes();
  img.delete();
  surface.delete();
  return bytes;
}

const ck = await CanvasKitInit();
for (const [src, dst, size] of JOBS) {
  const svg = readFileSync(join(here, src), 'utf8');
  const png = render(ck, svg, size);
  writeFileSync(join(out, dst), png);
  console.log(`${src} → images/${dst} (${size}×${size}, ${png.length} B)`);
}
