// Game and offer helpers shared by the pages. Pure functions, tested in test/games.test.ts.
import type { Game, ListKey, Offer } from '../types.ts';

export type PlayerMode = 'plays' | 'best' | 'recommended' | 'exactly';

export const LIST_LABELS: Record<ListKey, string> = {
    owned: 'Owned',
    wantToPlay: 'Want to Play',
    forSale: 'For Sale',
    wantToBuy: 'Want to Buy',
    wantInTrade: 'Want in Trade',
    likeToHave: 'Like to Have',
    thinkingAbout: 'Thinking About',
    dontBuy: "Don't Buy",
    prevOwned: 'Previously Owned',
};

/** Lists whose games we are looking to get. */
export const HUNT_LISTS: ListKey[] = ['wantToBuy', 'wantInTrade', 'likeToHave', 'thinkingAbout'];

/** The condition of a store offer when the store only has the French edition. */
export const FRENCH = 'French edition';

export function isHunted(game: Game): boolean {
    return !game.lists.includes('owned') && game.lists.some(l => HUNT_LISTS.includes(l));
}

/**
 * Which games a player count picks. Modes combine (a game matching any one passes):
 *   plays       the game supports that many players (the default when nothing is picked)
 *   best        BGG's poll says that count is best
 *   recommended recommended at that count, but not best, so Best + Recommended = "plays well at it"
 *   exactly     the game is for exactly that many players
 */
export function matchesPlayers(game: Game, count: number, modes: PlayerMode | PlayerMode[]): boolean {
    const list = (Array.isArray(modes) ? modes : [modes]).filter(m => m !== 'plays');
    if (!list.length) return game.minPlayers <= count && count <= game.maxPlayers;
    const best = game.bestAt.includes(count);
    return list.some(mode => {
        switch (mode) {
            case 'best': return best;
            case 'recommended': return !best && game.recommendedAt.includes(count);
            case 'exactly': return game.minPlayers === count && game.maxPlayers === count;
        }
        return false;
    });
}

/** The player modes in a query (pm=best,recommended). */
export function playerModes(query: URLSearchParams): PlayerMode[] {
    return (query.get('pm') ?? '').split(',').filter((m): m is PlayerMode => ['best', 'recommended', 'exactly'].includes(m));
}

export const TIME_BUCKETS: { key: string; label: string; min: number; max: number }[] = [
    { key: '30', label: '≤ 30 min', min: 0, max: 30 },
    { key: '60', label: '30–60', min: 31, max: 60 },
    { key: '120', label: '60–120', min: 61, max: 120 },
    { key: 'long', label: '120+', min: 121, max: Infinity },
];

export function matchesTime(game: Game, buckets: string[]): boolean {
    if (!buckets.length) return true;
    return TIME_BUCKETS.some(b => buckets.includes(b.key) && game.time >= b.min && game.time <= b.max);
}

export function matchesSearch(game: Game, search: string): boolean {
    if (!search) return true;
    const s = search.toLowerCase();
    return game.name.toLowerCase().includes(s) || game.designers.some(d => d.toLowerCase().includes(s));
}

export function playersLabel(game: Pick<Game, 'minPlayers' | 'maxPlayers'>): string {
    if (!game.maxPlayers) return '';
    return game.minPlayers === game.maxPlayers ? `${game.minPlayers}` : `${game.minPlayers}–${game.maxPlayers}`;
}

export function countLabel(n: number): string {
    return n === 1 ? 'solo' : String(n);
}

/** "best at 2" / "best at 3–4" / "" */
export function bestAtLabel(game: Game): string {
    if (!game.bestAt.length) return '';
    const b = game.bestAt;
    const contiguous = b.every((n, i) => i === 0 || n === b[i - 1] + 1);
    if (b.length > 1 && contiguous) return `best at ${countLabel(b[0])}–${b[b.length - 1]}`;
    return `best at ${b.map(countLabel).join(', ')}`;
}

