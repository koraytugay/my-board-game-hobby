// Reads everything in raw/ (BGG collection and plays, store checks, MeepleTracker, traders)
// and writes what the site reads: public/data/site.json, and recommendations.json and people.json.
//
// All the rules about what to show live here, not in the browser:
//   - prices are converted to CAD here, and nowhere else
//   - offers at $5 or less are wrong matches and are dropped
//   - skipped sellers and ignored stores are dropped
//   - a game only on Want in Trade gets no store or MeepleTracker offers (it is bought second hand)
//   - a MeepleTracker offer from a store we check ourselves is dropped: our own check wins
//   - a store offer last checked more than 3 days ago is dropped (that store's checks keep failing)
//
// state/offer-history.json remembers when each offer was first seen and its last price, so the
// site can show what is new and what got cheaper.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseItems, parsePlays, type AskingPrice } from '../pipeline/lib/bgg-xml.js';
import type { BuyerGame, Game, Person, PersonGame, ListKey, Offer, Play, Recommendation, SiteData, SourceHealth } from '../src/types.ts';
import { STORES, IGNORED_STORES, CAD_RATES, findStore, normalizeStoreName } from '../src/stores.ts';
import { MAX_AGE_HOURS, newest, source, tooManyFailed } from '../src/lib/health.ts';
import { FRENCH, isBggListing, isNew } from '../src/lib/games.ts';
import { isInactive } from '../pipeline/lib/ignored-users.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'raw');
const OUT = join(ROOT, 'public', 'data', 'site.json');
const HISTORY = join(ROOT, 'state', 'offer-history.json');
const COVERS = join(ROOT, 'public', 'covers');
const MIN_PRICE = 5;
/** A store offer whose last check is older than this is stale (the store's checks keep failing). */
const STALE_DAYS = 3;
const NOW = new Date().toISOString();

/** Reads a raw file. build-feed.ts swaps this for a reader of an older snapshot from git. */
let rawReader: (file: string) => unknown = file => {
    const path = join(RAW, file);
    if (!existsSync(path)) {
        console.warn(`missing raw/${file}`);
        return undefined;
    }
    return JSON.parse(readFileSync(path, 'utf8'));
};

export function setRawReader(reader: (file: string) => unknown) {
    rawReader = reader;
}

function readJson<T>(file: string, fallback: T): T {
    return (rawReader(file) as T | undefined) ?? fallback;
}

function num(value: string | undefined | null): number | null {
    if (value === undefined || value === null || value === '') return null;
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : null;
}

// ---------- prices ----------

/** "£40.09", "C$42.00 CAD", "$59.95" with the store's currency → CAD. */
export function toCad(price: string | number | null | undefined, currency = 'CAD'): number | null {
    if (price === null || price === undefined || price === '') return null;
    if (typeof price === 'number') return round(price * (CAD_RATES[currency] ?? 1));
    const str = String(price);
    const m = str.replace(/,/g, '').match(/[0-9]+(?:\.[0-9]+)?/);
    if (!m) return null;
    let cur = currency;
    if (str.includes('€') || /\bEUR\b/i.test(str)) cur = 'EUR';
    else if (str.includes('£') || /\bGBP\b/i.test(str)) cur = 'GBP';
    else if (/\bUSD\b|\$US\b|US\$/i.test(str)) cur = 'USD';
    else if (/C\$|\bCAD\b/i.test(str)) cur = 'CAD';
    return round(parseFloat(m[0]) * (CAD_RATES[cur] ?? 1));
}

function round(n: number): number {
    return Math.round(n * 100) / 100;
}

// ---------- games ----------

function playerLabelToNumber(label: string): number {
    return label === 'Solo' ? 1 : Number(label);
}

