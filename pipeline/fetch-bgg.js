const fs = require('fs');
const path = require('path');
const { data } = require('./lib/paths');

const { BGG_USER, bggRefused } = require('./lib/bgg-auth');
const { sleep, writeFileAtomic } = require('./lib/util');
const { get } = require('./lib/bgg-http');
const COLLECTION_FILE = data('collection.xml');
const PLAYS_DIR = data('plays');
const CHECKED_FILE = data('collection-checked.json');   // when BGG was last read in full, changed or not

function fetchXmlWithRetry(url, name, maxRetries = 15, delayMs = 20000) {
    return new Promise(async (resolve) => {
        console.log(`Starting fetch for ${name}...`);

        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                const result = await get(url, { auth: true, accept: 'application/xml' });

                if (result.status === 200) {
                    if (result.body.includes('<items') || result.body.includes('<plays')) {
                        console.log(`SUCCESS: ${name} fetched correctly.`);
                        return resolve(result.body);
                    }
                } else if (result.status === 202) {
                    console.log(`BGG is preparing ${name} (202). Sleeping ${delayMs / 1000}s... (Attempt ${attempt}/${maxRetries})`);
                } else if (result.status === 401) {
                    // Not logged in: waiting won't help (lib/bgg-auth.js explains the token).
                    bggRefused('the collection and plays');
                    return resolve(null);
                } else {
                    console.log(`Unexpected status ${result.status} for ${name}.`);
                }
            } catch (err) {
                console.error(`Error during fetch for ${name}:`, err.message);
            }

            if (attempt < maxRetries) {
                await sleep(delayMs);
            }
        }

        console.error(`FAILED: Could not fetch ${name} after ${maxRetries} attempts.`);
        resolve(null);
    });
}

/** <play> elements → { '2026-12': [play, …] }, in BGG's order. The same play twice (a page moved while reading) counts once. */
function playsByMonth(plays) {
    const months = {};
    const seen = new Set();
    for (const play of plays) {
        const [, id] = play.match(/<play\b[^>]*\bid="(\d+)"/) || [];
        const [, month] = play.match(/<play\b[^>]*\bdate="(\d{4}-\d{2})/) || [];
        if (!month || seen.has(id)) continue;
        seen.add(id);
        (months[month] ??= []).push(play);
    }
    return months;
}

/** One file per month. A saved month that has no plays any more is left empty. */
function savePlays(plays) {
    const months = playsByMonth(plays);
    const saved = fs.readdirSync(PLAYS_DIR).filter(f => /^\d{4}-\d{2}\.xml$/.test(f)).map(f => f.slice(0, 7));
    for (const month of new Set([...saved, ...Object.keys(months)])) {
        const list = months[month] ?? [];
        const xml = `<?xml version="1.0" encoding="utf-8"?><plays username="${BGG_USER}" total="${list.length}">\n${list.join('\n')}\n</plays>`;
        writeFileAtomic(path.join(PLAYS_DIR, `${month}.xml`), xml);
    }
    console.log(`Saved ${plays.length} plays in ${Object.keys(months).length} months.`);
}

async function run() {
    console.log(`========================================`);
    console.log(`  BGG Fetcher for user: ${BGG_USER}`);
    console.log(`========================================`);

    // Ensure plays directory exists
    if (!fs.existsSync(PLAYS_DIR)) {
        fs.mkdirSync(PLAYS_DIR, { recursive: true });
    }

    // 1. Fetch Collection Endpoints (wishlist=1 already returns all priorities)
    const collectionEndpoints = [
        { name: 'Wishlist Items', url: `https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(BGG_USER)}&stats=1&wishlist=1` },
        { name: 'Want in Trade Items', url: `https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(BGG_USER)}&stats=1&want=1` },
        { name: 'For Trade Items', url: `https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(BGG_USER)}&stats=1&trade=1` },
        { name: 'Expansions', url: `https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(BGG_USER)}&stats=1&subtype=boardgameexpansion` },
        { name: 'Base Games', url: `https://boardgamegeek.com/xmlapi2/collection?username=${encodeURIComponent(BGG_USER)}&stats=1&subtype=boardgame` }
    ];

    const itemMap = new Map();
    let allEndpointsSucceeded = true;

    for (const endpoint of collectionEndpoints) {
        const xml = await fetchXmlWithRetry(endpoint.url, endpoint.name);
        if (!xml) {
            console.error(`ERROR: Endpoint "${endpoint.name}" failed to fetch.`);
            allEndpointsSucceeded = false;
            break;
        }
        const matches = xml.match(/<item\b[\s\S]*?<\/item>/g) || [];
        for (const item of matches) {
            const idMatch = item.match(/objectid="(\d+)"/);
            if (idMatch) {
                const id = idMatch[1];
                if (!itemMap.has(id) || item.includes('fortrade="1"') || item.includes('wishlist="1"')) {
                    itemMap.set(id, item);
                }
            }
        }
        await sleep(2000);
    }

    if (!allEndpointsSucceeded) {
        throw new Error(`One or more collection endpoints failed to fetch. Preserving existing ${COLLECTION_FILE} without overwriting.`);
    }

    if (itemMap.size > 0) {
        const items = Array.from(itemMap.values());
        const xml = `<?xml version="1.0" encoding="utf-8"?><items totalitems="${items.length}">${items.join('\n')}</items>`;
        writeFileAtomic(COLLECTION_FILE, xml);
        console.log(`Successfully merged ${items.length} unique items into ${COLLECTION_FILE}`);
    } else {
        throw new Error(`Zero collection items retrieved. Preserving existing ${COLLECTION_FILE}.`);
    }

    // 2. Every play, 100 to a page, saved by month. All of them each time: a play can be added to, moved from
    // or corrected in any past month, and it's only a handful of requests.
    const plays = [];
    let playsRead = false;
    for (let page = 1, total = null; ; page++) {
        const xml = await fetchXmlWithRetry(`https://boardgamegeek.com/xmlapi2/plays?username=${encodeURIComponent(BGG_USER)}&page=${page}`, `Plays (page ${page})`);
        if (!xml) break;
        total ??= Number((xml.match(/<plays\b[^>]*\btotal="(\d+)"/) || [])[1]);
        const found = xml.match(/<play\b[\s\S]*?<\/play>/g) || [];
        plays.push(...found);
        if (!found.length) break;       // none at all, or fewer than BGG said: don't replace what's saved
        if (plays.length >= total) { playsRead = true; break; }
        await sleep(2000);
    }
    if (playsRead) savePlays(plays);
    else console.warn('Could not read every play: keeping the saved ones.');

    if (playsRead) writeFileAtomic(CHECKED_FILE, JSON.stringify({ checked: new Date().toISOString() }, null, 2) + '\n');
    console.log('BGG data fetch completed.');
}

module.exports = { playsByMonth };

if (require.main === module) {
    run().catch((err) => {
        console.error('Fatal error in BGG fetcher:', err);
        process.exit(1);
    });
}
