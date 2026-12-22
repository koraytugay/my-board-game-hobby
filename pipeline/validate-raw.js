// Stops a broken fetch from replacing good data: compares each given file in raw/ with the committed
// one, and reports those that lost most of their entries (a site that changed, a blocked request).
//
//   node validate-raw.js <file...>     prints the suspect files, one per line, and exits 1 if there are any
//
// ALLOW_SHRINK=1 accepts them, for when the drop is real.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { parseItems } = require('./lib/bgg-xml');

const MIN_BEFORE = 10;      // too few entries to judge
const MIN_SHARE = 0.4;      // at least this share of the entries must still be there

const sum = (object, count) => Object.values(object || {}).reduce((n, v) => n + count(v), 0);
const json = count => text => count(JSON.parse(text));

/** How many entries each data file holds. Files not listed here aren't checked. */
const COUNTS = {
    'collection.xml': text => parseItems(text).length,
    'availability.json': json(d => sum(d, stores => sum(stores, s => (s.available ? 1 : 0)))),
    'sellers.json': json(d => sum(d.sellers, s => s.listings.length)),
    'fortrade.json': json(d => sum(d.games, g => g.listers.length)),
    'meepletracker.json': json(d => sum(d.games, g => g.offers.length)),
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

function main(files) {
    if (process.env.ALLOW_SHRINK === '1') return;
    for (const file of files) {
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) continue;
        const committed = spawnSync('git', ['show', `HEAD:./${file}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
        if (committed.status !== 0) continue;   // a new file
        const why = problem(path.basename(file), committed.stdout, fs.readFileSync(file, 'utf8'));
        if (!why) continue;
        console.error(`::error::${file} ${why}; keeping the committed version.`);
        console.log(file);
        process.exitCode = 1;
    }
}

module.exports = { problem };

if (require.main === module) main(process.argv.slice(2));
