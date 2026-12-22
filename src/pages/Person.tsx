import { useState } from 'preact/hooks';
import type { BuyerGame, Game, People, Person, PersonGame, SiteData } from '../types.ts';
import { useJson } from '../lib/useJson.ts';
import { Badge, Empty, GalleryItem } from '../components.tsx';
import { href } from '../lib/router.ts';
import { ago } from '../lib/games.ts';
import { fromOffers } from '../lib/people.ts';

/** Your lists that mean "I'd take this": what they trade or sell that's worth asking about. */
const MY_WANTS = ['wantToBuy', 'wantInTrade', 'likeToHave', 'thinkingAbout'] as const;
const WANT_LABEL: Record<(typeof MY_WANTS)[number], string> = {
    wantToBuy: 'You: Want to Buy', wantInTrade: 'You: Want in Trade', likeToHave: 'You: Like to Have', thinkingAbout: 'You: Thinking About',
};

/** A BGG user: what of yours they want, what of theirs you want, then all their lists. Buyers have their
 *  profile and lists (people.json); for other traders and sellers it's what their offers say. */
export function PersonPage({ data, name }: { data: SiteData; name: string }) {
    const { data: people, error } = useJson<People>('data/people.json');
    const person: Person | undefined = people?.[name];
    // Your listings this person wants, from the Buyers tab (known even before their lists are read).
    const yourListings = (data.buyers ?? []).flatMap(b => {
        const p = b.buyers.find(x => x.username === name);
        return p ? [{ listing: b, lists: p.lists, comment: p.comment }] : [];
    // Most expensive first: the cards, the message and the subject lead with the games worth the most.
    }).sort((a, b) => b.listing.price - a.listing.price || a.listing.name.localeCompare(b.listing.name));
    // Without the file the page still shows what the Buyers tab and the offers know.
    if (!people && !error) return <main class="page"><div class="loading">Loading…</div></main>;
    const offered = fromOffers(data.offers, data.games, name);
    const city = person?.city || data.buyers.flatMap(b => b.buyers).find(p => p.username === name)?.city || offered.city || 'Canada';
    const mine = (id: string): Game | undefined => data.games[id];
    const listed = new Set(yourListings.map(y => y.listing.gameId));

    const wants = person?.wants ?? null;
    // Read from BGG when we have it; else only what's on the site, which is what matters to me.
    const forTrade = person?.forTrade ?? (offered.forTrade.length ? offered.forTrade : null);
    const listings = person?.listings ?? offered.listings;
    // Games you own (not already listed) that they want: something else to offer them.
    const ownedTheyWant = (wants ?? []).filter(w => !listed.has(w.gameId) && mine(w.gameId)?.lists.includes('owned'));
    // What they have that's on your lists.
    const wantedFrom = (g: PersonGame) => MY_WANTS.find(l => mine(g.gameId)?.lists.includes(l));
    const theirsYouWant = [
        ...listings.filter(wantedFrom).map(g => ({ g, how: 'sale' as const })),
        ...(forTrade ?? []).filter(wantedFrom).filter(g => !listings.some(l => l.gameId === g.gameId)).map(g => ({ g, how: 'trade' as const })),
    ];

    const user = encodeURIComponent(name);
    return (
        <main class="page">
            <a class="link small" href="#" onClick={e => { e.preventDefault(); history.length > 1 ? history.back() : (location.hash = href('market/buyers')); }}>← Back</a>
            <div class="person-head">
                <div>
                    <h1>{name}</h1>
                    <p class="muted" style="margin:6px 0 0">
                        {[city, person?.since ? `on BGG since ${new Date(person.since).getFullYear()}` : ''].filter(Boolean).join(' · ')}
                    </p>
                </div>
                <div class="chips">
                    <CraftMessage name={name} subject={subjectLine(yourListings, ownedTheyWant, theirsYouWant.map(t => t.g))} text={draft(name, city, yourListings, ownedTheyWant, theirsYouWant.map(t => t.g))} />
                    <a class="btn btn--dark" href={`https://boardgamegeek.com/geekmail/compose?touser=${user}`} target="_blank" rel="noopener">Send GeekMail</a>
                    <a class="btn" href={`https://boardgamegeek.com/user/${user}`} target="_blank" rel="noopener">Profile on BGG</a>
                    <a class="btn" href={`https://boardgamegeek.com/collection/user/${user}`} target="_blank" rel="noopener">Collection on BGG</a>
                </div>
            </div>

            <div class="person-facts">
                <Fact label="Wants of your listings" value={yourListings.length} />
                <Fact label="Wants of your other games" value={wants ? ownedTheyWant.length : '—'} />
                <Fact label="Has that you want" value={wants || forTrade || listings.length ? theirsYouWant.length : '—'} />
                <Fact label="For sale" value={person || listings.length ? listings.length : '—'} />
                <Fact label="For trade" value={forTrade ? forTrade.length : '—'} />
                <Fact label="Wants" value={wants ? wants.length : '—'} />
            </div>

            {yourListings.length > 0 && (
                <Section title="Wants from your listings" note="your BGG Marketplace listings on their lists">
                    <div class="gallery gallery--captions">
                        {yourListings.map(({ listing, lists, comment }) => (
                            <GalleryItem cover={listing} to={mine(listing.gameId) ? href(`game/${listing.gameId}`) : listing.url} external={!mine(listing.gameId)}>
                                <div class="card__name">{listing.name}</div>
                                <ListsBadge lists={lists} />
                                <a class="buyer-listing" href={listing.url} target="_blank" rel="noopener">Your listing: <strong>{listing.symbol}{listing.price.toFixed(2)}</strong> <span class="muted">{listing.condition}</span></a>
                                {comment && <div class="person-comment">“{comment}”</div>}
                            </GalleryItem>
                        ))}
                    </div>
                </Section>
            )}

            {wants && ownedTheyWant.length > 0 && (
                <Section title="Also wants games you own" note="not listed for sale: something else you could offer">
                    <Games games={ownedTheyWant} data={data} />
                </Section>
            )}

            {theirsYouWant.length > 0 && (
                <Section title="Has games on your lists" note="for a trade, or to buy from them">
                    <div class="gallery gallery--captions">
                        {theirsYouWant.map(({ g, how }) => (
                            <GameCard g={g} data={data}>
                                <Badge tone="blue">{WANT_LABEL[wantedFrom(g)!]}</Badge>
                                {how === 'sale'
                                    ? <a class="buyer-listing" href={g.url} target="_blank" rel="noopener">For sale: <strong>{g.symbol}{g.price?.toFixed(2)}</strong> <span class="muted">{g.condition}</span></a>
                                    : <div class="small muted">For trade{g.condition ? `: ${g.condition}` : ''}</div>}
                            </GameCard>
                        ))}
                    </div>
                </Section>
            )}

            {!wants && (
                <div class="note">
                    {yourListings.length
                        ? "Their Want to Buy, Want in Trade and For Trade lists haven't been read yet: BGG shows them only with your login, so they fill in after the next daily run on GitHub."
                        : "Only the games the site already tracks are shown here. Full lists are read for buyers of your listings."}
                </div>
            )}

            {listings.length > 0 && (
                <Section title={`For sale · ${listings.length}`} note="their BGG Marketplace listings">
                    <div class="gallery gallery--captions">
                        {listings.map(g => (
                            <GameCard g={g} data={data}>
                                <a class="buyer-listing" href={g.url} target="_blank" rel="noopener"><strong>{g.symbol}{g.price?.toFixed(2)}</strong> <span class="muted">{g.condition}</span></a>
                            </GameCard>
                        ))}
                    </div>
                </Section>
            )}
            {/* Without their own list, the games on yours are already shown above. */}
            {forTrade && forTrade.length > 0 && (person?.forTrade || !forTrade.every(wantedFrom)) && (
                <Section title={`For trade · ${forTrade.length}`} note={person?.forTrade ? (person.listsChecked ? `read ${ago(person.listsChecked)}` : '') : 'games the site tracks'}>
                    <Games games={forTrade} data={data} />
                </Section>
            )}
            {wants && wants.length > 0 && (
                <Section title={`Wants · ${wants.length}`} note="their Want to Buy and Want in Trade lists">
                    <Games games={[...wants].sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9) || a.name.localeCompare(b.name))} data={data} />
                </Section>
            )}
        </main>
    );
}

