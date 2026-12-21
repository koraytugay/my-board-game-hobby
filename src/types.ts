// Shapes of the files in public/data/, written by scripts/build-data.ts and read by the site.

export type ListKey =
    | 'owned'
    | 'wantToPlay'
    | 'forSale'
    | 'wantToBuy'
    | 'wantInTrade'
    | 'likeToHave'
    | 'thinkingAbout'
    | 'dontBuy'
    | 'prevOwned';

export interface Game {
    id: string;
    name: string;
    year: number | null;
    expansion: boolean;
    /** Local cover (covers/<id>.jpg) when there is one, else BGG's image URL, else ''. */
    cover: string;
    image: string;
    minPlayers: number;
    maxPlayers: number;
    time: number;
    bggRating: number | null;
    bggRank: number | null;
    myRating: number | null;
    plays: number;
    lastPlayed: string | null;
    designers: string[];
    /** Player counts as numbers, 1 = solo. Overrides from game-overrides.json are merged in. */
    bestAt: number[];
    recommendedAt: number[];
    lists: ListKey[];
    comment: string;
    wishlistComment: string;
}

/** Where an offer comes from. 'store' = our own store checkers. */
export type OfferSource = 'store' | 'bggMarket' | 'seller' | 'trader' | 'meepletracker';

export interface Offer {
    gameId: string;
    source: OfferSource;
    /** Store name, or the seller's / trader's BGG username. */
    where: string;
    storeKey: string | null;
    country: string;
    city: string;
    /** In CAD, rounded to cents. null for traders. */
    price: number | null;
    /** The price as the source gave it, e.g. "£40.09". */
    original: string;
    condition: string;
    url: string;
    /** When this offer first appeared, as far as we know (ISO). null = before history started. */
    firstSeen: string | null;
    /** When the source was last checked (ISO). */
    checked: string | null;
    /** Earlier price in CAD when the price dropped since it was first seen. */
    previousPrice: number | null;
    /** When the price last changed (ISO), from the offer history. */
    changedAt: string | null;
}

export interface Play {
    id: string;
    date: string;
    gameId: string;
    name: string;
    quantity: number;
    length: number;
}

export interface SourceHealth {
    name: string;
    checked: string | null;
    ok: boolean;
    note: string;
}

export interface Recommendation {
    gameId: string;
    name: string;
    year: number | null;
    cover: string;
    bggRating: number | null;
    bggRank: number | null;
    minPlayers: number;
    maxPlayers: number;
    time: number;
    description: string;
    score: number;
    because: string[];
}

export interface SiteData {
    generatedAt: string;
    games: Record<string, Game>;
    offers: Offer[];
    plays: Play[];
    health: SourceHealth[];
    recommendations: Recommendation[];
}

// ---------- feed (public/data/feed/) ----------

export type FeedKind = 'inStock' | 'outOfStock' | 'priceDown' | 'priceUp' | 'listed' | 'listingGone' | 'trader' | 'traderGone';

/** One change in one run, e.g. "Cascadia in stock at 401 Games, $54.95". */
export interface FeedEvent {
    kind: FeedKind;
    gameId: string;
    source: OfferSource;
    where: string;
    country: string;
    /** CAD; null for traders. For price changes, the new price. */
    price: number | null;
    /** The price before, for price changes. */
    was: number | null;
    condition: string;
    url: string;
}

/** One data run (one commit of the data jobs), newest first in the pages. */
export interface FeedRun {
    at: string;
    job: string;
    events: FeedEvent[];
}

/** Several runs in a row that changed nothing, folded into one line. */
export interface FeedQuiet {
    quiet: number;
    from: string;
    to: string;
}

export type FeedEntry = FeedRun | FeedQuiet;

export interface FeedIndex {
    generatedAt: string;
    pages: number;
    runs: number;
    events: number;
    since: string | null;
}
