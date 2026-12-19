const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
const ctx=await b.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const initFn=()=>{
 window.jakxngApp={isApp:true,downloads:{add:async o=>{(window.__dl=window.__dl||[]).push(o);return{ok:true,item:{id:o.id,title:o.title,version:o.version,status:'active',done:1000,total:o.builds[0].size,speed:1000,update:false,builds:o.builds}}},list:async()=>[],pause:async()=>{},resume:async()=>{},cancel:async()=>{},top:async()=>{},pauseAll:async()=>{},resumeAll:async()=>{},clearFinished:async()=>{},retryOffline:async()=>{},onState:()=>()=>{},onDone:()=>()=>{}},info:async()=>({version:'0.1.2',downloadUrl:'x'}),installed:async()=>[{id:'g1',version:'1.1.0'},{id:'g3',version:'0.4.0'}],openFolder(){},toggleFullscreen(){},auth:{verified:async()=>({state:'online'}),cleared:async()=>({state:'none'}),status:async()=>({state:'online'})},games:{play:async()=>({ok:true}),running:async()=>[],setAuth:async()=>true,onClosed:()=>()=>{},install:async()=>({ok:true}),cancel(){},uninstall:async()=>({ok:true}),onProgress:()=>()=>{}},update:{state:async()=>({state:'idle'}),onState:()=>()=>{},check(){},install(){}},captures:{list:async()=>[],remove:async()=>true,reveal:async()=>true,onAdded:()=>()=>{}}};
 const now=Date.now(),iso=h=>new Date(now-h*36e5).toISOString();
 const DB={
  games:[{id:'g4',title:'Neon Drift',version:'1.0',available_on:'launcher',featured:false,created_at:iso(2),updated_at:iso(2),description:'A fast arcade racer through a neon city. Drift, boost and beat your friends on the leaderboard.'},{id:'g1',title:'The Siege',version:'1.2',available_on:'both',featured:true,created_at:iso(90),updated_at:iso(5),description:'x'},{id:'22222222-2222-4222-8222-222222222222',title:'Chess Web',version:'1.0',available_on:'web',game_url:'https://games.test/chess/index.html',featured:false,updated_at:iso(9),description:'x'},{id:'g3',title:'Dune Racer',version:'0.4',available_on:'launcher',featured:true,created_at:iso(90),updated_at:iso(30),description:'x'}],
  game_builds:[{id:'b4',game_id:'g4',version:'1.0.0',published:true,base_size:520000000,created_at:iso(2)},{id:'b3',game_id:'g3',version:'0.4.0',published:true,base_size:200000000,created_at:iso(30)},{id:'b1',game_id:'g1',version:'1.2.0',published:true,base_size:314572800,created_at:iso(20)},{id:'b2',game_id:'g1',version:'1.1.0',published:false,base_size:300000000,created_at:iso(200)}],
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
await p.goto('http://app.test/');await p.waitForTimeout(2200);
await p.click('.side [data-nav="store"]');await p.waitForTimeout(600);
const q=s=>p.evaluate(s);
t('the store opens with the featured banner and its info panel',await q(()=>!!document.querySelector('#sf .sf-art')&&!!document.querySelector('#sf .sf-info h2')));
t('the banner shows a Play, Install or Update button, Favourite and Details',await q(()=>{const b=[...document.querySelectorAll('#sf .sf-btns > *')].map(x=>x.textContent.trim());return b.length===3&&/^(Play|Install|Update)/.test(b[0])&&/Favourite/.test(b[1])&&/Details/.test(b[2])}));
t('there are browse tabs with counts',await q(()=>[...document.querySelectorAll('.sx-tab')].map(x=>x.textContent).join('|')));
console.log(await q(()=>[...document.querySelectorAll('.sx-tab')].map(x=>x.textContent).join('|')));
t('All games shows every launcher game as a tile',await q(()=>document.querySelectorAll('.sx-sec .sx-grid .sx-t').length===3));
const sub=await q(()=>Object.fromEntries([...document.querySelectorAll('.sx-grid .sx-t')].map(x=>[x.querySelector('h3').textContent,x.querySelector('.sx-s').textContent])));
console.log(sub);
t('an uninstalled game says Free with its size',/Free · .*MB/.test(sub['Neon Drift']||''));
t('an installed game says Installed',/^Installed/.test(sub['Dune Racer']||''));
t('a game with a newer build says Update ready',/^Update ready/.test(sub['The Siege']||''));
t('the web games row is there and plays without install',await q(()=>!!document.querySelector('.sx-row [data-sxweb]')));
await p.screenshot({path:'/tmp/claude-0/shots/store-1.png'});
// tabs
await p.click('.sx-tab[data-stcat="installed"]');await p.waitForTimeout(250);
t('Installed tab shows only installed games',await q(()=>[...document.querySelectorAll('.sx-grid .sx-t h3')].map(x=>x.textContent).sort().join(',')==='Dune Racer,The Siege'));
await p.click('.sx-tab[data-stcat="new"]');await p.waitForTimeout(250);
t('New and updated tab shows the new game',await q(()=>[...document.querySelectorAll('.sx-grid .sx-t h3')].some(x=>x.textContent==='Neon Drift')));
await p.click('.sx-tab[data-stcat="fav"]');await p.waitForTimeout(250);
t('Favourites tab says so when empty',await q(()=>/No favourites yet/.test(document.querySelector('.sx-sec').innerText)));
await p.click('.sx-tab[data-stcat="all"]');await p.waitForTimeout(250);
// banner paging
const first=await q(()=>document.querySelector('#sf h2').textContent);
await p.click('#sf .sf-dot:not(.on)');await p.waitForTimeout(400);
t('a dot changes the featured game',await q(()=>document.querySelector('#sf h2').textContent)!==first);
// tile click opens details
await p.evaluate(()=>[...document.querySelectorAll('.sx-grid .sx-t')].find(x=>/Neon/.test(x.innerText)).click());await p.waitForTimeout(500);
t('clicking a tile opens its game page',await q(()=>!!document.querySelector('.gpage h1')&&/Neon Drift/.test(document.querySelector('.gpage h1').textContent)));
await p.evaluate(()=>document.querySelector('.gpage [data-gp="close"]').click());
await p.keyboard.press('Escape');await p.waitForTimeout(300);
// install from the tile button

t('the install button on a tile starts the download',await (async()=>{await p.evaluate(()=>{const t=[...document.querySelectorAll('.sx-grid .sx-t')].find(x=>/Neon/.test(x.innerText));t.querySelector('[data-sxact]').click()});await p.waitForTimeout(700);return q(()=>!!(window.__dl&&window.__dl.length)&&window.__dl[0].id==='g4')})());
console.log('errors:',errs.slice(0,3));
await p.click('.sx-tab[data-stcat="all"]');await p.setViewportSize({width:1280,height:1500});await p.waitForTimeout(500);await p.screenshot({path:'/tmp/claude-0/shots/store-2.png'});
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
