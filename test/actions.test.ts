import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BuyerGame, Game, ListKey, Offer, People } from '../src/types.ts';
import { buyActions, peopleActions, worth } from '../src/lib/actions.ts';

const games = (lists: Record<string, ListKey[]>) => Object.fromEntries(Object.entries(lists).map(([id, l]) => [id, { id, name: `Game ${id}`, lists: l }])) as unknown as Record<string, Game>;
const offer = (gameId: string, over: Partial<Offer>) => ({ gameId, source: 'store', where: over.storeKey ?? 'X', storeKey: null, country: 'CA', city: '', price: 50, original: '', condition: '', url: 'u', firstSeen: null, ...over }) as Offer;

test('buy: every wanted game that can be had, not owned ones or trade-only ones', () => {
    const g = games({ 1: ['wantToBuy'], 2: ['wantToBuy', 'owned'], 3: ['wantInTrade'], 4: ['wantToBuy'], 5: ['likeToHave'] });
    const found = buyActions(g, ['1', '2', '3', '5'].map(id => offer(id, { storeKey: 'boardGameBliss' })));
    assert.deepEqual(found.map(a => a.game.id), ['1', '5']);
});

test('buy: the best store is the cheapest at the door, not on the shelf', () => {
    const [a] = buyActions(games({ 1: ['wantToBuy'] }), [
        offer('1', { storeKey: 'kbHobbies', price: 45 }), offer('1', { storeKey: 'fourZeroOneGames', price: 55 }), offer('1', { where: 'Mystery', source: 'meepletracker', price: 10 }),
    ]);
    assert.equal(a.deal!.offer.storeKey, 'fourZeroOneGames');
    assert.equal(a.deal!.extra, 0);
    assert.equal(a.stores, 3);
});

test('buy: a used copy near Toronto comes before a cheaper one far away', () => {
    const [a] = buyActions(games({ 1: ['wantToBuy'] }), [
        offer('1', { source: 'bggMarket', price: 30, city: 'Calgary, Alberta' }), offer('1', { source: 'bggMarket', price: 40, city: 'Toronto, Ontario' }),
    ]);
    assert.deepEqual([a.used!.price, a.usedNear, a.deal], [40, true, null]);
});

test('buy: pickup first, then Canada, then abroad', () => {
    const g = games({ 1: ['wantToBuy'], 2: ['wantToBuy'], 3: ['wantToBuy'] });
    const found = buyActions(g, [offer('1', { storeKey: 'zatu', country: 'GB', price: 10 }), offer('2', { storeKey: 'jjCards', price: 20 }), offer('3', { storeKey: 'boardGameBliss', price: 90 })]);
    assert.deepEqual(found.map(a => a.game.id), ['3', '2', '1']);
});

test('buy: the key changes with the price, so a hidden game comes back', () => {
    const key = (price: number) => buyActions(games({ 1: ['wantToBuy'] }), [offer('1', { storeKey: 'jjCards', price })])[0].key;
    assert.equal(key(20), key(20));
    assert.notEqual(key(20), key(19));
});

const buyer = (username: string, city: string, lists: string[] = ['buy']) => ({ username, city, lists, updated: '', comment: '' });
const listing = (gameId: string, price: number, buyers: ReturnType<typeof buyer>[]) => ({ gameId, name: `Mine ${gameId}`, price, symbol: 'C$', buyers }) as unknown as BuyerGame;

test('people: everyone near Toronto, others only when they have what I want', () => {
    const mine = [listing('9', 25, [buyer('far', 'Regina, Saskatchewan'), buyer('farNothing', 'Regina, Saskatchewan'), buyer('near', 'Toronto, ON'), buyer('nearNothing', 'Toronto, ON')])];
    const g = games({ 1: ['wantInTrade'], 2: ['wantToBuy', 'owned'] });
    const people = { near: { username: 'near', city: 'Toronto, ON', listings: [], forTrade: [{ gameId: '1', name: 'Game 1' }, { gameId: '2', name: 'Game 2' }] } } as unknown as People;
    const found = peopleActions(g, [offer('1', { source: 'trader', where: 'far', price: null })], mine, people);
    assert.deepEqual(found.map(p => [p.name, p.near, p.has.map(h => h.gameId)]), [['near', true, ['1']], ['nearNothing', true, []], ['far', false, ['1']]]);
});

test('people: the most to sell first, and trades apart from buys', () => {
    const t = 'Toronto, ON';
    const mine = [listing('1', 25, [buyer('one', t), buyer('two', t), buyer('trader', t, ['trade'])]), listing('2', 40, [buyer('two', t), buyer('trader', t, ['trade'])]), listing('3', 90, [buyer('trader', t, ['trade'])])];
    const found = peopleActions({}, [], mine, {});
    assert.deepEqual(found.map(p => [p.name, worth(p.buys), worth(p.trades)]), [['two', 65, 0], ['one', 25, 0], ['trader', 0, 155]]);
    assert.deepEqual(found[0].buys.map(l => l.gameId), ['2', '1']);
});

test('buy: shipping the source gives counts, with the import fee from abroad', () => {
    const bgp = (country: string, shipping: number | null) => offer('1', { source: 'boardgameprices', where: country, country, price: 40, shipping });
    const extra = (o: Offer) => buyActions(games({ 1: ['wantToBuy'] }), [o])[0].deal!.extra;
    assert.deepEqual([extra(bgp('CA', 5)), extra(bgp('GB', 24)), extra(bgp('GB', null))], [5, 34, null]);
});
