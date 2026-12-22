// Whether a data source is healthy, and when to alert about it. Pure functions, shared by the
// scripts and the tests.
import type { SourceHealth } from '../types.ts';

/** How old a source's newest successful check may be: at least 3 missed runs. */
export const MAX_AGE_HOURS = {
    collection: 48,     // every 3 hours, but only committed when something changed
    store: 24,          // 4 times a day
    daily: 72,          // MeepleTracker, sellers, traders, buyers
} as const;

/** The newest of some ISO times, or null. */
export function newest(times: (string | null | undefined)[]): string | null {
    let best: string | null = null;
    for (const t of times) if (t && (!best || t > best)) best = t;
    return best;
}

/** A store is failing when more than this share of its checks did; one bad page is normal. */
export const MAX_FAILED_SHARE = 0.25;

export const tooManyFailed = (failed: number, total: number) => total > 0 && failed / total > MAX_FAILED_SHARE;

/** A source is stale when its newest successful check is missing or older than it may be. */
export function source(name: string, checked: string | null, maxAgeHours: number, now: number, failing = false, note = ''): SourceHealth {
    const stale = !checked || now - Date.parse(checked) > maxAgeHours * 3_600_000;
    if (!stale) return { name, checked, ok: !failing, note };
    const days = checked ? Math.floor((now - Date.parse(checked)) / 86_400_000) : 0;
    const age = !checked ? 'never checked' : `no successful check in ${days} day${days === 1 ? '' : 's'}`;
    return { name, checked, ok: false, stale: true, note: note ? `${age}, ${note}` : age };
}

export interface Streak { fails: number; lastChecked: string | null; alerted: boolean; note: string }

export const ALERT_AFTER = 3;

/**
 * Moves one source's streak on and says whether to email. A check counts once: seeing the same check
 * time again adds nothing. A stale source has no new check by definition, and already stands for
 * several missed runs, so it alerts at once.
 */
export function advance(streak: Streak | undefined, s: SourceHealth): { streak: Streak; event: 'broken' | 'fixed' | null } {
    const next: Streak = { ...(streak ?? { fails: 0, lastChecked: null, alerted: false, note: '' }) };
    if (s.stale) {
        const event = next.alerted ? null : 'broken';
        return { streak: { fails: Math.max(next.fails, ALERT_AFTER), lastChecked: s.checked, alerted: true, note: s.note }, event };
    }
    if (streak && s.checked === next.lastChecked) return { streak: next, event: null };
    next.lastChecked = s.checked;
    if (s.ok) {
        const event = next.alerted ? 'fixed' : null;
        return { streak: { ...next, fails: 0, alerted: false, note: '' }, event };
    }
    next.fails++;
    next.note = s.note;
    if (next.fails >= ALERT_AFTER && !next.alerted) {
        next.alerted = true;
        return { streak: next, event: 'broken' };
    }
    return { streak: next, event: null };
}
