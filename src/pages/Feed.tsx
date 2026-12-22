import { useEffect, useMemo, useState } from 'preact/hooks';
import type { FeedEntry, FeedEvent, FeedIndex, FeedKind, FeedQuiet, FeedRun, Play, SiteData } from '../types.ts';
import { Badge, Chip, Country, Cover, GameLink, Empty, type Tone } from '../components.tsx';
import { getList, href, setQuery, toggleInList, type Route } from '../lib/router.ts';
import { personHref } from '../lib/people.ts';
import { money, ago, isBggListing, shortDate, metaLine, bestAtLabel, monthKey } from '../lib/games.ts';

const KIND: Record<FeedKind, { label: string; tone: Tone; plural: string }> = {
    priceDown: { label: 'Price drop', tone: 'green', plural: 'price drops' },
    inStock: { label: 'In stock', tone: 'green', plural: 'in stock' },
    listed: { label: 'New listing', tone: 'blue', plural: 'new listings' },
    trader: { label: 'New trader', tone: 'purple', plural: 'new traders' },
    priceUp: { label: 'Price up', tone: 'red', plural: 'price ups' },
    outOfStock: { label: 'Out of stock', tone: 'red', plural: 'out of stock' },
    listingGone: { label: 'Listing gone', tone: 'neutral', plural: 'listings gone' },
    traderGone: { label: 'Trader gone', tone: 'red', plural: 'traders gone' },
    buyer: { label: 'New buyer', tone: 'blue', plural: 'new buyers' },
    buyerGone: { label: 'Buyer gone', tone: 'red', plural: 'buyers gone' },
};

/** The filter chips: each shows a group of kinds. Query key k. */
const GROUPS: { key: string; label: string; kinds: FeedKind[] }[] = [
    { key: 'stock', label: 'Stock', kinds: ['inStock', 'outOfStock'] },
    { key: 'price', label: 'Prices', kinds: ['priceDown', 'priceUp'] },
    { key: 'listing', label: 'Listings', kinds: ['listed', 'listingGone'] },
    { key: 'trader', label: 'Traders', kinds: ['trader', 'traderGone'] },
    { key: 'buyer', label: 'Buyers', kinds: ['buyer', 'buyerGone'] },
    { key: 'plays', label: 'Plays', kinds: [] },
];

/** A day of logged plays, placed in the feed at the end of that day. */
interface PlayDay { day: string; plays: Play[] }
type Shown = FeedEntry | PlayDay;
const dayEnd = (day: string) => Date.parse(`${day}T23:59:59`);
const entryTime = (e: Shown) => 'day' in e ? dayEnd(e.day) : Date.parse('quiet' in e ? e.to : e.at);

/** Puts the play days among the runs, newest first. A quiet stretch around a play day is split in two;
 *  the halves don't know their run counts, so they just say nothing changed. */
function withPlays(entries: FeedEntry[], days: PlayDay[]): Shown[] {
    const out: Shown[] = [];
    const queue = [...days];
    for (const e of entries) {
        if ('quiet' in e) {
            let rest: FeedQuiet = e;
            while (queue.length && dayEnd(queue[0].day) >= Date.parse(rest.from)) {
                const d = queue.shift()!;
                if (dayEnd(d.day) < Date.parse(rest.to)) {
                    out.push({ quiet: 0, from: new Date(dayEnd(d.day) + 1000).toISOString(), to: rest.to });
                    rest = { quiet: 0, from: rest.from, to: `${d.day}T23:59:59` };
                }
                out.push(d);
            }
            out.push(rest);
            continue;
        }
        while (queue.length && dayEnd(queue[0].day) >= entryTime(e)) out.push(queue.shift()!);
        out.push(e);
    }
    return [...out, ...queue];
}

