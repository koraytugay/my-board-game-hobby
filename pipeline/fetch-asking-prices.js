// fetch-asking-prices.js
// What sellers on the BGG Marketplace, anywhere, ask for each game on your lists to get: Want to Buy, Want in
// Trade, Like to Have, Thinking About. The site compares offers with it ("Good price"). Output: asking-prices.json.
//
// 20 games per request, with BGG_API_TOKEN. A game BGG didn't return keeps its previous data.
//
// Usage:  node fetch-asking-prices.js
const fs = require('fs');
const { data } = require('./lib/paths');
const { parseItems, parseMarketplace } = require('./lib/bgg-xml');
const { BGG_API_TOKEN } = require('./lib/bgg-auth');
const { get } = require('./lib/bgg-http');
const { sleep, writeFileAtomic } = require('./lib/util');

const OUTPUT_FILE = data('asking-prices.json');
const BATCH = 20;
const DELAY_MS = 2000;
const RETRY_DELAYS_MS = [15000, 30000, 60000];

/** The games to get: on a list, and not only as "Don't buy" (wishlist priority 5). */
const wantedIds = xml => [...new Set(parseItems(xml)
    .filter(({ status: s }) => s.own !== '1' && (s.wanttobuy === '1' || s.want === '1' || (s.wishlist === '1' && s.wishlistpriority !== '5')))
    .map(i => i.id))];

async function fetchPrices(ids) {
    for (let attempt = 0; ; attempt++) {
        const { status, body } = await get(`https://boardgamegeek.com/xmlapi2/thing?marketplace=1&id=${ids.join(',')}`, { auth: true, accept: 'application/xml' });
        if (status === 200 && body.includes('<items')) return parseMarketplace(body);
        if (status === 401 || attempt >= RETRY_DELAYS_MS.length) throw new Error(`HTTP ${status}`);
        await sleep(RETRY_DELAYS_MS[attempt]);
    }
}

async function main() {
    if (!BGG_API_TOKEN) throw new Error('BGG_API_TOKEN is not set: the XML API needs it');
    const ids = wantedIds(fs.readFileSync(data('collection.xml'), 'utf8'));
    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8')).games || {}; } catch { /* first run */ }
    const found = {};
    for (let start = 0; start < ids.length; start += BATCH) {
        if (start) await sleep(DELAY_MS);
        try {
            Object.assign(found, await fetchPrices(ids.slice(start, start + BATCH)));
        } catch (error) {
            console.log(`  games ${start + 1}-${start + BATCH}: FAILED (${error.message}); keeping previous data`);
        }
    }
    const read = Object.keys(found).length;
    console.log(`Asking prices: ${read}/${ids.length} games read.`);
    if (ids.length && !read) process.exit(1);
    const games = Object.fromEntries(ids.filter(id => found[id] || previous[id]).map(id => [id, found[id] ?? previous[id]]));
    // One line per game, so a change is easy to read.
    writeFileAtomic(OUTPUT_FILE, `{"updated":"${new Date().toISOString()}","games":{\n${Object.entries(games).map(([id, l]) => `"${id}":${JSON.stringify(l)}`).join(',\n')}\n}}\n`);
}

module.exports = { wantedIds };

if (require.main === module) main().catch(error => { console.error(error.message); process.exit(1); });
