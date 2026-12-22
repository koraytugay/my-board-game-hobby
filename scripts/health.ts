// Alerts when a source stays broken: a store, MeepleTracker, the sellers or the traders failing 3 checks
// in a row or not succeeding for too long, and again once it works. Run after `npm run data`; reads the
// health in site.json. The rules are in src/lib/health.ts.
//
//   node scripts/health.ts <out.json>
//
// Keeps the streaks in state/health.json. Writes a message for pipeline/send-email.js to <out.json>
// only when a source crosses the line either way.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SiteData } from '../src/types.ts';
import { advance, type Streak } from '../src/lib/health.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATE = join(ROOT, 'state', 'health.json');
const out = process.argv[2];
if (!out) throw new Error('usage: health.ts <out.json>');

const site: SiteData = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'site.json'), 'utf8'));
const state: Record<string, Streak> = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};

const broken: string[] = [];
const fixed: string[] = [];
for (const source of site.health) {
    const { streak, event } = advance(state[source.name], source);
    state[source.name] = streak;
    if (event === 'fixed') fixed.push(source.name);
    if (event === 'broken') broken.push(`${source.name}: ${source.note || 'failing'}${source.stale ? '' : ` (${streak.fails} checks in a row)`}`);
}
mkdirSync(dirname(STATE), { recursive: true });
writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');

if (!broken.length && !fixed.length) {
    const failing = Object.entries(state).filter(([, s]) => s.fails > 0).map(([n, s]) => `${n} (${s.fails})`);
    console.log(failing.length ? `Failing, not alerted yet or already alerted: ${failing.join(', ')}` : 'All sources OK.');
    process.exit(0);
}
const subject = broken.length
    ? `Board games: ${broken.length} source${broken.length > 1 ? 's' : ''} broken${fixed.length ? `, ${fixed.length} working again` : ''}`
    : `Board games: ${fixed.join(', ')} working again`;
const text = [
    broken.length ? `Broken:\n${broken.map(b => `- ${b}`).join('\n')}` : '',
    fixed.length ? `Working again:\n${fixed.map(f => `- ${f}`).join('\n')}` : '',
    process.env.GITHUB_REPOSITORY ? `Runs: https://github.com/${process.env.GITHUB_REPOSITORY}/actions` : '',
].filter(Boolean).join('\n\n');
writeFileSync(out, JSON.stringify({ subject, text }));
console.log(`${subject}\n\n${text}`);
