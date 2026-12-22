// fetch-people.js
// For every person on the Buyers tab (buyers.json), saves what the site's person page shows: their
// profile, their BGG Marketplace listings, and their Want to Buy, Want in Trade and For Trade lists.
// Output: people.json.
//
// The profile and listings are public. The lists come from the XML collection API, which needs the BGG
// login (BGG_PASSWORD, the bggpassword cookie; see lib/bgg-auth.js); without it they're left as they were
// and the page says they haven't been read. Lists change slowly, so a person is refreshed at most every
// REFRESH_DAYS days, and a run stops after BUDGET_MINUTES (stalest first); people no longer on the Buyers
// tab are dropped.
//
// Usage:  node fetch-people.js [--users=name1,name2] [--force]
const fs = require('fs');
const { data } = require('./lib/paths');
const { parseItems } = require('./lib/bgg-xml');
const { bggCookie } = require('./lib/bgg-auth');
const { sleep, decodeEntities, writeFileAtomic } = require('./lib/util');
const { get, getJson } = require('./lib/bgg-http');

const BUYERS_FILE = data('buyers.json');
const OUTPUT_FILE = data('people.json');
const REFRESH_DAYS = 30;           // BGG serves ~30 collections a day; lists change slowly
const BUDGET_MINUTES = Number(process.env.PEOPLE_MINUTES) || 30;   // the rest wait for the next run, stalest first
const DELAY_MS = 3000;
const BATCH = 10;                  // people whose collections are asked for together
const MAX_TRIES = 8;               // per collection: BGG may answer 202 (preparing) a few times first
const STOP_EARLY_MS = 60000;       // stop this long before the budget ends, to save and commit

/** How fast to ask the XML API. BGG answers 429 after a burst, so slow down on each 429 (and wait as long
 *  as Retry-After says, at least BACKOFF), and speed back up a little on each success. */
const pace = {
    gap: 5000, minGap: 5000, maxGap: 30000,
    backoff: 60000, minBackoff: 60000, maxBackoff: 600000,
    ok() { this.backoff = this.minBackoff; this.gap = Math.max(this.minGap, this.gap * 0.9); },
    tooMany(retryAfterSeconds) {
        const wait = Math.max(this.backoff, (Number(retryAfterSeconds) || 0) * 1000);
        this.backoff = Math.min(this.maxBackoff, this.backoff * 2);
        this.gap = Math.min(this.maxGap, this.gap * 1.5);
        return wait;
    },
};

/** Sleep, but never past the deadline. */
const sleepUntil = (ms, deadline) => sleep(Math.max(0, Math.min(ms, deadline - Date.now())));

/** One request to the XML collection API: 200 with the list, 202 while BGG prepares it (ask again later),
 *  429 when asked too often, 401/403 without a valid login. */
async function requestCollection(username) {
    const res = await get(`https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(username)}`, { cookie: true, accept: 'application/xml' });
    if (res.status === 200 && !res.body.includes('<items')) return { status: res.body.includes('Invalid username') ? 404 : 0 };
    return { status: res.status, xml: res.status === 200 ? res.body : null, retryAfter: res.headers && res.headers['retry-after'] };
}

/** Whole collections for a batch of people. BGG queues a collection (202) and serves it a little later, so
 *  ask for each in turn and put the ones not ready back in the queue, at the pace above, until all are in,
 *  MAX_TRIES are used up or the deadline comes. Returns name → xml. */
async function fetchCollections(names, { deadline, log }) {
    const done = new Map();
    const tries = new Map();
    const queue = [...names];
    const codes = {};
    while (queue.length && Date.now() < deadline) {
        const name = queue.shift();
        const { status, xml, retryAfter } = await requestCollection(name);
        codes[status] = (codes[status] || 0) + 1;
        let wait = pace.gap;
        if (xml) { done.set(name, xml); pace.ok(); }
        else if (status === 401 || status === 403) throw Object.assign(new Error(`HTTP ${status} (needs the BGG login)`), { login: true });
        else if (status !== 404) {
            tries.set(name, (tries.get(name) || 0) + 1);
            if (tries.get(name) < MAX_TRIES) queue.push(name);
            if (status === 429) {
                wait = pace.tooMany(retryAfter);
                log(`    429: waiting ${Math.round(wait / 1000)}s${retryAfter ? ` (Retry-After ${retryAfter})` : ''}, then one request every ${Math.round(pace.gap / 1000)}s`);
            }
        }
        await sleepUntil(wait, deadline);
    }
    log(`    collections: ${done.size}/${names.length} read (${Object.entries(codes).map(([c, n]) => `${n}× ${c}`).join(', ')})`);
    return done;
}

