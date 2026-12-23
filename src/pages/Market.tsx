import { useMemo } from 'preact/hooks';
import type { BuyerGame, Offer, SiteData } from '../types.ts';
import { Badge, Chip, GalleryItem, ResultLine, plural, Empty, GameLink, PlayerFilter, Search, Tabs, Toggle } from '../components.tsx';
import { href, setQuery, type Route } from '../lib/router.ts';
import { personHref } from '../lib/people.ts';
import { nearToronto } from '../lib/places.ts';
import { matchesPlayers, matchesSearch, money, shortDate, playerModes } from '../lib/games.ts';

/** A game's listings on the Sellers tab, cheapest first. */
interface ListedGame { gameId: string; listings: Offer[]; lowest: number; newest: string }

const SORTS: Record<string, [string, (a: ListedGame, b: ListedGame) => number]> = {
    name: ['Name', () => 0], // ties are broken by name, so this sorts by name alone
    newest: ['Newest', (a, b) => b.newest.localeCompare(a.newest)],
    cheap: ['Price: low to high', (a, b) => a.lowest - b.lowest],
    dear: ['Price: high to low', (a, b) => b.lowest - a.lowest],
};

export function Market({ data, route }: { data: SiteData; route: Route }) {
    const tab = route.path[1] === 'traders' || route.path[1] === 'buyers' ? route.path[1] : 'sellers';
    // "Toronto area" applies to every tab, and to the lists of people to pick from.
    const local = isLocal(route);
    const near = (p: { city: string }) => !local || nearToronto(p.city);
    const sellerOffers = data.offers.filter(o => (o.source === 'seller' || o.source === 'bggMarket') && near(o));
    const traderOffers = data.offers.filter(o => o.source === 'trader' && near(o));
    const buyers = (data.buyers ?? []).map(b => ({ ...b, buyers: b.buyers.filter(near) })).filter(b => !local || b.buyers.length);
    const to = (key: string) => href(`market/${key}`) + (local ? '?local=1' : '');

    return (
        <main class="page">
            <div class="page-head">
                <div class="page-head__title">
                    <h1>Market</h1>
                    <Tabs current={tab} tabs={[
                        { key: 'sellers', label: 'Sellers', count: new Set(sellerOffers.map(o => o.gameId)).size, to: to('sellers') },
                        { key: 'traders', label: 'Traders', count: new Set(traderOffers.map(o => o.gameId)).size, to: to('traders') },
                        { key: 'buyers', label: 'Buyers', count: buyers.length, to: to('buyers') },
                    ]} />
                </div>
                <Search route={route} placeholder="Search games" />
            </div>
            {tab === 'sellers' && <Sellers data={data} route={route} offers={sellerOffers} />}
            {tab === 'traders' && <Traders data={data} route={route} offers={traderOffers} />}
            {tab === 'buyers' && <Buyers data={data} route={route} all={buyers} />}
        </main>
    );
}

const isLocal = (route: Route) => route.query.get('local') === '1';
const area = (route: Route) => isLocal(route) ? 'in the Toronto area' : 'in Canada';

/** Only people in and around Toronto. Someone picked in the dropdown (`pick`) who isn't is unpicked. */
function LocalToggle({ route, pick, isNear }: { route: Route; pick: string; isNear: (name: string) => boolean }) {
    const on = isLocal(route);
    const picked = route.query.get(pick);
    return (
        <Chip pressed={on} title="Only people in Toronto and around it: Mississauga, Vaughan, Markham, Oakville, Oshawa…"
            onClick={() => setQuery(route, { local: on ? null : '1', ...(!on && picked && !isNear(picked) ? { [pick]: null } : {}) })}>Toronto area</Chip>
    );
}