export function buildGames(): Record<string, Game> {
    const xml = readFileSync(join(RAW, 'collection.xml'), 'utf8');
    const bestAt = readJson<Record<string, { bestAt?: string[]; recommendedAt?: string[] }>>('best-at.json', {});
    const designers = readJson<Record<string, { designers?: string[] }>>('designers.json', {});
    const overrides = readJson<Record<string, { minPlayers?: number; maxPlayers?: number; addBestAt?: string[] }>>('game-overrides.json', {});
    const covers = new Set(existsSync(COVERS) ? readdirSync(COVERS) : []);

    // The collection lists a game once per endpoint; an expansion entry wins over a base game one.
    const items = new Map<string, ReturnType<typeof parseItems>[number]>();
    for (const item of parseItems(xml)) {
        if (!items.has(item.id) || item.subtype === 'boardgameexpansion') items.set(item.id, item);
    }

    const games: Record<string, Game> = {};
    for (const [id, item] of items) {
        const status = (name: string) => item.status[name] ?? '';
        const lists: ListKey[] = [];
        if (status('own') === '1') lists.push('owned');
        if (status('wanttoplay') === '1') lists.push('wantToPlay');
        if (status('wanttobuy') === '1') lists.push('wantToBuy');
        if (status('want') === '1') lists.push('wantInTrade');
        if (status('prevowned') === '1') lists.push('prevOwned');
        if (status('wishlist') === '1') {
            const priority = status('wishlistpriority');
            if (priority === '5') lists.push('dontBuy');
            else if (priority === '4' || priority === '') lists.push('thinkingAbout');
            else lists.push('likeToHave');
        }

        const override = overrides[id] ?? {};
        const best = [...new Set([...(bestAt[id]?.bestAt ?? []), ...(override.addBestAt ?? [])])].map(playerLabelToNumber);
        const recommended = [...new Set([...(bestAt[id]?.recommendedAt ?? []).map(playerLabelToNumber), ...best])];
        const image = item.image || item.thumbnail;

        games[id] = {
            id,
            name: item.name,
            year: num(item.year),
            expansion: item.subtype === 'boardgameexpansion',
            cover: covers.has(`${id}.jpg`) ? `covers/${id}.jpg` : image,
            image,
            minPlayers: override.minPlayers ?? (num(item.minPlayers) ?? 0),
            maxPlayers: override.maxPlayers ?? (num(item.maxPlayers) ?? 0),
            time: num(item.playingTime) ?? 0,
            bggRating: num(item.average),
            bggRank: num(item.rank),
            myRating: num(item.myRating),
            plays: num(item.numplays) ?? 0,
            lastPlayed: null,
            designers: (designers[id]?.designers ?? []).filter(d => d !== '(Uncredited)'),
            bestAt: best.sort((a, b) => a - b),
            recommendedAt: recommended.sort((a, b) => a - b),
            lists,
            comment: item.comment,
            wishlistComment: status('wishlistcomment') || item.wishlistComment,
        };
    }
    for (const [id, listings] of Object.entries(readJson<{ games?: Record<string, AskingPrice[]> }>('asking-prices.json', {}).games ?? {})) {
        const asking = askingPrice(listings);
        if (games[id] && asking) games[id].asking = asking;
    }
    markForSale(games, readJson<{ listings?: Listing[] }>('buyers.json', {}).listings ?? []);
    return games;
}

const MIN_LISTINGS = 5;
const LISTING_YEARS = 2;

/** The low, middle and high asking price of recent BGG Marketplace listings (pipeline/fetch-asking-prices.js), in CAD, or null with too few. */
export function askingPrice(listings: AskingPrice[], now = Date.parse(NOW)): Game['asking'] | null {
    const since = new Date(now - LISTING_YEARS * 365 * 86_400_000).toISOString().slice(0, 10);
    const prices = listings.filter(l => l.listed >= since && CAD_RATES[l.currency]).map(l => l.price * CAD_RATES[l.currency]).sort((a, b) => a - b);
    if (prices.length < MIN_LISTINGS) return null;
    const at = (share: number) => Math.round(prices[Math.round((prices.length - 1) * share)]);
    return { low: at(0.25), typical: at(0.5), high: at(0.75), listings: prices.length };
}

interface Listing { gameId: string; name: string; image?: string }

/** Lower-cased names of the BGG users to leave out: ignored by hand, or inactive (fetch-last-seen.js). */
export function leftOut(): Set<string> {
    const skipped = readJson<string[]>('skipped-sellers.json', []);
    const seen = readJson<{ users?: Record<string, { lastSeen?: string }> }>('last-seen.json', {}).users ?? {};
    const inactive = Object.keys(seen).filter(name => isInactive(seen[name].lastSeen));
    return new Set([...skipped, ...inactive].map(s => s.toLowerCase()));
}

