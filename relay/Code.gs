/* ------------------------------------------------------------------------
   Mirror of the Apps Script project HEAD, which is also what the web app serves
   (Apps Script deployment "Version 19"; its own `?action=ping` reports v:21 -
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

/* The official fund prices, straight from AMFI, for the last NAV_DAYS days, or for the NAV_DAYS
   around `at` (yyyy-mm-dd) when that is older: {from,to,shut:[days],navs:{code:[{date:'dd-mm-yyyy',
   nav:'..'} newest first]}}. `shut` = days on which the market had no prices, a holiday: about 600
   schemes report then against 8,700 on a working day, and it counts only once a later day is out in
   full. AMFI's file holds every scheme in the country (about 1 MB a day), so it is read in pieces
   side by side and only the codes asked for are kept, for half an hour. All pieces or nothing: a
   missing piece would read as days without a price. null = AMFI did not answer properly. */
var NAV_DAYS=15;
function amfiNavs_(csv,at){
  var seen={}, codes=String(csv||'').split(',').filter(function(s){
    return /^\d{4,7}$/.test(s)&&!seen[s]&&(seen[s]=1); }).slice(0,60);
  if(!codes.length) return null;
  var back=0;                                                       /* the window ends this many days ago */
  if(/^\d{4}-\d\d-\d\d$/.test(at||'')) back=Math.max(0,Math.floor((Date.now()-Date.parse(at+'T00:00:00+05:30'))/864e5)-7)||0;
  if(back>9000) return null;
  var fmt=function(n,f){ return Utilities.formatDate(new Date(Date.now()-(back+n)*864e5),'Asia/Kolkata',f); };
  var from=fmt(NAV_DAYS-1,'yyyy-MM-dd'), to=fmt(0,'yyyy-MM-dd'), out={}, shut=[], miss=[], c=cache_();
  codes.forEach(function(k){ var v=c.get('av:'+from+':'+k); if(v){ v=JSON.parse(v); out[k]=v.r; shut=v.s; } else miss.push(k); });
  if(miss.length){
    var reqs=[], got={}, n={};
    for(var hi=NAV_DAYS-1; hi>=0; hi-=5) reqs.push({muteHttpExceptions:true,
      url:'https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt='+fmt(hi,'dd-MMM-yyyy')+'&todt='+fmt(Math.max(hi-4,0),'dd-MMM-yyyy')});
    var days=[]; for(var d=NAV_DAYS-1; d>=0; d--) days.push([fmt(d,'yyyy-MM-dd'),fmt(d,'dd-MMM-yyyy'),fmt(d,'EEE')]);
    try{
      var rs=UrlFetchApp.fetchAll(reqs);
      for(var i=0;i<rs.length;i++){
        if(rs[i].getResponseCode()!==200) return null;
        var txt=rs[i].getContentText(), part=amfiParse_(txt,miss); if(!part) return null;
        miss.forEach(function(k){ got[k]=(got[k]||[]).concat(part[k]); });
        days.forEach(function(x){ n[x[0]]=(n[x[0]]||0)+txt.split(';'+x[1]).length-1; });
      }
    }catch(e){ return null; }
    shut=amfiShut_(days,n); if(!shut) return null;
    miss.forEach(function(k){
      out[k]=got[k].sort(function(a,b){ return a.iso<b.iso?1:-1; }).map(function(r){ return {date:r.date,nav:r.nav}; });
      c.put('av:'+from+':'+k,JSON.stringify({r:out[k],s:shut}),1800);
    });
  }
  return {from:from,to:to,shut:shut,navs:out};
}
/* ==== amfi parser ==== */
/* One AMFI report -> {code:[{iso,date,nav}]}. The columns are found by their headings, because
   AMFI has moved them before; null = this is not that report (an error page, say). */