function Fact({ label, value }: { label: string; value: number | string }) {
    return <div class="fact"><div class="fact__label">{label}</div><div class="fact__value">{value}</div></div>;
}

function Section({ title, note, children }: { title: string; note?: string; children: preact.ComponentChildren }) {
    return (
        <section class="person-section">
            <div class="person-section__head"><h2>{title}</h2>{note && <span class="small muted">{note}</span>}</div>
            {children}
        </section>
    );
}

function ListsBadge({ lists }: { lists: ('buy' | 'trade')[] }) {
    return (
        <div class="badges">
            {lists.includes('buy') && <Badge tone="green">Want to Buy</Badge>}
            {lists.includes('trade') && <Badge>Want in Trade</Badge>}
        </div>
    );
}

/** A game of theirs: opens our page when the game is in your data, else BGG's. */
function GameCard({ g, data, children }: { g: PersonGame; data: SiteData; children?: preact.ComponentChildren }) {
    const known = data.games[g.gameId];
    const cover = { name: g.name, cover: known?.cover || g.image, image: g.image || known?.image || '' };
    return (
        <GalleryItem cover={cover} to={known ? href(`game/${g.gameId}`) : `https://boardgamegeek.com/boardgame/${g.gameId}`} external={!known}>
            <div class="card__name">{g.name}</div>
            {children}
        </GalleryItem>
    );
}

