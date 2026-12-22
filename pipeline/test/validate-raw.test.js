const { test } = require('node:test');
const assert = require('node:assert');
const { problem } = require('../validate-raw');

const recs = n => JSON.stringify({ recommendations: Array(n).fill({}) });

test('a file that lost most of its entries is refused', () => {
    assert.match(problem('recommendations.json', recs(100), recs(10)), /100 entries to 10/);
    assert.strictEqual(problem('recommendations.json', recs(100), recs(80)), null);
    assert.strictEqual(problem('recommendations.json', recs(5), recs(0)), null);
    assert.match(problem('recommendations.json', recs(100), '{"recomm'), /cannot be read/);
    assert.strictEqual(problem('tracked-sellers.json', '[]', 'nonsense'), null);
});
