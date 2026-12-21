import { useMemo, useState } from 'preact/hooks';
import type { Game, SiteData } from '../types.ts';
import { Chip, Cover, GalleryItem, ResultLine, plural, Empty, GameLink, PlayerFilter, Search, Tabs, TimeFilter } from '../components.tsx';
import { href, navigate, setQuery, getList, type Route } from '../lib/router.ts';
import { matchesPlayers, matchesSearch, matchesTime, daysAgo, playerModes } from '../lib/games.ts';

const TABS = [
    { key: 'owned', label: 'Owned', test: (g: Game) => g.lists.includes('owned') && !g.expansion },
    { key: 'play', label: 'Want to Play', test: (g: Game) => g.lists.includes('wantToPlay') },
    { key: 'sale', label: 'For Sale', test: (g: Game) => g.lists.includes('forSale') },
];

const QUICK_VIEWS: { name: string; query: string }[] = [
    { name: 'Tonight: 2 players, up to an hour', query: 'p=2&pm=best&t=30,60' },
    { name: 'Best at 3', query: 'p=3&pm=best' },
    { name: 'Solo', query: 'p=1' },
    { name: 'Unplayed', query: 'plays=0' },
    { name: 'Not played in 6 months', query: 'idle=180' },
];

/** Query keys that are filters (sort is not). */
const FILTER_KEYS = ['p', 'pm', 't', 'q', 'plays', 'idle'];

/** The filter part of a query, in a fixed order, so two queries can be compared as strings. */
function filterQuery(query: URLSearchParams | string): string {
    if (typeof query === 'string') query = new URLSearchParams(query);
    const q = new URLSearchParams();
    for (const key of FILTER_KEYS) if (query.get(key)) q.set(key, query.get(key)!);
    return q.toString();
}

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
    const plays = query.get('plays');
    const idle = Number(query.get('idle') ?? 0);
    return games.filter(g =>
        (!p || matchesPlayers(g, Number(p), mode))
        && matchesTime(g, t)
        && matchesSearch(g, search)
        && (plays === null || g.plays === Number(plays))
        && (!idle || (g.plays > 0 && (daysAgo(g.lastPlayed) ?? Infinity) >= idle)));
}

function loadSaved(): { name: string; query: string }[] {
    try { return JSON.parse(localStorage.getItem('shelfViews') ?? '[]'); } catch { return []; }
}

export function Shelf({ data, route }: { data: SiteData; route: Route }) {
    const tab = TABS.find(t => t.key === route.path[1]) ?? TABS[0];
    const sort = route.query.get('sort') ?? 'name';
    const [saved, setSaved] = useState(loadSaved);
    const [naming, setNaming] = useState(false);

    const all = useMemo(() => Object.values(data.games), [data]);
    const inTab = useMemo(() => all.filter(tab.test), [all, tab]);
    const games = useMemo(() => filterShelf(inTab, route.query).sort((a, b) => (SORTS[sort]?.[1] ?? SORTS.name[1])(a, b) || a.name.localeCompare(b.name)), [inTab, route.query, sort]);
    const current = filterQuery(route.query);

    function applyView(query: string) {
        const q = new URLSearchParams(current === filterQuery(query) ? '' : query);
        for (const key of ['sort']) if (route.query.get(key)) q.set(key, route.query.get(key)!);
        navigate(route.path.join('/') || 'shelf', q);
    }

    function saveView(name: string) {
        const next = [...saved.filter(v => v.name !== name), { name, query: current }];
        localStorage.setItem('shelfViews', JSON.stringify(next));
        setSaved(next);
        setNaming(false);
    }

    function removeView(name: string) {
        const next = saved.filter(v => v.name !== name);
        localStorage.setItem('shelfViews', JSON.stringify(next));
        setSaved(next);
    }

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

            <section class="chips" aria-label="Quick views">
                <span class="filter__label">Quick views</span>
                {[...QUICK_VIEWS, ...saved].map(v => (
                    <Chip pressed={current === filterQuery(v.query)} onClick={() => applyView(v.query)}>{v.name}</Chip>
                ))}
                {saved.length > 0 && saved.some(v => filterQuery(v.query) === current) && (
                    <button class="text-btn" onClick={() => removeView(saved.find(v => filterQuery(v.query) === current)!.name)}>Remove this view</button>
                )}
                {current && !naming && ![...QUICK_VIEWS, ...saved].some(v => filterQuery(v.query) === current) && (
                    <Chip dashed onClick={() => setNaming(true)}>+ Save these filters</Chip>
                )}
                {naming && (
                    <form class="chips" onSubmit={e => {
                        e.preventDefault();
                        const name = (new FormData(e.currentTarget).get('name') as string).trim();
                        if (name) saveView(name);
                    }}>
                        <label class="search"><span class="sr-only">View name</span><input name="name" placeholder="Name this view" autoFocus style="width:200px" /></label>
                        <button class="btn" type="submit">Save</button>
                        <button class="text-btn" type="button" onClick={() => setNaming(false)}>Cancel</button>
                    </form>
                )}
            </section>

            <section class="panel toolbar" aria-label="Filters">
                <PlayerFilter route={route} />
                <TimeFilter route={route} />
                <div class="filter" style="margin-left:auto">
                    <label class="filter__label" for="sort">Sort by</label>
                    <select id="sort" style="max-width:none" value={sort} onChange={e => setQuery(route, { sort: (e.currentTarget as HTMLSelectElement).value })}>
                        {Object.entries(SORTS).map(([k, [label]]) => <option value={k}>{label}</option>)}
                    </select>
                </div>
            </section>

            <ResultLine lead={`${games.length} of ${plural(inTab.length, 'game')}`}>
                {current && <button class="text-btn" onClick={() => applyView('')}>Clear filters</button>}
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
