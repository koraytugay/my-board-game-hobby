import { useMemo } from 'preact/hooks';
import type { Game, Recommendation } from '../types.ts';
import { Cover, GalleryItem, ResultLine, plural, Empty, PlayerFilter, Search, TimeFilter } from '../components.tsx';
import { getList, setQuery, type Route } from '../lib/router.ts';
import { matchesPlayers, matchesTime, metaLine } from '../lib/games.ts';
import { useJson } from '../lib/useJson.ts';

const SORTS: Record<string, [string, (a: Recommendation, b: Recommendation) => number]> = {
    match: ['Best match', (a, b) => b.score - a.score],
    bgg: ['BGG rating', (a, b) => (b.bggRating ?? 0) - (a.bggRating ?? 0)],
    year: ['Newest', (a, b) => (b.year ?? 0) - (a.year ?? 0)],
    time: ['Shortest', (a, b) => a.time - b.time],
    name: ['Name', (a, b) => a.name.localeCompare(b.name)],
};

/** Games similar to the ones you rate highly, from BGG's recommendations. Not on any of your lists. */
export function Discover({ route }: { route: Route }) {
    const { data, error } = useJson<Recommendation[]>('data/recommendations.json');
    const q = route.query;
    const sort = q.get('sort') ?? 'match';
    const recs = useMemo(() => {
        const p = q.get('p');
        const search = (q.get('q') ?? '').toLowerCase();
        return (data ?? []).filter(r => {
            // Only player and time ranges are known for recommendations.
            const asGame = { minPlayers: r.minPlayers, maxPlayers: r.maxPlayers, time: r.time, bestAt: [], recommendedAt: [] } as unknown as Game;
            return (!p || matchesPlayers(asGame, Number(p), 'plays'))
                && matchesTime(asGame, getList(q, 't'))
                && (!search || r.name.toLowerCase().includes(search) || r.because.some(b => b.toLowerCase().includes(search)));
        }).sort(SORTS[sort]?.[1] ?? SORTS.match[1]);
    }, [data, q.toString()]);

    if (!data) return <main class="page">{error ? <Empty>Could not load the recommendations: {error}</Empty> : <div class="loading">Loading…</div>}</main>;

    return (
        <main class="page">
            <div class="page-head">
                <div class="page-head__title"><h1>Discover</h1></div>
                <Search route={route} placeholder="Search, or a game you own" />
            </div>
            <section class="panel toolbar" aria-label="Filters">
                <PlayerFilter route={route} modes={false} />
                <TimeFilter route={route} />
                <div class="filter" style="margin-left:auto">
                    <label class="sr-only" for="sort">Sort</label>
                    <select id="sort" value={sort} onChange={e => setQuery(route, { sort: (e.currentTarget as HTMLSelectElement).value === 'match' ? null : (e.currentTarget as HTMLSelectElement).value })}>
                        {Object.entries(SORTS).map(([k, [label]]) => <option value={k}>{label}</option>)}
                    </select>
                </div>
            </section>
            <ResultLine lead={plural(recs.length, 'game')} note="liked by people who love the games you rated highest · none are on your lists yet" />
            {recs.length === 0 && <Empty>No recommendations match these filters.</Empty>}
            <div class="gallery gallery--captions">
                {recs.map(r => (
                    <GalleryItem cover={{ cover: r.cover, image: '', name: r.name }} to={`https://boardgamegeek.com/boardgame/${r.gameId}`} external title={`${r.name} on BoardGameGeek`}>
                        <span class="card__name">{r.name}{r.year ? <span class="muted" style="font-weight:400"> ({r.year})</span> : null}</span>
                        <span class="card__meta">{metaLine(r)}</span>
                        <span class="small card__why" title={r.because.join(', ')}>{r.because.length > 0 && <>Because you like <strong>{r.because[0]}</strong>{r.because.length > 1 ? ` +${r.because.length - 1}` : ''}</>}</span>
                    </GalleryItem>
                ))}
            </div>
        </main>
    );
}
