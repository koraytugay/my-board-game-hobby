// Play history: every game played this month, earlier this year, or last year, each in the most recent of
// those periods only, newest play first.
import type { Play } from '../types.ts';

export type Period = 'month' | 'year' | 'lastYear';
export interface HistoryItem { gameId: string; name: string; lastDate: string }

export function playHistory(plays: Play[], today: Date): Record<Period, HistoryItem[]> {
    const y = today.getFullYear();
    const month = `${y}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const out: Record<Period, HistoryItem[]> = { month: [], year: [], lastYear: [] };
    const seen = new Set<string>();
    for (const p of [...plays].sort((a, b) => b.date.localeCompare(a.date))) {
        if (seen.has(p.gameId)) continue;
        const period: Period | null = p.date.startsWith(month) ? 'month'
            : p.date.startsWith(`${y}-`) ? 'year'
            : p.date.startsWith(`${y - 1}-`) ? 'lastYear' : null;
        if (!period) continue;
        seen.add(p.gameId);
        out[period].push({ gameId: p.gameId, name: p.name, lastDate: p.date.slice(0, 10) });
    }
    return out;
}

// Tier list: owned games I rated, by my rating.
export const TIERS = [
    { key: 'S', min: 10 }, { key: 'A', min: 9 }, { key: 'B', min: 8 }, { key: 'C', min: 7 },
    { key: 'D', min: 5 }, { key: 'E', min: 3 }, { key: 'F', min: 1 },
] as const;

export function tierOf(rating: number | null): string | null {
    if (!rating || rating <= 0) return null;
    return TIERS.find(t => rating >= t.min)?.key ?? null;
}
