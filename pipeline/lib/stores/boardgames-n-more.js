// Boardgamesnmore (Montreal) publishes its whole catalogue for automated readers, listed in its robots.txt:
// an index and about 8 files of 1000 products. It is read once per run, at the pace robots.txt asks for,
// and every game is looked up in it.
const { fetchJson } = require('../http');
const { sleep, decodeEntities } = require('../util');
const { findBestShopifyMatch, isFrenchTitle } = require('../matching');

const INDEX_URL = 'https://www.boardgamesnmore.com/ai_feed_index.json';
const CRAWL_DELAY_MS = 30000;
const HEADERS = { 'User-Agent': 'board-game-price-client/1.0' };

const productsIn = file => Array.isArray(file) ? file : Object.values(file || {}).find(v => Array.isArray(v) && typeof v[0] === 'object') || [];

async function loadCatalogue() {
    const index = await fetchJson(INDEX_URL, 0, HEADERS);
    const urls = (index && index.feed_urls) || [];
    if (!urls.length) throw new Error('no catalogue index');
    console.log(`Boardgamesnmore: reading ${urls.length} catalogue files, ${CRAWL_DELAY_MS / 1000}s apart...`);
    const products = [];
    for (const url of urls) {
        await sleep(CRAWL_DELAY_MS);
        const found = productsIn(await fetchJson(url, 0, HEADERS));
        // Half a catalogue would make games look out of stock.
        if (!found.length) throw new Error(`no products in ${url}`);
        products.push(...found);
    }
    return products;
}

/** The game in the catalogue, or null. `stock_status` often says "In Stock" for sold-out products; `availability` is right. */
function findInCatalogue(products, gameName) {
    const match = findBestShopifyMatch(products.map(p => ({ title: decodeEntities(p.name || ''), type: p.primary_category || '', product: p })), gameName);
    if (!match) return null;
    const { price, special, availability, url } = match.product;
    return {
        available: availability === 'in_stock',
        price: `$${Number(special || price).toFixed(2)}`,
        url,
        ...(isFrenchTitle(match.title) ? { french: true } : {})
    };
}

// One read for the whole run. A failed read fails every game's check, which keeps the last known data.
let catalogue = null;
async function checkBoardgamesNMore(gameName) {
    catalogue = catalogue || loadCatalogue();
    return findInCatalogue(await catalogue, gameName);
}

module.exports = { checkBoardgamesNMore, findInCatalogue };
