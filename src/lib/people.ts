// BGG users: which names have a page, and what the page knows about someone people.json doesn't cover.
import type { BuyerGame, Game, Offer, PersonGame } from '../types.ts';
import { href } from './router.ts';

/** The page of the person behind an offer, or null when it isn't a person (a store, an unnamed listing). */
export function personHref(o: { source: Offer['source']; where: string }): string | null {
    const isPerson = o.source === 'trader' || o.source === 'seller' || (o.source === 'bggMarket' && o.where !== 'BGG Market');
    return isPerson ? href(`user/${encodeURIComponent(o.where)}`) : null;
}

/** What a person's offers on the site say about them: their used listings and games for trade. */
export function fromOffers(offers: Offer[], games: Record<string, Game>, name: string) {
    const theirs = offers.filter(o => o.where === name && personHref(o));
    const game = (o: Offer): PersonGame => ({
        gameId: o.gameId, name: games[o.gameId]?.name ?? `Game ${o.gameId}`, year: String(games[o.gameId]?.year ?? ''),
        image: games[o.gameId]?.image ?? '', comment: '', condition: o.condition,
    });
    return {
        city: theirs.find(o => o.city)?.city ?? '',
        listings: theirs.filter(o => o.source !== 'trader').map(o => ({ ...game(o), price: o.price ?? 0, symbol: '$', url: o.url })),
        forTrade: theirs.filter(o => o.source === 'trader').map(game),
    };
}

/** Who wants a game on my For Sale list: username → the names of those games. */
export function wantingForSale(buyers: BuyerGame[], games: Record<string, Game>): Map<string, string[]> {
    const wanting = new Map<string, string[]>();
    for (const b of buyers) {
        if (!games[b.gameId]?.lists.includes('forSale')) continue;
        for (const p of b.buyers) wanting.set(p.username, [...(wanting.get(p.username) ?? []), b.name]);
    }
    return wanting;
}
