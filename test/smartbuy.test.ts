import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Game, Offer } from '../src/types.ts';
import { groupByStore, cheapestPlan, unknownStore } from '../src/lib/smartbuy.ts';

const game = (id: string): Game => ({
    id, name: `Game ${id}`, year: 2020, expansion: false, cover: '', image: '', minPlayers: 1, maxPlayers: 4, time: 30,
    bggRating: 7, bggRank: null, myRating: null, plays: 0, lastPlayed: null, designers: [], bestAt: [], recommendedAt: [],
    lists: ['wantToBuy'], comment: '', wishlistComment: '',
});

const offer = (gameId: string, where: string, price: number, over: Partial<Offer> = {}): Offer => ({
    gameId, source: 'store', where, storeKey: where.toLowerCase(), country: 'CA', city: '', price, original: '', condition: '',
    url: '', firstSeen: null, checked: null, previousPrice: null, changedAt: null, ...over,
});

const games = [game('1'), game('2'), game('3')];

test('groups new-in-box offers by store, Canadian stores first, then most games', () => {
    const groups = groupByStore(games, [
        offer('1', 'Zatu', 20, { country: 'GB' }), offer('2', 'Zatu', 20, { country: 'GB' }), offer('3', 'Zatu', 20, { country: 'GB' }),
        offer('1', 'A', 30), offer('2', 'B', 25), offer('3', 'B', 40),
        offer('1', 'Seller', 5, { source: 'seller', storeKey: null }),
    ]);
    assert.deepEqual(groups.map(g => g.name), ['B', 'A', 'Zatu']);
});

test('each row knows the lowest price and how many stores have the game', () => {
    const [a] = groupByStore(games, [offer('1', 'A', 30), offer('1', 'B', 24)]).filter(g => g.name === 'A');
    assert.equal(a.rows[0].lowest, 24);
    assert.equal(a.rows[0].lowestAt, 'B');
    assert.equal(a.rows[0].stores, 2);
});

test('games not on the given lists are left out', () => {
    assert.equal(groupByStore([game('1')], [offer('9', 'A', 10)]).length, 0);
});

test('the cheapest plan takes every game once, at its cheapest store', () => {
    const plan = cheapestPlan(groupByStore(games, [
        offer('1', 'A', 30), offer('1', 'B', 24), offer('2', 'B', 25), offer('3', 'A', 10), offer('3', 'B', 12),
    ]));
    const byStore = Object.fromEntries(plan.map(p => [p.group.name, p.rows.map(r => r.game.id).sort()]));
    assert.deepEqual(byStore, { B: ['1', '2'], A: ['3'] });
    assert.equal(plan.reduce((s, p) => s + p.total, 0), 59);
});

test('MeepleTracker stores we do not check get their own group', () => {
    const groups = groupByStore(games, [offer('1', 'Noble Knight', 50, { source: 'meepletracker', storeKey: null, country: 'US' })]);
    assert.equal(groups[0].key, 'mt:Noble Knight');
    assert.equal(groups[0].viaMeepleTracker, true);
});

test('offers without a store name are one table of their own, compared with every store, unticked at first', () => {
    const bgp = (gameId: string, country: string, price: number) => offer(gameId, `Store in ${country}`, price, { source: 'boardgameprices', storeKey: null, country, url: `${gameId}${country}` });
    const offers = [bgp('1', 'GB', 30), bgp('1', 'CA', 18), bgp('2', 'CA', 30), bgp('9', 'CA', 30), offer('1', 'A', 20)];
    const groups = groupByStore(games, offers);
    assert.deepEqual(groups.map(g => g.name), ['A']);
    const rows = unknownStore(games, offers, groups)!.rows;
    assert.deepEqual(rows.map(r => [r.game.id, r.offer.country, r.lowest, r.stores, r.startsOff]), [['1', 'GB', 18, 3, true], ['1', 'CA', 18, 3, true], ['2', 'CA', 30, 1, true]]);
    assert.equal(new Set(rows.map(r => r.key)).size, 3);
    assert.equal(unknownStore(games, [offer('1', 'A', 20)], groups), null);
});
