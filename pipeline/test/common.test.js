// common.js: helpers shared by the pages (escaping, player counts, overrides, game filters).
const test = require('node:test');
const assert = require('node:assert/strict');
const { escapeHtml, mergeBestAt, parsePlayerCounts, playerCounts, matchesGameFilters } = require('../common');

test('escapeHtml escapes markup and quotes, keeps 0, empties null', () => {
    assert.equal(escapeHtml(`Jabba's <Palace> & "Co"`), 'Jabba&#39;s &lt;Palace&gt; &amp; &quot;Co&quot;');
    assert.equal(escapeHtml(0), '0');
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
});

test('mergeBestAt adds extra counts without duplicates, in player order with Solo first', () => {
    assert.deepEqual(mergeBestAt(['4', '2'], ['3', '4', 'Solo']), ['Solo', '2', '3', '4']);
    assert.deepEqual(mergeBestAt(['10', '9']), ['9', '10']);
    assert.deepEqual(mergeBestAt(), []);
});

test('parsePlayerCounts expands BGG poll ranges into labels', () => {
    assert.deepEqual(parsePlayerCounts([{ min: 1, max: 3 }, { min: '5', max: '5' }]), ['Solo', '2', '3', '5']);
    assert.deepEqual(parsePlayerCounts([{ min: 'x', max: 2 }]), []);
    assert.deepEqual(parsePlayerCounts(undefined), []);
});

test('playerCounts adds overrides to BGG, never replacing it', () => {
    // Dimension: BGG says best at 4; the override adds 2 and 3.
    const { bestAt, recommendedAt } = playerCounts({ bestAt: ['4'], recommendedAt: ['Solo', '2', '3', '4'] }, { addBestAt: ['2', '3'] });
    assert.deepEqual(bestAt, ['2', '3', '4']);
    assert.deepEqual(recommendedAt, ['Solo', '2', '3', '4']);
});

test('playerCounts counts every best count as recommended, overrides included', () => {
    const { recommendedAt } = playerCounts({ bestAt: ['3'], recommendedAt: ['2', '3'] }, { addBestAt: ['4'] });
    assert.deepEqual(recommendedAt, ['2', '3', '4']);
});

test('playerCounts works without BGG data or an override', () => {
    assert.deepEqual(playerCounts(undefined, undefined), { bestAt: [], recommendedAt: [] });
    assert.deepEqual(playerCounts(undefined, { addBestAt: ['2'] }), { bestAt: ['2'], recommendedAt: ['2'] });
});

const game = { minPlayers: 2, maxPlayers: 4, playingTime: 45, rating: 7.4, bestAt: ['3'], recommendedAt: ['2', '3', '4'] };
const matches = filters => matchesGameFilters(game, filters);

test('matchesGameFilters passes everything with no filters set', () => {
    assert.equal(matches({}), true);
    assert.equal(matches({ players: 'all', bestAt: 'all', recommendedAt: 'all', playTime: 'all', rating: 'all' }), true);
});

test('matchesGameFilters players: supported count, exact counts and 5+', () => {
    assert.equal(matches({ players: '3' }), true);
    assert.equal(matches({ players: '1' }), false);
    assert.equal(matches({ players: '2-only' }), false);
    assert.equal(matchesGameFilters({ ...game, minPlayers: 2, maxPlayers: 2 }, { players: '2-only' }), true);
    assert.equal(matches({ players: '5' }), false);
    assert.equal(matchesGameFilters({ ...game, maxPlayers: 6 }, { players: '5' }), true);
});

test('matchesGameFilters best and recommended counts', () => {
    assert.equal(matches({ bestAt: '3' }), true);
    assert.equal(matches({ bestAt: '4' }), false);
    assert.equal(matches({ recommendedAt: '4' }), true);
    assert.equal(matches({ recommendedAt: 'Solo' }), false);
    assert.equal(matchesGameFilters({ minPlayers: 1, maxPlayers: 4 }, { bestAt: '3' }), false);
});

test('matchesGameFilters play time range is inclusive', () => {
    assert.equal(matches({ playTime: '30-60' }), true);
    assert.equal(matches({ playTime: '45-60' }), true);
    assert.equal(matches({ playTime: '0-30' }), false);
});

test('matchesGameFilters rating accepts "7" (sellers page) and "7+" (collection page)', () => {
    assert.equal(matches({ rating: '7' }), true);
    assert.equal(matches({ rating: '7+' }), true);
    assert.equal(matches({ rating: '8+' }), false);
});