function Games({ games, data }: { games: PersonGame[]; data: SiteData }) {
    return (
        <div class="gallery gallery--captions">
            {games.map(g => (
                <GameCard g={g} data={data}>
                    {g.lists && <ListsBadge lists={g.lists} />}
                    {g.condition && <div class="small muted">{g.condition}</div>}
                    {g.comment && <div class="person-comment">“{g.comment}”</div>}
                </GameCard>
            ))}
        </div>
    );
}

/** The first message to someone: your listings they want (with prices), other games of yours they
 *  want, and theirs you'd take. Plain text for GeekMail. */
function draft(name: string, city: string, listings: { listing: BuyerGame; lists: ('buy' | 'trade')[] }[], owned: PersonGame[], theirs: PersonGame[]): string {
    const names = (gs: { name: string }[]) => gs.length <= 1 ? gs.map(g => g.name).join('')
        : `${gs.slice(0, -1).map(g => g.name).join(', ')} and ${gs[gs.length - 1].name}`;
    const lines = [`Hi ${name},`, ''];
    if (listings.length) {
        lines.push(listings.length === 1
            ? `I noticed ${listings[0].listing.name} is on your ${listings[0].lists.includes('buy') ? 'Want to Buy' : 'Want in Trade'} list on BGG. I have a copy and I'm selling it:`
            : `I noticed a few games on your BGG Want to Buy / Want in Trade lists that I have, and I'm selling them:`);
        for (const { listing: l } of listings) lines.push(`- ${l.name} (${l.condition}): ${l.symbol}${l.price.toFixed(2)}`);
        lines.push('');
    }
    if (owned.length) {
        lines.push(`${listings.length ? 'I also have' : 'I noticed you want'} ${names(owned)}${listings.length ? ', which you want too,' : ', which I have, and I'} would consider letting ${owned.length === 1 ? 'it' : 'them'} go.`, '');
    }
    if (theirs.length && !listings.length && !owned.length) {
        lines.push(`I noticed you have ${names(theirs.slice(0, 5))}, and I'm interested.`, '');
    } else if (theirs.length) {
        lines.push(`I'd also be happy to trade instead: I'm interested in ${names(theirs.slice(0, 5))} from your collection.`, '');
    } else if (listings.some(l => l.lists.includes('trade'))) {
        lines.push(`If you'd rather trade, let me know what you have.`, '');
    }
    lines.push(/ontario/i.test(city)
        ? `I'm in Toronto, so pickup or a meetup is easy. Let me know if you're interested!`
        : `I'm in Toronto; I can ship, or we can sort something out if you're ever nearby. Let me know if you're interested!`, '', 'Thanks!');
    return lines.join('\n');
}

