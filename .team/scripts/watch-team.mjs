// Surveillance de l'équipe pour le lead : une ligne par nouveau compte-rendu STATUS dans
// .team/tasks/*.md, et une ligne quand un pane affiche « Usage limit reached ».
// Usage : node .team/scripts/watch-team.mjs
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const team = join(dirname(fileURLToPath(import.meta.url)), '..');
const tasks = join(team, 'tasks');
const seen = new Map();
const limited = new Set();
const statusCount = (f) => (readFileSync(join(tasks, f), 'utf8').match(/^STATUS:/gm) ?? []).length;
for (const f of readdirSync(tasks)) seen.set(f, statusCount(f));

function tick() {
  for (const f of readdirSync(tasks).filter((x) => x.endsWith('.md'))) {
    const n = statusCount(f);
    if (n > (seen.get(f) ?? 0)) {
      const text = readFileSync(join(tasks, f), 'utf8');
      const i = text.lastIndexOf('STATUS:');
      const block = text.slice(i).split('\n').slice(0, 2).join(' ');
      console.log(`[${f.replace('.md', '')}] ${block}`);
      seen.set(f, n);
    }
  }
  const panes = readFileSync(join(team, 'PANES.md'), 'utf8')
    .split('\n')
    .filter((l) => l.includes('surf-'));
  for (const line of panes) {
    const cells = line.split('|').map((c) => c.trim());
    const role = cells[1];
    const surf = cells.find((c) => c.startsWith('surf-'));
    let screen = '';
    try {
      screen = execFileSync('wmux', ['read-screen', '--surface', surf], { encoding: 'utf8' });
    } catch {
      continue;
    }
    const hit = /usage limit reached/i.test(screen);
    if (hit && !limited.has(role)) {
      console.log(`[${role}] LIMITE D'USAGE atteinte`);
      limited.add(role);
    } else if (!hit) limited.delete(role);
  }
}
setInterval(tick, 30000);
