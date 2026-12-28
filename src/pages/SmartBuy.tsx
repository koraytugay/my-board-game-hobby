// Buy, By store: the in-stock games of Want to Buy and Like to Have, grouped by store, so one order can
// cover several games. Want in Trade is left out: those games are only worth a second-hand price.
// Tick the games to buy at each store and see the total.
import { useMemo, useState } from 'preact/hooks';
import type { Game, ListKey, SiteData } from '../types.ts';
import { Badge, Country, ResultLine, plural, Cover, Empty, GameLink, PlayerFilter, Search, TimeFilter, Toggle } from '../components.tsx';
import { SectionHead } from '../sections.tsx';
import { getList, setQuery, type Route } from '../lib/router.ts';
import { FRENCH, countLabel, dropPercent, matchesPlayers, matchesSearch, matchesTime, money, playersLabel, playerModes } from '../lib/games.ts';
import { BuyPlan } from './BuyPlan.tsx';
import { groupByStore, unknownStoreOffers, sum, diffPercent, type Row, type StoreGroup } from '../lib/smartbuy.ts';

/** Lists worth paying a store price for. */
const STORE_LISTS: ListKey[] = ['wantToBuy', 'likeToHave'];

// ---------- remembered ticks ----------

const OFF_KEY = 'smartBuyUnticked';

function loadUnticked(): Set<string> {
    try { return new Set(JSON.parse(localStorage.getItem(OFF_KEY) ?? '[]')); } catch { return new Set(); }
}

export function SmartBuy({ data, route }: { data: SiteData; route: Route }) {
    const q = route.query;
    const [unticked, setUnticked] = useState(loadUnticked);

    // The same game filters as the Shelf: players (with what the count means), time and search.
    const games = useMemo(() => {
        const p = q.get('p');
        const mode = playerModes(q);
        return Object.values(data.games).filter(g =>
            !g.lists.includes('owned')
            && STORE_LISTS.some(l => g.lists.includes(l))
            && (!p || matchesPlayers(g, Number(p), mode))
            && matchesTime(g, getList(q, 't'))
            && matchesSearch(g, q.get('q') ?? ''));
    }, [data, q.toString()]);

    const offers = q.get('ca') === '1' ? data.offers.filter(o => o.country === 'CA') : data.offers;
    const every = useMemo(() => groupByStore(games, offers), [games, q.toString()]);
    // Not a store with this many games: it's many stores.
    const unknown = useMemo(() => Number(q.get('min') ?? 1) > 1 ? [] : unknownStoreOffers(games, offers), [games, q.toString()]);
    const groups = every.filter(g => g.rows.length >= Number(q.get('min') ?? 1));

    function save(next: Set<string>) {
        localStorage.setItem(OFF_KEY, JSON.stringify([...next]));
        setUnticked(next);
    }
    const toggle = (key: string) => {
        const next = new Set(unticked);
        if (next.has(key)) next.delete(key); else next.add(key);
        save(next);
    };
    const setAll = (group: StoreGroup, on: boolean) => {
        const next = new Set(unticked);
        for (const r of group.rows) on ? next.delete(r.key) : next.add(r.key);
        save(next);
    };

    const ticked = groups.flatMap(g => g.rows.filter(r => !unticked.has(r.key)));
    const tickedGames = new Set(ticked.map(r => r.game.id));
    const doubles = ticked.length - tickedGames.size;

    return (
        <main class="page">
            <SectionHead route={route}><Search route={route} placeholder="Search games" /></SectionHead>

            <section class="panel toolbar" aria-label="Filters">
                <div class="filter"><Toggle route={route} name="ca">Canada only</Toggle></div>
                <PlayerFilter route={route} />
                <TimeFilter route={route} />
                <div class="filter">
                    <label class="sr-only" for="min">Stores with at least</label>
                    <select id="min" value={q.get('min') ?? '1'} onChange={e => setQuery(route, { min: (e.currentTarget as HTMLSelectElement).value === '1' ? null : (e.currentTarget as HTMLSelectElement).value })}>
                        {[1, 2, 3, 4].map(n => <option value={n}>{n === 1 ? 'All stores' : `Stores with ${n}+ games`}</option>)}
                    </select>
                </div>
            </section>

            <ResultLine lead={plural(new Set(groups.flatMap(g => g.rows.map(r => r.game.id))).size, 'game')}
                note={`in stock at ${plural(groups.length, 'store')} · Want to Buy and Like to Have · CAD, without shipping`} />
            {groups.length === 0 && unknown.length === 0 && <Empty>No store has these games in stock right now.</Empty>}

            <BuyPlan groups={every} />

            {groups.length + (unknown.length ? 1 : 0) > 1 && (
                <div class="result-line">
                    <span><strong>{plural(groups.length, 'store')}</strong> · Canada first, then the most games</span>
                    <span>
                        <label class="sr-only" for="jump">Jump to a store</label>
                        <select id="jump" value="" onChange={e => {
                            const key = (e.currentTarget as HTMLSelectElement).value;
                            document.getElementById(`store-${key}`)?.scrollIntoView({ behavior: 'smooth' });
                            (e.currentTarget as HTMLSelectElement).value = '';
                        }}>
                            <option value="">Jump to a store…</option>
                            {groups.map(g => <option value={g.key}>{g.country} · {g.name} ({g.rows.length})</option>)}
                            {unknown.length > 0 && <option value="unknown">Unknown store ({unknown.length})</option>}
                        </select>
                    </span>
                </div>
            )}

            {groups.map(g => <StoreTable group={g} unticked={unticked} toggle={toggle} setAll={setAll} />)}

            {unknown.length > 0 && <UnknownStore rows={unknown} />}

            {ticked.length > 0 && (
                <div class="basket" role="status">
                    <span><strong>{ticked.length}</strong> ticked · {tickedGames.size} games{doubles > 0 && <span style="color:#FDBA74"> · {doubles} ticked at more than one store</span>}</span>
                    <strong class="price">{money(sum(ticked))}</strong>
                </div>
            )}
        </main>
    );
}

