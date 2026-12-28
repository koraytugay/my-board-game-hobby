// Stops a broken fetch from replacing good data: compares each given file in raw/ with the committed
// one, and reports those that lost most of their entries (a site that changed, a blocked request).
//
//   node validate-raw.js <file...>     prints the suspect files, one per line, and exits 1 if there are any
//
// A drop that is still there after ACCEPT_AFTER_DAYS is taken to be real and accepted, so nothing ever
// has to be done by hand. state/shrink.json remembers since when each file has been refused.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseItems } = require('./lib/bgg-xml');

const MIN_BEFORE = 10;      // too few entries to judge
const MIN_SHARE = 0.4;      // at least this share of the entries must still be there
const ACCEPT_AFTER_DAYS = 3;
const STATE = path.join(__dirname, '..', 'state', 'shrink.json');

const sum = (object, count) => Object.values(object || {}).reduce((n, v) => n + count(v), 0);
const json = count => text => count(JSON.parse(text));

/** How many entries each data file holds. Files not listed here aren't checked. */
const COUNTS = {
    'collection.xml': text => parseItems(text).length,
    'availability.json': json(d => sum(d, stores => sum(stores, s => (s.available ? 1 : 0)))),
    'fortrade.json': json(d => sum(d.games, g => g.listers.length)),
    'meepletracker.json': json(d => sum(d.games, g => g.offers.length)),
    'boardgameprices.json': json(d => sum(d.games, g => g.offers.length)),
    'buyers.json': json(d => sum(d.games, g => g.people.length)),
    'people.json': json(d => Object.keys(d.users).length),
    'recommendations.json': json(d => d.recommendations.length),
    'best-at.json': json(d => Object.keys(d).length),
    'designers.json': json(d => Object.keys(d).length),
};

/** Why `after` shouldn't replace `before` (both file contents), or null when it may. */
function problem(name, before, after) {
    const count = COUNTS[name];
    if (!count) return null;
    let now;
    try { now = count(after); } catch (e) { return `cannot be read (${e.message})`; }
    let then;
    try { then = count(before); } catch { return null; }
    return then >= MIN_BEFORE && now < then * MIN_SHARE ? `went from ${then} entries to ${now}` : null;
}

/**
 * Whether to keep refusing a file. `refused` maps a file to when it was first refused, and is updated:
 * a file that looks fine again, or is finally accepted, is forgotten.
 */
function refuse(refused, file, why, now) {
    if (why) {
        refused[file] ??= new Date(now).toISOString();
        if (now - Date.parse(refused[file]) < ACCEPT_AFTER_DAYS * 86_400_000) return true;
    }
    delete refused[file];
    return false;
}

function main(files) {
    let refused = {};
    try { refused = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { /* nothing refused yet */ }
    const before = JSON.stringify(refused);
    for (const file of files) {
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) continue;
        const committed = spawnSync('git', ['show', `HEAD:./${file}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
        if (committed.status !== 0) continue;   // a new file
        const why = problem(path.basename(file), committed.stdout, fs.readFileSync(file, 'utf8'));
        if (!refuse(refused, file, why, Date.now())) continue;
        console.error(`::error::${file} ${why}; keeping the committed version. Accepted by itself if it stays so for ${ACCEPT_AFTER_DAYS} days.`);
        console.log(file);
        process.exitCode = 1;
    }
    if (JSON.stringify(refused) !== before) fs.writeFileSync(STATE, JSON.stringify(refused, null, 2) + '\n');
}

module.exports = { problem, refuse };

if (require.main === module) main(process.argv.slice(2));
