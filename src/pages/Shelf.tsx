import { useMemo } from 'preact/hooks';
import type { Game, SiteData } from '../types.ts';
import { GalleryItem, ResultLine, plural, Empty, PlayerFilter, Search, Tabs, TimeFilter, Toggle } from '../components.tsx';
import { href, navigate, setQuery, getList, type Route } from '../lib/router.ts';
import { matchesPlayers, matchesSearch, matchesTime, playerModes } from '../lib/games.ts';

const TABS = [
    { key: 'owned', label: 'Owned', test: (g: Game) => g.lists.includes('owned') && !g.expansion },
    { key: 'play', label: 'Want to Play', test: (g: Game) => g.lists.includes('wantToPlay') },
    { key: 'sale', label: 'For Sale', test: (g: Game) => g.lists.includes('forSale') },
];

/** Query keys that are filters (sort is not). */
const FILTER_KEYS = ['p', 'pm', 't', 'q', 'unplayed'];

/** The sort menu of the old collection page: same options, labels and order. Ties go by name. */
const lastPlayed = (g: Game) => g.lastPlayed ?? '';
const SORTS: Record<string, [string, (a: Game, b: Game) => number]> = {
    name: ['Name', (a, b) => a.name.localeCompare(b.name)],
    'rating-desc': ['Rating (High to Low)', (a, b) => (b.bggRating ?? 0) - (a.bggRating ?? 0)],
    'rating-asc': ['Rating (Low to High)', (a, b) => (a.bggRating ?? 0) - (b.bggRating ?? 0)],
    'myrating-desc': ['My Rating (High to Low)', (a, b) => (b.myRating ?? 0) - (a.myRating ?? 0)],
    'myrating-asc': ['My Rating (Low to High)', (a, b) => (a.myRating ?? 0) - (b.myRating ?? 0)],
    'plays-desc': ['Plays (Most to Least)', (a, b) => b.plays - a.plays],
    'plays-asc': ['Plays (Least to Most)', (a, b) => a.plays - b.plays],
    // Never played: last when sorting by most recent, first when by least recent.
    'recently-played': ['Most Recently Played', (a, b) => (lastPlayed(a) ? 0 : 1) - (lastPlayed(b) ? 0 : 1) || lastPlayed(b).localeCompare(lastPlayed(a))],
    'least-recently-played': ['Least Recently Played', (a, b) => lastPlayed(a).localeCompare(lastPlayed(b))],
    'year-desc': ['Year (Newest First)', (a, b) => (b.year ?? 0) - (a.year ?? 0)],
    'year-asc': ['Year (Oldest First)', (a, b) => (a.year ?? 0) - (b.year ?? 0)],
};

export function filterShelf(games: Game[], query: URLSearchParams): Game[] {
    const p = query.get('p');
    const mode = playerModes(query);
    const t = getList(query, 't');
    const search = query.get('q') ?? '';
    return games.filter(g =>
        (!p || matchesPlayers(g, Number(p), mode))
        && matchesTime(g, t)
        && (query.get('unplayed') !== '1' || g.plays === 0)
        && matchesSearch(g, search));
}

export function Shelf({ data, route }: { data: SiteData; route: Route }) {
    const tab = TABS.find(t => t.key === route.path[1]) ?? TABS[0];
    const sort = route.query.get('sort') ?? 'name';

    const all = useMemo(() => Object.values(data.games), [data]);
    const inTab = useMemo(() => all.filter(tab.test), [all, tab]);
    const games = useMemo(() => filterShelf(inTab, route.query).sort((a, b) => (SORTS[sort]?.[1] ?? SORTS.name[1])(a, b) || a.name.localeCompare(b.name)), [inTab, route.query, sort]);
    const filtered = FILTER_KEYS.some(key => route.query.get(key));

    function pickForMe() {
        if (games.length) navigate(`game/${games[Math.floor(Math.random() * games.length)].id}`);
    }

    return (
        <main class="page">
            <div class="page-head">
                <div class="page-head__title">
                    <h1>Shelf</h1>
                    <Tabs current={tab.key} tabs={TABS.map(t => ({ key: t.key, label: t.label, count: all.filter(t.test).length, to: href(`shelf/${t.key}`, route.query) }))} />
                </div>
                <div class="chips">
                    <Search route={route} placeholder="Search name or designer" />
                    <button class="btn btn--dark" onClick={pickForMe} disabled={!games.length}>Pick for me</button>
                </div>
            </div>

            <section class="panel toolbar" aria-label="Filters">
                <PlayerFilter route={route} />
                <TimeFilter route={route} />
                <Toggle route={route} name="unplayed">Unplayed</Toggle>
                <div class="filter">
                    <label class="filter__label" for="sort">Sort by</label>
                    <select id="sort" style="max-width:none" value={sort} onChange={e => setQuery(route, { sort: (e.currentTarget as HTMLSelectElement).value })}>
                        {Object.entries(SORTS).map(([k, [label]]) => <option value={k}>{label}</option>)}
                    </select>
                </div>
            </section>

            <ResultLine lead={`${games.length} of ${plural(inTab.length, 'game')}`}>
                {filtered && <button class="text-btn" onClick={() => setQuery(route, Object.fromEntries(FILTER_KEYS.map(key => [key, null])))}>Clear filters</button>}
            </ResultLine>

            {games.length === 0 && <Empty>No games match these filters.</Empty>}
            <CoverGrid games={games} />
        </main>
    );
}

/**
 * Whole, untrimmed covers in rows of one height, justified to both edges (as on the old collection page).
 * Each cover's box takes the image's own ratio once it loads; the name is in the tooltip.
 */
function CoverGrid({ games }: { games: Game[] }) {
    return <div class="gallery">{games.map(g => <GalleryItem cover={g} to={href(`game/${g.id}`)} />)}</div>;
}
