// The email that can't wait: what came in stock, and new used copies of games on your lists, in the
// runs since the last alert. Run by Deploy after every data run, so it goes out minutes after the check.
// Each line links straight to the store or the listing. The rest waits for the morning digest.
//
//   node scripts/alerts.ts <out.json>
//
// Writes the message for pipeline/send-email.js to <out.json>, or nothing when there is no news, and
// moves state/alerts.json on to the newest run. The workflow commits that only after the email went out.
// The first time (no state yet) it only remembers where the Feed is, so the history isn't emailed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { FeedEvent, FeedKind } from '../src/types.ts';
import { ROOT, byCanadaThenPrice, gameName, message, offerText, runsSince, type Section } from './email.ts';

const STATE = join(ROOT, 'state', 'alerts.json');
const out = process.argv[2];
if (!out) throw new Error('usage: alerts.ts <out.json>');

const URGENT: { kind: FeedKind; title: string }[] = [
    { kind: 'inStock', title: 'In stock' },
    { kind: 'listed', title: 'New used copies on BGG' },
];

const last: string | null = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')).lastRun : null;
const runs = runsSince(last);
const newest = runs[0]?.at ?? last;
mkdirSync(dirname(STATE), { recursive: true });
writeFileSync(STATE, JSON.stringify({ lastRun: newest }, null, 2) + '\n');
if (!last) {
    console.log(`First run: starting from ${newest}, nothing sent.`);
    process.exit(0);
}

const events = runs.flatMap(r => r.events);
const sections: Section[] = URGENT.map(({ kind, title }) => ({
    title,
    // One line per offer, so each links to its own store page or listing.
    lines: events.filter(e => e.kind === kind)
        .sort((a, b) => gameName(a.gameId).localeCompare(gameName(b.gameId)) || byCanadaThenPrice(a, b))
        .map((e: FeedEvent) => ({ href: e.url, text: `${gameName(e.gameId)}: ${offerText(e)}` })),
})).filter(s => s.lines.length);

if (!sections.length) {
    console.log(`Nothing urgent in ${runs.length} run(s) since ${last}.`);
    process.exit(0);
}
const games = [...new Set(events.filter(e => URGENT.some(u => u.kind === e.kind)).map(e => gameName(e.gameId)))];
const subject = `Board games: ${sections.map(s => s.title).join(' + ')}: ${games.slice(0, 3).join(', ')}${games.length > 3 ? ` +${games.length - 3}` : ''}`;
const msg = message(subject, sections);
writeFileSync(out, JSON.stringify(msg));
console.log(`${msg.subject}\n\n${msg.text}`);
