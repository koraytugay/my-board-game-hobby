// fetch-meepletracker.js
// Asks MeepleTracker's public MCP server for the in-stock offers of every game on the Want to Buy,
// Thinking About and Like to Have lists, and saves them to meepletracker.json (shown by
// meepletracker.html and added to the list pages). Want in Trade games are only bought second hand
// (BGG Market), so a game that is only on that list is left out; its other lists keep the tag.
//
// Prices saved are item prices, without shipping or import costs. French editions are left out, as are the
// store matches listed in skipped-matches.js and stores in IGNORED_STORES (common.js).
//
// Usage:  node fetch-meepletracker.js [--limit=N]
const fs = require('fs');
const path = require('path');
const { data } = require('./lib/paths');
const { buildStoreKeyAliases } = require('./store-registry');
const SKIPPED_MATCHES = require('./skipped-matches');
const { isIgnoredStore } = require('./common');

const COLLECTION_FILE = data('collection.xml');
const OUTPUT_FILE = data('meepletracker.json');
const MCP_URL = 'https://mcp.meepletracker.com/mcp';
const COUNTRY = 'CA';
const PAUSE_MS = 1000;
const ATTEMPTS = 3;
const MAX_FAILED_SHARE = 0.5;   // fail the run when more than this share of games could not be checked

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function decodeXmlEntities(text) {
    return text
        .replace(/&#(\d+);/g, (m, code) => String.fromCharCode(code))
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

// Same list rules as api.js: wanttobuy="1", want="1", wishlist priority 4 for Thinking About and 3 for Like to Have.
function parseListedGames(xml) {
    const games = new Map();
    for (const [, attributes, body] of xml.matchAll(/<item\s([^>]*)>([\s\S]*?)<\/item>/g)) {
        if (!/subtype="boardgame(expansion)?"/.test(attributes)) continue;
        const status = (/<status\s([^>]*?)\/?>/.exec(body) || [])[1] || '';
        const has = (name, value = '1') => new RegExp(`(^|\\s)${name}="${value}"`).test(status);
        const lists = [];
        if (has('wanttobuy')) lists.push('wanttobuy');
        if (has('wishlist') && has('wishlistpriority', '4')) lists.push('thinkingabout');
        if (has('wishlist') && has('wishlistpriority', '3')) lists.push('liketohave');
        // Store offers are for games to buy new: Want in Trade alone is not enough.
        if (lists.length === 0) continue;
        if (has('want')) lists.push('wantintrade');
        const id = /objectid="(\d+)"/.exec(attributes)[1];
        const name = decodeXmlEntities(((/<name[^>]*>([^<]*)<\/name>/.exec(body) || [])[1] || `Game #${id}`).trim());
        games.set(id, { id, name, lists });
    }
    return [...games.values()];
}

// A French edition: listed as French (and not also English), marked French in the title, or sold by a store
// in France that states no language.
function isFrenchOffer(offer) {
    const languages = offer.languages || [];
    if (languages.includes('en')) return false;
    if (languages.includes('fr')) return true;
    const title = offer.title || '';
    if (/\b(en|eng|english)\s*[/&+-]\s*(fr|french)\b|\b(fr|french)\s*[/&+-]\s*(en|eng|english)\b|bilingu|multilingu/i.test(title)) return false;
    if (/\bfrench\b|\bfran[cç]aise?\b|[([](fr|vf)[)\]]|[-–|]\s*(FR|VF)\s*$|\b(VF|FR)$/i.test(title)) return true;
    return offer.storeCountry === 'FR' && languages.length === 0;
}

// Offers from a store that skipped-matches.js says to ignore for this game.
function removeSkipped(offers, game, skipped = SKIPPED_MATCHES) {
    const aliases = buildStoreKeyAliases();
    const clean = text => String(text).toLowerCase().replace(/[^a-z0-9]/g, '');
    const storeKey = name => aliases[clean(name)] || clean(name);
    return offers.filter(offer => !skipped.some(([store, entry]) =>
        storeKey(store) === storeKey(offer.store) && (String(entry) === game.id || clean(entry) === clean(game.name))));
}

// In-stock, non-French offers, cheapest item price first, one per store.
function selectOffers(offers) {
    const byStore = new Map();
    for (const offer of offers) {
        if (offer.stock !== 'InStock' || typeof offer.itemPrice !== 'number' || isFrenchOffer(offer) || isIgnoredStore(offer.store)) continue;
        const current = byStore.get(offer.store);
        if (current && current.price <= offer.itemPrice) continue;
        byStore.set(offer.store, {
            store: offer.store,
            country: offer.storeCountry,
            price: offer.itemPrice,
            title: offer.title,
            languages: offer.languages || [],
            url: offer.buyUrl,
            affiliate: Boolean(offer.affiliate),
            lastSeen: offer.lastSeen,
            stale: Boolean(offer.stale)
        });
    }
    return [...byStore.values()].sort((a, b) => a.price - b.price || a.store.localeCompare(b.store));
}

function createClient(url = MCP_URL) {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'User-Agent': 'mcp-client/1.0' };
    let nextId = 1;

    async function send(method, params, isNotification = false) {
        const message = { jsonrpc: '2.0', method, params };
        if (!isNotification) message.id = nextId++;
        const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(message), signal: AbortSignal.timeout(60000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const session = response.headers.get('mcp-session-id');
        if (session) headers['mcp-session-id'] = session;
        let text = (await response.text()).trim();
        if (isNotification) return null;
        if (/^(event|data):/.test(text)) text = text.split('\n').filter(l => l.startsWith('data:')).pop().slice(5);
        const reply = JSON.parse(text);
        if (reply.error) throw new Error(reply.error.message);
        return reply.result;
    }

    return {
        async connect() {
            await send('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'mcp-client', version: '1.0' } });
            await send('notifications/initialized', {}, true);
        },
        async getPrices(gameId) {
            const result = await send('tools/call', { name: 'get_prices', arguments: { game_id: Number(gameId), country: COUNTRY } });
            const text = result.content?.[0]?.text || '';
            if (result.isError) throw new Error(text || 'get_prices failed');
            const data = JSON.parse(text);
            if (!Array.isArray(data.offers)) throw new Error('get_prices returned no offers list');
            return data;
        }
    };
}

function readPrevious() {
    try {
        return JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') console.warn(`Could not read ${OUTPUT_FILE}: ${error.message}`);
        return { games: {} };
    }
}

async function main() {
    const limit = Number((process.argv.find(a => a.startsWith('--limit=')) || '').split('=')[1]) || Infinity;
    const games = parseListedGames(fs.readFileSync(COLLECTION_FILE, 'utf8')).slice(0, limit);
    const previous = readPrevious().games || {};
    const client = createClient();
    await client.connect();

    const results = {};
    let failed = 0;
    for (const [index, game] of games.entries()) {
        let data = null;
        let problem = null;
        for (let attempt = 1; attempt <= ATTEMPTS && !data; attempt++) {
            try {
                data = await client.getPrices(game.id);
            } catch (error) {
                problem = error.message;
                if (attempt < ATTEMPTS) await sleep(attempt * 5000);
            }
        }
        if (data) {
            const offers = removeSkipped(selectOffers(data.offers), game);
            results[game.id] = { name: game.name, lists: game.lists, checked: new Date().toISOString(), pageUrl: data.pageUrl, moreOffers: data.moreOffers || 0, offers };
            console.log(`[${index + 1}/${games.length}] ${game.name}: ${offers.length} in stock`);
        } else {
            failed++;
            // Keep what we knew, with its old check date.
            results[game.id] = { ...(previous[game.id] || { name: game.name, checked: null, offers: [] }), lists: game.lists, error: problem };
            console.warn(`[${index + 1}/${games.length}] ${game.name}: FAILED (${problem})`);
        }
        if (index < games.length - 1) await sleep(PAUSE_MS);
    }

    if (games.length > 0 && failed / games.length > MAX_FAILED_SHARE) {
        throw new Error(`${failed} of ${games.length} games could not be checked; ${path.basename(OUTPUT_FILE)} left unchanged`);
    }
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify({ checked: new Date().toISOString(), country: COUNTRY, currency: 'CAD', games: results }, null, 2) + '\n');
    console.log(`Saved ${games.length} games (${failed} failed) to ${path.basename(OUTPUT_FILE)}`);
}

if (require.main === module) {
    main().catch(error => {
        console.error(error.message);
        process.exit(1);
    });
}

module.exports = { parseListedGames, isFrenchOffer, selectOffers, removeSkipped };