/** <item> elements of a collection → compact games. */
function parseCollection(xml) {
    return parseItems(xml).map(i => ({
        gameId: i.id,
        name: i.name,
        year: i.year,
        image: i.thumbnail || i.image,
        flags: Object.fromEntries(['wanttobuy', 'want', 'fortrade'].map(f => [f, i.status[f] === '1'])),
        priority: Number(i.status.wishlistpriority) || null,
        updated: i.status.lastmodified || '',
        comment: i.wishlistComment || i.status.wishlistcomment || i.comment,
        condition: i.condition,
    }));
}

async function profile(username) {
    const users = await getJson(`https://boardgamegeek.com/api/user?username=${encodeURIComponent(username)}`);
    const u = (Array.isArray(users) ? users : [users]).find(x => x && String(x.username).toLowerCase() === username.toLowerCase());
    if (!u) throw new Error(`no BGG user ${username}`);
    return { userid: u.userid, username: u.username, city: (u.city || '').trim(), state: (u.state || '').trim(), country: u.isocountry || '', since: u.regdate || '' };
}

async function listings(userid) {
    const products = [];
    for (let page = 1; page <= 10; page++) {
        const res = await getJson(`https://api.geekdo.com/api/market/products?ajax=1&marketdomain=boardgame&nosession=1&productstate=active&stock=instock&sort=title&pageid=${page}&userid=${userid}`);
        const batch = Array.isArray(res.products) ? res.products : [];
        if (batch.some(p => String(p.linkeduser && p.linkeduser.userid) !== String(userid))) throw new Error('market API returned other users\' listings');
        products.push(...batch);
        if (batch.length === 0 || products.length >= Number(res.config && res.config.numitems)) break;
        await sleep(DELAY_MS);
    }
    return products.map(p => {
        const thing = p.objectlink || {};
        const images = thing.imageSets || {};
        return {
            gameId: String(p.objectid),
            name: decodeEntities(thing.name || ''),
            price: Number(p.price) || 0,
            symbol: p.currencysymbol || '$',
            condition: p.prettycondition || '',
            image: (images.mediacard && images.mediacard['src@2x']) || (images.square100 && images.square100['src@2x']) || '',
            url: `https://boardgamegeek.com${p.producthref}`,
        };
    });
}

/** Want to Buy and Want in Trade merged into one list, each game with the lists it's on. */
function mergeWants(wanttobuy, want) {
    const byId = new Map();
    for (const [key, list] of [['buy', wanttobuy], ['trade', want]]) {
        for (const g of list) {
            const seen = byId.get(g.gameId) || { ...g, lists: [] };
            seen.lists.push(key);
            byId.set(g.gameId, seen);
        }
    }
    return [...byId.values()].map(({ condition, ...g }) => g);
}

