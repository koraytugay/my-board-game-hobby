// Removes everything saved about ignored and inactive users (lib/ignored-users.js) from the data files.
// The workflows run it on what they are about to commit; run it yourself after adding a name.
//
// Usage:  node purge-ignored.js [file...]     (no files: all of them)
const fs = require('fs');
const path = require('path');
const { ROOT, data } = require('./lib/paths');
const { ignoredUsers, skippedUsers, purge, PURGED_FILES } = require('./lib/ignored-users');
const { writeFileAtomic } = require('./lib/util');

// Each file keeps the layout its writer gives it.
function format(name, value) {
    if (name === 'feed-archive.json') return JSON.stringify(value);
    if (name === 'tracked-sellers.json') {
        return `[\n${value.map(s => `  { "username": ${JSON.stringify(s.username)}, "userid": ${Number(s.userid)} }`).join(',\n')}\n]\n`;
    }
    return JSON.stringify(value, null, 2) + '\n';
}

function main(args) {
    const all = PURGED_FILES.map(name => name === 'feed-archive.json' ? path.join(ROOT, 'state', name) : data(name));
    const files = args.length ? args.filter(f => PURGED_FILES.includes(path.basename(f))) : all;
    const ignored = ignoredUsers();
    const skipped = skippedUsers();
    for (const file of files) {
        if (!fs.existsSync(file)) continue;
        const name = path.basename(file);
        let value;
        try { value = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }   // validate-raw.js reports it
        const before = JSON.stringify(value);
        // Inactive users may return: they stay tracked (but aren't fetched) and keep their past Feed events
        // (hidden by build-feed.ts), which couldn't be fetched again.
        const keepsInactive = name === 'tracked-sellers.json' || name === 'feed-archive.json';
        const after = purge(name, value, keepsInactive ? skipped : ignored);
        if (JSON.stringify(after) === before) continue;
        writeFileAtomic(file, format(name, after));
        console.log(`Removed ignored users from ${name}`);
    }
}

module.exports = { main };

if (require.main === module) main(process.argv.slice(2));
