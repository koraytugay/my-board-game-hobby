// fetch-last-seen.js
// For every BGG user in the data (sellers, traders, buyers), saves when BGG last saw them, then removes
// those not seen for 3 months (lib/ignored-users.js). Output: last-seen.json.
//
// The date is <lastlogin> in the XML user API, which answers 401 to the login cookie (BGG_PASSWORD) and
// probably needs an XML API token. Until we have one the jobs don't run this (see activity.yml).
// The jobs that fetch users run this before committing, new users first; each user is
// asked again after RECHECK_DAYS, so someone who comes back reappears with the next fetch.
// A user whose date couldn't be read is kept.
//
// Usage:  node fetch-last-seen.js
const fs = require('fs');
const { data } = require('./lib/paths');
const { bggCookie } = require('./lib/bgg-auth');
const { get } = require('./lib/bgg-http');
const { sleep, writeFileAtomic } = require('./lib/util');
const { skippedUsers, isInactive } = require('./lib/ignored-users');
const purgeIgnored = require('./purge-ignored');

const OUTPUT_FILE = data('last-seen.json');
const RECHECK_DAYS = 7;
const BUDGET_MINUTES = Number(process.env.LAST_SEEN_MINUTES) || 60;   // the rest wait for the next run
const DELAY_MS = 5000;
const RETRY_DELAYS_MS = [30000, 60000, 120000];

const read = (name, fallback) => { try { return JSON.parse(fs.readFileSync(data(name), 'utf8')); } catch { return fallback; } };

/** Every BGG user the data names, keyed in lower case. */
function usernames() {
    const names = [
        ...Object.values(read('fortrade.json', {}).games || {}).flatMap(g => g.listers.map(l => l.username)),
        ...Object.values(read('buyers.json', {}).games || {}).flatMap(g => g.people.map(p => p.username)),
        ...Object.values(read('availability.json', {})).flatMap(stores => (stores.bggMarket?.listings || []).map(l => l.seller)),
    ];
    return new Map(names.filter(Boolean).map(n => [n.toLowerCase(), n]));
}

/** <lastlogin value="2024-01-14"/> → '2024-01-14', or null. */
const parseLastSeen = xml => (xml.match(/<lastlogin value="(\d{4}-\d{2}-\d{2})"/) || [])[1] || null;

async function lastSeen(username) {
    const url = `https://boardgamegeek.com/xmlapi2/user?name=${encodeURIComponent(username)}`;
    for (let attempt = 0; ; attempt++) {
        const { status, body } = await get(url, { cookie: true, accept: 'application/xml' });
        if (status === 200 && body.includes('<user')) return parseLastSeen(body);
        if (status === 401 || status === 403) throw Object.assign(new Error(`HTTP ${status}`), { login: true });
        if (attempt >= RETRY_DELAYS_MS.length) throw new Error(`HTTP ${status}`);
        await sleep(RETRY_DELAYS_MS[attempt]);
    }
}

async function main() {
    if (!bggCookie()) throw new Error('BGG_PASSWORD is not set: BGG only tells "Last Seen" to a logged-in user');
    const users = read('last-seen.json', {}).users || {};
    const known = new Map(Object.keys(users).map(n => [n.toLowerCase(), n]));
    const skipped = skippedUsers();
    const stale = name => Date.now() - Date.parse(users[known.get(name)]?.checked || 0) > RECHECK_DAYS * 86400000;
    // Inactive users are purged from the data, so they are only in last-seen.json: ask about them again too.
    const all = new Map([...known, ...usernames()]);
    const todo = [...all.keys()].filter(n => !skipped.has(n) && stale(n))
        .sort((a, b) => (users[known.get(a)]?.checked || '').localeCompare(users[known.get(b)]?.checked || ''));

    const deadline = Date.now() + BUDGET_MINUTES * 60000;
    console.log(`Last seen: ${todo.length} users to check...`);
    let done = 0, failed = 0;
    for (const key of todo) {
        if (Date.now() > deadline) break;
        const name = all.get(key);
        try {
            const seen = await lastSeen(name);
            users[known.get(key) || name] = { lastSeen: seen, checked: new Date().toISOString() };
            done++;
            console.log(`[${done + failed}/${todo.length}] ${name}: ${seen || 'unknown'}${isInactive(seen) ? ' (inactive)' : ''}`);
            writeFileAtomic(OUTPUT_FILE, JSON.stringify({ users }, null, 2) + '\n');
        } catch (error) {
            if (error.login) throw new Error(`BGG refused the user API (${error.message}). It doesn't take the login cookie; it probably needs an XML API token.`);
            failed++;
            console.log(`  ${name}: FAILED (${error.message})`);
        }
        await sleep(DELAY_MS);
    }

    const inactive = Object.values(users).filter(u => isInactive(u.lastSeen)).length;
    console.log(`Done. ${done} checked, ${failed} failed, ${todo.length - done - failed} left; ${inactive} inactive.`);
    purgeIgnored.main([]);
    if (failed && !done) process.exit(1);
}

module.exports = { parseLastSeen };

if (require.main === module) {
    main().catch(error => { console.error(error.message); process.exit(1); });
}
