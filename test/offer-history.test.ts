import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Offer } from '../src/types.ts';
import { mergeHistory } from '../scripts/build-data.ts';

const listing = (url: string, price: number): Offer => ({
    gameId: '1', source: 'seller', where: 'sam', storeKey: null, country: 'CA', city: '', price, original: '', condition: '',
    url, firstSeen: null, checked: null, previousPrice: null, changedAt: null,
});

test('two copies from one seller keep their own prices', () => {
    const first = mergeHistory([listing('a', 100), listing('b', 250)], null, 'T1');
    const offers = [listing('a', 100), listing('b', 250)];
    mergeHistory(offers, first, 'T2');
    assert.deepEqual(offers.map(o => [o.previousPrice, o.changedAt]), [[null, null], [null, null]]);
});

test('an old shared entry keeps its date but not its false price drop', () => {
    const offers = [listing('a', 100), listing('b', 250)];
    mergeHistory(offers, { 'seller|sam|1': { firstSeen: 'T0', price: 100, previousPrice: 250, changedAt: 'T1' } }, 'T2');
    assert.deepEqual(offers.map(o => [o.firstSeen, o.previousPrice]), [['T0', null], ['T0', null]]);
});

test('a single listing carries its old history over', () => {
    const offers = [listing('a', 80)];
    mergeHistory(offers, { 'seller|sam|1': { firstSeen: 'T0', price: 100, previousPrice: null, changedAt: null } }, 'T2');
    assert.deepEqual([offers[0].firstSeen, offers[0].previousPrice, offers[0].changedAt], ['T0', 100, 'T2']);
});