function PlayCard({ day, data }: { day: PlayDay; data: SiteData }) {
    const games = new Map<string, { gameId: string; name: string; count: number; minutes: number }>();
    for (const p of day.plays) {
        const g = games.get(p.gameId) ?? { gameId: p.gameId, name: p.name, count: 0, minutes: 0 };
        g.count += p.quantity; g.minutes += p.length;
        games.set(p.gameId, g);
    }
    const total = [...games.values()].reduce((n, g) => n + g.count, 0);
    const date = new Date(`${day.day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return (
        <section class="panel feed-run feed-run--plays" aria-label={`Played, ${date}`}>
            <div class="feed-run__head">
                <div><strong>Played</strong><span class="muted"> · {date}</span></div>
                <span class="small muted">{total} play{total > 1 ? 's' : ''} · {games.size} game{games.size > 1 ? 's' : ''}</span>
            </div>
            <div class="feed-run__events">
                {[...games.values()].map(g => {
                    const game = data.games[g.gameId];
                    return (
                        <div class="feed-event">
                            <GameLink id={g.gameId}><Cover game={game ?? { cover: '', image: '', name: g.name }} size="xs" /></GameLink>
                            <div class="feed-event__main">
                                <GameLink id={g.gameId} class="feed-event__name">{game?.name ?? g.name}</GameLink>
                                <span class="feed-event__where">{game ? `${game.plays} play${game.plays === 1 ? '' : 's'} in all` : ''}</span>
                            </div>
                            <Badge tone="dark">{g.count > 1 ? `${g.count} × ` : ''}Played</Badge>
                            <span class="feed-event__price">{g.minutes ? <span class="muted">{g.minutes} min</span> : null}</span>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

function time(iso: string): string {
    const d = new Date(iso);
    const day = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    return `${day} · ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
}

function summary(events: FeedEvent[]): string {
    const counts = new Map<FeedKind, number>();
    for (const e of events) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
    return [...counts].map(([k, n]) => `${n} ${n === 1 ? KIND[k].label.toLowerCase() : KIND[k].plural}`).join(' · ');
}

/** The feed pages from public/data/feed/, newest first; "Load more" fetches the next one. */
function useFeed() {
    const [index, setIndex] = useState<FeedIndex | null>(null);
    // Pages by number, so loading a page twice (a re-run effect) cannot repeat it.
    const [pages, setPages] = useState<FeedEntry[][]>([]);
    const loaded = pages.length;
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const loadPage = async (n: number) => {
        setBusy(true);
        setError('');
        try {
            const res = await fetch(`data/feed/${n}.json`, { cache: 'no-cache' });
            if (!res.ok) throw new Error(`data/feed/${n}.json: HTTP ${res.status}`);
            const page: FeedEntry[] = await res.json();
            setPages(p => { const next = [...p]; next[n] = page; return next; });
        } catch (err) {
            setError(String(err));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        fetch('data/feed/index.json', { cache: 'no-cache' })
            .then(r => { if (!r.ok) throw new Error('no feed yet: run npm run feed'); return r.json(); })
            .then((i: FeedIndex) => { setIndex(i); if (i.pages) loadPage(0); })
            .catch(err => setError(String(err.message ?? err)));
    }, []);

    const entries = useMemo(() => pages.flat(), [pages]);
    return { index, entries, more: index ? loaded < index.pages : false, busy, error, loadMore: () => loadPage(loaded) };
}

/** One row per game and kind: three new traders for one game are one row naming all three. */
function groupEvents(events: FeedEvent[]): FeedEvent[][] {
    const groups = new Map<string, FeedEvent[]>();
    for (const e of events) groups.set(`${e.kind}|${e.gameId}`, [...(groups.get(`${e.kind}|${e.gameId}`) ?? []), e]);
    return [...groups.values()].map(g => g.sort((a, b) => (a.country === 'CA' ? 0 : 1) - (b.country === 'CA' ? 0 : 1) || (a.price ?? 0) - (b.price ?? 0)));
}

function EventRow({ group, data }: { group: FeedEvent[]; data: SiteData }) {
    const e = group[0];
    const game = data.games[e.gameId];
    const priced = e.price !== null;
    return (
        <div class={`feed-event${isBggListing(e) ? ' is-bgg' : ''}`}>
            <GameLink id={e.gameId}><Cover game={game ?? { cover: '', image: '', name: e.gameId }} size="xs" /></GameLink>
            <div class="feed-event__main">
                <GameLink id={e.gameId} class="feed-event__name">{game?.name ?? `Game ${e.gameId}`}</GameLink>
                <span class="feed-event__where">
                    {group.length === 1 && !isBggListing(e) && <Country code={e.country} />}
                    <span class="feed-event__names">{group.map((x, i) => <>{i > 0 && ', '}<a {...(personHref(x) ? { href: personHref(x)! } : { href: x.url, target: '_blank', rel: 'noopener' })}>{x.where}</a></>)}</span>
                    {group.length === 1 && e.source === 'meepletracker' && <span class="offer-chip__mt" title="Via MeepleTracker, not our own check">MT</span>}
                    {group.length === 1 && e.condition && e.source !== 'meepletracker' && <span class="muted">· {e.condition}</span>}
                </span>
            </div>
            <Badge tone={KIND[e.kind].tone}>{group.length > 1 ? `${group.length} × ` : ''}{KIND[e.kind].label}</Badge>
            <span class="feed-event__price">
                {e.was !== null && <span class="price-was">{money(e.was)}</span>}
                {priced ? <a href={e.url} target="_blank" rel="noopener" title={isBggListing(e) ? 'Open the listing on BGG' : 'Open at the store'}><strong>{group.length > 1 ? 'from ' : ''}{money(e.price)}</strong> ↗</a> : <span class="muted">{e.source === 'buyer' ? 'wants it' : 'trade'}</span>}
            </span>
        </div>
    );
}

function RunCard({ run, data, since }: { run: FeedRun; data: SiteData; since: string }) {
    return (
        <section class="panel feed-run" aria-label={`${run.job}, ${time(run.at)}`}>
            <div class="feed-run__head">
                <div>
                    <strong>{run.job}</strong>
                    <span class="muted"> · {time(run.at)}</span>
                    {run.at > since && <Badge tone="blue">New</Badge>}
                </div>
                <span class="small muted">{summary(run.events)}</span>
            </div>
            <div class="feed-run__events">{groupEvents(run.events).map(g => <EventRow group={g} data={data} />)}</div>
        </section>
    );
}

export function Feed({ data, since, route }: { data: SiteData; since: string; route: Route }) {
    const feed = useFeed();
    const groups = getList(route.query, 'k');
    const kinds = new Set(GROUPS.filter(g => !groups.length || groups.includes(g.key)).flatMap(g => g.kinds));

    // Filtered runs: a run left with nothing to show joins the quiet stretch around it.
    const shown = useMemo(() => {
        const out: FeedEntry[] = [];
        for (const e of feed.entries) {
            const entry: FeedEntry = 'quiet' in e ? e : { ...e, events: e.events.filter(ev => kinds.has(ev.kind)) };
            const quiet = 'quiet' in entry ? entry : entry.events.length ? null : { quiet: 1, from: entry.at, to: entry.at };
            const last = out[out.length - 1];
            if (!quiet) out.push(entry);
            else if (last && 'quiet' in last) out[out.length - 1] = { quiet: last.quiet + quiet.quiet, from: quiet.from, to: last.to };
            else out.push({ ...quiet });
        }
        return out;
    }, [feed.entries, groups.join()]);
    // Play days within the loaded part of the feed (all of them once everything is loaded).
    const showPlays = !groups.length || groups.includes('plays');
    const timeline = useMemo(() => {
        if (!showPlays) return shown as Shown[];
        const oldest = feed.entries.length ? entryTime(feed.entries[feed.entries.length - 1]) : Infinity;
        const byDay = new Map<string, Play[]>();
        for (const p of data.plays) if (!feed.more || dayEnd(p.date) >= oldest) byDay.set(p.date, [...(byDay.get(p.date) ?? []), p]);
        const days = [...byDay].map(([day, plays]) => ({ day, plays })).sort((a, b) => b.day.localeCompare(a.day));
        return withPlays(shown, days);
    }, [shown, showPlays, feed.more, data]);
    const sinceTime = Date.parse(since);
    const lastVisitAt = timeline.findIndex(e => entryTime(e) <= sinceTime);
    const newRuns = shown.filter(e => !('quiet' in e) && e.at > since) as FeedRun[];

    const month = monthKey(new Date());
    const monthPlays = data.plays.filter(p => p.date.startsWith(month));
    const lastDate = data.plays[0]?.date;
    const lastNight = data.plays.filter(p => p.date === lastDate);

    const unplayed = useMemo(() => Object.values(data.games).filter(g => g.lists.includes('owned') && !g.expansion && g.plays === 0), [data]);
    const [pick, setPick] = useState(() => Math.floor(Math.random() * 1000));
    const next = unplayed.length ? unplayed[pick % unplayed.length] : null;

    return (
        <main class="page">
            <div class="page-head">
                <div class="page-head__title"><h1>Feed</h1></div>
                <span class="small muted">{newRuns.length ? `${summary(newRuns.flatMap(r => r.events))} since your last visit` : `Nothing new since your last visit (${shortDate(since)})`}</span>
            </div>

            <div class="columns">
                <div class="columns__main">
                    <section class="panel toolbar" aria-label="Filters">
                        <div class="filter">
                            <span class="filter__label">Show</span>
                            <div class="chips">
                                {GROUPS.map(g => (
                                    <Chip pressed={!groups.length || groups.includes(g.key)} onClick={() => {
                                        const current = groups.length ? groups : GROUPS.map(x => x.key);
                                        const next = toggleInList(current, g.key);
                                        setQuery(route, { k: next.split(',').filter(Boolean).length === GROUPS.length ? null : next || null });
                                    }}>{g.label}</Chip>
                                ))}
                            </div>
                        </div>
                        {feed.index && <span class="small muted" style="margin-left:auto">{feed.index.runs} runs since {shortDate(feed.index.since ?? '')} · built {ago(feed.index.generatedAt)}</span>}
                    </section>

                    {feed.error && <Empty>Could not load the feed: {feed.error}</Empty>}
                    <div class="feed">
                        {timeline.map((e, i) => (
                            <>
                                {i === lastVisitAt && i > 0 && <div class="feed-divider"><span>Your last visit · {shortDate(since)}</span></div>}
                                {'day' in e ? <PlayCard day={e} data={data} />
                                    : 'quiet' in e
                                    ? <div class="feed-quiet">{e.quiet ? `${e.quiet} run${e.quiet > 1 ? 's' : ''}, nothing changed` : 'Nothing changed'} · {shortDate(e.from) === shortDate(e.to) ? shortDate(e.to) : `${shortDate(e.from)} – ${shortDate(e.to)}`}</div>
                                    : <RunCard run={e} data={data} since={since} />}
                            </>
                        ))}
                    </div>
                    {feed.more && <button class="btn feed-more" disabled={feed.busy} onClick={feed.loadMore}>{feed.busy ? 'Loading…' : 'Load more'}</button>}
                    {feed.index && !feed.more && feed.entries.length > 0 && <p class="small muted" style="text-align:center">That's everything, back to {shortDate(feed.index.since ?? '')}.</p>}
                </div>

                <aside class="columns__side">
                <section class="panel" aria-labelledby="month">
                    <div class="panel__head"><h2 id="month">{new Date().toLocaleDateString(undefined, { month: 'long' })}</h2><a class="link small" href={href('plays')}>All plays</a></div>
                    <div class="panel__body" style="display:flex;flex-direction:column;gap:14px">
                        <div class="stats">
                            <div><div class="big-number">{monthPlays.reduce((s, p) => s + p.quantity, 0)}</div><div class="small muted">plays</div></div>
                            <div><div class="big-number">{new Set(monthPlays.map(p => p.gameId)).size}</div><div class="small muted">different games</div></div>
                        </div>
                        {lastDate && (
                            <div>
                                <p class="eyebrow">Last played · {shortDate(lastDate)}</p>
                                <div class="small">{lastNight.map((p, i) => <>{i > 0 && ' · '}<GameLink id={p.gameId}>{p.name}</GameLink></>)}</div>
                            </div>
                        )}
                    </div>
                </section>

                {next && (
                    <section class="panel" aria-labelledby="next" style="background:var(--ink);color:#fff;border-color:var(--ink)">
                        <div class="panel__body" style="display:flex;flex-direction:column;gap:14px">
                            <div>
                                <h2 id="next">Play next?</h2>
                                <div class="small" style="color:#C9CBD1">{unplayed.length} games on your shelf have never been played</div>
                            </div>
                            <GameLink id={next.id} class="row today-next" >
                                <Cover game={next} size="sm" />
                                <div class="row__main"><strong>{next.name}</strong><span class="small" style="color:#C9CBD1">{[metaLine(next), bestAtLabel(next)].filter(Boolean).join(' · ')}</span></div>
                            </GameLink>
                            <div style="display:flex;gap:8px">
                                <a class="btn" style="flex:1;color:var(--ink)" href={href('shelf', { plays: '0' })}>All unplayed</a>
                                <button class="btn" style="flex:1;background:transparent;color:#fff;border-color:#4A4D55" onClick={() => setPick(pick + 1)}>Pick another</button>
                            </div>
                        </div>
                    </section>
                )}

                <section class="panel" aria-labelledby="health">
                    <div class="panel__head"><h2 id="health">Data health</h2><span class="small muted">built {ago(data.generatedAt)}</span></div>
                    <div class="panel__body" style="display:flex;flex-direction:column;gap:8px;font-size:14px">
                        <div style="display:flex;justify-content:space-between;gap:12px">
                            <span>Sources</span>
                            <span style="color:var(--green);font-weight:600">{data.health.filter(h => h.ok).length} of {data.health.length} OK</span>
                        </div>
                        {data.health.filter(h => !h.ok).map(h => (
                            <div style="display:flex;justify-content:space-between;gap:12px"><span>{h.name}</span><span style="color:var(--red);font-weight:600;text-align:right">{h.note || 'failing'}</span></div>
                        ))}
                        {['BGG collection & plays', 'MeepleTracker', 'Tracked sellers', 'Traders in Canada'].map(name => {
                            const h = data.health.find(x => x.name === name);
                            return h && <div style="display:flex;justify-content:space-between;gap:12px"><span>{name}</span><span class="muted">{ago(h.checked)}</span></div>;
                        })}
                    </div>
                </section>
                </aside>
            </div>
        </main>
    );
}
