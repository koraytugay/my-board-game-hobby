const test = require('node:test');
const assert = require('node:assert');
const { authHeaders } = require('../lib/bgg-auth');

const both = { token: 't', cookie: 'c' };

test('the XML API gets the token, or the login without one', () => {
    const url = 'https://boardgamegeek.com/xmlapi2/user?name=sam';
    assert.deepStrictEqual(authHeaders(url, both), { Authorization: 'Bearer t', 'User-Agent': 'bgg-xml-client/1.0' });
    assert.deepStrictEqual(authHeaders(url, { token: '', cookie: 'c' }), { Cookie: 'c' });
    assert.deepStrictEqual(authHeaders(url, { token: '', cookie: '' }), {});
});

test('the website API gets the login, never the token', () => {
    assert.deepStrictEqual(authHeaders('https://boardgamegeek.com/api/collections?pageid=2', both), { Cookie: 'c' });
    assert.deepStrictEqual(authHeaders('https://boardgamegeek.com/api/collections', { token: 't', cookie: '' }), {});
});

test('no other host gets either', () => {
    assert.deepStrictEqual(authHeaders('https://api.geekdo.com/xmlapi2/user', both), {});
    assert.deepStrictEqual(authHeaders('https://boardgamegeek.com.example.com/xmlapi2/user', both), {});
});
