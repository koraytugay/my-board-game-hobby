// The BGG users you ignore (raw/skipped-sellers.json): the fetchers skip them, and purge() takes
// whatever is already saved about them out of a data file.
const fs = require('fs');
const { data } = require('./paths');

function ignoredUsers() {
    try {
        return new Set(JSON.parse(fs.readFileSync(data('skipped-sellers.json'), 'utf8')).map(u => u.toLowerCase()));
    } catch (error) {
        if (error.code === 'ENOENT') return new Set();
        throw error;    // a typo in the list must not bring everyone back
    }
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

module.exports = { ignoredUsers, purge, PURGED_FILES: Object.keys(PURGE) };
