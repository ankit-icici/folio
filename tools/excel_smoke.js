/* Release gate for the daily Excel (run by .github/workflows/pages.yml after check_release.py):
   cuts the excel core out of relay/Code.gs, runs it against THIS index.html with a made-up
   account, and fails if the app's functions can no longer be cut out, the sums break, or the
   workbook is malformed. Optional: `node tools/excel_smoke.js out-dir` writes the workbook
   files there so they can be zipped and opened in Excel. No real data is used. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const gs = fs.readFileSync(path.join(root, 'relay/Code.gs'), 'utf8');
const a = gs.indexOf('/* ==== excel core'), b = gs.indexOf('/* ==== end excel core ==== */');
if (a < 0 || b < 0) { console.error('EXCEL GATE: excel core markers missing in relay/Code.gs'); process.exit(1); }
const core = new Function(gs.slice(a, b) + '\nreturn {xlCalc_, xlSheets_, xlBook_};')();
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const doc = {
  stocks: {
    s1: {name: 'Infosys Ltd', symbol: 'INFY', pool: 'core', price: 1400, prevClose: 1390},
    s2: {name: 'Reliance Industries', symbol: 'RELIANCE', pool: 'core', price: 2500, prevClose: 2500},
    s3: {name: 'An IPO stock', symbol: 'XYZ', pool: 'ipo', price: 100, prevClose: 100},
    s4: {name: 'Sold out', symbol: 'GONE', pool: 'core', price: 50}
  },
  txns: {
    t1: {stockId: 's1', side: 'buy', qty: 10, price: 1000, date: '2024-01-10', seq: 1},
    t2: {stockId: 's1', side: 'buy', qty: 10, price: 1200, date: '2025-01-10', seq: 2},
    t3: {stockId: 's1', side: 'sell', qty: 5, price: 1500, date: '2025-06-01', seq: 3},
    t4: {stockId: 's2', side: 'buy', qty: 4, price: 2600, date: '2025-02-01', seq: 4},
    t5: {stockId: 's3', side: 'buy', qty: 100, price: 90, date: '2026-01-01', seq: 5},
    t6: {stockId: 's4', side: 'buy', qty: 1, price: 40, date: '2025-01-01', seq: 6},
    t7: {stockId: 's4', side: 'sell', qty: 1, price: 50, date: '2025-02-01', seq: 7}
  },
  mf: {funds: {
    f1: {name: 'Index Fund - Direct Plan - Growth', code: 1, units: 100, inv: 10000, nav: 120, navDate: '26-11-2026'},
    f2: {name: 'Family Fund', code: 2, units: 50, inv: 5000, nav: 90, who: 'HUF'},
    f3: {name: 'Private Fund', code: 3, units: 10, inv: 1000, nav: 110, priv: 1},
    f4: {name: 'Closed Fund', code: 4, units: 0, inv: 0, nav: 10}
  }},
  esops: {grants: {g1: {year: 2023, qty: 100, strike: 2}},
          lots: {l1: {gid: 'g1', qty: 30, fmv: 1000, date: '2025-05-01', perq: 9000},
                 l2: {gid: 'g1', qty: 30, fmv: 1300, date: '2026-06-01', perq: 12000}}},
  savedAt: '2026-11-27T05:30:00.000Z'
};
const quotes = {INFY: {p: 1500, pc: 1480}, RELIANCE: {p: 2400, pc: 2450}, ICICIBANK: {p: 1600, pc: 1580}};
const navs = {1: {nav: 125, prev: 124, date: '26-11-2026'}};

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.error('EXCEL GATE FAIL: ' + m); } };
let c;
try { c = core.xlCalc_(html, doc, quotes, navs); } catch (e) { console.error('EXCEL GATE: ' + e.message); process.exit(1); }
ok(c.stocks.length === 3, 'three live stocks (sold-out one left out), got ' + c.stocks.length);
const inf = c.stocks.find(s => s.symbol === 'INFY');
ok(inf && inf.qty === 15 && Math.abs(inf.inv - 17000) < 1e-6, 'FIFO: 15 Infosys left costing 17000');
ok(inf && inf.price === 1500 && Math.abs(inf.cur - 22500) < 1e-6, "today's price applied");
ok(c.funds.length === 3 && c.funds[0].counted && c.funds[0].nav === 125, 'funds: closed one dropped, fresh NAV applied');
ok(Math.abs(c.fundTot.cur - 12500) < 1e-6, 'fund total counts only your own fund');
ok(c.esop && c.esop.lots.length === 2 && c.esop.price === 1600, 'ESOP lots priced');
for (const v of [c.stockTot.inv, c.stockTot.cur, c.fundTot.inv, c.esop.sum.net, c.esop.sum.pat])
  ok(typeof v === 'number' && isFinite(v), 'figures are numbers');
const files = core.xlBook_(core.xlSheets_(c, '27 Nov 2026, 5:00 PM', '27 Nov 2026, 11:00 AM'));
ok(Object.keys(files).length === 9, 'nine parts in the workbook');
for (const [k, v] of Object.entries(files)) ok(/^<\?xml/.test(v) && !/undefined|NaN/.test(v), 'part ' + k + ' clean');
if (process.argv[2]) for (const [k, v] of Object.entries(files)) {
  const p = path.join(process.argv[2], k); fs.mkdirSync(path.dirname(p), {recursive: true}); fs.writeFileSync(p, v);
}
if (fail) process.exit(1);
console.log('Excel checks passed.');
