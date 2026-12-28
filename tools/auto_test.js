/* Tests what Folio records by itself (mfAutoWork in index.html) on invented funds, prices and
   amounts. It runs the app's own functions, cut out of index.html. Run: node tools/auto_test.js */
const fs=require('fs'), path=require('path'), assert=require('assert');
const {grab}=require('./excel_extract.js');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const names=['mergeDoc','mfNice','isoAdd','isoGap','monthEnd','ymAdd','planDay','nextWeekday','mfTxMonth','mfMoneyIn','mfPaidBy','mfPlanPaid','mfInstalMonth','mfKeepIm','planEnded','planHeld','mfPlanFrom','mfAutoFrom','mfTxForget',
  'mfNameKey','mfDirect','mfAliasKey','mfFactFunds','mfDayOk','mfOver','mfMovedUnits','mfTxRemath','mfLotsLeft','mfSoldCost','mfPutIn','mfTakeOut','mfAmend','mfAutoWork','mfFifo','plusYear','heldLong'];
let T='2026-12-28', PX={};
const make=new Function('T_','PX_','S','let n=0; const uid=()=>"u"+(++n), today=()=>T_(), meta=S; const mfunds=()=>S.mf.funds, mfTxs=()=>S.mf.txs, mfNavCached=()=>null, mfNavCovers=()=>true;\n'+
  names.map(n=>grab(html,n)).join('\n')+'\nreturn {work:mfAutoWork,forget:mfTxForget,key:mfNameKey,fifo:mfFifo,remath:mfTxRemath,planDay,nextWeekday,amend:mfAmend,from:mfPlanFrom,month:mfInstalMonth,merge:mergeDoc};');
const price=(c,d)=>{ const h=PX[c]||[]; const r=h.find(x=>x[0]>=d); return r?{nav:r[1],date:r[0]}:null; };
const base=()=>({funds:{A:{name:'Alpha Flexi Cap Fund - Regular Growth',code:1,units:1000,inv:10000},B:{name:'Beta Pru Ultra Short Term',code:2,units:1000,inv:20000,who:'HUF'},
    D:{name:'Delta Balanced Advantage - Regular',code:4,units:5000,inv:50000}},
  sips:{p1:{fid:'A',amt:5000,day:20}},swps:{w1:{fid:'D',amt:3000,day:15}},txs:{},auto:{on:'2026-12-01',no:{}}});
