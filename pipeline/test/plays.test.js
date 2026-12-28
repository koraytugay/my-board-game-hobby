const test = require('node:test');
const assert = require('node:assert');
const { playsByMonth } = require('../fetch-bgg');

const play = (id, date) => `<play id="${id}" date="${date}" quantity="1"><item name="Chess" objectid="171"/></play>`;

test('playsByMonth groups plays by their month and drops repeats', () => {
    const [a, b, c] = [play(3, '2026-12-01'), play(2, '2026-11-30'), play(1, '2025-12-01')];
    assert.deepStrictEqual(playsByMonth([a, b, b, c]), { '2026-12': [a], '2026-11': [b], '2025-12': [c] });
});