export function metaLine(game: Pick<Game, 'minPlayers' | 'maxPlayers' | 'time'>): string {
    const players = game.maxPlayers === 1 ? 'Solo' : playersLabel(game) && `${playersLabel(game)} players`;
    return [players, game.time ? `${game.time} min` : ''].filter(Boolean).join(' · ');
}

// ---------- offers ----------

export function groupOffers(offers: Offer[]): Map<string, Offer[]> {
    const map = new Map<string, Offer[]>();
    for (const o of offers) {
        const list = map.get(o.gameId);
        if (list) list.push(o);
        else map.set(o.gameId, [o]);
    }
    return map;
}

export const isNew = (o: Pick<Offer, 'source'>) => o.source === 'store' || o.source === 'meepletracker' || o.source === 'boardgameprices';
export const isUsed = (o: Offer) => o.source === 'seller' || o.source === 'bggMarket';

/** Cheapest first; with canadaFirst, Canadian offers before others. */
export function sortOffers(offers: Offer[], canadaFirst = true): Offer[] {
    return [...offers].sort((a, b) =>
        (canadaFirst ? Number(a.country !== 'CA') - Number(b.country !== 'CA') : 0)
        || (a.price ?? Infinity) - (b.price ?? Infinity));
}

export function cheapest(offers: Offer[], filter: (o: Offer) => boolean): Offer | null {
    let best: Offer | null = null;
    for (const o of offers) {
        if (filter(o) && o.price !== null && (!best || o.price < best.price!)) best = o;
    }
    return best;
}

/** Percent the price dropped, e.g. 25, or null. */
export function dropPercent(o: Offer): number | null {
    if (o.previousPrice === null || o.price === null || o.previousPrice <= o.price) return null;
    return Math.round((1 - o.price / o.previousPrice) * 100) || null;   // under half a percent is no drop
}

/** This much under or over the middle asking price is worth a label, if it's also among the cheapest or dearest quarter. */
const GOOD_PRICE = 0.8;
const HIGH_PRICE = 1.25;

/**
 * How a price compares with what BGG Marketplace sellers ask for the game. null when it's about the same,
 * or we can't tell. An offer from abroad is never "good": shipping and the import fee eat the difference.
 */
export function priceVerdict(o: Pick<Offer, 'price' | 'country' | 'condition'>, game: Pick<Game, 'asking'> | undefined): 'good' | 'high' | null {
    if (!game?.asking || o.price === null || o.condition === FRENCH) return null;
    const { low, typical, high } = game.asking;
    if (o.price >= typical * HIGH_PRICE && o.price >= high) return 'high';
    return o.price <= typical * GOOD_PRICE && o.price <= low && o.country === 'CA' ? 'good' : null;
}

export const PRICE_LABELS = { good: 'Good price', high: 'High price' } as const;

export function money(n: number | null): string {
    return n === null ? '' : `$${n.toFixed(2)}`;
}

/** A used copy listed on BGG (a tracked seller or the BGG Market), not a store. */
export const isBggListing = (o: { source: Offer['source'] | 'buyer' }) => o.source === 'seller' || o.source === 'bggMarket';

export const SOURCE_LABELS: Record<Offer['source'], string> = {
    store: 'Store',
    meepletracker: 'MeepleTracker',
    boardgameprices: 'BoardGamePrices',
    bggMarket: 'BGG Market',
    seller: 'BGG Market',
    trader: 'Trade',
};

// ---------- dates ----------

/** "2026-12" in the local time zone, as play dates are. */
export function monthKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function daysAgo(iso: string | null, now = Date.now()): number | null {
    if (!iso) return null;
    const t = Date.parse(iso);
    return Number.isNaN(t) ? null : Math.floor((now - t) / 86_400_000);
}

export function ago(iso: string | null): string {
    if (!iso) return 'never';
    const hours = (Date.now() - Date.parse(iso)) / 3_600_000;
    if (hours < 1) return 'just now';
    if (hours < 36) return `${Math.round(hours)} h ago`;
    return `${Math.round(hours / 24)} days ago`;
}

export function shortDate(iso: string): string {
    return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
