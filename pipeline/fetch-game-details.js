// fetch-game-details.js
// Who designed each game, and the player counts BGG's voters call best and recommended, for every game in
// the collection (but Wishlist priority 5, "Don't buy") and the recommendations.
// Output: designers.json and best-at.json.
//
// The XML API gives 20 games per request, so every game is read on every run. It needs BGG_API_TOKEN.
// A game BGG didn't return keeps its previous data.
//
// Usage:  node fetch-game-details.js
const fs = require('fs');
const { data } = require('./lib/paths');
const { parseItems, parseThings } = require('./lib/bgg-xml');
const { BGG_API_TOKEN, bggRefused } = require('./lib/bgg-auth');
const { get } = require('./lib/bgg-http');
const { sleep, writeFileAtomic } = require('./lib/util');
const { parsePlayerCounts } = require('./common');

const DESIGNERS_FILE = data('designers.json');
const BEST_AT_FILE = data('best-at.json');
const BATCH = 20;                   // BGG answers 400 to more
const DELAY_MS = 2000;
const RETRY_DELAYS_MS = [15000, 30000, 60000];

const read = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } };

/** id → name of every game to read. */
function targetGames() {
    const games = new Map();
    for (const { id, name, status } of parseItems(fs.readFileSync(data('collection.xml'), 'utf8'))) {
        if (status.wishlistpriority !== '5') games.set(id, name || `Game #${id}`);
    }
    for (const r of read(data('recommendations.json'), {}).recommendations || []) {
        const id = String(r.objectId || '');
        if (id && !games.has(id)) games.set(id, r.name || `Game #${id}`);
    }
    return games;
}

async function fetchThings(ids) {
    for (let attempt = 0; ; attempt++) {
        const { status, body } = await get(`https://boardgamegeek.com/xmlapi2/thing?id=${ids.join(',')}`, { auth: true, accept: 'application/xml' });
        if (status === 200 && body.includes('<items')) return parseThings(body);
        if (status === 401) {
            bggRefused('the game details');
            throw Object.assign(new Error('HTTP 401'), { login: true });
        }
        if (attempt >= RETRY_DELAYS_MS.length) throw new Error(`HTTP ${status}`);
        await sleep(RETRY_DELAYS_MS[attempt]);
    }
}

async function main() {
    if (!BGG_API_TOKEN) throw new Error('BGG_API_TOKEN is not set: the XML API needs it');
    const games = targetGames();
    const ids = [...games.keys()];
    const before = { designers: read(DESIGNERS_FILE, {}), bestAt: read(BEST_AT_FILE, {}) };
    const found = new Map();
    console.log(`Game details: ${ids.length} games, ${Math.ceil(ids.length / BATCH)} requests...`);
    for (let start = 0; start < ids.length; start += BATCH) {
        if (start) await sleep(DELAY_MS);
        try {
            for (const thing of await fetchThings(ids.slice(start, start + BATCH))) found.set(thing.id, thing);
        } catch (error) {
            if (error.login) throw error;
            console.log(`  games ${start + 1}-${start + BATCH}: FAILED (${error.message}); keeping previous data`);
        }
    }

    // Only the games still wanted: the rest drop out.
    const designers = {}, bestAt = {};
    const lastUpdated = new Date().toISOString();
    for (const [id, name] of games) {
        const thing = found.get(id);
        if (thing) {
            designers[id] = { name, designers: thing.designers.length ? thing.designers : ['(Uncredited)'], lastUpdated };
            bestAt[id] = { name, bestAt: parsePlayerCounts(thing.best), recommendedAt: parsePlayerCounts(thing.recommended), lastUpdated };
        } else {
            if (before.designers[id]) designers[id] = before.designers[id];
            if (before.bestAt[id]) bestAt[id] = before.bestAt[id];
        }
    }
    console.log(`Done. ${found.size}/${ids.length} games read.`);
    if (ids.length && !found.size) process.exit(1);
    writeFileAtomic(DESIGNERS_FILE, JSON.stringify(designers, null, 2));
    writeFileAtomic(BEST_AT_FILE, JSON.stringify(bestAt, null, 2));
}

if (require.main === module) {
    main().catch(error => { console.error(error.message); process.exit(1); });
}
