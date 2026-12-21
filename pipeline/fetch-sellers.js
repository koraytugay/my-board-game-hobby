// fetch-sellers.js
// Saves the active GeekMarket listings of the sellers in tracked-sellers.json. Output: sellers.json, and
// seller-games.json with box art, player counts, play time and rating of the listed games.
//
// Uses the same public market API as the BGG Market stock check (no login). It filters by numeric user id,
// not username. To add a seller, open https://boardgamegeek.com/market/user/<name> with the browser's network
// tab and copy the "userid" parameter of the api/market/products request.
//
// A seller whose fetch fails keeps their previous data instead of being overwritten.
//
// Before fetching, Ontario sellers within driving distance that the BGG Market stock check found
// (availability*.json) are added to tracked-sellers.json, unless they are in skipped-sellers.json.
//
// Usage:  node fetch-sellers.js
const fs = require('fs');
const path = require('path');
const { data } = require('./lib/paths');
const https = require('https');
const { parsePlayerCounts } = require('./common');
const { discoverSellers } = require('./lib/seller-discovery');

const SELLERS_FILE = data('tracked-sellers.json');
const OUTPUT_FILE = data('sellers.json');
const GAMES_FILE = data('seller-games.json');
const SKIPPED_FILE = data('skipped-sellers.json');
const AVAILABILITY_FILES = ['availability.json', 'availability-liketohave.json'].map(data);
const GAME_MAX_AGE_DAYS = 30;   // ratings drift slowly
const GAME_DELAY_MS = 500;
const MAX_PAGES = 40;           // 50 listings per page
const PAGE_DELAY_MS = 3000;
const RETRY_DELAYS_MS = [8000, 20000, 45000];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const pageUrl = (userid, page) => `https://api.geekdo.com/api/market/products?ajax=1&marketdomain=boardgame&nosession=1&productstate=active&stock=instock&sort=title&pageid=${page}&userid=${userid}`;

// One API product -> the compact record the page needs.
function toListing(product) {
    const thing = product.objectlink || {};
    const images = thing.imageSets || {};
    const year = (thing.descriptors || []).find(d => d.name === 'yearpublished');
    return {
        productId: product.productid,
        objectId: product.objectid,
        name: thing.name || '',
        year: year ? String(year.displayValue) : '',
        version: (product.version && product.version.name) || '',
        price: Number(product.price) || 0,
        currency: product.currency || '',
        symbol: product.currencysymbol || '$',
        condition: product.prettycondition || '',
        listed: product.utclistdate || product.listdate || '',
        image: (images.mediacard && images.mediacard['src@2x']) || (images.square100 && images.square100['src@2x']) || '',
        url: `https://boardgamegeek.com${product.producthref}`
    };
}

// The API silently ignores filters it does not understand and returns the whole market, so check the owner.
function parsePage(data, userid) {
    if (!data || !Array.isArray(data.products)) throw new Error('response has no product list');
    if (data.products.some(p => String(p.linkeduser && p.linkeduser.userid) !== String(userid))) {
        throw new Error('response contains listings from other users');
    }
    return { products: data.products, total: Number(data.config && data.config.numitems) || 0 };
}

function getJson(url) {
    return new Promise((resolve, reject) => {
        const headers = { 'User-Agent': 'my-board-game-collection', 'Accept': 'application/json' };
        const req = https.get(url, { headers, timeout: 30000 }, res => {
            let data = '';
            res.setEncoding('utf8');
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
                try { resolve(JSON.parse(data)); } catch (e) { reject(new Error('response was not JSON')); }
            });
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
    });
}

async function fetchPage(userid, page) {
    for (let attempt = 0; ; attempt++) {
        try {
            return parsePage(await getJson(pageUrl(userid, page)), userid);
        } catch (error) {
            if (attempt >= RETRY_DELAYS_MS.length) throw error;
            console.log(`    page ${page} failed (${error.message}); retrying in ${RETRY_DELAYS_MS[attempt] / 1000}s`);
            await sleep(RETRY_DELAYS_MS[attempt]);
        }
    }
}

// All active listings of a seller. Throws if any page fails, so a partial list never replaces a full one.
async function fetchSeller(userid) {
    const products = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
        const batch = await fetchPage(userid, page);
        products.push(...batch.products);
        if (batch.products.length === 0 || products.length >= batch.total) break;
        await sleep(PAGE_DELAY_MS);
    }
    // A listing added or sold mid-crawl can shift one onto two pages.
    return [...new Map(products.map(p => [p.productid, p])).values()];
}

