// Every store our own checkers visit. Used by the data build and the site.
// Removed or rejected stores are listed, with reasons, in the old repo's STORES.md.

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

export const STORES: Store[] = [
    { key: 'boardGameBliss', name: 'BoardGameBliss', country: 'CA', currency: 'CAD', url: 'https://www.boardgamebliss.com', aliases: ['boardgamebliss'] },
    { key: 'fourZeroOneGames', name: '401 Games', country: 'CA', currency: 'CAD', url: 'https://store.401games.ca', aliases: ['401games'] },
    { key: 'lvlUpGames', name: 'LVLUP Games', country: 'CA', currency: 'CAD', url: 'https://www.lvlupgames.ca', aliases: ['lvlupgames'] },
    { key: 'asDesJeux', name: 'As des Jeux', country: 'CA', currency: 'CAD', url: 'https://www.asdesjeux.com', aliases: ['asdesjeux'] },
    { key: 'greatBoardgames', name: 'Great Boardgames', country: 'CA', currency: 'CAD', url: 'https://www.greatboardgames.ca', aliases: ['greatboardgames'] },
    { key: 'meeplemart', name: 'Meeplemart', country: 'CA', currency: 'CAD', url: 'https://www.meeplemart.com', aliases: ['meeplemart'] },
    { key: 'kbHobbies', name: 'KB Hobbies', country: 'CA', currency: 'CAD', url: 'https://kbhobbies.com', aliases: ['kbhobbies', 'kbhobbiesandgames'] },
    { key: 'cardhaus', name: 'Cardhaus Games', country: 'US', currency: 'USD', url: 'https://www.cardhaus.com', aliases: ['cardhausgames'] },
    { key: 'elevatedBoardGames', name: 'Elevated Board Games', country: 'US', currency: 'USD', url: 'https://elevatedboardgames.com', aliases: ['elevatedboardgames'] },
    { key: 'woodForSheep', name: 'Wood for Sheep', country: 'CA', currency: 'CAD', url: 'https://www.woodforsheep.ca', aliases: ['woodforsheep'] },
    { key: 'jjCards', name: 'J&J Cards', country: 'CA', currency: 'CAD', url: 'https://jjcards.com', aliases: ['jjcards', 'jjcardscollectibles'] },
    { key: 'boardgamesCa', name: 'Boardgames.ca', country: 'CA', currency: 'CAD', url: 'https://boardgames.ca', aliases: ['boardgamesca'] },
    { key: 'screenFreeGames', name: 'Screen Free Games', country: 'CA', currency: 'CAD', url: 'https://screenfreegames.com', aliases: ['screenfreegames'] },
    { key: 'allSystemsGo', name: 'All Systems Go', country: 'CA', currency: 'CAD', url: 'https://allsystemsgo.games', aliases: ['allsystemsgo'] },
    { key: 'tabletopCafe', name: 'Tabletop Cafe', country: 'CA', currency: 'CAD', url: 'https://www.tabletopcafe.ca', aliases: ['tabletopcafe'] },
    { key: 'laPioche', name: 'La Pioche', country: 'CA', currency: 'CAD', url: 'https://boutiquelapioche.com', aliases: ['lapioche', 'boutiquelapioche'] },
    { key: 'alwaysGames', name: 'Always Games', country: 'CA', currency: 'CAD', url: 'https://alwaysgames.ca', aliases: ['alwaysgames'] },
    { key: 'legendsWarehouse', name: 'Legends Warehouse', country: 'CA', currency: 'CAD', url: 'https://legendswarehouse.ca', aliases: ['legendswarehouse'] },
    { key: 'boardGameBandit', name: 'Board Game Bandit', country: 'CA', currency: 'CAD', url: 'https://boardgamebandit.ca', aliases: ['boardgamebandit'] },
    { key: 'gameShack', name: 'Game Shack', country: 'CA', city: 'Toronto', currency: 'CAD', url: 'https://www.gameshack.ca', aliases: ['gameshack'] },
    { key: 'dragonsDen', name: 'Dragons Den Games', country: 'CA', city: 'Saskatoon', currency: 'CAD', url: 'https://dragonsdengames.com', aliases: ['dragonsdengames'] },
    { key: 'laRibouldingue', name: 'La Ribouldingue', country: 'CA', city: 'Vaudreuil-Dorion', currency: 'CAD', url: 'https://www.laribouldingue.ca', aliases: ['laribouldingue'] },
    { key: 'zatu', name: 'Zatu Games', country: 'GB', currency: 'GBP', url: 'https://zatu.com', aliases: ['zatu', 'zatugames'] },
    { key: 'philibert', name: 'Philibert', country: 'FR', currency: 'EUR', url: 'https://www.philibertnet.com', aliases: ['philibert'] },
];

/** Stores whose offers are never shown, from any source. */
export const IGNORED_STORES = ['spieleoffensive'];

/** Rough rates to CAD. The only place currencies are converted. */
export const CAD_RATES: Record<string, number> = { CAD: 1, USD: 1.4, EUR: 1.65, GBP: 1.9 };

export function normalizeStoreName(name: string): string {
    return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
}

/** Our store for a name another source uses (e.g. MeepleTracker's "Lvlup Games"), or null. */
export function findStore(name: string): Store | null {
    const n = normalizeStoreName(name);
    return STORES.find(s => normalizeStoreName(s.name) === n || s.aliases.includes(n) || s.key.toLowerCase() === n) ?? null;
}
