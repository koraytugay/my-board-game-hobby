// The cheapest way to get a set of games to the door: which store to order each one from, with shipping.
// Pure functions, tested in test/buyplan.test.ts. The shipping rules are in stores.json.
import { CAD_RATES, IMPORT_HANDLING, STORES, type Store } from '../stores.ts';
import type { Row, StoreGroup } from './smartbuy.ts';

/** Goods up to this many CAD come in from abroad without taxes, so without a clearing fee. */
export const IMPORT_FREE_UNDER = 20;
/** Up to this many games every split is tried; more are improved step by step from several starts. */
const EXACT_GAMES = 12;

export interface Order { group: StoreGroup; store: Store; rows: Row[]; games: number; shipping: number; handling: number; total: number }
export interface Plan { orders: Order[]; games: number; shipping: number; handling: number; total: number; count: number }

const cents = (n: number) => Math.round(n * 100) / 100;
const storeOf = (group: StoreGroup) => STORES.find(s => s.key === group.key);

/** Shipping and import handling in CAD for an order of `subtotal` CAD. */
export function delivery(store: Store, subtotal: number): { shipping: number; handling: number } {
    if (store.shipping?.pickup) return { shipping: 0, handling: 0 };
    const rate = CAD_RATES[store.currency] ?? 1;
    const tier = (store.shipping?.tiers ?? []).filter(([from]) => subtotal / rate >= from - 0.001).at(-1);
    return { shipping: cents((tier?.[1] ?? 0) * rate), handling: store.country !== 'CA' && subtotal > IMPORT_FREE_UNDER ? IMPORT_HANDLING : 0 };
}

/** How much more to spend for a cheaper shipping tier, when that's worth a hint. */
export function nextTier(order: Order): { add: number; shipping: number } | null {
    const rate = CAD_RATES[order.store.currency] ?? 1;
    const next = (order.store.shipping?.tiers ?? []).find(([from, cost]) => from * rate > order.games && cost * rate < order.shipping);
    return next ? { add: cents(next[0] * rate - order.games), shipping: cents(next[1] * rate) } : null;
}

function makePlan(picks: Map<StoreGroup, Row[]>): Plan {
    const orders = [...picks].filter(([, rows]) => rows.length).map(([group, rows]): Order => {
        const store = storeOf(group)!;
        const games = cents(rows.reduce((n, r) => n + r.offer.price!, 0));
        const cost = delivery(store, games);
        return { group, store, rows, games, ...cost, total: cents(games + cost.shipping + cost.handling) };
    }).sort((a, b) => b.rows.length - a.rows.length || b.total - a.total);
    const sum = (f: (o: Order) => number) => cents(orders.reduce((n, o) => n + f(o), 0));
    return { orders, games: sum(o => o.games), shipping: sum(o => o.shipping), handling: sum(o => o.handling), total: sum(o => o.total), count: orders.reduce((n, o) => n + o.rows.length, 0) };
}

/**
 * The cheapest plan that gets every one of the games these stores have. Stores without shipping rules
 * can't be compared, so they're left out. `perOrder` is an extra cost per order, to prefer fewer orders.
 */
export function bestPlan(groups: StoreGroup[], gameIds: Set<string>, perOrder = 0): Plan {
    const stores = groups.filter(g => storeOf(g)?.shipping)
        .map(group => ({ group, store: storeOf(group)!, rows: group.rows.filter(r => gameIds.has(r.game.id)) }))
        .filter(s => s.rows.length);
    const ids = [...new Set(stores.flatMap(s => s.rows.map(r => r.game.id)))];
    const cost = (store: Store, subtotal: number) => {
        const d = delivery(store, subtotal);
        return subtotal + d.shipping + d.handling + perOrder;
    };
    return makePlan(ids.length <= EXACT_GAMES ? exact() : improved());

    // For each set of games, the cheapest way with the stores so far; then allow one more store.
    function exact() {
        const size = 1 << ids.length;
        let best = new Float64Array(size).fill(Infinity);
        best[0] = 0;
        const taken = stores.map(() => new Uint16Array(size));
        stores.forEach(({ store, rows }, s) => {
            const next = best.slice();
            const bits = rows.map(r => 1 << ids.indexOf(r.game.id));
            for (let pick = 1; pick < 1 << rows.length; pick++) {
                let set = 0, subtotal = 0;
                for (let i = 0; i < rows.length; i++) if (pick & (1 << i)) { set |= bits[i]; subtotal += rows[i].offer.price!; }
                const c = cost(store, subtotal);
                const rest = (size - 1) & ~set;
                for (let other = rest; ; other = (other - 1) & rest) {
                    if (best[other] + c < next[other | set] - 1e-9) { next[other | set] = best[other] + c; taken[s][other | set] = set; }
                    if (other === 0) break;
                }
            }
            best = next;
        });
        const picks = new Map<StoreGroup, Row[]>();
        let left = size - 1;
        for (let s = stores.length - 1; s >= 0; s--) {
            const set = taken[s][left];
            if (set) picks.set(stores[s].group, stores[s].rows.filter(r => set & (1 << ids.indexOf(r.game.id))));
            left &= ~set;
        }
        return picks;
    }

    // Start from several plans, then move games one at a time, or as many as possible to one store, while that helps.
    function improved() {
        const price = stores.map(s => new Map(s.rows.map(r => [r.game.id, r.offer.price!])));
        const total = (at: number[]) => stores.reduce((n, { store }, s) => {
            const mine = ids.filter((_, i) => at[i] === s);
            return mine.length ? n + cost(store, mine.reduce((m, id) => m + price[s].get(id)!, 0)) : n;
        }, 0);
        const cheapest = ids.map(id => stores.reduce((b, _, s) => (price[s].get(id) ?? Infinity) < (b < 0 ? Infinity : price[b].get(id)!) ? s : b, -1));
        const allTo = (at: number[], s: number) => at.map((now, i) => price[s].has(ids[i]) ? s : now);
        let best = cheapest, bestTotal = total(cheapest);
        for (const start of [cheapest, ...stores.map((_, s) => allTo(cheapest, s))]) {
            let at = start, now = total(at);
            for (let better = true; better;) {
                better = false;
                const moves = stores.flatMap((_, s) => [allTo(at, s), ...ids.flatMap((id, i) => price[s].has(id) && at[i] !== s ? [at.with(i, s)] : [])]);
                for (const move of moves) {
                    const t = total(move);
                    if (t < now - 1e-9) { at = move; now = t; better = true; }
                }
            }
            if (now < bestTotal) { best = at; bestTotal = now; }
        }
        return new Map(stores.map(({ group, rows }, s) => [group, rows.filter(r => best[ids.indexOf(r.game.id)] === s)]));
    }
}

export interface Option { labels: string[]; plan: Plan }

/** The plans worth comparing. Ones that turn out the same are shown once, with both labels. */
export function compare(groups: StoreGroup[], gameIds: Set<string>): Option[] {
    const options: Option[] = [];
    const add = (label: string, plan: Plan) => {
        if (!plan.count) return;
        const id = (p: Plan) => p.orders.map(o => `${o.group.key}:${o.rows.map(r => r.game.id).sort()}`).sort().join('|');
        const same = options.find(o => id(o.plan) === id(plan));
        if (same) same.labels.push(label); else options.push({ labels: [label], plan });
    };
    add('Cheapest', bestPlan(groups, gameIds));
    add('Fewest orders', bestPlan(groups, gameIds, 10_000));
    add('Canada only', bestPlan(groups.filter(g => g.country === 'CA'), gameIds));
    return options;
}
