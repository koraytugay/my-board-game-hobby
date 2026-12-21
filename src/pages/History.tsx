import { useMemo } from 'preact/hooks';
import type { SiteData } from '../types.ts';
import { Cover, Empty, GameLink } from '../components.tsx';
import { playHistory, type Period } from '../lib/history.ts';

const PERIODS: { key: Period; title: (y: number) => string }[] = [
    { key: 'month', title: () => 'This month' },
    { key: 'year', title: y => `Earlier in ${y}` },
    { key: 'lastYear', title: y => `${y - 1}` },
];

function niceDate(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Every game I played lately, in the most recent period it was played: when did I last play what. */
export function History({ data }: { data: SiteData }) {
    const today = new Date();
    const history = useMemo(() => playHistory(data.plays, today), [data]);
    return (
        <>
            {PERIODS.map(({ key, title }) => (
                <section class="panel" aria-labelledby={`h-${key}`} style="margin-bottom:24px">
                    <div class="panel__head">
                        <h2 id={`h-${key}`}>{title(today.getFullYear())}</h2>
                        <span class="small muted">{history[key].length} game{history[key].length === 1 ? '' : 's'}</span>
                    </div>
                    {history[key].length === 0 && <Empty>No plays in this period.</Empty>}
                    <div class="thumbs">
                        {history[key].map(item => {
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
