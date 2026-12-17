const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
const ctx=await b.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const initFn=()=>{
 window.jakxngApp={isApp:true,info:async()=>({version:'0.1.2',downloadUrl:'x'}),installed:async()=>[],openFolder(){},toggleFullscreen(){},auth:{verified:async()=>({state:'online'}),cleared:async()=>({state:'none'}),status:async()=>({state:'online'})},games:{play:async()=>({ok:true}),running:async()=>[],setAuth:async()=>true,onClosed:()=>()=>{},install:async()=>({ok:true}),cancel(){},uninstall:async()=>({ok:true}),onProgress:()=>()=>{}},update:{state:async()=>({state:'idle'}),onState:()=>()=>{},check(){},install(){}},captures:{list:async()=>[],remove:async()=>true,reveal:async()=>true,onAdded:()=>()=>{}}};
 const now=Date.now(),iso=h=>new Date(now-h*36e5).toISOString();
 const DB={
  games:[{id:'g1',title:'The Siege',version:'1.2',available_on:'both',featured:false,updated_at:iso(5),description:'x'},{id:'22222222-2222-4222-8222-222222222222',title:'Chess Web',version:'1.0',available_on:'web',game_url:'https://games.test/chess/index.html',featured:false,updated_at:iso(9),description:'x'},{id:'g3',title:'Dune Racer',version:'0.4',available_on:'launcher',featured:false,updated_at:iso(30),description:'x'}],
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
 window.supabase={createClient:()=>({from:q,rpc:()=>Promise.resolve({data:{},error:null}),channel:ch,removeChannel(){},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user},error:null}),signOut:async()=>({}),onAuthStateChange:cb=>{setTimeout(()=>cb('INITIAL_SESSION',session),0);return{data:{subscription:{unsubscribe(){}}}}},mfa:{listFactors:async()=>({data:{totp:[],all:[]}}),getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}})}}})}};
