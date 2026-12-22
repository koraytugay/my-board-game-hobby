// The stores, exchange rates and ignored stores, from stores.json: the one list the data build, the
// site and the store checkers (pipeline/store-registry.js) all read.
// Removed or rejected stores are listed, with reasons, in the old repo's STORES.md.
import config from './stores.json' with { type: 'json' };

export interface Store {
    key: string;
    name: string;
    country: 'CA' | 'US' | 'GB' | 'FR';
    currency: 'CAD' | 'USD' | 'GBP' | 'EUR';
    url: string;
    city?: string;
    /** Lowercase letters/digits; extra names MeepleTracker uses for this store. */
    aliases: string[];
}

/** The stores themselves: the BGG Market is checked like one, but isn't one. */
export const STORES = config.stores.filter(s => !s.marketplace) as Store[];

/** Stores whose offers are never shown, from any source. Normalized names. */
export const IGNORED_STORES: string[] = config.ignoredStores;

/** Rough rates to CAD. */
export const CAD_RATES: Record<string, number> = config.cadRates;

export function normalizeStoreName(name: string): string {
    return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
}

/** Our store for a name another source uses (e.g. MeepleTracker's "Lvlup Games"), or null. */
export function findStore(name: string): Store | null {
    const n = normalizeStoreName(name);
    return STORES.find(s => normalizeStoreName(s.name) === n || s.aliases.includes(n) || s.key.toLowerCase() === n) ?? null;
}