function amfiParse_(txt,codes){
  var M={Jan:'01',Feb:'02',Mar:'03',Apr:'04',May:'05',Jun:'06',Jul:'07',Aug:'08',Sep:'09',Oct:'10',Nov:'11',Dec:'12'};
  txt='\n'+String(txt||'').replace(/^[\uFEFF\s]+/,'');
  var head=txt.slice(1,txt.indexOf('\n',1)).trim().split(';').map(function(s){ return s.trim().toLowerCase(); });
  var iN=head.indexOf('net asset value'), iD=head.indexOf('date');
  if(head[0]!=='scheme code'||iN<0||iD<0||txt.length<50000) return null;
  var out={};
  codes.forEach(function(k){
    var L=out[k]=[], at=0, key='\n'+k+';';
    while((at=txt.indexOf(key,at))>=0){
      var end=txt.indexOf('\n',at+1), f=txt.slice(at+1,end<0?txt.length:end).trim().split(';'); at+=key.length;
      var d=/^(\d\d)-([A-Z][a-z]{2})-(\d{4})$/.exec(String(f[iD]||'').trim()), n=String(f[iN]||'').trim();
      if(f.length===head.length&&d&&M[d[2]]&&/^\d+(\.\d+)?$/.test(n)&&+n>0)
        L.push({iso:d[3]+'-'+M[d[2]]+'-'+d[1],date:d[1]+'-'+M[d[2]]+'-'+d[3],nav:n});
    }
  });
  return out;
}
/* days = [[iso,,weekday]...] oldest first, n = how many prices each has -> the holidays among them.
   null = too many to be true: a piece of the report (5 days) came cut short. */
function amfiShut_(days,n){
  var most=0; days.forEach(function(x){ most=Math.max(most,n[x[0]]||0); });
  var full=function(x){ return (n[x[0]]||0)>most*0.7; };
  var shut=days.filter(function(x,i){ return !/Sat|Sun/.test(x[2])&&(n[x[0]]||0)<most*0.25&&days.slice(i+1).some(full); })
    .map(function(x){ return x[0]; });
  for(var p=0;p<days.length;p+=5){ var work=days.slice(p,p+5).filter(function(x){ return !/Sat|Sun/.test(x[2]); });
    if(work.length>1&&work.every(function(x){ return shut.indexOf(x[0])>=0; })) return null; }
  return shut.length>3?null:shut;
}
/* ==== end amfi parser ==== */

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

/* ==== app sums: GENERATED from index.html by `node tools/excel_sync.js` - do not edit by hand ==== */
function xlApp_(stocks, txns, meta, idx){
const ESOP_SYM="ICICIBANK";
const POOL2="Satellite";
const today=()=>new Date().toISOString().slice(0,10);
const plusYear=d=>{const [y,m,dd]=d.split("-").map(Number);
  return new Date(Date.UTC(y+1,m-1,dd)).toISOString().slice(0,10);};
const heldLong=(buyD,sellD)=>!!buyD&&!!sellD&&sellD>plusYear(buyD);
function stockTxns(sid){
  return Object.entries(txns).filter(([,t])=>t.stockId===sid).map(([id,t])=>({id,...t}))
    .sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.seq||0)-(b.seq||0));
}
const dayNetOrder=ts=>[...ts].sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:
  (a.side===b.side?(a.seq||0)-(b.seq||0):(a.side==="buy"?-1:1)));
function holding(sid){
  const lots=[];
  for(const t of dayNetOrder(stockTxns(sid))){
    if(t.noLot) continue; /* flow-only record: already reflected in imported lots */
    if(t.side==="buy") lots.push({q:t.qty,p:t.price,d:t.date});
    else{ let r=t.qty;
      /* same-day lots first (the day-net), then oldest */
      lots.sort((x,y)=>(x.d===t.date?0:1)-(y.d===t.date?0:1));
      while(r>0&&lots.length){ const l=lots[0],take=Math.min(l.q,r); l.q-=take; r-=take; if(l.q<=1e-9)lots.shift(); }
      lots.sort((x,y)=>x.d<y.d?-1:x.d>y.d?1:0);
    }
  }
  let qty=0,inv=0; for(const l of lots){qty+=l.q;inv+=l.q*l.p;}
  const s=stocks[sid]||{}, cp=s.price||0, pc=s.prevClose||cp;
  const cur=qty*cp, pl=cur-inv, day=qty*(cp-pc);
  return {qty,inv,avg:qty>0?inv/qty:0,cur,pl,
    plPct:inv>0?pl/inv*100:0,day,dayPct:(qty>0&&pc>0)?(cp-pc)/pc*100:0,lots};
}
function totals(list){
  const t={inv:0,cur:0,day:0,prevVal:0,up:0,down:0};
  for(const x of list){ t.inv+=x.h.inv; t.cur+=x.h.cur; t.day+=x.h.day;
    t.prevVal+=x.h.qty*((x.s.prevClose)||x.s.price||0);
    if(x.h.qty>0){ if(x.h.day>0)t.up++; else if(x.h.day<0)t.down++; } }
  t.pl=t.cur-t.inv; t.plPct=t.inv>0?t.pl/t.inv*100:0;
  t.dayPct=t.prevVal>0?t.day/t.prevVal*100:0;
  return t;
}
const LIVEQ=1e-9;
const withHolding=()=>Object.keys(stocks).filter(id=>!stocks[id].closed)
  .map(id=>({id,s:stocks[id],h:holding(id)}));
