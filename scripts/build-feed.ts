// Builds the Feed page from the history of the data runs: every commit of a data job is one run. Each
// run's data files are put through the same rules as build-data.ts (buildOffers), and the offers are
// compared with the run before: what came in stock, went out of stock, got cheaper, was listed, sold,
// or put up for trade. Something gone and back within 36 hours is a blip and is dropped.
//
//   node scripts/build-feed.ts                 the archive + this repo's history of raw/
//   node scripts/build-feed.ts --archive <old repo>
//                                              saves the old repo's runs to state/feed-archive.json, once
//
// Writes public/data/feed/index.json and public/data/feed/<n>.json (page 0 is the newest), which the
// Feed page loads one at a time with "Load more".
// The games and their lists are today's, so a change shows on the game as it is now.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FeedEvent, FeedIndex, FeedRun, Offer, ListKey } from '../src/types.ts';
import { buildGames, buildOffers, onlyTradeWanted, setRawReader, type Availability } from './build-data.ts';
import { buyerEvents, diffBuyers, diffOffers, dropBlips, foldQuiet, jobName, paginate } from '../src/lib/feed.ts';
import { ignoredUsers } from '../pipeline/lib/ignored-users.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'data', 'feed');
const ARCHIVE = join(ROOT, 'state', 'feed-archive.json');
const CACHE = join(ROOT, '.cache', 'feed.json');
const PAGE_SIZE = 20;

// availability-liketohave.json: only in the old repo's history (Like to Have is MeepleTracker-only now).
const FILES = ['availability.json', 'availability-liketohave.json', 'meepletracker.json', 'boardgameprices.json', 'fortrade.json', 'skipped-sellers.json', 'buyers.json'];
/** Buyers (people who want a game you're selling) are news from here on: the runs before only found them. */
const BUYERS_SINCE = '2026-12-22T22:00:00Z';
/** The files each offer source is built from: a source with a file seen for the first time has nothing to compare with. */
const SOURCE_FILES: Record<Offer['source'], string[]> = {
    store: ['availability.json', 'availability-liketohave.json'],
    bggMarket: ['availability.json', 'availability-liketohave.json'],
    seller: [],     // only in the archive: sellers whose every listing used to be fetched
    trader: ['fortrade.json'],
    meepletracker: ['meepletracker.json'],
    boardgameprices: ['boardgameprices.json'],
};
/** Lists a game has to be on for a used listing of it to be news. */
const LISTING_LISTS: ListKey[] = ['wantToBuy', 'wantInTrade', 'likeToHave', 'thinkingAbout', 'wantToPlay'];

function git(repo: string, ...args: string[]): string {
    const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout;
}

// Today's games, from raw/ as it is now.
const games = buildGames();
const snapshot = new Map<string, unknown>();
setRawReader(file => snapshot.get(file));

/**
 * What this repo's history has been turned into, so the next build only replays new commits (the workflows
 * keep it between runs; without it the whole history is replayed). The runs here aren't yet filtered by
 * today's games.
 */
interface Cache { key: string; head: string; offers: Offer[]; runs: FeedRun[] }

/** Anything that changes what an old commit turns into: the rules, and which games get no store offers. */
function cacheKey(): string {
    const hash = createHash('sha256');
    for (const file of ['scripts/build-data.ts', 'scripts/build-feed.ts', 'src/stores.ts', 'src/stores.json', 'src/lib/feed.ts', 'src/lib/games.ts']) {
        hash.update(readFileSync(join(ROOT, file)));
    }
    hash.update(Object.values(games).filter(onlyTradeWanted).map(g => g.id).sort().join());
    return hash.digest('hex');
}

function readCache(repo: string, key: string): Cache | null {
    try {
        const cache: Cache = JSON.parse(readFileSync(CACHE, 'utf8'));
        const ancestor = spawnSync('git', ['-C', repo, 'merge-base', '--is-ancestor', cache.head, 'HEAD']).status === 0;
        return cache.key === key && ancestor ? cache : null;
    } catch {
        return null;
    }
}

