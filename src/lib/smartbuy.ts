// Smart Buy grouping and the cheapest plan. Pure functions, tested in test/smartbuy.test.ts.
import type { Game, Offer } from '../types.ts';
import { STORES } from '../stores.ts';

export interface Row {
    key: string;
    game: Game;
    offer: Offer;
    /** Cheapest price for this game at any store shown, and where. */
    lowest: number;
    lowestAt: string;
    /** How many stores shown have it. */
    stores: number;
    /** Not ticked until you tick it. */
    startsOff?: boolean;
}

export interface StoreGroup {
    key: string;
    name: string;
    country: string;
    url: string | null;
    viaMeepleTracker: boolean;
    rows: Row[];
}

/** New-in-box offers grouped by store. Canadian stores first, then the ones with most games. */
export function groupByStore(games: Game[], offers: Offer[]): StoreGroup[] {
    const ids = new Set(games.map(g => g.id));
    const byId = new Map(games.map(g => [g.id, g]));
    const relevant = offers.filter(o => ids.has(o.gameId) && (o.source === 'store' || o.source === 'meepletracker') && o.price !== null);

    const lowest = new Map<string, Offer>();
    const storeCount = new Map<string, number>();
    for (const o of relevant) {
        const best = lowest.get(o.gameId);
        if (!best || o.price! < best.price!) lowest.set(o.gameId, o);
        storeCount.set(o.gameId, (storeCount.get(o.gameId) ?? 0) + 1);
    }

    const groups = new Map<string, StoreGroup>();
    for (const o of relevant) {
        const key = o.storeKey ?? `mt:${o.where}`;
        let group = groups.get(key);
        if (!group) {
            const store = STORES.find(s => s.key === o.storeKey);
            group = { key, name: o.where, country: o.country, url: store?.url ?? null, viaMeepleTracker: !store, rows: [] };
            groups.set(key, group);
        }
        if (group.rows.some(r => r.game.id === o.gameId)) continue;
        const best = lowest.get(o.gameId)!;
        group.rows.push({ key: `${o.gameId}|${key}`, game: byId.get(o.gameId)!, offer: o, lowest: best.price!, lowestAt: best.where, stores: storeCount.get(o.gameId)! });
    }
    return [...groups.values()].sort((a, b) =>
        Number(a.country !== 'CA') - Number(b.country !== 'CA') || b.rows.length - a.rows.length || a.name.localeCompare(b.name));
}

/**
 * Offers from stores we can't name (BoardGamePrices), as one table. Kept apart from the real groups: it's never one
 * order. A game can be in it several times, so its rows start unticked. null when there are none.
 */
export function unknownStore(games: Game[], offers: Offer[], groups: StoreGroup[]): StoreGroup | null {
    const byId = new Map(games.map(g => [g.id, g]));
    const mine = offers.filter(o => o.source === 'boardgameprices' && o.price !== null && byId.has(o.gameId));
    if (!mine.length) return null;
    const all = [...groups.flatMap(g => g.rows.map(r => r.offer)), ...mine];
    const rows = mine.map((offer): Row => {
        const same = all.filter(o => o.gameId === offer.gameId);
        const best = same.reduce((a, b) => b.price! < a.price! ? b : a);
        return { key: `${offer.gameId}|${offer.url}`, game: byId.get(offer.gameId)!, offer, lowest: best.price!, lowestAt: best.where, stores: same.length, startsOff: true };
    });
    return { key: 'unknown', name: 'Unknown store', country: '', url: null, viaMeepleTracker: false, rows };
}

/** Each game once, at the store where it is cheapest. */
export function cheapestPlan(groups: StoreGroup[]): { group: StoreGroup; rows: Row[]; total: number }[] {
    const picked = new Map<string, { group: StoreGroup; row: Row }>();
    for (const group of groups) {
        for (const row of group.rows) {
            const current = picked.get(row.game.id);
            // Ties go to the store that comes first: Canadian, then the one with more games.
            if (!current || row.offer.price! < current.row.offer.price!) picked.set(row.game.id, { group, row });
        }
    }
    const plan = new Map<StoreGroup, Row[]>();
    for (const { group, row } of picked.values()) plan.set(group, [...(plan.get(group) ?? []), row]);
    return [...plan.entries()]
        .map(([group, rows]) => ({ group, rows, total: sum(rows) }))
        .sort((a, b) => b.rows.length - a.rows.length || b.total - a.total);
}

export function sum(rows: Row[]): number {
    return Math.round(rows.reduce((s, r) => s + (r.offer.price ?? 0), 0) * 100) / 100;
}

export function diffPercent(row: Row): number {
    return row.offer.price! - row.lowest < 0.25 ? 0 : Math.round(((row.offer.price! - row.lowest) / row.lowest) * 100);
}