// The two public game endpoints -> the stats the page filters on.
function toGame(details, dynamic) {
    const item = details.item;
    const bestAt = parsePlayerCounts(dynamic.item.polls?.userplayers?.best);
    return {
        // The uncropped box art, as on the collection page; the market API only offers cropped previews.
        image: (item.images && item.images.original) || item.imageurl || '',
        minPlayers: Number(item.minplayers) || 0,
        maxPlayers: Number(item.maxplayers) || 0,
        playingTime: Number(item.maxplaytime) || 0,
        rating: Number(dynamic.item.stats && dynamic.item.stats.average) || 0,
        bestAt
    };
}

function needsRefresh(game, now = Date.now()) {
    return !game || game.image === undefined || !(now - Date.parse(game.checked) < GAME_MAX_AGE_DAYS * 86400000);
}

// Fetches stats for listed games that are missing or old. A failure keeps the old entry and is retried next run;
// it never fails the run, because listings and price changes matter more.
async function updateGames(objectIds) {
    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(GAMES_FILE, 'utf8')); } catch (e) { /* first run */ }

    const games = {};
    let fetched = 0;
    let failed = 0;
    for (const id of [...new Set(objectIds)].sort((a, b) => a - b)) {
        if (previous[id]) games[id] = previous[id];
        if (!needsRefresh(previous[id])) continue;
        try {
            const query = `objectid=${id}&objecttype=thing`;
            const details = await getJson(`https://api.geekdo.com/api/geekitems?${query}`);
            const dynamic = await getJson(`https://api.geekdo.com/api/dynamicinfo?${query}`);
            games[id] = { ...toGame(details, dynamic), checked: new Date().toISOString() };
            fetched++;
        } catch (error) {
            failed++;
            console.log(`  game ${id}: FAILED (${error.message})`);
        }
        await sleep(GAME_DELAY_MS);
    }
    writeJson(GAMES_FILE, games);
    console.log(`Game stats: ${fetched} fetched, ${failed} failed, ${Object.keys(games).length} saved`);
}

function writeJson(file, data) {
    const tmpPath = `${file}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpPath, file);
}

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

// Adds newly found local sellers to tracked-sellers.json and returns the full list.
function trackNewSellers() {
    const sellers = JSON.parse(fs.readFileSync(SELLERS_FILE, 'utf8'));
    const found = discoverSellers(AVAILABILITY_FILES.map(f => readJson(f, {})), sellers, readJson(SKIPPED_FILE, []));
    if (found.length === 0) return sellers;
    found.forEach(s => console.log(`Now tracking ${s.username} (${s.city})`));
    const updated = [...sellers, ...found.map(({ username, userid }) => ({ username, userid }))];
    // Same one-seller-per-line layout as the hand-written file.
    const lines = updated.map(s => `  { "username": ${JSON.stringify(s.username)}, "userid": ${Number(s.userid)} }`);
    fs.writeFileSync(SELLERS_FILE, `[\n${lines.join(',\n')}\n]\n`);
    return updated;
}

async function main() {
    const sellers = trackNewSellers();
    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8')).sellers || {}; } catch (e) { /* first run */ }

    const result = { updated: new Date().toISOString(), sellers: {} };
    let failed = 0;
    for (const { username, userid } of sellers) {
        try {
            const listings = (await fetchSeller(userid)).map(toListing);
            result.sellers[username] = { userid, checked: new Date().toISOString(), listings };
            console.log(`${username}: ${listings.length} listings`);
        } catch (error) {
            failed++;
            if (previous[username]) result.sellers[username] = previous[username];
            console.log(`${username}: FAILED (${error.message}); keeping previous data`);
        }
        await sleep(PAGE_DELAY_MS);
    }

    if (sellers.length > 0 && failed === sellers.length) process.exit(1);
    writeJson(OUTPUT_FILE, result);
    await updateGames(Object.values(result.sellers).flatMap(s => s.listings.map(l => l.objectId)));
}

module.exports = { toListing, parsePage, toGame, needsRefresh };

if (require.main === module) {
    main().catch(error => { console.error(error); process.exit(1); });
}
