/* ------------------------------------------------------------------------
   Folio fund mail reader. A SEPARATE Apps Script project ("Folio fund mail"), living in the
   Google account that RECEIVES the fund houses' emails - not the account the backend runs in.
   Mirror of that project; the editor is the source of truth.

   What it does, every 6 hours: finds emails from the two registrars (CAMS, KFintech) that say
   a mutual fund transaction was processed, copies the facts out of them (fund, date, amount,
   NAV, units), and writes those facts to one small Drive file shared, view-only, with the
   backend's account. The backend hands that file to the signed-in owner (`action=mail`), and
   the app does the matching. No AI, no server, no key: the two accounts trust each other
   through ordinary Drive sharing.

   What it can NOT do: the manifest asks for gmail.readonly (it cannot send, delete, label or
   mark anything as read) and drive.file (it sees only the file it made itself).

   Kept out of the facts on purpose: folio numbers, PAN, bank accounts, names.
   Script property `share_with` = the backend account's address (never in this file).

   Manifest (appsscript.json): V8, timeZone Asia/Kolkata, advanced services Gmail v1 and
   Drive v3, oauthScopes gmail.readonly, drive.file, script.scriptapp.
   ------------------------------------------------------------------------ */
var MAIL_FILE = 'folio-fund-mail.json';
var MAIL_FROM = 'from:(camsonline.com OR kfintech.com)';

/* ==== mail parser: pure functions, tested by tools/mail_test.js ==== */
var MAIL_MON = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
function mailText_(html){
  return String(html||'').replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&#8377;|&#x20b9;/gi,'\u20B9')
    .replace(/&#(\d+);/g,function(m,n){ return String.fromCharCode(+n); })
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&amp;/g,'&')
    .replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g,' ').trim();
}
/* 05/10/2026 (day first), 05-Nov-2026, 15-OCT-2026, "5 October, 2026" -> 2026-10-05, or null */
function mailDate_(s){
  var m = /(\d{1,2})[\/\- ]+(\d{1,2}|[A-Za-z]{3,9}),?[\/\- ]+(\d{4})/.exec(String(s||'')); if (!m) return null;
  var mo = /^\d/.test(m[2]) ? +m[2] : MAIL_MON[m[2].slice(0,3).toLowerCase()], d = +m[1];
  if (!(mo>=1&&mo<=12) || !(d>=1&&d<=31)) return null;
  return m[3]+'-'+(mo<10?'0':'')+mo+'-'+(d<10?'0':'')+d;
}
function mailNum_(s){ var n = parseFloat(String(s==null?'':s).replace(/,/g,'')); return isFinite(n) ? n : null; }
/* One rule per kind of email. `from`+`subj` pick the rule, the regexes pull the facts.
   d: b = money in, s = money out. sys = it says it is a SIP/SWP instalment.
   soft = the date is the debit/request date, not necessarily the NAV date. */
