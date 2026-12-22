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
const https = require('https');
const { data } = require('./lib/paths');
const { bggCookie } = require('./lib/bgg-auth');
const { decodeEntities } = require('./fetch-fortrade');

const BUYERS_FILE = data('buyers.json');
const OUTPUT_FILE = data('people.json');
const REFRESH_DAYS = 7;
const BUDGET_MINUTES = Number(process.env.PEOPLE_MINUTES) || 30;   // the rest wait for the next run, stalest first
const DELAY_MS = 3000;
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const BATCH = 10;                  // people whose collections are asked for together
const ROUNDS = 5;                  // times to come back for collections BGG was still preparing
const ROUND_PAUSE_MS = 20000;
const XML_DELAY_MS = 5000;         // BGG asks for about one XML request every 5 seconds
const TOO_MANY_PAUSE_MS = 60000;   // after a 429

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function get(url, { cookie = false, accept = 'application/json' } = {}) {
    return new Promise(resolve => {
        const headers = { 'User-Agent': USER_AGENT, 'Accept': accept };
        if (cookie && bggCookie()) headers['Cookie'] = bggCookie();
        const req = https.get(url, { headers, timeout: 30000 }, res => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', chunk => { body += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, body }));
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', () => resolve({ status: 0, body: '' }));
    });
}

async function getJson(url) {
    const res = await get(url);
    if (res.status !== 200) throw new Error(`HTTP ${res.status} for ${url}`);
    return JSON.parse(res.body);
}

/** One request to the XML collection API: 200 with the list, 202 while BGG prepares it (ask again later),
 *  429 when asked too often, 401/403 without a valid login. */
async function requestCollection(username) {
    const res = await get(`https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(username)}`, { cookie: true, accept: 'application/xml' });
    if (res.status === 200 && !res.body.includes('<items')) return { status: res.body.includes('Invalid username') ? 404 : 0 };
    return { status: res.status, xml: res.status === 200 ? res.body : null };
}

/** Whole collections for a batch of people. BGG queues a collection (202) and serves it a little later, so
 *  ask for everyone, then come back for the ones that weren't ready, ROUNDS times. Returns name → xml. */
async function fetchCollections(names, log) {
    const done = new Map();
    let pending = [...names];
    for (let round = 1; round <= ROUNDS && pending.length; round++) {
        if (round > 1) await sleep(ROUND_PAUSE_MS);
        const codes = {};
        const next = [];
        for (const name of pending) {
            const { status, xml } = await requestCollection(name);
            codes[status] = (codes[status] || 0) + 1;
            if (xml) done.set(name, xml);
            else if (status === 401 || status === 403) throw Object.assign(new Error(`HTTP ${status} (needs the BGG login)`), { login: true });
            else if (status !== 404) next.push(name);
            if (status === 429) await sleep(TOO_MANY_PAUSE_MS);
            await sleep(XML_DELAY_MS);
        }
        log(`    round ${round}: ${Object.entries(codes).map(([c, n]) => `${n}× ${c}`).join(', ')}`);
        pending = next;
    }
    return done;
}

/** <item> elements of a collection → compact games. */
function parseCollection(xml) {
    const games = [];
    for (const m of xml.matchAll(/<item\b([^>]*)>([\s\S]*?)<\/item>/g)) {
        const attrs = m[1], body = m[2];
        const id = (attrs.match(/objectid="(\d+)"/) || [])[1];
        if (!id) continue;
        const tag = t => decodeEntities(((body.match(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || '').trim());
        const status = body.match(/<status\b([^>]*)\/>/);
        games.push({
            gameId: id,
            name: tag('name'),
            year: tag('yearpublished'),
            image: tag('thumbnail') || tag('image'),
            flags: Object.fromEntries(['wanttobuy', 'want', 'fortrade'].map(f => [f, !!(status && new RegExp(`\\b${f}="1"`).test(status[1]))])),
            priority: Number(((status && status[1].match(/wishlistpriority="(\d)"/)) || [])[1]) || null,
            updated: ((status && status[1].match(/lastmodified="([^"]*)"/)) || [])[1] || '',
            comment: tag('wishlistcomment') || tag('comment'),
            condition: tag('conditiontext'),
        });
    }
    return games;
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

function writeFileAtomic(filePath, text) {
    const tmpPath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpPath, text, 'utf8');
    fs.renameSync(tmpPath, filePath);
}

async function main() {
    const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=')[1];
    const force = process.argv.includes('--force');
    const buyers = JSON.parse(fs.readFileSync(BUYERS_FILE, 'utf8'));
    const wanted = [...new Set(Object.values(buyers.games || {}).flatMap(g => (g.people || []).map(p => p.username)))];
    const only = arg('users') ? new Set(arg('users').split(',')) : null;

    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8')).users || {}; } catch (e) { /* first run */ }
    const result = { updated: new Date().toISOString(), users: {} };
    for (const name of wanted) if (previous[name]) result.users[name] = previous[name];

    const stale = p => !p || !p.listsChecked || Date.now() - Date.parse(p.listsChecked) > REFRESH_DAYS * 86400000;
    const todo = wanted.filter(n => only ? only.has(n) : (force || stale(previous[n])))
        .sort((a, b) => (previous[a]?.listsChecked || '').localeCompare(previous[b]?.listsChecked || ''));
    const deadline = Date.now() + BUDGET_MINUTES * 60000;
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
                Object.assign(entry, await profile(name));
                await sleep(DELAY_MS);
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
                collections = await fetchCollections([...entries.keys()], m => console.log(m));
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
