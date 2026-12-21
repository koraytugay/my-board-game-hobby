// For Trade crawler: picking the Want in Trade games and reducing API listings to Canadian listers.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseWantInTradeGames, summarize } = require('../fetch-fortrade');

test('only boardgames marked want="1" or wanttobuy="1" are picked, names decoded', () => {
    const xml = `<items>
      <item objecttype="thing" objectid="1" subtype="boardgame"><name sortindex="1">Aeon&#039;s End</name><status own="0" want="1" /></item>
      <item objecttype="thing" objectid="2" subtype="boardgame"><name>Owned</name><status own="1" want="0" /></item>
      <item objecttype="thing" objectid="3" subtype="boardgameaccessory"><name>Sleeves</name><status want="1" /></item>
      <item objecttype="thing" objectid="4" subtype="boardgame"><name>Buy Only</name><status own="0" want="0" wanttobuy="1" /></item>
    </items>`;
    assert.deepEqual(parseWantInTradeGames(xml), [{ id: '1', name: "Aeon's End" }, { id: '4', name: 'Buy Only' }]);
});

const listing = (username, isocountry, extra = {}) => ({
    status: { fortrade: true },
    status_tstamp: '2026-11-01 10:00:00',
    user: { username, isocountry, country: isocountry === 'CA' ? 'Canada' : 'Elsewhere', city: ' Toronto ', state: 'Ontario' },
    textfield: { conditiontext: { value: 'Like new' }, comment: { value: null } },
    ...extra
});

test('summarize keeps only listers from the country and counts the rest', () => {
    const s = summarize([listing('a', 'CA'), listing('b', 'US'), listing('c', '')], 'CA', true);
    assert.equal(s.total, 3);
    assert.equal(s.noCountry, 1);
    assert.equal(s.complete, true);
    assert.deepEqual(s.listers, [{
        username: 'a', city: 'Toronto', state: 'Ontario', country: 'Canada',
        condition: 'Like new', comment: '', updated: '2026-11-01 10:00:00'
    }]);
});

test('listings no longer marked for trade are ignored', () => {
    const gone = listing('x', 'CA', { status: { fortrade: false } });
    assert.equal(summarize([gone], 'CA', true).total, 0);
});

test('the total comes from BGG’s own count when we only saw the first page', () => {
    const s = summarize([listing('a', 'CA')], 'CA', false, 453);
    assert.equal(s.total, 453);
    assert.equal(s.complete, false);
});