function UnknownStore({ rows }: { rows: ReturnType<typeof unknownStoreOffers> }) {
    return (
        <section class="panel" id="store-unknown" aria-labelledby="h-unknown" style="scroll-margin-top:90px">
            <div class="panel__head">
                <h2 id="h-unknown" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                    Unknown store <Badge tone="outline">via BoardGamePrices</Badge>
                    <span class="small muted" style="font-weight:400">These can be different shops. Open the link to see which one.</span>
                </h2>
            </div>
            <div class="table-wrap">
                <table class="t smart">
                    <thead><tr>
                        <th scope="col">Game</th>
                        <th scope="col" style="width:150px">Where</th>
                        <th scope="col" class="num" style="width:104px">Price</th>
                        <th scope="col" class="num" style="width:110px">Shipping</th>
                        <th scope="col" class="num" style="width:92px">Link</th>
                    </tr></thead>
                    <tbody>
                        {rows.map(({ game, offer }) => (
                            <tr>
                                <th scope="row" style="text-align:left">
                                    <GameLink id={game.id} class="smart__game"><Cover game={game} size="xs" /><span>{game.name}</span></GameLink>
                                </th>
                                <td><Country code={offer.country} /> {offer.where.replace('Store in ', '').replace(/^the /, '')}{offer.condition === FRENCH && <div class="small muted">French edition</div>}</td>
                                <td class="num"><strong>{money(offer.price)}</strong></td>
                                <td class="num">{offer.shipping != null ? money(offer.shipping) : <span class="muted">unknown</span>}</td>
                                <td class="num"><a class="btn btn--sm" href={offer.url} target="_blank" rel="noopener">Store ↗</a></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

type SortKey = 'price' | 'game' | 'players' | 'best' | 'time' | 'bgg' | 'diff';

const SORTERS: Record<SortKey, (a: Row, b: Row) => number> = {
    price: (a, b) => a.offer.price! - b.offer.price!,
    game: (a, b) => a.game.name.localeCompare(b.game.name),
    players: (a, b) => a.game.minPlayers - b.game.minPlayers || a.game.maxPlayers - b.game.maxPlayers,
    best: (a, b) => (a.game.bestAt[0] ?? 99) - (b.game.bestAt[0] ?? 99),
    time: (a, b) => (a.game.time || Infinity) - (b.game.time || Infinity),
    bgg: (a, b) => (a.game.bggRating ?? 0) - (b.game.bggRating ?? 0),
    diff: (a, b) => diffPercent(a) - diffPercent(b),
};

function StoreTable({ group, unticked, toggle, setAll }: {
    group: StoreGroup; unticked: Set<string>; toggle: (key: string) => void; setAll: (g: StoreGroup, on: boolean) => void;
}) {
    const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'price', dir: 1 });
    const rows = [...group.rows].sort((a, b) => sort.dir * SORTERS[sort.key](a, b) || a.game.name.localeCompare(b.game.name));
    const ticked = group.rows.filter(r => !unticked.has(r.key));
    const all = ticked.length === group.rows.length;

    const header = (key: SortKey, label: string, cls = '', width = '') => (
        <th scope="col" class={cls} style={width ? `width:${width}` : undefined} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
            <button class="th-sort" onClick={() => setSort({ key, dir: sort.key === key ? (-sort.dir as 1 | -1) : (key === 'diff' || key === 'bgg' ? -1 : 1) })}>
                {label}{sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
            </button>
        </th>
    );

    return (
        <section class="panel" id={`store-${group.key}`} aria-labelledby={`h-${group.key}`} style="scroll-margin-top:90px">
            <div class="panel__head">
                <h2 id={`h-${group.key}`} style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                    <Country code={group.country} />
                    {group.url ? <a href={group.url} target="_blank" rel="noopener">{group.name} ↗</a> : group.name}
                    {group.viaMeepleTracker && <Badge tone="outline">via MeepleTracker</Badge>}
                    <span class="small muted" style="font-weight:400">{ticked.length} of {group.rows.length} ticked</span>
                </h2>
                <span class="price">{money(sum(ticked))}</span>
            </div>
            <div class="table-wrap">
                <table class="t smart">
                    <thead><tr>
                        <th scope="col" style="width:44px"><input type="checkbox" aria-label={`Tick all at ${group.name}`} checked={all}
                            ref={el => { if (el) el.indeterminate = ticked.length > 0 && !all; }}
                            onChange={() => setAll(group, !all)} /></th>
                        {header('game', 'Game')}
                        {header('players', 'Players', '', '84px')}
                        {header('best', 'Best at', '', '96px')}
                        {header('time', 'Time', '', '80px')}
                        {header('bgg', 'BGG', 'num', '64px')}
                        {header('price', 'Price', 'num', '104px')}
                        {header('diff', 'vs lowest', 'num', '100px')}
                        <th scope="col" class="num" style="width:92px">Link</th>
                    </tr></thead>
                    <tbody>
                        {rows.map(r => {
                            const off = unticked.has(r.key);
                            const diff = diffPercent(r);
                            const drop = dropPercent(r.offer);
                            return (
                                <tr class={off ? 'is-off' : ''} onClick={e => { if (!(e.target as HTMLElement).closest('a,input,button')) toggle(r.key); }}>
                                    <td><input type="checkbox" checked={!off} onChange={() => toggle(r.key)} aria-label={`Buy ${r.game.name} at ${group.name}`} /></td>
                                    <th scope="row" style="text-align:left">
                                        <GameLink id={r.game.id} class="smart__game"><Cover game={r.game} size="xs" /><span>{r.game.name}</span></GameLink>
                                    </th>
                                    <td>{r.game.maxPlayers === 1 ? 'Solo' : playersLabel(r.game) || '—'}</td>
                                    <td>{r.game.bestAt.map(countLabel).join(', ') || <span class="muted">—</span>}</td>
                                    <td style="white-space:nowrap">{r.game.time ? `${r.game.time} min` : <span class="muted">—</span>}</td>
                                    <td class="num">{r.game.bggRating ? r.game.bggRating.toFixed(1) : <span class="muted">—</span>}</td>
                                    <td class="num">
                                        <strong>{money(r.offer.price)}</strong>
                                        {drop && <div><Badge tone="green">−{drop}%</Badge></div>}
                                        {r.offer.source === 'meepletracker' && !group.viaMeepleTracker && <div class="small muted">via MT</div>}
                                    </td>
                                    <td class="num">
                                        {r.stores === 1 ? <span class="muted" title="The only store with it">only here</span>
                                            : diff === 0 ? <span style="color:var(--green);font-weight:600" title={`Cheapest of ${r.stores} stores`}>✓ lowest</span>
                                                : <span style="color:var(--red);font-weight:600" title={`${money(r.offer.price! - r.lowest)} more than ${r.lowestAt} (${money(r.lowest)})`}>+{diff}%</span>}
                                    </td>
                                    <td class="num"><a class="btn btn--sm" href={r.offer.url} target="_blank" rel="noopener">Store ↗</a></td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
