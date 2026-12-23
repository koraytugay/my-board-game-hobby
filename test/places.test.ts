import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearToronto } from '../src/lib/places.ts';

test('Toronto and surroundings, however they are typed', () => {
    for (const place of ['Toronto, Ontario', 'Toronto', 'toronto, ON', 'GTA, Ontario', 'Vaughan, Ontario', 'Mississauga', 'Toronto (Newmarket), Ontario', 'Maple, Ontario']) {
        assert.equal(nearToronto(place), true, place);
    }
});

test('not elsewhere, and not when the city is unknown', () => {
    for (const place of ['Ottawa, Ontario', 'Ontario', '', 'Maple Ridge, BC', 'Maple Ridge', 'Milton, Nova Scotia', 'Montréal, Québec', 'Hamilton, Ontario']) {
        assert.equal(nearToronto(place), false, place);
    }
});
