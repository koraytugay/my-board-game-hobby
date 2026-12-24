// The rules about what to show (scripts/build-data.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Game, ListKey } from '../src/types.ts';
import { buildOffers, markForSale, setRawReader, toCad } from '../scripts/build-data.ts';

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
