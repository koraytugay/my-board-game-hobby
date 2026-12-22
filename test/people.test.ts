import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BuyerGame, Offer } from '../src/types.ts';
import { fromOffers, personHref, wantingMyListings } from '../src/lib/people.ts';

const offer = (source: Offer['source'], where: string, gameId = '1'): Offer => ({
    gameId, source, where, storeKey: null, country: 'CA', city: source === 'trader' ? 'Toronto' : '', price: source === 'trader' ? null : 30,
    original: '', condition: 'Good', url: 'u', firstSeen: null, checked: null, previousPrice: null, changedAt: null,
});

test('only people get a page', () => {
    assert.equal(personHref(offer('trader', 'a b')), '#/user/a%20b');
    assert.equal(personHref(offer('bggMarket', 'sam')), '#/user/sam');
    assert.equal(personHref(offer('bggMarket', 'BGG Market')), null);
    assert.equal(personHref(offer('store', '401 Games')), null);
});

test('a person page is filled from their offers', () => {
    const found = fromOffers([offer('trader', 'sam'), offer('seller', 'sam', '2'), offer('seller', 'other'), offer('store', 'sam')], {}, 'sam');
    assert.equal(found.city, 'Toronto');
    assert.deepEqual(found.forTrade.map(g => g.gameId), ['1']);
    assert.deepEqual(found.listings.map(g => [g.gameId, g.price]), [['2', 30]]);
});

test('who wants my listings, and which', () => {
    const want = (name: string, ...names: string[]) => ({ name, buyers: names.map(username => ({ username })) }) as BuyerGame;
    assert.deepEqual([...wantingMyListings([want('A', 'sam'), want('B', 'sam', 'alex')])], [['sam', ['A', 'B']], ['alex', ['B']]]);
});
