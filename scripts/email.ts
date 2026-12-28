// What the emails share: the Feed's runs since a time, and turning lines into a message for
// pipeline/send-email.js. Used by alerts.ts (right after each run) and digest.ts (each morning).
// Run after `npm run data` and `npm run feed`.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRICE_LABELS, priceVerdict } from '../src/lib/games.ts';
import type { FeedEntry, FeedEvent, FeedIndex, FeedRun, SiteData } from '../src/types.ts';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FEED = join(ROOT, 'public', 'data', 'feed');

export const site: SiteData = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'site.json'), 'utf8'));

export const siteUrl = process.env.SITE_URL
    ?? (process.env.GITHUB_REPOSITORY ? `https://${process.env.GITHUB_REPOSITORY.split('/')[0]}.github.io/${process.env.GITHUB_REPOSITORY.split('/')[1]}/` : '');
export const gameUrl = (id: string) => siteUrl ? `${siteUrl}#/game/${id}` : '';
export const gameName = (id: string) => site.games[id]?.name ?? `Game ${id}`;
export const money = (n: number | null) => n === null ? 'trade' : `$${n.toFixed(2)}`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The Feed's runs after `since` (all of them without it), newest first. */
export function runsSince(since: string | null): FeedRun[] {
    const index: FeedIndex = JSON.parse(readFileSync(join(FEED, 'index.json'), 'utf8'));
    const runs: FeedRun[] = [];
    for (let n = 0; n < index.pages; n++) {
        const page: FeedEntry[] = JSON.parse(readFileSync(join(FEED, `${n}.json`), 'utf8'));
        for (const e of page) {
            if ('quiet' in e) { if (since && e.to <= since) return runs; continue; }
            if (since && e.at <= since) return runs;
            runs.push(e);
        }
    }
    return runs;
}

/** ", good price", against what BGG sellers ask for the game. */
function priceNote(e: FeedEvent): string {
    const verdict = priceVerdict(e, site.games[e.gameId]);
    return verdict ? `, ${PRICE_LABELS[verdict].toLowerCase()}` : '';
}

/** Where and how much: "401 Games $20.95", "Zatu Games (GB) $56.98 (was $46.36)". */
export const offerText = (e: FeedEvent) =>
    `${e.where}${e.country && e.country !== 'CA' ? ` (${e.country})` : ''} ${money(e.price)}${e.was !== null ? ` (was ${money(e.was)})` : ''}${priceNote(e)}`;

/** Canada first, then the cheapest. */
export const byCanadaThenPrice = (a: FeedEvent, b: FeedEvent) =>
    (a.country === 'CA' ? 0 : 1) - (b.country === 'CA' ? 0 : 1) || (a.price ?? 0) - (b.price ?? 0);

export interface Line { href: string; text: string }
export interface Section { title: string; lines: Line[] }

/** The message for send-email.js: plain text and HTML, with a link to the Feed at the end. */
export function message(subject: string, sections: Section[]): { subject: string; text: string; html: string } {
    const text = sections.map(s => `${s.title}\n${s.lines.map(l => `- ${l.text}${l.href ? `\n  ${l.href}` : ''}`).join('\n')}`).join('\n\n')
        + (siteUrl ? `\n\nThe whole feed: ${siteUrl}#/feed` : '');
    const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;font-size:14px;color:#16171B">`
        + sections.map(s => `<h3 style="margin:18px 0 6px">${esc(s.title)}</h3><ul style="margin:0;padding-left:18px">`
            + s.lines.map(l => `<li style="margin:3px 0">${l.href ? `<a href="${l.href}">${esc(l.text)}</a>` : esc(l.text)}</li>`).join('') + '</ul>').join('')
        + (siteUrl ? `<p style="margin-top:18px"><a href="${siteUrl}#/feed">Open the feed</a></p>` : '')
        + '</div>';
    return { subject, text, html };
}
