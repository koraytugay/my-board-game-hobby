// Buy, Best deals: every wanted game that can be bought, new or used, easiest to get first. The rules are in lib/actions.ts.
import { useMemo } from 'preact/hooks';
import type { SiteData } from '../types.ts';
import { Badge, Country, Via, Cover, Empty, GameLink, PriceBadge, ResultLine, plural } from '../components.tsx';
import { SectionHead } from '../sections.tsx';
import { buyActions, type BuyAction } from '../lib/actions.ts';
import { FRENCH, dropPercent, money } from '../lib/games.ts';
import { personHref } from '../lib/people.ts';
import { href, type Route } from '../lib/router.ts';
import { useHidden } from '../lib/useHidden.ts';

export function Deals({ data, route, since }: { data: SiteData; route: Route; since: string }) {
    const buy = useMemo(() => buyActions(data.games, data.offers), [data]);
    const hidden = useHidden('buy', buy);
    return (
        <main class="page">
            <SectionHead route={route} />
            <ResultLine lead={plural(hidden.visible.length, 'game') + ' to buy'} note="pickup first, then Canada, then abroad · CAD before HST · ~ is a guess">
                {hidden.count > 0 && <button class="btn btn--sm" type="button" onClick={() => hidden.setShowHidden(!hidden.showHidden)}>{hidden.showHidden ? 'Leave out hidden' : `Show ${hidden.count} hidden`}</button>}
            </ResultLine>
            {hidden.visible.length === 0 && <Empty>Nothing to buy right now.</Empty>}
            {hidden.visible.length > 0 && (
                <section class="panel" aria-label="Best deals">
                    {hidden.visible.map(a => (
                        <BuyRow key={a.key} action={a} since={since} off={hidden.isHidden(a.key)}>
                            <button class="btn btn--sm" type="button" onClick={() => hidden.toggle(a.key)}>{hidden.isHidden(a.key) ? 'Put back' : 'Hide'}</button>
                        </BuyRow>
                    ))}
                </section>
            )}
        </main>
    );
}

function BuyRow({ action: { game, deal, used, usedNear, stores }, since, off, children }: { action: BuyAction; since: string; off: boolean; children: preact.ComponentChildren }) {
    const drop = deal && dropPercent(deal.offer);
    const pickup = deal?.store?.shipping?.pickup;
    const guess = deal?.store?.shipping?.est || deal?.offer.country !== 'CA' ? '~' : '';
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
                        <a href={deal.offer.url} target="_blank" rel="noopener"><Country code={deal.offer.country} /> {deal.offer.where} <Via source={deal.offer.source} /> <strong>{money(deal.offer.price)}</strong> ↗</a>
                        <PriceBadge offer={deal.offer} game={game} />
                        <span class="muted">{pickup ? 'pickup' : deal.extra === null ? '+ shipping, unknown' : deal.extra === 0 ? 'free shipping'
                            : `${guess}${money(deal.offer.price! + deal.extra)} with ${deal.offer.country === 'CA' ? 'shipping' : 'shipping and import fee'}`}</span>
                    </div>
                )}
                {used && (
                    <div class="action__line">
                        <a href={used.url} target="_blank" rel="noopener">BGG Market{used.condition ? ` (${used.condition})` : ''} <strong>{money(used.price)}</strong> ↗</a>
                        <PriceBadge offer={used} game={game} />
                        <span class="muted">{seller ? <a href={seller}>{used.where}</a> : used.where}{used.city ? `, ${used.city}` : ''}</span>
                    </div>
                )}
            </div>
            {children}
        </article>
    );
}
