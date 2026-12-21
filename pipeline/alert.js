// The failure email of a workflow job. Sends the specific alert a script left (lib/bgg-auth.js: the BGG
// login expired) if there is one; otherwise, with --failed, the generic "<job> failed" with the run's link.
//   node alert.js "<job name>" [--failed]
const fs = require('fs');
const { spawnSync } = require('child_process');
const path = require('path');
const { ALERT_FILE } = require('./lib/bgg-auth');

const job = process.argv[2] || 'A job';
const failed = process.argv.includes('--failed');
const runUrl = process.env.GITHUB_REPOSITORY
    ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : '';
const send = args => {
    const r = spawnSync(process.execPath, [path.join(__dirname, 'send-email.js'), ...args], { stdio: 'inherit' });
    process.exit(r.status ?? 1);
};

if (fs.existsSync(ALERT_FILE)) {
    const alert = JSON.parse(fs.readFileSync(ALERT_FILE, 'utf8'));
    if (runUrl) alert.text += `\n\nThe run: ${runUrl}`;
    fs.writeFileSync(ALERT_FILE, JSON.stringify(alert));
    send([ALERT_FILE]);
} else if (failed) {
    send(['--subject', `Board games: ${job} failed`, '--text', `${job} failed.${runUrl ? `\n\nThe run: ${runUrl}` : ''}`]);
} else {
    console.log('Nothing to report.');
}