function Sellers({ data, route, offers }: { data: SiteData; route: Route; offers: Offer[] }) {
    const q = route.query;
    const sort = q.get('sort') ?? 'name';
    // Sellers with the most listings first.
    const counts = offers.reduce((m, o) => m.set(o.where, (m.get(o.where) ?? 0) + 1), new Map<string, number>());
    const sellers = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b));
    const conditions = [...new Set(offers.map(o => o.condition).filter(Boolean))].sort();

    const shown = useMemo(() => {
        const p = q.get('p');
        const mode = playerModes(q);
        const kept = offers.filter(o => {
            const g = data.games[o.gameId];
            if (!g || g.lists.includes('owned') || g.lists.includes('dontBuy')) return false;
            return (!q.get('seller') || o.where === q.get('seller'))
                && (!q.get('cond') || o.condition === q.get('cond'))
                && (!p || matchesPlayers(g, Number(p), mode))
                && matchesSearch(g, q.get('q') ?? '');
        });
        // One card per game, with every listing that passed the filters.
        const byGame = new Map<string, Offer[]>();
        for (const o of kept) byGame.set(o.gameId, [...(byGame.get(o.gameId) ?? []), o]);
        return [...byGame].map(([gameId, list]): ListedGame => {
            const listings = list.sort((a, b) => (a.price ?? 0) - (b.price ?? 0) || a.where.localeCompare(b.where));
            return { gameId, listings, lowest: listings[0].price ?? 0, newest: listings.map(o => o.firstSeen ?? '').sort().at(-1) ?? '' };
        }).sort((a, b) => (SORTS[sort]?.[1] ?? SORTS.name[1])(a, b) || data.games[a.gameId].name.localeCompare(data.games[b.gameId].name));
    }, [data, q.toString()]);
    const listingCount = shown.reduce((n, s) => n + s.listings.length, 0);

    return (
        <>
            <section class="panel toolbar" aria-label="Filters">
                <div class="filter">
                    <LocalToggle route={route} pick="seller" isNear={name => offers.some(o => o.where === name && nearToronto(o.city))} />
                </div>
                <PlayerFilter route={route} />
                <div class="filter">
                    <label class="sr-only" for="seller">Seller</label>
                    <select id="seller" value={q.get('seller') ?? ''} onChange={e => setQuery(route, { seller: (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="">All sellers</option>
                        {sellers.map(s => <option value={s}>{s} ({counts.get(s)})</option>)}
                    </select>
                    <label class="sr-only" for="cond">Condition</label>
                    <select id="cond" value={q.get('cond') ?? ''} onChange={e => setQuery(route, { cond: (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="">Any condition</option>
                        {conditions.map(c => <option value={c}>{c}</option>)}
                    </select>
                    <label class="sr-only" for="sort">Sort</label>
                    <select id="sort" value={sort} onChange={e => setQuery(route, { sort: (e.currentTarget as HTMLSelectElement).value })}>
                        {Object.entries(SORTS).map(([k, [label]]) => <option value={k}>{label}</option>)}
                    </select>
                </div>
            </section>
            <ResultLine lead={plural(shown.length, 'game')} note={`${plural(listingCount, 'listing')} from ${sellers.length} BGG Market sellers ${area(route)} · games on Want to Buy or Want in Trade`} />
            {shown.length === 0 && <Empty>No listings match these filters.</Empty>}
            <div class="gallery gallery--captions">
                {shown.map(({ gameId, listings }) => {
                    const g = data.games[gameId];
                    return (
                        <GalleryItem cover={g} to={href(`game/${g.id}`)}>
                            <GameLink id={g.id} class="card__name">{g.name}</GameLink>
                            <div class="offer-lines">
                                {listings.map(o => <ListingLine offer={o} />)}
                            </div>
                        </GalleryItem>
                    );
                })}
            </div>
        </>
    );
}

/** A used listing: the name opens the person, the price the listing on BGG. */
export function ListingLine({ offer: o, label = o.where }: { offer: Offer; label?: string }) {
    const person = personHref(o);
    const listing = { href: o.url, target: '_blank', rel: 'noopener', title: `Open the listing on BGG${o.condition ? ` (${o.condition})` : ''}${o.firstSeen ? ` · listed ${shortDate(o.firstSeen)}` : ''}` };
    return (
        <div class="offer-line is-bgg">
            <a class="offer-lines__where" {...(person ? { href: person } : listing)}>{label}</a>
            <a {...listing}><strong>{money(o.price)}</strong> ↗</a>
        </div>
    );
}

function Traders({ data, route, offers }: { data: SiteData; route: Route; offers: Offer[] }) {
    const q = route.query;
    // Traders with the most games first.
    const counts = offers.reduce((m, o) => m.set(o.where, (m.get(o.where) ?? 0) + 1), new Map<string, number>());
    const traders = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b));

    const shown = useMemo(() => {
        const p = q.get('p');
        const mode = playerModes(q);
        const byGame = new Map<string, Offer[]>();
        for (const o of offers) byGame.set(o.gameId, [...(byGame.get(o.gameId) ?? []), o]);
        return [...byGame.entries()]
            .map(([id, list]) => ({ game: data.games[id], list }))
            .filter(({ game, list }) => game && !game.lists.includes('owned')
                && (!q.get('trader') || list.some(o => o.where === q.get('trader')))
                && (!p || matchesPlayers(game, Number(p), mode))
                && matchesSearch(game, q.get('q') ?? ''))
            .sort((a, b) => (q.get('sort') === 'name' ? 0 : b.list.length - a.list.length) || a.game.name.localeCompare(b.game.name));
    }, [data, q.toString()]);

    return (
        <>
            <section class="panel toolbar" aria-label="Filters">
                <div class="filter">
                    <LocalToggle route={route} pick="trader" isNear={name => offers.some(o => o.where === name && nearToronto(o.city))} />
                </div>
                <PlayerFilter route={route} />
                <div class="filter">
                    <label class="sr-only" for="trader">Trader</label>
                    <select id="trader" value={q.get('trader') ?? ''} onChange={e => setQuery(route, { trader: (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="">All traders</option>
                        {traders.map(t => <option value={t}>{t} ({counts.get(t)})</option>)}
                    </select>
                    <label class="sr-only" for="sort">Sort</label>
                    <select id="sort" value={q.get('sort') ?? 'traders'} onChange={e => setQuery(route, { sort: (e.currentTarget as HTMLSelectElement).value === 'traders' ? null : (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="traders">Most traders</option>
                        <option value="name">Name</option>
                    </select>
                </div>
            </section>
            <ResultLine lead={plural(shown.length, 'game')} note={`marked for trade by ${traders.length} BGG users ${area(route)} · games you own are hidden`} />
            {shown.length === 0 && <Empty>No traders match these filters.</Empty>}
            <div class="gallery gallery--captions">
                {shown.map(({ game: g, list }) => (
                    <GalleryItem cover={g} to={href(`game/${g.id}`)}>
                        <GameLink id={g.id} class="card__name">{g.name}</GameLink>
                        <div class="trader-links">
                            {list.map(o => (
                                <a href={personHref(o)!} title={o.condition}>
                                    <strong>{o.where}</strong> <span class="muted">{o.city || 'Canada'}</span>
                                </a>
                            ))}
                        </div>
                    </GalleryItem>
                ))}
            </div>
        </>
    );
}

/** BGG's "2026-12-21 06:46:22" → "Dec 21, 2026". */
const listDate = (t: string) => t ? new Date(t.replace(' ', 'T') + 'Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';

/** The games you have listed on the BGG Marketplace, each with the Canadians who want it. */
function Buyers({ data, route, all }: { data: SiteData; route: Route; all: BuyerGame[] }) {
    const q = route.query;
    const buyOnly = q.get('buy') === '1';
    const who = q.get('buyer');
    // Everyone, most of your games wanted first: pick one to see just their games and contact them once.
    const everyone = useMemo(() => {
        const n = new Map<string, number>();
        for (const b of all) for (const p of b.buyers) if (!buyOnly || p.lists.includes('buy')) n.set(p.username, (n.get(p.username) ?? 0) + 1);
        return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { sensitivity: 'base' }));
    }, [data, buyOnly, isLocal(route)]);
    const shown = useMemo(() => all
        .map(b => ({ ...b, buyers: buyOnly ? b.buyers.filter(p => p.lists.includes('buy')) : b.buyers }))
        .filter(b => !who || b.buyers.some(p => p.username === who))
        .filter(b => !q.get('q') || b.name.toLowerCase().includes(q.get('q')!.toLowerCase()))
        .sort((a, b) => (q.get('sort') === 'buyers' ? b.buyers.length - a.buyers.length : 0) || a.name.localeCompare(b.name)),
    [data, q.toString()]);
    const people = new Set(shown.flatMap(b => b.buyers.map(p => p.username))).size;

    return (
        <>
            <section class="panel toolbar" aria-label="Filters">
                <div class="filter">
                    <LocalToggle route={route} pick="buyer" isNear={name => data.buyers.some(b => b.buyers.some(p => p.username === name && nearToronto(p.city)))} />
                    <Toggle route={route} name="buy" title="Only people with it on Want to Buy">Buyers only</Toggle>
                </div>
                <div class="filter">
                    <label class="sr-only" for="buyer">Buyer</label>
                    <select id="buyer" value={who ?? ''} onChange={e => setQuery(route, { buyer: (e.currentTarget as HTMLSelectElement).value || null })}>
                        <option value="">All buyers ({everyone.length})</option>
                        {everyone.map(([name, n]) => <option value={name}>{name} · {plural(n, 'game')}</option>)}
                    </select>
                    <label class="sr-only" for="sort">Sort</label>
                    <select id="sort" value={q.get('sort') ?? 'name'} onChange={e => setQuery(route, { sort: (e.currentTarget as HTMLSelectElement).value === 'name' ? null : (e.currentTarget as HTMLSelectElement).value })}>
                        <option value="name">Name</option>
                        <option value="buyers">Most buyers</option>
                    </select>
                </div>
            </section>
            {who
                ? <ResultLine lead={plural(shown.length, 'game')} note={`of yours ${who} wants`}>
                    <a class="link small" href={href(`user/${encodeURIComponent(who)}`)}>Open {who}'s page to craft one message →</a>
                </ResultLine>
                : <ResultLine lead={plural(shown.length, 'game')} note={`you're selling on BGG · wanted by ${plural(people, 'BGG user')} ${area(route)}`} />}
            {all.length === 0 && <Empty>{isLocal(route) ? 'No one in the Toronto area wants your listings yet.' : 'No BGG Marketplace listings of yours found yet.'}</Empty>}
            <div class="gallery gallery--captions">
                {shown.map(b => <BuyerCard b={b} known={!!data.games[b.gameId]} picked={who} />)}
            </div>
        </>
    );
}

function BuyerCard({ b, known, picked }: { b: BuyerGame; known: boolean; picked: string | null }) {
    return (
        <GalleryItem cover={b} to={known ? href(`game/${b.gameId}`) : b.url} external={!known}>
            {known ? <GameLink id={b.gameId} class="card__name">{b.name}</GameLink> : <a class="card__name" href={b.url} target="_blank" rel="noopener">{b.name}</a>}
            <a class="buyer-listing" href={b.url} target="_blank" rel="noopener" title="Your listing on BGG">
                Your listing: <strong>{b.symbol}{b.price.toFixed(2)}</strong> <span class="muted">{b.condition}</span>
            </a>
            {b.buyers.length === 0
                ? <div class="muted buyer-none">No one in Canada yet</div>
                : <div class="trader-links buyer-links">
                    {b.buyers.map(p => (
                        <a class={p.username === picked ? 'is-picked' : undefined} href={href(`user/${encodeURIComponent(p.username)}`)}
                            title={[p.lists.includes('buy') ? 'Want to Buy' : '', p.lists.includes('trade') ? 'Want in Trade' : ''].filter(Boolean).join(' and ')
                                + (p.updated ? ` · on their list since ${listDate(p.updated)}` : '') + (p.comment ? `\n“${p.comment}”` : '')}>
                            <Badge tone={p.lists.includes('buy') ? 'green' : 'neutral'}>{p.lists.includes('buy') ? 'Buy' : 'Trade'}</Badge>
                            <strong>{p.username}</strong> <span class="muted">{p.city || 'Canada'}</span>
                        </a>
                    ))}
                </div>}
            {!b.complete && <div class="muted buyer-none" title="Only the first pages of BGG's list could be read (it needs the BGG login)">More may want it</div>}
        </GalleryItem>
    );
}
