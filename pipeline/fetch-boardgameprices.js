// fetch-boardgameprices.js
// Asks BoardGamePrices (https://boardgameprices.co.uk/api/info) who has the games on the Want to Buy, Thinking
// About and Like to Have lists in stock and sends them to Canada: mostly European stores. Output: boardgameprices.json.
//
// Their terms: link back to them, and keep an answer for at least an hour. Their prices change once a night, so
// this runs once a day. They don't say which store an offer is from; the link, through their site, goes there.
//
// Usage:  node fetch-boardgameprices.js
const fs = require('fs');
const { data } = require('./lib/paths');
const { parseListedGames } = require('./fetch-meepletracker');
const { sleep, writeFileAtomic } = require('./lib/util');

const OUTPUT_FILE = data('boardgameprices.json');
const API = 'https://boardgameprices.co.uk/api/info';
const SITE = 'https://koraytugay.github.io/my-board-game-hobby/';
const BATCH = 15;
const DELAY_MS = 2000;
const ATTEMPTS = 3;

/**
 * What's in stock, per BGG id. English editions and ones without a language; French ones only from Canada,
 * marked. Prices and shipping are in CAD; shipping is null when they don't know it.
 */
function selectOffers(items) {
    const games = {};
    for (const item of items) {
        const languages = (item.versions && item.versions.lang) || [];
        const french = languages.length > 0 && !languages.includes('GB');
        if (french && !languages.includes('FR')) continue;
        for (const p of item.prices || []) {
            const price = Number(p.product);
            if (p.stock !== 'Y' || !(price > 0) || (french && p.country !== 'CA')) continue;
            (games[item.external_id] ??= []).push({
                country: p.country, price, shipping: p.shipping_known ? Number(p.shipping) : null, ...(french ? { french: true } : {}), url: p.link
            });
        }
    }
    return games;
}

async function fetchItems(ids) {
    const query = new URLSearchParams({ eid: ids.join(','), sitename: SITE, destination: 'CA', currency: 'CAD', sort: 'CHEAP1', preferred_language: 'GB', locale: 'en' });
    for (let attempt = 1; ; attempt++) {
        try {
            const response = await fetch(`${API}?${query}`, { headers: { 'User-Agent': 'board-game-price-client/1.0' }, signal: AbortSignal.timeout(60000) });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const answer = await response.json();
            if (!Array.isArray(answer.items)) throw new Error('no items in the answer');
            if (answer.currency !== 'CAD') throw new Error(`prices in ${answer.currency}, not CAD`);
            return answer.items;
        } catch (error) {
            if (attempt >= ATTEMPTS) throw error;
            await sleep(attempt * 10000);
        }
    }
}

async function main() {
    const wanted = parseListedGames(fs.readFileSync(data('collection.xml'), 'utf8'));
    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8')).games || {}; } catch { /* first run */ }
    const games = {};
    let failed = 0;
    for (let start = 0; start < wanted.length; start += BATCH) {
        if (start) await sleep(DELAY_MS);
        const batch = wanted.slice(start, start + BATCH);
        try {
            const found = selectOffers(await fetchItems(batch.map(g => g.id)));
            for (const g of batch) games[g.id] = { name: g.name, checked: new Date().toISOString(), offers: found[g.id] || [] };
        } catch (error) {
            failed += batch.length;
            console.warn(`  games ${start + 1}-${start + batch.length}: FAILED (${error.message}); keeping previous data`);
            for (const g of batch) if (previous[g.id]) games[g.id] = previous[g.id];
        }
    }
    if (wanted.length && failed === wanted.length) throw new Error('no games could be read; boardgameprices.json left unchanged');
    writeFileAtomic(OUTPUT_FILE, JSON.stringify({ games }, null, 1) + '\n');
    console.log(`BoardGamePrices: ${wanted.length - failed}/${wanted.length} games read, ${Object.values(games).filter(g => g.offers.length).length} in stock somewhere.`);
}

module.exports = { selectOffers };

if (require.main === module) main().catch(error => { console.error(error.message); process.exit(1); });
