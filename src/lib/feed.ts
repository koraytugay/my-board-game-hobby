// Turns two snapshots of offers into the changes between them: the Feed page.
// Pure functions, shared by scripts/build-feed.ts and the tests.
import type { FeedEntry, FeedEvent, FeedKind, FeedRun, Offer } from '../types.ts';

/**
 * What makes two offers "the same" from one run to the next.
 * Our own check and MeepleTracker of the same store count as one (one replaces the other when our
 * check finds it), and a BGG Market listing is the same listing whichever file it came from.
 */
export function offerKey(o: Offer): string {
    if (o.source === 'seller' || o.source === 'bggMarket') return `listing|${o.url}`;
    if (o.source === 'trader') return `trader|${o.where.toLowerCase()}|${o.gameId}`;
    return `stock|${o.storeKey ?? o.where.toLowerCase()}|${o.gameId}`;
}

const APPEAR: Record<string, FeedKind> = { listing: 'listed', trader: 'trader', stock: 'inStock' };
const VANISH: Record<string, FeedKind> = { listing: 'listingGone', trader: 'traderGone', stock: 'outOfStock' };

/** A price change worth a line: at least 50 cents and 1%. */
function priceChanged(before: number, after: number): boolean {
    return Math.abs(after - before) >= 0.5 && Math.abs(after - before) / before >= 0.01;
}

function event(kind: FeedKind, o: Offer, was: number | null = null): FeedEvent {
    return { kind, gameId: o.gameId, source: o.source, where: o.where, country: o.country, price: o.price, was, condition: o.condition, url: o.url };
}

/**
 * The changes from `before` to `after`.
 * `skip(key)`: offers we know nothing new about this run (their check failed, or their source is new
 * and has no earlier run to compare with): no event either way.
 */
