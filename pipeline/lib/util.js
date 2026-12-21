// Small shared helpers for the availability pipeline.
const fs = require('fs');

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function decodeXmlEntities(str) {
    if (!str) return '';
    return str
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/&apos;/g, "'")
        .replace(/&#x27;/g, "'")
        .replace(/&#(\d+);/g, (match, dec) => String.fromCharCode(dec));
}

function cleanName(name) {
    return name.replace(/\([^)]*\)/g, '').replace(/[\u2013\u2014]/g, '-').trim();
}

function extractNumericPrice(priceStr) {
    if (!priceStr) return null;
    const clean = String(priceStr).replace(/,/g, '');
    const match = clean.match(/[0-9]+(?:\.[0-9]+)?/);
    return match ? parseFloat(match[0]) : null;
}

function writeFileAtomic(filePath, data) {
    const tempPath = `${filePath}.tmp.${Date.now()}`;
    fs.writeFileSync(tempPath, data, 'utf8');
    fs.renameSync(tempPath, filePath);
}

// Games whose cached entry is older than maxAgeDays (or has no date), oldest first, at most
// `limit` of them, so a refresh is spread over several runs instead of refetching everything at once.
function staleGames(games, cache, maxAgeDays, limit, now = Date.now()) {
    const cutoff = now - maxAgeDays * 24 * 60 * 60 * 1000;
    const updatedAt = game => Date.parse(cache[game.objectId]?.lastUpdated) || 0;
    return games
        .filter(game => cache[game.objectId] && updatedAt(game) < cutoff)
        .sort((a, b) => updatedAt(a) - updatedAt(b))
        .slice(0, limit);
}

module.exports = { sleep, decodeXmlEntities, cleanName, extractNumericPrice, writeFileAtomic, staleGames };
