// Captures PNG de chaque frame (Edge/Chrome headless) dans png/. Usage : node .design/mockups/shot.mjs [filtre]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const browser = [process.env.BROWSER, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => p && fs.existsSync(p));
const frames = JSON.parse(fs.readFileSync(path.join(here, 'frames.json'), 'utf8')).filter((f) => !process.argv[2] || f.name.includes(process.argv[2]));
fs.mkdirSync(path.join(here, 'png'), { recursive: true });
let i = 0, fail = 0;
const run = (f) => new Promise((res) => {
  const out = path.join(here, 'png', f.name + '.png');
  const args = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--force-device-scale-factor=${f.dpr || 1}`, `--window-size=${f.w},${f.h}`, '--virtual-time-budget=5000', `--screenshot=${out}`, pathToFileURL(path.join(here, 'frames', f.name + '.html')).href];
  const p = spawn(browser, args, { stdio: 'ignore' });
  p.on('exit', () => { if (!fs.existsSync(out)) { fail++; console.log('KO', f.name); } res(); });
});
const worker = async () => { while (i < frames.length) { const f = frames[i++]; await run(f); } };
await Promise.all(Array.from({ length: 6 }, worker));
console.log('png', frames.length - fail, '/', frames.length);
