import type { Game, SiteData } from '../types.ts';
import { GameLink, ResultLine, plural } from '../components.tsx';
import { TIERS, tierOf } from '../lib/history.ts';

/** My owned games by my rating: S = 10, A = 9, B = 8, C = 7, D = 5–6, E = 3–4, F = 1–2. */
export function Tiers({ data }: { data: SiteData }) {
    const rated = Object.values(data.games).filter(g => g.lists.includes('owned') && tierOf(g.myRating));
    const byTier = new Map<string, Game[]>();
    for (const g of rated) byTier.set(tierOf(g.myRating)!, [...(byTier.get(tierOf(g.myRating)!) ?? []), g]);
    const unrated = Object.values(data.games).filter(g => g.lists.includes('owned') && !g.expansion && !tierOf(g.myRating)).length;

    return (
        <main class="page">
            <div class="page-head">
                <div class="page-head__title"><h1>Tier List</h1></div>
            </div>
            <ResultLine lead={plural(rated.length, 'owned game')} note={`by my BGG rating: S is 10, A 9, B 8, C 7, D 5–6, E 3–4, F 1–2${unrated ? ` · ${unrated} not rated yet` : ''}`} />
            <section class="panel tiers" aria-label="Tier list">
                {TIERS.map(t => {
                    const games = (byTier.get(t.key) ?? []).sort((a, b) => a.name.localeCompare(b.name));
                    return (
                        <div class="tier">
                            <div class={`tier__label tier__label--${t.key.toLowerCase()}`}>
                                <span>{t.key}</span>
                                <span class="tier__count">{games.length}</span>
                            </div>
                            <div class="tier__games">
                                {games.length === 0 && <span class="small muted">No games in this tier.</span>}
                                {games.map(g => (
                                    <GameLink id={g.id} class="tier__cover">
                                        <img src={g.cover || g.image} alt={g.name} title={`${g.name} · my rating ${g.myRating}`} loading="lazy"
                                            onError={e => { const img = e.currentTarget as HTMLImageElement; if (g.image && img.src !== g.image) img.src = g.image; }} />
                                    </GameLink>
                                ))}
                            </div>
                        </div>
                    );
                })}
            </section>
        </main>
    );
}
