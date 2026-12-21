// MeepleTracker: picking listed games, filtering offers, and deciding what to email.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parseListedGames, isFrenchOffer, selectOffers, removeSkipped } = require('../fetch-meepletracker');

test('games from the buying lists are picked, names decoded; Want in Trade alone is left out', () => {
    const item = (id, status, subtype = 'boardgame') =>
        `<item objecttype="thing" objectid="${id}" subtype="${subtype}"><name sortindex="1">Aeon&#039;s ${id}</name><status ${status} /></item>`;
    const xml = item(1, 'wanttobuy="1" want="1"') + item(2, 'wishlist="1" wishlistpriority="4"') + item(3, 'wishlist="1" wishlistpriority="3"')
        + item(4, 'want="0" wanttobuy="0" wanttoplay="1"') + item(5, 'want="1"', 'boardgameaccessory')
        + item(6, 'want="1" wanttobuy="0"');
    assert.deepEqual(parseListedGames(xml), [
        { id: '1', name: "Aeon's 1", lists: ['wanttobuy', 'wantintrade'] },
        { id: '2', name: "Aeon's 2", lists: ['thinkingabout'] },
        { id: '3', name: "Aeon's 3", lists: ['liketohave'] }
    ]);
});

test('French editions are recognised', () => {
    const french = [{ languages: ['fr'] }, { title: 'Happy City (Fr)' }, { title: 'Kronologic [french]' }, { title: 'Illusion VF' },
        { title: 'BLINK', storeCountry: 'FR' }];
    const other = [{ title: 'The Duke', storeCountry: 'CA' }, { languages: ['en', 'fr'] }, { title: 'Game (EN/FR)' },
        { title: 'From the Moon' }, { languages: ['en'], storeCountry: 'FR' }];
    french.forEach(o => assert.equal(isFrenchOffer(o), true, JSON.stringify(o)));
    other.forEach(o => assert.equal(isFrenchOffer(o), false, JSON.stringify(o)));
});

test('offers: in stock only, one per store, cheapest item price first regardless of shipping', () => {
    const offer = (store, itemPrice, total, stock = 'InStock') => ({ store, storeCountry: 'CA', itemPrice, total, stock, title: 'Game' });
    const picked = selectOffers([offer('A', 30, 31), offer('B', 20, 99), offer('A', 25, 40), offer('C', 1, 2, 'OutOfStock')]);
    assert.deepEqual(picked.map(o => [o.store, o.price]), [['B', 20], ['A', 25]]);
});

test('skipped matches are dropped by store alias and game name or id', () => {
    const offers = [{ store: 'La Pioche' }, { store: 'J&J Cards & Collectibles' }, { store: '401 Games' }];
    const kept = removeSkipped(offers, { id: '7', name: "Hadrian's Wall" }, [['laPioche', "Hadrian's Wall"], ['J&J Cards', '7']]);
    assert.deepEqual(kept, [{ store: '401 Games' }]);
});

test('offers from ignored stores are left out', () => {
    const offer = store => ({ store, storeCountry: 'DE', stock: 'InStock', itemPrice: 30, buyUrl: 'u', title: 'T', languages: ['en'] });
    assert.deepEqual(selectOffers([offer('Spiele-Offensive'), offer('Philibert')]).map(o => o.store), ['Philibert']);
});
