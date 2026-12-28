// Reads BGG's XML (a collection, or a page of plays) into plain objects. The one place XML is parsed.
const { XMLParser } = require('fast-xml-parser');

const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseTagValue: false,          // keep "2024" and "0" as the strings BGG sent
    parseAttributeValue: false,
    htmlEntities: true,            // names arrive as "Aeon&#039;s End"
    isArray: name => ['item', 'play', 'rank'].includes(name),
    // BGG is trusted and a whole collection has thousands of entities: the default limits are too low.
    processEntities: { enabled: true, maxTotalExpansions: Infinity, maxExpandedLength: Infinity },
});

const text = node => String((node && typeof node === 'object' ? node['#text'] : node) ?? '').trim();

/** The items of a collection, in the order BGG gave them. */
function parseItems(xml) {
    const root = parser.parse(xml);
    return (root.items?.item ?? root.item ?? []).filter(i => i.objectid).map(i => ({
        id: String(i.objectid),
        objecttype: i.objecttype ?? '',
        subtype: i.subtype ?? '',
        name: text(i.name),
        year: text(i.yearpublished),
        image: text(i.image),
        thumbnail: text(i.thumbnail),
        /** own, want, wanttobuy, wishlistpriority, …: BGG's attributes, "0" / "1". */
        status: i.status || {},
        minPlayers: i.stats?.minplayers,
        maxPlayers: i.stats?.maxplayers,
        playingTime: i.stats?.playingtime,
        myRating: i.stats?.rating?.value,
        average: i.stats?.rating?.average?.value,
        rank: (i.stats?.rating?.ranks?.rank ?? []).find(r => r.type === 'subtype' && r.name === 'boardgame')?.value,
        numplays: text(i.numplays),
        comment: text(i.comment),
        wishlistComment: text(i.wishlistcomment),
        condition: text(i.conditiontext),
    }));
}

/** The logged plays of a plays page. */
function parsePlays(xml) {
    const root = parser.parse(xml);
    return (root.plays?.play ?? []).map(p => {
        const item = [p.item].flat()[0] ?? {};
        return { id: p.id, date: p.date, quantity: p.quantity, length: p.length, gameId: item.objectid ?? '', name: item.name ?? '' };
    });
}

/** "Best with 1, 4–5 players" → [{ min: '1', max: '1' }, { min: '4', max: '5' }]; "8+" counts as 8. */
const parseRanges = summary => [...String(summary ?? '').matchAll(/(\d+)\+?(?:\s*[–-]\s*(\d+))?/g)]
    .map(([, min, max]) => ({ min, max: max ?? min }));

/** The games of a /thing answer: who designed them and the player-count poll's verdict, as ranges. */
function parseThings(xml) {
    return (parser.parse(xml).items?.item ?? []).map(i => {
        const summary = [i['poll-summary'] ?? []].flat().find(p => p.name === 'suggested_numplayers');
        // "recommmendedwith" is how BGG spells it.
        const verdict = key => parseRanges([summary?.result ?? []].flat().find(r => key.test(r.name))?.value);
        return {
            id: String(i.id),
            designers: [i.link ?? []].flat().filter(l => l.type === 'boardgamedesigner').map(l => l.value.trim()).filter(Boolean),
            best: verdict(/^best/),
            recommended: verdict(/^recomm/),
        };
    });
}

/** What people ask for each game on the BGG Marketplace (/thing with marketplace=1): id → listings. */
function parseMarketplace(xml) {
    return Object.fromEntries((parser.parse(xml).items?.item ?? []).map(i => [String(i.id), [i.marketplacelistings?.listing ?? []].flat().map(l => ({
        price: Number(l.price?.value), currency: l.price?.currency ?? '', listed: new Date(l.listdate?.value).toISOString().slice(0, 10),
    })).filter(l => l.price > 0)]));
}

module.exports = { parseItems, parsePlays, parseThings, parseMarketplace };
