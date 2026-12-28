// Every store our checkers visit, with how to check it. The list is src/stores.json.
//
// Fields:
//   key        - id used in availability.json
//   name       - store name
//   url        - store homepage
//   currency   - CAD, USD, GBP or EUR
//   platform   - "shopify" stores are checked generically via /search/suggest.json using `country`
//                (and `shopifyUrl` if it differs from `url`); "custom" stores need a checker in
//                getCustomStoreConfigs() in lib/store-configs.js
//   stopped    - why the store is no longer checked; check-availability.js skips it
//   aliases    - extra names accepted in skipped-matches.js (lowercase, letters/digits only)
const { stores: STORE_REGISTRY } = require('../src/stores.json');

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
