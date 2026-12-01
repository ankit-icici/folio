/* Shared by tools/excel_sync.js and tools/excel_smoke.js. The daily Excel (relay/Code.gs)
   runs a COPY of the app's own sums, generated from index.html by excel_sync.js into the
   "app sums" block of relay/Code.gs. Nothing is fetched or evaluated at run time, so a change
   on GitHub can never run code inside the Google account. excel_smoke.js fails a release
   whenever index.html's versions of these functions differ from the copy. */
const XL_FUNCS = ['ESOP_SYM','POOL2','today','plusYear','heldLong','stockTxns','dayNetOrder',
  'holding','totals','LIVEQ','withHolding','all','mfunds','mfTotals','hufTotals','privTotals',
  'mfCounted','mfPrivate','VEST','esopDefaults','esops','esopLotRate','esopLivePx','esopPx',
  'esopPool','esopSummary','vestedBy','thisYear','esopLots','esopSaleTax','esopVesting'];

/* cut one top-level `function name(...){...}` or `const name=...;` out of the app source */
function grab(src, name){
  const m = new RegExp('\\n(function '+name+'\\(|const '+name+'=)').exec(src);
  if (!m) throw new Error('app function missing from index.html: '+name);
  const i = m.index+1, isFn = m[1].charAt(0)==='f';
  let depth = 0, opened = false, q = null;
  for (let k=i; k<src.length; k++){
    const c = src.charAt(k), n = src.charAt(k+1);
    if (q){ if (c==='\\'){ k++; continue; } if (c===q) q=null; continue; }
    if (c==='/' && n==='*'){ const e = src.indexOf('*/',k+2); if (e<0) break; k = e+1; continue; }
    if (c==='/' && n==='/'){ const e = src.indexOf('\n',k); if (e<0) break; k = e-1; continue; }
    if (c==='"'||c==="'"||c==='`'){ q=c; continue; }
    if (c==='('||c==='{'||c==='['){ depth++; if (c==='{') opened=true; continue; }
    if (c===')'||c==='}'||c===']'){ depth--; if (isFn && opened && depth===0 && c==='}') return src.slice(i,k+1); continue; }
    if (!isFn && depth===0 && c===';') return src.slice(i,k+1);
  }
  throw new Error('could not read app function: '+name);
}

const START = '/* ==== app sums: GENERATED from index.html by `node tools/excel_sync.js` - do not edit by hand ==== */';
const END = '/* ==== end app sums ==== */';
function block(html){
  return START+'\nfunction xlApp_(stocks, txns, meta, idx){\n'+
    XL_FUNCS.map(n => grab(html, n)).join('\n')+
    '\nreturn {ESOP_SYM:ESOP_SYM, POOL2:POOL2, all:all, totals:totals, mfunds:mfunds, mfTotals:mfTotals,'+
    ' hufTotals:hufTotals, privTotals:privTotals, mfCounted:mfCounted, mfPrivate:mfPrivate, esops:esops,'+
    ' esopLots:esopLots, esopSummary:esopSummary, esopVesting:esopVesting};\n}\n'+END;
}
module.exports = {XL_FUNCS, grab, block, START, END};
