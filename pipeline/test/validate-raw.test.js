const { test } = require('node:test');
const assert = require('node:assert');
const { problem, refuse } = require('../validate-raw');

const recs = n => JSON.stringify({ recommendations: Array(n).fill({}) });

test('a file that lost most of its entries is refused', () => {
    assert.match(problem('recommendations.json', recs(100), recs(10)), /100 entries to 10/);
    assert.strictEqual(problem('recommendations.json', recs(100), recs(80)), null);
    assert.strictEqual(problem('recommendations.json', recs(5), recs(0)), null);
    assert.match(problem('recommendations.json', recs(100), '{"recomm'), /cannot be read/);
    assert.strictEqual(problem('tracked-sellers.json', '[]', 'nonsense'), null);
});

test('a drop that stays for 3 days is accepted', () => {
    const refused = {};
    const at = day => Date.parse(`2026-12-${day}T12:00:00Z`);
    assert.strictEqual(refuse(refused, 'f', 'dropped', at(10)), true);
    assert.strictEqual(refuse(refused, 'f', 'dropped', at(12)), true);
    assert.strictEqual(refuse(refused, 'f', 'dropped', at(13)), false);
    assert.deepStrictEqual(refused, {});
    refuse(refused, 'f', 'dropped', at(20));
    assert.strictEqual(refuse(refused, 'f', null, at(21)), false);
    assert.deepStrictEqual(refused, {});
});