/**
 * For Sale is what I have listed on the BGG Marketplace (pipeline/fetch-buyers.js), not BGG's For Trade
 * box, which I don't always tick. A listed game that isn't in the collection is added.
 */
export function markForSale(games: Record<string, Game>, listings: Listing[]) {
    for (const l of listings) {
        const game = (games[l.gameId] ??= {
            id: l.gameId, name: l.name, year: null, expansion: false, cover: l.image ?? '', image: l.image ?? '', minPlayers: 0,
            maxPlayers: 0, time: 0, bggRating: null, bggRank: null, myRating: null, plays: 0, lastPlayed: null, designers: [],
            bestAt: [], recommendedAt: [], lists: [], comment: '', wishlistComment: '',
        });
        if (!game.lists.includes('forSale')) game.lists.push('forSale');
    }
}

// ---------- plays ----------

function buildPlays(games: Record<string, Game>): Play[] {
    const dir = join(RAW, 'plays');
    const plays: Play[] = [];
    for (const file of readdirSync(dir).filter(f => f.endsWith('.xml')).sort()) {
        const xml = readFileSync(join(dir, file), 'utf8');
        for (const p of parsePlays(xml)) {
            plays.push({ id: p.id, date: p.date, gameId: p.gameId, name: p.name, quantity: num(p.quantity) ?? 1, length: num(p.length) ?? 0 });
        }
    }
    plays.sort((a, b) => b.date.localeCompare(a.date));
    for (const play of plays) {
        const game = games[play.gameId];
        if (game && (!game.lastPlayed || play.date > game.lastPlayed)) game.lastPlayed = play.date;
    }
    return plays;
}

// ---------- offers ----------

export interface AvailabilityEntry {
    available?: boolean;
    price?: string | null;
    url?: string | null;
    lastChecked?: string;
    lastCheckSuccess?: boolean;
    /** Only a French edition was found. */
    french?: boolean;
    deal?: { discountPercent?: number; previousPrice?: string } | null;
    listings?: { price: string; seller?: string; sellerCity?: string; sellerState?: string; condition?: string; url: string; firstSeen?: string; ignored?: boolean }[];
}
export type Availability = Record<string, Record<string, AvailabilityEntry>>;

const BUYING_LISTS: ListKey[] = ['wantToBuy', 'likeToHave', 'thinkingAbout'];

/** Games bought second hand only: no new-in-box store offers for them. */
export function onlyTradeWanted(game: Game | undefined): boolean {
    return !!game && game.lists.includes('wantInTrade') && !game.lists.some(l => BUYING_LISTS.includes(l));
}

