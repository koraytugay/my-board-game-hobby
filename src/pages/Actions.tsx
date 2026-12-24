// What to do now, in one list: games to buy (new or used), then people to sell to. The rules are in lib/actions.ts.
import { useMemo, useState } from 'preact/hooks';
import type { BuyerGame, People, SiteData } from '../types.ts';
import { Badge, Country, Cover, Empty, GameLink, ResultLine, plural } from '../components.tsx';
import { buyActions, peopleActions, worth, type BuyAction, type PersonAction } from '../lib/actions.ts';
import { FRENCH, dropPercent, money } from '../lib/games.ts';
import { personHref } from '../lib/people.ts';
import { href } from '../lib/router.ts';
import { useJson } from '../lib/useJson.ts';

const HIDDEN_KEY = 'actionsHidden';
/** People shown before "Show all". */
const FIRST_PEOPLE = 10;

function loadHidden(): Set<string> {
    try { return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')); } catch { return new Set(); }
}

export function Actions({ data, since }: { data: SiteData; since: string }) {
    const { data: people, error } = useJson<People>('data/people.json');
    const buy = useMemo(() => buyActions(data.games, data.offers), [data]);
    const persons = useMemo(() => people || error ? peopleActions(data.games, data.offers, data.buyers, people ?? {}) : null, [data, people, error]);
    const [hidden, setHidden] = useState(loadHidden);
    const [showHidden, setShowHidden] = useState(false);
    const [everyone, setEveryone] = useState(false);

    const toggle = (key: string) => {
        const next = new Set(hidden);
        if (!next.delete(key)) next.add(key);
        // Forget what no longer exists, once everything is loaded.
        const current = new Set([...buy, ...(persons ?? [])].map(a => a.key));
        const kept = persons && people ? [...next].filter(k => current.has(k)) : [...next];
        localStorage.setItem(HIDDEN_KEY, JSON.stringify(kept));
        setHidden(new Set(kept));
    };
    const visible = <T extends { key: string }>(list: T[]) => showHidden ? list : list.filter(a => !hidden.has(a.key));
    const hiddenCount = [...buy, ...(persons ?? [])].filter(a => hidden.has(a.key)).length;
    const hide = (key: string) => (
        <button class="btn btn--sm" type="button" onClick={() => toggle(key)}>{hidden.has(key) ? 'Put back' : 'Hide'}</button>
    );

    return (
        <main class="page">
            <div class="page-head"><h1>Actions</h1></div>
            <ResultLine lead={plural(visible(buy).length, 'game') + ' to buy'} note={persons ? `${visible(persons).length} people to sell to` : undefined}>
                {hiddenCount > 0 && <button class="btn btn--sm" type="button" onClick={() => setShowHidden(!showHidden)}>{showHidden ? 'Leave out hidden' : `Show ${hiddenCount} hidden`}</button>}
            </ResultLine>

            <section class="panel" aria-labelledby="actions-buy">
                <div class="panel__head"><h2 id="actions-buy">Buy</h2><span class="small muted">pickup first, then Canada, then abroad · CAD before HST · ~ is a guess</span></div>
                {visible(buy).length === 0 && <Empty>Nothing to buy right now.</Empty>}
                {visible(buy).map(a => <BuyRow key={a.key} action={a} since={since} off={hidden.has(a.key)}>{hide(a.key)}</BuyRow>)}
            </section>

            <section class="panel" aria-labelledby="actions-people">
                <div class="panel__head"><h2 id="actions-people">Sell</h2><span class="small muted">people around Toronto who want your listings, then others who have a game you want</span></div>
                {!persons ? <Empty>Loading…</Empty> : visible(persons).length === 0 && <Empty>No one right now.</Empty>}
                {persons && visible(persons).slice(0, everyone ? undefined : FIRST_PEOPLE).map(a => <PersonRow key={a.key} action={a} off={hidden.has(a.key)}>{hide(a.key)}</PersonRow>)}
                {persons && visible(persons).length > FIRST_PEOPLE && (
                    <div class="action"><button class="btn btn--sm" type="button" onClick={() => setEveryone(!everyone)}>{everyone ? `Show the first ${FIRST_PEOPLE}` : `Show all ${visible(persons).length}`}</button></div>
                )}
            </section>
        </main>
    );
}

function BuyRow({ action: { game, deal, used, usedNear, stores }, since, off, children }: { action: BuyAction; since: string; off: boolean; children: preact.ComponentChildren }) {
    const drop = deal && dropPercent(deal.offer);
    const pickup = deal?.store?.shipping?.pickup;
    const guess = deal?.store && (deal.store.shipping?.est || deal.store.country !== 'CA') ? '~' : '';
    const fresh = [deal?.offer, used].some(o => o?.firstSeen && o.firstSeen > since);
    const seller = used && personHref(used);
    return (
        <article class={`action${off ? ' is-off' : ''}`}>
            <a href={href(`game/${game.id}`)} tabIndex={-1} aria-hidden="true"><Cover game={game} size="xs" /></a>
            <div class="action__main">
                <div class="action__title">
                    <GameLink id={game.id}><strong>{game.name}</strong></GameLink>
                    {fresh && <Badge tone="blue">New</Badge>}
                    {(pickup || usedNear) && <Badge tone="green">{pickup ? 'Pickup' : 'Toronto area'}</Badge>}
                    {drop && <Badge tone="green">−{drop}%</Badge>}
                    {deal?.offer.condition === FRENCH && <Badge tone="orange">French edition</Badge>}
                    {stores === 1 && !used && <Badge tone="orange">Only store with it</Badge>}
                    {!game.lists.includes('wantToBuy') && <Badge>Like to Have</Badge>}
                </div>
                {deal && (
                    <div class="action__line">
                        <a href={deal.offer.url} target="_blank" rel="noopener"><Country code={deal.offer.country} /> {deal.offer.where} <strong>{money(deal.offer.price)}</strong> ↗</a>
                        <span class="muted">{pickup ? 'pickup' : deal.extra === null ? '+ shipping, unknown' : deal.extra === 0 ? 'free shipping'
                            : `${guess}${money(deal.offer.price! + deal.extra)} with ${deal.store!.country === 'CA' ? 'shipping' : 'shipping and import fee'}`}</span>
                    </div>
                )}
                {used && (
                    <div class="action__line">
                        <a href={used.url} target="_blank" rel="noopener">BGG Market{used.condition ? ` (${used.condition})` : ''} <strong>{money(used.price)}</strong> ↗</a>
                        <span class="muted">{seller ? <a href={seller}>{used.where}</a> : used.where}{used.city ? `, ${used.city}` : ''}</span>
                    </div>
                )}
            </div>
            {children}
        </article>
    );
}

function PersonRow({ action: { name, city, near, buys, trades, has }, off, children }: { action: PersonAction; off: boolean; children: preact.ComponentChildren }) {
    return (
        <article class={`action${off ? ' is-off' : ''}`}>
            <div class="action__main">
                <div class="action__title">
                    <a href={href(`user/${encodeURIComponent(name)}`)}><strong>{name}</strong></a>
                    {near ? <Badge tone="green">{city}</Badge> : <span class="small muted">{city || 'Canada'}</span>}
                </div>
                <Listings label="Wants to buy" listings={buys} />
                <Listings label="Wants in trade" listings={trades} />
                {has.length > 0 && <div class="action__line"><span class="muted">Has, that you want</span> {has.map(g => `${g.name}${g.price === null ? ' (trade)' : ` ($${g.price.toFixed(2)})`}`).join(', ')}</div>}
            </div>
            <a class="btn btn--sm" href={href(`user/${encodeURIComponent(name)}`)}>Message…</a>
            {children}
        </article>
    );
}

function Listings({ label, listings }: { label: string; listings: BuyerGame[] }) {
    if (!listings.length) return null;
    return (
        <div class="action__line">
            <span class="muted">{label}</span> {listings.map(l => `${l.name} (${money(l.price)})`).join(', ')}
            {listings.length > 1 && <strong>= {money(worth(listings))}</strong>}
        </div>
    );
}
