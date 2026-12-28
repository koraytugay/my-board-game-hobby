// The rules about what to show (scripts/build-data.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Game, ListKey } from '../src/types.ts';
import { askingPrice, buildOffers, markForSale, setRawReader, toCad } from '../scripts/build-data.ts';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const FRESH = '2026-12-22T00:00:00Z';

const games = (lists: Record<string, ListKey[]>) =>
    Object.fromEntries(Object.entries(lists).map(([id, l]) => [id, { id, lists: l } as Game]));
const inStock = (price: string, lastChecked = FRESH) => ({ available: true, price, url: 'u', lastChecked });

function offers(files: Record<string, unknown>, g = games({ 1: ['wantToBuy'] })) {
    setRawReader(file => files[file]);
    return buildOffers(g, NOW);
}

test('prices are converted to CAD', () => {
    assert.equal(toCad('$59.95'), 59.95);
    assert.equal(toCad('£10.00'), 19);
    assert.equal(toCad('€10'), 16.5);
    assert.equal(toCad('US$10'), 14);
    assert.equal(toCad('$1,200.50'), 1200.5);
    assert.equal(toCad(''), null);
});

test('store offers: cheap matches and stale checks are dropped', () => {
    const found = offers({
        'availability.json': { 1: {
            boardGameBliss: inStock('$50'),
            fourZeroOneGames: inStock('$5.00'),
            greatBoardgames: inStock('$50', '2026-12-18T00:00:00Z'),
        } },
    });
    assert.deepEqual(found.map(o => o.where), ['BoardGameBliss']);
});

test('a game only wanted in trade gets no store offers', () => {
    const files = { 'availability.json': { 1: { boardGameBliss: inStock('$50') } } };
    assert.equal(offers(files, games({ 1: ['wantInTrade'] })).length, 0);
    assert.equal(offers(files, games({ 1: ['wantInTrade', 'wantToBuy'] })).length, 1);
});

test('MeepleTracker: our own check wins, ignored stores are dropped', () => {
    const mt = (store: string) => ({ store, country: 'CA', price: 40, url: store });
    const found = offers({
        'availability.json': { 1: { boardGameBliss: inStock('$50') } },
        'meepletracker.json': { games: { 1: { offers: [mt('BoardGameBliss'), mt('Spiele-Offensive'), mt('Elsewhere')] } } },
    });
    assert.deepEqual(found.map(o => `${o.source} ${o.where}`), ['store BoardGameBliss', 'meepletracker Elsewhere']);
});

test('skipped sellers are dropped from every source', () => {
    const files = {
        'availability.json': { 1: { bggMarket: { ...inStock('C$30.00 CAD'), listings: [{ price: 'C$30.00 CAD', seller: 'Sam', url: 'l' }] } } },
        'fortrade.json': { games: { 1: { listers: [{ username: 'Sam' }] } } },
    };
    assert.equal(offers(files).length, 2);
    assert.equal(offers({ ...files, 'skipped-sellers.json': ['sam'] }).length, 0);
});

test('For Sale is what is listed on the Marketplace', () => {
    const g = games({ 1: ['owned'] });
    markForSale(g, [{ gameId: '1', name: 'A' }, { gameId: '2', name: 'B' }]);
    assert.deepEqual([g['1'].lists, g['2'].lists, g['2'].name], [['owned', 'forSale'], ['forSale'], 'B']);
});

test('the asking price is the middle one of recent listings, in CAD', () => {
    const l = (price: number, currency = 'CAD', listed = '2026-06-01') => ({ price, currency, listed });
    assert.deepEqual(askingPrice([l(10), l(20), l(100, 'USD'), l(40), l(50)], NOW), { low: 20, typical: 40, high: 50, listings: 5 });
    assert.equal(askingPrice([l(10), l(20), l(30), l(40), l(50, 'CAD', '2023-06-01')], NOW), null, 'old listings do not count');
    assert.equal(askingPrice([l(10), l(20), l(30), l(40), l(50, 'XYZ')], NOW), null, 'nor do unknown currencies');
});

test('BoardGamePrices: the cheapest per country with shipping, also at a price we already show', () => {
    const o = (country: string, price: number, shipping: number | null, over = {}) => ({ country, price, shipping, url: `${country}${price}`, ...over });
    const files = {
        'availability.json': { 1: { boardGameBliss: inStock('$50') } },
        'boardgameprices.json': { games: { 1: { checked: FRESH, offers: [o('CA', 50, 5), o('CA', 48, 5, { french: true }), o('CA', 55, null), o('GB', 30, 40), o('GB', 40, 20), o('DE', 4, 10)] } } },
    };
    const found = offers(files).filter(x => x.source === 'boardgameprices');
    assert.deepEqual(found.map(x => [x.where, x.price, x.shipping, x.condition]), [['Store in Canada', 50, 5, ''], ['Store in the UK', 40, 20, '']]);
    assert.equal(offers(files, games({ 1: ['wantInTrade'] })).length, 0);
});

test('Mission: Fun & Games is Boardgames.ca, which it runs: shown once', () => {
    const mt = { games: { 1: { offers: [{ store: 'Mission: Fun & Games', country: 'CA', price: 50, url: 'm' }] } } };
    assert.deepEqual(offers({ 'availability.json': { 1: { boardgamesCa: inStock('$50') } }, 'meepletracker.json': mt }).map(o => `${o.source} ${o.where}`), ['store Boardgames.ca']);
    assert.deepEqual(offers({ 'meepletracker.json': mt }).map(o => o.where), ['Boardgames.ca']);
});
