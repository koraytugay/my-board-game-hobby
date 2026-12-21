const fs = require('fs');
const https = require('https');
const path = require('path');
const { data } = require('./lib/paths');

const COLLECTION_FILE = data('collection.xml');
const RECOMMENDATIONS_FILE = data('recommendations.json');
const BEST_AT_FILE = data('best-at.json');
const { staleGames } = require('./lib/util');
const { parsePlayerCounts } = require('./common');

// BGG's player-count votes keep moving, so entries are refetched after this many days,
// at most REFRESH_PER_RUN of them per run (the pipeline runs twice a day).
const REFRESH_AFTER_DAYS = 60;
const REFRESH_PER_RUN = 40;

const DEFAULT_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json'
};

function writeFileAtomic(filePath, data) {
    const tmpPath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpPath, data, 'utf8');
    fs.renameSync(tmpPath, filePath);
}

function fetchJson(url) {
    return new Promise((resolve) => {
        const u = new URL(url);
        const options = {
            hostname: u.hostname,
            path: u.pathname + u.search,
            headers: DEFAULT_HEADERS,
            timeout: 10000
        };

        const req = https.get(options, (res) => {
            if (res.statusCode !== 200) {
                resolve(null);
                return;
            }
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch {
                    resolve(null);
                }
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve(null);
        });

        req.on('error', () => {
            resolve(null);
        });
    });
}

function getAllTargetGames() {
    const gameMap = new Map();

    // 1. Games from collection.xml (owned games first, then other collection games, excluding Priority 5)
    if (fs.existsSync(COLLECTION_FILE)) {
        const xml = fs.readFileSync(COLLECTION_FILE, 'utf8');
        const items = xml.match(/<item\b[\s\S]*?<\/item>/g) || [];

        // First pass: owned board games (the ones shown on index.html)
        for (const item of items) {
            if (item.includes('wishlistpriority="5"')) continue;
            if (item.includes('subtype="boardgame"') && item.includes('own="1"')) {
                const idMatch = item.match(/objectid="(\d+)"/);
                const nameMatch = item.match(/<name[^>]*>([^<]+)<\/name>/);
                if (idMatch && !gameMap.has(idMatch[1])) {
                    gameMap.set(idMatch[1], {
                        objectId: idMatch[1],
                        name: nameMatch ? nameMatch[1] : `Game #${idMatch[1]}`
                    });
                }
            }
        }

        // Second pass: remaining games from collection.xml
        for (const item of items) {
            if (item.includes('wishlistpriority="5"')) continue;
            const idMatch = item.match(/objectid="(\d+)"/);
            const nameMatch = item.match(/<name[^>]*>([^<]+)<\/name>/);
            if (idMatch && !gameMap.has(idMatch[1])) {
                gameMap.set(idMatch[1], {
                    objectId: idMatch[1],
                    name: nameMatch ? nameMatch[1] : `Game #${idMatch[1]}`
                });
            }
        }
    }

    // 3. Games from recommendations.json
    if (fs.existsSync(RECOMMENDATIONS_FILE)) {
        try {
            const recData = JSON.parse(fs.readFileSync(RECOMMENDATIONS_FILE, 'utf8'));
            const recList = recData.recommendations || [];
            for (const r of recList) {
                if (r.objectId && !gameMap.has(String(r.objectId))) {
                    gameMap.set(String(r.objectId), {
                        objectId: String(r.objectId),
                        name: r.name || `Game #${r.objectId}`
                    });
                }
            }
        } catch (e) {
            console.warn('Could not read recommendations.json:', e.message);
        }
    }

    return Array.from(gameMap.values());
}

function parsePlayerPoll(res) {
    const up = res?.item?.polls?.userplayers;
    return {
        bestAt: parsePlayerCounts(up?.best),
        recommendedAt: parsePlayerCounts(up?.recommended)
    };
}

async function fetchBestAt() {
    console.log('--- Fetching Board Game Best-At Player Counts ---');
    let cache = {};
    if (fs.existsSync(BEST_AT_FILE)) {
        try {
            cache = JSON.parse(fs.readFileSync(BEST_AT_FILE, 'utf8'));
        } catch {
            cache = {};
        }
    }

    const allGames = getAllTargetGames();
    const activeIdSet = new Set(allGames.map(g => String(g.objectId)));

    // Prune entries no longer in collection or recommendations (with safety guard)
    if (allGames.length >= 50) {
        let prunedCount = 0;
        for (const cachedId of Object.keys(cache)) {
            if (!activeIdSet.has(cachedId)) {
                delete cache[cachedId];
                prunedCount++;
            }
        }
        if (prunedCount > 0) {
            console.log(`Pruned ${prunedCount} orphaned game(s) from best-at cache.`);
            writeFileAtomic(BEST_AT_FILE, JSON.stringify(cache, null, 2));
        }
    }

    // Entries saved before recommendedAt was added are fetched again once.
    const missingGames = allGames.filter(g => !cache[g.objectId]
        || !Array.isArray(cache[g.objectId].bestAt)
        || !Array.isArray(cache[g.objectId].recommendedAt));

    const missingIds = new Set(missingGames.map(g => g.objectId));
    const refreshGames = staleGames(allGames.filter(g => !missingIds.has(g.objectId)), cache, REFRESH_AFTER_DAYS, REFRESH_PER_RUN);
    missingGames.push(...refreshGames);

    console.log(`Total target games: ${allGames.length}. Missing from best-at cache: ${missingIds.size}. Refreshing ${refreshGames.length} older than ${REFRESH_AFTER_DAYS} days.`);

    if (missingGames.length === 0) {
        console.log('All games already cached in best-at.json! Zero requests needed.');
        return;
    }

    let fetchedCount = 0;
    for (let i = 0; i < missingGames.length; i++) {
        const game = missingGames[i];

        const res = await fetchJson(`https://api.geekdo.com/api/dynamicinfo?objectid=${game.objectId}&objecttype=thing`);
        if (res && res.item) {
            const { bestAt, recommendedAt } = parsePlayerPoll(res);

            cache[game.objectId] = {
                name: game.name,
                bestAt,
                recommendedAt,
                lastUpdated: new Date().toISOString()
            };
            fetchedCount++;
            if ((i + 1) % 10 === 0 || i === missingGames.length - 1 || bestAt.length > 0) {
                console.log(`[${i + 1}/${missingGames.length}] "${game.name}": Best at ${bestAt.length > 0 ? bestAt.join(', ') : 'None'}, recommended at ${recommendedAt.length > 0 ? recommendedAt.join(', ') : 'None'}`);
            }
        } else {
            console.warn(`  -> Failed to fetch Best At info for "${game.name}" (ID: ${game.objectId}). Will retry on next run.`);
        }

        // Save progress incrementally every 15 games
        if ((i + 1) % 15 === 0 || i === missingGames.length - 1) {
            writeFileAtomic(BEST_AT_FILE, JSON.stringify(cache, null, 2));
        }

        // Polite delay (250ms) between requests
        await new Promise(r => setTimeout(r, 250));
    }

    writeFileAtomic(BEST_AT_FILE, JSON.stringify(cache, null, 2));
    console.log(`Finished fetching Best At player counts. Saved ${fetchedCount} new entries to ${BEST_AT_FILE}.`);
}

fetchBestAt().catch(err => {
    console.error('Fatal error fetching Best At counts:', err);
    process.exit(1);
});
