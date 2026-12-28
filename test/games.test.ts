import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Game, Offer } from '../src/types.ts';
import { matchesPlayers, matchesTime, bestAtLabel, cheapest, isNew, isUsed, dropPercent, isHunted, sortOffers, monthKey, priceVerdict, FRENCH } from '../src/lib/games.ts';

function game(over: Partial<Game> = {}): Game {
    return {
        id: '1', name: 'Test', year: 2020, expansion: false, cover: '', image: '', minPlayers: 2, maxPlayers: 4, time: 45,
        bggRating: 7, bggRank: null, myRating: null, plays: 0, lastPlayed: null, designers: [], bestAt: [3], recommendedAt: [2, 3, 4],
        lists: ['owned'], comment: '', wishlistComment: '', ...over,
    };
}

function offer(over: Partial<Offer> = {}): Offer {
    return {
        gameId: '1', source: 'store', where: 'X', storeKey: null, country: 'CA', city: '', price: 50, original: '$50',
        condition: '', url: '', firstSeen: null, checked: null, previousPrice: null, changedAt: null, ...over,
    };
}

test('player count modes', () => {
    const g = game();
    assert.equal(matchesPlayers(g, 3, 'plays'), true);
    assert.equal(matchesPlayers(g, 1, 'plays'), false);
    assert.equal(matchesPlayers(g, 3, 'best'), true);
    assert.equal(matchesPlayers(g, 2, 'best'), false);
    assert.equal(matchesPlayers(g, 2, 'recommended'), true);
    assert.equal(matchesPlayers(g, 3, 'recommended'), false, 'best counts are not "recommended"');
    assert.equal(matchesPlayers(g, 3, ['best', 'recommended']), true);
    assert.equal(matchesPlayers(g, 2, ['best', 'recommended']), true);
    assert.equal(matchesPlayers(g, 1, ['best', 'recommended']), false);
    assert.equal(matchesPlayers(g, 3, []), true, 'no mode = plays');
    assert.equal(matchesPlayers(game({ minPlayers: 2, maxPlayers: 2 }), 2, 'exactly'), true);
    assert.equal(matchesPlayers(g, 2, 'exactly'), false);
});

test('time buckets', () => {
    assert.equal(matchesTime(game({ time: 30 }), ['30']), true);
    assert.equal(matchesTime(game({ time: 45 }), ['30']), false);
    assert.equal(matchesTime(game({ time: 45 }), ['30', '60']), true);
    assert.equal(matchesTime(game({ time: 500 }), []), true);
});

test('best-at labels', () => {
    assert.equal(bestAtLabel(game({ bestAt: [1] })), 'best at solo');
    assert.equal(bestAtLabel(game({ bestAt: [3, 4] })), 'best at 3–4');
    assert.equal(bestAtLabel(game({ bestAt: [2, 4] })), 'best at 2, 4');
    assert.equal(bestAtLabel(game({ bestAt: [] })), '');
});

test('hunted games are on a buying list and not owned', () => {
    assert.equal(isHunted(game({ lists: ['wantToBuy'] })), true);
    assert.equal(isHunted(game({ lists: ['owned', 'wantToBuy'] })), false);
    assert.equal(isHunted(game({ lists: ['dontBuy'] })), false);
});

test('cheapest new and used offers', () => {
    const offers = [offer({ price: 60 }), offer({ price: 40, source: 'meepletracker' }), offer({ price: 30, source: 'seller' }), offer({ price: null, source: 'trader' })];
    assert.equal(cheapest(offers, isNew)?.price, 40);
    assert.equal(cheapest(offers, isUsed)?.price, 30);
});

test('Canadian offers first, then cheapest', () => {
    const sorted = sortOffers([offer({ price: 20, country: 'GB' }), offer({ price: 50 }), offer({ price: 30 })]);
    assert.deepEqual(sorted.map(o => o.price), [30, 50, 20]);
});

test('price drop percent', () => {
    assert.equal(dropPercent(offer({ price: 75, previousPrice: 100 })), 25);
    assert.equal(dropPercent(offer({ price: 100, previousPrice: 90 })), null);
    assert.equal(dropPercent(offer({ price: 28.82, previousPrice: 28.9 })), null);
});

test('month key uses the local date', () => {
    assert.equal(monthKey(new Date(2026, 11, 31, 23, 30)), '2026-12');
});

test('a price is good or high against what BGG sellers ask', () => {
    const g = game({ asking: { low: 38, typical: 50, high: 65, listings: 8 } });
    const verdict = (price: number, over: Partial<Offer> = {}) => priceVerdict(offer({ price, ...over }), g);
    assert.deepEqual([verdict(38), verdict(39), verdict(64), verdict(65)], ['good', null, null, 'high']);
    assert.equal(verdict(20, { country: 'US' }), null, 'shipping from abroad eats the difference');
    assert.equal(verdict(90, { country: 'US' }), 'high');
    assert.equal(verdict(20, { condition: FRENCH }), null);
    assert.equal(priceVerdict(offer({ price: 1 }), game()), null, 'too few listings to tell');
});
