import { useMemo } from 'preact/hooks';
import type { SiteData } from '../types.ts';
import { Cover, Empty, GameLink } from '../components.tsx';
import { playHistory } from '../lib/history.ts';

function niceDate(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Every game I played, in the most recent period it was played: when did I last play what. */
export function History({ data }: { data: SiteData }) {
    const today = new Date();
    const history = useMemo(() => playHistory(data.plays, today), [data]);
    const sections = [
        { key: 'month', title: 'This month', items: history.month },
        ...(history.year.length ? [{ key: 'year', title: `Earlier in ${today.getFullYear()}`, items: history.year }] : []),
        ...history.past.map(({ year, items }) => ({ key: String(year), title: String(year), items })),
    ];
    return (
        <>
            {sections.map(({ key, title, items }) => (
                <section key={key} class="panel" aria-labelledby={`h-${key}`} style="margin-bottom:24px">
                    <div class="panel__head">
                        <h2 id={`h-${key}`}>{title}</h2>
                        <span class="small muted">{items.length} game{items.length === 1 ? '' : 's'}</span>
                    </div>
                    {items.length === 0 && <Empty>No plays in this period.</Empty>}
                    <div class="thumbs">
                        {items.map(item => {
                            const game = data.games[item.gameId];
                            return (
                                <GameLink id={item.gameId} class="thumb">
                                    <span title={`${item.name}: last played ${niceDate(item.lastDate)}`}>
                                        <Cover game={game ?? { cover: '', image: '', name: item.name }} size="sm" />
                                    </span>
                                    <span class="thumb__date">{niceDate(item.lastDate)}</span>
                                </GameLink>
                            );
                        })}
                    </div>
                </section>
            ))}
        </>
    );
}