const routeFn=r=>{const u=new URL(r.request().url());if(u.hostname==='games.test')return r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<!doctype html><title>Chess</title><body><button id="go" onclick="document.title=\'moved\'">Move</button></body>'});if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp,'utf8').replace('const state = {','const state = window.__s = {'),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}if(/^(data:|blob:)/.test(r.request().url()))return r.continue();return r.abort()};
await p.addInitScript(initFn);
await ctx.route('**/*',routeFn);
await p.goto('http://app.test/');await p.waitForTimeout(1800);
const s=await p.evaluate(()=>({all:window.__s.adminGames.map(g=>g.id),games:window.__s.games.map(g=>g.id),web:window.__s.webGames.map(g=>g.id)}));
t('admins still see all 3 games',s.all.join()==='g1,22222222-2222-4222-8222-222222222222,g3');
t('lookup list = launcher games first, then web games',s.games.join()==='g1,22222222-2222-4222-8222-222222222222');
t('Web games list = website games only (Chess Web)',s.web.join()==='22222222-2222-4222-8222-222222222222');
t('a launcher game is never in Web games',!s.web.includes('g3')&&!s.web.includes('g1'));
const txt=()=>p.evaluate(()=>document.querySelector('#page').innerText);
const navs=await p.evaluate(()=>[...document.querySelectorAll('.side .nav')].filter(x=>!x.hidden).map(x=>x.textContent.trim()));
t('left bar: Store, Library, Web games (in that order)',navs.join('|')==='Store|Library|Web games');
t('Library is still the home screen',await p.evaluate(()=>document.querySelector('.nav.on').dataset.nav==='library'));
let s2=await txt();
t('Library shows the Siege, not the web game',/The Siege/.test(s2)&&!/Chess Web/.test(s2));
await p.click('.side [data-nav="web"]');await p.waitForTimeout(500);
s2=await txt();
t('Web games tab opens and is highlighted',/Web games/.test(s2)&&await p.evaluate(()=>document.querySelector('.nav.on').dataset.nav==='web'));
t('it lists the web game, not the launcher game',/Chess Web/.test(s2)&&!/The Siege/.test(s2)&&!/Dune Racer/.test(s2));
t('card has a Play button',await p.evaluate(()=>/Play/.test(document.querySelector('#page .card .pl').textContent)));
await p.screenshot({path:'/tmp/claude-0/shots/web-tab.png'});
await p.click('#page .card .pl');await p.waitForTimeout(900);
t('Play opens the player',await p.evaluate(()=>!document.getElementById('player').hidden));
t('the player shows the game title',(await p.evaluate(()=>document.getElementById('ptitle').textContent))==='Chess Web');
const fr=p.frameLocator('#stage iframe');
t('the web game runs inside the app',await fr.locator('#go').isVisible());
await fr.locator('#go').click();
let gt='';for(const f of p.frames()){if(f===p.mainFrame())continue;try{gt=await f.evaluate(()=>document.title);if(gt==='moved')break}catch{}}
t('the game is interactive (a click inside it ran its code)',gt==='moved');
t('playtime is recorded for the account',await p.evaluate(({id})=>(window.__ins||[]).some(x=>x[0]==='play_sessions'&&x[1].game_id===id),{id:'22222222-2222-4222-8222-222222222222'}));
await p.screenshot({path:'/tmp/claude-0/shots/web-play.png'});
await p.evaluate(()=>document.fullscreenElement&&document.exitFullscreen());await p.waitForTimeout(400);await p.click('#pback');await p.waitForTimeout(500);
t('Back returns to Web games',await p.evaluate(()=>document.getElementById('player').hidden&&document.querySelector('.nav.on').dataset.nav==='web'));
await ctx.setOffline(true);await p.waitForTimeout(100);
await p.click('#page .card .pl');await p.waitForTimeout(500);
t('offline: no player, a clear message instead',await p.evaluate(()=>document.getElementById('player').hidden&&/need the internet/i.test(document.body.innerText)));
await ctx.setOffline(false);
await p.click('#page [data-tab="fav"]');await p.waitForTimeout(250);
t('Favourites tab is empty with a hint',/No favourite web games/.test(await txt()));
await p.click('#page [data-tab="all"]');await p.waitForTimeout(250);
await p.click('#page [data-layout="list"]');await p.waitForTimeout(250);
t('list layout works',(await p.$$('#page .lgrid.list .lrow')).length===1);
await p.click('.side [data-nav="library"]');await p.waitForTimeout(400);
t('back to Library: still only launcher games',/The Siege/.test(await txt())&&!/Chess Web/.test(await txt()));
await p.click('.side [data-nav="store"]');await p.waitForTimeout(400);
t('Store keeps web games out of Browse games, and shows them only in their own Play instantly row',await p.evaluate(()=>!/Chess Web/.test(document.querySelector('.sx-grid').innerText)&&/Chess Web/.test(document.querySelector('.sx-row').innerText)));
t('no page errors',errs.length===0);if(errs.length)console.log(errs);
await ctx.close();

// ---- offline start: reuse the saved list ----
{
 const c2=await b.newContext({viewport:{width:1280,height:800}});
 const q=await c2.newPage();const e2=[];q.on('pageerror',e=>e2.push(e.message));
 await q.addInitScript(initFn);
 await c2.route('**/*',routeFn);
 await q.goto('http://app.test/');await q.waitForTimeout(1500);
 const online=await q.evaluate(()=>!!localStorage.getItem('jgl.games')&&!!localStorage.getItem('jgl.builds'));
 t('the game list is saved after a normal start',online);
 // second start: the database now fails
 await q.addInitScript(()=>{window.__DOWN=true});
 await q.reload();await q.waitForTimeout(1500);
 const s3=await q.evaluate(()=>document.querySelector('#page').innerText);
 t('offline start still shows the saved Library',/The Siege/.test(s3));
 t('with a note that it is the old list',/last visit/.test(s3)&&/Installed games still play/.test(s3));
 await q.click('.side [data-nav="web"]');await q.waitForTimeout(400);
 t('offline: Web games tab does not claim there are none',!/No web games yet/.test(await q.evaluate(()=>document.querySelector('#page').innerText)));
 t('no page errors (offline start)',e2.length===0);if(e2.length)console.log(e2);
 await c2.close();
}
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