async function main() {
    const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=')[1];
    const force = process.argv.includes('--force');
    const buyers = JSON.parse(fs.readFileSync(BUYERS_FILE, 'utf8'));
    // Not the BGG users you ignore (skipped-sellers.json).
    let ignored = [];
    try { ignored = JSON.parse(fs.readFileSync(data('skipped-sellers.json'), 'utf8')); } catch { /* none */ }
    const skip = new Set(ignored.map(u => u.toLowerCase()));
    const wanted = [...new Set(Object.values(buyers.games || {}).flatMap(g => (g.people || []).map(p => p.username)))].filter(n => !skip.has(n.toLowerCase()));
    const only = arg('users') ? new Set(arg('users').split(',')) : null;

    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8')).users || {}; } catch (e) { /* first run */ }
    const result = { updated: new Date().toISOString(), users: {} };
    for (const name of wanted) if (previous[name]) result.users[name] = previous[name];

    const stale = p => !p || !p.listsChecked || Date.now() - Date.parse(p.listsChecked) > REFRESH_DAYS * 86400000;
    // BGG serves about one collection a minute, so read the most useful people first: never read before,
    // then those who want the most of your listings (Want to Buy counting double), then the stalest.
    const score = new Map();
    for (const g of Object.values(buyers.games || {})) {
        for (const p of g.people || []) score.set(p.username, (score.get(p.username) || 0) + ((p.lists || []).includes('buy') ? 2 : 1));
    }
    const todo = wanted.filter(n => only ? only.has(n) : (force || stale(previous[n])))
        .sort((a, b) => Number(!!previous[a]?.listsChecked) - Number(!!previous[b]?.listsChecked)
            || (score.get(b) || 0) - (score.get(a) || 0)
            || (previous[a]?.listsChecked || '').localeCompare(previous[b]?.listsChecked || ''));
    const deadline = Date.now() + BUDGET_MINUTES * 60000 - STOP_EARLY_MS;
    console.log(`People: ${wanted.length} on the Buyers tab, ${todo.length} to refresh${bggCookie() ? '' : ' (no BGG login: listings only)'}`);

    let failed = 0, noLogin = 0, done = 0, reached = 0;
    const save = () => { result.updated = new Date().toISOString(); writeFileAtomic(OUTPUT_FILE, JSON.stringify(result, null, 2) + '\n'); };
    for (let start = 0; start < todo.length; start += BATCH) {
        if (Date.now() > deadline) {
            console.log(`Out of time (${BUDGET_MINUTES} min): ${todo.length - start} people wait for the next run.`);
            break;
        }
        const batch = todo.slice(start, start + BATCH);
        reached = start + batch.length;
        // Public first: profile and Marketplace listings.
        const entries = new Map();
        for (const name of batch) {
            const entry = { ...(previous[name] || {}) };
            try {
                // The profile once (it costs a boardgamegeek.com request, as the lists do); then by user id.
                if (!entry.userid) {
                    Object.assign(entry, await profile(name));
                    await sleep(DELAY_MS);
                }
                entry.listings = await listings(entry.userid);
                entry.checked = new Date().toISOString();
                entries.set(name, entry);
            } catch (error) {
                failed++;
                console.log(`  ${name}: FAILED (${error.message}); keeping previous data`);
            }
            await sleep(DELAY_MS);
        }
        // Then their lists, from one collection request each.
        let collections = new Map();
        if (bggCookie() && entries.size) {
            try {
                collections = await fetchCollections([...entries.keys()], { deadline, log: m => console.log(m) });
            } catch (error) {
                if (!error.login) throw error;
                noLogin += entries.size;
                console.log(`  ${error.message}: lists not read`);
            }
        }
        for (const [name, entry] of entries) {
            const xml = collections.get(name);
            if (xml) {
                const games = parseCollection(xml);
                const on = f => games.filter(g => g.flags[f]).map(({ flags, ...g }) => g);
                entry.wants = mergeWants(on('wanttobuy'), on('want'));
                entry.forTrade = on('fortrade').map(({ priority, ...g }) => g);
                entry.listsChecked = new Date().toISOString();
            }
            result.users[name] = entry;
            done++;
            console.log(`[${todo.indexOf(name) + 1}/${todo.length}] ${name}: ${entry.listings.length} for sale${xml ? `, wants ${entry.wants.length}, ${entry.forTrade.length} for trade` : bggCookie() ? ', lists not ready (next run)' : ''}`);
        }
        save();
    }
    console.log(`Done. ${done}/${reached} people updated, ${failed} failed.`);
    if (reached > 0 && failed === reached) process.exit(1);
}

module.exports = { parseCollection, mergeWants };

if (require.main === module) {
    main().catch(error => { console.error(error); process.exit(1); });
}
