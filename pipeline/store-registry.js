// Every store our checkers visit, with how to check it.
//
// Fields:
//   key        - id used in availability.json
//   name       - store name
//   url        - store homepage
//   currency   - CAD, USD, GBP or EUR
//   platform   - "shopify" stores are checked generically via /search/suggest.json using `country`
//                (and `shopifyUrl` if it differs from `url`); "custom" stores need a checker in
//                getCustomStoreConfigs() in lib/store-configs.js
//   aliases    - extra names accepted in skipped-matches.js (lowercase, letters/digits only)
const STORE_REGISTRY = [
    { key: 'boardGameBliss', name: 'BoardGameBliss', url: 'https://www.boardgamebliss.com', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['bgb', 'boardgameblisscom'] },
    { key: 'fourZeroOneGames', name: '401 Games', url: 'https://store.401games.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['401', '401games', 'store401gamesca'] },
    { key: 'lvlUpGames', name: 'LVLUP Games', url: 'https://www.lvlupgames.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['lvlup', 'lvlupgamesca'] },
    { key: 'asDesJeux', name: 'As des Jeux', url: 'https://www.asdesjeux.com', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['asdesjeuxcom'] },
    { key: 'greatBoardgames', name: 'Great Boardgames', url: 'https://www.greatboardgames.ca', currency: 'CAD', platform: 'custom', aliases: ['gbg', 'greatboardgamesca'] },
    { key: 'meeplemart', name: 'Meeplemart', url: 'https://www.meeplemart.com', currency: 'CAD', platform: 'custom', aliases: ['meeplemartcom'] },
    { key: 'kbHobbies', name: 'KB Hobbies', url: 'https://kbhobbies.com', currency: 'CAD', platform: 'custom', aliases: ['kbhobbiescom', 'kbhobbiesandgames'] },
    { key: 'cardhaus', name: 'Cardhaus Games', url: 'https://www.cardhaus.com', currency: 'USD', platform: 'custom', aliases: ['cardhausgames', 'cardhauscom'] },
    { key: 'elevatedBoardGames', name: 'Elevated Board Games', url: 'https://elevatedboardgames.com', currency: 'USD', platform: 'custom', aliases: ['elevatedboardgamescom'] },
    { key: 'woodForSheep', name: 'Wood for Sheep', url: 'https://www.woodforsheep.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['woodforsheepca'] },
    { key: 'jjCards', name: 'J&J Cards', url: 'https://jjcards.com', currency: 'CAD', platform: 'custom', aliases: ['jjcardscom', 'jjcardscollectibles'] },
    { key: 'boardgamesCa', name: 'Boardgames.ca', url: 'https://boardgames.ca', currency: 'CAD', platform: 'custom', aliases: ['boardgames'] },
    { key: 'screenFreeGames', name: 'Screen Free Games', url: 'https://screenfreegames.com', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['screenfreegamescom'] },
    { key: 'allSystemsGo', name: 'All Systems Go', url: 'https://allsystemsgo.games', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['allsystemsgogames'] },
    { key: 'tabletopCafe', name: 'Tabletop Cafe', url: 'https://www.tabletopcafe.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['tabletopcafeca'] },
    { key: 'laPioche', name: 'La Pioche', url: 'https://boutiquelapioche.com', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['boutiquelapioche', 'boutiquelapiochecom'] },
    { key: 'alwaysGames', name: 'Always Games', url: 'https://alwaysgames.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['alwaysgamesca'] },
    { key: 'legendsWarehouse', name: 'Legends Warehouse', url: 'https://legendswarehouse.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['legendswarehouseca'] },
    { key: 'boardGameBandit', name: 'Board Game Bandit', url: 'https://boardgamebandit.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['boardgamebanditca'] },
    { key: 'gameShack', name: 'Game Shack', url: 'https://www.gameshack.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['gameshackca'] },
    { key: 'dragonsDen', name: 'Dragons Den Games', url: 'https://dragonsdengames.com', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['dragonsdengames', 'dragonsdengamescom'] },
    { key: 'laRibouldingue', name: 'La Ribouldingue', url: 'https://www.laribouldingue.ca', currency: 'CAD', platform: 'shopify', country: 'CA', aliases: ['ribouldingue', 'laribouldingueca'] },
    { key: 'zatu', name: 'Zatu Games', url: 'https://zatu.com', currency: 'GBP', platform: 'shopify', country: 'GB', aliases: ['zatugames', 'zatucom'] },
    { key: 'philibert', name: 'Philibert', url: 'https://www.philibertnet.com', currency: 'EUR', platform: 'custom', aliases: ['philibertnet'] },
    { key: 'bggMarket', name: 'BGG Market', url: 'https://boardgamegeek.com/market', currency: 'CAD', platform: 'custom', aliases: ['bgg'] }
];

// Maps a normalized store name (lowercase, letters/digits only) to its store key.
function buildStoreKeyAliases() {
    const aliases = {};
    for (const store of STORE_REGISTRY) {
        aliases[store.key.toLowerCase()] = store.key;
        for (const alias of store.aliases) {
            aliases[alias] = store.key;
        }
    }
    return aliases;
}

module.exports = { STORE_REGISTRY, buildStoreKeyAliases };