/** The subject: the game names first, so they recognise it from their list. No prices. */
function subjectLine(listings: { listing: BuyerGame; lists: ('buy' | 'trade')[] }[], owned: PersonGame[], theirs: PersonGame[]): string {
    const games = [...listings.map(l => l.listing.name), ...owned.map(g => g.name)];
    if (games.length === 0) return theirs.length ? `Interested in your ${theirs[0].name}` : 'Board games';
    if (games.length === 1) {
        const lists = listings[0]?.lists ?? [];
        if (lists.length === 1 && lists[0] === 'trade' && theirs.length) return `Trade? My ${games[0]} for your ${theirs[0].name}`;
        return `${games[0]} (from your ${lists.includes('buy') ? 'Want to Buy' : lists.includes('trade') ? 'Want in Trade' : 'want'} list)`;
    }
    if (games.length === 2) return `${games[0]} and ${games[1]} from your wishlist`;
    return `${games[0]}, ${games[1]} + ${games.length - 2} more from your wishlist`;
}

/** Copies the draft to the clipboard and shows it, editable, so it can be tweaked and copied again. */
function CraftMessage({ name, subject, text }: { name: string; subject: string; text: string }) {
    const [shown, setShown] = useState<{ subject: string; text: string } | null>(null);
    const [copied, setCopied] = useState<'' | 'subject' | 'text'>('');
    const copy = async (value: string, what: 'subject' | 'text') => {
        try { await navigator.clipboard.writeText(value); setCopied(what); setTimeout(() => setCopied(''), 2000); }
        catch { setCopied(''); }
    };
    const draftNow = shown ?? { subject, text };
    return (
        <>
            <button class="btn" type="button" onClick={() => { setShown(draftNow); copy(draftNow.text, 'text'); }}>
                {copied === 'text' ? 'Copied ✓' : 'Craft message'}
            </button>
            {shown !== null && (
                <div class="craft">
                    <div class="craft__head">
                        <span class="small muted">The message is on your clipboard. Edit here and copy again; GeekMail to {name} has its own Subject field.</span>
                        <button class="btn btn--sm" type="button" onClick={() => setShown(null)}>Close</button>
                    </div>
                    <label class="craft__label" for="craft-subject">Subject</label>
                    <div class="craft__row">
                        <input id="craft-subject" type="text" value={shown.subject} onInput={e => setShown({ ...shown, subject: (e.currentTarget as HTMLInputElement).value })} />
                        <button class="btn btn--sm" type="button" onClick={() => copy(shown.subject, 'subject')}>{copied === 'subject' ? 'Copied ✓' : 'Copy subject'}</button>
                    </div>
                    <label class="craft__label" for="craft-text">Message</label>
                    <textarea id="craft-text" rows={Math.min(16, shown.text.split('\n').length + 1)} value={shown.text} onInput={e => setShown({ ...shown, text: (e.currentTarget as HTMLTextAreaElement).value })} />
                    <div class="chips">
                        <button class="btn btn--sm" type="button" onClick={() => copy(shown.text, 'text')}>{copied === 'text' ? 'Copied ✓' : 'Copy message'}</button>
                        <button class="btn btn--sm" type="button" onClick={() => setShown({ subject, text })}>Start over</button>
                    </div>
                </div>
            )}
        </>
    );
}