/** Every current offer for the games. `now` decides which store checks are stale (a replay passes the run's time). */
export function buildOffers(games: Record<string, Game>, now = Date.now()): Offer[] {
    const skipped = leftOut();
    // Our own store checker covers Want to Buy (and Want in Trade, for its BGG Market listings). Like to
    // Have and Thinking About get their store prices from MeepleTracker only.
    const availability = readJson<Availability>('availability.json', {});

    const offers: Offer[] = [];
    const seenUrls = new Set<string>();
    const blank = { city: '', condition: '', firstSeen: null, previousPrice: null, changedAt: null };

    // Our own store checks.
    for (const [gameId, stores] of Object.entries(availability)) {
        if (onlyTradeWanted(games[gameId])) continue;
        for (const store of STORES.filter(s => !s.stopped)) {
            const entry = stores[store.key];
            if (!entry?.available || !entry.url) continue;
            if (!entry.lastChecked || now - Date.parse(entry.lastChecked) > STALE_DAYS * 86_400_000) continue;
            const price = toCad(entry.price, store.currency);
            if (price === null || price <= MIN_PRICE) continue;
            const was = entry.deal?.previousPrice ? toCad(entry.deal.previousPrice, store.currency) : null;
            offers.push({
                ...blank, gameId, source: 'store', where: store.name, storeKey: store.key, country: store.country,
                city: store.city ?? '', price, original: String(entry.price), url: entry.url,
                condition: entry.french ? FRENCH : '',
                checked: entry.lastChecked ?? null, previousPrice: was && was > price ? was : null,
            });
        }
    }

    // Any BGG Market listing our store check found.
    for (const [gameId, stores] of Object.entries(availability)) {
        const market = stores.bggMarket;
        for (const l of market?.listings ?? []) {
            if (l.ignored || (l.seller && skipped.has(l.seller.toLowerCase())) || seenUrls.has(l.url)) continue;
            const price = toCad(l.price);
            if (price === null || price <= MIN_PRICE) continue;
            seenUrls.add(l.url);
            offers.push({
                ...blank, gameId, source: 'bggMarket', where: l.seller ?? 'BGG Market', storeKey: 'bggMarket', country: 'CA',
                city: [l.sellerCity, l.sellerState].map(s => s?.trim()).filter(Boolean).join(', '),
                price, original: l.price, condition: l.condition ?? '', url: l.url,
                firstSeen: l.firstSeen ?? null, checked: market?.lastChecked ?? null,
            });
        }
    }

    // Canadian BGG users with the game up for trade.
    const forTrade = readJson<{ updated?: string; games: Record<string, { listers: { username: string; city?: string; state?: string; condition?: string; comment?: string; updated?: string }[] }> }>('fortrade.json', { games: {} });
    for (const [gameId, data] of Object.entries(forTrade.games)) {
        for (const t of data.listers) {
            if (skipped.has(t.username.toLowerCase())) continue;
            offers.push({
                ...blank, gameId, source: 'trader', where: t.username, storeKey: null, country: 'CA',
                city: [t.city, t.state].filter(Boolean).join(', '), price: null, original: '',
                condition: t.condition ?? '', url: `https://boardgamegeek.com/collection/user/${encodeURIComponent(t.username)}?trade=1`,
                firstSeen: null, checked: forTrade.updated ?? null,
            });
        }
    }

    // MeepleTracker: extra stores, never instead of our own check of the same store.
    const mt = readJson<{ games: Record<string, { lists?: string[]; offers: { store: string; country: string; price: number; url: string; lastSeen?: string; stale?: boolean }[] }> }>('meepletracker.json', { games: {} });
    const ownStoreOffers = new Set(offers.filter(o => o.source === 'store').map(o => `${o.gameId}|${o.storeKey}`));
    const ownChecked = new Set(Object.entries(availability).flatMap(([id, stores]) => Object.keys(stores).map(k => `${id}|${k}`)));
    for (const [gameId, data] of Object.entries(mt.games)) {
        if (onlyTradeWanted(games[gameId]) || data.lists?.every(l => l === 'wantintrade')) continue;
        for (const o of data.offers) {
            if (o.price <= MIN_PRICE || IGNORED_STORES.includes(normalizeStoreName(o.store))) continue;
            const store = findStore(o.store);
            if (store && ownStoreOffers.has(`${gameId}|${store.key}`)) continue;
            offers.push({
                ...blank, gameId, source: 'meepletracker', where: store?.name ?? o.store, storeKey: store?.key ?? null,
                country: o.country, city: store?.city ?? '', price: round(o.price), original: `$${o.price.toFixed(2)}`,
                url: o.url, checked: o.lastSeen ?? null,
                // Our checker looked at this store and found nothing: worth knowing.
                condition: store && ownChecked.has(`${gameId}|${store.key}`) ? 'not found by our check' : '',
            });
        }
    }

    // BoardGamePrices: stores we don't know the names of, mostly in Europe. One per game and country, the cheapest
    // with shipping, so an offer stays the same offer from one day to the next.
    const bgp = readJson<{ games: Record<string, { checked?: string; offers: { country: string; price: number; shipping: number | null; french?: boolean; url: string }[] }> }>('boardgameprices.json', { games: {} });
    for (const [gameId, data] of Object.entries(bgp.games)) {
        if (onlyTradeWanted(games[gameId])) continue;
        const known = offers.filter(o => o.gameId === gameId && isNew(o));
        // The same country and about the same price is a store we already show. Abroad their exchange rate differs from ours.
        const isKnown = (o: { country: string; price: number }) => known.some(k => k.country === o.country && Math.abs(k.price! - o.price) <= (o.country === 'CA' ? 0.01 : o.price * 0.1));
        const best = new Map<string, (typeof data.offers)[number]>();
        const cost = (o: { price: number; shipping: number | null; french?: boolean }) => o.price + (o.shipping ?? 0) + (o.french ? 1000 : 0);   // an English edition first
        for (const o of data.offers) {
            if (o.price <= MIN_PRICE || isKnown(o)) continue;
            const current = best.get(o.country);
            if (!current || cost(o) < cost(current)) best.set(o.country, o);
        }
        for (const o of best.values()) {
            offers.push({
                ...blank, gameId, source: 'boardgameprices', where: `Store in ${countryName(o.country)}`, storeKey: null, country: o.country,
                price: round(o.price), shipping: o.shipping, original: '', url: o.url, condition: o.french ? FRENCH : '', checked: data.checked ?? null,
            });
        }
    }

    return offers;
}

