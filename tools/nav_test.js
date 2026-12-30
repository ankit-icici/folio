/* Tests the fund prices when mfapi is behind or silent (v108): the app's own functions, cut out of
   index.html, and the AMFI reader in relay/Code.gs. Invented funds and prices.
   Run: node tools/nav_test.js */
const fs=require('fs'), path=require('path'), assert=require('assert');
const {grab}=require('./excel_extract.js');
const root=path.join(__dirname,'..'), html=fs.readFileSync(path.join(root,'index.html'),'utf8'), gs=fs.readFileSync(path.join(root,'relay/Code.gs'),'utf8');
const plain=html.replace(/\nasync function /g,'\nfunction ');
const cut=n=>(html.includes('\nasync function '+n+'(')?'async ':'')+grab(plain,n);
const names=['isoAdd','isoGap','navIso','navDateOk','mfDayOk','mfWeekend','mfDue','mfBehind','mfNavSolid','mfJoin','mfDoubt','mfNavLearn','mfNavCovers','mfNavFrom','mfNavGet','mfOfficial','mfLatest','mfNavFetch','mfNavKeep','mfNavOn','mfPriceFrom','mfSyncNav'];
const load=html.slice(html.indexOf('try{ const s=JSON.parse(localStorage.getItem(NAVH_KEY)'),html.indexOf('}catch(e){}',html.indexOf('localStorage.getItem(NAVH_KEY)'))+11);
const R=(...a)=>a.map(([d,n])=>({date:d.slice(8)+'-'+d.slice(5,7)+'-'+d.slice(0,4),nav:String(n)}));
/* one device: `w.mf(path)` answers for mfapi, `w.am()` for the backend */
function app(w){
  const store=w.store||(w.store={});
  const f=new Function('W','store',`
    const localStorage={getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v;}}, NAVH_KEY="h", AUTH={u:"x",p:"y"}, meta={mf:W.books,watch:{}};
    const today=()=>W.T, mfunds=()=>W.books.funds, mfTxs=()=>W.books.txs, api=q=>q, cacheLocal=()=>{}, saveRemote=()=>{W.saves=(W.saves||0)+1;}, safeRender=()=>{};
    const mfApi=async p=>{ W.nMf=(W.nMf||0)+1; const r=W.mf(p); if(!r) throw 0; return {data:r}; };
    const fetch=async q=>{ W.nAm=(W.nAm||0)+1; W.lastQ=q; const r=W.am(q); if(!r) throw 0; return {json:async()=>r}; };
    const mfNavMemo={}, mfNavLoading={}, mfAsked={}; const mfOff={}, mfOffJob={}; let mfOffFail=0, mfSyncAt=0;
    let mfNavHist={}, mfNavAt={}, mfNavLo={}, mfNavFail={}, mfNavGone={}, mfNavShort={}, mfNavTried={};
    ${names.map(cut).join('\n')}
    ${load}
    return {mfNavFetch,mfPriceFrom,mfNavOn,mfSyncNav,mfLatest,mfDue,mfNavLearn,mfDoubt,G:()=>mfNavGone,mfNavCovers,H:()=>mfNavHist,A:()=>mfNavAt,F:()=>mfNavFail,S:()=>mfNavShort,forget(){for(const k in mfNavTried) delete mfNavTried[k];mfOffFail=0;mfSyncAt=0;for(const k in mfOff) delete mfOff[k];}};`);
  return f(w,store);
}
const OLD=R(['2026-12-24',12],['2026-12-23',12.1],['2026-12-22',12.2]), NEW=R(['2026-12-29',12.5],['2026-12-28',12.4],['2026-12-24',12],['2026-12-23',12.1]);
const world=o=>({T:'2026-12-30',books:{funds:{A:{code:5,nav:12,navDate:'24-12-2026',prevNav:12.1},B:{code:6,nav:20,navDate:'24-12-2026'}},txs:{t:{fid:'A',date:'2026-12-01',kind:'in',amt:1}}},
  mf:q=>/^5/.test(q)?OLD:R(['2026-12-24',20],['2026-12-23',19]),am:()=>({from:'2026-12-16',to:'2026-12-30',shut:['2026-12-25'],navs:{5:NEW,6:R(['2026-12-29',21],['2026-12-28',20.5],['2026-12-24',20])}}),...o});
