// Finds new sellers for the Sellers page: Ontario sellers within driving distance (local pickup,
// no shipping) whose BGG Market listings the daily stock check found for a wanted game.
// The stock check (lib/stores/bgg-market.js) saves each listing's seller id, city and province.

const PICKUP_PROVINCE = 'ontario';
const normalize = text => String(text || '').trim().toLowerCase();
// Sellers type their city themselves ('Toronto', 'GTA', 'North York, Toronto'), so a city
// matches when it contains one of these.
const PICKUP_CITIES = [
    'toronto', 'gta', 'north york', 'scarborough', 'etobicoke', 'east york',
    'mississauga', 'brampton', 'oakville', 'markham', 'richmond hill', 'vaughan', 'pickering'
];

const inPickupCity = city => PICKUP_CITIES.some(name => new RegExp(`\\b${name}\\b`).test(normalize(city)));

// availabilityMaps: availability*.json contents ({ objectId: { bggMarket: { listings } } }).
// tracked: tracked-sellers.json entries; skipped: skipped-sellers.json usernames.
// Returns new { username, userid, city } entries, one per seller, sorted by username.
function discoverSellers(availabilityMaps, tracked, skipped) {
    const known = new Set([...tracked.map(s => normalize(s.username)), ...skipped.map(normalize)]);
    const found = new Map();
    for (const map of availabilityMaps) {
        for (const game of Object.values(map || {})) {
            for (const listing of game?.bggMarket?.listings || []) {
                const key = normalize(listing.seller);
                if (!key || !listing.sellerId || known.has(key) || found.has(key)) continue;
                if (normalize(listing.sellerState) !== PICKUP_PROVINCE) continue;
                if (!inPickupCity(listing.sellerCity)) continue;
                found.set(key, { username: listing.seller, userid: Number(listing.sellerId), city: listing.sellerCity });
            }
        }
    }
    return [...found.values()].sort((a, b) => a.username.localeCompare(b.username));
}

module.exports = { discoverSellers, PICKUP_CITIES };
