// fetch-fortrade.js
// For every game on the "Want in Trade" or "Want to Buy" list, finds the BGG users who have that game marked "For Trade"
// and keeps the ones in the configured country (Canada by default). Output: fortrade.json.
//
// Uses BGG's public collections endpoint (no login). It rate-limits hard, so requests are slow and
// retried; a game whose fetch fails keeps its previous data instead of being overwritten.
//
// BGG only serves the first 50 listers (newest first) without a login: page 2+ answers HTTP 401. So it
// asks boardgamegeek.com (where the login cookie belongs, as the website does) with BGG_PASSWORD, the
// bggpassword login cookie (see lib/bgg-auth.js). If page 2 is still refused, the game is saved as
// incomplete ("50+") and the job emails that the login expired.
//
// Usage:  node fetch-fortrade.js [--country=CA] [--ids=448740,228452]
const fs = require('fs');
const { data } = require('./lib/paths');

const COLLECTION_FILE = data('collection.xml');
const OUTPUT_FILE = data('fortrade.json');
const { parseItems } = require('./lib/bgg-xml');
const { sleep, writeFileAtomic } = require('./lib/util');
const { getJson } = require('./lib/bgg-http');
const { bggRefused } = require('./lib/bgg-auth');
const { ignoredUsers } = require('./lib/ignored-users');

const PAGE_SIZE = 50;
const MAX_PAGES = 10;           // 500 listers per game is plenty
const PAGE_DELAY_MS = 4000;     // pause between pages / games
const RETRY_DELAYS_MS = [8000, 20000, 45000, 90000];

// Games marked "Want in Trade" (want="1") or "Want to Buy" (wanttobuy="1") in collection.xml,
// the same games the For Trade page shows.
function parseWantInTradeGames(xml) {
    return parseItems(xml)
        .filter(i => (i.subtype === 'boardgame' || i.subtype === 'boardgameexpansion') && (i.status.want === '1' || i.status.wanttobuy === '1'))
        .map(i => ({ id: i.id, name: i.name || i.id }));
}

// One API listing -> the compact record the page needs.
function toLister(item) {
    const user = item.user || {};
    const text = key => (item.textfield && item.textfield[key] && item.textfield[key].value) || '';
    return {
        username: user.username || '',
        city: (user.city || '').trim(),
        state: (user.state || '').trim(),
        country: user.country || '',
        condition: String(text('conditiontext')).trim(),
        comment: String(text('comment')).trim(),
        updated: item.status_tstamp || item.lastmodified || item.tstamp || ''
    };
}

function summarize(items, countryCode, complete, reportedTotal, ignored = ignoredUsers()) {
    const listers = items.filter(i => i.status && i.status.fortrade !== false && i.user && i.user.username
        && !ignored.has(i.user.username.toLowerCase()));
    return {
        total: Math.max(listers.length, Number(reportedTotal) || 0),
        noCountry: listers.filter(i => !i.user.isocountry).length,
        complete,
        listers: listers.filter(i => i.user.isocountry === countryCode).map(toLister)
    };
}

async function fetchPage(id, page, status = 'fortrade') {
    const url = `https://boardgamegeek.com/api/collections?ajax=1&objectid=${id}&objecttype=thing&status=${status}&pageid=${page}&showcount=${PAGE_SIZE}`;
    for (let attempt = 0; ; attempt++) {
        try {
            const data = await getJson(url, { auth: true });
            return { items: Array.isArray(data.items) ? data.items : [], total: data.config && data.config.numitems };
        } catch (error) {
            const permanent = error.status === 401 || error.status === 403;   // retrying will not help
            if (permanent || attempt >= RETRY_DELAYS_MS.length) throw error;
            console.log(`    page ${page} failed (${error.message}); retrying in ${RETRY_DELAYS_MS[attempt] / 1000}s`);
            await sleep(RETRY_DELAYS_MS[attempt]);
        }
    }
}

// Every collection entry we can get for a game with that status (fortrade, want, wanttobuy). Throws if page 1
// fails; a later page failing returns what we have, complete=false. total is BGG's own count (config.numitems).
async function fetchGameListings(id, { status = 'fortrade', maxPages = MAX_PAGES } = {}) {
    const items = [];
    let total = 0;
    for (let page = 1; page <= maxPages; page++) {
        let batch;
        try {
            batch = await fetchPage(id, page, status);
        } catch (error) {
            if (page === 1) throw error;
            if (error.status === 401) bggRefused('the traders and buyers after the first 50', { login: true });
            console.log(`    page ${page} refused (${error.message}): keeping the first ${items.length}`);
            return { items, total, complete: false };
        }
        total = batch.total || total;
        items.push(...batch.items);
        if (batch.items.length < PAGE_SIZE) return { items, total, complete: true };
        await sleep(PAGE_DELAY_MS);
    }
    return { items, total, complete: false };
}

async function main() {
    const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=')[1];
    const countryCode = (arg('country') || 'CA').toUpperCase();
    const onlyIds = arg('ids') ? new Set(arg('ids').split(',')) : null;

    const games = parseWantInTradeGames(fs.readFileSync(COLLECTION_FILE, 'utf8')).filter(g => !onlyIds || onlyIds.has(g.id));
    let previous = {};
    try { previous = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8')).games || {}; } catch (e) { /* first run */ }

    const result = { country: countryCode, updated: new Date().toISOString(), games: { ...previous } };
    // Drop games that are no longer on the Want in Trade list.
    const currentIds = new Set(parseWantInTradeGames(fs.readFileSync(COLLECTION_FILE, 'utf8')).map(g => g.id));
    for (const id of Object.keys(result.games)) if (!currentIds.has(id)) delete result.games[id];

    console.log(`Checking For Trade listers (${countryCode}) for ${games.length} games...`);
    let failed = 0;
    for (const [index, game] of games.entries()) {
        try {
            const { items, total, complete } = await fetchGameListings(game.id);
            result.games[game.id] = { ...summarize(items, countryCode, complete, total), checked: new Date().toISOString() };
            const s = result.games[game.id];
            console.log(`[${index + 1}/${games.length}] ${game.name}: ${s.total}${complete ? '' : '+'} for trade, ${s.listers.length} in ${countryCode}`);
        } catch (error) {
            failed++;
            console.log(`[${index + 1}/${games.length}] ${game.name}: FAILED (${error.message}); keeping previous data`);
        }
        result.updated = new Date().toISOString();
        writeFileAtomic(OUTPUT_FILE, JSON.stringify(result, null, 2) + '\n');
        await sleep(PAGE_DELAY_MS);
    }

    console.log(`Done. ${games.length - failed}/${games.length} games updated.`);
    // Only fail the workflow if nothing worked (BGG blocking us); partial success is still committed.
    if (games.length > 0 && failed === games.length) process.exit(1);
}

module.exports = { parseWantInTradeGames, summarize, toLister, fetchGameListings, PAGE_DELAY_MS };

if (require.main === module) {
    main().catch(error => { console.error(error); process.exit(1); });
}