PX={1:[['2026-12-01',10],['2026-12-18',12],['2026-12-21',12.5],['2026-12-22',12.6],['2026-12-23',12.7]],2:[['2026-12-23',30]],4:[['2026-12-15',15],['2026-12-16',15.1]]};
let seq=0; const mail=(...f)=>({at:new Date().toISOString(),facts:Object.fromEntries(f.map(x=>['m'+(++seq),x])),look:{}});
const tests={
 'a SIP is recorded at the next trading day with stamp duty off the units, once'(){
  const M=base(), S={mf:M}, X=make(()=>T,()=>PX,S); let r=X.work(M,null,T,price);
  assert.equal(r.posted.length,2); const t=M.txs.a_p1_2026_12?0:M.txs['a_p1_2026-12'];
  assert.deepEqual([t.date,t.nav,t.amt,t.u,t.im,t.au],['2026-12-21',12.5,5000,399.98,'2026-12',1]);       /* 20 Dec 2026 is a Sunday */
  assert.equal(M.funds.A.units,1399.98); assert.equal(M.funds.A.inv,15000);
  const w=M.txs['a_w1_2026-12']; assert.deepEqual([w.date,w.u,w.rc],['2026-12-15',200,2000]); assert.equal(M.funds.D.units,4800); assert.equal(M.funds.D.inv,48000);
  r=X.work(M,null,T,price); assert.equal(r.posted.length,0);
 },
 'no price yet: nothing is recorded'(){ const M=base(), X=make(()=>T,()=>PX,{mf:M}); X.work(M,null,T,()=>undefined); X.work(M,null,T,()=>null); assert.equal(Object.keys(M.txs).length,0); },
 'before its day, before `from`, after `end`, paused, ended month: nothing'(){
  for(const [s,t] of [[{day:29},T],[{from:'2027-01-20'},T],[{end:'2026-12-10'},T],[{pause:1},T],[{pause:'2027-01'},T],[{},'2026-12-19']]){
   const M=base(); M.swps={}; Object.assign(M.sips.p1,s); make(()=>t,()=>PX,{mf:M}).work(M,null,t,price); assert.equal(Object.keys(M.txs).length,0,JSON.stringify(s)); } },
 'an entry already typed is not repeated; a different deposit does not cancel the SIP'(){
  let M=base(); M.swps={}; M.txs={x:{fid:'A',kind:'sip',amt:5000,date:'2026-12-20',pid:'p1'}}; make(()=>T,()=>PX,{mf:M}).work(M,null,T,price); assert.equal(Object.keys(M.txs).length,1);
  M=base(); M.swps={}; M.txs={x:{fid:'A',kind:'in',amt:90000,date:'2026-12-02'}}; make(()=>T,()=>PX,{mf:M}).work(M,null,T,price); assert.equal(Object.keys(M.txs).length,2); },
 'an instalment that lands in the next month does not use up that month'(){
  const M=base(); M.swps={}; M.sips.p1.day=31; const px={1:[['2027-01-01',10],['2027-02-01',11]]}, P=(c,d)=>{const r=px[c].find(x=>x[0]>=d);return r?{date:r[0],nav:r[1]}:null;};
  M.auto.on='2026-12-01'; make(()=>'2027-02-02',()=>px,{mf:M}).work(M,null,'2027-02-02',P); assert.deepEqual(Object.values(M.txs).map(t=>t.im),['2026-12','2027-01']); },
 'removed stays removed, by plan and by email'(){
  const M=base(), S={mf:M}, X=make(()=>T,()=>PX,S); const m=mail({t:'k',d:'b',s:'Alpha Flexi Cap Fund Regular Growth',date:'2026-12-21',amt:5000,nav:12.5,u:399.98,at:'2026-12-22'}); M.swps={};
  X.work(M,m,T,price); const k=Object.keys(M.txs); assert.equal(k.length,1); X.forget(M,k[0]); X.work(M,m,T,price); assert.equal(Object.keys(M.txs).length,0); },
 'an email corrects the date and price of what Folio recorded, to the unit'(){
  const M=base(); M.swps={}; const X=make(()=>T,()=>PX,{mf:M}); X.work(M,null,T,price);
  const r=X.work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-22',amt:5000,nav:12.6,u:396.806,at:'2026-12-23'}),T,price);
  const t=Object.values(M.txs)[0]; assert.equal(Object.keys(M.txs).length,1); assert.deepEqual([t.date,t.nav,t.u],['2026-12-22',12.6,396.806]); assert.ok(t.ml);
  assert.equal(M.funds.A.units,1396.806); assert.equal(M.funds.A.inv,15000); assert.equal(r.checks.length,0); },
 'an email never changes an entry he typed: it is listed'(){
  const M=base(); M.swps={}; M.txs={x:{fid:'A',kind:'sip',amt:5000,nav:12.5,date:'2026-12-20',pid:'p1'}}; const was=JSON.stringify([M.funds,M.txs]);
  const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-21',amt:5000,at:'2026-12-22'}),T,price);
  assert.equal(JSON.stringify([M.funds,M.txs]),was); assert.equal(r.checks[0].k,'fix'); },
 'a one-off withdrawal is added, HUF money to the HUF fund'(){
  const M=base(); M.sips={};M.swps={}; const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'i',d:'s',s:'Beta Prudential Ultra Short Term Fund - Growth',huf:1,date:'2026-12-23',amt:6000,nav:30,u:200,at:'2026-12-24'}),T,price);
  const t=Object.values(M.txs)[0]; assert.deepEqual([t.kind,t.amt,t.u,t.rc],['out',6000,200,4000]); assert.equal(M.funds.B.units,800); assert.equal(M.funds.B.inv,16000); assert.equal(r.checks.length,0); },
 'personal email, HUF fund only: not recorded'(){ const M=base(); M.sips={};M.swps={}; const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'i',d:'s',s:'Beta Prudential Ultra Short Term',huf:0,date:'2026-12-23',amt:6000,nav:30,u:200,at:T}),T,price);
  assert.equal(Object.keys(M.txs).length,0); assert.equal(r.checks[0].k,'nofund'); },
 'exit load: all the units go, the load comes off the gain'(){
  const M=base(); M.sips={};M.swps={}; M.funds.A.units=1000; M.txs={b:{fid:'A',kind:'in',amt:10000,nav:10,date:'2026-06-01'}}; const X=make(()=>T,()=>PX,{mf:M});
  X.work(M,mail({t:'i',d:'s',s:'Alpha Flexi Cap',date:'2026-12-22',amt:4990,nav:12.6,u:400,load:50,at:T}),T,price);
  const [k,t]=Object.entries(M.txs).find(([,t])=>t.kind==='out'); assert.equal(M.funds.A.units,600); assert.equal(t.load,50);
  const z=X.fifo('A'); assert.ok(z.ok); assert.ok(Math.abs(z.res[k].short-(4990-4000))<0.01,z.res[k].short); },
 'wrong price, unknown fund, too many units: asks, records nothing'(){
  for(const [f,k] of [[{s:'Alpha Flexi Cap',nav:14,u:357.125,d:'b'},'price'],[{s:'Gamma Small Cap',nav:12.6,u:396.8,d:'b'},'nofund'],[{s:'Alpha Flexi Cap',nav:12.6,u:7936.508,amt:100000,d:'s'},'over']]){
   const M=base(); M.sips={};M.swps={}; const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'k',date:'2026-12-22',amt:5000,at:T,...f}),T,price); assert.equal(Object.keys(M.txs).length,0,k); assert.equal(r.checks[0].k,k); assert.equal(M.funds.A.units,1000); } },
 'two emails about one payout count once; an email without the amount confirms the plan'(){
  const M=base(); M.sips={}; const X=make(()=>T,()=>PX,{mf:M}); const m=mail({t:'p',d:'s',s:'Delta Balanced Advantage Fund',date:'2026-12-16',at:'2026-12-17'});
  X.work(M,m,T,price); assert.equal(Object.keys(M.txs).length,1); let t=Object.values(M.txs)[0]; assert.deepEqual([t.kind,t.date,t.amt,t.pid],['swp','2026-12-16',3000,'w1']);
  m.facts.late={t:'q',d:'s',s:'Delta Balanced Advantage Reg Gr',date:'2026-12-16',amt:3000,at:'2026-12-22'}; X.work(M,m,T,price); assert.equal(Object.keys(M.txs).length,1); },
 'two equal plans on one fund, two emails: two entries'(){
  const M=base(); M.swps={}; M.sips.p2={...M.sips.p1}; const e={d:'b',s:'Alpha Flexi Cap',date:'2026-12-21',amt:5000,sys:1,at:T}; const X=make(()=>T,()=>PX,{mf:M});
  const m=mail({t:'k',...e},{t:'k',...e}); X.work(M,m,T,price); assert.equal(Object.keys(M.txs).length,2); assert.equal(new Set(Object.values(M.txs).map(t=>t.pid)).size,2);
  X.work(M,m,T,price); assert.equal(Object.keys(M.txs).length,2); assert.equal(M.funds.A.units,1799.96); },
 'much like an entry already there: asks'(){ const M=base(); M.sips={};M.swps={}; M.txs={x:{fid:'A',kind:'out',amt:6000,nav:12,date:'2026-12-02',rc:4000,u:500}};
  const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'k',d:'s',s:'Alpha Flexi Cap',date:'2026-12-22',amt:6000,nav:12.6,u:476.19,at:T}),T,price); assert.equal(r.checks[0].k,'near'); assert.equal(Object.keys(M.txs).length,1); },
 'a deposit he only noted: asks about the units'(){ const M=base(); M.sips={};M.swps={}; M.txs={x:{fid:'A',kind:'in',amt:6000,date:'2026-12-22'}};
  const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-22',amt:6000,nav:12.6,u:476.167,at:T}),T,price); assert.equal(r.checks[0].k,'units'); assert.equal(M.funds.A.units,1000); },
 'no email a week later, for a fund that does send them: asks'(){ const M=base(); M.sips={}; const X=make(()=>T,()=>PX,{mf:M});
  const r=X.work(M,mail({t:'p',d:'s',s:'Delta Balanced Advantage',date:'2026-11-15',at:'2026-11-16'}),T,price); assert.deepEqual(r.checks.map(c=>c.k),['noemail']); },
 'nothing before the start date is touched'(){ const M=base(); M.sips={};M.swps={}; make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-11-30',amt:5000,at:'2026-12-01'}),T,price); assert.equal(Object.keys(M.txs).length,0); },
 'a SIP of another amount: asks, and neither is recorded until he answers'(){
  for(const mine of [false,true]){ const M=base(); M.swps={}; if(mine) M.txs={x:{fid:'A',kind:'sip',amt:4500,nav:12.5,date:'2026-12-21',pid:'p1'}};
   const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-21',amt:5500,nav:12.5,u:439.978,sys:1,at:T}),T,price);
   assert.deepEqual(r.checks.map(c=>c.k),['step']); assert.equal(Object.keys(M.txs).length,mine?1:0); assert.equal(M.funds.A.units,1000); } },
 'exact matches are settled before odd amounts are judged'(){ const M=base(); M.swps={}; M.sips.p2={fid:'A',amt:7000,day:21};
  const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'j',d:'b',s:'Alpha Flexi Cap',date:'2026-12-21',amt:9000,sys:1,at:T},{t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-21',amt:5000,sys:1,at:T}),T,price);
  assert.deepEqual(r.checks.map(c=>c.k),['step']); assert.equal(r.checks[0].px.pid,'p2'); assert.deepEqual(Object.values(M.txs).map(t=>t.pid),['p1']); },
 'moving a plan to another fund, restarting it, ending it: no old month is filled in'(){
  const px={1:[['2026-10-20',10],['2026-11-20',10],['2026-12-21',12.5]],4:[['2026-10-20',10],['2026-11-20',10],['2026-12-21',12.5]]}, P=(c,d)=>{const r=px[c].find(x=>x[0]>=d);return r?{date:r[0],nav:r[1]}:null;};
  const run=(it,to,seed)=>{ const M=base(); M.swps={}; M.auto.on='2026-10-01'; M.sips={p1:{fid:'A',amt:5000,day:20,...it}}; const X=make(()=>T,()=>px,{mf:M}); if(seed) X.work(M,null,T,P); const n=Object.keys(M.txs).length;
   const o=M.sips.p1, nw={fid:o.fid,day:o.day,...to}, from=X.from(M,'p1',o,'sip',nw); M.sips.p1={fid:nw.fid,amt:to.amt||5000,day:nw.day,...(from?{from}:{}),...(nw.end?{end:nw.end}:{})}; X.work(M,null,T,P); return [n,Object.keys(M.txs).length]; };
  assert.deepEqual(run({},{fid:'D'},true),[3,3]); assert.deepEqual(run({pause:1},{},false),[0,0]); assert.deepEqual(run({pause:'2026-12'},{},false),[0,1]);
  assert.deepEqual(run({end:'2026-10-25'},{},true),[1,1]); assert.deepEqual(run({},{day:5},true),[3,3]); },
 'an untagged entry stays the month\u2019s instalment after the amount is raised'(){ const M=base(); M.swps={}; M.txs={x:{fid:'A',kind:'in',amt:5000,date:'2026-12-21'}}; const X=make(()=>T,()=>PX,{mf:M});
  X.from(M,'p1',M.sips.p1,'sip',{fid:'A',day:20}); M.sips.p1.amt=6000; X.work(M,null,T,price); assert.equal(Object.keys(M.txs).length,1); },
 'one entry answers for one of two equal plans'(){ const M=base(); M.swps={}; M.sips.p2={...M.sips.p1}; M.txs={x:{fid:'A',kind:'sip',amt:5000,date:'2026-12-21'}}; make(()=>T,()=>PX,{mf:M}).work(M,null,T,price); assert.equal(Object.keys(M.txs).length,2); },
 'a plan deleted and set up again does not repeat the month'(){ const M=base(); M.swps={}; M.txs={x:{fid:'A',kind:'sip',amt:5000,date:'2026-12-21',pid:'gone',im:'2026-12'}}; make(()=>T,()=>PX,{mf:M}).work(M,null,T,price); assert.equal(Object.keys(M.txs).length,1); },
 'a month-end instalment typed on the 1st belongs to the month before'(){ const M=base(); M.sips.p1.day=31; const X=make(()=>'2027-02-02',()=>PX,{mf:M}); assert.equal(X.month(M,'p1',M.sips.p1,'sip','2027-02-01'),'2027-01');
  M.txs={x:{fid:'A',kind:'sip',amt:5000,date:'2027-01-29',pid:'p1',im:'2027-01'}}; assert.equal(X.month(M,'p1',M.sips.p1,'sip','2027-02-01'),'2027-02'); },
 'removed, then confirmed by an email: asks'(){ const M=base(); M.swps={}; const X=make(()=>T,()=>PX,{mf:M}); X.work(M,null,T,price); X.forget(M,'a_p1_2026-12');
  const r=X.work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-21',amt:5000,nav:12.5,u:399.98,at:T}),T,price); assert.deepEqual(r.checks.map(c=>c.k),['gone']); assert.equal(Object.keys(M.txs).length,0); },
 'a shortened name needs the right price, or his word'(){ const f=()=>{ const M=base(); M.sips={};M.swps={}; M.funds={A:{name:'Alpha Mid Cap Fund',code:1,units:1000,inv:10000}}; return M; }, e={t:'k',d:'b',s:'Alpha Large & Mid Cap Fund',date:'2026-12-22',amt:5000,at:T};
  let M=f(), r=make(()=>T,()=>PX,{mf:M}).work(M,mail(e),T,price); assert.equal(r.checks[0].k,'maybe'); assert.equal(Object.keys(M.txs).length,0);
  M=f(); r=make(()=>T,()=>PX,{mf:M}).work(M,mail({...e,nav:12.6,u:396.806}),T,price); assert.equal(Object.keys(M.txs).length,1);
  M=f(); M.auto.alias={'alpha cap large mid':'A'}; r=make(()=>T,()=>PX,{mf:M}).work(M,mail(e),T,price); assert.equal(Object.keys(M.txs).length,1); },
 'a price on a day the fund published none: asks'(){ const M=base(); M.sips={};M.swps={}; const r=make(()=>T,()=>PX,{mf:M}).work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-20',amt:5000,nav:99,u:50.5,at:T}),T,price); assert.equal(r.checks[0].k,'price'); assert.equal(Object.keys(M.txs).length,0); },
 'processed without an amount, then paid with a much bigger one: asks'(){ const M=base(); M.sips={}; const X=make(()=>T,()=>PX,{mf:M}); const m=mail({t:'p',d:'s',s:'Delta Balanced Advantage',date:'2026-12-16',at:T}); X.work(M,m,T,price);
  m.facts.late={t:'q',d:'s',s:'Delta Balanced Advantage',date:'2026-12-16',amt:50000,at:T}; const r=X.work(M,m,T,price); assert.deepEqual(r.checks.map(c=>c.k),['fix']); assert.equal(r.checks[0].to.amt,50000); assert.ok(X.amend(M,r.checks[0].tid,r.checks[0].to)); assert.equal(Object.values(M.txs)[0].amt,50000);
  assert.equal(X.work(M,m,T,price).checks.length,0); },
 'prices for the cost still on their way: the withdrawal waits'(){ const M=base(); M.sips={}; make(()=>T,()=>PX,{mf:M}).work(M,null,T,price,()=>false); assert.equal(Object.keys(M.txs).length,0); },
 'a restart moved forward, and a resume before the first date'(){ const X=make(()=>T,()=>PX,{mf:base()}), M=base(), f=(it,to)=>X.from(M,'q',{fid:'A',amt:5000,day:20,...it},'sip',{fid:'A',day:20,...to});
  assert.equal(f({pause:'2027-06'},{hold:true}),undefined); assert.equal(f({pause:1,from:'2027-03-10'},{}),'2027-03-10'); assert.equal(f({pause:1,from:'2026-03-10'},{}),T); assert.equal(f({pause:'2026-11'},{}),'2026-11-01'); },
 'a removed month whose email has another amount: asks'(){ const M=base(); M.swps={}; const X=make(()=>T,()=>PX,{mf:M}); X.work(M,null,T,price); X.forget(M,'a_p1_2026-12');
  const r=X.work(M,mail({t:'k',d:'b',s:'Alpha Flexi Cap',date:'2026-12-21',amt:5500,sys:1,at:T}),T,price); assert.deepEqual(r.checks.map(c=>c.k),['gone']); assert.equal(Object.keys(M.txs).length,0); },
 'a change here and a change elsewhere are both kept'(){ const X=make(()=>T,()=>PX,{mf:base()}), b={txns:{},mf:{funds:{A:{units:10,inv:100,nav:1}},txs:{o:{amt:1},d:{amt:9}}},h:[1]};
  const m={txns:{n:{q:1}},mf:{funds:{A:{units:12,inv:120,nav:1}},txs:{o:{amt:1},m:{amt:2}}},h:[1]}, t={txns:{},mf:{funds:{A:{units:15,inv:150,nav:2},B:{units:1}},txs:{o:{amt:5},d:{amt:9},t:{amt:3}}},h:[1,2]};
  assert.deepEqual(X.merge(b,m,t),{txns:{n:{q:1}},mf:{funds:{A:{units:17,inv:170,nav:2},B:{units:1}},txs:{o:{amt:5},t:{amt:3},m:{amt:2}}},h:[1,2]}); },
 'fund names'(){ const X=make(()=>T,()=>PX,{mf:base()}); assert.equal(X.key('ICICI Pru India Opportunities - Regular'),X.key('ICICI Prudential India Opportunities Fund Growth'));
  assert.equal(X.key('Axis Global Equity Alpha FoF'),X.key('Axis Global Equity Alpha Fund Of Fund Regular Growth')); assert.notEqual(X.key('Helios Flexi Cap'),X.key('Helios Small Cap')); },
 'short months and weekends'(){ const X=make(()=>T,()=>PX,{mf:base()}); assert.equal(X.planDay('2027-02',31),'2027-02-28'); assert.equal(X.nextWeekday('2026-12-27'),'2026-12-28'); assert.equal(X.nextWeekday('2026-12-26'),'2026-12-28'); },
 'a withdrawal releases the cost of the oldest units; without full records, the average'(){
  const M=base(); M.sips={};M.swps={}; M.funds.A={...M.funds.A,units:1000,inv:15000}; M.txs={b:{fid:'A',kind:'in',amt:5000,nav:10,date:'2026-06-01'},c:{fid:'A',kind:'in',amt:10000,nav:20,date:'2026-07-01'}};
  const m=mail({t:'i',d:'s',s:'Alpha Flexi Cap',date:'2026-12-22',amt:7560,nav:12.6,u:600,at:T}); make(()=>T,()=>PX,{mf:M}).work(M,m,T,price);
  assert.equal(M.funds.A.inv,8000); assert.equal(Object.values(M.txs).find(t=>t.kind==='out').rc,7000);
  const N=base(); N.sips={};N.swps={}; N.funds.A={...N.funds.A,units:1000,inv:15000}; make(()=>T,()=>PX,{mf:N}).work(N,m,T,price); assert.equal(N.funds.A.inv,6000); },
 'old entries unwind exactly as before'(){ const X=make(()=>T,()=>PX,{mf:base()}); assert.deepEqual(X.remath('sip',100,1000,500,10,{amt:600,nav:12}),{u:100,i:1100,rc:null,sold:null}); assert.deepEqual(X.remath('sip',100,1000,500,10,null),{u:50,i:500,rc:null,sold:null}); }
};
let bad=0; for(const [n,f] of Object.entries(tests)) try{ f(); }catch(e){ bad++; console.error('FAIL '+n+'\n  '+(e.stack||e).toString().split('\n').slice(0,4).join('\n  ')); }
if(bad) process.exit(1); console.log('self-recording: '+Object.keys(tests).length+' checks passed');