const tests={
 async 'mfapi stuck: the SIP day gets its own official price, and so do the values'(){
  const w=world(), a=app(w); const need={}; assert.equal(a.mfPriceFrom(5,'2026-12-28',need),undefined); assert.deepEqual(need,{5:'2026-12-28'});
  await a.mfNavFetch(5,'2026-12-28'); assert.deepEqual(a.mfPriceFrom(5,'2026-12-28',{}),{nav:12.4,date:'2026-12-28'});
  assert.deepEqual(await a.mfNavOn(5,'2026-12-28'),{nav:12.4,date:'2026-12-28'}); assert.deepEqual(await a.mfNavOn(5,'2026-12-27'),{nav:12,date:'2026-12-24'});
  await a.mfSyncNav(); const f=w.books.funds; assert.deepEqual([f.A.nav,f.A.navDate,f.A.prevNav],[12.5,'29-12-2026',12.4]); assert.deepEqual([f.B.nav,f.B.prevNav],[21,20.5]); assert.equal(w.saves,1);
  assert.equal(w.nAm,1,'one request serves every fund'); },
 async 'mfapi complete and up to date: the official source is not asked, nothing else changes'(){
  const all=[]; for(let t=Date.parse('2026-12-29');all.length<30;t-=864e5) if(new Date(t).getUTCDay()%6) all.push([new Date(t).toISOString().slice(0,10),12.5-all.length/100]);
  const w=world({mf:()=>R(...all),am:()=>{throw new Error('asked')}}), a=app(w); await a.mfNavFetch(5,'2026-12-28'); await a.mfSyncNav();
  assert.equal(w.nAm||0,0); assert.deepEqual([w.books.funds.A.nav,w.books.funds.A.prevNav],[12.5,12]); assert.equal(a.mfPriceFrom(5,'2026-12-28',{}).nav,12.49); assert.equal(Object.keys(a.S()).length,0); },
 async 'mfapi up to date after a holiday, AMFI silent: the exact day still has its price'(){
  const w=world({mf:()=>NEW,am:()=>null}), a=app(w); await a.mfNavFetch(5,'2026-12-28'); assert.equal(a.mfPriceFrom(5,'2026-12-28',{}).nav,12.4); assert.equal((await a.mfNavOn(5,'2026-12-28')).nav,12.4); assert.equal(await a.mfNavOn(5,'2026-12-25'),null); },
 async 'both silent: old prices stay, no wrong price is given, and it is tried again'(){
  const w=world({am:()=>null}), a=app(w); await a.mfNavFetch(5,'2026-12-28'); assert.equal(a.mfPriceFrom(5,'2026-12-28',{}),undefined); assert.ok(a.S()[5]); assert.equal(a.H()[5].length,3);
  await a.mfSyncNav(); assert.deepEqual([w.books.funds.A.nav,w.saves||0],[12,0]);
  w.am=world().am; a.forget(); await a.mfNavFetch(5,'2026-12-28'); assert.equal(a.mfPriceFrom(5,'2026-12-28',{}).nav,12.4); assert.ok(!a.S()[5]); },
 async 'mfapi comes back without the days it missed: the missed day keeps its own price, with or without a copy'(){
  const back=R(['2026-12-31',13],['2026-12-24',12],['2026-12-23',12.1]); for(const copy of [1,0]){
  const w=world(), a=app(w); if(copy) await a.mfNavFetch(5,'2026-12-28');
  w.T='2027-01-01'; w.mf=()=>back; a.forget(); w.am=()=>({from:'2026-12-18',to:'2027-01-01',shut:['2026-12-25'],navs:{5:R(['2026-12-31',13],['2026-12-30',12.9],['2026-12-29',12.5],['2026-12-28',12.4],['2026-12-24',12]),6:[]}});
  await a.mfNavFetch(5,'2026-12-31'); assert.deepEqual(a.mfPriceFrom(5,'2026-12-28',{}),{nav:12.4,date:'2026-12-28'}); assert.deepEqual(a.mfPriceFrom(5,'2026-12-25',{}),{nav:12.4,date:'2026-12-28'}); assert.equal((await a.mfNavOn(5,'2026-12-30')).nav,12.9); }
  const w=world({T:'2027-01-01',mf:()=>back,am:()=>null}), a=app(w); await a.mfNavFetch(5,'2026-12-28');
  assert.equal(a.mfPriceFrom(5,'2026-12-28',{}),undefined,'a later price is never used on a guess'); assert.equal(await a.mfNavOn(5,'2026-12-28'),null); assert.equal((await a.mfNavOn(5,'2026-12-31')).nav,13); },
 async 'mfapi stuck for weeks: the day asked for still gets its price from AMFI alone'(){
  const w=world({T:'2027-01-29',am:()=>({from:'2027-01-15',to:'2027-01-29',shut:['2027-01-26'],navs:{5:R(['2027-01-28',15],['2027-01-27',14.9],['2027-01-25',14.8]),6:[]}})}), a=app(w);
  await a.mfNavFetch(5,'2027-01-27'); assert.equal(a.mfPriceFrom(5,'2027-01-27',{}).nav,14.9); assert.deepEqual(a.mfPriceFrom(5,'2027-01-26',{}),{nav:14.9,date:'2027-01-27'}); assert.equal(a.mfPriceFrom(5,'2027-01-05',{}),undefined); },
 async 'a day mfapi left out long ago is asked for by date; a real holiday is remembered'(){
  const H=R(['2026-12-29',12.5],['2026-12-28',12.4],['2026-10-05',11],['2026-10-01',10.8]), w=world({mf:()=>H,am:q=>/day=/.test(q)?{from:'2026-09-25',to:'2026-10-09',shut:['2026-10-02'],navs:{5:R(['2026-10-05',11],['2026-10-01',10.8])}}:world().am()}), a=app(w);
  w.books.txs.t.date='2026-10-01'; assert.deepEqual(await a.mfNavOn(5,'2026-10-02'),{nav:10.8,date:'2026-10-01'}); assert.ok(a.G()[5]['2026-10-02']); const n=w.nAm; assert.equal(a.mfPriceFrom(5,'2026-10-02',{}).nav,11); await a.mfNavOn(5,'2026-10-02'); assert.equal(w.nAm,n);
  const b=app(w); assert.equal((await b.mfNavOn(5,'2026-10-02')).nav,10.8); assert.equal(w.nAm,n,'kept on the device'); },
 async 'a price that is only late is waited for, not replaced by the next day'(){
  const w=world({am:()=>({from:'2026-12-16',to:'2026-12-30',shut:['2026-12-25'],navs:{5:R(['2026-12-29',12.5],['2026-12-24',12]),6:[]}})}), a=app(w); await a.mfNavFetch(5,'2026-12-28'); assert.equal(a.mfPriceFrom(5,'2026-12-28',{}),undefined);
  w.T='2027-01-02'; a.forget(); await a.mfNavFetch(5,'2026-12-28'); assert.equal(a.mfPriceFrom(5,'2026-12-28',{}).nav,12.5,'four days on, it is a day the fund skipped'); },
 async 'a price not out yet is not offered as the day\u2019s; a closed fund keeps its last one'(){
  const w=world({am:()=>({from:'2026-12-16',to:'2026-12-30',shut:['2026-12-25'],navs:{5:R(['2026-12-28',12.4],['2026-12-24',12]),6:[]}})}), a=app(w); assert.equal(await a.mfNavOn(5,'2026-12-29'),null); assert.equal((await a.mfNavOn(5,'2026-12-28')).nav,12.4);
  const c=world({mf:()=>R(['2026-06-01',9]),am:q=>({from:'2026-12-16',to:'2026-12-30',shut:[],navs:{5:[],6:[]}})}); c.books.txs.t.date='2026-05-01'; c.books.funds.A.navDate=''; assert.equal((await app(c).mfNavOn(5,'2026-12-10')).nav,9); },
 async 'a long list of old entries does not hammer the price services while AMFI is silent'(){
  const w=world({am:()=>null,mf:()=>NEW}), a=app(w); for(let i=0;i<8;i++) for(const d of ['2026-12-25','2026-12-22','2026-12-21','2026-12-18']) await a.mfNavOn(5,d); assert.ok(w.nMf<=2,'asked '+w.nMf+' times'); assert.equal(w.nAm,1); },
 async 'a price never goes back when mfapi answers with an older one'(){
  const w=world({am:()=>null}); Object.assign(w.books.funds.A,{nav:12.5,navDate:'29-12-2026',prevNav:12.4}); await app(w).mfSyncNav();
  assert.deepEqual([w.books.funds.A.nav,w.books.funds.A.navDate,w.books.funds.A.prevNav],[12.5,'29-12-2026',12.4]); },
 async 'mfapi down altogether: goes on from the copy on the device; with no copy it fails as before'(){
  const w=world({mf:()=>null}); w.store={h:JSON.stringify({5:{at:'2026-12-26',lo:'2026-10-22',h:OLD}})}; let a=app(w);
  await a.mfNavFetch(5,'2026-12-28'); assert.equal(a.mfPriceFrom(5,'2026-12-28',{}).nav,12.4); assert.ok(!a.F()[5]);
  a=app(world({mf:()=>null})); await a.mfNavFetch(5,'2026-12-28'); assert.ok(a.F()[5]);
  const v=world({mf:()=>null,am:()=>null}); v.store={h:JSON.stringify({5:{at:'2026-12-26',lo:'2026-10-22',h:OLD}})}; a=app(v); await a.mfNavFetch(5,'2026-12-28'); assert.ok(a.F()[5]);
  const e=world({mf:()=>null}); e.store={h:JSON.stringify({5:{at:'2026-12-26',lo:'2026-12-20',h:OLD}})}; a=app(e); await a.mfNavFetch(5,'2026-12-28'); assert.ok(a.F()[5],'a copy that starts too late is no base'); },
 async 'a copy kept by an older version while mfapi was behind is not trusted past its newest price'(){
  const w=world(); w.store={h:JSON.stringify({5:{at:'2026-12-30',lo:'2026-10-22',h:OLD}})}; let a=app(w); assert.ok(!a.mfNavCovers(5,'2026-12-28')); assert.ok(a.mfNavCovers(5,'2026-12-24'));
  assert.deepEqual(await a.mfNavOn(5,'2026-12-28'),{nav:12.4,date:'2026-12-28'});
  a=app(w); w.am=()=>null; assert.equal(a.mfPriceFrom(5,'2026-12-28',{}).nav,12.4); },
 async 'the copy keeps official prices when mfapi still lacks them'(){
  const w=world(); let a=app(w); await a.mfNavFetch(5,'2026-12-28'); w.am=()=>({from:'2026-12-17',to:'2026-12-31',shut:[],navs:{5:R(['2026-12-30',13],['2026-12-29',12.5],['2026-12-28',12.4])}}); w.T='2026-12-31'; a=app(w);
  await a.mfNavFetch(5,'2026-12-31'); assert.deepEqual(a.H()[5].slice(0,4).map(r=>r.date),['30-12-2026','29-12-2026','28-12-2026','24-12-2026']); },
 async 'weekends: Monday asks for Friday, not Sunday'(){ for(const [t,d] of [['2026-12-28','2026-12-25'],['2026-12-27','2026-12-25'],['2026-12-30','2026-12-29'],['2026-12-26','2026-12-25']]) assert.equal(app(world({T:t})).mfDue(),d); },
 async 'a closed fund is not chased'(){ const w=world({am:()=>({from:'2026-12-16',to:'2026-12-30',shut:[],navs:{5:[],6:[]}}),mf:()=>R(['2025-01-01',9])}), a=app(w); assert.deepEqual(await a.mfLatest(5),{nav:9,date:'01-01-2025',prev:0}); await a.mfNavFetch(5); assert.ok(!a.S()[5]); },

 /* ---- the backend ---- */
 async 'AMFI report: right columns, own code only, bad rows skipped, error page refused'(){
  const s=gs.indexOf('/* ==== amfi parser'), e=gs.indexOf('/* ==== end amfi parser'); assert.ok(s>0&&e>s); const P=new Function(gs.slice(s,e)+'\nreturn amfiParse_;')();
  const pad='999999;Pad Fund;Direct Plan;Growth;X;;1.0;28-Dec-2026\r\n'.repeat(1200);
  const txt='Scheme Code;Scheme Name;Plan;Option;ISIN Div Payout/ISIN Growth;ISIN Div Reinvestment;Net Asset Value;Date\r\n\r\nOpen Ended\r\n'+pad+
   '1500;Short Code;P;G;X;;7;28-Dec-2026\r\n150000;Q Fund;Regular Plan;Growth;X;;12.4000;28-Dec-2026\r\n150000;Q Fund;Regular Plan;Growth;X;;N.A.;29-Dec-2026\r\n150000;Q Fund;Regular Plan;Growth;X;;12.5;29-Dec-2026';
  assert.deepEqual(P(txt,['150000','1500','2']),{150000:[{iso:'2026-12-28',date:'28-12-2026',nav:'12.4000'},{iso:'2026-12-29',date:'29-12-2026',nav:'12.5'}],1500:[{iso:'2026-12-28',date:'28-12-2026',nav:'7'}],2:[]});
  const moved='Scheme Code;Scheme Name;ISIN;ISIN2;Net Asset Value;Repurchase Price;Sale Price;Date\n'+'9;p;;;1;;;28-Dec-2026\n'.repeat(3000)+'150000;Q;;;12.4;1;2;28-Dec-2026\n'; assert.equal(P(moved,['150000'])[150000][0].nav,'12.4');
  assert.equal(P('<html>'+'x'.repeat(9e4),['1500']),null); assert.equal(P('',['1500']),null); },
 async 'AMFI is read in pieces that leave no day out, all of them or nothing, and kept for the next caller'(){
  const src=gs.slice(gs.indexOf('var NAV_DAYS='),gs.indexOf('/* ==== end amfi parser')), store={}; let urls=[], bad=false;
  const day=(ms,f)=>{ const d=new Date(ms+5.5*3600e3), i=d.toISOString(); return f==='yyyy-MM-dd'?i.slice(0,10):i.slice(8,10)+'-'+'JanFebMarAprMayJunJulAugSepOctNovDec'.substr(d.getUTCMonth()*3,3)+'-'+i.slice(0,4); };
  const page=u=>{ const d=/frmdt=([^&]+)/.exec(u)[1]; return 'Scheme Code;Scheme Name;Plan;Option;I;J;Net Asset Value;Date\n'+[0,1,2,3,4].map(i=>('9;p;;;;;1;'+day(Date.parse(d+' UTC')+i*864e5,'dd')+'\n').repeat(2000)).join('')+'1500;Q;;;;;'+(10+urls.length)+';'+d+'\n'; };
  const go=new Function('Utilities','UrlFetchApp','cache_',src+'\nreturn amfiNavs_;')({formatDate:(d,z,f)=>day(+d,f)},
   {fetchAll:l=>l.map((q,i)=>{ urls.push(q.url); const t=page(q.url); return {getResponseCode:()=>bad&&i===1?503:200,getContentText:()=>t}; })},()=>({get:k=>store[k]||null,put:(k,v)=>{store[k]=v;}}));
  const r=go('1500,1500,x,150001'); assert.equal(urls.length,3); assert.deepEqual(Object.keys(r.navs),['1500','150001']); assert.equal(r.navs[1500].length,3); assert.equal(r.navs[150001].length,0);
  const iso=x=>x.slice(6)+x.slice(3,5)+x.slice(0,2), ds=r.navs[1500].map(x=>iso(x.date)); assert.deepEqual(ds,[...ds].sort().reverse());
  const ask=urls.map(u=>/frmdt=(.+)&todt=(.+)$/.exec(u).slice(1).map(x=>Date.parse(x+' UTC'))); assert.equal(day(ask[0][0]-5.5*3600e3,'yyyy-MM-dd'),r.from); assert.equal(ask[1][0]-ask[0][1],864e5); assert.equal(ask[2][0]-ask[1][1],864e5); assert.equal((ask[2][1]-ask[0][0])/864e5,14);
  go('1500'); assert.equal(urls.length,3,'kept'); bad=true; assert.equal(go('1501'),null); assert.equal(go(''),null);
  bad=false; urls=[]; const at=day(Date.now()-60*864e5,'yyyy-MM-dd'), o=go('1500',at); assert.equal(o.from,day(Date.now()-67*864e5,'yyyy-MM-dd')); assert.equal(o.to,day(Date.now()-53*864e5,'yyyy-MM-dd')); assert.equal(go('1500','x').to,day(Date.now(),'yyyy-MM-dd')); },
 async 'a holiday is a working day with few prices before a full one; a day still coming in is not'(){
  const f=new Function(gs.slice(gs.indexOf('function amfiShut_'),gs.indexOf('/* ==== end amfi parser'))+'\nreturn amfiShut_;')();
  const D=[['24','','Thu'],['25','','Fri'],['26','','Sat'],['27','','Sun'],['28','','Mon'],['29','','Tue']]; assert.deepEqual(f(D,{24:8678,25:602,26:600,27:707,28:8716,29:900}),['25']); assert.deepEqual(f(D,{}),[]);
  const W=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], E=[...Array(15)].map((_,i)=>['d'+i,'',W[i%7]]), n=Object.fromEntries(E.map(x=>[x[0],/S/.test(x[2])?600:8700])); assert.deepEqual(f(E,n),[]); for(const i of [5,6,7,8,9]) n['d'+i]=300; assert.equal(f(E,n),null,'a piece cut short is no run of holidays'); },
 async 'the daily Excel: AMFI when mfapi is behind, silent or skipped a day; never older than the app has'(){
  const src=gs.slice(gs.indexOf('function excelBlob_('),gs.indexOf('/* ---- daily backup email')), iso=ms=>new Date(ms+5.5*3600e3).toISOString().slice(0,10), dm=ms=>iso(ms).split('-').reverse().join('-'); let got;
  const now=Date.now(), wd=n=>{ let t=now; for(;n>0;){ t-=864e5; if(![0,6].includes(new Date(iso(t)).getUTCDay())) n--; } return t; }, rows=(...a)=>a.map(([n,v])=>({date:dm(wd(n)),nav:String(v)}));
  const run=(mf,am,saved)=>{ got=null; new Function('xlApp_','quotes_','UrlFetchApp','Utilities','amfiNavs_','xlCalc_','xlBook_','xlSheets_',src+'\nreturn excelBlob_;')(()=>({}),()=>({}),{fetchAll:l=>{ if(!mf) throw new Error('timeout'); return l.map(()=>({getContentText:()=>JSON.stringify({data:mf})})); }},
    {formatDate:(d,z,f)=>f==='EEE'?['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(iso(+d)).getUTCDay()]:iso(+d),newBlob:()=>({setDataFromString:()=>0}),zip:()=>({setContentType:()=>0})},()=>am&&{navs:{5:am}},(d,q,n)=>{ got=n; },()=>({}),()=>0)({mf:{funds:{A:{code:5,units:1,navDate:saved}}}},'s','w','s',Date.now()); return got[5]&&[got[5].nav,got[5].prev]; };
  const am=rows([1,12.5],[2,12.4],[3,12]); assert.deepEqual(run(rows([1,12.5],[2,12.4]),null),[12.5,12.4]); assert.deepEqual(run(rows([4,11],[5,10]),am),[12.5,12.4]); assert.deepEqual(run(null,am),[12.5,12.4]);
  assert.deepEqual(run(rows([1,12.5],[3,12]),am),[12.5,12.4]); assert.equal(run(rows([4,11],[5,10]),null,dm(wd(1))),undefined); },
};
(async()=>{ let n=0; for(const [k,f] of Object.entries(tests)){ try{ await f(); n++; }catch(e){ console.error('FAIL '+k+'\n  '+(e.stack||e)); process.exitCode=1; } } console.log(n+' of '+Object.keys(tests).length+' price checks passed'); })();