const REGIONS = new Intl.DisplayNames('en', { type: 'region' });
const countryName = (code: string) => code === 'GB' ? 'the UK' : REGIONS.of(code) ?? code;

export interface HistoryEntry { firstSeen: string | null; price: number | null; previousPrice: number | null; changedAt: string | null }

/** A BGG listing is its own URL: one seller can list two copies of a game. Everything else is one per place and game. */
const historyKey = (o: Offer) => isBggListing(o) ? `listing|${o.url}` : `${o.source}|${o.where}|${o.gameId}`;
/** How listings were keyed before; read once so they don't all come back as new. */
const oldListingKey = (o: Offer) => `${o.source}|${o.where}|${o.gameId}`;

/**
 * Fills firstSeen and previousPrice on the offers from the history, and returns the new history.
 * `history` is null on the very first build.
 */
export function mergeHistory(offers: Offer[], history: Record<string, HistoryEntry> | null, now: string): Record<string, HistoryEntry> {
    const next: Record<string, HistoryEntry> = {};
    const sharing = new Map<string, number>();
    for (const o of offers) if (isBggListing(o)) sharing.set(oldListingKey(o), (sharing.get(oldListingKey(o)) ?? 0) + 1);

    for (const offer of offers) {
        const key = historyKey(offer);
        let old = history?.[key];
        if (!old && isBggListing(offer)) {
            old = history?.[oldListingKey(offer)];
            // Two copies shared this entry: its prices belong to neither, only the date is worth keeping.
            if (old && sharing.get(oldListingKey(offer))! > 1) old = { firstSeen: old.firstSeen, price: offer.price, previousPrice: null, changedAt: null };
        }
        let entry: HistoryEntry;
        if (!old) {
            // On the very first build everything is "old": we don't know when it appeared.
            entry = { firstSeen: offer.firstSeen ?? (history ? now : null), price: offer.price, previousPrice: null, changedAt: null };
        } else if (offer.price !== null && old.price !== null && Math.abs(offer.price - old.price) >= 0.01) {
            entry = { ...old, price: offer.price, previousPrice: old.price, changedAt: now };
        } else {
            entry = old;
        }
        next[key] = entry;
        offer.firstSeen = entry.firstSeen;
        offer.changedAt = entry.changedAt;
        if (entry.previousPrice !== null && offer.price !== null && entry.previousPrice > offer.price) {
            offer.previousPrice = Math.max(offer.previousPrice ?? 0, entry.previousPrice);
        }
    }
    return next;
}

/** Fills firstSeen and previousPrice from state/offer-history.json and updates it. */
function applyHistory(offers: Offer[]) {
    const history: Record<string, HistoryEntry> | null = existsSync(HISTORY) ? JSON.parse(readFileSync(HISTORY, 'utf8')) : null;
    const next = mergeHistory(offers, history, NOW);
    mkdirSync(dirname(HISTORY), { recursive: true });
    writeFileSync(HISTORY, JSON.stringify(next, null, 1));
}

// ---------- health ----------

