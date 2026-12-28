const test = require('node:test');
const assert = require('node:assert');
const { parseThings, parseMarketplace } = require('../lib/bgg-xml');

const thing = (id, best, recommended, links = '') => `<item type="boardgame" id="${id}">${links}
    <poll-summary name="suggested_numplayers"><result name="bestwith" value="${best}" /><result name="recommmendedwith" value="${recommended}" /></poll-summary></item>`;

test('parseThings reads the designers and the player-count verdicts', () => {
    const links = '<link type="boardgamecategory" id="1" value="Economic" /><link type="boardgamedesigner" id="4" value="Scott O&#039;Gara" />';
    const [a, b] = parseThings(`<items>${thing(5, 'Best with 4 players', 'Recommended with 1, 3–6 players', links)}${thing(6, '', '')}</items>`);
    assert.deepStrictEqual(a, {
        id: '5', designers: ["Scott O'Gara"], best: [{ min: '4', max: '4' }],
        recommended: [{ min: '1', max: '1' }, { min: '3', max: '6' }],
    });
    assert.deepStrictEqual(b, { id: '6', designers: [], best: [], recommended: [] });
});

test('parseThings copes with a game that has no poll', () => {
    assert.deepStrictEqual(parseThings('<items><item type="boardgame" id="7"></item></items>'), [{ id: '7', designers: [], best: [], recommended: [] }]);
});

test('parseMarketplace reads what sellers ask', () => {
    const listing = '<listing><listdate value="Thu, 04 May 2023 03:03:48 +0000" /><price currency="USD" value="12.99" /><condition value="new" /></listing>';
    const xml = `<items><item id="5"><marketplacelistings>${listing}</marketplacelistings></item><item id="6"><marketplacelistings></marketplacelistings></item></items>`;
    assert.deepStrictEqual(parseMarketplace(xml), { 5: [{ price: 12.99, currency: 'USD', listed: '2023-05-04' }], 6: [] });
});
