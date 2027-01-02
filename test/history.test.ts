import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playHistory, tierOf } from '../src/lib/history.ts';
import type { Play } from '../src/types.ts';

const play = (gameId: string, date: string): Play => ({ id: gameId + date, date, gameId, name: gameId, quantity: 1, length: 0 });

test('each game lands in its most recent period, newest first', () => {
    const h = playHistory([
        play('a', '2026-12-03'), play('a', '2026-05-01'),
        play('b', '2026-06-10'), play('c', '2026-11-20'),
        play('d', '2025-04-02'), play('e', '2024-12-31'),
    ], new Date(2026, 11, 21));
    assert.deepEqual(h.month.map(i => i.gameId), ['a']);
    assert.deepEqual(h.year.map(i => i.gameId), ['c', 'b']);
    assert.deepEqual(h.past.map(y => [y.year, y.items.map(i => i.gameId)]), [[2025, ['d']], [2024, ['e']]]);
});

test('past years stay after New Year', () => {
    const h = playHistory([
        play('a', '2027-01-01'), play('a', '2025-10-05'),
        play('b', '2026-12-31'), play('c', '2025-11-02'), play('d', '2025-12-24'),
    ], new Date(2027, 0, 1));
    assert.deepEqual(h.month.map(i => i.gameId), ['a']);
    assert.deepEqual(h.year, []);
    assert.deepEqual(h.past.map(y => [y.year, y.items.map(i => i.gameId)]), [[2026, ['b']], [2025, ['d', 'c']]]);
});

test('tiers follow my rating', () => {
    assert.equal(tierOf(10), 'S');
    assert.equal(tierOf(9.5), 'A');
    assert.equal(tierOf(8), 'B');
    assert.equal(tierOf(7.5), 'C');
    assert.equal(tierOf(6), 'D');
    assert.equal(tierOf(4), 'E');
    assert.equal(tierOf(1), 'F');
    assert.equal(tierOf(null), null);
});
