import { useMemo } from 'preact/hooks';
import type { Game, ListKey, Offer, SiteData } from '../types.ts';
import { Country, ResultLine, plural, Cover, GalleryItem, Empty, GameLink, PlayerFilter, Search, Tabs, Toggle } from '../components.tsx';
import { href, setQuery, type Route } from '../lib/router.ts';
import { cheapest, dropPercent, groupOffers, isNew, isUsed, LIST_LABELS, matchesPlayers, matchesSearch, isBggListing, money, sortOffers, playerModes } from '../lib/games.ts';

// Each list is its own tab with its own URL: the lists are not mixed.
const TABS: { key: string; list: ListKey }[] = [
    { key: 'buy', list: 'wantToBuy' },
    { key: 'trade', list: 'wantInTrade' },
    { key: 'like', list: 'likeToHave' },
    { key: 'think', list: 'thinkingAbout' },
];

interface HuntRow { game: Game; offers: Offer[]; bestNew: Offer | null; bestUsed: Offer | null; traders: number; drop: number; fresh: boolean }

const SORTS: Record<string, [string, (a: HuntRow, b: HuntRow) => number]> = {
    name: ['Name', (a, b) => a.game.name.localeCompare(b.game.name)],
    best: ['Best price', (a, b) => price(a) - price(b)],
    drop: ['Biggest drop', (a, b) => b.drop - a.drop],
    offers: ['Most offers', (a, b) => b.offers.length - a.offers.length],
    rating: ['BGG rating', (a, b) => (b.game.bggRating ?? 0) - (a.game.bggRating ?? 0)],
};

function price(r: HuntRow): number {
    return Math.min(r.bestNew?.price ?? Infinity, r.bestUsed?.price ?? Infinity);
}

export function Hunt({ data, route, since }: { data: SiteData; route: Route; since: string }) {
    const tab = TABS.find(t => t.key === route.path[1]) ?? TABS[0];
    const sort = route.query.get('sort') ?? 'name';
    const q = route.query;

    const offersByGame = useMemo(() => groupOffers(data.offers), [data]);
    // Want in Trade lists only games that aren't also on Want to Buy: those are on the Want to Buy tab.
    const listGames = (list: ListKey) => Object.values(data.games).filter(g => g.lists.includes(list) && !g.lists.includes('owned')
        && !(list === 'wantInTrade' && g.lists.includes('wantToBuy')));

    const rows = useMemo(() => {
        const p = q.get('p');
        const mode = playerModes(q);
        return listGames(tab.list)
            .filter(g => (!p || matchesPlayers(g, Number(p), mode)) && matchesSearch(g, q.get('q') ?? ''))
            .map((game): HuntRow => {
                let offers = offersByGame.get(game.id) ?? [];
                if (q.get('ca') === '1') offers = offers.filter(o => o.country === 'CA');
                return {
                    game, offers: sortOffers(offers),
                    bestNew: cheapest(offers, isNew),
                    bestUsed: cheapest(offers, isUsed),
                    traders: offers.filter(o => o.source === 'trader').length,
                    drop: Math.max(0, ...offers.map(o => dropPercent(o) ?? 0)),
                    fresh: offers.some(o => o.firstSeen && o.firstSeen > since),
                };
            })
            .filter(r => (q.get('avail') !== '1' || r.offers.length > 0) && (q.get('drop') !== '1' || r.drop > 0))
            .sort((a, b) => SORTS[sort]?.[1](a, b) || a.game.name.localeCompare(b.game.name));
    }, [data, tab, q.toString()]);

    const withOffers = rows.filter(r => r.offers.length).length;

    return (
        <main class="page">
            <div class="page-head">
                <div class="page-head__title">
                    <h1>Hunt</h1>
                    <Tabs current={tab.key} tabs={TABS.map(t => ({ key: t.key, label: LIST_LABELS[t.list], count: listGames(t.list).length, to: href(`hunt/${t.key}`, q) }))} />
                </div>
                <Search route={route} placeholder="Search name or designer" />
            </div>

            <section class="panel toolbar" aria-label="Filters">
                <div class="filter">
                    <Toggle route={route} name="avail" title="Has any offer: a store, a used listing or a trader">In Stock</Toggle>
                    <Toggle route={route} name="ca">Canada only</Toggle>
                    <Toggle route={route} name="drop">Price dropped</Toggle>
                </div>
                <PlayerFilter route={route} />
                <div class="filter" style="margin-left:auto">
                    <label class="sr-only" for="sort">Sort</label>
                    <select id="sort" value={sort} onChange={e => setQuery(route, { sort: (e.currentTarget as HTMLSelectElement).value })}>
                        {Object.entries(SORTS).map(([k, [label]]) => <option value={k}>{label}</option>)}
                    </select>
                </div>
            </section>

            <ResultLine lead={plural(rows.length, 'game')} note={`${withOffers} with offers · CAD, without shipping · MT = via MeepleTracker`}>
                <a class="link" href={href('smartbuy')}>Smart Buy by store →</a>
            </ResultLine>

            {rows.length === 0 && <Empty>No games match these filters.</Empty>}
            <div class="gallery gallery--captions">{rows.map(r => <HuntCard row={r} list={tab.list} />)}</div>
        </main>
    );
}

function HuntCard({ row, list }: { row: HuntRow; list: ListKey }) {
    const { game, offers } = row;
    const stores = offers.filter(o => o.source !== 'trader');
    const shown = stores.slice(0, 3);
    return (
        <GalleryItem cover={game} to={href(`game/${game.id}`)}>
            <GameLink id={game.id} class="card__name">{game.name}</GameLink>
            {shown.length > 0 && (
                <div class="offer-lines">
                    {shown.map(o => {
                        const drop = dropPercent(o);
                        return (
                            <a class={isBggListing(o) ? 'is-bgg' : undefined} href={o.url} target="_blank" rel="noopener" title={`${isBggListing(o) ? 'BGG listing: ' : ''}${o.where}${o.condition ? ` (${o.condition})` : ''}`}>
                                {/* BGG listings are all in Canada: the brown background says enough. */}
                                {!isBggListing(o) && <Country code={o.country} />}
                                <span class="offer-lines__where">{o.where}{isBggListing(o) ? ' · used' : ''}</span>
                                {o.source === 'meepletracker' && <span class="offer-chip__mt" title="Via MeepleTracker, not our own check">MT</span>}
                                <strong>{money(o.price)}</strong>
                                {drop && <span class="offer-chip__drop">−{drop}%</span>}
                            </a>
                        );
                    })}
                    {stores.length > shown.length && <GameLink id={game.id} class="small link">+{stores.length - shown.length} more</GameLink>}
                </div>
            )}
            {game.wishlistComment && <span class="small" style="font-style:italic">“{game.wishlistComment}”</span>}
        </GalleryItem>
    );
}
