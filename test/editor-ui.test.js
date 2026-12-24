const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
const ctx=await b.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const initFn=()=>{
 try{if(!localStorage.getItem('played'))localStorage.setItem('played','["g1"]')}catch(e){}
 window.jakxngApp={isApp:true,info:async()=>({version:'0.1.2',downloadUrl:'x'}),installed:async()=>[],openFolder(){},toggleFullscreen(){},auth:{verified:async()=>({state:'online'}),cleared:async()=>({state:'none'}),status:async()=>({state:'online'})},games:{play:async(a)=>{window.__games.push(a);return{ok:true}},running:async()=>[],setAuth:async()=>true,onClosed:()=>()=>{},install:async()=>({ok:true}),cancel(){},uninstall:async()=>({ok:true}),onProgress:()=>()=>{}},update:{state:async()=>({state:'idle'}),onState:()=>()=>{},check(){},install(){}},captures:{list:async()=>[],remove:async()=>true,reveal:async()=>true,onAdded:()=>()=>{}}};
 const now=Date.now(),iso=h=>new Date(now-h*36e5).toISOString();
 const DB={
  games:[
  {id:'g1',title:'The Siege',version:3,available_on:'both',featured:false,updated_at:iso(5),description:'x',game_url:'https://x.test/g1/index.html',allow_storage:false,changelog:''},
  {id:'g2',title:'Chess Web',version:1,available_on:'web',featured:false,updated_at:iso(9),description:'x',game_url:'https://x.test/g2/index.html',allow_storage:false,changelog:''},
  {id:'g3',title:'Dune Racer',version:1,available_on:'launcher',featured:false,updated_at:iso(30),description:'x',allow_storage:false,changelog:''},
  {id:'g4',title:'File Game',version:2,available_on:'web',featured:false,updated_at:iso(40),description:'x',game_path:'g4/v2-old.html',allow_storage:false,changelog:''}],
  game_builds:[{id:'b1',game_id:'g1',version:'1.2.0',published:true,base_size:314572800,created_at:iso(20)},{id:'b2',game_id:'g1',version:'1.1.0',published:false,base_size:300000000,created_at:iso(200)}],
  admins:[{user_id:'u1',role:'owner'}],profiles:[{id:'u1',user_id:'u1',username:'Jak',display_name:'Jak'}],site_settings:[{key:'min_version',value:{version:'0.1.2',message:'Fixes saving.'}}]};
 window.__DB=DB;window.__saved=[];window.__st=[];window.__upd=[];window.__games=[];
 const user={id:'u1',email:'a@users.jakxng.games',user_metadata:{username:'Jak'}},session={access_token:'A'.repeat(40),user};
 const q=t=>{let rows=(DB[t]||[]).slice();const DOWN=()=>window.__DOWN&&(t==='games'||t==='game_builds');const o=new Proxy(function(){},{get:(_,k)=>{
  if(k==='then')return r=>Promise.resolve(DOWN()?{data:null,error:{message:'Failed to fetch'}}:{data:rows,error:null,count:rows.length}).then(r);
  if(k==='eq')return(c,v)=>{rows=rows.filter(x=>x[c]===v);return o};
  if(k==='maybeSingle'||k==='single')return()=>Promise.resolve({data:rows[0]||null,error:null});
  if(k==='insert')return v=>{window.__ins=(window.__ins||[]).concat([[t,v]]);return o};
  if(k==='update')return v=>{window.__upd.push([t,v]);return o};
  if(k==='upsert')return v=>{window.__saved.push([t,v]);return Promise.resolve({data:null,error:null})};
  return()=>o},apply:()=>o});return o};
 const ch=()=>{const c=new Proxy({},{get:(_,k)=>(k==='then'?undefined:()=>c)});return c};
 window.supabase={createClient:()=>({from:q,rpc:()=>Promise.resolve({data:{},error:null}),channel:ch,removeChannel(){},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}}),upload:async(p)=>{window.__st.push(['up',p]);return{error:null}},remove:async(l)=>{window.__st.push(['rm',l[0]]);return{}}})},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user},error:null}),signOut:async()=>({}),onAuthStateChange:cb=>{setTimeout(()=>cb('INITIAL_SESSION',session),0);return{data:{subscription:{unsubscribe(){}}}}},mfa:{listFactors:async()=>({data:{totp:[],all:[]}}),getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}})}}})}};
