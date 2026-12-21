// Helpers shared by the pages (loaded as a plain <script> before the others) and the Node
// scripts (require('./common')). Keep it free of DOM and Node APIs.

function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Player-count labels sort as numbers, with 'Solo' as 1.
function playerCountOrder(count) {
    return count === 'Solo' ? 1 : Number(count);
}

// BGG's best-at counts plus the extra ones from game-overrides.json (addBestAt), in player order.
function mergeBestAt(bggBestAt = [], extra = []) {
    return [...new Set([...bggBestAt, ...extra])].sort((a, b) => playerCountOrder(a) - playerCountOrder(b));
}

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

// A game's best and recommended player counts: its best-at.json entry (BGG's poll) plus addBestAt
// from game-overrides.json. A count that is best is also recommended.
function playerCounts(bggEntry, override) {
    const bestAt = mergeBestAt(bggEntry?.bestAt, override?.addBestAt);
    return { bestAt, recommendedAt: mergeBestAt(bggEntry?.recommendedAt, bestAt) };
}

// The game filters shared by the collection and sellers pages. Each is 'all' or the value of its
// <select>: players '3' (supports 3), '1-only'/'2-only' (exactly that), '5' (5 or more);
// bestAt/recommendedAt a count label; playTime 'min-max' minutes; rating a minimum BGG rating ('7' or '7+').
function matchesGameFilters(game, { players = 'all', bestAt = 'all', recommendedAt = 'all', playTime = 'all', rating = 'all' } = {}) {
    if (players !== 'all') {
        const count = parseInt(players, 10);
        if (players.endsWith('-only')) {
            if (game.minPlayers !== count || game.maxPlayers !== count) return false;
        } else if (players === '5') {
            if (game.maxPlayers < 5) return false;
        } else if (count < game.minPlayers || count > game.maxPlayers) {
            return false;
        }
    }
    if (bestAt !== 'all' && !(game.bestAt || []).includes(bestAt)) return false;
    if (recommendedAt !== 'all' && !(game.recommendedAt || []).includes(recommendedAt)) return false;
    if (playTime !== 'all') {
        const [min, max] = playTime.split('-').map(Number);
        if (game.playingTime < min || game.playingTime > max) return false;
    }
    // parseFloat: the collection page's values are like '7+'.
    return rating === 'all' || game.rating >= parseFloat(rating);
}

// Stores whose offers are never shown or saved (MeepleTracker lists them; our own stock check
// does not visit them).
const IGNORED_STORES = ['Spiele-Offensive'];

function isIgnoredStore(name) {
    return IGNORED_STORES.some(store => store.toLowerCase() === String(name || '').trim().toLowerCase());
}

const COVER_PLACEHOLDER = 'https://via.placeholder.com/300x300?text=No+Image';

// The small cover download-images.js makes (images/covers/<id>.jpg) for a game whose full image
// is stored locally: owned and listed games (game.cover, from api.js) and recommended games.
function coverUrl(game) {
    if (game.cover) return game.cover;
    return /^images\/full\//.test(game.image || '') ? `images/covers/${game.objectId}.jpg` : '';
}

// src and fallbacks for a game's box art <img>: the small cover, then the full image, the
// thumbnail and a placeholder, each tried when the one before fails to load.
function coverImgAttrs(game) {
    const [src, ...fallbacks] = [...new Set([coverUrl(game), game.image, game.thumbnail, COVER_PLACEHOLDER].filter(Boolean))];
    return `src="${escapeHtml(src)}" data-fallbacks="${escapeHtml(fallbacks.join('|'))}" onerror="nextImageFallback(this)"`;
}

// The same for an <img> that is already on the page.
function setCoverImage(img, game) {
    const [src, ...fallbacks] = [...new Set([coverUrl(game), game.image, game.thumbnail, COVER_PLACEHOLDER].filter(Boolean))];
    img.dataset.fallbacks = fallbacks.join('|');
    img.onerror = () => nextImageFallback(img);
    img.src = src;
}

function nextImageFallback(img) {
    const [next, ...rest] = (img.dataset.fallbacks || '').split('|').filter(Boolean);
    if (!next) {
        img.onerror = null;
        return;
    }
    img.dataset.fallbacks = rest.join('|');
    img.src = next;
}

if (typeof module !== 'undefined') {
    module.exports = { escapeHtml, playerCountOrder, mergeBestAt, parsePlayerCounts, playerCounts, matchesGameFilters, coverUrl, coverImgAttrs, isIgnoredStore };
}
