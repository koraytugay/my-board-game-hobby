// The two ways BGG knows us.
//
// BGG_API_TOKEN is the XML API token: everything under /xmlapi2/ (collections, plays, users, games).
// BGG_PASSWORD is the login cookie, for the website's own API: without it BGG serves only the first page
// of a game's traders, and it doesn't take the token there. Without a token the cookie is also sent to
// the XML API, which accepts it for collections and plays but not for users.
//
// Both can be in .env at the root of the repo (not committed); variables already set win.
//
// BGG_PASSWORD is not the BGG password: it is the value of the `bggpassword` cookie BGG sets after you
// log in (a long random token). BGG can expire it; then page 2 of a game's traders answers 401 and
// bggRefused() leaves an alert for alert.js to email, with the steps to get a new one.
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./paths');

const ENV_FILE = path.join(ROOT, '.env');
if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const BGG_USER = process.env.BGG_USER || 'koraytugay';
const BGG_PASSWORD = (process.env.BGG_PASSWORD || '').trim();
const BGG_API_TOKEN = (process.env.BGG_API_TOKEN || '').trim();
// With the token we say we're a script: BGG's Cloudflare answers 403 to one that claims to be Chrome.
const API_USER_AGENT = 'bgg-xml-client/1.0';
const ALERT_FILE = path.join(__dirname, '..', 'runlogs', 'alert.json');

/** The Cookie header value, or '' without a token. */
function bggCookie() {
    return BGG_PASSWORD ? `bggusername=${BGG_USER}; bggpassword=${BGG_PASSWORD}` : '';
}

/** The headers that identify us to this URL. The token goes to the XML API only, the cookie to
 *  boardgamegeek.com only. */
function authHeaders(url, { token = BGG_API_TOKEN, cookie = bggCookie() } = {}) {
    const { origin, pathname } = new URL(url);
    if (origin !== 'https://boardgamegeek.com') return {};
    if (token && pathname.startsWith('/xmlapi2/')) return { Authorization: `Bearer ${token}`, 'User-Agent': API_USER_AGENT };
    return cookie ? { Cookie: cookie } : {};
}

/** Whether we can read collections and plays: with the token, or else the login. */
const canReadXml = () => !!(BGG_API_TOKEN || BGG_PASSWORD);

/** BGG answered 401: leaves the "update the token" (or login) alert, once per run.
 *  login: the request used the login cookie, not the token (the website's own API). */
function bggRefused(where, { login = !BGG_API_TOKEN } = {}) {
    console.error(`BGG refused us (401) for ${where}.`);
    if (fs.existsSync(ALERT_FILE)) return;
    fs.mkdirSync(path.dirname(ALERT_FILE), { recursive: true });
    if (!login) {
        fs.writeFileSync(ALERT_FILE, JSON.stringify({
            subject: 'Board games: BGG refused the API token, update BGG_API_TOKEN',
            text: [
                `BGG refused the XML API token for ${where}. It may have been revoked or replaced.`,
                '',
                'To fix it:',
                '1. Get the current token from your application on boardgamegeek.com.',
                '2. GitHub: the repo → Settings → Secrets and variables → Actions → BGG_API_TOKEN → Update, and paste it.',
                '3. Actions → Run now → Run workflow → collection, to check it works.',
                '',
                'Until then the collection and plays on the site stay as they were.',
            ].join('\n'),
        }, null, 2));
        return;
    }
    const missing = !BGG_PASSWORD;
    fs.writeFileSync(ALERT_FILE, JSON.stringify({
        subject: missing ? 'Board games: BGG_PASSWORD is not set' : 'Board games: BGG login expired, update BGG_PASSWORD',
        text: [
            missing
                ? `BGG needs a login for ${where}, and the BGG_PASSWORD secret is empty.`
                : `BGG refused the saved login for ${where}. The login token in the BGG_PASSWORD secret has probably expired (or you changed your BGG password).`,
            '',
            'To fix it:',
            '1. Log in on boardgamegeek.com in your browser.',
            '2. Open the developer tools (Cmd+Option+I) → Application → Cookies → https://boardgamegeek.com.',
            '3. Copy the value of the "bggpassword" cookie (just the value, not the name).',
            '4. GitHub: the repo → Settings → Secrets and variables → Actions → BGG_PASSWORD → Update, and paste it.',
            '5. Actions → Run now → Run workflow → traders, to check it works.',
            '',
            'Until then only the first 50 traders and buyers of each game are read.',
        ].join('\n'),
    }, null, 2));
}

module.exports = { BGG_USER, BGG_PASSWORD, BGG_API_TOKEN, ALERT_FILE, bggCookie, authHeaders, canReadXml, bggRefused };
