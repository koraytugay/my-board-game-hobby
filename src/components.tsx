// Small building blocks shared by the pages.
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Game, Offer } from './types.ts';
import { href, setQuery, getList, toggleInList, type Route } from './lib/router.ts';
import { PRICE_LABELS, TIME_BUCKETS, money, dropPercent, priceVerdict, SOURCE_LABELS, isBggListing, playerModes, type PlayerMode } from './lib/games.ts';

export function Cover({ game, size = 'md' }: { game: Pick<Game, 'cover' | 'image' | 'name'>; size?: 'xs' | 'sm' | 'md' | 'lg' }) {
    return (
        <div class={`cover cover--${size}`}>
            {game.cover
                ? <img src={game.cover} alt="" loading="lazy" onError={e => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (game.image && img.src !== game.image) img.src = game.image;
                }} />
                : <span class="cover__none">{game.name.slice(0, 1)}</span>}
        </div>
    );
}

export type Tone = 'neutral' | 'green' | 'red' | 'orange' | 'blue' | 'purple' | 'dark' | 'outline';

export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ComponentChildren; title?: string }) {
    return <span class={`badge badge--${tone}`} title={title}>{children}</span>;
}

/** "Good price" or "High price" next to an offer, against what BGG sellers ask for the game. */
export function PriceBadge({ offer, game }: { offer: Pick<Offer, 'price' | 'country' | 'condition'>; game: Game | undefined }) {
    const verdict = priceVerdict(offer, game);
    if (!verdict) return null;
    const { typical, listings } = game!.asking!;
    return <Badge tone={verdict === 'good' ? 'green' : 'red'} title={`BGG sellers usually ask about $${typical} (${listings} listings in the last 2 years, worldwide, without shipping)`}>{PRICE_LABELS[verdict]}</Badge>;
}

export function Chip({ pressed, onClick, children, title }: { pressed?: boolean; onClick: () => void; children: ComponentChildren; title?: string }) {
    return <button type="button" class="chip" aria-pressed={pressed} onClick={onClick} title={title}>{children}</button>;
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
    label: string; value: T; options: [T, ComponentChildren][]; onChange: (v: T) => void;
}) {
    return (
        <div class="segmented" role="radiogroup" aria-label={label}>
            {options.map(([v, text]) => (
                <button type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{text}</button>
            ))}
        </div>
    );
}

export function Tabs({ tabs, current }: { tabs: { key: string; label: string; count?: number; to: string }[]; current: string }) {
    return (
        <nav class="tabs" aria-label="Lists">
            {tabs.map(t => (
                <a href={t.to} aria-current={t.key === current ? 'page' : undefined}>
                    {t.label}{t.count !== undefined && <span class="tabs__count">{t.count}</span>}
                </a>
            ))}
        </nav>
    );
}

/** Players 1 2 3 4 and what the count means. Query keys: p, pm (comma list; Best and Recommended combine). */
export function PlayerFilter({ route, modes = true }: { route: Route; modes?: boolean }) {
    const p = route.query.get('p');
    const picked = playerModes(route.query);
    const toggle = (mode: PlayerMode) => setQuery(route, { pm: toggleInList(picked, mode) });
    return (
        <div class="filter">
            <span class="filter__label">Players</span>
            <div class="chips">
                {['1', '2', '3', '4'].map(n => (
                    <Chip pressed={p === n} onClick={() => setQuery(route, { p: p === n ? null : n })}>{n}</Chip>
                ))}
            </div>
            {modes && (
                <div class="segmented" role="group" aria-label="Player count means">
                    <button type="button" aria-pressed={!picked.length} onClick={() => setQuery(route, { pm: null })} title="Games that support this many players">Plays</button>
                    <button type="button" aria-pressed={picked.includes('best')} onClick={() => toggle('best')} title="BGG voters say this count is best">Best</button>
                    <button type="button" aria-pressed={picked.includes('recommended')} onClick={() => toggle('recommended')} title="Recommended at this count, but not best. Pick Best too for both.">Recommended</button>
                    <button type="button" aria-pressed={picked.includes('exactly')} onClick={() => toggle('exactly')} title="Only for exactly this many players">Exactly</button>
                </div>
            )}
        </div>
    );
}

/** Query key: t (comma list of TIME_BUCKETS keys). */
export function TimeFilter({ route }: { route: Route }) {
    const t = getList(route.query, 't');
    return (
        <div class="filter">
            <span class="filter__label">Time</span>
            <div class="chips">
                {TIME_BUCKETS.map(b => (
                    <Chip pressed={t.includes(b.key)} onClick={() => setQuery(route, { t: toggleInList(t, b.key) })}>{b.label}</Chip>
                ))}
            </div>
        </div>
    );
}

export function Search({ route, placeholder }: { route: Route; placeholder: string }) {
    return (
        <label class="search">
            <span class="sr-only">{placeholder}</span>
            <input type="search" placeholder={placeholder} value={route.query.get('q') ?? ''}
                onInput={e => setQuery(route, { q: (e.currentTarget as HTMLInputElement).value })} />
        </label>
    );
}

