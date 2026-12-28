// Shapes of the files in public/data/, written by scripts/build-data.ts and read by the site.
// site.json is loaded up front; recommendations.json and people.json only by the pages that show them.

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
    /** What BGG Marketplace sellers ask for it, when enough of them do: the middle price, and the prices a
     *  quarter of them are under (low) and over (high). In CAD, without shipping. */
    asking?: { low: number; typical: number; high: number; listings: number };
    bestAt: number[];
    recommendedAt: number[];
    lists: ListKey[];
    comment: string;
    wishlistComment: string;
}

/** Where an offer comes from. 'store' = our own store checkers. */
/** 'seller' is only in old Feed events: sellers whose every listing used to be fetched. */
export type OfferSource = 'store' | 'bggMarket' | 'seller' | 'trader' | 'meepletracker' | 'boardgameprices';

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
    /** Shipping to Canada in CAD, when the source says so; null when it doesn't know. Missing: see the store's rules. */
    shipping?: number | null;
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
    /** No successful check for too long. */
    stale?: boolean;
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
    buyers: BuyerGame[];
}

/** people.json: the people on the Buyers tab, by username. */
export type People = Record<string, Person>;

/** A game on someone else's BGG list or Marketplace. */
export interface PersonGame {
    gameId: string;
    name: string;
    year: string;
    /** BGG's picture (thumbnail or listing image). */
    image: string;
    comment: string;
    /** On their For Trade list or listing. */
    condition?: string;
    /** On their listings. */
    price?: number;
    symbol?: string;
    url?: string;
}

/** Someone on the Buyers tab: who they are and what they want, trade and sell. */
export interface Person {
    username: string;
    city: string;
    /** When they joined BGG. */
    since: string;
    listings: PersonGame[];
    /** How many games they want (some want thousands, so not which); null when their lists haven't been read
     *  (that needs the BGG login). */
    wants: number | null;
    forTrade: PersonGame[] | null;
    /** When the lists were read. */
    listsChecked: string | null;
}

/** Someone in Canada with a game you're selling on their Want to Buy or Want in Trade list. */
export interface Buyer {
    username: string;
    /** "Toronto, Ontario". */
    city: string;
    /** buy: Want to Buy; trade: Want in Trade. Both when on both. */
    lists: ('buy' | 'trade')[];
    /** When they last changed it on their list ("2026-12-21 06:46:22", BGG's time). */
    updated: string;
    comment: string;
}

/** One of your BGG Marketplace listings and the people who want that game. */
export interface BuyerGame {
    gameId: string;
    name: string;
    /** covers/<id>.jpg when the game is in your collection, else the listing's picture. */
    cover: string;
    image: string;
    price: number;
    symbol: string;
    condition: string;
    /** Your listing. */
    url: string;
    /** BGG's counts worldwide, per list. */
    total: { buy: number; trade: number };
    /** false when only the first pages could be read. */
    complete: boolean;
    buyers: Buyer[];
}

// ---------- feed (public/data/feed/) ----------

export type FeedKind = 'inStock' | 'outOfStock' | 'priceDown' | 'priceUp' | 'listed' | 'listingGone' | 'trader' | 'traderGone' | 'buyer' | 'buyerGone';

/** One change in one run, e.g. "Cascadia in stock at 401 Games, $54.95". */
export interface FeedEvent {
    kind: FeedKind;
    gameId: string;
    /** buyer: someone who wants a game you're selling (where is their name, condition the list). */
    source: OfferSource | 'buyer';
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
