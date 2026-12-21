// Alerts when a source stays broken: a store, MeepleTracker, the sellers or the traders failing 3 checks
// in a row, and again once it works. Run after `npm run data`; reads the health in site.json.
//
//   node scripts/health.ts <out.json>
//
// Keeps the streaks in state/health.json. Writes a message for pipeline/send-email.js to <out.json>
// only when a source crosses the line either way. A check counts once: a rebuild that sees the same
// check time again doesn't add to the streak.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SiteData } from '../src/types.ts';

const ALERT_AFTER = 3;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATE = join(ROOT, 'state', 'health.json');
const out = process.argv[2];
if (!out) throw new Error('usage: health.ts <out.json>');

interface Streak { fails: number; lastChecked: string | null; alerted: boolean; note: string }
const site: SiteData = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'site.json'), 'utf8'));
const state: Record<string, Streak> = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};

const broken: string[] = [];
const fixed: string[] = [];
for (const source of site.health) {
    const s = state[source.name] ?? { fails: 0, lastChecked: null, alerted: false, note: '' };
    if (source.checked === s.lastChecked) continue; // no new check since the last look
    s.lastChecked = source.checked;
    if (source.ok) {
        if (s.alerted) fixed.push(source.name);
        Object.assign(s, { fails: 0, alerted: false, note: '' });
    } else {
        s.fails++;
        s.note = source.note;
        if (s.fails >= ALERT_AFTER && !s.alerted) {
            s.alerted = true;
            broken.push(`${source.name}: ${source.note || 'failing'} (${s.fails} checks in a row)`);
        }
    }
    state[source.name] = s;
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
