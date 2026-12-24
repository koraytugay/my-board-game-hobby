import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Game, Offer } from '../src/types.ts';
import { STORES } from '../src/stores.ts';
import { groupByStore } from '../src/lib/smartbuy.ts';
import { bestPlan, compare, delivery, nextTier } from '../src/lib/buyplan.ts';

const store = (key: string) => STORES.find(s => s.key === key)!;
const game = (id: string) => ({ id, name: `Game ${id}`, lists: ['wantToBuy'] }) as unknown as Game;
const offer = (gameId: string, key: string, price: number) => ({ gameId, source: 'store', where: key, storeKey: key, country: store(key)?.country ?? 'CA', price, url: '' }) as unknown as Offer;
const groups = (...offers: Offer[]) => groupByStore([...new Set(offers.map(o => o.gameId))].map(game), offers);
const all = (gs: ReturnType<typeof groups>) => new Set(gs.flatMap(g => g.rows.map(r => r.game.id)));

test('every store has shipping rules, with tiers from 0 up', () => {
    for (const s of STORES) {
        assert.ok(s.shipping, s.key);
        if (s.shipping.pickup) continue;
        const from = s.shipping.tiers!.map(t => t[0]);
        assert.equal(from[0], 0, s.key);
        assert.deepEqual(from, [...from].sort((a, b) => a - b), s.key);
    }
});

test('delivery: pickup is free, tiers follow the subtotal, abroad adds an import fee', () => {
    assert.deepEqual(delivery(store('boardGameBliss'), 10), { shipping: 0, handling: 0 });
    assert.deepEqual(delivery(store('laRibouldingue'), 98.99), { shipping: 15, handling: 0 });
    assert.deepEqual(delivery(store('laRibouldingue'), 99), { shipping: 0, handling: 0 });
    const abroad = delivery(store('philibert'), 50);
    assert.ok(abroad.shipping > 25 && abroad.handling > 0);
});

test('one order beats the lowest prices when shipping costs more than it saves', () => {
    const gs = groups(offer('1', 'laRibouldingue', 50), offer('2', 'laRibouldingue', 50), offer('2', 'kbHobbies', 40));
    const plan = bestPlan(gs, all(gs));
    assert.deepEqual(plan.orders.map(o => o.group.key), ['laRibouldingue']);
    assert.deepEqual([plan.games, plan.shipping, plan.total], [100, 0, 100]);
});

test('stores with unknown shipping are left out, and unpicked games too', () => {
    const gs = groups(offer('1', 'boardGameBliss', 50), offer('2', 'boardGameBliss', 20), { ...offer('1', 'boardGameBliss', 5), storeKey: null, where: 'Mystery', source: 'meepletracker' });
    assert.equal(bestPlan(gs, new Set(['1'])).total, 50);
});

test('equal plans are shown once; Canada only may get fewer games', () => {
    const same = groups(offer('1', 'boardGameBliss', 50));
    assert.deepEqual(compare(same, all(same)).map(o => o.labels), [['Cheapest', 'Fewest orders', 'Canada only']]);
    const gs = groups(offer('1', 'boardGameBliss', 50), offer('2', 'zatu', 30));
    assert.equal(compare(gs, all(gs)).find(o => o.labels.includes('Canada only'))!.plan.count, 1);
});

test('nextTier says how much more gets cheaper shipping', () => {
    const gs = groups(offer('1', 'laRibouldingue', 80));
    assert.deepEqual(nextTier(bestPlan(gs, all(gs)).orders[0]), { add: 19, shipping: 0 });
});

// A repeatable random generator, so a failure can be looked at again.
function random(seed: number) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function randomGroups(seed: number, games: number) {
    const r = random(seed);
    const keys = STORES.map(s => s.key).sort(() => r() - 0.5).slice(0, 6);
    const offers: Offer[] = [];
    for (let g = 1; g <= games; g++) {
        const at = keys.filter(() => r() < 0.45);
        for (const k of at.length ? at : [keys[0]]) offers.push(offer(String(g), k, Math.round(1500 + r() * 6000) / 100));
    }
    return groups(...offers);
}

test('the plan is the cheapest of every possible split', () => {
    for (let seed = 1; seed <= 40; seed++) {
        const gs = randomGroups(seed, 5);
        const ids = [...all(gs)];
        let lowest = Infinity;
        const go = (i: number, subtotals: Map<string, number>) => {
            if (i === ids.length) {
                lowest = Math.min(lowest, [...subtotals].reduce((n, [k, s]) => { const d = delivery(store(k), s); return n + s + d.shipping + d.handling; }, 0));
                return;
            }
            for (const g of gs) {
                const row = g.rows.find(r => r.game.id === ids[i]);
                if (row) go(i + 1, new Map(subtotals).set(g.key, (subtotals.get(g.key) ?? 0) + row.offer.price!));
            }
        };
        go(0, new Map());
        const plan = bestPlan(gs, all(gs));
        assert.equal(plan.count, 5);
        assert.ok(Math.abs(plan.total - lowest) < 0.02, `seed ${seed}: ${plan.total} instead of ${lowest}`);
    }
});

test('a big basket still gets every game once, and never costs more than buying each at its lowest price', () => {
    for (let seed = 1; seed <= 10; seed++) {
        const gs = randomGroups(seed, 22);
        const plan = bestPlan(gs, all(gs));
        assert.equal(new Set(plan.orders.flatMap(o => o.rows.map(r => r.game.id))).size, 22);
        assert.equal(plan.count, 22);
        const naive = new Map<string, number>();
        for (const id of all(gs)) {
            const best = gs.filter(g => g.rows.some(r => r.game.id === id)).map(g => ({ k: g.key, p: g.rows.find(r => r.game.id === id)!.offer.price! })).sort((a, b) => a.p - b.p)[0];
            naive.set(best.k, (naive.get(best.k) ?? 0) + best.p);
        }
        const cost = [...naive].reduce((n, [k, s]) => { const d = delivery(store(k), s); return n + s + d.shipping + d.handling; }, 0);
        assert.ok(plan.total <= cost + 0.02, `seed ${seed}`);
    }
});
