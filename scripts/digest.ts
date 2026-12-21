// The daily email: the good news from the Feed since the last digest (in stock, price drops, new
// listings, new traders), the sellers tracked since then, and the games played. Run after `npm run data` and `npm run feed`.
//
//   node scripts/digest.ts <out.json>
//
// Writes the message for pipeline/send-email.js to <out.json>, or nothing when there is no news, and
// moves state/digest.json on to now. The workflow commits that only after the email went out.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FeedEntry, FeedEvent, FeedIndex, FeedKind, SiteData } from '../src/types.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FEED = join(ROOT, 'public', 'data', 'feed');
const STATE = join(ROOT, 'state', 'digest.json');
const out = process.argv[2];
if (!out) throw new Error('usage: digest.ts <out.json>');

const SECTIONS: { kind: FeedKind; title: string }[] = [
    { kind: 'inStock', title: 'In stock' },
    { kind: 'priceDown', title: 'Price drops' },
    { kind: 'listed', title: 'New listings on BGG' },
    { kind: 'trader', title: 'New traders' },
];

const site: SiteData = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'site.json'), 'utf8'));
const now = new Date();
const since: string = existsSync(STATE)
    ? JSON.parse(readFileSync(STATE, 'utf8')).lastSent
    : new Date(now.getTime() - 24 * 3600 * 1000).toISOString();

// Feed pages, newest first, until the runs are older than the last digest.
const index: FeedIndex = JSON.parse(readFileSync(join(FEED, 'index.json'), 'utf8'));
const events: FeedEvent[] = [];
pages: for (let n = 0; n < index.pages; n++) {
    const page: FeedEntry[] = JSON.parse(readFileSync(join(FEED, `${n}.json`), 'utf8'));
    for (const e of page) {
        if ('quiet' in e) { if (e.to <= since) break pages; continue; }
        if (e.at <= since) break pages;
        events.push(...e.events);
    }
}
const sinceDay = since.slice(0, 10);
// Plays have only a date: the days from the last digest's day up to yesterday. The last digest
// covered the days before its own, so no day is in two digests.
const today = now.toISOString().slice(0, 10);
const plays = site.plays.filter(p => p.date >= sinceDay && p.date < today);

const siteUrl = process.env.SITE_URL
    ?? (process.env.GITHUB_REPOSITORY ? `https://${process.env.GITHUB_REPOSITORY.split('/')[0]}.github.io/${process.env.GITHUB_REPOSITORY.split('/')[1]}/` : '');
const gameUrl = (id: string) => siteUrl ? `${siteUrl}#/game/${id}` : '';
const name = (id: string) => site.games[id]?.name ?? `Game ${id}`;
const money = (n: number | null) => n === null ? 'trade' : `$${n.toFixed(2)}`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** One line per game and kind: the cheapest offer first, Canada before abroad. */
function lines(kind: FeedKind): { href: string; text: string }[] {
    const byGame = new Map<string, FeedEvent[]>();
    for (const e of events.filter(e => e.kind === kind)) byGame.set(e.gameId, [...(byGame.get(e.gameId) ?? []), e]);
    return [...byGame].map(([id, list]) => {
        list.sort((a, b) => (a.country === 'CA' ? 0 : 1) - (b.country === 'CA' ? 0 : 1) || (a.price ?? 0) - (b.price ?? 0));
        const where = list.map(e => `${e.where}${e.country && e.country !== 'CA' ? ` (${e.country})` : ''} ${money(e.price)}${e.was !== null ? ` (was ${money(e.was)})` : ''}`);
        return { href: gameUrl(id), text: `${name(id)}: ${where.join(', ')}` };
    }).sort((a, b) => a.text.localeCompare(b.text));
}

const sections = SECTIONS.map(s => ({ ...s, lines: lines(s.kind) })).filter(s => s.lines.length);
const played = new Map<string, number>();
for (const p of plays) played.set(p.gameId, (played.get(p.gameId) ?? 0) + p.quantity);
const playLines = [...played].map(([id, n]) => ({ href: gameUrl(id), text: `${name(id)}${n > 1 ? ` × ${n}` : ''}` }));
if (playLines.length) sections.push({ kind: 'inStock', title: 'Played', lines: playLines });

// Sellers the sellers job started tracking since the last digest (local pickup sellers it found listing
// a wanted game): tracked-sellers.json now, against the version from before the last digest.
function newSellers(): { href: string; text: string }[] {
    const file = 'raw/tracked-sellers.json';
    const git = (...args: string[]) => spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const rev = git('rev-list', '-1', `--before=${since}`, 'HEAD', '--', file).stdout.trim();
    if (!rev) return []; // no history to compare with: don't call every seller new
    const names = (list: { username: string }[]) => new Set(list.map(s => s.username.toLowerCase()));
    const before = names(JSON.parse(git('show', `${rev}:${file}`).stdout || '[]'));
    const now: { username: string }[] = JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
    const listings = JSON.parse(readFileSync(join(ROOT, 'raw', 'sellers.json'), 'utf8')).sellers ?? {};
    return now.filter(s => !before.has(s.username.toLowerCase())).map(s => {
        const n = listings[s.username]?.listings?.length ?? 0;
        return { href: siteUrl ? `${siteUrl}#/market/sellers?seller=${encodeURIComponent(s.username)}` : '', text: `${s.username}: ${n} listing${n === 1 ? '' : 's'}` };
    });
}
const sellerLines = newSellers();
if (sellerLines.length) sections.push({ kind: 'listed', title: 'New sellers tracked', lines: sellerLines });

mkdirSync(dirname(STATE), { recursive: true });
writeFileSync(STATE, JSON.stringify({ lastSent: now.toISOString() }, null, 2) + '\n');

if (!sections.length) {
    console.log(`Nothing new since ${since}: no digest.`);
    process.exit(0);
}

const counts = sections.map(s => `${s.lines.length} ${s.title.toLowerCase()}`).join(' · ');
const subject = `Board games: ${counts}`;
const text = sections.map(s => `${s.title}\n${s.lines.map(l => `- ${l.text}`).join('\n')}`).join('\n\n')
    + (siteUrl ? `\n\nThe whole feed: ${siteUrl}#/feed` : '');
const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;font-size:14px;color:#16171B">`
    + sections.map(s => `<h3 style="margin:18px 0 6px">${esc(s.title)}</h3><ul style="margin:0;padding-left:18px">`
        + s.lines.map(l => `<li>${l.href ? `<a href="${l.href}">${esc(l.text)}</a>` : esc(l.text)}</li>`).join('') + '</ul>').join('')
    + (siteUrl ? `<p style="margin-top:18px"><a href="${siteUrl}#/feed">Open the feed</a></p>` : '')
    + '</div>';
writeFileSync(out, JSON.stringify({ subject, text, html }));
console.log(`${subject}\n\n${text}`);
