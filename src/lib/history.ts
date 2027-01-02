// Play history: every game ever played, under this month, earlier this year, or the past year it was last
// played in: each game in the most recent of those periods only, newest play first.
import type { Play } from '../types.ts';

export interface HistoryItem { gameId: string; name: string; lastDate: string }
export interface PlayHistory {
    month: HistoryItem[];
    /** This year, before this month. */
    year: HistoryItem[];
    /** Every earlier year that has games, newest first. */
    past: { year: number; items: HistoryItem[] }[];
}

export function playHistory(plays: Play[], today: Date): PlayHistory {
    const thisYear = today.getFullYear();
    const month = `${thisYear}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const out: PlayHistory = { month: [], year: [], past: [] };
    const seen = new Set<string>();
    for (const p of [...plays].sort((a, b) => b.date.localeCompare(a.date))) {
        if (seen.has(p.gameId)) continue;
        const year = Number(p.date.slice(0, 4));
        let items: HistoryItem[];
        if (p.date.startsWith(month)) items = out.month;
        else if (year === thisYear) items = out.year;
        else if (year > 0 && year < thisYear) {
            // Newest play first, so a year's games come together.
            if (out.past.at(-1)?.year !== year) out.past.push({ year, items: [] });
            items = out.past.at(-1)!.items;
        } else continue;
        seen.add(p.gameId);
        items.push({ gameId: p.gameId, name: p.name, lastDate: p.date.slice(0, 10) });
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
