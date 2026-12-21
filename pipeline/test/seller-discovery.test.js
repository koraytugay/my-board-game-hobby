// Seller discovery: which BGG Market sellers from the stock check get tracked on the Sellers page.
const test = require('node:test');
const assert = require('node:assert/strict');
const { discoverSellers } = require('../lib/seller-discovery');
const { parseBggMarket } = require('../lib/stores/bgg-market');

const listing = (seller, sellerId, sellerCity, sellerState = 'Ontario') => ({ seller, sellerId, sellerCity, sellerState });
const availability = listings => ({ 1: { bggMarket: { listings } } });

test('discoverSellers adds Ontario sellers in a pickup city', () => {
    const found = discoverSellers([availability([listing('boetie77', 111, 'Markham'), listing('far', 222, 'Ottawa')])], [], []);
    assert.deepEqual(found, [{ username: 'boetie77', userid: 111, city: 'Markham' }]);
});

test('discoverSellers accepts GTA and a pickup city inside a longer name', () => {
    const found = discoverSellers([availability([
        listing('haustor', 1, 'GTA'), listing('ny', 2, 'North York, Toronto'), listing('ham', 3, 'Hamilton'), listing('torontonian', 4, 'Torontonian Hills')
    ])], [], []);
    assert.deepEqual(found.map(s => s.username), ['haustor', 'ny']);
});

test('discoverSellers skips tracked and ignored sellers, case-insensitively', () => {
    const found = discoverSellers(
        [availability([listing('Kartag', 1, 'Toronto'), listing('ammut', 2, 'Toronto'), listing('newone', 3, 'toronto ')])],
        [{ username: 'kartag', userid: 1 }],
        ['AMMUT']);
    assert.deepEqual(found.map(s => s.username), ['newone']);
});

test('discoverSellers needs a seller id and the right province', () => {
    const found = discoverSellers([availability([
        listing('noid', null, 'Toronto'),
        listing('elsewhere', 5, 'Toronto', 'Quebec'),
        { seller: 'old', price: 'C$10' }   // saved before locations were recorded
    ])], [], []);
    assert.deepEqual(found, []);
});

test('discoverSellers lists a seller once across games and files', () => {
    const found = discoverSellers([
        { 1: { bggMarket: { listings: [listing('dup', 7, 'Oakville')] } }, 2: { bggMarket: { listings: [listing('dup', 7, 'Oakville')] } } },
        availability([listing('dup', 7, 'Oakville')])
    ], [], []);
    assert.equal(found.length, 1);
});

test('the BGG Market stock check records the seller id, city and province', () => {
    const product = {
        price: '40.00', currency: 'CAD', currencysymbol: 'C$', itemlocation_code: 'CA', producthref: '/market/product/1',
        prettycondition: 'New', linkeduser: { userid: 111, username: 'boetie77', city: 'Markham', state: 'Ontario' }
    };
    const result = parseBggMarket({ products: [product] }, 'Game', 'https://example.test', null, []);
    assert.equal(result.listings[0].sellerId, 111);
    assert.equal(result.listings[0].sellerCity, 'Markham');
    assert.equal(result.listings[0].sellerState, 'Ontario');
});
