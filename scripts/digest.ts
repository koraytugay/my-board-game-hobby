// The morning email: what doesn't sell out in an hour, since the last digest: price drops, new traders,
// the sellers tracked since then, and the games played. In stock and new used copies go out right after
// each run instead (alerts.ts). Run after `npm run data` and `npm run feed`.
//
//   node scripts/digest.ts <out.json>
//
// Writes the message for pipeline/send-email.js to <out.json>, or nothing when there is no news, and
// moves state/digest.json on to now. The workflow commits that only after the email went out.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { FeedEvent, FeedKind } from '../src/types.ts';
import { ROOT, byCanadaThenPrice, gameName, gameUrl, message, offerText, runsSince, site, siteUrl, type Line, type Section } from './email.ts';

const STATE = join(ROOT, 'state', 'digest.json');
const out = process.argv[2];
if (!out) throw new Error('usage: digest.ts <out.json>');

const KINDS: { kind: FeedKind; title: string }[] = [
    { kind: 'priceDown', title: 'Price drops' },
    { kind: 'trader', title: 'New traders' },
];

const now = new Date();
const since: string = existsSync(STATE)
    ? JSON.parse(readFileSync(STATE, 'utf8')).lastSent
    : new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
const events = runsSince(since).flatMap(r => r.events);

/** One line per game: its offers, Canada first, then the cheapest. */
function lines(kind: FeedKind): Line[] {
    const byGame = new Map<string, FeedEvent[]>();
    for (const e of events.filter(e => e.kind === kind)) byGame.set(e.gameId, [...(byGame.get(e.gameId) ?? []), e]);
    return [...byGame].map(([id, list]) => ({ href: gameUrl(id), text: `${gameName(id)}: ${list.sort(byCanadaThenPrice).map(offerText).join(', ')}` }))
        .sort((a, b) => a.text.localeCompare(b.text));
}
const sections: Section[] = KINDS.map(k => ({ title: k.title, lines: lines(k.kind) })).filter(s => s.lines.length);

// Sellers the sellers job started tracking since the last digest (local pickup sellers it found listing
// a wanted game): tracked-sellers.json now, against the version from before the last digest.
function newSellers(): Line[] {
    const file = 'raw/tracked-sellers.json';
    const git = (...args: string[]) => spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const rev = git('rev-list', '-1', `--before=${since}`, 'HEAD', '--', file).stdout.trim();
    if (!rev) return []; // no history to compare with: don't call every seller new
    const names = (list: { username: string }[]) => new Set(list.map(s => s.username.toLowerCase()));
    const before = names(JSON.parse(git('show', `${rev}:${file}`).stdout || '[]'));
    const current: { username: string }[] = JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
    const listings = JSON.parse(readFileSync(join(ROOT, 'raw', 'sellers.json'), 'utf8')).sellers ?? {};
    return current.filter(s => !before.has(s.username.toLowerCase())).map(s => {
        const n = listings[s.username]?.listings?.length ?? 0;
        return { href: siteUrl ? `${siteUrl}#/market/sellers?seller=${encodeURIComponent(s.username)}` : '', text: `${s.username}: ${n} listing${n === 1 ? '' : 's'}` };
    });
}
const sellerLines = newSellers();
if (sellerLines.length) sections.push({ title: 'New sellers tracked', lines: sellerLines });

// Plays have only a date: the days from the last digest's day up to yesterday. The last digest
// covered the days before its own, so no day is in two digests.
const today = now.toISOString().slice(0, 10);
const played = new Map<string, number>();
for (const p of site.plays.filter(p => p.date >= since.slice(0, 10) && p.date < today)) played.set(p.gameId, (played.get(p.gameId) ?? 0) + p.quantity);
const playLines = [...played].map(([id, n]) => ({ href: gameUrl(id), text: `${gameName(id)}${n > 1 ? ` × ${n}` : ''}` }));
if (playLines.length) sections.push({ title: 'Played', lines: playLines });

mkdirSync(dirname(STATE), { recursive: true });
writeFileSync(STATE, JSON.stringify({ lastSent: now.toISOString() }, null, 2) + '\n');

if (!sections.length) {
    console.log(`Nothing new since ${since}: no digest.`);
    process.exit(0);
}
const msg = message(`Board games: ${sections.map(s => `${s.lines.length} ${s.title.toLowerCase()}`).join(' · ')}`, sections);
writeFileSync(out, JSON.stringify(msg));
console.log(`${msg.subject}\n\n${msg.text}`);
