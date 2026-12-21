import { useMemo } from 'preact/hooks';
import type { Play, SiteData } from '../types.ts';
import { Cover, GameLink, Empty, Tabs } from '../components.tsx';
import { History } from './History.tsx';
import { href, type Route } from '../lib/router.ts';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function monthKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(key: string, by: number): string {
    const [y, m] = key.split('-').map(Number);
    return monthKey(new Date(y, m - 1 + by, 1));
}

function monthName(key: string, long = true): string {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
}

const playsTabs = (current: string) => <Tabs current={current} tabs={[
    { key: 'calendar', label: 'Calendar', to: href('plays') },
    { key: 'history', label: 'History', to: href('plays/history') },
]} />;

export function Plays({ data, route }: { data: SiteData; route: Route }) {
    if (route.path[1] === 'history') {
        return (
            <main class="page">
                <div class="page-head">
                    <div class="page-head__title"><h1>Plays</h1>{playsTabs('history')}</div>
                    <span class="small muted">When I last played each game</span>
                </div>
                <History data={data} />
            </main>
        );
    }
    return <Calendar data={data} route={route} />;
}

function Calendar({ data, route }: { data: SiteData; route: Route }) {
    const thisMonth = monthKey(new Date());
    const month = /^\d{4}-\d{2}$/.test(route.path[1] ?? '') ? route.path[1] : thisMonth;
    const plays = useMemo(() => data.plays.filter(p => p.date.startsWith(month)), [data, month]);

    // Plays per day, one entry per game with quantities added up.
    const byDay = new Map<number, Map<string, Play & { total: number }>>();
    for (const p of plays) {
        const day = Number(p.date.slice(8, 10));
        const games = byDay.get(day) ?? new Map();
        const existing = games.get(p.gameId);
        games.set(p.gameId, existing ? { ...existing, total: existing.total + p.quantity } : { ...p, total: p.quantity });
        byDay.set(day, games);
    }

    const [y, m] = month.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    const today = new Date();
    const isCurrent = month === thisMonth;

    const last12 = Array.from({ length: 12 }, (_, i) => shiftMonth(month, i - 11));
    const perMonth = last12.map(k => data.plays.filter(p => p.date.startsWith(k)).reduce((s, p) => s + p.quantity, 0));
    const maxPerMonth = Math.max(1, ...perMonth);

    const totals = new Map<string, number>();
    for (const p of plays) totals.set(p.gameId, (totals.get(p.gameId) ?? 0) + p.quantity);
    const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    // A first play: nothing logged before this month, and BGG's all-time count has no older plays either.
    const firstPlays = [...totals.keys()].filter(id => {
        if (data.plays.some(p => p.gameId === id && p.date < `${month}-01`)) return false;
        const fromThisMonth = data.plays.filter(p => p.gameId === id && p.date >= `${month}-01`).reduce((s, p) => s + p.quantity, 0);
        return (data.games[id]?.plays ?? 0) <= fromThisMonth;
    });

    const earliest = data.plays[data.plays.length - 1]?.date.slice(0, 7) ?? month;

    return (
        <main class="page">
            <div class="page-head">
                <div class="page-head__title"><h1>Plays</h1>{playsTabs('calendar')}</div>
            </div>

            {/* Every control keeps its place and size from month to month: nothing jumps while browsing. */}
            <div class="month-bar">
                <nav class="month-nav" aria-label="Month">
                    <a class="btn month-nav__arrow" href={href(`plays/${shiftMonth(month, -1)}`)} aria-label="Previous month" aria-disabled={month <= earliest}>←</a>
                    <h2 class="month-nav__name">{monthName(month)}</h2>
                    <a class="btn month-nav__arrow" href={href(`plays/${shiftMonth(month, 1)}`)} aria-label="Next month" aria-disabled={isCurrent}>→</a>
                    <a class="btn" href={href('plays')} aria-disabled={isCurrent}>This month</a>
                </nav>
                <div class="stats month-stats">
                    <div><div class="big-number">{plays.reduce((s, p) => s + p.quantity, 0)}</div><div class="small muted">plays</div></div>
                    <div><div class="big-number">{totals.size}</div><div class="small muted">games</div></div>
                    <div><div class="big-number">{firstPlays.length}</div><div class="small muted">first plays</div></div>
                    <div><div class="big-number">{byDay.size}</div><div class="small muted">days played</div></div>
                </div>
            </div>

            <section aria-label="Calendar">
                    <div class="calendar">
                        {DOW.map(d => <div class="calendar__dow">{d}</div>)}
                        {Array.from({ length: offset }, () => <div class="day day--empty" />)}
                        {Array.from({ length: days }, (_, i) => {
                            const day = i + 1;
                            const games = [...(byDay.get(day)?.values() ?? [])];
                            const isToday = isCurrent && today.getDate() === day;
                            return (
                                <div class={`day${isToday ? ' day--today' : ''}`}>
                                    <span class="day__n">{day}</span>
                                    <div class="day__games">
                                        {games.map(p => {
                                            const game = data.games[p.gameId];
                                            return (
                                                <GameLink id={p.gameId}>
                                                    {game?.cover ? <img src={game.cover} alt={p.name} title={p.name} loading="lazy" /> : <span class="small" title={p.name}>{p.name.slice(0, 2)}</span>}
                                                    {p.total > 1 && <span class="day__qty">×{p.total}</span>}
                                                </GameLink>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                        {Array.from({ length: 42 - offset - days }, () => <div class="day day--empty" />)}
                    </div>
            </section>

            <div class="columns">
                <div class="columns__main">
                <section class="panel" aria-labelledby="top">
                        <div class="panel__head"><h2 id="top">Most played this month</h2></div>
                        {top.length === 0 && <Empty>No plays logged.</Empty>}
                        <div class="rows rows--grid">
                            {top.map(([id, n]) => {
                                const game = data.games[id];
                                const name = game?.name ?? plays.find(p => p.gameId === id)?.name ?? id;
                                return (
                                    <GameLink id={id} class="row" >
                                        {game ? <Cover game={game} size="sm" /> : null}
                                        <div class="row__main"><strong style="font-size:14px">{name}</strong>{firstPlays.includes(id) && <span class="small" style="color:var(--green);font-weight:600">First play</span>}</div>
                                        <div class="row__aside price">×{n}</div>
                                    </GameLink>
                                );
                            })}
                        </div>
                </section>
                </div>
                <aside class="columns__side">
                    <section class="panel" aria-labelledby="year">
                        <div class="panel__head"><h2 id="year">Last 12 months</h2></div>
                        <div class="panel__body">
                            <div class="bars">
                                {last12.map((k, i) => (
                                    <a class={`bars__bar${k === month ? ' bars__bar--current' : ''}`} href={href(`plays/${k}`)} title={`${monthName(k)}: ${perMonth[i]} plays`}>
                                        <span>{perMonth[i] || ''}</span>
                                        <span class="bars__fill" style={{ height: `${(perMonth[i] / maxPerMonth) * 80}%` }} />
                                        <span>{monthName(k, false).slice(0, 1)}</span>
                                    </a>
                                ))}
                            </div>
                        </div>
                    </section>
                </aside>
            </div>
        </main>
    );
}
