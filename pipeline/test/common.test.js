const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePlayerCounts } = require('../common');

test('parsePlayerCounts expands BGG poll ranges into labels', () => {
    assert.deepEqual(parsePlayerCounts([{ min: 1, max: 3 }, { min: '5', max: '5' }]), ['Solo', '2', '3', '5']);
    assert.deepEqual(parsePlayerCounts([{ min: 'x', max: 2 }]), []);
    assert.deepEqual(parsePlayerCounts(undefined), []);
});
