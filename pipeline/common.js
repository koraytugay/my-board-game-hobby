// Helpers shared by the fetchers.

// One list of BGG's player-count poll ("best" or "recommended": [{ min, max }]) as labels.
function parsePlayerCounts(ranges) {
    const counts = [];
    for (const range of Array.isArray(ranges) ? ranges : []) {
        const min = parseInt(range.min, 10);
        const max = parseInt(range.max, 10);
        if (isNaN(min) || isNaN(max)) continue;
        for (let count = min; count <= max; count++) {
            const label = count === 1 ? 'Solo' : String(count);
            if (!counts.includes(label)) counts.push(label);
        }
    }
    return counts;
}

// Stores whose offers are never shown or saved (MeepleTracker lists them; our own stock check
// does not visit them).
const IGNORED_STORES = ['Spiele-Offensive'];

function isIgnoredStore(name) {
    return IGNORED_STORES.some(store => store.toLowerCase() === String(name || '').trim().toLowerCase());
}

module.exports = { parsePlayerCounts, isIgnoredStore };