var MAIL_D = '(\\d{1,2}[\\/\\- ]+[A-Za-z0-9]{2,9},?[\\/\\- ]+\\d{4})', MAIL_N = '([\\d,]+(?:\\.\\d+)?)';
var MAIL_RULES = [
  {t:'nippon-sip', from:/@kfintech\.com$/, subj:/Systematic Investment Plan \(SIP\) Transaction request is processed/i, d:'b', sys:1,
   s:/Scheme . Plan Details (.+?) SIP Amount/i, date:'NAV Date '+MAIL_D, amt:'SIP Amount \\(\u20B9\\) '+MAIL_N, nav:'NAV \\(\u20B9 per unit\\) '+MAIL_N, u:'Units \\(Nos\\.\\) allotted '+MAIL_N},
  {t:'nippon-buy', from:/@kfintech\.com$/, subj:/Thank you for investing with us!.*Purchase/i, d:'b',
   s:/Scheme Details (.+?) NAV Date/i, date:'NAV Date '+MAIL_D, amt:'Amount \\(Rs\\.\\) '+MAIL_N, nav:'NAV \\(Rs\\. per unit\\) '+MAIL_N, u:'Units \\(Nos\\.\\) Allotted '+MAIL_N},
  {t:'nippon-sell', from:/@kfintech\.com$/, subj:/request for Redemption of units/i, d:'s',
   s:/Redemption transaction in (.+?) under Folio/i, date:'NAV date '+MAIL_D, amt:'Redemption Amount \\(Rs\\.\\) '+MAIL_N, nav:'NAV \\(Rs\\. per unit\\) '+MAIL_N, u:'Redemption Units \\(Nos\\.\\) '+MAIL_N, load:'Exit Load[^\\d]{0,12}'+MAIL_N},
  {t:'canara-sip', from:/@kfintech\.com$/, subj:/^SIP Transaction Confirmation/i, d:'b', sys:1,
   s:/details are as follows: (.+?) (?:\u20B9 ?[\d,.]+ )?Folio number/i,
   rows:[{re:new RegExp('ARN details \\S+ '+MAIL_D+' '+MAIL_D+' [A-Za-z]+ '+MAIL_D+' '+MAIL_N+' '+MAIL_N+' '+MAIL_N,'i'), date:3, net:4, nav:5, u:6},
         {re:new RegExp('\u20B9 ?'+MAIL_N+' Folio number SIP allotment date Units NAV \\S+ '+MAIL_D+' '+MAIL_N+' '+MAIL_N,'i'), net:1, date:2, u:3, nav:4}]},
  {t:'abakkus-sip', from:/@kfintech\.com$/, subj:/^Your SIP Transaction in Folio.*processed/i, d:'b', sys:1, soft:1,
   s:/Scheme details (.+?) Frequency/i, date:'Debit date '+MAIL_D, amt:'Amount \\(Rs\\.\\) '+MAIL_N},
  {t:'icici-buy', from:/@camsonline\.com$/, subj:/Processing of (systematic )?Purchase in ICICI/i, d:'b',
   s:/Scheme Name (.+?) Amount\(/i, date:'Value Date '+MAIL_D, amt:'(?:^| )Amount\\(Rs\\.\\) '+MAIL_N, nav:'Net Asset Value \\(Rs\\.\\) '+MAIL_N, u:'Units '+MAIL_N},
  {t:'icici-sell', from:/@camsonline\.com$/, subj:/Processing of (systematic )?Redemption in ICICI/i, d:'s',
   s:/Scheme Name (.+?) Exit Load/i, date:'Value Date '+MAIL_D, amt:'Net Amount ?\\(Rs\\.\\) '+MAIL_N, nav:'NAV \\(Rs\\.\\) '+MAIL_N, u:'Units '+MAIL_N, load:'Exit Load ?\\(Rs\\.\\) '+MAIL_N},
  {t:'ppfas-buy', from:/@camsonline\.com$/, subj:/Processing of Purchase in Parag Parikh/i, d:'b',
   s:/choosing to invest in (.+?)\. The allotment/i, date:'Value Date '+MAIL_D, amt:'Amount '+MAIL_N, nav:'Net Asset Value '+MAIL_N, u:'Units allotted '+MAIL_N},
  {t:'helios', from:/@camsonline\.com$/, subj:/^Posting Confirmation/i, d:'b',
   s:/Thank you for your investment\b.{0,60}? Your (?:systematic |purchase |additional purchase |investment )?request in (.+?); for Rs/i, date:'at the NAV of '+MAIL_D, amt:'; for Rs\\. ?'+MAIL_N, sysIf:/systematic request/i},
  {t:'sbi-sell', from:/@camsonline\.com$/, subj:/Processing of Redemption in SBI/i, d:'s',
   s:/Your redemption in (.+?) has been processed/i, date:'value date of '+MAIL_D},
  {t:'sbi-paid', from:/@camsonline\.com$/, subj:/^Redemption\s+- Posting Processing Confirmation/i, d:'s',
   s:/Scheme Name ?: ?(.+?) Trade Date/i, date:'Trade Date ?: ?'+MAIL_D, amt:'Amount ?: ?'+MAIL_N},
  {t:'axis-swp', from:/@kfintech\.com$/, subj:/^SWP Redemption Request Processed/i, d:'s', sys:1,
   s:/your investment in (.+?) has been successfully/i, date:'SWP date ?: ?'+MAIL_D, amt:'Amount \\(Rs\\.?\\) ?: ?'+MAIL_N},
  {t:'axis-swp2', from:/@kfintech\.com$/, subj:/confirmation about your SWP/i, d:'s', sys:1,
   s:/withdraw the investment from (.+?) is successful/i, date:'SWP date ?: ?'+MAIL_D, amt:'Amount \\(Rs\\.?\\) ?: ?'+MAIL_N}
];
/* An email that is about a transaction yet matches no rule must not vanish quietly: it is
   listed (sender and subject only) so the app can ask the owner to look. */
var MAIL_ABOUT = /(purchase|redemption|redeem|switch|withdrawal|allotment|\bSIP\b|\bSWP\b|\bSTP\b|systematic|posting)/i;
var MAIL_NOT = /(OTP|one time|authori[sz]|acknowledg|approval|terminat|cancel|registr|request received|received in folio|payout.?intimation|redemption payout has been|statement|portfolio disclosure|initiated|last day|start your|nominee|cease|pause|expir|renew|remind|annual report|results)/i;
/* a purchase or payout that did NOT happen: listed, since the app will have recorded it from its plan */
var MAIL_BAD = /(fail|reject|unsuccessful|not (been )?(processed|successful)|declined|dishonou?r|bounce)/i;
/* Anyone can type a sender's address. This reads Gmail's own verdict (its header is the first one,
   and names mx.google.com) and wants a signature from the registrar's own domain. */
function mailSigned_(list){
  var h = (list||[])[0] || ''; if (!/^\s*mx\.google\.com\s*;/i.test(h)) return false;
  return h.split(';').some(function(p){
    return /^\s*dmarc=pass\b/i.test(p) && /\bheader\.from=(?:[\w-]+\.)*(camsonline|kfintech)\.com(?=[\s)]|$)/i.test(p) ||
           /^\s*dkim=pass\b/i.test(p) && /\bheader\.[id]=(?:[^\s@;]*@)?(?:[\w-]+\.)*(camsonline|kfintech)\.com(?=[\s)]|$)/i.test(p);
  });
}
function mailAddr_(from){ var m = String(from||'').match(/<[^<>]*>/g); return (m ? m[m.length-1].slice(1,-1) : String(from||'')).trim().toLowerCase(); }
/* returns {fact} or {look} or null */
function parseFundMail_(from, subject, html){
  var addr = mailAddr_(from), subj = String(subject||'').replace(/\s+/g,' ').trim();
  if (!/@(camsonline|kfintech)\.com$/.test(addr)) return null;
  for (var i=0;i<MAIL_RULES.length;i++){
    var r = MAIL_RULES[i]; if (!r.from.test(addr) || !r.subj.test(subj)) continue;
    var x = mailText_(html), get = function(p){ if (!p) return null; var m = new RegExp(p,'i').exec(x); return m ? m[1] : null; };
    var f = {t:r.t, d:r.d}, sm = r.s.exec(x);
    if (sm) f.s = sm[1].replace(/\s+/g,' ').trim().slice(0,120);
    if (r.rows) r.rows.some(function(q){ var w = q.re.exec(x); if (!w) return false;
      f.date = mailDate_(w[q.date]); f.nav = mailNum_(w[q.nav]); f.u = mailNum_(w[q.u]);
      f.amt = Math.round(mailNum_(w[q.net])*1.00005); return true; });      /* it states the amount after stamp duty */
    else { f.date = mailDate_(get(r.date)); f.amt = mailNum_(get(r.amt)); f.nav = mailNum_(get(r.nav)); f.u = mailNum_(get(r.u)); f.load = mailNum_(get(r.load)); }
    if (r.sys || (r.sysIf&&r.sysIf.test(x)) || /systematic/i.test(subj)) f.sys = 1;
    if (r.soft) f.soft = 1;
    var hi = /Dear\s+([^,]{2,60}),/i.exec(x);                     /* whose money: only the yes/no is kept */
    if (hi && !/investor|sir|madam|customer|unit ?holder|client|member|user/i.test(hi[1])) f.huf = /\(?\bHUF\b\)?/i.test(hi[1]) ? 1 : 0;
    for (var k in f) if (f[k]===null || (k==='load'&&!(f[k]>0))) delete f[k];
    if (f.s && f.date) return {fact:f};
    return {look:1};
  }
  if (!MAIL_ABOUT.test(subj) || MAIL_NOT.test(subj)) return null;
  return MAIL_BAD.test(subj) ? {look:1, bad:1} : {look:1};
}
/* ==== end mail parser ==== */

