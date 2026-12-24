// What's worth doing now: games to buy, and people to message. Pure functions, tested in test/actions.test.ts.
import type { BuyerGame, Game, ListKey, Offer, People } from '../types.ts';
import { STORES, type Store } from '../stores.ts';
import { delivery } from './buyplan.ts';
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
        const deals = mine.filter(o => o.source === 'store' || o.source === 'meepletracker').map((offer): StoreDeal => {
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
    /** My listings they want. */
    wants: BuyerGame[];
    /** Games of theirs on my lists, for sale or trade. */
    has: { gameId: string; name: string; price: number | null }[];
}

/** People in Canada who want something I'm selling and have something I want. Around Toronto first. */
export function peopleActions(games: Record<string, Game>, offers: Offer[], buyers: BuyerGame[], people: People): PersonAction[] {
    const names = [...new Set(buyers.flatMap(b => b.buyers.map(p => p.username)))];
    const wanted = (id: string) => !!games[id] && !games[id].lists.includes('owned') && TAKE_LISTS.some(l => games[id].lists.includes(l));
    return names.flatMap((name): PersonAction[] => {
        const offered = fromOffers(offers, games, name);
        const person = people[name];
        const has = new Map<string, PersonAction['has'][number]>();
        // Their own lists when we've read them; a listing (with a price) before the same game for trade.
        for (const g of [...(person?.listings ?? offered.listings), ...(person?.forTrade ?? offered.forTrade)]) {
            if (wanted(g.gameId) && !has.has(g.gameId)) has.set(g.gameId, { gameId: g.gameId, name: g.name, price: g.price ?? null });
        }
        if (!has.size) return [];
        const wants = buyers.filter(b => b.buyers.some(p => p.username === name)).sort((a, b) => b.price - a.price);
        const city = person?.city || wants[0].buyers.find(p => p.username === name)!.city || offered.city;
        const ids = (l: { gameId: string }[]) => l.map(g => g.gameId).sort().join();
        return [{ key: `person|${name}|${ids(wants)}|${ids([...has.values()])}`, name, city, near: nearToronto(city), wants, has: [...has.values()] }];
    }).sort((a, b) => Number(b.near) - Number(a.near)
        || Math.min(b.wants.length, b.has.length) - Math.min(a.wants.length, a.has.length)
        || b.wants.length + b.has.length - a.wants.length - a.has.length || a.name.localeCompare(b.name));
}
