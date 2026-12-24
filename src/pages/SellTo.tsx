// Sell, People: who to message about my listings. The rules are in lib/actions.ts.
import { useMemo, useState } from 'preact/hooks';
import type { BuyerGame, People, SiteData } from '../types.ts';
import { Badge, Empty, ResultLine } from '../components.tsx';
import { SectionHead } from '../sections.tsx';
import { peopleActions, worth, type PersonAction } from '../lib/actions.ts';
import { money } from '../lib/games.ts';
import { href, type Route } from '../lib/router.ts';
import { useHidden } from '../lib/useHidden.ts';
import { useJson } from '../lib/useJson.ts';

/** People shown before "Show all". */
const FIRST_PEOPLE = 25;

export function SellTo({ data, route }: { data: SiteData; route: Route }) {
    const { data: people, error } = useJson<People>('data/people.json');
    const persons = useMemo(() => people || error ? peopleActions(data.games, data.offers, data.buyers, people ?? {}) : null, [data, people, error]);
    // Without people.json the list is incomplete: hidden people aren't forgotten then.
    const hidden = useHidden('person', persons, !!people);
    const [everyone, setEveryone] = useState(false);
    const { visible } = hidden;
    return (
        <main class="page">
            <SectionHead route={route} />
            {!persons ? <div class="loading">Loading…</div> : (
                <>
                    <ResultLine lead={`${visible.length} ${visible.length === 1 ? 'person' : 'people'} to sell to`} note="around Toronto first, the most to sell in one go on top · then others in Canada who have a game you want">
                        {hidden.count > 0 && <button class="btn btn--sm" type="button" onClick={() => hidden.setShowHidden(!hidden.showHidden)}>{hidden.showHidden ? 'Leave out hidden' : `Show ${hidden.count} hidden`}</button>}
                    </ResultLine>
                    {visible.length === 0 ? <Empty>No one right now.</Empty> : (
                        <section class="panel" aria-label="People to sell to">
                            {visible.slice(0, everyone ? undefined : FIRST_PEOPLE).map(a => (
                                <PersonRow key={a.key} action={a} off={hidden.isHidden(a.key)}>
                                    <button class="btn btn--sm" type="button" onClick={() => hidden.toggle(a.key)}>{hidden.isHidden(a.key) ? 'Put back' : 'Hide'}</button>
                                </PersonRow>
                            ))}
                            {visible.length > FIRST_PEOPLE && (
                                <div class="action"><button class="btn btn--sm" type="button" onClick={() => setEveryone(!everyone)}>{everyone ? `Show the first ${FIRST_PEOPLE}` : `Show all ${visible.length}`}</button></div>
                            )}
                        </section>
                    )}
                </>
            )}
        </main>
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
