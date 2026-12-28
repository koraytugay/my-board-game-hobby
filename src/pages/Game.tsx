import type { BuyerGame, Offer, SiteData } from '../types.ts';
import { Badge, Country, Cover, Empty, PriceBadge } from '../components.tsx';
import { href } from '../lib/router.ts';
import { personHref, wantingMyListings } from '../lib/people.ts';
import { LIST_LABELS, countLabel, dropPercent, isBggListing, isNew, money, playersLabel, shortDate, sortOffers, ago } from '../lib/games.ts';

const GROUPS: { title: string; note: string; test: (o: Offer) => boolean }[] = [
    { title: 'Stores we check', note: 'Our own checkers', test: o => o.source === 'store' },
    { title: 'More stores', note: 'From MeepleTracker; not checked by us', test: o => o.source === 'meepletracker' },
    { title: 'Other stores', note: 'From BoardGamePrices, unnamed', test: o => o.source === 'boardgameprices' },
    { title: 'Used on BGG Market', note: 'Sellers in Canada', test: o => o.source === 'seller' || o.source === 'bggMarket' },
];

export function GamePage({ data, id }: { data: SiteData; id: string }) {
    const game = data.games[id];
    if (!game) return <main class="page"><Empty>Game {id} is not in your data. <a class="link" href={href('shelf')}>Back to the shelf</a></Empty></main>;

    const offers = sortOffers(data.offers.filter(o => o.gameId === id));
    const traders = offers.filter(o => o.source === 'trader');
    const wanting = wantingMyListings(data.buyers);
    const forSale = data.buyers.find(b => b.gameId === id);
    const plays = data.plays.filter(p => p.gameId === id);
    // One chip per day: several logged plays on the same day are added up.
    const playDays = [...plays.reduce((m, p) => m.set(p.date.slice(0, 10), (m.get(p.date.slice(0, 10)) ?? 0) + p.quantity), new Map<string, number>())];
    const lists = game.lists.filter(l => l !== 'dontBuy' || game.lists.length === 1);

    const facts: [string, string][] = [
        ['Players', playersLabel(game) || '—'],
        ['Best at', game.bestAt.map(countLabel).join(', ') || '—'],
        ['Recommended', game.recommendedAt.map(countLabel).join(', ') || '—'],
        ['Time', game.time ? `${game.time} min` : '—'],
        ['My rating', game.myRating?.toString() ?? '—'],
        ['BGG rating', game.bggRating ? game.bggRating.toFixed(1) : '—'],
        ['BGG rank', game.bggRank ? `#${game.bggRank}` : '—'],
        ['Plays', `${game.plays}`],
    ];

    return (
        <main class="page">
            <a class="link small" href="#" onClick={e => { e.preventDefault(); history.length > 1 ? history.back() : (location.hash = href('shelf')); }}>← Back</a>
            <div class="game-hero">
                <div class="game-hero__cover"><Cover game={game} size="lg" /></div>
                <div class="game-hero__info">
                    <div>
                        <div class="badges" style="margin-bottom:10px">
                            {lists.map(l => <Badge tone={l === 'owned' ? 'dark' : 'neutral'}>{LIST_LABELS[l]}</Badge>)}
                            {game.expansion && <Badge tone="outline">Expansion</Badge>}
                        </div>
                        <h1>{game.name}</h1>
                        <p class="muted" style="margin:6px 0 0">
                            {[game.year, game.designers.join(', ')].filter(Boolean).join(' · ')}
                        </p>
                    </div>
                    <div class="facts">
                        {facts.map(([label, value]) => <div class="fact"><div class="fact__label">{label}</div><div class="fact__value">{value}</div></div>)}
                    </div>
                    {(game.comment || game.wishlistComment) && <div class="note">{game.comment || game.wishlistComment}</div>}
                    <div class="chips">
                        <a class="btn" href={`https://boardgamegeek.com/boardgame/${game.id}`} target="_blank" rel="noopener">Open on BGG</a>
                        <a class="btn" href={`https://meepletracker.com/ca/search?q=${encodeURIComponent(game.name)}`} target="_blank" rel="noopener">Search MeepleTracker</a>
                        <a class="btn" href={`https://www.boardgameoracle.com/en-CA/boardgame/search?q=${encodeURIComponent(game.name)}`} target="_blank" rel="noopener">Search Board Game Oracle</a>
                        {game.lastPlayed && <span class="small muted">Last played {shortDate(game.lastPlayed)}</span>}
                    </div>
                </div>
            </div>

            {forSale && <Wanted listing={forSale} />}

            {(offers.length > 0 || !game.lists.includes('owned')) && (
                <section class="panel" aria-labelledby="where">
                    <div class="panel__head"><h2 id="where">Where to get it</h2><span class="small muted">{game.asking && `BGG sellers ask about $${game.asking.typical} (${game.asking.listings} listings) · `}CAD, without shipping</span></div>
                    {offers.length === 0 && <Empty>No store, seller or trader has it right now.</Empty>}
                    {GROUPS.map(group => {
                        const list = offers.filter(group.test);
                        if (!list.length) return null;
                        return (
                            <div class="table-wrap">
                                <table class="t">
                                    <thead><tr>
                                        <th scope="col" style="width:46%">{group.title} <span style="font-weight:400">· {group.note}</span></th>
                                        <th scope="col" style="width:18%">Condition</th>
                                        <th scope="col" style="width:18%">Seen</th>
                                        <th scope="col" class="num" style="width:18%">Price</th>
                                    </tr></thead>
                                    <tbody>
                                        {list.map(o => (
                                            <tr class={isBggListing(o) ? 'is-bgg' : undefined}>
                                                <th scope="row" style="text-align:left;font-weight:600">
                                                    <a {...(personHref(o) ? { href: personHref(o)! } : { href: o.url, target: '_blank', rel: 'noopener' })} style="display:inline-flex;gap:8px;align-items:center">
                                                        {!isBggListing(o) && <Country code={o.country} />}{o.where}{o.city && <span class="small muted" style="font-weight:400">{o.city}</span>}
                                                    </a>
                                                </th>
                                                <td>{o.condition || (isNew(o) ? 'New' : '')}</td>
                                                <td class="muted">{o.firstSeen && o.source !== 'store' ? `listed ${shortDate(o.firstSeen)}` : `checked ${ago(o.checked)}`}</td>
                                                <td class="num">
                                                    <a href={o.url} target="_blank" rel="noopener" title={isBggListing(o) ? 'Open the listing on BGG' : 'Open at the store'}><strong>{money(o.price)}</strong> ↗</a>
                                                    <div><PriceBadge offer={o} game={game} /></div>
                                                    {dropPercent(o) && <div class="price-was">{money(o.previousPrice)}</div>}
                                                    {o.shipping != null && <div class="small muted">+ {money(o.shipping)} shipping</div>}
                                                    {o.original && !o.original.includes(o.price!.toFixed(2)) && <div class="small muted">{o.original}</div>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        );
                    })}
                    {traders.length > 0 && (
                        <div class="panel__body" style="border-top:1px solid var(--line)">
                            <p class="eyebrow">For trade in Canada · {traders.length}{traders.some(o => wanting.has(o.where)) && ' · green: wants a game you have for sale'}</p>
                            <div class="offers">
                                {traders.map(o => (
                                    <a class={`offer-chip${wanting.has(o.where) ? ' is-wanting' : ''}`} href={personHref(o)!}
                                        title={wanting.has(o.where) ? `Wants from your listings: ${wanting.get(o.where)!.join(', ')}` : undefined}>
                                        <strong>{o.where}</strong><span class="muted">{o.city || 'Canada'}</span>
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            )}

            {plays.length > 0 && (
                <section class="panel" aria-labelledby="log">
                    <div class="panel__head"><h2 id="log">Plays</h2><span class="small muted">{game.plays} in all · dates logged since {longDate(data.plays[data.plays.length - 1].date)}</span></div>
                    <div class="panel__body offers">
                        {playDays.map(([date, n]) => (
                            <a class="offer-chip" href={href(`plays/${date.slice(0, 7)}`)}>
                                {longDate(date)}
                                {n > 1 && <strong>×{n}</strong>}
                            </a>
                        ))}
                    </div>
                </section>
            )}
        </main>
    );
}

/** For a game I'm selling: the people in Canada who are looking for it. */
function Wanted({ listing }: { listing: BuyerGame }) {
    return (
        <section class="panel" aria-labelledby="wanted">
            <div class="panel__head">
                <h2 id="wanted">Who wants it · {listing.buyers.length}</h2>
                <a class="small link" href={listing.url} target="_blank" rel="noopener">Your listing: {listing.symbol}{listing.price.toFixed(2)} ↗</a>
            </div>
            {listing.buyers.length === 0
                ? <Empty>No one in Canada has it on Want to Buy or Want in Trade yet.</Empty>
                : <div class="panel__body offers">
                    {listing.buyers.map(p => (
                        <a class="offer-chip" href={href(`user/${encodeURIComponent(p.username)}`)} title={p.comment || undefined}>
                            <Badge tone={p.lists.includes('buy') ? 'green' : 'neutral'}>{p.lists.includes('buy') ? 'Buy' : 'Trade'}</Badge>
                            <strong>{p.username}</strong><span class="muted">{p.city || 'Canada'}</span>
                        </a>
                    ))}
                </div>}
            {!listing.complete && <div class="panel__body small muted">Only part of BGG's list could be read, so more people may want it.</div>}
        </section>
    );
}

function longDate(iso: string): string {
    return new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