const all=()=>withHolding().filter(x=>x.h.qty>LIVEQ)
  .sort((a,b)=>b.h.cur-a.h.cur||a.s.name.localeCompare(b.s.name));
function mfunds(){ return (meta.mf&&meta.mf.funds)||{}; }
function mfTotals(){          /* personal funds only - the HUF entity never joins a return */
  let inv=0,cur=0,day=0,dayBase=0;
  for(const f of Object.values(mfunds())){
    if(!mfCounted(f)) continue;
    const u=+f.units||0, nav=+f.nav||0;
    inv+=+f.inv||0; cur+=u*nav;
    if(+f.prevNav>0){ day+=u*(nav-f.prevNav); dayBase+=u*f.prevNav; }
  }
  return {inv,cur,pl:cur-inv,plPct:inv>0?(cur-inv)/inv*100:0,
          day,dayPct:dayBase>0?day/dayBase*100:0};
}
function hufTotals(){
  let inv=0,cur=0;
  for(const f of Object.values(mfunds())){
    if(f.who!=="HUF") continue;
    inv+=+f.inv||0; cur+=(+f.units||0)*(+f.nav||0);
  }
  return {inv,cur};
}
function privTotals(){          /* shown on its own, never folded into a total */
  let inv=0,cur=0;
  for(const f of Object.values(mfunds())){
    if(!mfPrivate(f)) continue;
    inv+=+f.inv||0; cur+=(+f.units||0)*(+f.nav||0);
  }
  return {inv,cur};
}
const mfCounted=f=>!(f.who==="HUF")&&!f.priv;
const mfPrivate=f=>!!f.priv;
const VEST=[0.30,0.30,0.40];
const esopDefaults={taxPerq:34,taxCg:20,taxLt:12.5};
function esops(){
  const e=meta.esops||{};
  return {grants:e.grants||{},lots:e.lots||{},pool:e.pool||{},cmp:e.cmp,
    taxPerq:isFinite(e.taxPerq)?e.taxPerq:esopDefaults.taxPerq,
    taxCg:isFinite(e.taxCg)?e.taxCg:(isFinite(e.taxSt)?e.taxSt:esopDefaults.taxCg),
    taxLt:isFinite(e.taxLt)?e.taxLt:esopDefaults.taxLt};
}
function esopLotRate(l,E){
  if(isFinite(parseFloat(l.cgr))&&+l.cgr>=0) return +l.cgr;
  return heldLong(l.date,today())?E.taxLt:E.taxCg;
}
const esopLivePx=()=>{const q=idx[ESOP_SYM]; return q&&q.p>0?q.p:0;};
const esopPx=()=>{const E=esops(); return isFinite(+E.cmp)&&+E.cmp>0?+E.cmp:esopLivePx();};
function esopPool(){
  const E=esops(); let q=0,basis=0,gc=0,pq=0;
  for(const l of Object.values(E.lots)){
    const g=E.grants[l.gid]||{}, n=+l.qty||0, fmv=+l.fmv||0, gp=+g.strike||0;
    q+=n; basis+=n*fmv; gc+=n*gp;
    /* the tax actually paid on that exercise - the rate differed year to year */
    pq+=isFinite(+l.perq)&&+l.perq>=0?+l.perq:Math.max(0,n*(fmv-gp))*E.taxPerq/100;
  }
  const p=E.pool||{};
  const qty=isFinite(+p.qty)?+p.qty:q;
  return {qty,
          fmv:isFinite(+p.fmv)?+p.fmv:(q?basis/q:0),
          gpx:isFinite(+p.gpx)?+p.gpx:(q?gc/q:0),
          perq:isFinite(+p.perq)?+p.perq:(q?pq*qty/q:0)};
}
function esopSummary(){
  const E=esops(), P=esopPool(), cmp=esopPx();
  const value=P.qty*cmp;
  /* lot by lot, each at its own rate - unless the quantity or average was overridden on the
     dashboard, when only the pool is known and the short-term rate applies to all of it */
  const pool=E.pool||{}, byLot=!isFinite(+pool.qty)&&!isFinite(+pool.fmv);
  const cgTax=byLot?esopSaleTax(esopLots(),E)
                   :Math.max(0,P.qty*(cmp-P.fmv))*E.taxCg/100;
  const grantCost=P.qty*P.gpx;
  const perqTax=P.perq;
  const spread=Math.max(0,P.qty*(P.fmv-P.gpx));
  return {...P,cmp,value,cgTax,net:value-cgTax,grantCost,perqTax,spread,
          perqRate:spread?perqTax/spread*100:0,
          pat:value-cgTax-grantCost-perqTax};
}
function vestedBy(g,year){
  const n=year-(+g.year); let f=0;
  for(let i=0;i<VEST.length;i++) if(n>=i+1) f+=VEST[i];
  return Math.round((+g.qty||0)*f);
}
const thisYear=()=>new Date().getFullYear();
function esopLots(){
  const E=esops(), px=esopPx(), out=[];
  for(const [id,l] of Object.entries(E.lots)){
    const g=E.grants[l.gid]||{}, qty=+l.qty||0, fmv=+l.fmv||0, strike=+g.strike||0;
    const perq=isFinite(+l.perq)&&+l.perq>=0?+l.perq:Math.max(0,qty*(fmv-strike))*E.taxPerq/100;
    const cash=qty*strike+perq;                 /* what it actually cost you */
    const value=qty*px, gain=value-qty*fmv;
    const rate=esopLotRate(l,E);
    const tax=gain>0?gain*rate/100:0;
    out.push({id,gid:l.gid,year:+g.year||0,qty,fmv,strike,date:l.date||"",
      perq,cash,value,gain,tax,net:value-tax,rate});
  }
  return out.sort((a,b)=>a.year-b.year||b.qty-a.qty);
}
function esopSaleTax(rows,E){
  let st=0,lt=0,own=0;
  for(const r of rows){
    const l=E.lots[r.id]||{};
    if(isFinite(parseFloat(l.cgr))&&+l.cgr>=0) own+=r.tax;
    else if(heldLong(l.date,today())) lt+=r.gain;
    else st+=r.gain;
  }
  if(st<0){ lt+=st; st=0; }
  return st*E.taxCg/100+Math.max(0,lt)*E.taxLt/100+own;
}
function esopVesting(){
  const E=esops(), y0=thisYear(), by={};
  for(const g of Object.values(E.grants)){
    for(let y=y0+1;y<=(+g.year)+VEST.length;y++){
      const q=vestedBy(g,y)-vestedBy(g,y-1);
      if(q>0){ (by[y]=by[y]||{q:0,rows:[]}); by[y].q+=q; by[y].rows.push({year:g.year,q}); }
    }
  }
  return by;
}
return {ESOP_SYM:ESOP_SYM, POOL2:POOL2, all:all, totals:totals, mfunds:mfunds, mfTotals:mfTotals, hufTotals:hufTotals, privTotals:privTotals, mfCounted:mfCounted, mfPrivate:mfPrivate, esops:esops, esopLots:esopLots, esopSummary:esopSummary, esopVesting:esopVesting};
}
/* ==== end app sums ==== */

