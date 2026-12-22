// fetch-buyers.js
// For every game you have listed on the BGG Marketplace, finds the BGG users in Canada who have it on
// their Want to Buy or Want in Trade list, so you can offer it to them. Output: buyers.json.
//
// Your listings come from the market API (by your numeric user id, looked up from BGG_USER). The people
// come from the same collections endpoint as the traders (fetch-fortrade.js), once per list: page 1 is
// public, page 2+ needs BGG_PASSWORD (the bggpassword login cookie). Without it, or if a page is refused,
// a game is saved with the people found so far (complete: false).
//
// A game whose fetch fails keeps its previous data instead of being overwritten.
//
// Usage:  node fetch-buyers.js [--country=CA] [--ids=260180,372]
const fs = require('fs');
const https = require('https');
const { data } = require('./lib/paths');
const { BGG_USER } = require('./lib/bgg-auth');
const { fetchGameListings, decodeEntities, PAGE_DELAY_MS } = require('./fetch-fortrade');

const OUTPUT_FILE = data('buyers.json');
const MAX_PAGES = 20;   // 1000 people per list: popular games have that many worldwide, few in Canada
const LISTS = [
    { status: 'wanttobuy', key: 'buy' },
    { status: 'want', key: 'trade' },
];
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function getJson(url) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' }, timeout: 30000 }, res => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', chunk => { body += chunk; });
            res.on('end', () => {
                if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
                try { resolve(JSON.parse(body)); } catch (e) { reject(new Error('response was not JSON')); }
            });
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
    });
}

async function userId(username) {
    const users = await getJson(`https://boardgamegeek.com/api/user?username=${encodeURIComponent(username)}`);
    const user = (Array.isArray(users) ? users : [users]).find(u => u && String(u.username).toLowerCase() === username.toLowerCase());
    if (!user) throw new Error(`no BGG user ${username}`);
    return user.userid;
}

/** Your active Marketplace listings, one per game (the cheapest, if a game is listed twice). */
async function myListings(userid) {
    const products = [];
    for (let page = 1; page <= 10; page++) {
        const res = await getJson(`https://api.geekdo.com/api/market/products?ajax=1&marketdomain=boardgame&nosession=1&productstate=active&stock=instock&sort=title&pageid=${page}&userid=${userid}`);
        const batch = Array.isArray(res.products) ? res.products : [];
        // The API ignores filters it doesn't understand and returns the whole market: check the owner.
        if (batch.some(p => String(p.linkeduser && p.linkeduser.userid) !== String(userid))) throw new Error('market API returned other users\' listings');
        products.push(...batch);
        if (batch.length === 0 || products.length >= Number(res.config && res.config.numitems)) break;
        await sleep(PAGE_DELAY_MS);
    }
    const byGame = new Map();
    for (const p of products) {
        const thing = p.objectlink || {};
        const images = thing.imageSets || {};
        const listing = {
            gameId: String(p.objectid),
            name: decodeEntities(thing.name || ''),
            price: Number(p.price) || 0,
            symbol: p.currencysymbol || '$',
            condition: p.prettycondition || '',
            image: (images.mediacard && images.mediacard['src@2x']) || (images.square100 && images.square100['src@2x']) || '',
            url: `https://boardgamegeek.com${p.producthref}`,
        };
        const seen = byGame.get(listing.gameId);
        if (!seen || listing.price < seen.price) byGame.set(listing.gameId, listing);
    }
    return [...byGame.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The people in `country` from both lists, one entry per person with the lists they have it on. */
function people(results, country) {
    const byUser = new Map();
    for (const { key, items } of results) {
        for (const item of items) {
            const user = item.user || {};
            if (!user.username || user.isocountry !== country) continue;
            if (!(item.status && item.status[key === 'buy' ? 'wanttobuy' : 'want'])) continue;
            const text = k => String((item.textfield && item.textfield[k] && item.textfield[k].value) || '').trim();
            const entry = byUser.get(user.username) || {
                username: user.username,
                city: (user.city || '').trim(),
                state: (user.state || '').trim(),
                lists: [],
                updated: '',
                comment: text('wishlistcomment') || text('comment'),
            };
            if (!entry.lists.includes(key)) entry.lists.push(key);
            const updated = item.status_tstamp || item.lastmodified || item.tstamp || '';
            if (updated > entry.updated) entry.updated = updated;
            byUser.set(user.username, entry);
        }
    }
    // Want to Buy first, then the most recently updated.
    return [...byUser.values()].sort((a, b) => Number(b.lists.includes('buy')) - Number(a.lists.includes('buy')) || b.updated.localeCompare(a.updated));
}

function writeFileAtomic(filePath, text) {
    const tmpPath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpPath, text, 'utf8');
    fs.renameSync(tmpPath, filePath);
}

async function main() {
    const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=')[1];
    const country = (arg('country') || 'CA').toUpperCase();
    const onlyIds = arg('ids') ? new Set(arg('ids').split(',')) : null;

    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8')).games || {}; } catch (e) { /* first run */ }

    const listings = await myListings(await userId(BGG_USER));
    const result = { user: BGG_USER, country, updated: new Date().toISOString(), listings, games: {} };
    // Only games still listed; the rest keep their previous data until fetched.
    for (const l of listings) if (previous[l.gameId]) result.games[l.gameId] = previous[l.gameId];

    const todo = listings.filter(l => !onlyIds || onlyIds.has(l.gameId));
    console.log(`Looking for buyers (${country}) for ${todo.length} listed games...`);
    let failed = 0;
    for (const [index, listing] of todo.entries()) {
        try {
            const results = [];
            for (const { status, key } of LISTS) {
                results.push({ key, ...(await fetchGameListings(listing.gameId, { status, maxPages: MAX_PAGES })) });
                await sleep(PAGE_DELAY_MS);
            }
            const found = people(results, country);
            result.games[listing.gameId] = {
                total: Object.fromEntries(results.map(r => [r.key, Number(r.total) || r.items.length])),
                complete: results.every(r => r.complete),
                people: found,
                checked: new Date().toISOString(),
            };
            const g = result.games[listing.gameId];
            console.log(`[${index + 1}/${todo.length}] ${listing.name}: ${g.total.buy} want to buy, ${g.total.trade} want in trade${g.complete ? '' : ' (not all pages)'}; ${found.length} in ${country}`);
        } catch (error) {
            failed++;
            console.log(`[${index + 1}/${todo.length}] ${listing.name}: FAILED (${error.message}); keeping previous data`);
        }
        result.updated = new Date().toISOString();
        writeFileAtomic(OUTPUT_FILE, JSON.stringify(result, null, 2) + '\n');
    }
    console.log(`Done. ${todo.length - failed}/${todo.length} games updated.`);
    if (todo.length > 0 && failed === todo.length) process.exit(1);
}

module.exports = { people };

if (require.main === module) {
    main().catch(error => { console.error(error); process.exit(1); });
}