function mailBody_(p){
  if (!p) return '';
  var html = '', plain = '';
  (function walk(q){
    var data = q.body && q.body.data;
    if (data && !q.filename){
      var s = Utilities.newBlob(typeof data==='string' ? Utilities.base64DecodeWebSafe(data) : data).getDataAsString('UTF-8');
      if (q.mimeType==='text/html') html += s; else if (q.mimeType==='text/plain') plain += s;
    }
    (q.parts||[]).forEach(walk);
  })(p);
  return html || plain;
}
function mailFile_(){
  var id = PropertiesService.getScriptProperties().getProperty('file_id');
  if (!id) return {id:null, doc:{v:1, facts:{}, look:{}}};
  var txt = mediaText_(Drive.Files.get(id, {alt:'media'}));
  return {id:id, doc:JSON.parse(txt)};
}
/* the advanced service returns a media download as text, bytes or an already-parsed object */
function mediaText_(r){
  if (typeof r==='string') return r;
  if (r && typeof r.getDataAsString==='function') return r.getDataAsString();
  if (r && typeof r.length==='number' && typeof r[0]==='number') return Utilities.newBlob(r).getDataAsString();
  return JSON.stringify(r);
}
function mailSave_(cur){
  var old = Utilities.formatDate(new Date(Date.now()-400*864e5), 'Asia/Kolkata', 'yyyy-MM-dd'), doc = cur.doc;
  ['facts','look'].forEach(function(k){ for (var i in doc[k]) if (doc[k][i].at<old) delete doc[k][i]; });
  for (var n in doc.none||{}) if (doc.none[n]<old) delete doc.none[n];
  doc.at = new Date().toISOString();
  var blob = Utilities.newBlob(JSON.stringify(doc), 'application/json', MAIL_FILE);
  if (cur.id) Drive.Files.update({}, cur.id, blob);
  else {
    cur.id = Drive.Files.create({name:MAIL_FILE, mimeType:'application/json'}, blob).id;
    PropertiesService.getScriptProperties().setProperty('file_id', cur.id);
  }
}
var MAIL_BUSY = /quota|rate ?limit|too many/i;
/* Google allows a script only so many reads a minute: wait and ask again, up to `until` */
function mailGet_(id, opt, until){
  for (;;){
    try { return Gmail.Users.Messages.get('me', id, opt); }
    catch(e){ if (!MAIL_BUSY.test(String(e)) || Date.now()+15e3>until) throw e; Utilities.sleep(15e3); }
  }
}
function readFundMail(days){
  days = typeof days==='number' ? days : 30;                        /* a trigger passes an event object */
  var lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return 'busy';
  try {
    var t0 = Date.now(), cur = mailFile_(), doc = cur.doc, ids = [], tok = null, added = 0, left = 0, err = '', until = t0+240e3;   /* Google stops a script at 6 minutes */
    if (!doc.none) doc.none = {};                                    /* read, and not about a transaction: never read again */
    do {
      var pg = Gmail.Users.Messages.list('me', {q:MAIL_FROM+' newer_than:'+days+'d', maxResults:100, pageToken:tok||undefined});
      (pg.messages||[]).forEach(function(m){ ids.push(m.id); }); tok = pg.nextPageToken;
    } while (tok && ids.length<1000);
    ids.forEach(function(id){
      if (doc.facts[id] || doc.look[id] || doc.none[id]) return;
      if (MAIL_BUSY.test(err) || Date.now()>until){ left++; return; }
      try { one(id); } catch(e){ err = String(e).slice(0,160); left++; }        /* one bad email never holds up the others */
    });
    mailSave_(cur);
    var res = added+' new; '+Object.keys(doc.facts).length+' transactions, '+Object.keys(doc.look).length+' to look at'+(left?'; '+left+' emails left, run it again':'');
    Logger.log(res+(err?' | '+err:''));
    if (err && !MAIL_BUSY.test(err)) throw new Error(err);  /* a real fault: Google emails the owner about it */
    return res;
    function one(id){
      var h = mailGet_(id, {format:'metadata', metadataHeaders:['From','Subject','Authentication-Results']}, until);
      var at = Utilities.formatDate(new Date(+h.internalDate), 'Asia/Kolkata', 'yyyy-MM-dd');
      var H = {from:[], subject:[], 'authentication-results':[]};
      (h.payload.headers||[]).forEach(function(x){ var k = x.name.toLowerCase(); if (H[k]) H[k].push(x.value); });
      var from = H.from.join(' ').trim(), subj = H.subject.join(' ');
      var r = parseFundMail_(from, subj, '');
      if (!r){ doc.none[id] = at; return; }                          /* not about a transaction: the body is never opened */
      var msg = mailGet_(id, {format:'full'}, until);
      r = parseFundMail_(from, subj, mailBody_(msg.payload)); if (!r){ doc.none[id] = at; return; }
      if (!mailSigned_(H['authentication-results'])) r = {look:1};
      if (r.fact){ r.fact.at = at; doc.facts[id] = r.fact; added++; }
      else { doc.look[id] = {at:at, from:from.replace(/<.*/,'').replace(/"/g,'').trim().slice(0,60), subj:subj.replace(/\d{6,}/g,'\u2026').trim().slice(0,90)};
        if (r.bad) doc.look[id].bad = 1; }
    }
  } finally { lock.releaseLock(); }
}
/* after a parser change: read again what could not be read before */
function rereadFundMail(){
  var cur = mailFile_(); cur.doc.look = {}; cur.doc.none = {}; mailSave_(cur); return readFundMail(400);
}
/* Run once from the editor, after setting `share_with`: reads the last 400 days, shares the
   file view-only with the backend's account, installs the 6-hourly trigger, logs the file id
   (paste that into the backend's script property `mail:<username>`). */
function setupFundMail(){
  var P = PropertiesService.getScriptProperties(), to = P.getProperty('share_with');
  if (!to) throw new Error('Set the script property share_with (the backend account) first.');
  var res = readFundMail(400), id = P.getProperty('file_id');
  if (P.getProperty('shared')!==to){
    Drive.Permissions.create({role:'reader', type:'user', emailAddress:to}, id, {sendNotificationEmail:false});
    P.setProperty('shared', to);
  }
  ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction()==='readFundMail') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('readFundMail').timeBased().everyHours(6).create();
  Logger.log(res+' | file '+id);
  return res;
}
