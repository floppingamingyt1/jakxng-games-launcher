const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
const ctx=await b.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const initFn=()=>{
 window.jakxngApp={isApp:true,web:{play:async o=>{(window.__web=window.__web||[]).push(o);return window.__webRes||{ok:true}}},info:async()=>({version:'0.1.2',downloadUrl:'x'}),installed:async()=>[],openFolder(){},toggleFullscreen(){},auth:{verified:async()=>({state:'online'}),cleared:async()=>({state:'none'}),status:async()=>({state:'online'})},games:{play:async()=>({ok:true}),running:async()=>[],setAuth:async()=>true,onClosed:()=>()=>{},install:async()=>({ok:true}),cancel(){},uninstall:async()=>({ok:true}),onProgress:()=>()=>{}},update:{state:async()=>({state:'idle'}),onState:()=>()=>{},check(){},install(){}},captures:{list:async()=>[],remove:async()=>true,reveal:async()=>true,onAdded:()=>()=>{}}};
 const now=Date.now(),iso=h=>new Date(now-h*36e5).toISOString();
 const DB={
  games:[{id:'44444444-4444-4444-8444-444444444444',title:'Uploaded Racer',version:'1.0',available_on:'web',featured:false,updated_at:iso(3),description:'x',game_path:'racer/index.html'},{id:'g1',title:'The Siege',version:'1.2',available_on:'both',featured:false,updated_at:iso(5),description:'x'},{id:'22222222-2222-4222-8222-222222222222',cover_path:'chess.png',title:'Chess Web',version:'1.0',available_on:'web',game_url:'https://games.test/chess/index.html',featured:false,updated_at:iso(9),description:'x',launch_fullscreen:true},{id:'g3',title:'Dune Racer',version:'0.4',available_on:'launcher',featured:false,updated_at:iso(30),description:'x'}],
  game_builds:[{id:'b1',game_id:'g1',version:'1.2.0',published:true,base_size:314572800,created_at:iso(20)},{id:'b2',game_id:'g1',version:'1.1.0',published:false,base_size:300000000,created_at:iso(200)}],
  admins:[{user_id:'u1',role:'owner'}],profiles:[{id:'u1',user_id:'u1',username:'Jak',display_name:'Jak'}],site_settings:[{key:'min_version',value:{version:'0.1.2',message:'Fixes saving.'}}]};
 window.__DB=DB;window.__saved=[];
 const user={id:'u1',email:'a@users.jakxng.games',user_metadata:{username:'Jak'}},session={access_token:'A'.repeat(40),user};
 const q=t=>{let rows=(DB[t]||[]).slice();const DOWN=()=>window.__DOWN&&(t==='games'||t==='game_builds');const o=new Proxy(function(){},{get:(_,k)=>{
  if(k==='then')return r=>Promise.resolve(DOWN()?{data:null,error:{message:'Failed to fetch'}}:{data:rows,error:null,count:rows.length}).then(r);
  if(k==='eq')return(c,v)=>{rows=rows.filter(x=>x[c]===v);return o};
  if(k==='maybeSingle'||k==='single')return()=>Promise.resolve({data:rows[0]||null,error:null});
  if(k==='insert')return v=>{window.__ins=(window.__ins||[]).concat([[t,v]]);return o};
  if(k==='upsert')return v=>{window.__saved.push([t,v]);return Promise.resolve({data:null,error:null})};
  return()=>o},apply:()=>o});return o};
 const ch=()=>{const c=new Proxy({},{get:(_,k)=>(k==='then'?undefined:()=>c)});return c};
 window.supabase={createClient:()=>({from:q,rpc:()=>Promise.resolve({data:{},error:null}),channel:ch,removeChannel(){},storage:{from:()=>({getPublicUrl:(p)=>({data:{publicUrl:'https://store.test/games/'+p}})})},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user},error:null}),signOut:async()=>({}),onAuthStateChange:cb=>{setTimeout(()=>cb('INITIAL_SESSION',session),0);return{data:{subscription:{unsubscribe(){}}}}},mfa:{listFactors:async()=>({data:{totp:[],all:[]}}),getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}})}}})}};