function buildHealth(): SourceHealth[] {
    const health: SourceHealth[] = [];
    // When BGG was last read, changed or not (pipeline/fetch-bgg.js). Before the first such fetch: the
    // collection's last commit (a checkout makes every file new), or the file's own time outside git or
    // when it has changes not committed yet.
    const file = join(RAW, 'collection.xml');
    const committed = spawnSync('git', ['-C', ROOT, 'log', '-1', '--format=%cI', '--', 'raw/collection.xml'], { encoding: 'utf8' });
    const dirty = spawnSync('git', ['-C', ROOT, 'status', '--porcelain', '--', 'raw/collection.xml'], { encoding: 'utf8' }).stdout.trim();
    const collectionTime = committed.status === 0 && committed.stdout.trim() && !dirty
        ? new Date(committed.stdout.trim()).toISOString()
        : statSync(file).mtime.toISOString();
    const at = Date.parse(NOW);
    const collectionChecked = readJson<{ checked?: string }>('collection-checked.json', {}).checked ?? collectionTime;
    health.push(source('BGG collection & plays', collectionChecked, MAX_AGE_HOURS.collection, at));

    const merged: Record<string, { checked: string | null; ok: number; failed: number }> = {};
    for (const stores of Object.values(readJson<Availability>('availability.json', {}))) {
        for (const [key, entry] of Object.entries(stores)) {
            const m = (merged[key] ??= { checked: null, ok: 0, failed: 0 });
            if (entry.lastChecked && (!m.checked || entry.lastChecked > m.checked)) m.checked = entry.lastChecked;
            if (entry.lastCheckSuccess === false) m.failed++; else m.ok++;
        }
    }
    for (const store of [...STORES.filter(s => !s.stopped), { key: 'bggMarket', name: 'BGG Market' }]) {
        const m = merged[store.key];
        if (!m) continue;
        const note = m.failed === 0 ? '' : m.ok === 0 ? 'every check failed' : `${m.failed} of ${m.ok + m.failed} checks failed`;
        health.push(source(store.name, m.checked, MAX_AGE_HOURS.store, at, tooManyFailed(m.failed, m.ok + m.failed), note));
    }

    // The newest check of any one game: a run that failed everywhere may still move the file's
    // own "updated" time.
    type Checked = { checked?: string | null };
    const mt = readJson<{ checked?: string }>('meepletracker.json', {});
    const trade = readJson<{ games?: Record<string, Checked> }>('fortrade.json', {});
    const latest = (entries: Record<string, Checked> | undefined) => newest(Object.values(entries ?? {}).map(e => e.checked));
    health.push(source('MeepleTracker', mt.checked ?? null, MAX_AGE_HOURS.daily, at));
    const bgp = readJson<{ games?: Record<string, Checked> }>('boardgameprices.json', {});
    if (bgp.games) health.push(source('BoardGamePrices', latest(bgp.games), MAX_AGE_HOURS.daily, at));
    health.push(source('Traders in Canada', latest(trade.games), MAX_AGE_HOURS.daily, at));
    const buyers = readJson<{ games?: Record<string, Checked> }>('buyers.json', {});
    if (buyers.games) health.push(source('Buyers in Canada', latest(buyers.games), MAX_AGE_HOURS.daily, at));
    return health;
}

// ---------- buyers ----------

/** Your BGG Marketplace listings and the Canadians who want those games (pipeline/fetch-buyers.js). */
function buildBuyers(games: Record<string, Game>): BuyerGame[] {
    const covers = new Set(existsSync(COVERS) ? readdirSync(COVERS) : []);
    const file = readJson<{ listings: any[]; games: Record<string, { total: { buy: number; trade: number }; complete: boolean; people: any[] }> }>('buyers.json', { listings: [], games: {} });
    const ignored = leftOut();
    return file.listings.map(l => {
        const found = file.games[l.gameId];
        const game = games[l.gameId];
        return {
            gameId: l.gameId,
            name: game?.name ?? l.name,
            cover: covers.has(`${l.gameId}.jpg`) ? `covers/${l.gameId}.jpg` : (game?.cover || l.image || ''),
            image: l.image || game?.image || '',
            price: l.price,
            symbol: l.symbol,
            condition: l.condition,
            url: l.url,
            total: found?.total ?? { buy: 0, trade: 0 },
            complete: found?.complete ?? false,
            buyers: (found?.people ?? []).filter(p => !ignored.has(p.username.toLowerCase())).map(p => ({
                username: p.username, city: [p.city, p.state].filter(Boolean).join(', '),
                lists: p.lists, updated: p.updated ?? '', comment: p.comment ?? '',
            })),
        };
    });
}