export function Toggle({ route, name, children, title }: { route: Route; name: string; children: ComponentChildren; title?: string }) {
    const on = route.query.get(name) === '1';
    return <Chip pressed={on} title={title} onClick={() => setQuery(route, { [name]: on ? null : '1' })}>{children}</Chip>;
}

/** Country as a short code; flags are emoji and render inconsistently. */
const COUNTRY_NAMES: Record<string, string> = { CA: 'Canada', US: 'United States', GB: 'United Kingdom', FR: 'France', ES: 'Spain', DE: 'Germany', BE: 'Belgium', IT: 'Italy', GR: 'Greece', SE: 'Sweden' };

/** The country's flag (an emoji built from its two letters), with its name on hover. */
export function Country({ code }: { code: string }) {
    if (!/^[A-Z]{2}$/.test(code)) return null;
    const flag = String.fromCodePoint(...[...code].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
    const name = COUNTRY_NAMES[code] ?? code;
    return <span class="country" title={name} role="img" aria-label={name}>{flag}</span>;
}

/** A small mark on offers another site found. */
export function Via({ source }: { source: string }) {
    if (source === 'meepletracker') return <span class="offer-chip__mt" title="Via MeepleTracker, not our own check">MT</span>;
    if (source === 'boardgameprices') return <span class="offer-chip__mt" title="Via BoardGamePrices, which doesn't name the store">BGP</span>;
    return null;
}

export function OfferChip({ offer }: { offer: Offer }) {
    const drop = dropPercent(offer);
    const label = isBggListing(offer) ? `${offer.where} · used` : offer.where;
    return (
        <a class={`offer-chip offer-chip--${offer.source}${isBggListing(offer) ? ' is-bgg' : ''}`} href={offer.url} target="_blank" rel="noopener"
            title={`${SOURCE_LABELS[offer.source]}: ${offer.where}${offer.condition ? ` (${offer.condition})` : ''}${offer.original ? ` · ${offer.original}` : ''}`}
            onClick={e => e.stopPropagation()}>
            <Country code={offer.country} />
            <span class="offer-chip__where">{label}</span>
            <Via source={offer.source} />
            <strong>{offer.price === null ? 'trade' : money(offer.price)}</strong>
            {drop && <span class="offer-chip__drop">−{drop}%</span>}
        </a>
    );
}

export function GameLink({ id, children, class: cls, title }: { id: string; children: ComponentChildren; class?: string; title?: string }) {
    return <a class={cls} href={href(`game/${id}`)} title={title}>{children}</a>;
}

export function Empty({ children }: { children: ComponentChildren }) {
    return <div class="empty">{children}</div>;
}

/** The line under a toolbar: "<strong>N things</strong> · what they are", with optional actions on the right. */
export function ResultLine({ lead, note, children }: { lead: string; note?: string; children?: ComponentChildren }) {
    return (
        <div class="result-line">
            <span><strong>{lead}</strong>{note ? ` · ${note}` : ''}</span>
            {children && <span class="result-line__aside">{children}</span>}
        </div>
    );
}

export function plural(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// Must match .gallery--captions in styles.css: grid-auto-rows and the space below each card.
const MASONRY_ROW = 4;
const MASONRY_GAP = 18;

/**
 * One cover in a gallery: the whole, untrimmed cover in a frame that takes the image's own shape, so
 * every row is one height and fills the width edge to edge (as on the old collection page).
 * Anything passed as children goes under the cover, inside the frame.
 */
export function GalleryItem({ cover, to, external, title, children }: {
    cover: Pick<Game, 'cover' | 'image' | 'name'>; to: string; external?: boolean; title?: string; children?: ComponentChildren;
}) {
    const ref = useRef<HTMLDivElement>(null);
    // A card with details takes as many of the grid's 4 px rows as it is tall (plus the gap), so each
    // card sits right under the one above it instead of below the tallest card of the row.
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el || !children) return;
        const fit = () => { el.style.gridRowEnd = `span ${Math.ceil((el.getBoundingClientRect().height + MASONRY_GAP) / MASONRY_ROW)}`; };
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(el);
        return () => observer.disconnect();
    }, [!!children]);
    return (
        <div ref={ref} class={`gallery__item${children ? ' gallery__item--caption' : ''}`}>
            <a class="gallery__cover" href={to} title={title ?? cover.name} {...(external ? { target: '_blank', rel: 'noopener' } : {})}>
                <img src={cover.cover || cover.image} alt={cover.name} loading="lazy"
                    onLoad={e => {
                        const img = e.currentTarget as HTMLImageElement;
                        img.closest<HTMLElement>('.gallery__item')?.style.setProperty('--ratio', String(img.naturalWidth / img.naturalHeight));
                    }}
                    onError={e => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (cover.image && img.src !== cover.image) img.src = cover.image;
                    }} />
            </a>
            {children && <div class="gallery__caption">{children}</div>}
        </div>
    );
}
