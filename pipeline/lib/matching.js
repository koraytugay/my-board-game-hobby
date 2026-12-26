// Decides whether a store product title is the BGG game we are looking for.
const { decodeEntities, cleanName } = require('./util');

function stripDescriptors(str) {
    return (str || '')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/\b(board\s*game|card\s*game|dice\s*game|party\s*game|base\s*game|core\s*game|core\s*box|core\s*set|starter\s*set|new\s*release|pre-?order|hobby\s*edition|english(\s*edition)?|french(\s*edition)?|fran[cç]ais|anglais|bilingual|multilingual|2nd\s*edition|second\s*edition|3rd\s*edition|third\s*edition|edizione(\s*(italiana|inglese|tedesca|francese|spagnola))?|gioco\s*da\s*tavolo)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^the\s+/i, '');   // stores often drop a leading "The"
}

// "Forage: A 9 card game" -> "Forage: 9 card game": stores often drop the article that opens a title or subtitle.
function dropArticles(str) {
    return str.replace(/(^|:\s*|\s-\s*)(the|an?)\s+/gi, '$1');
}

function normalizeTitle(str) {
    return (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/&|\band\b/g, ' ')   // "Draw & Write" == "Draw and Write" == "Draw Write" (URL slugs drop the &)
        .replace(/[^a-z0-9]/g, '');
}

function isMatch(bggName, shopifyProduct) {
    if (!bggName || !shopifyProduct) return false;
    const shopifyTitle = decodeEntities(shopifyProduct.title || '');
    const shopifyType = shopifyProduct.type || '';
    
    const cleanBgg = cleanName(bggName) || '';

    // 1. Check product type: filter out obvious non-game categories
    const lowerType = shopifyType.toLowerCase();
    const disallowedTypes = ['diecast', 'model', 'accessory', 'accessories', 'paint', 'sleeve', 'sleeves', 'insert', 'organizer', 'organiser', 'playmat', 'mat', 'dice', 'token', 'tokens', 'tcg', 'booster', 'singles', 'single', 'acrylic', 'miniature', 'miniatures', 'puzzle', 'puzzles'];
    if (disallowedTypes.some(type => lowerType.includes(type))) {
        return false;
    }

    // 2. Filter out keywords in Shopify title that are NOT in BGG title
    const disallowedKeywords = ['diecast', 'die-cast', '1/32', '1/24', '1/18', 'keyring', 'plush', 'action figure', 'pop! vinyl', 'insert', 'organizer', 'organiser', 'playmat', 'promo', 'paint', 'sleeves', 'token', 'coins', 'upgrade', 'expansion', 'booster', 'tcg', 'sleeved', 'sleeve-pack', 'acrylic-tokens', 'puzzle', 'puzzles', '1000pc', '1000pcs', '1000-piece', '1000 piece', 'dry erase', 'dry-erase'];
    for (const kw of disallowedKeywords) {
        if (shopifyTitle.toLowerCase().includes(kw) && !cleanBgg.toLowerCase().includes(kw)) {
            return false;
        }
    }

    const strippedBgg = stripDescriptors(cleanBgg);
    const strippedShopify = stripDescriptors(shopifyTitle);

    // 3. Exact match after stripping store descriptors, with or without opening articles
    // (both, because titles made from URL slugs have no ":" or "-" to find a subtitle's article by)
    if (normalizeTitle(strippedBgg) === normalizeTitle(strippedShopify) ||
        normalizeTitle(dropArticles(strippedBgg)) === normalizeTitle(dropArticles(strippedShopify))) {
        return true;
    }

    // 4. A title with a subtitle that matches as written (stripping can treat the two sides differently)
    return cleanBgg.includes(':') && normalizeTitle(cleanBgg) === normalizeTitle(shopifyTitle);
}

/** A French edition, going by its title. Titles that also say English (or bilingual) aren't. */
function isFrenchTitle(title) {
    const text = decodeEntities(title || '');
    if (/\b(en|eng|english|ang|anglais)\s*[/&+-]\s*(fr|french|fran[cç]ais)\b|\b(fr|french|fran[cç]ais)\s*[/&+-]\s*(en|eng|english|ang|anglais)\b|bilingu|multilingu/i.test(text)) return false;
    return /\bfrench\b|\bfran[cç]aise?\b|[([](fr|vf)[)\]]|[-–|]\s*(FR|VF)\s*$|\b(VF|FR)$/i.test(text);
}

/** The product that is this game: an English edition when there is one, else a French one. */
function findBestShopifyMatch(products, gameName) {
    if (!products || !Array.isArray(products) || products.length === 0) return null;
    const french = products.filter(p => isFrenchTitle(p.title));
    return bestMatch(products.filter(p => !french.includes(p)), gameName) || bestMatch(french, gameName);
}

function bestMatch(products, gameName) {
    const cleanBgg = cleanName(gameName);
    const nBgg = normalizeTitle(cleanBgg);
    
    // 1. Exact normalized match first
    const exact = products.find(p => normalizeTitle(cleanName(decodeEntities(p.title || ''))) === nBgg);
    if (exact) return exact;

    // 2. isMatch filter
    return products.find(p => isMatch(gameName, p)) || null;
}

module.exports = { stripDescriptors, normalizeTitle, isMatch, isFrenchTitle, findBestShopifyMatch };