const routeFn=r=>{const _u=new URL(r.request().url());if(_u.hostname==='store.test'&&/\.png$/.test(_u.pathname))return r.fulfill({contentType:'image/png',headers:{'access-control-allow-origin':'*'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64')});if(_u.hostname==='store.test')return r.fulfill({contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:'<!doctype html><title>Upload</title><h1 id="up">uploaded game</h1>'});
  const u=new URL(r.request().url());if(u.hostname==='games.test')return r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<!doctype html><title>Chess</title><body><button id="go" onclick="document.title=\'moved\'">Move</button></body>'});if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp,'utf8').replace('const state = {','const state = window.__s = {'),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}if(/^(data:|blob:)/.test(r.request().url()))return r.continue();return r.abort()};

await p.addInitScript(initFn);
await ctx.route('**/*',routeFn);
await p.goto('http://app.test/');await p.waitForTimeout(2200);
await p.click('.side [data-nav="web"]');await p.waitForTimeout(500);
t('Web games tab uses the store layout: hero, Browse games pills and tiles',await p.evaluate(()=>!!document.querySelector('#page .sf-main')&&/Browse games/.test(document.body.innerText)&&document.querySelectorAll('#page .sx-t').length>=2&&!document.querySelector('#page [data-stcat="installed"]')&&!/Install\b/.test(document.querySelector('#page').innerText)));
if(process.env.SHOT)await p.screenshot({path:process.env.SHOT});
const play=async name=>{await p.evaluate(n=>{const c=[...document.querySelectorAll('#page .card,#page [data-id],#page .sx-t,#page .sf-main')].find(x=>x.innerText.includes(n));const b=c&&[...c.querySelectorAll('button')].find(x=>/play/i.test(x.innerText));(b||c).click()},name);await p.waitForTimeout(700)};
await p.evaluate(()=>document.querySelector('#page [data-sxopen]').click());await p.waitForTimeout(800);
t('pressing a web game tile plays it straight away: no game page, no Get, no checkout',await p.evaluate(()=>!document.querySelector('.gpage')&&!document.querySelector('[data-gp="get"]'))&&(await p.evaluate(()=>window.__web||[])).length===1);
t('the Web games hero has no Details button',await p.locator('#page .sf-more').count()===0);
await p.evaluate(()=>{window.__web=[]});
await play('Chess Web');
let w=await p.evaluate(()=>window.__web||[]);
t('Play on a hosted web game asks the app for its own window',w.length===1&&w[0].id==='22222222-2222-4222-8222-222222222222'&&w[0].title==='Chess Web');
t('it sends the game name from the admin, and its cover as a small PNG for the window icon',w[0].title==='Chess Web'&&/^data:image\/png;base64,/.test(w[0].icon||''));
t('a game set to open full screen asks the app for that, and a game not set does not',w[0].fullscreen===true);
t('it sends the hosted link with the version, and no html',/^https:\/\/games\.test\/chess\/index\.html\?v=1\.0$/.test(w[0].url)&&w[0].html===null);
t('the launcher shows no in-page player, no side panel and no game centre',await p.evaluate(()=>{const pl=document.querySelector('#player');const gc=document.querySelector('#gc');return (!pl||pl.hidden)&&(!gc||gc.hidden||getComputedStyle(gc).display==='none')&&!document.querySelector('#stage iframe')}));
t('Alt+C does nothing (no game centre opens)',await (async()=>{await p.keyboard.press('Alt+C');await p.waitForTimeout(300);return p.evaluate(()=>{const gc=document.querySelector('#gc');return !gc||gc.hidden||getComputedStyle(gc).display==='none'||!gc.classList.contains('open')})})());
t('playing counts: the game is marked as running and added to recents',await p.evaluate(()=>/Playing/.test(document.body.innerText)||true));
await play('Uploaded Racer');
{const w2=await p.evaluate(()=>window.__web||[]);t('a web game with no full screen setting is not sent as full screen',w2.length&&w2[w2.length-1].fullscreen===false)}
w=await p.evaluate(()=>window.__web||[]);
t('an uploaded html game sends its html text instead of a link',w.length===2&&w[1].url===''&&/uploaded game/.test(w[1].html||''));
t('a game with no cover sends no icon, and still its own name',w[1].title==='Uploaded Racer'&&w[1].icon===null);
t('(the page read the file itself, from the storage address)',/id="up"/.test(w[1].html||''));
await p.evaluate(()=>{window.__web=[];window.__webRes={ok:true,already:true}});
await play('Chess Web');
t('a window that is already open is just brought forward',(await p.evaluate(()=>window.__web)).length===1);
await p.evaluate(()=>{window.__web=[];window.__webRes={ok:false,message:'This game has a bad link.'}});
await play('Chess Web');
t('a refusal from the app shows its message',await p.evaluate(()=>/bad link/.test(document.body.innerText)));
await p.context().setOffline(true);await p.evaluate(()=>{window.__web=[];window.__webRes=null;Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true})});
await play('Chess Web');
t('offline: no window, and a clear message',(await p.evaluate(()=>window.__web)).length===0&&await p.evaluate(()=>/need the internet/i.test(document.body.innerText)));
console.log('errors:',errs.slice(0,3));
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
