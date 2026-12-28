// Plain GET requests for BGG and its APIs, shared by the fetchers. (The store checks use lib/http.js,
// which also follows redirects and backs off.)
const https = require('https');
const { authHeaders } = require('./bgg-auth');

const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

/** { status, body, headers }, never rejects: status 0 with an error for a timeout or a network failure.
 *  auth: identify us to BGG, with the API token or the login (lib/bgg-auth.js). */
function get(url, { auth = false, accept = 'application/json', userAgent = USER_AGENT, timeout = 30000 } = {}) {
    return new Promise(resolve => {
        const headers = { 'User-Agent': userAgent, 'Accept': accept, ...(auth ? authHeaders(url) : {}) };
        const req = https.get(url, { headers, timeout }, res => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', chunk => { body += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
            res.on('error', error => resolve({ status: 0, body: '', error }));
        });
        req.on('timeout', () => req.destroy(new Error('timeout')));
        req.on('error', error => resolve({ status: 0, body: '', error }));
    });
}

/** The parsed JSON. Throws on anything but a 200 with JSON; the error carries the status. */
async function getJson(url, options) {
    const { status, body, error } = await get(url, options);
    if (error) throw error;
    if (status !== 200) throw Object.assign(new Error(`HTTP ${status}`), { status });
    try { return JSON.parse(body); } catch { throw new Error('response was not JSON'); }
}

/** The parsed JSON, or null when it couldn't be had. */
const getJsonOrNull = (url, options) => getJson(url, options).catch(() => null);

module.exports = { USER_AGENT, get, getJson, getJsonOrNull };
