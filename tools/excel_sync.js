/* Regenerate the "app sums" block of relay/Code.gs from index.html. Run it whenever
   tools/excel_smoke.js says the app's sums changed, then paste relay/Code.gs into the live
   Apps Script editor (see CLAUDE.md, The daily Excel). */
const fs = require('fs'), path = require('path');
const {block, START, END} = require('./excel_extract');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, process.argv[2] || 'index.html'), 'utf8');
const p = path.join(root, 'relay/Code.gs');
const gs = fs.readFileSync(p, 'utf8');
const a = gs.indexOf(START), b = gs.indexOf(END);
if (a < 0 || b < 0) throw new Error('app sums markers missing in relay/Code.gs');
fs.writeFileSync(p, gs.slice(0, a) + block(html) + gs.slice(b + END.length));
console.log('app sums block regenerated from ' + (process.argv[2] || 'index.html'));
