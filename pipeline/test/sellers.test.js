// Sellers crawler: reducing market API products and rejecting unfiltered responses.
const test = require('node:test');
const assert = require('node:assert/strict');
const { toListing, parsePage, toGame, needsRefresh } = require('../fetch-sellers');

const product = (userid, extra = {}) => ({
    productid: '10', objectid: '286063', producthref: '/market/product/10',
    price: '190.00', currency: 'CAD', currencysymbol: 'C$', prettycondition: 'New',
    utclistdate: '2026-05-05T00:16:06+00:00',
    version: { name: 'English edition' },
    objectlink: { name: 'The 7th Citadel', descriptors: [{ name: 'yearpublished', displayValue: '2024' }], imageSets: { mediacard: { 'src@2x': 'img.png' } } },
    linkeduser: { userid },
    ...extra
});

test('toListing keeps price, condition, version and an absolute link', () => {
    assert.deepEqual(toListing(product(1)), {
        productId: '10', objectId: '286063', name: 'The 7th Citadel', year: '2024', version: 'English edition',
        price: 190, currency: 'CAD', symbol: 'C$', condition: 'New', listed: '2026-05-05T00:16:06+00:00',
        image: 'img.png', url: 'https://boardgamegeek.com/market/product/10'
    });
});

test('toListing copes with a product that has no version or images', () => {
    const listing = toListing(product(1, { version: null, objectlink: { name: 'X' } }));
    assert.equal(listing.version, '');
    assert.equal(listing.image, '');
    assert.equal(listing.year, '');
});

test('parsePage returns the products and BGG’s total', () => {
    const page = parsePage({ products: [product(5)], config: { numitems: 71 } }, 5);
    assert.equal(page.products.length, 1);
    assert.equal(page.total, 71);
});

test('parsePage rejects listings from other users and malformed responses', () => {
    assert.throws(() => parsePage({ products: [product(5), product(6)] }, 5), /other users/);
    assert.throws(() => parsePage({ error: 'nope' }, 5), /no product list/);
});

test('toGame keeps player counts, play time, rating and best-at counts', () => {
    const game = toGame(
        { item: { images: { original: 'box.png' }, minplayers: '1', maxplayers: '4', maxplaytime: '90' } },
        { item: { stats: { average: '8.29' }, polls: { userplayers: { best: [{ min: 1, max: 2 }] } } } });
    assert.deepEqual(game, { image: 'box.png', minPlayers: 1, maxPlayers: 4, playingTime: 90, rating: 8.29, bestAt: ['Solo', '2'] });
});

test('game stats are refetched when missing or older than a month', () => {
    const now = Date.parse('2026-12-02T00:00:00Z');
    assert.equal(needsRefresh(undefined, now), true);
    assert.equal(needsRefresh({ image: 'a', checked: '2026-10-01T00:00:00Z' }, now), true);
    assert.equal(needsRefresh({ image: 'a', checked: '2026-12-01T00:00:00Z' }, now), false);
    assert.equal(needsRefresh({ checked: '2026-12-01T00:00:00Z' }, now), true);
});
