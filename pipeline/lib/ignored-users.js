// The BGG users left out everywhere: the ones you ignore (raw/skipped-sellers.json) and the inactive ones,
// not seen on BGG for INACTIVE_MONTHS (raw/last-seen.json, from fetch-last-seen.js). The fetchers skip
// them, and purge() takes whatever is already saved about them out of a data file.
const fs = require('fs');
const { data } = require('./paths');

const INACTIVE_MONTHS = 3;

function readList(name, fallback) {
    try {
        return JSON.parse(fs.readFileSync(data(name), 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return fallback;
        throw error;    // a typo in the list must not bring everyone back
    }
}

/** The names you ignore, whatever their activity. */
const skippedUsers = () => new Set(readList('skipped-sellers.json', []).map(u => u.toLowerCase()));

/** Whether a last-seen date (YYYY-MM-DD) is too long ago. Someone with no known date is not inactive. */
function isInactive(lastSeen, now = Date.now()) {
    if (!lastSeen) return false;
    const limit = new Date(now);
    limit.setUTCMonth(limit.getUTCMonth() - INACTIVE_MONTHS);
    return lastSeen < limit.toISOString().slice(0, 10);
}

/** Everyone to leave out: ignored or inactive. Lower case. */
function ignoredUsers() {
    const seen = Object.entries(readList('last-seen.json', {}).users || {});
    return new Set([...skippedUsers(), ...seen.filter(([, u]) => isInactive(u.lastSeen)).map(([name]) => name.toLowerCase())]);
}

const each = object => Object.values(object || {});

/** One rule per data file that names BGG users: takes the parsed file and returns it without them. */
const PURGE = {
    'availability.json': (file, gone) => {
        for (const stores of each(file)) {
            const market = stores.bggMarket;
            if (!market?.listings?.some(l => gone(l.seller))) continue;
            market.listings = market.listings.filter(l => !gone(l.seller));
            // The game's price and link are the cheapest listing's: take them from who is left.
            const best = market.listings.find(l => !l.ignored);
            Object.assign(market, { available: !!best, price: best?.price ?? null, url: best?.url ?? null });
        }
        return file;
    },
    'sellers.json': (file, gone) => {
        for (const name of Object.keys(file.sellers || {})) if (gone(name)) delete file.sellers[name];
        return file;
    },
    'tracked-sellers.json': (file, gone) => file.filter(s => !gone(s.username)),
    'fortrade.json': (file, gone) => {
        for (const game of each(file.games)) game.listers = game.listers.filter(l => !gone(l.username));
        return file;
    },
    'buyers.json': (file, gone) => {
        for (const game of each(file.games)) game.people = game.people.filter(p => !gone(p.username));
        return file;
    },
    'people.json': (file, gone) => {
        for (const name of Object.keys(file.users || {})) if (gone(name)) delete file.users[name];
        return file;
    },
    // Past runs on the Feed. A store is never a user, even if the names match.
    'feed-archive.json': (runs, gone) => {
        for (const run of runs) run.events = run.events.filter(e => !isAbout(e, gone));
        return runs;
    },
};

/** Whether an offer or Feed event is a person's (not a store's) and that person is ignored. */
const isAbout = (e, gone) => ['seller', 'bggMarket', 'trader', 'buyer'].includes(e.source) && gone(e.where);

/** `value` (the parsed contents of the data file `name`) without the ignored users. Changes it in place. */
function purge(name, value, ignored) {
    const gone = username => !!username && ignored.has(String(username).toLowerCase());
    return PURGE[name] ? PURGE[name](value, gone) : value;
}

module.exports = { ignoredUsers, skippedUsers, isInactive, purge, PURGED_FILES: Object.keys(PURGE) };
