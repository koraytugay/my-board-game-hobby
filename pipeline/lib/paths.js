// Where the pipeline reads and writes its data: the repo's raw/ folder (DATA_DIR overrides it), and
// public/covers for the 600 px covers the site shows.
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'raw');
const COVERS_DIR = path.join(ROOT, 'public', 'covers');

module.exports = { ROOT, DATA_DIR, COVERS_DIR, data: file => path.join(DATA_DIR, file) };
