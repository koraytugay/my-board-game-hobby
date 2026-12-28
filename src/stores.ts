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
    /** Why we no longer check it ourselves. MeepleTracker's prices for it still count. */
    stopped?: string;
    /** What an order costs to get to Toronto. Missing = we don't know. */
    shipping?: Shipping;
}

export interface Shipping {
    /** I pick up there: no shipping. */
    pickup?: boolean;
    /** [order subtotal from, shipping], in the store's currency, lowest first. */
    tiers?: number[][];
    /** The store publishes no fixed price: our guess. */
    est?: boolean;
    note?: string;
}

/** When the shipping rules in stores.json were last looked up, by hand. */
export const SHIPPING_CHECKED: string = config.shippingChecked;
/** A guess at what the carrier charges to clear a parcel from abroad, in CAD. */
export const IMPORT_HANDLING: number = config.importHandling;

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