const routeFn=r=>{const u=new URL(r.request().url());if(u.hostname==='x.test')return r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<!doctype html><title>g</title><body>hi</body>'});if(u.hostname==='games.test')return r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<!doctype html><title>Chess</title><body><button id="go" onclick="document.title=\'moved\'">Move</button></body>'});if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp,'utf8').replace('const state = {','const state = window.__s = {'),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}if(/^(data:|blob:)/.test(r.request().url()))return r.continue();return r.abort()};
await p.addInitScript(initFn);
await ctx.route('**/*',routeFn);
await p.goto('http://app.test/');await p.waitForTimeout(1800);
const $txt=s=>p.evaluate(x=>(document.querySelector(x)||{innerText:''}).innerText,s);
const openAdmin=async()=>{await p.evaluate(()=>document.querySelector('[data-act="settings"]').click());await p.waitForTimeout(400);await p.evaluate(()=>{const r=document.querySelector('dialog [data-act="admin"]');r&&r.click()});await p.waitForTimeout(700);await p.click('.adm-side [data-tab="games"]');await p.waitForTimeout(400)};
await openAdmin();
const btns=id=>p.evaluate(i=>[...document.querySelectorAll(`#admList [data-id="${i}"] .li-act .btn`)].map(b=>b.textContent.trim()).join('|'),id);
t('Both game: one Manage page',(await btns('g1'))==='Manage|Edit');
t('Website game: Edit, New version',(await btns('g2'))==='Manage|Edit');
t('Launcher game: one Manage page',(await btns('g3'))==='Manage|Edit');
const edit=async id=>{await p.click(`#admList [data-id="${id}"] [data-act="edit"]`);await p.waitForTimeout(500)};
const vis=s=>p.evaluate(x=>{const e=document.querySelector(x);return !!e&&!e.hidden&&e.offsetParent!==null},s);
const upd=()=>p.evaluate(()=>window.__upd.filter(x=>x[0]==='games').map(x=>x[1]));
const st=()=>p.evaluate(()=>window.__st.slice());
const reopen=async()=>{await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close())});await p.waitForTimeout(200);await openAdmin()};
await edit('g2');
t('edit: Available on shows Website',(await p.inputValue('select[name=available_on]'))==='web');
t('edit: link is selected and shown with its address',(await p.isChecked('input[name=kind][value=url]'))&&await vis('#urlRow')&&(await p.inputValue('#urlRow input'))==='https://x.test/g2/index.html'&&!(await vis('#fileRow')));
await p.check('input[name=kind][value=file]');await p.waitForTimeout(150);
t('switching to a file shows the file box, hides the link',await vis('#fileRow')&&!(await vis('#urlRow')));
await p.setInputFiles('#fileRow input[type=file]',{name:'chess.html',mimeType:'text/html',buffer:Buffer.from('<!doctype html><title>c</title>hello')});
await p.click('#esave');await p.waitForTimeout(700);
let u=(await upd()).pop()||{};
t('link -> file: new file path saved, link cleared, version bumped',/^g2\/v2-\d+\.html$/.test(u.game_path||'')&&u.game_url===null&&u.version===2);
t('the new file was uploaded',(await st()).some(x=>x[0]==='up'&&/^g2\/v2-/.test(x[1])));
await p.evaluate(()=>{window.__upd.length=0;window.__st.length=0});
await reopen();
await edit('g4');
t('edit: file game starts on the file option',(await p.isChecked('input[name=kind][value=file]')));
await p.check('input[name=kind][value=url]');await p.waitForTimeout(150);
t('switching to a link shows the link box',await vis('#urlRow')&&!(await vis('#fileRow')));
await p.fill('#urlRow input','https://x.test/g4/');
await p.click('#esave');await p.waitForTimeout(700);
u=(await upd()).pop()||{};
t('file -> link: link saved, file cleared, version bumped',u.game_url==='https://x.test/g4/'&&u.game_path===null&&u.version===3);
t('the old file was removed from storage',(await st()).some(x=>x[0]==='rm'&&x[1]==='g4/v2-old.html'));
await p.evaluate(()=>{window.__upd.length=0});
await reopen();
await edit('g1');
t('Both: Available on shows Both',(await p.inputValue('select[name=available_on]'))==='both');
t('Both: web source and desktop box are both visible',await vis('#segBox')&&await vis('#dtBox'));
await p.click('[data-act="dtbuilds"]');await p.waitForTimeout(600);
t('Manage desktop builds opens the builds dialog',await p.evaluate(()=>/The Siege/.test(document.body.innerText)&&/build/i.test(document.body.innerText)));
await reopen();
await edit('g3');
t('Launcher game: web source hidden, desktop box shown',!(await vis('#segBox'))&&await vis('#dtBox'));
await p.fill('input[name=title]','Dune Racer 2');
await p.click('#esave');await p.waitForTimeout(700);
u=(await upd()).pop()||{};
t('saved without any web link (and none added)',u.title==='Dune Racer 2'&&u.available_on==='launcher'&&!('game_url' in u)&&!('game_path' in u));
await p.evaluate(()=>{window.__upd.length=0});
await reopen();
await edit('g3');
await p.selectOption('select[name=available_on]','both');await p.waitForTimeout(150);
t('switching to Both shows the web source and requires it',await vis('#segBox')&&await vis('#urlRow')&&await p.evaluate(()=>document.querySelector('#urlRow input').required));
await p.click('#esave');await p.waitForTimeout(400);
t('it will not save without a link',(await upd()).length===0);
await p.fill('#urlRow input','https://x.test/g3/');
await p.click('#esave');await p.waitForTimeout(700);
u=(await upd()).pop()||{};
t('with a link it saves as Both',u.available_on==='both'&&u.game_url==='https://x.test/g3/');
await p.evaluate(()=>{window.__ins=[]});
await reopen();
await p.click('[data-act="new"]');await p.waitForTimeout(500);
await p.selectOption('select[name=available_on]','launcher');await p.waitForTimeout(150);
t('new game: choosing Launcher hides the web source',!(await vis('#segBox')));
await p.fill('input[name=title]','Brand New');
await p.click('#esave');await p.waitForTimeout(800);
const ins=await p.evaluate(()=>(window.__ins||[]).filter(x=>x[0]==='games').map(x=>x[1]).pop()||{});
t('new launcher game saved with no web link or file',ins.title==='Brand New'&&ins.available_on==='launcher'&&!('game_url' in ins)&&!('game_path' in ins));
await p.evaluate(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close())});await p.waitForTimeout(300);
await p.click('.side [data-nav="library"]');await p.waitForTimeout(400);
t('Library lists the Both game',/The Siege/.test(await $txt('#page')));
await p.click('.side [data-nav="web"]');await p.waitForTimeout(400);
const wt=await $txt('#page');
t('Web games lists the Both game (once) and the web game',(wt.match(/The Siege/g)||[]).length===1&&/Chess Web/.test(wt));
await p.click('#page .card:has-text("The Siege") .pl');await p.waitForTimeout(900);
t('Play in Web games runs the web version (no launcher window started)',await p.evaluate(()=>!document.getElementById('player').hidden)&&(await p.evaluate(()=>window.__games.length))===0);
t('no page errors',errs.length===0);if(errs.length)console.log(errs);
await ctx.close();
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
