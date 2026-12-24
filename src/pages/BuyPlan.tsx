// The "Best way to buy" panel on Smart Buy: pick games, compare whole orders with shipping. Everything
// it needs is here and in lib/buyplan.ts.
import { useMemo, useState } from 'preact/hooks';
import { Badge, Chip, Country, GameLink, plural } from '../components.tsx';
import { compare, nextTier, type Option, type Order } from '../lib/buyplan.ts';
import { money, shortDate } from '../lib/games.ts';
import type { StoreGroup } from '../lib/smartbuy.ts';
import { SHIPPING_CHECKED, STORES } from '../stores.ts';

const PICKED_KEY = 'buyPlanGames';

/** Games switched on or off by hand; the others follow the default (Want to Buy on, Like to Have off). */
function loadChoices(): Record<string, boolean> {
    try { return JSON.parse(localStorage.getItem(PICKED_KEY) ?? '{}'); } catch { return {}; }
}

export function BuyPlan({ groups }: { groups: StoreGroup[] }) {
    const [choices, setChoices] = useState(loadChoices);
    const save = (next: Record<string, boolean>) => { localStorage.setItem(PICKED_KEY, JSON.stringify(next)); setChoices(next); };

    const known = groups.filter(g => STORES.some(s => s.key === g.key && s.shipping));
    const byId = (list: StoreGroup[]) => new Map(list.flatMap(g => g.rows.map(r => [r.game.id, r.game] as const)));
    const games = [...byId(known).values()].sort((a, b) => a.name.localeCompare(b.name));
    const unknown = [...byId(groups).values()].filter(g => !games.includes(g)).sort((a, b) => a.name.localeCompare(b.name));
    const isOn = (g: typeof games[number]) => choices[g.id] ?? g.lists.includes('wantToBuy');
    const picked = games.filter(isOn);
    const setAll = (on: boolean) => save({ ...choices, ...Object.fromEntries(games.map(g => [g.id, on])) });

    const options = useMemo(() => compare(known, new Set(picked.map(g => g.id))), [groups, choices]);
    if (!games.length) return null;

    return (
        <section class="panel" aria-labelledby="buyplan">
            <div class="panel__head">
                <h2 id="buyplan">Best way to buy</h2>
                <span class="small muted">{picked.length} of {plural(games.length, 'game')} picked</span>
            </div>
            <div class="panel__body buyplan">
                <div class="chips">
                    {games.map(g => <Chip pressed={isOn(g)} onClick={() => save({ ...choices, [g.id]: !isOn(g) })}>{g.name}</Chip>)}
                    <button class="btn btn--sm" type="button" onClick={() => setAll(picked.length < games.length)}>{picked.length < games.length ? 'Pick all' : 'Clear'}</button>
                </div>
                {options.length === 0 && <p class="muted buyplan__note">Pick the games you'd like to buy.</p>}
                <div class="buyplan__options">{options.map(o => <PlanCard option={o} wanted={picked.length} />)}</div>
                <p class="small muted buyplan__note">
                    Prices in CAD before HST. Shipping is to Toronto, looked up {shortDate(SHIPPING_CHECKED)}; ~ marks a guess. Parcels from abroad include a guessed import fee, but not duty.
                    {unknown.length > 0 && <> Not included, as we don't know the shipping of the only stores with them: {unknown.map(g => g.name).join(', ')}.</>}
                </p>
            </div>
        </section>
    );
}

function PlanCard({ option: { labels, plan }, wanted }: { option: Option; wanted: number }) {
    const guess = plan.orders.some(o => o.store.shipping?.est || o.handling > 0) ? '~' : '';
    const extra = plan.shipping + plan.handling;
    return (
        <article class="buyplan__card">
            <div class="chips">
                {labels.map(l => <Badge tone={l === 'Cheapest' ? 'green' : 'neutral'}>{l}</Badge>)}
                {plan.count < wanted && <Badge tone="orange">only {plan.count} of {wanted} games</Badge>}
            </div>
            <dl class="buyplan__sums">
                <div><dt>Games</dt><dd>{money(plan.games)}</dd></div>
                <div><dt>{plan.handling ? 'Shipping + import' : 'Shipping'}</dt><dd>{extra ? `${guess}${money(extra)}` : 'none'}</dd></div>
                <div><dt>Total</dt><dd>{extra ? guess : ''}{money(plan.total)}</dd></div>
            </dl>
            {plan.orders.map(o => <OrderLines order={o} />)}
        </article>
    );
}

function OrderLines({ order: o }: { order: Order }) {
    const { pickup, est, note } = o.store.shipping!;
    const next = nextTier(o);
    return (
        <div class="buyplan__order">
            <div class="buyplan__store">
                <strong><Country code={o.group.country} /> {o.group.name}</strong>
                <span>{money(o.games)}</span>
            </div>
            {o.rows.map(r => (
                <div class="buyplan__line">
                    <GameLink id={r.game.id}>{r.game.name}</GameLink>
                    <a href={r.offer.url} target="_blank" rel="noopener">{money(r.offer.price)} ↗</a>
                </div>
            ))}
            <div class="small muted">
                {pickup ? 'Pickup, no shipping' : <>+ {est ? '~' : ''}{o.shipping ? money(o.shipping) : 'free'} shipping{note ? ` (${note})` : ''}</>}
                {o.handling > 0 && ` + ~${money(o.handling)} import fee`}
            </div>
            {next && next.add <= 40 && <div class="small buyplan__hint">{money(next.add)} more here makes shipping {next.shipping ? money(next.shipping) : 'free'}</div>}
        </div>
    );
}
