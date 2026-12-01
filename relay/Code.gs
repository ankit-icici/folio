/* ------------------------------------------------------------------------
   Mirror of the Apps Script project HEAD. The web app serves this code minus the
   daily backup email block (added to head 2026-11-27; triggers run head, the web app never calls it)
   (Apps Script deployment "Version 16"; its own `?action=ping` reports v:18 -
   the two counters are unrelated, do not try to make them match).
   The editor is the source of truth: re-read it before changing anything.
   ------------------------------------------------------------------------ */
var FILE_PREFIX='nivesh-acc-';
var BK_FOLDER='Folio Backups';

function json_(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);}
function sha_(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(function(b){b=(b+256)%256;return (b<16?'0':'')+b.toString(16);}).join('');}
function props_(){return PropertiesService.getScriptProperties();}
function cache_(){return CacheService.getScriptCache();}
/* Brute-force guard, per account and per credential.
   A device still holding a PIN that no longer works retries forever (the app
   re-prices every 15s). The old single global counter let one such device lock
   every login out, owner included. Now: each distinct wrong credential counts
   ONCE towards the account's strike count, so a looping stale device costs one
   strike, while someone guessing many different PINs still trips the lock. */
function locked_(u){return Number(cache_().get('fu:'+u)||0)>20;}
function fail_(u,h){
  var c=cache_(), k='fh:'+String(h).slice(0,16);
  var n=Number(c.get(k)||0)+1;
  c.put(k,String(n),1800);
  if(n===1) c.put('fu:'+u,String(Number(c.get('fu:'+u)||0)+1),600);
}
function clearLock(){                      /* run from the editor to unlock at once */
  var c=cache_(); c.remove('fails');
  var ps=props_().getKeys?props_().getKeys():[];
  for(var i=0;i<ps.length;i++) if(ps[i].indexOf('u:')===0) c.remove('fu:'+ps[i].slice(2));
  return 'lock cleared';
}
function normU_(u){u=String(u||'').trim().toLowerCase();return /^[a-z0-9_-]{3,20}$/.test(u)?u:null;}
function auth_(p){
  var u=normU_(p.u), pin=String(p.p||'');
  if(!u||pin.length<4) return {err:'unauthorized'};
  if(locked_(u)) return {err:'locked'};
  var h=sha_(u+':'+pin);
  var rec=props_().getProperty('u:'+u);
  if(!rec){fail_(u,h);return {err:'unauthorized'};}
  if(h===rec) return {u:u,h:rec};
  var g=props_().getProperty('g:'+u);          // advisor key: opens the owner's file, read-only, no esops
  if(g&&h===g) return {u:u,h:rec,guest:true};
  fail_(u,h);return {err:'unauthorized'};
}
function fileFor_(h){
  var name=FILE_PREFIX+h.slice(0,16)+'.json';
  var it=DriveApp.getFilesByName(name);
  return {name:name,f:it.hasNext()?it.next():null};
}
function bkFolder_(){var it=DriveApp.getFoldersByName(BK_FOLDER);return it.hasNext()?it.next():DriveApp.createFolder(BK_FOLDER);}
function snapshot_(h,f){
  try{
    var now=new Date();
    var day=Utilities.formatDate(now,'UTC','yyyy-MM-dd');
    var mon=Utilities.formatDate(now,'UTC','yyyy-MM');
    var fo=bkFolder_();
    var body=null;
    var dname='snap-'+h.slice(0,8)+'-'+day+'.json';
    if(!fo.getFilesByName(dname).hasNext()){
      body=f.getBlob().getDataAsString();
      fo.createFile(dname,body,'application/json');
    }
    var mname='keep-'+h.slice(0,8)+'-'+mon+'.json';
    if(!fo.getFilesByName(mname).hasNext()){
      if(body===null) body=f.getBlob().getDataAsString();
      fo.createFile(mname,body,'application/json');
    }
    var cutoff=new Date(Date.now()-60*86400000);
    var it=fo.getFiles();
    while(it.hasNext()){var g=it.next();var n=g.getName();
      if(n.indexOf('snap-'+h.slice(0,8)+'-')===0){var d=new Date(n.slice(-15,-5));if(!isNaN(d)&&d<cutoff)g.setTrashed(true);}}
  }catch(e){}
}
function quotes_(csv){
  var syms=String(csv||'').split(',').filter(function(s){return s;}).slice(0,60);
  if(!syms.length) return null;
  var out={},missing=[],c=cache_();
  syms.forEach(function(s){var v=c.get('q:'+s);if(v){out[s]=JSON.parse(v);}else{missing.push(s);}});
  if(missing.length){
    var reqs=missing.map(function(s){return {url:'https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(s)+(s.charAt(0)==='^'||s.indexOf('.')>0?'':'.NS')+'?interval=1d&range=5d',muteHttpExceptions:true,headers:{'User-Agent':'Mozilla/5.0'}};});
    try{
      var rs=UrlFetchApp.fetchAll(reqs);
      rs.forEach(function(r,i){
        try{
          var j=JSON.parse(r.getContentText());
          var cl=(j.chart.result[0].indicators.quote[0].close||[]).filter(function(x){return x!=null;});
          if(cl.length>=2){var q={p:Math.round(cl[cl.length-1]*100)/100,pc:Math.round(cl[cl.length-2]*100)/100,t:Date.now()};out[missing[i]]=q;c.put('q:'+missing[i],JSON.stringify(q),30);}
        }catch(err){}
      });
    }catch(err){}
  }
  return out;
}

/* Nothing may quietly vanish. Every section of the document is guarded, not just
   stocks/txns: a save that empties a section, or halves a big one, is refused unless
   the client explicitly forces it (only the in-app restore flows do). Learned the hard
   way - a login path that forgot to load `mf` could have written the funds away with
   the old stocks-only guard waving it through. */
function count_(o,a,b){ var c=o&&o[a]; if(b) c=c&&c[b]; return c?Object.keys(c).length:0; }
function shrunk_(old,inc){
  var S=[['stocks',['stocks']],['txns',['txns']],['mf.funds',['mf','funds']],
         ['mf.txs',['mf','txs']],['mf.sips',['mf','sips']],['mf.swps',['mf','swps']],
         ['esops.grants',['esops','grants']],['esops.lots',['esops','lots']]];
  for(var i=0;i<S.length;i++){
    var p=S[i][1], o=count_(old,p[0],p[1]), n=count_(inc,p[0],p[1]);
    if(o>0&&n===0) return {k:S[i][0],o:o,n:n};
    if(o>=20&&n<o*0.5) return {k:S[i][0],o:o,n:n};
  }
  if(old.history&&!inc.history) return {k:'history',o:1,n:0};
  return null;
}

/* ---- monthly off-Drive backup -------------------------------------------
   Everything else lives in one Google account: the live file, the daily
   snapshots and the monthly archive all sit in this Drive. One email a month
   with the JSON attached puts a copy outside that single point of failure.
   Run setupMonthlyBackup() once from the editor to install the trigger. */
/* Whose files the monthly backup includes. Kept OUT of the code: the repo copy of this
   file is public, and a username is half of a login. The real list lives in the script
   property `backup_users` (set once by setupMonthlyBackup, editable under Project
   Settings -> Script Properties). Leave this empty. */
var BACKUP_USERS = '';

function whoIsBackedUp(){            /* read-only check: who the monthly email covers */
  var who = props_().getProperty('backup_users') || '(nothing configured)';
  Logger.log('backup_users = ' + who);
  return who;
}
function monthlyBackup(){
  var names = String(props_().getProperty('backup_users')||BACKUP_USERS)
                .split(',').map(function(s){return s.trim();}).filter(String);
  var to = Session.getEffectiveUser().getEmail();
  var stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  var atts = [], lines = [];
  for (var i=0;i<names.length;i++){
    var h = props_().getProperty('u:'+names[i]);
    if (!h) { lines.push(names[i]+': no such account'); continue; }
    var ff = fileFor_(h);
    if (!ff.f) { lines.push(names[i]+': no data file yet'); continue; }
    var txt = ff.f.getBlob().getDataAsString(), d = {};
    try { d = JSON.parse(txt); } catch(e){}
    atts.push(Utilities.newBlob(txt, 'application/json', 'Folio-backup-'+names[i]+'-'+stamp+'.json'));
    lines.push(names[i]+': '+count_(d,'stocks')+' stocks, '+count_(d,'txns')+' transactions, '+
               count_(d,'mf','funds')+' funds, '+count_(d,'mf','txs')+' fund transactions, '+
               count_(d,'esops','grants')+' ESOP grants. Last saved '+(d.savedAt||'unknown')+'.');
  }
  if (!atts.length) {                 /* fail loudly: silence must never look like success */
    MailApp.sendEmail({to: to,
      subject: 'Folio backup DID NOT RUN - needs one setting',
      body: 'The monthly Folio backup ran but had nothing to send, so no copy of your\n'+
            'portfolio was made this month.\n\nFix: open the Apps Script project, Project\n'+
            'Settings -> Script Properties, and set `backup_users` to your Folio username\n'+
            '(then run setupMonthlyBackup once). Until then this warning repeats monthly.'});
    return 'nothing to back up - owner warned';
  }
  MailApp.sendEmail({
    to: to,
    subject: 'Folio backup - '+Utilities.formatDate(new Date(),'Asia/Kolkata','MMMM yyyy'),
    body: 'Your monthly Folio backup is attached as JSON.\n\n'+lines.join('\n')+
          '\n\nWhy this email exists: the live file, the daily snapshots and the monthly archive all\n'+
          'sit in this one Google account. This attachment is the copy that survives losing it.\n'+
          'Keep it (or forward it somewhere else) - deleting the email deletes that protection.\n\n'+
          'To restore: open Folio, tap the gear, choose "Use a saved copy", and paste the\n'+
          'contents of the attached file.',
    attachments: atts
  });
  return 'sent to '+to;
}

function setupMonthlyBackup(){
  var t = ScriptApp.getProjectTriggers();
  for (var i=0;i<t.length;i++)
    if (t[i].getHandlerFunction()==='monthlyBackup') ScriptApp.deleteTrigger(t[i]);
  ScriptApp.newTrigger('monthlyBackup').timeBased()
    .onMonthDay(1).atHour(7).inTimezone('Asia/Kolkata').create();
  if (!props_().getProperty('backup_users')) props_().setProperty('backup_users', BACKUP_USERS);
  return 'trigger installed: 1st of every month, about 7am IST';
}

/* ==== excel core (pure: no Google services; also run by tools/excel_smoke.js) ==== */
/* The daily Excel uses the APP'S OWN sums, so the two can never disagree: the live
   index.html is fetched, the functions below are cut out of it by name and run on the
   account document with that day's prices. tools/check_release.py refuses any app release
   that removes or renames one of them, and tools/excel_smoke.js runs the whole path. */
var XL_FUNCS = ['ESOP_SYM','POOL2','today','plusYear','heldLong','stockTxns','dayNetOrder',
  'holding','totals','LIVEQ','withHolding','all','mfunds','mfTotals','hufTotals','privTotals',
  'mfCounted','mfPrivate','VEST','esopDefaults','esops','esopLotRate','esopLivePx','esopPx',
  'esopPool','esopSummary','vestedBy','thisYear','esopLots','esopSaleTax','esopVesting'];

/* cut one top-level `function name(...){...}` or `const name=...;` out of the app source */
function xlGrab_(src, name){
  var m = new RegExp('\\n(function '+name+'\\(|const '+name+'=)').exec(src);
  if (!m) throw new Error('app function missing: '+name);
  var i = m.index+1, isFn = m[1].charAt(0)==='f', depth = 0, opened = false, q = null;
  for (var k=i; k<src.length; k++){
    var c = src.charAt(k), n = src.charAt(k+1);
    if (q){ if (c==='\\'){ k++; continue; } if (c===q) q=null; continue; }
    if (c==='/' && n==='*'){ k = src.indexOf('*/',k+2)+1; continue; }
    if (c==='/' && n==='/'){ k = src.indexOf('\n',k)-1; continue; }
    if (c==='"'||c==="'"||c==='`'){ q=c; continue; }
    if (c==='('||c==='{'||c==='['){ depth++; if (c==='{') opened=true; continue; }
    if (c===')'||c==='}'||c===']'){ depth--; if (isFn && opened && depth===0 && c==='}') return src.slice(i,k+1); continue; }
    if (!isFn && depth===0 && (c===';' || (c==='\n' && opened && src.charAt(k-1)==='}')))
      return src.slice(i,k+1);
  }
  throw new Error('could not read app function: '+name);
}

/* run the app's sums on the document. quotes = {SYM:{p,pc}}, navs = {code:{nav,prev,date}} */
function xlCalc_(html, doc, quotes, navs){
  var code = XL_FUNCS.map(function(n){ return xlGrab_(html, n); }).join('\n');
  var D = JSON.parse(JSON.stringify(doc));
  var stocks = D.stocks||{}, txns = D.txns||{}, meta = {mf:D.mf, esops:D.esops}, idx = {};
  var app = new Function('stocks','txns','meta','idx', code+
    '\nreturn {ESOP_SYM:ESOP_SYM,POOL2:POOL2,all:all,totals:totals,mfunds:mfunds,mfTotals:mfTotals,'+
    'hufTotals:hufTotals,privTotals:privTotals,mfCounted:mfCounted,mfPrivate:mfPrivate,esops:esops,'+
    'esopLots:esopLots,esopSummary:esopSummary,esopVesting:esopVesting,esopOn:function(){'+
    'var e=meta.esops||{};return Object.keys(e.lots||{}).length||Object.keys(e.grants||{}).length;}};')
    (stocks, txns, meta, idx);
  Object.keys(stocks).forEach(function(id){
    var s = stocks[id], v = s.symbol && quotes[s.symbol];
    if (v && v.p > 0){ s.price = v.p; s.prevClose = v.pc || v.p; }
  });
  if (quotes[app.ESOP_SYM]) idx[app.ESOP_SYM] = quotes[app.ESOP_SYM];
  var F = (D.mf && D.mf.funds) || {};
  Object.keys(F).forEach(function(id){
    var f = F[id], v = f.code && navs[f.code];
    if (v && v.nav > 0){ f.nav = v.nav; f.navDate = v.date; if (v.prev > 0) f.prevNav = v.prev; }
  });
  var list = app.all(), st = app.totals(list), mt = app.mfTotals();
  var fresh = list.filter(function(x){ var v = x.s.symbol && quotes[x.s.symbol]; return v && v.p > 0; }).length;
  var priced = list.length;
  var funds = Object.keys(F).map(function(id){ return F[id]; })
    .filter(function(f){ return (+f.units||0) > 0; })
    .map(function(f){
      var u = +f.units||0, nav = +f.nav||0, inv = +f.inv||0, cur = u*nav;
      return {name:f.name, who: f.priv ? 'Private' : (f.who==='HUF' ? 'HUF' : 'You'),
        counted: app.mfCounted(f), units:u, inv:inv, nav:nav, navDate:f.navDate||'', cur:cur,
        pl:cur-inv, plPct: inv>0 ? (cur-inv)/inv*100 : 0};
    })
    .sort(function(a,b){ return (b.counted-a.counted) || (a.who<b.who?-1:a.who>b.who?1:0) || (b.cur-a.cur); });
  var out = {
    stocks: list.map(function(x){ return {name:x.s.name, symbol:x.s.symbol||'',
      group: x.s.pool==='ipo' ? app.POOL2 : 'Core', qty:x.h.qty, avg:x.h.avg, inv:x.h.inv,
      price:x.s.price||0, cur:x.h.cur, pl:x.h.pl, plPct:x.h.plPct, day:x.h.day}; }),
    stockTot: st, fundTot: mt, funds: funds, huf: app.hufTotals(), priv: app.privTotals(),
    freshPrices: fresh, pricedStocks: priced, esop: null
  };
  if (app.esopOn()){
    var E = app.esops(), S = app.esopSummary(), V = app.esopVesting();
    out.esop = {sum:S, lots: app.esopLots().map(function(r){ return {year:r.year, date:r.date,
      qty:r.qty, fmv:r.fmv, value:r.value, gain:r.gain, rate:r.rate, tax:r.tax, net:r.net}; }),
      price:S.cmp, vest: Object.keys(V).sort().map(function(y){ return {year:+y, qty:V[y].q}; }),
      taxCg:E.taxCg, taxLt:E.taxLt};
  }
  return out;
}

/* ---- a small .xlsx writer: inline strings, styles collected as they are used ---- */
function xlEsc_(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
var XL_FMT = {
  text: 0, int: '#,##0', units: '#,##0.000', price: '"₹"#,##0.00', pct: '+0.0"%";-0.0"%";0.0"%"',
  m3: '"₹"#,##0', m5: '"₹"#\\,##\\,##0', m7: '"₹"#\\,##\\,##\\,##0'
};
/* rupees in the Indian way (12,34,567): the grouping a format can show depends on size */
function xlMoneyFmt_(v){ var a = Math.abs(v); return a>=1e7 ? 'm7' : (a>=1e5 ? 'm5' : 'm3'); }
function xlBook_(sheets){
  var fmts = [], xfs = [], xfKey = {};
  function style(fmt, font){
    var key = fmt+'|'+font;
    if (xfKey[key] == null){
      var code = XL_FMT[fmt], id = 0;
      if (code){ var j = fmts.indexOf(code); if (j<0){ fmts.push(code); j = fmts.length-1; } id = 164+j; }
      xfs.push({fmt:id, font:font}); xfKey[key] = xfs.length-1;
    }
    return xfKey[key];
  }
  var FONTS = {n:0, b:1, g:2, r:3, m:4, t:5, h:1};
  function col(n){ var s=''; n++; while(n>0){ var r=(n-1)%26; s=String.fromCharCode(65+r)+s; n=Math.floor((n-1)/26); } return s; }
  var files = {};
  sheets.forEach(function(sh, si){
    var rows = sh.rows.map(function(r, ri){
      return '<row r="'+(ri+1)+'">'+r.map(function(c, ci){
        if (c==null || c==='') return '';
        if (typeof c !== 'object') c = {v:c};
        var ref = col(ci)+(ri+1), font = c.f || 'n';
        if (typeof c.v === 'number' && isFinite(c.v)){
          var fmt = c.k==='money' ? xlMoneyFmt_(c.v) : (!c.k || c.k==='qty') ? (Math.abs(c.v-Math.round(c.v))<1e-9 ? 'int' : 'units') : c.k;
          if (c.sign) font = c.v > 0 ? 'g' : (c.v < 0 ? 'r' : font);
          return '<c r="'+ref+'" s="'+style(fmt,font)+'"><v>'+c.v+'</v></c>';
        }
        return '<c r="'+ref+'" s="'+style('text',font)+'" t="inlineStr"><is><t xml:space="preserve">'+xlEsc_(c.v)+'</t></is></c>';
      }).join('')+'</row>';
    }).join('');
    var cols = '<cols>'+sh.widths.map(function(w,i){ return '<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>'; }).join('')+'</cols>';
    var pane = sh.freeze ? '<pane ySplit="'+sh.freeze+'" topLeftCell="A'+(sh.freeze+1)+'" activePane="bottomLeft" state="frozen"/>' : '';
    files['xl/worksheets/sheet'+(si+1)+'.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"'+(si===0?' tabSelected="1"':'')+'>'+pane+'</sheetView></sheetViews>'+
      cols+'<sheetData>'+rows+'</sheetData>'+
      '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>'+
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  });
  var fontXml = ['<font><sz val="11"/><name val="Calibri"/></font>',
    '<font><b/><sz val="11"/><name val="Calibri"/></font>',
    '<font><sz val="11"/><color rgb="FF177E52"/><name val="Calibri"/></font>',
    '<font><sz val="11"/><color rgb="FFC4423D"/><name val="Calibri"/></font>',
    '<font><sz val="10"/><color rgb="FF7A7A7A"/><name val="Calibri"/></font>',
    '<font><b/><sz val="15"/><name val="Calibri"/></font>'];
  files['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    (fmts.length ? '<numFmts count="'+fmts.length+'">'+fmts.map(function(c,j){ return '<numFmt numFmtId="'+(164+j)+'" formatCode="'+xlEsc_(c)+'"/>'; }).join('')+'</numFmts>' : '')+
    '<fonts count="'+fontXml.length+'">'+fontXml.join('')+'</fonts>'+
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEFEDE6"/><bgColor indexed="64"/></patternFill></fill></fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="'+xfs.length+'">'+xfs.map(function(x){
      var fill = x.font==='h' ? 2 : 0;
      return '<xf numFmtId="'+x.fmt+'" fontId="'+FONTS[x.font]+'" fillId="'+fill+'" borderId="0" xfId="0"'+
        (x.fmt?' applyNumberFormat="1"':'')+' applyFont="1"'+(fill?' applyFill="1"':'')+
        ' applyAlignment="1"><alignment vertical="center"'+(x.font==='h'?' horizontal="center" wrapText="1"':'')+
        (!x.fmt&&x.font!=='h'&&x.font!=='m'&&x.font!=='t'?' wrapText="1"':'')+'/></xf>'; }).join('')+'</cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  files['xl/workbook.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+
    sheets.map(function(sh,i){ return '<sheet name="'+xlEsc_(sh.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>'; }).join('')+'</sheets></workbook>';
  files['xl/_rels/workbook.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
    sheets.map(function(sh,i){ return '<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>'; }).join('')+
    '<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  files['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
    '<Default Extension="xml" ContentType="application/xml"/>'+
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+
    sheets.map(function(sh,i){ return '<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('')+
    '</Types>';
  return files;
}

/* "2025-05-01" or "01-05-2025" -> "1 May 2025" */
function xlDate_(d){
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d||'') || null, y, mo, da;
  if (m){ y=m[1]; mo=+m[2]; da=+m[3]; }
  else { m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(d||''); if (!m) return d||''; y=m[3]; mo=+m[2]; da=+m[1]; }
  return da+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][mo-1]+' '+y;
}
function xlRupee_(v){ var p = String(Math.round(v)), l = p.slice(-3), r = p.slice(0,-3);
  return '\u20b9'+(r ? r.replace(/\B(?=(\d{2})+(?!\d))/g, ',')+','+l : l); }
/* the four tabs, in plain words. `when` is the time the prices were taken (IST text) */
function xlSheets_(c, when, savedAt){
  var M = function(v, f, sign){ return {v:v, k:'money', f:f, sign:sign}; };
  var P = function(v, f){ return {v:v, k:'pct', f:f, sign:true}; };
  var H = function(t){ return {v:t, f:'h'}; };
  var note = function(t){ return [{v:t, f:'m'}]; };
  var ov = [[{v:'Folio · your portfolio', f:'t'}], note('Prices as of '+when+' (IST). Last change saved in Folio: '+savedAt+'.'), [],
    [H('Part'), H('Invested'), H('Value today'), H('Profit or loss'), H('Profit or loss %'), H("Today's change")]];
  var st = c.stockTot, mt = c.fundTot, ti = st.inv+mt.inv, tc = st.cur+mt.cur;
  ov.push(['Stocks', M(st.inv), M(st.cur), M(st.pl,'n',true), P(st.plPct), M(st.day,'n',true)]);
  ov.push(['Mutual funds', M(mt.inv), M(mt.cur), M(mt.pl,'n',true), P(mt.plPct), M(mt.day,'n',true)]);
  ov.push([{v:'Total',f:'b'}, M(ti,'b'), M(tc,'b'), M(tc-ti,'b',true), P(ti>0?(tc-ti)/ti*100:0,'b'), M(st.day+mt.day,'b',true)]);
  ov.push([]); ov.push([{v:'Kept outside the total above, as in the app', f:'b'}]);
  ov.push([H('Part'), H('Invested'), H('Value today'), H('Profit or loss'), H('Profit or loss %'), H('')]);
  if (c.esop){ var S = c.esop.sum;
    ov.push(['ESOP shares (value after tax if sold today)', M(S.grantCost+S.perqTax), M(S.net), M(S.pat,'n',true),
      P(S.grantCost+S.perqTax>0 ? S.pat/(S.grantCost+S.perqTax)*100 : 0), '']); }
  if (c.huf.cur>0) ov.push(['Mutual funds held by the HUF', M(c.huf.inv), M(c.huf.cur), M(c.huf.cur-c.huf.inv,'n',true), P(c.huf.inv>0?(c.huf.cur-c.huf.inv)/c.huf.inv*100:0), '']);
  if (c.priv.cur>0) ov.push(['Private mutual funds', M(c.priv.inv), M(c.priv.cur), M(c.priv.cur-c.priv.inv,'n',true), P(c.priv.inv>0?(c.priv.cur-c.priv.inv)/c.priv.inv*100:0), '']);
  ov.push([]); ov.push(note('Stock prices: today\'s for '+c.freshPrices+' of '+c.pricedStocks+' stocks; any other uses the last price Folio saw.'));
  ov.push(note('Mutual fund prices are published once a day, so they are usually the previous working day\'s.'));

  var sr = [[{v:'Stocks', f:'t'}], note('Prices as of '+when+' (IST). Largest holding first.'), [],
    [H('Stock'), H('Symbol'), H('Group'), H('Shares'), H('Average buy price'), H('Invested'), H('Price today'), H('Value today'), H('Profit or loss'), H('Profit or loss %'), H("Today's change")]];
  c.stocks.forEach(function(x){ sr.push([x.name, x.symbol, x.group, {v:x.qty,k:'qty'}, {v:x.avg,k:'price'}, M(x.inv), {v:x.price,k:'price'}, M(x.cur), M(x.pl,'n',true), P(x.plPct), M(x.day,'n',true)]); });
  sr.push([{v:'Total',f:'b'}, '', '', '', '', M(st.inv,'b'), '', M(st.cur,'b'), M(st.pl,'b',true), P(st.plPct,'b'), M(st.day,'b',true)]);

  var fr = [[{v:'Mutual funds', f:'t'}], note('Funds held by the HUF and private funds are listed but kept out of the total, as in the app.'), [],
    [H('Fund'), H('Held by'), H('Units'), H('Invested'), H('Latest price'), H('Price date'), H('Value today'), H('Profit or loss'), H('Profit or loss %')]];
  c.funds.forEach(function(f){ fr.push([f.name, f.who, {v:f.units,k:'qty'}, M(f.inv), {v:f.nav,k:'price'}, xlDate_(f.navDate), M(f.cur), M(f.pl,'n',true), P(f.plPct)]); });
  fr.push([{v:'Total (your funds in the total)',f:'b'}, '', '', M(mt.inv,'b'), '', '', M(mt.cur,'b'), M(mt.pl,'b',true), P(mt.plPct,'b')]);

  var er = [[{v:'ESOPs', f:'t'}]];
  if (!c.esop) er.push(note('No ESOPs recorded.'));
  else {
    var E = c.esop, S2 = E.sum;
    er.push(note('Price today '+xlRupee_(S2.cmp||0)+' ('+when+' IST). Tax on a sale: '+E.taxCg+'% if held up to a year in the demat, '+E.taxLt+'% after that.'));
    er.push([]);
    er.push([H('Grant'), H('Reached demat on'), H('Shares'), H('Exercise price'), H('Value today'), H('Gain since exercise'), H('Tax rate'), H('Tax if sold today'), H('Value after tax')]);
    E.lots.forEach(function(l){ er.push([String(l.year), l.date ? xlDate_(l.date) : 'not set', {v:l.qty,k:'qty'}, {v:l.fmv,k:'price'}, M(l.value), M(l.gain,'n',true), l.rate+'%', M(l.tax), M(l.net)]); });
    er.push([]);
    er.push([H('Summary'), H('')]);
    er.push(['Shares held', {v:S2.qty,k:'qty'}]);
    er.push(['Value today', M(S2.value)]);
    er.push(['Tax if all sold today (after setting off any losses)', M(S2.cgTax)]);
    er.push([{v:'Value after tax',f:'b'}, M(S2.net,'b')]);
    er.push(['Paid to get them (grant price + tax paid at exercise)', M(S2.grantCost+S2.perqTax)]);
    er.push([{v:'Profit after tax',f:'b'}, M(S2.pat,'b',true)]);
    if (E.vest.length){ er.push([]); er.push([H('Still to vest'), H('Options')]);
      E.vest.forEach(function(v){ er.push([String(v.year), {v:v.qty,k:'qty'}]); }); }
  }
  return [
    {name:'Overview', rows:ov, widths:[44,16,16,16,16,16], freeze:4},
    {name:'Stocks', rows:sr, widths:[34,14,12,10,16,16,14,16,16,14,16], freeze:4},
    {name:'Mutual funds', rows:fr, widths:[52,10,12,16,14,14,16,16,14], freeze:4},
    {name:'ESOPs', rows:er, widths:[44,18,10,15,16,18,10,16,16], freeze:c.esop?4:0}
  ];
}
/* ==== end excel core ==== */

/* The daily Excel: fetch the live app (for its sums) and the day's prices, run the excel core,
   and zip the parts into an .xlsx. No spreadsheet service is used, so no extra permission. */
var XL_APP_URL = 'https://ankit-icici.github.io/folio/index.html';
function excelBlob_(doc, stamp, when, saved){
  var r = UrlFetchApp.fetch(XL_APP_URL+'?x='+Date.now(), {muteHttpExceptions:true});
  if (r.getResponseCode() !== 200) throw new Error('the app could not be read ('+r.getResponseCode()+')');
  var html = r.getContentText();
  var syms = {}, S = doc.stocks || {};
  Object.keys(S).forEach(function(id){ if (S[id].symbol) syms[S[id].symbol] = 1; });
  var es = /\nconst ESOP_SYM="([^"]*)"/.exec(html);
  if (es && es[1] && doc.esops) syms[es[1]] = 1;
  var quotes = quotes_(Object.keys(syms).join(',')) || {};
  var F = (doc.mf && doc.mf.funds) || {}, codes = [], navs = {};
  Object.keys(F).forEach(function(id){ var f = F[id];
    if (f.code && (+f.units||0) > 0 && codes.indexOf(f.code) < 0) codes.push(f.code); });
  var day = function(ms){ return Utilities.formatDate(new Date(ms), 'Asia/Kolkata', 'yyyy-MM-dd'); };
  if (codes.length){
    var rs = UrlFetchApp.fetchAll(codes.map(function(c){ return {url:'https://api.mfapi.in/mf/'+c+
      '?startDate='+day(Date.now()-14*864e5)+'&endDate='+day(Date.now()), muteHttpExceptions:true}; }));
    rs.forEach(function(res, i){ try {
      var d = JSON.parse(res.getContentText()).data || [];
      if (d[0]) navs[codes[i]] = {nav:parseFloat(d[0].nav), prev: d[1] ? parseFloat(d[1].nav) : 0, date:d[0].date};
    } catch(e){} });
  }
  var files = xlBook_(xlSheets_(xlCalc_(html, doc, quotes, navs), when, saved));
  var blobs = Object.keys(files).map(function(k){ return Utilities.newBlob(files[k], 'application/xml', k); });
  return Utilities.zip(blobs, 'Folio-'+stamp+'.xlsx')
    .setContentType('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

/* ---- daily backup email to a second Google account (2026-11-27) -------------
   Every day at about 5 pm IST the whole account file is emailed, as an attachment, to an
   address on a DIFFERENT Google account. The live file, the daily snapshots, the monthly
   archive and the monthly email all sit in this one account; the emailed copies belong to the
   other one and survive losing this one. Sent every day, changed or not (the owner's choice),
   with the date and time in the subject. Chosen over a shared Drive folder plus a second
   script because it has the fewest moving parts and nothing to maintain. The address lives
   only in the script property `daily_to`, never in this file (the repo copy is public).
   Triggers run the project head: no new deployment and no new /exec URL were needed. */
function dailyBackup(){
  var to = props_().getProperty('daily_to');
  var owner = Session.getEffectiveUser().getEmail();
  var names = String(props_().getProperty('backup_users')||BACKUP_USERS)
                .split(',').map(function(s){return s.trim();}).filter(String);
  var now = new Date();
  var when = Utilities.formatDate(now, 'Asia/Kolkata', 'd MMM yyyy, h:mm a');
  var stamp = Utilities.formatDate(now, 'Asia/Kolkata', 'yyyy-MM-dd-HHmm');
  var atts = [], lines = [], bad = [], xlNote = '';
  for (var i=0;i<names.length;i++){
    var h = props_().getProperty('u:'+names[i]);
    var ff = h ? fileFor_(h) : {};
    if (!ff.f) { bad.push(names[i]+': no data file'); continue; }
    var txt = ff.f.getBlob().getDataAsString(), d = null;
    try { d = JSON.parse(txt); } catch(e){}
    if (!d || !(count_(d,'stocks') || count_(d,'mf','funds'))) { bad.push(names[i]+': data file unreadable or empty'); continue; }
    atts.push(Utilities.newBlob(txt, 'application/json', 'Folio-daily-'+stamp+'.json'));
    var savedTxt = d.savedAt&&!isNaN(new Date(d.savedAt)) ? Utilities.formatDate(new Date(d.savedAt),'Asia/Kolkata','d MMM yyyy, h:mm a') : 'unknown';
    try { atts.unshift(excelBlob_(d, stamp, when, savedTxt)); }
    catch (e) { xlNote = 'The Excel copy could not be made today ('+e.message+'). The backup file is attached as usual.'; }
    lines.push(count_(d,'stocks')+' stocks, '+count_(d,'txns')+' transactions, '+
               count_(d,'mf','funds')+' funds, '+count_(d,'mf','txs')+' fund transactions, '+
               count_(d,'esops','grants')+' ESOP grants, '+count_(d,'watch')+' on the watchlist.\n'+
               'Last change saved in Folio: '+(d.savedAt&&!isNaN(new Date(d.savedAt))?Utilities.formatDate(new Date(d.savedAt),'Asia/Kolkata','d MMM yyyy, h:mm a')+' (IST)':'unknown')+'.');
  }
  if (!to || !atts.length || bad.length) {   /* fail loudly: silence must never look like success */
    var msg = {to: to || owner,
      subject: 'Folio backup PROBLEM · '+when,
      body: (!to ? 'No address is set for the daily backup email.\n' : '')+
            (bad.length ? 'Problems:\n'+bad.join('\n')+'\n' : '')+
            (atts.length ? '\nWhat could be read is attached.\n' : '\nNothing could be attached today.\n')+
            '\nFix: in the Apps Script project, Project Settings -> Script Properties, check `daily_to` '+
            '(where this email goes) and `backup_users` (your Folio username).',
      attachments: atts};
    if (to && to !== owner) msg.cc = owner;
    MailApp.sendEmail(msg);
    return 'problem reported';
  }
  MailApp.sendEmail({
    to: to,
    subject: 'Folio backup · '+when+(xlNote ? ' · no Excel today' : ''),
    body: 'Your Folio data as of '+when+' (IST) is attached:\n'+
          (xlNote ? xlNote+'\n' : '- Folio-'+stamp+'.xlsx: easy to read (Overview, Stocks, Mutual funds, ESOPs), with today\'s prices.\n')+
          '- Folio-daily-'+stamp+'.json: the full backup Folio restores from.\n\n'+lines.join('\n')+
          '\n\nWhy this email exists: everything else Folio keeps sits in one Google account. '+
          'This copy lives in a different one, so it survives losing that account. Every day\'s '+
          'email is a complete copy; the newest one holds your latest data.\n\n'+
          'To restore: open Folio, tap the gear, choose "Go back to an earlier version", then '+
          '"Use a copy saved on my device instead", and paste the contents of the attached file.',
    attachments: atts
  });
  return 'sent to the daily address at '+when;
}

/* Run once from the editor, after setting the `daily_to` script property: installs (or
   reinstalls) the trigger - every day, about 5 pm IST - and sends the first email now. */
function setupDailyBackup(){
  if (!props_().getProperty('daily_to')) throw new Error('Set the script property daily_to (where the email goes) first.');
  var t = ScriptApp.getProjectTriggers();
  for (var i=0;i<t.length;i++)
    if (t[i].getHandlerFunction()==='dailyBackup') ScriptApp.deleteTrigger(t[i]);
  ScriptApp.newTrigger('dailyBackup').timeBased()
    .everyDays(1).atHour(17).nearMinute(0).inTimezone('Asia/Kolkata').create();
  return 'trigger: every day, about 5 pm IST; '+dailyBackup();
}

function doGet(e){
  var p=(e&&e.parameter)||{};
  if(p.action==='ping') return json_({ok:true,v:18});
  var a=auth_(p);
  if(a.err) return json_({error:a.err});
  if(p.action==='login') return json_({ok:true,u:a.u,guest:!!a.guest});
  if(p.action==='load'){
    var ff=fileFor_(a.h);
    var d=ff.f?JSON.parse(ff.f.getBlob().getDataAsString()):null;
    if(a.guest&&d){                            /* the advisor view carries neither esops nor private funds */
      delete d.esops;
      if(d.mf&&d.mf.funds){
        var pv={};
        for(var k in d.mf.funds) if(d.mf.funds[k].priv){ pv[k]=1; delete d.mf.funds[k]; }
        if(d.mf.sips) for(var k2 in d.mf.sips) if(pv[d.mf.sips[k2].fid]) delete d.mf.sips[k2];
        if(d.mf.swps) for(var k3 in d.mf.swps){ var w=d.mf.swps[k3];
          if(pv[w.fid]) delete d.mf.swps[k3]; else if(w.to&&pv[w.to]) delete w.to; }
        if(d.mf.txs) for(var k4 in d.mf.txs) if(pv[d.mf.txs[k4].fid]) delete d.mf.txs[k4];
      }
    }
    var res={data:d,t:new Date().toISOString()};
    if(a.guest) res.guest=true;
    if(p.symbols){ var q=quotes_(p.symbols); if(q) res.quotes=q; }
    return json_(res);
  }
  /* market look-ups are public data - the advisor keeps those; only the
     portfolio's own history and every write stay with the owner */
  if(p.action==='snapshots'){
    if(a.guest) return json_({error:'forbidden'});
    var fo=bkFolder_(),it=fo.getFiles(),out=[];
    while(it.hasNext()){var g=it.next();var n=g.getName();if(n.indexOf('snap-'+a.h.slice(0,8)+'-')===0||n.indexOf('keep-'+a.h.slice(0,8)+'-')===0)out.push(n);}
    return json_({snapshots:out.sort()});
  }
  if(p.action==='snapshot'){
    if(a.guest) return json_({error:'forbidden'});
    var key=String(p.day||''); var pre=(key.length===7?'keep-':'snap-');
    var nm=pre+a.h.slice(0,8)+'-'+key+'.json';
    var it2=bkFolder_().getFilesByName(nm);
    return it2.hasNext()?json_({data:JSON.parse(it2.next().getBlob().getDataAsString())}):json_({error:'no_snapshot'});
  }
  if(p.action==='search'){
    var q=String(p.q||'').trim();
    if(q.length<2) return json_({results:[]});
    var Q=q.toUpperCase().replace(/[^A-Z0-9]/g,'');
    var seen={},byRoot={},out=[];
    /* NSE stays bare; a BSE-only listing keeps its .BO so quotes can resolve it */
    function add(sym,nm){
      if(!sym) return;
      var suf=sym.slice(-3);
      if(suf!=='.NS'&&suf!=='.BO') return;
      var root=sym.slice(0,-3), nse=(suf==='.NS'), prev=byRoot[root];
      if(prev&&(prev.nse||!nse)) return;
      var N=String(nm||root).toUpperCase().replace(/[^A-Z0-9]/g,'');
      var sc=0;
      if(root.toUpperCase()===Q) sc+=100;
      if(root.toUpperCase().indexOf(Q)===0) sc+=50;
      if(N.indexOf(Q)===0) sc+=40; else if(N.indexOf(Q)>0) sc+=12;
      if(/ETF|BEES|IETF|AMC-|INDEXFUND/.test(N)) sc-=30;
      if(!nse) sc-=5;
      var rec={s:(nse?root:sym),n:String(nm||root),x:(nse?'':'BSE'),sc:sc,nse:nse};
      if(prev){ for(var i=0;i<out.length;i++) if(out[i]===prev){ out[i]=rec; break; } }
      else out.push(rec);
      byRoot[root]=rec;
    }
    try{
      var u='https://query2.finance.yahoo.com/v1/finance/lookup?query='+encodeURIComponent(q)+'&type=equity&count=30&formatted=false&lang=en-IN&region=IN';
      var j=JSON.parse(UrlFetchApp.fetch(u,{muteHttpExceptions:true,headers:{'User-Agent':'Mozilla/5.0'}}).getContentText());
      var docs=(((j.finance||{}).result||[{}])[0]||{}).documents||[];
      docs.forEach(function(x){ add(String(x.symbol||''), x.shortName||x.longName); });
    }catch(err){}
    if(out.length<3){
      try{
        var u2='https://query1.finance.yahoo.com/v1/finance/search?newsCount=0&quotesCount=25&enableFuzzyQuery=false&region=IN&lang=en-IN&q='+encodeURIComponent(q);
        var j2=JSON.parse(UrlFetchApp.fetch(u2,{muteHttpExceptions:true,headers:{'User-Agent':'Mozilla/5.0'}}).getContentText());
        (j2.quotes||[]).forEach(function(x){ if(x.quoteType==='EQUITY') add(String(x.symbol||''), x.shortname||x.longname); });
      }catch(err){}
    }
    out.sort(function(a,b){return b.sc-a.sc;});
    return json_({results:out.slice(0,12).map(function(x){return {s:x.s,n:x.n,x:x.x};})});
  }
  if(p.action==='quotes'){
    return json_({quotes:quotes_(p.symbols)||{},t:new Date().toISOString()});
  }
  return json_({ok:true});
}
function doPost(e){
  var p=(e&&e.parameter)||{};
  var body={};
  try{body=JSON.parse(e.postData.contents);}catch(err){return json_({error:'bad_json'});}
  if(body.action==='register'){
    var u=normU_(p.u), pin=String(p.p||'');
    if(!u) return json_({error:'bad_username'});
    if(locked_(u)) return json_({error:'locked'});
    if(pin.length<4) return json_({error:'pin_too_short'});
    if(props_().getProperty('u:'+u)) return json_({error:'username_taken'});
    props_().setProperty('u:'+u,sha_(u+':'+pin));
    return json_({ok:true,u:u});
  }
  var a=auth_(p);
  if(a.err) return json_({error:a.err});
  if(a.guest) return json_({error:'forbidden'});  // every write is owner-only
  if(body.action==='setpin'){          /* owner changes their own PIN */
    var np=String(body.np||'');
    if(np.length<4) return json_({error:'pin_too_short'});
    var nh=sha_(a.u+':'+np);
    if(nh===props_().getProperty('u:'+a.u)) return json_({error:'same_pin'});
    if(nh===props_().getProperty('g:'+a.u)) return json_({error:'same_as_advisor'});
    /* the data file and every snapshot are NAMED from the hash of user+pin, so they
       must be renamed in step or the account wakes up empty with its history orphaned */
    var ffp=fileFor_(a.h);
    if(ffp.f) ffp.f.setName(FILE_PREFIX+nh.slice(0,16)+'.json');
    var moved=0;
    try{
      var fo=bkFolder_(), it=fo.getFiles(), op=a.h.slice(0,8), npfx=nh.slice(0,8);
      while(it.hasNext()){
        var g=it.next(), n=g.getName();
        if(n.indexOf('snap-'+op+'-')===0){ g.setName('snap-'+npfx+'-'+n.slice(6+op.length)); moved++; }
        else if(n.indexOf('keep-'+op+'-')===0){ g.setName('keep-'+npfx+'-'+n.slice(6+op.length)); moved++; }
      }
    }catch(e4){}
    props_().setProperty('u:'+a.u, nh);
    return json_({ok:true, snapshotsMoved:moved});
  }
  if(body.action==='setguest'){
    var gp=String(body.gp||'');
    if(!gp){ props_().deleteProperty('g:'+a.u); return json_({ok:true,guest:false}); }
    if(gp.length<4) return json_({error:'pin_too_short'});
    var gh=sha_(a.u+':'+gp);
    if(gh===props_().getProperty('u:'+a.u)) return json_({error:'same_as_owner'});
    props_().setProperty('g:'+a.u,gh);
    return json_({ok:true,guest:true});
  }
  if(body.action==='save'){
    var ff=fileFor_(a.h);
    var inc=body.data||{};
    if(ff.f&&body.force!==true){
      try{
        var old=JSON.parse(ff.f.getBlob().getDataAsString());
        var bad=shrunk_(old,inc);
        if(bad) return json_({error:'suspicious_save',section:bad.k,was:bad.o,now:bad.n});
      }catch(e2){}
    }
    var s=JSON.stringify(inc);
    if(ff.f){snapshot_(a.h,ff.f);ff.f.setContent(s);}
    else{DriveApp.createFile(ff.name,s,'application/json');}
    return json_({saved:true,t:new Date().toISOString()});
  }
  if(body.action==='unregister'){
    var ff2=fileFor_(a.h);
    if(ff2.f) ff2.f.setTrashed(true);
    try{var fo=bkFolder_(),it=fo.getFiles();
      while(it.hasNext()){var g=it.next();var n2=g.getName();if(n2.indexOf('snap-'+a.h.slice(0,8)+'-')===0||n2.indexOf('keep-'+a.h.slice(0,8)+'-')===0)g.setTrashed(true);}}catch(e3){}
    props_().deleteProperty('u:'+a.u);
    return json_({deleted:true});
  }
  return json_({error:'unknown'});
}