/** A file as a commit had it, parsed; undefined when it wasn't there or isn't JSON. */
function fileAt(repo: string, hash: string, path: string): unknown {
    const r = spawnSync('git', ['-C', repo, 'show', `${hash}:${path}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    try { return r.status === 0 ? JSON.parse(r.stdout) : undefined; } catch { return undefined; }
}

/** The runs in a repo's history of the data files, which sit in `dir` ('' for the old repo's root). */
function historyRuns(repo: string, dir: string, cache: Cache | null = null): { runs: FeedRun[]; offers: Offer[]; commits: number } {
    const paths = FILES.map(f => dir + f);
    const range = cache ? [`${cache.head}..HEAD`] : [];
    const log = git(repo, 'log', '--reverse', '--format=>%H%x09%cI%x09%s', '--name-only', ...range, '--', ...paths);
    const commits: { hash: string; at: string; subject: string; files: string[] }[] = [];
    for (const line of log.split('\n')) {
        if (line.startsWith('>')) {
            const [hash, at, subject] = line.slice(1).split('\t');
            commits.push({ hash, at: new Date(at).toISOString(), subject, files: [] });
        } else if (paths.includes(line.trim())) commits[commits.length - 1].files.push(line.trim().slice(dir.length));
    }

    snapshot.clear();
    let before: Offer[] = cache?.offers ?? [];
    if (cache && commits.length) {
        for (const file of FILES) {
            const parsed = fileAt(repo, cache.head, dir + file);
            if (parsed !== undefined) snapshot.set(file, parsed);
        }
    }
    const runs: FeedRun[] = [...(cache?.runs ?? [])];
    // Today's ignore list, so ignoring someone never shows as "buyer gone".
    const ignored = ignoredUsers();
    let buyersBefore = buyerEvents(snapshot.get('buyers.json'), ignored);
    for (const c of commits) {
        const fresh = new Set<string>();
        for (const file of c.files) {
            if (!snapshot.has(file)) fresh.add(file);
            const parsed = fileAt(repo, c.hash, dir + file);
            if (parsed === undefined) snapshot.delete(file); else snapshot.set(file, parsed);
        }
        const after = buildOffers(games, Date.parse(c.at));
        const job = jobName(c.subject);
        // Manual commits (a store removed, dates reset, the first import) only move the baseline: they are not news.
        if (job) {
            // Store checks that failed this run tell us nothing about stock.
            const failed = new Set<string>();
            for (const file of SOURCE_FILES.store) {
                for (const [id, stores] of Object.entries((snapshot.get(file) as Availability | undefined) ?? {})) {
                    for (const [key, entry] of Object.entries(stores)) if (entry.lastCheckSuccess === false) failed.add(`stock|${key}|${id}`);
                }
            }
            // A BoardGamePrices offer hides behind the same store's offer from our own check, and comes back without it.
            // Neither is news: only what a BoardGamePrices run itself changed.
            const reshuffled = (o: Offer) => o.source === 'boardgameprices' && !c.files.includes('boardgameprices.json');
            const events = diffOffers(before, after, (key, o) => failed.has(key) || reshuffled(o) || SOURCE_FILES[o.source].some(f => fresh.has(f)));
            if (c.files.includes('buyers.json') && !fresh.has('buyers.json') && c.at >= BUYERS_SINCE) {
                events.push(...diffBuyers(buyersBefore, buyerEvents(snapshot.get('buyers.json'), ignored)));
            }
            runs.push({ at: c.at, job, events });
        }
        before = after;
        if (c.files.includes('buyers.json')) buyersBefore = buyerEvents(snapshot.get('buyers.json'), ignored);
    }
    return { runs, offers: before, commits: commits.length };
}

/** Only changes to games I know, and listings only of games I want. Judged by today's lists. */
function isNews(e: FeedEvent): boolean {
    const game = games[e.gameId];
    if (!game) return false;
    return (e.source !== 'seller' && e.source !== 'bggMarket') || game.lists.some(l => LISTING_LISTS.includes(l));
}
const filterNews = (runs: FeedRun[]) => runs.map(r => ({ ...r, events: r.events.filter(isNews) }));

/** Without the users ignored today: old commits are replayed with the ignore list they had then. */
function withoutIgnored(runs: FeedRun[]): FeedRun[] {
    const ignored = ignoredUsers();
    const theirs = (e: FeedEvent) => e.source !== 'store' && e.source !== 'meepletracker' && e.source !== 'boardgameprices' && ignored.has(e.where.toLowerCase());
    return runs.map(r => ({ ...r, events: r.events.filter(e => !theirs(e)) }));
}

const started = Date.now();
const archiveAt = process.argv.indexOf('--archive');
if (archiveAt !== -1) {
    const repo = resolve(process.argv[archiveAt + 1] ?? join(ROOT, '..', '..', 'koraytugay', 'my-board-game-collection'));
    const { runs, commits } = historyRuns(repo, '');
    mkdirSync(dirname(ARCHIVE), { recursive: true });
    writeFileSync(ARCHIVE, JSON.stringify(filterNews(runs)));
    console.log(`${commits} commits in ${repo} → ${runs.length} runs saved to state/feed-archive.json · ${Math.round((Date.now() - started) / 1000)}s`);
    process.exit(0);
}

const archive: FeedRun[] = existsSync(ARCHIVE) ? JSON.parse(readFileSync(ARCHIVE, 'utf8')) : [];
const isRepo = spawnSync('git', ['-C', ROOT, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' }).status === 0;
let own: FeedRun[] = [];
let replayed = 0;
if (isRepo) {
    const key = cacheKey();
    const history = historyRuns(ROOT, 'raw/', readCache(ROOT, key));
    replayed = history.commits;
    mkdirSync(dirname(CACHE), { recursive: true });
    // Before dropBlips, which changes the runs.
    const cache: Cache = { key, head: git(ROOT, 'rev-parse', 'HEAD').trim(), offers: history.offers, runs: history.runs };
    writeFileSync(CACHE, JSON.stringify(cache));
    own = filterNews(history.runs);
}
// The archive ends where this repo's history starts.
const archiveEnd = archive.at(-1)?.at ?? '';
const runs = withoutIgnored([...archive, ...own.filter(r => r.at > archiveEnd)]);
const commitsSeen = `${archive.length} archived runs + ${own.length} runs here (${replayed} commits replayed)`;

const blips = dropBlips(runs);
const entries = foldQuiet(runs);
const pages = paginate(entries, PAGE_SIZE);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
pages.forEach((page, i) => writeFileSync(join(OUT, `${i}.json`), JSON.stringify(page)));
const index: FeedIndex = {
    generatedAt: new Date().toISOString(),
    pages: pages.length,
    runs: runs.length,
    events: runs.reduce((n, r) => n + r.events.length, 0),
    since: runs[0]?.at ?? null,
};
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index));

const kinds = new Map<string, number>();
for (const r of runs) for (const e of r.events) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
console.log(`${commitsSeen} → ${runs.length} runs (${runs.filter(r => r.events.length).length} with changes), ${index.events} changes in ${pages.length} pages (${blips} blip lines dropped) · ${Math.round((Date.now() - started) / 1000)}s`);
console.log([...kinds].map(([k, n]) => `${k} ${n}`).join(', '));