export function diffOffers(before: Offer[], after: Offer[], skip: (key: string, o: Offer) => boolean = () => false): FeedEvent[] {
    const prev = new Map(before.map(o => [offerKey(o), o]));
    const next = new Map(after.map(o => [offerKey(o), o]));
    const events: FeedEvent[] = [];
    for (const [key, o] of next) {
        if (skip(key, o)) continue;
        const old = prev.get(key);
        const type = key.split('|')[0];
        if (!old) events.push(event(APPEAR[type], o));
        else if (old.price !== null && o.price !== null && priceChanged(old.price, o.price)) {
            events.push(event(o.price < old.price ? 'priceDown' : 'priceUp', o, old.price));
        }
    }
    for (const [key, o] of prev) {
        if (!next.has(key) && !skip(key, o)) events.push(event(VANISH[key.split('|')[0]], o));
    }
    return events.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

export const KIND_ORDER: FeedKind[] = ['priceDown', 'inStock', 'listed', 'trader', 'buyer', 'priceUp', 'outOfStock', 'listingGone', 'traderGone', 'buyerGone'];

/** Newest first, with runs in a row that changed nothing folded into one quiet line. */
export function foldQuiet(runs: FeedRun[]): FeedEntry[] {
    const out: FeedEntry[] = [];
    for (const run of [...runs].sort((a, b) => b.at.localeCompare(a.at))) {
        const last = out[out.length - 1];
        if (run.events.length) out.push(run);
        else if (last && 'quiet' in last) { last.quiet++; last.from = run.at; }
        else out.push({ quiet: 1, from: run.at, to: run.at });
    }
    return out;
}

/** Splits the entries into pages of about `size` runs with changes each. */
export function paginate(entries: FeedEntry[], size: number): FeedEntry[][] {
    const pages: FeedEntry[][] = [];
    let page: FeedEntry[] = [];
    let n = 0;
    for (const e of entries) {
        page.push(e);
        if (!('quiet' in e) && ++n >= size) { pages.push(page); page = []; n = 0; }
    }
    if (page.length) pages.push(page);
    return pages;
}

/** A job name from a data commit's subject, or null when the commit is not a data run. */
export function jobName(subject: string): string | null {
    const s = subject.toLowerCase();
    if (!s.startsWith('chore:')) return null;
    if (s.includes('wanted game availability')) return 'Want to Buy check';
    if (s.includes('like to have availability')) return 'Like to Have check';
    if (s.includes('game availability')) return 'Stock check';
    if (s.includes('meepletracker')) return 'MeepleTracker';
    if (s.includes('boardgameprices')) return 'BoardGamePrices';
    if (s.includes('seller listings')) return 'Sellers';
    if (s.includes('for trade')) return 'Traders';
    if (s.includes('full pipeline')) return 'Full run';
    if (s.includes('collection')) return 'Collection';
    return null;
}

/** The same thing across runs, from an event (mirrors offerKey). */
export function eventKey(e: FeedEvent): string {
    if (e.source === 'seller' || e.source === 'bggMarket') return `listing|${e.url}`;
    if (e.source === 'trader') return `trader|${e.where.toLowerCase()}|${e.gameId}`;
    if (e.source === 'buyer') return `buyer|${e.where.toLowerCase()}|${e.gameId}`;
    return `stock|${e.where.toLowerCase()}|${e.gameId}`;
}

const BACK: Partial<Record<FeedKind, FeedKind>> = { outOfStock: 'inStock', listingGone: 'listed', traderGone: 'trader', buyerGone: 'buyer' };

/**
 * Drops blips: something that went away and came back within `windowMs` (a store page that failed to
 * load, a listing briefly hidden). Both lines go; a price change on the way back stays as a price change.
 * `runs` oldest first; changes them in place.
 */
export function dropBlips(runs: FeedRun[], windowMs = 36 * 3_600_000): number {
    const gone = new Map<string, { run: FeedRun; event: FeedEvent }>();
    let dropped = 0;
    for (const run of runs) {
        for (const e of [...run.events]) {
            const key = eventKey(e);
            if (BACK[e.kind]) { gone.set(key, { run, event: e }); continue; }
            const g = gone.get(key);
            if (!g || BACK[g.event.kind] !== e.kind) continue;
            gone.delete(key);
            if (Date.parse(run.at) - Date.parse(g.run.at) > windowMs) continue;
            g.run.events.splice(g.run.events.indexOf(g.event), 1);
            const i = run.events.indexOf(e);
            if (g.event.price !== null && e.price !== null && Math.abs(e.price - g.event.price) >= 0.5 && Math.abs(e.price - g.event.price) / g.event.price >= 0.01) {
                run.events[i] = { ...e, kind: e.price < g.event.price ? 'priceDown' : 'priceUp', was: g.event.price };
            } else run.events.splice(i, 1);
            dropped += 2;
        }
    }
    return dropped;
}

/** More new buyers than this in one run means more of BGG's list was read, not that people just added it. */
export const BUYERS_JUMP = 60;

/** buyers.json → one event per person and game, keyed like eventKey; plus the games still listed. */
export function buyerEvents(file: unknown, ignored: Set<string> = new Set()): { events: Map<string, FeedEvent>; listed: Set<string> } {
    const data = file as { listings?: { gameId: string; price?: number }[]; games?: Record<string, { people?: { username: string; lists?: string[] }[] }> } | undefined;
    const events = new Map<string, FeedEvent>();
    for (const [gameId, g] of Object.entries(data?.games ?? {})) {
        for (const p of g.people ?? []) {
            if (ignored.has(p.username.toLowerCase())) continue;
            events.set(`buyer|${p.username.toLowerCase()}|${gameId}`, {
                kind: 'buyer', gameId, source: 'buyer', where: p.username, country: 'CA', price: null, was: null,
                condition: (p.lists ?? []).includes('buy') ? 'Want to Buy' : 'Want in Trade',
                url: `https://boardgamegeek.com/user/${encodeURIComponent(p.username)}`,
            });
        }
    }
    return { events, listed: new Set((data?.listings ?? []).map(l => l.gameId)) };
}

/** New and gone buyers between two buyers.json. A game no longer listed (sold) loses its buyers quietly. */
export function diffBuyers(before: ReturnType<typeof buyerEvents>, after: ReturnType<typeof buyerEvents>): FeedEvent[] {
    const added = [...after.events].filter(([key]) => !before.events.has(key)).map(([, e]) => e);
    if (added.length > BUYERS_JUMP) return [];
    const gone = [...before.events].filter(([key, e]) => !after.events.has(key) && after.listed.has(e.gameId)).map(([, e]) => ({ ...e, kind: 'buyerGone' as const }));
    return [...added, ...gone];
}
