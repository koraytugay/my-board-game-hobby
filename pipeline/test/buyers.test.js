const test = require('node:test');
const assert = require('node:assert');
const { people } = require('../fetch-buyers');

const entry = (username, isocountry, status, tstamp, extra = {}) => ({
    user: { username, isocountry, city: 'Toronto ', state: 'Ontario' },
    status, status_tstamp: tstamp, textfield: { wishlistcomment: { value: extra.comment || null } },
});

test('keeps people in the country, merges both lists, Want to Buy first then newest', () => {
    const results = [
        { key: 'buy', items: [entry('ann', 'CA', { wanttobuy: true }, '2026-01-01 00:00:00', { comment: 'cheap please' }), entry('bob', 'US', { wanttobuy: true }, '2026-06-01 00:00:00')] },
        { key: 'trade', items: [entry('cat', 'CA', { want: true }, '2026-12-01 00:00:00'), entry('ann', 'CA', { want: true }, '2026-03-01 00:00:00'), entry('dan', 'CA', { own: true }, '2026-12-02 00:00:00')] },
    ];
    const found = people(results, 'CA');
    assert.deepStrictEqual(found.map(p => p.username), ['ann', 'cat']);
    assert.deepStrictEqual(found[0].lists, ['buy', 'trade']);
    assert.strictEqual(found[0].updated, '2026-03-01 00:00:00');
    assert.strictEqual(found[0].city, 'Toronto');
    assert.strictEqual(found[0].comment, 'cheap please');
});

const { parseCollection, mergeWants } = require('../fetch-people');

test('parses a collection and merges Want to Buy with Want in Trade', () => {
    const xml = `<items totalitems="2"><item objecttype="thing" objectid="13" subtype="boardgame" collid="1">
        <name sortindex="1">Catan &amp; Friends</name><yearpublished>1995</yearpublished><thumbnail>https://x/t.jpg</thumbnail>
        <status own="0" want="1" wanttobuy="1" wishlistpriority="2" lastmodified="2026-12-01 10:00:00"/><wishlistcomment>any edition</wishlistcomment></item>
        <item objecttype="thing" objectid="99" subtype="boardgame" collid="2"><name sortindex="1">Other</name>
        <status own="1" want="1" lastmodified="2026-11-01 10:00:00"/><conditiontext>Like new</conditiontext></item></items>`;
    const games = parseCollection(xml);
    assert.deepStrictEqual(games.map(g => [g.gameId, g.name, g.priority, g.comment, g.condition]), [
        ['13', 'Catan & Friends', 2, 'any edition', ''], ['99', 'Other', null, '', 'Like new'],
    ]);
    const merged = mergeWants([games[0]], games);
    assert.deepStrictEqual(merged.map(g => [g.gameId, g.lists]), [['13', ['buy', 'trade']], ['99', ['trade']]]);
});