/** The people on the Buyers tab: profile, listings and lists (pipeline/fetch-people.js). */
function buildPeople(): Record<string, Person> {
    const file = readJson<{ users: Record<string, any> }>('people.json', { users: {} });
    const ignored = leftOut();
    for (const name of Object.keys(file.users)) if (ignored.has(name.toLowerCase())) delete file.users[name];
    const game = (g: any): PersonGame => ({
        gameId: String(g.gameId), name: g.name ?? '', year: g.year ?? '', image: g.image ?? '', comment: g.comment ?? '',
        ...(g.condition ? { condition: g.condition } : {}),
        ...(g.price !== undefined ? { price: g.price, symbol: g.symbol ?? '$', url: g.url ?? '' } : {}),
    });
    return Object.fromEntries(Object.entries(file.users).map(([name, u]) => [name, {
        username: u.username ?? name,
        city: [u.city, u.state].filter(Boolean).join(', '),
        since: u.since ?? '',
        listings: (u.listings ?? []).map(game),
        wants: u.wants ? u.wants.length : null,
        forTrade: u.forTrade ? u.forTrade.map(game) : null,
        listsChecked: u.listsChecked ?? null,
    }]));
}

// ---------- recommendations ----------

function buildRecommendations(games: Record<string, Game>): Recommendation[] {
    const covers = new Set(existsSync(COVERS) ? readdirSync(COVERS) : []);
    const data = readJson<{ recommendations: any[] }>('recommendations.json', { recommendations: [] });
    return data.recommendations
        .filter(r => !games[r.objectId]?.lists.length)
        .map(r => ({
            gameId: r.objectId,
            name: r.name,
            year: num(r.yearPublished),
            cover: covers.has(`${r.objectId}.jpg`) ? `covers/${r.objectId}.jpg` : (r.highResUrl || r.coverUrl || ''),
            bggRating: r.bggRating ?? null,
            bggRank: r.bggRank ?? null,
            minPlayers: r.minPlayers ?? 0,
            maxPlayers: r.maxPlayers ?? 0,
            time: r.playingTime ?? 0,
            description: r.description ?? '',
            score: Math.round(r.matchScore ?? 0),
            because: (r.recommendedBy ?? []).map((b: any) => b.ownedName).slice(0, 4),
        }));
}

// ---------- main ----------

// Only when run directly: build-feed.ts imports the functions above.
if (import.meta.main) {
    const games = buildGames();
    const plays = buildPlays(games);
    const offers = buildOffers(games);
    applyHistory(offers);

    const site: SiteData = {
        generatedAt: NOW,
        games,
        offers,
        plays,
        health: buildHealth(),
        buyers: buildBuyers(games),
    };
    const recommendations = buildRecommendations(games);
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify(site));
    writeFileSync(join(dirname(OUT), 'recommendations.json'), JSON.stringify(recommendations));
    writeFileSync(join(dirname(OUT), 'people.json'), JSON.stringify(buildPeople()));

    const count = (l: ListKey) => Object.values(games).filter(g => g.lists.includes(l)).length;
    console.log(`games: ${Object.keys(games).length} (owned ${count('owned')}, want to buy ${count('wantToBuy')}, want in trade ${count('wantInTrade')})`);
    console.log(`offers: ${offers.length} (${['store', 'bggMarket', 'trader', 'meepletracker'].map(s => `${s} ${offers.filter(o => o.source === s).length}`).join(', ')})`);
    console.log(`plays: ${plays.length} · recommendations: ${recommendations.length} · listed for sale: ${site.buyers.length} (${site.buyers.reduce((n, b) => n + b.buyers.length, 0)} buyers)`);
    console.log(`wrote ${OUT} (${Math.round(JSON.stringify(site).length / 1024)} KB)`);
}
