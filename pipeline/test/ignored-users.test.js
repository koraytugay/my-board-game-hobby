const test = require('node:test');
const assert = require('node:assert');
const { purge, isInactive } = require('../lib/ignored-users');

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

test('inactive means not seen for more than 3 months; unknown is not inactive', () => {
    const now = Date.parse('2026-12-22T12:00:00Z');
    assert.strictEqual(isInactive('2026-09-21', now), true);
    assert.strictEqual(isInactive('2026-09-22', now), false);
    assert.strictEqual(isInactive(undefined, now), false);
});

test('the last-seen date is read from BGG\'s user XML', () => {
    const { parseLastSeen } = require('../fetch-last-seen');
    assert.strictEqual(parseLastSeen('<user id="1"><lastlogin value="2024-01-14" /></user>'), '2024-01-14');
    assert.strictEqual(parseLastSeen('<user id=""></user>'), null);
});