/* ==== excel core (pure: no Google services; also run by tools/excel_smoke.js) ==== */
/* The daily Excel uses the APP'S OWN sums: xlApp_ (the "app sums" block above) is a copy of the
   app's functions, generated from index.html by tools/excel_sync.js. Nothing is fetched or
   evaluated at run time. tools/excel_smoke.js fails any release whose index.html no longer
   matches the copy, so the two cannot drift; when it fails, run excel_sync.js and paste
   relay/Code.gs into the live editor. */

/* run the app's sums on the document. quotes = {SYM:{p,pc}}, navs = {code:{nav,prev,date}}.
   A price that is not fresh today keeps the last known one, with no "today's change". */
function xlCalc_(doc, quotes, navs){
  var D = JSON.parse(JSON.stringify(doc));
  var stocks = D.stocks||{}, txns = D.txns||{}, meta = {mf:D.mf, esops:D.esops}, idx = {};
  var app = xlApp_(stocks, txns, meta, idx), stale = {};
  Object.keys(stocks).forEach(function(id){
    var s = stocks[id], v = s.symbol && quotes[s.symbol];
    /* the app's own guard (applyQuotes): ignore a quote 25 times off the saved price */
    var sane = v && v.p > 0 && (!s.price || (v.p < s.price*25 && v.p > s.price/25));
    if (sane){ s.price = v.p; s.prevClose = v.pc || v.p; }
    else { s.prevClose = s.price; stale[id] = s.price > 0 ? 'last' : 'none'; }
  });
  if (quotes[app.ESOP_SYM]) idx[app.ESOP_SYM] = quotes[app.ESOP_SYM];
  var F = (D.mf && D.mf.funds) || {}, fundsFresh = 0, fundsLive = 0;
  Object.keys(F).forEach(function(id){
    var f = F[id], v = f.code && navs[f.code];
    if ((+f.units||0) > 0) fundsLive++;
    if (v && v.nav > 0){ f.nav = v.nav; f.navDate = v.date; f.prevNav = v.prev > 0 ? v.prev : v.nav; if ((+f.units||0) > 0) fundsFresh++; }
    else { f.prevNav = f.nav; f.fresh = false; }
  });
  var list = app.all(), st = app.totals(list), mt = app.mfTotals();
  var fresh = list.filter(function(x){ return !stale[x.id]; }).length;
  var priced = list.length;
  var funds = Object.keys(F).map(function(id){ return F[id]; })
    .filter(function(f){ return (+f.units||0) > 0; })
    .map(function(f){
      var u = +f.units||0, nav = +f.nav||0, inv = +f.inv||0, cur = u*nav;
      return {name:f.name, stale: f.fresh===false, who: f.priv ? 'Private' : (f.who==='HUF' ? 'HUF' : 'You'),
        counted: app.mfCounted(f), units:u, inv:inv, nav:nav, navDate:f.navDate||'', cur:cur,
        pl:cur-inv, plPct: inv>0 ? (cur-inv)/inv*100 : 0};
    })
    .sort(function(a,b){ return (b.counted-a.counted) || (a.who<b.who?-1:a.who>b.who?1:0) || (b.cur-a.cur); });
  var out = {
    stocks: list.map(function(x){ return {name:x.s.name, stale:stale[x.id]||'', symbol:x.s.symbol||'',
      group: x.s.pool==='ipo' ? app.POOL2 : 'Core', qty:x.h.qty, avg:x.h.avg, inv:x.h.inv,
      price:x.s.price||0, cur:x.h.cur, pl:x.h.pl, plPct:x.h.plPct, day:x.h.day}; }),
    stockTot: st, fundTot: mt, funds: funds, huf: app.hufTotals(), priv: app.privTotals(),
    freshPrices: fresh, pricedStocks: priced, fundsFresh: fundsFresh, fundsLive: fundsLive, esop: null
  };
  var eo = D.esops || {};
  if (Object.keys(eo.lots||{}).length || Object.keys(eo.grants||{}).length){
    var E = app.esops(), S = app.esopSummary(), V = app.esopVesting();
    out.esop = {sum:S, lots: app.esopLots().map(function(r){ return {year:r.year, date:r.date,
      qty:r.qty, fmv:r.fmv, value:r.value, gain:r.gain, rate:r.rate, tax:r.tax, net:r.net}; }),
      price:S.cmp, vest: Object.keys(V).sort().map(function(y){ return {year:+y, qty:V[y].q}; }),
      taxCg:E.taxCg, taxLt:E.taxLt};
  }
  return out;
}

