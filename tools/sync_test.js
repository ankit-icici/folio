/* Two devices, one document: runs the app's real saving, loading and combining code (index.html,
   "persistence" block) against the server's real save code (relay/Code.gs, save_). Everything in it
   is invented. Run: node tools/sync_test.js */
const fs=require('fs'), path=require('path');
const {grab}=require('./excel_extract.js');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'), gs=fs.readFileSync(path.join(__dirname,'..','relay','Code.gs'),'utf8');
const a=html.indexOf('/* ---------- persistence ---------- */'), b=html.indexOf('/* ---------- live quotes ---------- */');
if(a<0||b<0) throw new Error('persistence block not found');
const app=html.slice(a,b)+['applyDoc','mfTxRemath','mfMovedUnits','mfTxMonth','mfMoneyIn'].map(n=>grab(html,n)).join('\n');
let n=0; const ok=(name,c,x)=>{ n++; if(!c){ console.error('FAIL '+name+(x===undefined?'':' '+JSON.stringify(x))); process.exitCode=1; } };
const C=x=>JSON.parse(JSON.stringify(x)), tick=()=>new Promise(r=>setImmediate(r)), settle=async()=>{ for(let i=0;i<40;i++) await tick(); };
let clock=Date.parse('2026-12-30T10:00:00Z');
function server(doc){
  const S={text:JSON.stringify(doc),saves:0,stale:0};
  const f={getBlob:()=>({getDataAsString:()=>{ if(S.unread) throw new Error('drive'); return S.text; }}),setContent:t=>{ S.text=t; S.saves++; }};
  S.save=new Function('F',`const fileFor_=()=>({f:F}), snapshot_=()=>{}, json_=x=>x;\n${grab(gs,'count_')}\n${grab(gs,'shrunk_')}\n${grab(gs,'save_')}\nreturn b=>save_({h:'x'},b);`)(f);
  S.doc=()=>JSON.parse(S.text); return S;
}
/* one device; `disk` is its localStorage and outlives the page */
function device(S,disk,o={}){
  const W={net:true,lose:false,hold:null,...o}, late=[];
  const D=new Function('S','disk','W','late','clockNow',`
    let AUTH={u:"a"}, stocks={}, txns={}, meta={}, idx={}, ready=false, live=false, sync="init", failCount=0, lastQuotes=null, sheetOpen=false, sheetNo=0;
    let saveTimer=null, pendingSave=false, editSeq=0, guest=!!W.guest;
    const isGuest=()=>guest, api=q=>q, $=()=>null, renderHeroOnly=()=>{}, safeRender=()=>{}, signOut=()=>{}, esopSyms=()=>[], INDICES=[], ESOP_SYM="E", applyQuotes=()=>{}, typing=()=>!!W.typing;
    const document={get hidden(){return !!W.hidden;}};
    const localStorage={getItem:k=>disk[k]===undefined?null:disk[k],setItem(k,v){ if(W.full) throw new Error("full"); disk[k]=v; },removeItem(k){ delete disk[k]; }};
    const Date=class extends globalThis.Date{ constructor(...x){ if(x.length) super(...x); else super(clockNow()); } static now(){ return globalThis.Date.now(); } };
    const setInterval=()=>{}, setTimeout=(f,ms)=>{ if(ms===0) setImmediate(f); else if(ms===1200) late.push(f); return 1; }, clearTimeout=()=>{ late.length=0; };
    const fetch=async (u,o)=>{ if(W.hold) await W.hold; if(!W.net) throw new Error("offline");
      const r=o&&o.body?S.save(JSON.parse(o.body)):{data:S.doc(),quotes:{}}; if(r.error==="stale") S.stale++; if(o&&W.lose) throw new Error("answer lost"); const say=JSON.stringify(r); if(!o&&W.slow) await W.slow; return {json:async()=>JSON.parse(say)}; };
    ${app}
    /* what boot() does with the stored copy */
    const c=JSON.parse(localStorage.getItem("nivesh_cache_a")||"null");
    if(c){ stocks=c.stocks; txns=c.txns; meta=c.meta; known=Array.isArray(c.known)?c.known:[]; synced=JSON.parse(JSON.stringify(liveDoc())); }
    const resumed=takeUnsent();
    return {W,resumed,load:loadRemote,again:saveAgain,save:saveNow,know:()=>known.length,doc:liveDoc,pending:()=>pendingSave,stale:()=>stale,sheet:v=>{ sheetOpen=v; },
      edit(f,force){ f({stocks,txns,mf:meta.mf,meta}); saveRemote(force); }, replace(d){ applyDoc(d); saveRemote(true); }};`)(S,disk,W,late,()=>{ clock+=1000; return clock; });
  D.flush=async()=>{ for(let i=0;i<6;i++){ late.splice(0).forEach(f=>f()); await settle(); } };
  return D;
}
const DOC=()=>({savedAt:'2026-12-29T00:00:00.000Z',stocks:{s1:{name:'S',target:10}},txns:{},mf:{funds:{A:{name:'Fund A',units:1000,inv:10000,nav:12},B:{name:'Fund B',units:500,inv:5000,nav:10}},sips:{p1:{fid:'A',amt:1200,day:5}},swps:{},txs:{old:{fid:'A',kind:'sip',amt:1000,nav:10,u:100,date:'2026-11-05'},other:{fid:'B',kind:'in',amt:5000,nav:10,date:'2026-10-05'}}},watch:{}});
const buy=(id,amt,nav,x={})=>d=>{ const u=+(amt/nav).toFixed(4), f=d.mf.funds.A; f.units=+(f.units+u).toFixed(4); f.inv+=amt; d.mf.txs[id]={fid:'A',kind:'sip',amt,nav,u,date:'2026-12-05',...x}; };
const sell=(id,u,rc)=>d=>{ const f=d.mf.funds.A; f.units=+(f.units-u).toFixed(4); f.inv-=rc; d.mf.txs[id]={fid:'A',kind:'swp',amt:u*12,nav:12,u,rc,date:'2026-12-06'}; };
const A=S=>{ const f=S.doc().mf.funds.A; return f.units+'/'+f.inv; };
async function pair(o){ const S=server(DOC()), da={}, db={}, x=device(S,da,o), y=device(S,db); await x.load(); await y.load(); return {S,da,db,x,y}; }
(async()=>{
  /* the gap itself */
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(d=>{ d.stocks.s1.target=20; }); await x.flush(); ok('offline: still to be saved',x.pending());
    y.edit(d=>{ d.watch=d.meta.watch; d.meta.watch.w1={n:'W'}; }); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    const d=S.doc(); ok('offline phone keeps both changes',d.stocks.s1.target===20&&!!d.watch.w1&&!x.pending(),d); ok('and shows both',x.doc().stocks.s1.target===20&&!!x.doc().watch.w1); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(buy('t1',1200,12)); await x.flush(); y.edit(buy('t2',600,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    ok('two different purchases both count',A(S)==='1150/11800'&&S.doc().mf.txs.t1&&S.doc().mf.txs.t2,A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; const t=buy('a_p1_2026-12',1200,12,{pid:'p1',im:'2026-12'}); x.edit(t); y.edit(t); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    ok('the same SIP recorded on both counts once',A(S)==='1100/11200',A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; const t=buy('a_p1_2026-12',1200,12,{pid:'p1',im:'2026-12'}); x.edit(t); x.edit(buy('t1',2400,12)); y.edit(t); y.edit(buy('t2',600,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    ok('a shared SIP plus one of each',A(S)==='1350/14200',A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(buy('typed',1200,12.1,{pid:'p1',im:'2026-12'})); y.edit(buy('a_p1_2026-12',1200,12,{pid:'p1',im:'2026-12'})); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    ok('typed here, recorded there: one instalment',Object.keys(S.doc().mf.txs).length===3&&A(S)==='1099.1736/11200',[A(S),Object.keys(S.doc().mf.txs)]); }
  { const {S,x,y}=await pair(); x.W.net=false; const t=sell('w1',100,1000); x.edit(t); y.edit(t); y.edit(buy('t2',600,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    ok('the same payout on both counts once',A(S)==='950/9600',A(S)); }
  { const {S,x,y}=await pair(); const del=d=>{ const f=d.mf.funds.A; f.units-=100; f.inv-=1000; delete d.mf.txs.old; }; x.W.net=false; x.edit(del); y.edit(del); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    ok('the same entry removed on both, once',A(S)==='900/9000'&&!S.doc().mf.txs.old,A(S)); }
  { const {S,x,y}=await pair(); const fix=(amt,u)=>d=>{ const f=d.mf.funds.A; f.units+=u-100; f.inv+=amt-1000; Object.assign(d.mf.txs.old,{amt,u}); }; x.W.net=false; x.edit(fix(1500,150)); y.edit(fix(1200,120)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush();
    ok('one entry corrected on both: this one stands, units agree',A(S)==='1050/10500'&&S.doc().mf.txs.old.amt===1500,[A(S),S.doc().mf.txs.old]); }
  /* our own save whose answer never came */
  { const {S,x}=await pair(); x.W.lose=true; x.edit(buy('t1',1200,12)); await x.flush(); ok('answer lost: still to be saved',x.pending()&&A(S)==='1100/11200'); x.W.lose=false; x.again(); await settle(); await x.flush(); ok('sent again, counted once',A(S)==='1100/11200'&&!x.pending()&&S.stale===0,A(S)); }
  { const {S,x,y}=await pair(); x.W.lose=true; x.edit(buy('t1',1200,12)); await x.flush(); await y.load(); y.edit(buy('t2',600,12)); await y.flush(); x.W.lose=false; x.edit(buy('t3',2400,12)); await x.flush(); await settle(); await x.flush();
    ok('answer lost, then the other device saved',A(S)==='1350/14200'&&S.stale>0,A(S)); }
  /* closing the app */
  { const {S,da,x,y}=await pair(); x.W.net=false; x.edit(buy('t1',1200,12)); await x.flush(); y.edit(buy('t2',600,12)); await y.flush();
    const z=device(S,da); ok('reopened: the unsaved change is there',z.resumed&&z.pending()&&!!z.doc().mf.txs.t1); await z.load(); await z.flush(); ok('and is combined and saved',A(S)==='1150/11800'&&!z.pending(),A(S)); ok('nothing left behind',da.nivesh_unsent_a===undefined);
    const q=device(S,da); ok('once',!q.resumed); await q.load(); ok('and reads back',q.doc().mf.funds.A.units===1150); }
  { const {S,da,x}=await pair(); x.edit(buy('t1',1200,12)); x.W.lose=true; await x.flush(); const z=device(S,da); await z.load(); await z.flush(); ok('closed before the answer: once',A(S)==='1100/11200'&&!z.pending(),A(S)); }
  { const {S,da,x}=await pair(); x.W.net=false; x.edit(buy('t1',1200,12)); const g=device(S,da,{guest:true}); ok('never picked up by the advisor login',!g.resumed&&da.nivesh_unsent_a!==undefined); }
  { const {S,x}=await pair({full:true}); x.edit(buy('t1',1200,12)); await x.flush(); ok('no room on the device: saves all the same',A(S)==='1100/11200'&&!x.pending()); }
  /* not under an open form */
  { const {S,x,y}=await pair(); y.edit(buy('t2',600,12)); await y.flush(); x.sheet(true); x.edit(buy('t1',1200,12)); await x.flush(); ok('a form is open: waits',x.stale()&&!x.doc().mf.txs.t2&&A(S)==='1050/10600'); x.sheet(false); x.again(); await settle(); await x.flush(); ok('closed: combined',A(S)==='1150/11800'&&!x.pending(),A(S)); }
  /* a restore replaces everything, whatever the server has */
  { const {S,x,y}=await pair(); y.edit(buy('t2',600,12)); await y.flush(); const old=DOC(); old.stocks.s1.target=5; x.replace(old); await x.flush(); ok('a restore is not combined',S.doc().stocks.s1.target===5&&!S.doc().mf.txs.t2); }
  { const {S,da,x,y}=await pair(); x.W.net=false; const old=DOC(); old.stocks.s1.target=5; x.replace(old); await x.flush(); y.edit(buy('t2',600,12)); await y.flush(); const z=device(S,da); await z.load(); await z.flush(); ok('after closing the app it is combined',S.doc().stocks.s1.target===5&&!!S.doc().mf.txs.t2&&!z.pending()); }
  { const {S,da,x,y}=await pair(); x.W.lose=true; const old=DOC(); old.stocks.s1.target=5; x.replace(old); await x.flush(); await y.load(); y.edit(buy('t2',600,12)); y.edit(d=>{ d.stocks.s9={name:'later'}; }); await y.flush();
    x.W.lose=false; x.again(); await settle(); await x.flush(); ok('a restore that had arrived does not undo later work',!!S.doc().mf.txs.t2&&!!S.doc().stocks.s9&&S.doc().stocks.s1.target===5&&!x.pending()); }
  /* figures typed in the fund's own form */
  const form=(u,i,id='A')=>d=>{ d.mf.funds[id].units=u; d.mf.funds[id].inv=i; };
  { const {S,x,y}=await pair(); x.W.lose=true; x.edit(form(1100,11000)); await x.flush(); await y.load(); y.edit(d=>{ d.stocks.s1.target=33; }); await y.flush(); x.W.lose=false; x.again(); await settle(); await x.flush(); ok('units typed, answer lost: once',A(S)==='1100/11000'&&S.doc().stocks.s1.target===33,A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(form(1100,11000)); y.edit(form(1100,11000)); y.edit(buy('t2',600,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('the same units typed on both, and a purchase',A(S)==='1150/11600',A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(form(1100,11000)); y.edit(buy('t2',600,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('units typed here, a purchase there',A(S)==='1150/11600',A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(form(1100,11000)); y.edit(form(1300,13000)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('different units typed on both: this device',A(S)==='1100/11000',A(S)); }
  { const {S,x,y}=await pair(); x.W.lose=true; x.edit(form(1100,11000)); x.edit(d=>{ d.stocks.s1.target=20; }); await x.flush(); await y.load(); y.edit(form(1120,11200)); y.edit(d=>{ d.stocks.s1.target=30; }); await y.flush(); x.W.lose=false; x.again(); await settle(); await x.flush(); ok('answer lost: a later correction elsewhere stands',A(S)==='1120/11200'&&S.doc().stocks.s1.target===30,[A(S),S.doc().stocks.s1.target]); }
  { const {S,x}=await pair(); x.W.lose=true; x.edit(form(1100,11000)); await x.flush(); x.W.net=false; const k=x.know(); for(let i=0;i<60;i++){ x.again(); await settle(); } ok('retries keep one stamp',x.know()===k); x.W.net=true; x.W.lose=false; x.again(); await settle(); await x.flush(); ok('an hour of retries: once',A(S)==='1100/11000'&&S.stale===0,A(S)); }
  /* selling everything, new and deleted funds */
  const all=d=>{ const f=d.mf.funds.A; d.mf.txs.out1={fid:'A',kind:'out',amt:f.units*12,nav:12,u:f.units,rc:f.inv,date:'2026-12-07'}; f.units=0; f.inv=0; };
  { const {S,x,y}=await pair(); x.W.lose=true; x.edit(buy('t1',1200,12)); await x.flush(); await y.load(); y.edit(all); await y.flush(); x.W.lose=false; x.again(); await settle(); await x.flush(); ok('answer lost, then all sold elsewhere',A(S)==='0/0',A(S)); }
  { const {S,x,y}=await pair(); const b=buy('a_p1_2026-12',1200,12,{pid:'p1',im:'2026-12'}); x.W.net=false; x.edit(b); y.edit(b); y.edit(all); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('the same SIP on both, all sold there',A(S)==='0/0',A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(all); y.edit(all); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('all sold on both',A(S)==='0/0',A(S)); }
  { const {S,x,y}=await pair(); x.W.lose=true; x.edit(d=>{ d.mf.funds.N={name:'New',units:100,inv:1000,nav:10}; }); await x.flush(); await y.load(); y.edit(d=>{ const f=d.mf.funds.N; f.units+=50; f.inv+=500; d.mf.txs.n1={fid:'N',kind:'sip',amt:500,nav:10,u:50,date:'2026-12-08'}; }); await y.flush(); x.W.lose=false; x.again(); await settle(); await x.flush(); const f=S.doc().mf.funds.N; ok('a new fund, answer lost, bought into elsewhere',f.units===150&&f.inv===1500,f); }
  { const {S,x,y}=await pair(); x.edit(d=>{ for(let i=0;i<9;i++){ d.mf.funds['F'+i]={name:'F'+i,units:1,inv:1}; d.mf.txs['f'+i]={fid:'F'+i,kind:'in',amt:1}; d.mf.sips['g'+i]={fid:'F'+i,amt:1}; } }); await x.flush(); await y.load(); /* enough that the data-loss guard stays out of it */
    x.W.net=false; x.edit(d=>{ delete d.mf.funds.A; delete d.mf.txs.old; delete d.mf.sips.p1; }); y.edit(buy('t2',600,12.07)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); const m=S.doc().mf; ok('a fund deleted here, bought into there: gone with its entries',!m.funds.A&&!m.txs.t2&&!!m.txs.other&&!m.sips.p1,m); }
  { const {S,x,y}=await pair(); const w=d=>{ const f=d.mf.funds.A; f.units-=50; f.inv-=500; d.mf.txs.ow={fid:'A',kind:'swp',amt:600,nav:12,date:'2025-01-05'}; }; x.W.net=false; x.edit(w); y.edit(buy('t2',600,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('an old payout without its cost, and a purchase there',A(S)==='1000/10100',A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(buy('m1',1200,12,{kind:'in',mv:1,ml:'a'})); y.edit(buy('m2',1200,12,{kind:'in',mv:1,ml:'a,b'})); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('one emailed purchase, a second mail joined on one side: once',A(S)==='1100/11200',A(S)); }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(buy('m1',1200,12)); y.edit(buy('m2',1200,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('two equal but separate purchases both count',A(S)==='1200/12400',A(S)); }
  { const {S,x,y}=await pair(); x.edit(d=>{ d.txns.q={stockId:'s1',side:'buy',qty:10,price:5}; }); await x.flush(); await y.load(); x.W.net=false; x.edit(d=>{ d.txns.q.qty=20; }); y.edit(d=>{ d.txns.q.price=6; }); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); const q=S.doc().txns.q; ok('a share trade is never half of each',q.qty===20&&q.price===5,q); }
  { const tick=d=>{ d.stocks.s1.price=101; d.stocks.s1.prevClose=99; Object.assign(d.mf.funds.A,{nav:12.5,navDate:'30-12-2026',prevNav:12}); };
    for(const [who,first] of [['there',0],['here',1]]){ const {S,x,y}=await pair(); const fill=d=>{ for(let i=0;i<9;i++){ d.stocks['z'+i]={name:'Z'+i}; d.txns['z'+i]={stockId:'z'+i,qty:1}; d.mf.txs['f'+i]={fid:'B',kind:'in',amt:1}; d.mf.sips['g'+i]={fid:'B',amt:1}; } d.txns.q={stockId:'s1',side:'buy',qty:10,price:5}; };
      x.edit(fill); await x.flush(); await y.load(); const del=d=>{ delete d.stocks.s1; delete d.txns.q; delete d.mf.funds.A; delete d.mf.txs.old; delete d.mf.sips.p1; }, open=d=>{ tick(d); d.txns.n={stockId:'s1',side:'buy',qty:1,price:5}; buy('n1',600,12)(d); d.stocks.z1.target=9; };
      x.W.net=false; x.edit(first?del:open); y.edit(first?open:del); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); const d=S.doc(); ok('deleted '+who+', only prices and a purchase on the other: stays deleted',!d.stocks.s1&&!d.txns.q&&!d.txns.n&&!d.mf.funds.A&&!d.mf.txs.n1&&!d.mf.txs.old&&d.stocks.z1.target===9&&!x.pending(),d); } }
  { const {S,x,y}=await pair(); x.W.net=false; x.edit(d=>{ buy('t1',1200,12)(d); d.mf.funds.A.units=+(d.mf.funds.A.units+.006).toFixed(4); }); y.edit(buy('t2',600,12)); await y.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); ok('a tiny typed correction is kept',A(S)==='1150.006/11800',A(S)); }
  /* timing */
  { const {S,da,x}=await pair(); x.W.net=false; x.edit(buy('t1',1200,12)); await x.flush(); const z=device(S,da); let go; z.W.slow=new Promise(r=>go=r); const p=z.load(); await settle(); z.W.hidden=true; await z.save(); await settle(); ok('screen locked while opening: saved',A(S)==='1100/11200'); go(); await p; z.W.hidden=false; z.W.slow=null; ok('the older copy does not undo it',!!z.doc().mf.txs.t1); await z.flush(); z.edit(d=>{ d.stocks.s1.target=77; }); await z.flush(); ok('nor does the next change',A(S)==='1100/11200'&&S.doc().stocks.s1.target===77&&!z.pending(),A(S)); }
  { const {S,x,y}=await pair(); y.edit(buy('t2',600,12)); await y.flush(); let go; x.edit(buy('t1',1200,12)); x.W.slow=new Promise(r=>go=r); await x.flush(); x.sheet(true); go(); x.W.slow=null; await settle(); ok('a form opened during the load is left alone',x.stale()&&!x.doc().mf.txs.t2); x.sheet(false); x.again(); await settle(); await x.flush(); ok('and combined afterwards',A(S)==='1150/11800'&&!x.pending(),A(S)); }
  { const S=server(DOC()), x=device(S,{}); x.W.net=false; await x.load(); x.edit(d=>{ d.stocks.q={name:'q'}; }); await x.flush(); x.W.net=true; x.again(); await settle(); await x.flush(); const d=S.doc(); ok('no copy on the device, first load failed: the change is kept',!!d.stocks.q&&!!d.stocks.s1&&d.mf.funds.A.units===1000,d.stocks); }
  /* the ordinary day costs nothing extra */
  { const {S,x}=await pair(); for(let i=0;i<4;i++){ x.edit(d=>{ d.stocks.s1.target=i; }); await x.flush(); } ok('one device: one save each, never refused',S.saves===4&&S.stale===0&&S.doc().stocks.s1.target===3,[S.saves,S.stale]); }
  { const {S,x,y}=await pair(); y.edit(buy('t2',600,12)); await y.flush(); await x.load(); x.edit(buy('t1',1200,12)); await x.flush(); ok('taking turns: never refused',S.stale===0&&A(S)==='1150/11800'); }
  { const S=server(DOC()); ok('an older app build still saves',S.save({data:DOC()}).saved===true); ok('an empty document is still refused',S.save({base:['2026-12-29T00:00:00.000Z'],data:{stocks:{},txns:{}}}).error==='suspicious_save'); }
  { const S=server(DOC()), t0=S.text; S.unread=true; ok('a stored copy that cannot be read is never replaced',S.save({base:[],data:DOC()}).error==='busy'&&S.text===t0); S.unread=false; S.text='{broken'; ok('a damaged one is',S.save({base:[],data:DOC()}).saved===true); }
  /* at random: everything recorded on 2 or 3 devices is there once, units and cost agree with the entries */
  let seed=1; const rnd=()=>{ seed=(seed*1103515245+12345)&0x7fffffff; return seed/0x7fffffff; }, pick=a=>a[Math.floor(rnd()*a.length)];
  for(let sd=1,t0=Date.now();sd<=(+process.argv[2]||150)&&Date.now()-t0<(+process.argv[3]||15)*1e3;sd++){
    seed=sd*7919+13; let id=0, typedU=0, typedI=0; const N=2+sd%2, S=server(DOC()), disks=[], ds=[], added=new Set(), gone=new Set(), L=[];
    for(let i=0;i<N;i++){ disks.push({}); ds.push(device(S,disks[i])); await ds[i].load(); }
    const mine=D=>Object.keys(D.doc().mf.txs).filter(k=>k!=='other');
    for(let st=0;st<25;st++){ const i=Math.floor(rnd()*N), D=ds[i], q=rnd();
      if(q<.27){ const k='t'+(++id); added.add(k); D.edit(buy(k,100*(1+Math.floor(rnd()*30)),10+Math.floor(rnd()*8),{kind:pick(['sip','in']),mv:1})); L.push(i+' buy '+k); }
      else if(q<.37){ const k='w'+(++id); added.add(k); D.edit(sell(k,5+Math.floor(rnd()*20),50+Math.floor(rnd()*100))); L.push(i+' sell '+k); }
      else if(q<.46){ const k=pick(mine(D).concat('')); if(k){ gone.add(k); D.edit(d=>{ const t=d.mf.txs[k],f=d.mf.funds.A,s=t.kind==='swp'?-1:1; f.units=+(f.units-s*t.u).toFixed(4); f.inv-=s*(t.kind==='swp'?t.rc:t.amt); delete d.mf.txs[k]; }); L.push(i+' del '+k); } }
      else if(q<.54){ const k=pick(mine(D).filter(k=>D.doc().mf.txs[k].kind!=='swp').concat('')); if(k){ gone.add(k); const amt=100*(1+Math.floor(rnd()*30)); D.edit(d=>{ const t=d.mf.txs[k],f=d.mf.funds.A,u=+(amt/t.nav).toFixed(4); f.units=+(f.units-t.u+u).toFixed(4); f.inv+=amt-t.amt; d.mf.txs[k]={...t,amt,u}; }); L.push(i+' edit '+k); } }
      else if(q<.62){ const u=10*(1+Math.floor(rnd()*9)), v=100*(1+Math.floor(rnd()*9)); typedU+=u; typedI+=v; ds[0].edit(d=>{ const f=d.mf.funds.A; f.units=+(f.units+u).toFixed(4); f.inv+=v; }); L.push('0 typed '+u); }
      else if(q<.7){ D.W.net=!D.W.net; L.push(i+' net '+D.W.net); }
      else if(q<.77){ D.W.lose=!D.W.lose; L.push(i+' lose '+D.W.lose); }
      else if(q<.85){ D.W.net=false; ds[i]=device(S,disks[i]); if(rnd()<.7) await ds[i].load(); L.push(i+' reopen'); }
      else if(q<.89){ await D.load(); L.push(i+' load'); }
      else if(q<.93){ let go; D.W.slow=new Promise(r=>go=r); const p=D.load(); await settle(); D.W.hidden=true; const s=D.save(); await settle(); D.W.hidden=false; D.W.slow=null; go(); await p; await s; L.push(i+' locked mid-load'); }
      else { D.again(); await settle(); L.push(i+' again'); }
      if(rnd()<.6){ await ds[i].flush(); L.push(i+' flush'); }
    }
    for(let z=0;z<3;z++) for(const D of ds){ D.W.net=true; D.W.lose=false; D.again(); await settle(); await D.flush(); if(!D.pending()) await D.load(); await D.flush(); }
    const d=S.doc(), f=d.mf.funds.A; let u=900+typedU, v=9000+typedI; for(const t of Object.values(d.mf.txs)) if(t.fid==='A'){ const s=t.kind==='swp'?-1:1; u+=s*t.u; v+=s*(t.kind==='swp'?t.rc:t.amt); }
    const miss=[...added].filter(k=>!gone.has(k)&&!d.mf.txs[k]);
    ok('random run '+sd,Math.abs(u-f.units)<.01&&Math.abs(v-f.inv)<.5&&!miss.length&&!ds.some(D=>D.pending())&&ds.every(D=>JSON.stringify(D.doc().mf.funds)===JSON.stringify(d.mf.funds)),{want:u+'/'+v,got:f.units+'/'+f.inv,miss,pend:ds.map(D=>D.pending()),L:L.join(' | ')});
    if(process.exitCode) break;
  }
  if(!process.exitCode) console.log(n+' passed');
})();
