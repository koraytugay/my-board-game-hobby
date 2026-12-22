import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, newest, source, tooManyFailed, type Streak } from '../src/lib/health.ts';

const NOW = Date.parse('2026-12-22T12:00:00Z');

test('newest ignores missing times', () => {
    assert.equal(newest([null, '2026-12-01', undefined, '2026-12-20']), '2026-12-20');
    assert.equal(newest([]), null);
});

test('a source is stale once its newest check is too old', () => {
    assert.equal(source('S', '2026-12-22T00:00:00Z', 24, NOW).ok, true);
    const old = source('S', '2026-12-19T12:00:00Z', 24, NOW);
    assert.equal(old.ok, false);
    assert.equal(old.note, 'no successful check in 3 days');
    assert.equal(source('S', null, 24, NOW).note, 'never checked');
});

test('failures alert on the third new check, once, and again when fixed', () => {
    let streak: Streak | undefined;
    const events = ['1', '2', '2', '3', '4'].map(n => {
        const r = advance(streak, { name: 'S', checked: n, ok: false, note: 'x' });
        streak = r.streak;
        return r.event;
    });
    assert.deepEqual(events, [null, null, null, 'broken', null]);
    assert.equal(advance(streak, { name: 'S', checked: '5', ok: true, note: '' }).event, 'fixed');
});

test('a stale source alerts at once, even with no new check', () => {
    const last: Streak = { fails: 0, lastChecked: 'old', alerted: false, note: '' };
    const stale = { name: 'S', checked: 'old', ok: false, stale: true, note: 'no successful check in 3 days' };
    const first = advance(last, stale);
    assert.equal(first.event, 'broken');
    assert.equal(advance(first.streak, stale).event, null);
});

test('one failed game does not mark a store as failing', () => {
    assert.equal(tooManyFailed(1, 19), false);
    assert.equal(tooManyFailed(5, 19), true);
    assert.equal(tooManyFailed(0, 0), false);
});
