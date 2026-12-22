// Makes public/covers/<id>.jpg (longest side 500 px) for every game the site shows that has no cover
// yet: the collection, the recommendations and the games tracked sellers list. The original image is
// downloaded, shrunk in memory and thrown away, so the repo only holds the small covers.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { data, COVERS_DIR } = require('./lib/paths');

const COVER_SIZE = 500;
const BATCH = 5;
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(data(file), 'utf8')); } catch { return fallback; }
}

/** Every game id with the image to make its cover from. */
function wantedImages() {
    const images = new Map();
    const xml = fs.existsSync(data('collection.xml')) ? fs.readFileSync(data('collection.xml'), 'utf8') : '';
    for (const m of xml.matchAll(/<item objecttype="thing" objectid="(\d+)"[^>]*>([\s\S]*?)<\/item>/g)) {
        if (m[2].includes('wishlistpriority="5"')) continue; // "don't buy": never shown
        const image = /<image>([^<]+)<\/image>/.exec(m[2])?.[1].trim();
        if (image) images.set(m[1], image);
    }
    for (const r of readJson('recommendations.json', {}).recommendations ?? []) {
        const image = r.highResUrl || r.coverUrl;
        if (r.objectId && image && !images.has(String(r.objectId))) images.set(String(r.objectId), image);
    }
    for (const [id, g] of Object.entries(readJson('seller-games.json', {}))) {
        if (g.image && !images.has(id)) images.set(id, g.image);
    }
    return images;
}

async function makeCover(url, dest) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const input = Buffer.from(await res.arrayBuffer());
    await sharp(input)
        .rotate()
        .resize(COVER_SIZE, COVER_SIZE, { fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 76, mozjpeg: true })
        .toFile(dest);
}

async function run() {
    fs.mkdirSync(COVERS_DIR, { recursive: true });
    const missing = [...wantedImages()].filter(([id]) => !fs.existsSync(path.join(COVERS_DIR, `${id}.jpg`)));
    console.log(`Covers to make: ${missing.length}`);
    let made = 0;
    let failed = 0;
    for (let i = 0; i < missing.length; i += BATCH) {
        await Promise.all(missing.slice(i, i + BATCH).map(async ([id, url]) => {
            try {
                await makeCover(url, path.join(COVERS_DIR, `${id}.jpg`));
                made++;
            } catch (e) {
                failed++;
                console.error(`No cover for ${id} (${url}): ${e.message}`);
            }
        }));
    }
    // A failed cover isn't fatal: the site falls back to BGG's image.
    console.log(`Made ${made} cover(s)${failed ? `, ${failed} failed` : ''}.`);
}

run().catch(e => { console.error(e); process.exit(1); });
