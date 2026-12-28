// Boardgamesnmore's catalogue and BoardGamePrices' answers.
const test = require('node:test');
const assert = require('node:assert/strict');
const { findInCatalogue } = require('../lib/stores/boardgames-n-more');
const { selectOffers } = require('../fetch-boardgameprices');

test('Boardgamesnmore: availability decides, not stock_status, and a special price wins', () => {
    const p = (name, over) => ({ name, price: 50, special: null, availability: 'in_stock', stock_status: 'In Stock', primary_category: 'Board Games', url: name, ...over });
    const products = [p('Coffee Roaster', { availability: 'out_of_stock' }), p('Tiwanaku', { special: 44.5 }), p('Hadrian&#039;s Wall')];
    assert.deepEqual(findInCatalogue(products, 'Coffee Roaster'), { available: false, price: '$50.00', url: 'Coffee Roaster' });
    assert.deepEqual(findInCatalogue(products, 'Tiwanaku'), { available: true, price: '$44.50', url: 'Tiwanaku' });
    assert.equal(findInCatalogue(products, "Hadrian's Wall").available, true);
    assert.equal(findInCatalogue(products, 'Verdant'), null);
});

test('BoardGamePrices: only what is in stock, in English, or in French from Canada', () => {
    const price = (country, over) => ({ country, product: 40, shipping: '5.00', shipping_known: true, stock: 'Y', link: country, ...over });
    const found = selectOffers([
        { external_id: '1', versions: { lang: ['GB', 'DE'] }, prices: [price('GB'), price('DE', { stock: 'N' }), price('CA', { shipping: 0, shipping_known: false })] },
        { external_id: '1', versions: { lang: ['FR'] }, prices: [price('FR'), price('CA')] },
        { external_id: '2', versions: { lang: ['DE'] }, prices: [price('DE')] },
        { external_id: '3', versions: [], prices: [price('BE')] },
    ]);
    assert.deepEqual(found, {
        1: [{ country: 'GB', price: 40, shipping: 5, url: 'GB' }, { country: 'CA', price: 40, shipping: null, url: 'CA' }, { country: 'CA', price: 40, shipping: 5, french: true, url: 'CA' }],
        3: [{ country: 'BE', price: 40, shipping: 5, url: 'BE' }],
    });
});
