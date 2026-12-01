import fs from 'node:fs';
import { launch, OUT } from './lib.mjs';
const [, , pat = 'sombre', prefix = '', out = 'sheet'] = process.argv;
const files = fs
  .readdirSync(OUT)
  .filter((f) => f.endsWith(`-${pat}.png`) && f.startsWith(prefix))
  .sort();
const html = `<body style="margin:0;background:#888;display:flex;flex-wrap:wrap;gap:6px;padding:6px;font:11px sans-serif">${files.map((f) => `<figure style="margin:0"><img src="file:///${OUT}/${f}" style="height:${f.includes('S07') ? 140 : 380}px"><figcaption>${f.replace(`-${pat}.png`, '')}</figcaption></figure>`).join('')}</body>`;
fs.writeFileSync(`${process.env.TEMP}/${out}.html`, html);
const b = await launch();
const p = await b.newPage({ viewport: { width: 1800, height: 900 } });
await p.goto(`file:///${process.env.TEMP.split('\\').join('/')}/${out}.html`);
await p.waitForTimeout(1500);
await p.screenshot({ path: `${process.env.TEMP}/${out}.png`, fullPage: true });
console.log(files.length, 'files');
await b.close();
