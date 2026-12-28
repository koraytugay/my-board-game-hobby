// What's worth doing now: games to buy, and people to sell to. Pure functions, tested in test/actions.test.ts.
import type { BuyerGame, Game, ListKey, Offer, People } from '../types.ts';
import { IMPORT_HANDLING, STORES, type Store } from '../stores.ts';
import { IMPORT_FREE_UNDER, delivery } from './buyplan.ts';
import { isNew } from './games.ts';
import { fromOffers } from './people.ts';
import { nearToronto } from './places.ts';

const BUY_LISTS: ListKey[] = ['wantToBuy', 'likeToHave'];
const TAKE_LISTS: ListKey[] = ['wantToBuy', 'wantInTrade', 'likeToHave', 'thinkingAbout'];

export interface StoreDeal { offer: Offer; store: Store | null; /** Shipping and import fee; null when we don't know. */ extra: number | null }
export interface BuyAction {
    /** For hiding it: changes when the deal does, so a hidden game comes back with a new
     *  price. Whole dollars: exchange rates move foreign prices by cents. */
    key: string;
    game: Game;
    deal: StoreDeal | null;
    /** The cheapest used copy: near Toronto if there is one. */
    used: Offer | null;
    usedNear: boolean;
    stores: number;
}

const total = (d: StoreDeal) => d.offer.price! + (d.extra ?? 0);
const byPrice = (a: Offer, b: Offer) => a.price! - b.price!;

/** Every game on Want to Buy and Like to Have that can be bought, new or used. The easiest and cheapest to get first. */
export function buyActions(games: Record<string, Game>, offers: Offer[]): BuyAction[] {
    const actions = Object.values(games).filter(g => !g.lists.includes('owned') && BUY_LISTS.some(l => g.lists.includes(l))).flatMap((game): BuyAction[] => {
        const mine = offers.filter(o => o.gameId === game.id && o.price !== null);
        const deals = mine.filter(isNew).map((offer): StoreDeal => {
            // The source says what shipping costs: no store rules needed.
            if (offer.shipping != null) return { offer, store: null, extra: offer.shipping + (offer.country !== 'CA' && offer.price! > IMPORT_FREE_UNDER ? IMPORT_HANDLING : 0) };
            const store = STORES.find(s => s.key === offer.storeKey) ?? null;
            if (!store?.shipping) return { offer, store, extra: null };
            const { shipping, handling } = delivery(store, offer.price!);
            return { offer, store, extra: shipping + handling };
        // What it costs at the door. Unknown shipping can't be compared, so those come after.
        }).sort((a, b) => Number(a.extra === null) - Number(b.extra === null) || total(a) - total(b));
        const copies = mine.filter(o => o.source === 'bggMarket').sort(byPrice);
        const near = copies.find(o => nearToronto(o.city));
        const used = near ?? copies[0] ?? null;
        if (!deals.length && !used) return [];
        const deal = deals[0] ?? null;
        return [{
            key: `buy|${game.id}|${deal ? `${deal.offer.where} ${Math.round(deal.offer.price!)}` : ''}|${used ? `${used.url} ${Math.round(used.price!)}` : ''}`,
            game, deal, used, usedNear: !!near, stores: new Set(deals.map(d => d.offer.where)).size,
        }];
    });
    // Can be picked up, then sent within Canada, then from abroad.
    const effort = (a: BuyAction) => a.usedNear || a.deal?.store?.shipping?.pickup ? 0 : a.used || a.deal?.offer.country === 'CA' ? 1 : 2;
    const cost = (a: BuyAction) => Math.min(a.deal ? total(a.deal) : Infinity, a.used?.price ?? Infinity);
    const list = (a: BuyAction) => a.game.lists.includes('wantToBuy') ? 0 : 1;
    return actions.sort((a, b) => list(a) - list(b) || effort(a) - effort(b) || cost(a) - cost(b) || a.game.name.localeCompare(b.game.name));
}

export interface PersonAction {
    key: string;
    name: string;
    city: string;
    near: boolean;
    /** My listings on their Want to Buy list, dearest first. */
    buys: BuyerGame[];
    /** My listings only on their Want in Trade list. */
    trades: BuyerGame[];
    /** Games of theirs on my lists, for sale or trade. */
    has: { gameId: string; name: string; price: number | null }[];
}

export const worth = (listings: BuyerGame[]) => listings.reduce((n, l) => n + l.price, 0);

/**
 * Who to sell to: everyone around Toronto who wants something I'm selling (one meetup, no shipping), and
 * people elsewhere in Canada who also have a game I want. The most to sell in one go first.
 */
export function peopleActions(games: Record<string, Game>, offers: Offer[], buyers: BuyerGame[], people: People): PersonAction[] {
    const names = [...new Set(buyers.flatMap(b => b.buyers.map(p => p.username)))];
    const wanted = (id: string) => !!games[id] && !games[id].lists.includes('owned') && TAKE_LISTS.some(l => games[id].lists.includes(l));
    return names.flatMap((name): PersonAction[] => {
        const entries = buyers.flatMap(listing => listing.buyers.filter(p => p.username === name).map(p => ({ listing, p })));
        const offered = fromOffers(offers, games, name);
        const person = people[name];
        const city = person?.city || entries.find(e => e.p.city)?.p.city || offered.city;
        const near = nearToronto(city);
        const has = new Map<string, PersonAction['has'][number]>();
        // Their own lists when we've read them; a listing (with a price) before the same game for trade.
        for (const g of [...(person?.listings ?? offered.listings), ...(person?.forTrade ?? offered.forTrade)]) {
            if (wanted(g.gameId) && !has.has(g.gameId)) has.set(g.gameId, { gameId: g.gameId, name: g.name, price: g.price ?? null });
        }
        if (!near && !has.size) return [];
        const on = (buy: boolean) => entries.filter(e => e.p.lists.includes('buy') === buy).map(e => e.listing).sort((a, b) => b.price - a.price);
        const ids = (l: { gameId: string }[]) => l.map(g => g.gameId).sort().join();
        return [{ key: `person|${name}|${ids(entries.map(e => e.listing))}|${ids([...has.values()])}`, name, city, near, buys: on(true), trades: on(false), has: [...has.values()] }];
    }).sort((a, b) => Number(b.near) - Number(a.near) || worth(b.buys) - worth(a.buys) || worth(b.trades) - worth(a.trades)
        || b.has.length - a.has.length || a.name.localeCompare(b.name));
}
