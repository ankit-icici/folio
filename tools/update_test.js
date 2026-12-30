/* Tests the "New version available" message and its Refresh (index.html, "new version" block) on
   made-up state. Run: node tools/update_test.js */
const fs=require('fs'), path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const a=html.indexOf('/* ---------- new version ----------'), b=html.indexOf('/* ---------- daily backup nudge');
if(a<0||b<0) throw new Error('new version block not found');
const src=html.slice(a,b);
/* the real saving code, not a stand-in: from its own state to the end of saveRemote */
const sa=html.indexOf('/* saving: the save on its way.'), sb=html.indexOf('let lastLoadAt=0, backoffUntil=0;');
if(sa<0||sb<0) throw new Error('saving block not found');
const saveSrc=html.slice(sa,sb);
const VARS='tab lastStockTab sortBy flowPeriod openMonth flowSel flowA flowB flowTouched targetDraft buyDraft planMode planAmt planMoves esopOpen eD mfPeriod mfA mfB mfTab mfSel'.split(' ');
let n=0; const ok=(name,c)=>{ n++; if(!c){ console.error('FAIL '+name); process.exitCode=1; } };
/* one page of the app; `store` is the tab's sessionStorage, shared by the page before and after */
function page(store,o={}){
  const el={innerHTML:'',className:''}, w={post:async(b,q)=>{ w.saves++; w.last=b; if(w.then) w.then(q); if(w.offline) throw new Error('offline'); return {json:async()=>w.refuse&&!b.force?{error:'suspicious_save'}:{saved:true}}; },reloads:0,saves:0,served:'v2',html:'BUILD="v2"',ae:null,...o};
  const f=new Function('W','EL','STORE',`
    const BUILD="v1"; let known=[], synced=null, stale=false, tries=[], editSeq=0, backoffUntil=0, loadP=null; const isGuest=()=>!!W.guest, renderHeroOnly=()=>{}, cacheLocal=()=>{}, keepUnsent=()=>{}, took=()=>{}, loadRemote=async()=>false, safeRender=()=>{}, liveDoc=()=>({stocks:{n:editSeq}}), api=q=>"/exec"; let AUTH={u:W.user||"a"}, sheetOpen=false, pendingSave=false, mfCheckBusy=false, saveTimer=null, scrollY=0;
    let tab="home",lastStockTab="core",sortBy="day",flowPeriod="all",openMonth=null,flowSel={},flowA=null,flowB=null,flowTouched=false,
      targetDraft={},buyDraft={},planMode="add",planAmt="",planMoves={},esopOpen=null,eD={},mfPeriod="fy",mfA=null,mfB=null,mfTab="port",mfSel=null;
    const btn={addEventListener(){}}, app={}, window={stop(){W.stops=(W.stops||0)+1;}}, addEventListener=()=>{}, $=s=>s==="#newv"?EL:(s==="#app"?app:(s==="#status"?null:btn));
    const document={get hidden(){return !!W.hidden;},get activeElement(){return W.ae;}}, location={pathname:"/folio/",reload(){W.reloads++;}};
    const sessionStorage={getItem:k=>STORE[k]===undefined?null:STORE[k],setItem(k,v){ if(W.full) throw new Error("full"); STORE[k]=v; },removeItem(k){delete STORE[k];}};
    const fetch=async (u,o)=>u==="/exec"?W.post(JSON.parse(o.body),self):({text:async()=>/sw\\.js/.test(u)?'const CACHE = "folio-'+W.served+'";':W.html});
    const setInterval=()=>{}, setTimeout=(fn,ms)=>{ if(ms===30000) (W.late=W.late||[]).push(fn); if(ms>=1200) return 1; setImmediate(fn); return 1; }, clearTimeout=()=>{};
    ${saveSrc}
    ${src}
    const self={saveAgain,later:()=>W.late.splice(0).forEach(f=>f()),inert:()=>!!app.inert,saveRemote,saveNow,checkBuild,showNew,goNew,backToPlace,get:()=>({${VARS.join(',')}}),
      set(o){ for(const k in o) eval(k+"=o[k]"); }};
    return self;`)(w,el,store);
  return {...f,w,el};
}
(async()=>{
  let p=page({},{served:'v1'}); await p.checkBuild(); ok('same version: silent',!p.el.innerHTML);
  p=page({},{html:'BUILD="v1"'}); await p.checkBuild(); ok('page not out yet: silent',!p.el.innerHTML);
  p=page({}); await p.checkBuild();
  ok('message with a button',/New version available/.test(p.el.innerHTML)&&/Refresh/.test(p.el.innerHTML)); ok('never reloads by itself',p.w.reloads===0);
  for(const [k,s,ae] of [['a form is open',{sheetOpen:true}],['a save is waiting',{pendingSave:true}],['a check is running',{mfCheckBusy:true}],['scrolled down',{scrollY:300}],['typing',{},{tagName:'INPUT'}]]){
    p=page({}); p.set(s); p.w.ae=ae||null; await p.checkBuild(); ok('waits while '+k,!p.el.innerHTML);
    p.set({sheetOpen:false,pendingSave:false,mfCheckBusy:false,scrollY:0}); p.w.ae=null; p.showNew(); ok('comes up after '+k,/Refresh/.test(p.el.innerHTML)&&!p.w.reloads);
  }
  p=page({},{served:'v0',html:'BUILD="v0"'}); await p.checkBuild(); ok('an older one is not news',!p.el.innerHTML);
  p=page({}); p.set({lastTap:Date.now()}); await p.checkBuild(); ok('not right after a tap',!p.el.innerHTML);
  /* saving first */
  p=page({}); await p.checkBuild(); p.set({pendingSave:true}); await p.goNew(); ok('saves, then refreshes',p.w.saves===1&&p.w.reloads===1);
  p=page({}); await p.checkBuild(); p.set({pendingSave:true}); p.w.offline=true; await p.goNew(); ok('not saved: stays',p.w.reloads===0&&/saved yet/.test(p.el.innerHTML)&&!/disabled/.test(p.el.innerHTML));
  p.w.offline=false; await p.goNew(); ok('works once saved',p.w.reloads===1);
  p=page({}); await p.checkBuild(); p.set({pendingSave:true}); p.w.offline=true; p.w.then=q=>q.set({sheetOpen:true}); await p.goNew(); ok('he opened a form meanwhile: stays',p.w.reloads===0);
  p=page({}); await p.checkBuild(); p.w.ae={tagName:'INPUT',blur(){ p.w.ae=null; p.set({pendingSave:true}); }}; await p.goNew(); ok('the number being typed is stored first',p.w.saves===1&&p.w.reloads===1);
  p=page({},{full:true}); await p.checkBuild(); await p.goNew(); ok('cannot keep the place: stays',p.w.reloads===0);
  p=page({}); await p.checkBuild(); await p.goNew(); ok('nothing can be changed while the new page is coming',p.inert()&&/Updating/.test(p.el.innerHTML)&&/disabled/.test(p.el.innerHTML)); await p.goNew(); ok('a second tap does nothing',p.w.reloads===1);
  p=page({}); await p.checkBuild(); p.saveRemote(); p.set({backoffUntil:Date.now()+3e5}); await p.goNew(); ok('locked: not taken for saved',p.w.reloads===0&&p.w.saves===0); p.set({backoffUntil:0}); await p.goNew(); ok('locked, later: saved, then refreshed',p.w.saves===1&&p.w.reloads===1);
  p=page({},{refuse:true}); await p.checkBuild(); p.saveRemote(); await p.goNew(); ok('refused: stays and says why',p.w.reloads===0&&/blocked/.test(p.el.innerHTML));
  p=page({},{refuse:true}); await p.checkBuild(); p.saveRemote(true); await p.goNew(); ok('a restore keeps its yes',p.w.last.force===true&&p.w.reloads===1); p.saveRemote(); await p.saveNow(); ok('and only until it is stored',p.w.last.force===false);
  { /* an older save still on its way: the newer one waits, so the older can never land last */
    const landed=[]; let free; p=page({}); await p.checkBuild(); let k=0;
    p.w.post=async b=>{ if(++k===1) await new Promise(r=>{ free=r; }); landed.push(b.data.stocks.n); return {json:async()=>({saved:true})}; };
    p.saveRemote(); const one=p.saveNow(); await 0; p.saveRemote(); const go=p.goNew(); await new Promise(r=>setImmediate(r)); ok('one save at a time',k===1&&!p.w.reloads); free(); await one; await go; ok('the newest lands last',landed.join()==='1,2'&&p.w.reloads===1); }
  { /* he confirms a restore while an ordinary save is on its way: his yes survives that save */
    const sent=[]; let free; p=page({}); await p.checkBuild();
    p.w.post=async b=>{ sent.push(b.force); if(sent.length===1) await new Promise(r=>{ free=r; }); return {json:async()=>({saved:true})}; };
    p.saveRemote(); const one=p.saveNow(); await 0; p.saveRemote(true); const two=p.saveNow(); free(); await one; await two; ok('a restore behind another save keeps its yes',sent.join()==='false,true'); }
  { /* leaving the app with a save on its way: the last edit goes out at once, it cannot wait */
    let k=0; p=page({}); p.w.post=async()=>{ k++; return new Promise(()=>{}); };
    p.saveRemote(); p.saveNow(); await 0; p.saveRemote(); p.w.hidden=true; p.saveNow(); await new Promise(r=>setImmediate(r)); ok('leaving the app does not wait',k===2); }
  p=page({}); await p.checkBuild(); await p.goNew(); p.later(); ok('the page never came: called off, usable again',p.w.stops===1&&!p.inert()&&!/disabled/.test(p.el.innerHTML)); await p.goNew(); ok('and can be tried again',p.w.reloads===2);
  p=page({},{offline:true}); p.saveRemote(); await p.saveNow(); p.w.offline=false; p.saveAgain(); await new Promise(r=>setImmediate(r)); ok('a failed save goes out again',p.w.saves===2); p.saveAgain(); ok('once',p.w.saves===2);
  p=page({},{refuse:true}); p.saveRemote(); await p.saveNow(); p.saveAgain(); ok('a refused one does not',p.w.saves===1);
  const has=(fn,x)=>{ const i=html.indexOf(fn); return i>0&&html.slice(i,html.indexOf('\n}',i)).includes(x); };
  ok('sign-out clears what was waiting',has('function signOut()','pendingSave=saveForce=saveNo=stale=false')); ok('signing in ends the lock',has('function mountSetup(','backoffUntil=0')); ok('nothing is recorded while refreshing',has('async function mfAutoRun()','&&!newWait'));
  ok('the retry is wired up',/setInterval\(saveAgain,60000\)/.test(html)&&/addEventListener\("visibilitychange"[\s\S]{0,900}?\n  saveAgain\(\);/.test(html));
  ok('the message has its place on the page',/id="newv"/.test(html.slice(html.indexOf('function shellHTML'),html.indexOf('function shellHTML')+1500)));
  const boot=html.slice(html.indexOf('(async function boot()')); ok('start-up goes back to his screen',boot.indexOf('backToPlace()')>0&&boot.indexOf('backToPlace()')<boot.indexOf('render()'));
  /* back where he was */
  const want={tab:'plan',lastStockTab:'plan',sortBy:'name',flowPeriod:'cus',openMonth:'2026-05',flowSel:{'2026-05':1},flowA:'2026-04',flowB:'2026-06',flowTouched:true,
    targetDraft:{x:'12.'},buyDraft:{x:'9'},planMode:'wd',planAmt:'5000',planMoves:{x:'70'},esopOpen:'V1',eD:{V1:{p:'3'}},mfPeriod:'cus',mfA:'2026-01',mfB:'2026-02',mfTab:'sip',mfSel:'f1'};
  ok('every screen setting is in the test',VARS.every(k=>k in want));
  let st={}; p=page(st); await p.checkBuild(); p.set({...want,scrollY:640}); await p.goNew();
  let q=page(st), y=(q.backToPlace()||{}).y; ok('same screen, same numbers',JSON.stringify(q.get())===JSON.stringify(Object.fromEntries(VARS.map(k=>[k,want[k]])))); ok('same spot',y===640);
  ok('used once',Object.keys(st).length===0&&page(st).backToPlace()===null);
  st={}; p=page(st); await p.checkBuild(); p.set(want); await p.goNew(); q=page(st,{user:'b'}); q.backToPlace(); ok('never for another login',q.get().tab==='home'&&q.get().planAmt==='');
  st={folio_back:JSON.stringify({u:'a',at:Date.now()-4e5,y:5,v:want})}; q=page(st); ok('an old one is ignored',q.backToPlace()===null&&q.get().tab==='home');
  /* a screen setting added later must be kept too: every top-level `let` is either in the lists or known not to matter */
  const keep=(src.match(/place=\(\)=>\(\{([^}]*)\}\)/)||[])[1].split(',').map(x=>x.trim()).sort().join(), back=[...src.match(/\(\{(tab=tab[\s\S]*?)\}=v\)/)[1].matchAll(/(\w+)=\1/g)].map(m=>m[1]).sort().join();
  ok('kept and restored lists agree',keep===back&&keep===[...VARS].sort().join());
  const SKIP=new Set('known synced stale tries saveErr replaceTill saving saveForce saveNo lastTap mfOffFail mfNavMemo mfOff mfOffJob mfAsked esopDefaults MFKIND ERRS AUTH stocks txns meta ready live sheetOpen sheetNo sync failCount lastQuotes idx saveTimer pendingSave editSeq MASK lastLoadAt backoffUntil loadP newBuild buildAt newWait mfSyncAt mfNavHist mfNavAt mfNavLo mfNavFail mfNavGone mfNavShort mfNavTried mfNavLoading mfLumpWarming mfLumpTimer mfNavWarming mfNavTimer mfMail mfMailAt mfAutoBusy mfChecks mfCheckBusy mfTimer mfSeq searchTimer searchSeq recTimer tapsBound watchTimer watchSeq watchKind addTimer addSeq'.split(' '));
  const top=[...html.slice(html.indexOf('"use strict"')).replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/^(?:let|const(?= \w+=(?:\{|\[\]|new (?:Map|Set))))\s([^\n]*)/gm)].flatMap(m=>{ let d=0,s='',out=[]; for(const c of m[1].split(/; ?(?:try|const)\b/)[0]){ if('({['.includes(c)) d++; if(')}]'.includes(c)) d--; if(c===','&&!d){ out.push(s); s=''; } else s+=c; } out.push(s); return out.map(x=>(x.match(/^\s*(\w+)/)||[])[1]).filter(Boolean); });
  const odd=top.filter(k=>!VARS.includes(k)&&!SKIP.has(k)); ok('unlisted screen state: '+odd,!odd.length);
  if(!process.exitCode) console.log(n+' passed');
})();
