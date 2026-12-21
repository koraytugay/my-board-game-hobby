// The BGG login cookie. BGG answers 401 to the collection and plays API without a login, and serves
// only the first page of a game's traders.
//
// BGG_PASSWORD is not the BGG password: it is the value of the `bggpassword` cookie BGG sets after you
// log in (a token like ic6updhg…). BGG can expire it; then every request answers 401 and
// bggRefused() leaves an alert for alert.js to email, with the steps to get a new one.
const fs = require('fs');
const path = require('path');

const BGG_USER = process.env.BGG_USER || 'koraytugay';
const BGG_PASSWORD = (process.env.BGG_PASSWORD || '').trim();
const ALERT_FILE = path.join(__dirname, '..', 'runlogs', 'alert.json');

/** The Cookie header value, or '' without a token. */
function bggCookie() {
    return BGG_PASSWORD ? `bggusername=${BGG_USER}; bggpassword=${BGG_PASSWORD}` : '';
}

/** BGG refused the login (401): leaves the "update the token" alert, once per run. */
function bggRefused(where) {
    console.error(`BGG refused the login (401) for ${where}.`);
    if (fs.existsSync(ALERT_FILE)) return;
    const missing = !BGG_PASSWORD;
    fs.mkdirSync(path.dirname(ALERT_FILE), { recursive: true });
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
            '5. Actions → Run now → Run workflow → collection, to check it works.',
            '',
            'Until then the collection, plays and traders on the site stay as they were.',
        ].join('\n'),
    }, null, 2));
}

module.exports = { BGG_USER, BGG_PASSWORD, ALERT_FILE, bggCookie, bggRefused };
