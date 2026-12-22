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

module.exports = { parseItems, parsePlays };
