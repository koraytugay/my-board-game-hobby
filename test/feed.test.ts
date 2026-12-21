import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffOffers, dropBlips, foldQuiet, jobName, paginate } from '../src/lib/feed.ts';
import type { FeedRun, Offer } from '../src/types.ts';

const offer = (o: Partial<Offer>): Offer => ({
    gameId: '1', source: 'store', where: '401 Games', storeKey: 'games401', country: 'CA', city: '', price: 50, original: '',
    condition: '', url: 'u', firstSeen: null, checked: null, previousPrice: null, changedAt: null, ...o,
});

test('in stock, out of stock and price changes', () => {
    const before = [offer({}), offer({ gameId: '2', price: 40 })];
    const after = [offer({ gameId: '2', price: 30 }), offer({ gameId: '3' })];
    assert.deepEqual(diffOffers(before, after).map(e => `${e.kind}:${e.gameId}`), ['priceDown:2', 'inStock:3', 'outOfStock:1']);
});

test('our check replacing MeepleTracker for the same store is not news', () => {
    const before = [offer({ source: 'meepletracker' })];
    const after = [offer({ source: 'store' })];
    assert.deepEqual(diffOffers(before, after), []);
});

test('tiny price moves are ignored, skipped offers make no events', () => {
    assert.deepEqual(diffOffers([offer({ price: 50 })], [offer({ price: 50.3 })]), []);
    assert.deepEqual(diffOffers([], [offer({})], () => true), []);
});

test('gone and back within 36 hours is a blip', () => {
    const out = { kind: 'outOfStock', gameId: '1', source: 'store', where: 'X', country: 'CA', price: 50, was: null, condition: '', url: '' } as const;
    const runs: FeedRun[] = [
        { at: '2026-12-01T10:00:00Z', job: 'a', events: [{ ...out }] },
        { at: '2026-12-01T20:00:00Z', job: 'a', events: [{ ...out, kind: 'inStock', price: 40 }] },
        { at: '2026-12-05T10:00:00Z', job: 'a', events: [{ ...out }] },
        { at: '2026-12-09T10:00:00Z', job: 'a', events: [{ ...out, kind: 'inStock' }] },
    ];
    assert.equal(dropBlips(runs), 2);
    assert.deepEqual(runs.map(r => r.events.map(e => e.kind)), [[], ['priceDown'], ['outOfStock'], ['inStock']]);
});

test('quiet runs fold, pages count runs with changes', () => {
    const e = { kind: 'inStock', gameId: '1', source: 'store', where: 'X', country: 'CA', price: 1, was: null, condition: '', url: '' } as const;
    const runs: FeedRun[] = ['01', '02', '03', '04'].map((d, i) => ({ at: `2026-12-${d}`, job: 'a', events: i === 1 ? [] : i === 2 ? [] : [e] }));
    const entries = foldQuiet(runs);
    assert.deepEqual(entries.map(x => 'quiet' in x ? `quiet${x.quiet}` : x.at), ['2026-12-04', 'quiet2', '2026-12-01']);
    assert.deepEqual(paginate(entries, 1).map(p => p.length), [1, 2]);
    assert.equal(jobName('chore: update wanted game availability (2026-12-21)'), 'Want to Buy check');
    assert.equal(jobName('Remove a store'), null);
});
