const test = require('node:test');
const assert = require('node:assert');
const { purge } = require('../lib/ignored-users');

const ignored = new Set(['sam']);

test('purge removes ignored users from every data file, ignoring case', () => {
    assert.deepStrictEqual(purge('sellers.json', { sellers: { Sam: {}, Kim: {} } }, ignored), { sellers: { Kim: {} } });
    assert.deepStrictEqual(purge('people.json', { users: { SAM: {} } }, ignored), { users: {} });
    assert.deepStrictEqual(purge('tracked-sellers.json', [{ username: 'Sam' }], ignored), []);
    assert.deepStrictEqual(purge('fortrade.json', { games: { 1: { listers: [{ username: 'Sam' }] } } }, ignored).games[1].listers, []);
    assert.deepStrictEqual(purge('buyers.json', { games: { 1: { people: [{ username: 'sam' }] } } }, ignored).games[1].people, []);
});

test('purge reprices a BGG Market entry from the listings left', () => {
    const file = { 1: { bggMarket: { available: true, price: 'C$10', url: 'a', listings: [{ seller: 'Sam', price: 'C$10', url: 'a' }, { seller: 'Kim', price: 'C$20', url: 'b' }] } } };
    const { bggMarket } = purge('availability.json', file, ignored)[1];
    assert.deepStrictEqual([bggMarket.price, bggMarket.url, bggMarket.listings.length], ['C$20', 'b', 1]);
});

test('purge keeps a store that shares a name with an ignored user', () => {
    const runs = [{ events: [{ source: 'store', where: 'Sam' }, { source: 'trader', where: 'Sam' }] }];
    assert.deepStrictEqual(purge('feed-archive.json', runs, ignored)[0].events, [{ source: 'store', where: 'Sam' }]);
});
