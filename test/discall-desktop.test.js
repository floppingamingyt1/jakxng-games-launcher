const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
const ctx=await b.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const initFn=()=>{
 window.jakxngApp={isApp:true,info:async()=>({version:'0.1.2',downloadUrl:'x'}),installed:async()=>[],openFolder(){},toggleFullscreen(){},perf:async()=>({readyMs:300,shownMs:900,memMB:210,procs:4}),auth:{verified:async()=>({state:'online'}),cleared:async()=>({state:'none'}),status:async()=>({state:'online'})},games:{play:async()=>({ok:true}),running:async()=>[],setAuth:async()=>true,onClosed:()=>()=>{},install:async()=>({ok:true}),cancel(){},uninstall:async()=>({ok:true}),onProgress:()=>()=>{}},update:{state:async()=>({state:'idle'}),onState:()=>()=>{},check(){},install(){}},captures:{list:async()=>[],remove:async()=>true,reveal:async()=>true,onAdded:()=>()=>{}}};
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
const routeFn=r=>{if(r.request().url().startsWith('https://discall.pages.dev/')){const u=new URL(r.request().url());if(u.pathname.startsWith('/app')) return r.fulfill({contentType:'text/html',body:'<!doctype html><title>DisCall</title><script>window.__q=location.search;const P=(d)=>parent.postMessage(Object.assign({discall:1},d),new URLSearchParams(location.search).get("po"));addEventListener("message",e=>{window.__got=(window.__got||[]).concat([e.data])});setTimeout(()=>{P({type:"ready"});P({type:"state",loggedIn:true,unread:3,user:{id:"d1",username:"jak",name:"Jak"}})},300)</script>DisCall stub'});return r.fulfill({status:404,body:''})}
  const u=new URL(r.request().url());if(u.hostname==='games.test')return r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<!doctype html><title>Chess</title><body><button id="go" onclick="document.title=\'moved\'">Move</button></body>'});if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp,'utf8').replace('const state = {','const state = window.__s = {'),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}if(/^(data:|blob:)/.test(r.request().url()))return r.continue();return r.abort()};
await p.addInitScript(initFn);
await ctx.route('**/*',routeFn);

await p.addInitScript(initFn);
await ctx.route('**/*',routeFn);
await p.goto('http://app.test/');await p.waitForTimeout(5500);
t('DisCall loads quietly in the background once signed in',await p.evaluate(()=>!!document.querySelector('#dcFrame')&&document.querySelector('#dcw').hidden));
await p.click('[data-act="friends"]');await p.waitForTimeout(500);
const tabs=await p.evaluate(()=>[...document.querySelectorAll('#social .so-tab')].map(x=>x.getAttribute('aria-label')+'|'+!!x.querySelector('img.dcl')+'|'+!!x.querySelector('.so-pip')));
console.log(tabs);
t('Friends tab and Messages tab with the DisCall logo',tabs.length===2&&tabs[0].startsWith('Friends')&&tabs[1].startsWith('Messages|true'));
t('unread from DisCall shows on the Messages tab',tabs[1].endsWith('|true'));
await p.click('#social [data-so="tab:chats"]');await p.waitForTimeout(400);
t('pressing Messages opens the DisCall window, not the old chats',await p.evaluate(()=>!document.querySelector('#dcw').hidden&&document.querySelector('#cw').hidden!==false));
const src=await p.evaluate(()=>document.querySelector('#dcFrame').src);
t('it embeds DisCall with embed=1 and the launcher origin',/^https:\/\/discall\.pages\.dev\/app\/\?embed=1&po=http%3A%2F%2Fapp\.test&link=1&gb=0$/.test(src));
t('the window title bar says DisCall with 3 unread',/DisCall/.test(await p.evaluate(()=>document.querySelector('.dcw-bar').innerText))&&/3 unread/.test(await p.evaluate(()=>document.querySelector('.dcw-bar').innerText)));
const fr=p.frames().find(f=>/discall\.pages\.dev/.test(f.url()));
t('DisCall was told hello (not linked yet)',!!fr&&await fr.evaluate(()=>(window.__got||[]).some(m=>m.type==='hello'&&m.linked===false)));
t('DisCall is a side panel the size of the Control Centre panel (414 px wide, left, full height), not a big window',await p.evaluate(()=>{const r=document.querySelector('.dcw-win').getBoundingClientRect();return Math.round(r.width)<=414&&r.left<40&&r.height>innerHeight*0.85}));
await p.keyboard.press('Escape');await p.waitForTimeout(200);
t('Escape closes it, the frame stays loaded',await p.evaluate(()=>document.querySelector('#dcw').hidden&&!!document.querySelector('#dcFrame')));
t('perf readout is off by default',await p.evaluate(()=>!document.getElementById('perfBox')));
await p.evaluate(()=>document.querySelector('#dcw').click());await p.evaluate(()=>{const b=[...document.querySelectorAll('[data-act="settings"]')][0];b&&b.click()});await p.waitForTimeout(500);await p.click('.st-nav [data-st="admin"]');await p.check('#setPerf');await p.waitForTimeout(300);
t('admins see start time and memory when switched on',/Start 0\.90 s.*Memory 210 MB/.test(await p.evaluate(()=>(document.getElementById('perfBox')||{}).textContent||'')));
await p.uncheck('#setPerf');await p.waitForTimeout(200);
t('and it goes away when switched off',await p.evaluate(()=>!document.getElementById('perfBox')));
await p.keyboard.press('Escape');await p.waitForTimeout(300);await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close())});await p.click('[data-nav="web"]');await p.waitForTimeout(1200);
const tile=await p.$('.sx-t');
t('web tile exists',!!tile);if(tile){await tile.click({button:'right'});await p.waitForTimeout(200);t('admins can right-click a web game tile to edit it',/Edit details/.test(await p.evaluate(()=>document.body.innerText)));}
console.log('errors:',errs.slice(0,3));
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
