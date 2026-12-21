// staleGames: picking cached entries to refetch, oldest first and capped per run.
const test = require('node:test');
const assert = require('node:assert/strict');
const { staleGames } = require('../lib/util');

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-20T00:00:00Z');
const daysAgo = days => new Date(now - days * DAY).toISOString();
const games = ['1', '2', '3', '4', '5'].map(objectId => ({ objectId }));
const cache = {
    1: { lastUpdated: daysAgo(10) },
    2: { lastUpdated: daysAgo(90) },
    3: { lastUpdated: daysAgo(200) },
    4: {},
    // 5 is not cached: that is a missing game, not a stale one.
};

test('staleGames returns cached entries past the age, oldest (or undated) first', () => {
    assert.deepEqual(staleGames(games, cache, 60, 10, now).map(g => g.objectId), ['4', '3', '2']);
});

test('staleGames caps how many are returned', () => {
    assert.deepEqual(staleGames(games, cache, 60, 2, now).map(g => g.objectId), ['4', '3']);
});

test('staleGames returns only undated entries when every dated one is fresh', () => {
    assert.deepEqual(staleGames(games, cache, 365, 10, now).map(g => g.objectId), ['4']);
});