/* ---- a small .xlsx writer: inline strings, styles collected as they are used ---- */
function xlEsc_(s){ return String(s==null?'':s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replace(/[&<>"]/g,function(c){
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
  style('text','n');                  /* xf 0 is what Excel uses for cells typed in later */
  function col(n){ var s=''; n++; while(n>0){ var r=(n-1)%26; s=String.fromCharCode(65+r)+s; n=Math.floor((n-1)/26); } return s; }
  var files = {};
  sheets.forEach(function(sh, si){
    var rows = sh.rows.map(function(r, ri){
      return '<row r="'+(ri+1)+'">'+r.map(function(c, ci){
        if (c==null || c==='') return '';
        if (typeof c !== 'object') c = {v:c};
        var ref = col(ci)+(ri+1), font = c.f || 'n';
        if (typeof c.v === 'number' && !isFinite(c.v)) c = {v:'\u2014', f:c.f};
        if (typeof c.v === 'number'){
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
    [H('Part'), H('Invested'), H('Value today'), H('Profit or loss'), H('Profit or loss %'), H("Latest day's change")]];
  var st = c.stockTot, mt = c.fundTot, ti = st.inv+mt.inv, tc = st.cur+mt.cur;
  ov.push(['Stocks', M(st.inv), M(st.cur), M(st.pl,'n',true), P(st.plPct), M(st.day,'n',true)]);
  ov.push(['Mutual funds', M(mt.inv), M(mt.cur), M(mt.pl,'n',true), P(mt.plPct), M(mt.day,'n',true)]);
  ov.push([{v:'Total',f:'b'}, M(ti,'b'), M(tc,'b'), M(tc-ti,'b',true), P(ti>0?(tc-ti)/ti*100:0,'b'), M(st.day+mt.day,'b',true)]);
  if (c.esop || c.huf.cur > 0 || c.priv.cur > 0){
    ov.push([]); ov.push([{v:'Kept outside the total above, as in the app', f:'b'}]);
    ov.push([H('Part'), H('Invested'), H('Value today'), H('Profit or loss'), H('Profit or loss %'), H('')]); }
  if (c.esop && !(c.esop.price > 0)) ov.push(['ESOP shares', {v:'price not available today', f:'m'}]);
  else if (c.esop){ var S = c.esop.sum;
    ov.push(['ESOP shares (value after tax if sold today)', M(S.grantCost+S.perqTax), M(S.net), M(S.pat,'n',true),
      P(S.grantCost+S.perqTax>0 ? S.pat/(S.grantCost+S.perqTax)*100 : 0), '']); }
  if (c.huf.cur>0) ov.push(['Mutual funds held by the HUF', M(c.huf.inv), M(c.huf.cur), M(c.huf.cur-c.huf.inv,'n',true), P(c.huf.inv>0?(c.huf.cur-c.huf.inv)/c.huf.inv*100:0), '']);
  if (c.priv.cur>0) ov.push(['Private mutual funds', M(c.priv.inv), M(c.priv.cur), M(c.priv.cur-c.priv.inv,'n',true), P(c.priv.inv>0?(c.priv.cur-c.priv.inv)/c.priv.inv*100:0), '']);
  ov.push([]); ov.push(note('Stock prices: the latest trading day\'s close for '+c.freshPrices+' of '+c.pricedStocks+' stocks; any other uses the last price Folio saw.'));
  ov.push(note('Fund prices: the latest published for '+c.fundsFresh+' of '+c.fundsLive+' funds (funds publish once a day, so usually the previous working day\'s); any other uses the last price Folio saw.'));

  var sr = [[{v:'Stocks', f:'t'}], note('Prices as of '+when+' (IST). Largest holding first.'), [],
    [H('Stock'), H('Symbol'), H('Group'), H('Shares'), H('Average buy price'), H('Invested'), H('Price today'), H('Value today'), H('Profit or loss'), H('Profit or loss %'), H("Latest day's change")]];
  c.stocks.forEach(function(x){ sr.push([x.name+(x.stale==='none'?' (no price yet)':x.stale?' (last known price)':''), x.symbol, x.group, {v:x.qty,k:'qty'}, {v:x.avg,k:'price'}, M(x.inv), {v:x.price,k:'price'}, M(x.cur), M(x.pl,'n',true), P(x.plPct), M(x.day,'n',true)]); });
  sr.push([{v:'Total',f:'b'}, '', '', '', '', M(st.inv,'b'), '', M(st.cur,'b'), M(st.pl,'b',true), P(st.plPct,'b'), M(st.day,'b',true)]);

  var fr = [[{v:'Mutual funds', f:'t'}], note('Funds held by the HUF and private funds are listed but kept out of the total, as in the app.'), [],
    [H('Fund'), H('Held by'), H('Units'), H('Invested'), H('Latest price'), H('Price date'), H('Value today'), H('Profit or loss'), H('Profit or loss %')]];
  c.funds.forEach(function(f){ fr.push([f.name+(f.stale?' (last known price)':''), f.who, {v:f.units,k:'qty'}, M(f.inv), {v:f.nav,k:'price'}, xlDate_(f.navDate), M(f.cur), M(f.pl,'n',true), P(f.plPct)]); });
  fr.push([{v:'Total (your funds in the total)',f:'b'}, '', '', M(mt.inv,'b'), '', '', M(mt.cur,'b'), M(mt.pl,'b',true), P(mt.plPct,'b')]);

  var er = [[{v:'ESOPs', f:'t'}]];
  if (!c.esop) er.push(note('No ESOPs recorded.'));
  else if (!(c.esop.price > 0)) er.push(note('The share price was not available today, so no values are shown. Tomorrow\'s file will have them.'));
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

/* The daily Excel: fetch the day's prices, run the excel core, and zip the parts into an .xlsx.
   No spreadsheet service is used, so no extra permission, and no code is fetched. */
function excelBlob_(doc, stamp, when, saved, started){
  var syms = {}, S = doc.stocks || {};
  var T = doc.txns || {}, net = {};   /* live holdings only, so the 60-symbol cap cannot bite */
  Object.keys(T).forEach(function(k){ var t = T[k]; if (t.noLot) return;
    net[t.stockId] = (net[t.stockId]||0) + (t.side==='buy' ? 1 : -1)*(+t.qty||0); });
  Object.keys(S).forEach(function(id){ if (S[id].symbol && !S[id].closed && (net[id]||0) > 1e-9) syms[S[id].symbol] = 1; });
  var es = xlApp_({}, {}, {}, {}).ESOP_SYM;
  if (es && doc.esops) syms[es] = 1;
  var quotes = quotes_(Object.keys(syms).join(',')) || {};
  var F = (doc.mf && doc.mf.funds) || {}, codes = [], navs = {};
  Object.keys(F).forEach(function(id){ var f = F[id];
    if (f.code && (+f.units||0) > 0 && codes.indexOf(f.code) < 0) codes.push(f.code); });
  var day = function(ms){ return Utilities.formatDate(new Date(ms), 'Asia/Kolkata', 'yyyy-MM-dd'); };
  if (codes.length){
    var isoOf = function(x){ return x ? x.slice(6)+'-'+x.slice(3,5)+'-'+x.slice(0,2) : ''; }, doubt = {};
    try {                                    /* one that does not answer must not cost the whole Excel */
      var rs = UrlFetchApp.fetchAll(codes.map(function(c){ return {url:'https://api.mfapi.in/mf/'+c+
        '?startDate='+day(Date.now()-14*864e5)+'&endDate='+day(Date.now()), muteHttpExceptions:true}; }));
      rs.forEach(function(res, i){ try {
        var d = JSON.parse(res.getContentText()).data || [];
        if (d[0]) navs[codes[i]] = {nav:parseFloat(d[0].nav), prev: d[1] ? parseFloat(d[1].nav) : 0, date:d[0].date};
        if (d[1]) for (var t = Date.parse(isoOf(d[1].date))+864e5; t < Date.parse(isoOf(d[0].date)); t += 864e5)
          if (new Date(t).getUTCDay()%6) doubt[codes[i]] = 1;       /* a working day is missing between the two */
      } catch(e){} });
    } catch(e){}
    /* mfapi behind, silent or with a day left out: AMFI's own prices, as in the app */
    var due = Date.now() - 864e5;
    while (/Sat|Sun/.test(Utilities.formatDate(new Date(due), 'Asia/Kolkata', 'EEE'))) due -= 864e5;
    var old = codes.filter(function(c){ return !navs[c] || doubt[c] || isoOf(navs[c].date) < day(due); });
    var off = old.length ? amfiNavs_(old.join(',')) : null;
    if (off) old.forEach(function(c){ var r = off.navs[c] || [];
      if (r[0] && (!navs[c] || isoOf(r[0].date) >= isoOf(navs[c].date)))
        navs[c] = {nav:parseFloat(r[0].nav), prev: r[1] ? parseFloat(r[1].nav) : (navs[c] ? navs[c].prev : 0), date:r[0].date}; });
    /* never an older price than the one the app has saved */
    Object.keys(F).forEach(function(id){ var f = F[id], v = navs[f.code];
      if (v && /^\d\d-\d\d-\d{4}$/.test(f.navDate||'') && isoOf(v.date) < isoOf(f.navDate) && isoOf(f.navDate) <= day(Date.now())) delete navs[f.code]; });
  }
  if (Date.now() - started > 120000) throw new Error('prices were too slow today');
  var files = xlBook_(xlSheets_(xlCalc_(doc, quotes, navs), when, saved));
  var blobs = Object.keys(files).map(function(k){
    return Utilities.newBlob('', 'application/xml', k).setDataFromString(files[k], 'UTF-8'); });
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
    try { atts.unshift(excelBlob_(d, stamp, when, savedTxt, now.getTime())); }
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
          '"Use a copy saved on my device instead", and paste the contents of the attached .json file.',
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
  if(p.action==='ping') return json_({ok:true,v:21});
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
        if(d.mf.txs) for(var k4 in d.mf.txs){ var x4=d.mf.txs[k4]; if(pv[x4.fid]) delete d.mf.txs[k4];
          else { delete x4.ml; delete x4.au; delete x4.at; delete x4.ed; } }     /* how an entry got here is the owner's business */
        if(d.mf.auto){ var no5={}; for(var k5 in d.mf.auto.no||{}) if(k5.indexOf(':')>0) no5[k5]=1; d.mf.auto={on:d.mf.auto.on,no:no5}; }
      }
    }
    var res={data:d,t:new Date().toISOString()};
    if(a.guest) res.guest=true;
    if(p.symbols){ var q=quotes_(p.symbols); if(q) res.quotes=q; }
    return json_(res);
  }
  /* the fund houses' emails, as facts: written by the separate "Folio fund mail" script
     (relay/FundMail.gs) in the account that receives them, and shared view-only with this one.
     The file id sits in the script property `mail:<username>`; no property = no such feed. */
  if(p.action==='mail'){
    if(a.guest) return json_({error:'forbidden'});
    var mid=props_().getProperty('mail:'+a.u);
    if(!mid) return json_({mail:null});
    try{ var mf6=JSON.parse(DriveApp.getFileById(mid).getBlob().getDataAsString()); delete mf6.none;   /* its own list of mails already read */
      return json_({mail:mf6}); }
    catch(e5){ return json_({mail:null,err:'unreadable'}); }
  }
  /* AMFI's own prices for the last fortnight, for when mfapi is behind (public data) */
  if(p.action==='navs'){
    var nv=amfiNavs_(p.codes,p.day);
    return json_(nv||{navs:null,err:'no_answer'});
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
/* `base` (app v110): the savedAt stamps of every copy that device has taken in. A stored copy that is
   not among them came from another device meanwhile, so replacing it would undo that work: the app is
   told ("stale"), loads it, combines the two and saves again. Older app builds send no `base`. */
function save_(a,body){
  var ff=fileFor_(a.h);
  var inc=body.data||{};
  if(ff.f){
    var txt='',old=null;
    try{ txt=ff.f.getBlob().getDataAsString(); }catch(e1){ return json_({error:'busy'}); }   /* unread is not unchanged */
    try{ old=JSON.parse(txt); }catch(e2){}
    if(old){
      if(Array.isArray(body.base)&&old.savedAt&&body.base.indexOf(old.savedAt)<0) return json_({error:'stale'});
      var bad=body.force===true?null:shrunk_(old,inc);         /* a restore he confirmed may remove things */
      if(bad) return json_({error:'suspicious_save',section:bad.k,was:bad.o,now:bad.n});
    }
  }
  var s=JSON.stringify(inc);
  if(ff.f){snapshot_(a.h,ff.f);ff.f.setContent(s);}
  else{DriveApp.createFile(ff.name,s,'application/json');}
  return json_({saved:true,t:new Date().toISOString()});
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
    /* one save at a time: each reads the stored copy before it replaces it */
    var lk=LockService.getScriptLock();
    if(!lk.tryLock(10000)) return json_({error:'busy'});
    try{ return save_(a,body); } finally{ lk.releaseLock(); }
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
