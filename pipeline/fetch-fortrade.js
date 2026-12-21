// fetch-fortrade.js
// For every game on the "Want in Trade" or "Want to Buy" list, finds the BGG users who have that game marked "For Trade"
// and keeps the ones in the configured country (Canada by default). Output: fortrade.json.
//
// Uses BGG's public collections endpoint (no login). It rate-limits hard, so requests are slow and
// retried; a game whose fetch fails keeps its previous data instead of being overwritten.
//
// BGG only serves the first 50 listers (newest first) without a login: page 2+ answers HTTP 401. With
// BGG_PASSWORD set (the bggpassword login cookie, see lib/bgg-auth.js) it logs in and gets every page;
// otherwise a game with more than 50 listers is saved as incomplete ("50+").
//
// Usage:  node fetch-fortrade.js [--country=CA] [--ids=448740,228452]
const fs = require('fs');
const path = require('path');
const { data } = require('./lib/paths');
const https = require('https');

const COLLECTION_FILE = data('collection.xml');
const OUTPUT_FILE = data('fortrade.json');
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const { BGG_PASSWORD, bggCookie, bggRefused } = require('./lib/bgg-auth');
const PAGE_SIZE = 50;
const MAX_PAGES = 10;           // 500 listers per game is plenty
const PAGE_DELAY_MS = 4000;     // pause between pages / games
const RETRY_DELAYS_MS = [8000, 20000, 45000, 90000];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function decodeEntities(text) {
    return text
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// Games marked "Want in Trade" (want="1") or "Want to Buy" (wanttobuy="1") in collection.xml,
// the same games the For Trade page shows.
function parseWantInTradeGames(xml) {
    const games = [];
    for (const m of xml.matchAll(/<item\b([^>]*)>([\s\S]*?)<\/item>/g)) {
        const attrs = m[1];
        const body = m[2];
        const subtype = (attrs.match(/subtype="([^"]*)"/) || [])[1];
        const id = (attrs.match(/objectid="(\d+)"/) || [])[1];
        if (!id || (subtype !== 'boardgame' && subtype !== 'boardgameexpansion')) continue;
        if (!/<status\b[^>]*\b(want|wanttobuy)="1"/.test(body)) continue;
        const name = (body.match(/<name\b[^>]*>([^<]*)<\/name>/) || [])[1];
        games.push({ id, name: name ? decodeEntities(name) : id });
    }
    return games;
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

function summarize(items, countryCode, complete, reportedTotal) {
    const listers = items.filter(i => i.status && i.status.fortrade !== false && i.user && i.user.username);
    return {
        total: Math.max(listers.length, Number(reportedTotal) || 0),
        noCountry: listers.filter(i => !i.user.isocountry).length,
        complete,
        listers: listers.filter(i => i.user.isocountry === countryCode).map(toLister)
    };
}

async function getJson(url) {
    try {
        return await getJsonOnce(url);
    } catch (e) {
        // With a token, a 401 means BGG refused it: the email says how to renew it. Without one, page 2+
        // answering 401 is expected (only the first 50 traders are public).
        if (e.status === 401 && BGG_PASSWORD) bggRefused('the traders (only the first 50 per game without a login)');
        throw e;
    }
}

function getJsonOnce(url) {
    return new Promise((resolve, reject) => {
        const headers = { 'User-Agent': USER_AGENT, 'Accept': 'application/json' };
        if (bggCookie()) headers['Cookie'] = bggCookie();
        const req = https.get(url, { headers, timeout: 30000 }, res => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode !== 200) {
                    const error = new Error(`HTTP ${res.statusCode}`);
                    error.status = res.statusCode;
                    error.permanent = res.statusCode === 401 || res.statusCode === 403;   // retrying will not help
                    return reject(error);
                }
                try { resolve(JSON.parse(data)); } catch (e) { reject(new Error('response was not JSON')); }
            });
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', reject);
    });
}

async function fetchPage(id, page) {
    const url = `https://api.geekdo.com/api/collections?ajax=1&objectid=${id}&objecttype=thing&status=fortrade&pageid=${page}&showcount=${PAGE_SIZE}`;
    for (let attempt = 0; ; attempt++) {
        try {
            const data = await getJson(url);
            return { items: Array.isArray(data.items) ? data.items : [], total: data.config && data.config.numitems };
        } catch (error) {
            if (error.permanent || attempt >= RETRY_DELAYS_MS.length) throw error;
            console.log(`    page ${page} failed (${error.message}); retrying in ${RETRY_DELAYS_MS[attempt] / 1000}s`);
            await sleep(RETRY_DELAYS_MS[attempt]);
        }
    }
}

// Every For Trade listing we can get for a game. Throws if page 1 fails; a later page failing returns what we
// have, complete=false. total is BGG's own count of listers (config.numitems).
async function fetchGameListings(id) {
    const items = [];
    let total = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
        let batch;
        try {
            batch = await fetchPage(id, page);
        } catch (error) {
            if (page === 1) throw error;
            return { items, total, complete: false };
        }
        total = batch.total || total;
        items.push(...batch.items);
        if (batch.items.length < PAGE_SIZE) return { items, total, complete: true };
        await sleep(PAGE_DELAY_MS);
    }
    return { items, total, complete: false };
}

function writeFileAtomic(filePath, data) {
    const tmpPath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpPath, data, 'utf8');
    fs.renameSync(tmpPath, filePath);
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

module.exports = { parseWantInTradeGames, summarize, toLister };

if (require.main === module) {
    main().catch(error => { console.error(error); process.exit(1); });
}
