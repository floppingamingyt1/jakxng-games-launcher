const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
for(const [label,vp] of [['desktop',{width:1280,height:800}],['phone',{width:390,height:800}]]){
const ctx=await b.newContext({viewport:vp});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{
 window.jakxngApp={isApp:true,info:async()=>({version:'0.1.2',downloadUrl:'x'}),installed:async()=>[],openFolder(){},toggleFullscreen(){},auth:{verified:async()=>({state:'online'}),cleared:async()=>({state:'none'}),status:async()=>({state:'online'})},games:{play:async()=>({ok:true}),running:async()=>[],setAuth:async()=>true,onClosed:()=>()=>{},install:async()=>({ok:true}),cancel(){},uninstall:async()=>({ok:true}),onProgress:()=>()=>{}},update:{state:async()=>({state:'idle'}),onState:()=>()=>{},check(){},install(){}},captures:{list:async()=>[],remove:async()=>true,reveal:async()=>true,onAdded:()=>()=>{}}};
 const now=Date.now(),iso=h=>new Date(now-h*36e5).toISOString();
 const DB={
  games:[{id:'g1',title:'The Siege',version:'1.2',available_on:'both',featured:false,updated_at:iso(5),description:'x'},{id:'g2',title:'Chess Web',version:'1.0',available_on:'web',featured:false,updated_at:iso(9),description:'x'},{id:'g3',title:'Dune Racer',version:'0.4',available_on:'launcher',featured:false,updated_at:iso(30),description:'x'}],
  game_builds:[{id:'b1',game_id:'g1',version:'1.2.0',published:true,base_size:314572800,created_at:iso(20)},{id:'b2',game_id:'g1',version:'1.1.0',published:false,base_size:300000000,created_at:iso(200)}],
  admins:[{user_id:'u1',role:'owner'}],site_settings:[{key:'min_version',value:{version:'0.1.2',message:'Fixes saving.'}}]};
 window.__DB=DB;window.__saved=[];
 const user={id:'u1',email:'a@users.jakxng.games',user_metadata:{username:'Jak'}},session={access_token:'A'.repeat(40),user};
 const q=t=>{let rows=(DB[t]||[]).slice();const o=new Proxy(function(){},{get:(_,k)=>{
  if(k==='then')return r=>Promise.resolve({data:rows,error:null,count:rows.length}).then(r);
  if(k==='eq')return(c,v)=>{rows=rows.filter(x=>x[c]===v);return o};
  if(k==='maybeSingle'||k==='single')return()=>Promise.resolve({data:rows[0]||null,error:null});
  if(k==='upsert')return v=>{window.__saved.push([t,v]);return Promise.resolve({data:null,error:null})};
  return()=>o},apply:()=>o});return o};
 const ch=()=>{const c=new Proxy({},{get:(_,k)=>(k==='then'?undefined:()=>c)});return c};
 window.supabase={createClient:()=>({from:q,rpc:()=>Promise.resolve({data:{},error:null}),channel:ch,removeChannel(){},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user},error:null}),signOut:async()=>({}),onAuthStateChange:cb=>{setTimeout(()=>cb('INITIAL_SESSION',session),0);return{data:{subscription:{unsubscribe(){}}}}},mfa:{listFactors:async()=>({data:{totp:[],all:[]}}),getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}})}}})}});
await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}if(/^(data:|blob:)/.test(r.request().url()))return r.continue();return r.abort()});
await p.goto('http://app.test/');await p.waitForTimeout(1800);
await p.evaluate(()=>{document.querySelector('[data-act="settings"]').click()});await p.waitForTimeout(400);
await p.evaluate(()=>{const r=document.querySelector('dialog [data-act="admin"]');r&&r.click()});await p.waitForTimeout(900);
const open=await p.evaluate(()=>!!document.querySelector('dialog.sheet.admin[open]'));
t(label+': admin opens full screen',open);
if(!open){console.log(errs);await ctx.close();continue}
const full=await p.evaluate(()=>{const r=document.querySelector('dialog.sheet.admin').getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]});
t(label+': covers the whole window ('+full+')',full[0]===vp.width&&full[1]===vp.height);
const txt=()=>p.evaluate(()=>document.querySelector('dialog.sheet.admin').innerText);
let s=await txt();
t(label+': starts on Overview with stats',/Overview/.test(s)&&/Games/.test(s)&&/Need a build/.test(s));
t(label+': flags the launcher game with no live build',/Dune Racer/.test(s)&&/no live build/i.test(s));
t(label+': recent builds shown',/v1\.2\.0/.test(s));
await p.screenshot({path:`/tmp/claude-0/shots/dadm-${label}-overview.png`});
await p.click('.adm-side [data-tab="games"]');await p.waitForTimeout(400);
t(label+': games list has all 3',(await p.$$('#admList .adm-g')).length===3);
await p.fill('#admQ','dune');await p.waitForTimeout(100);
t(label+': search filters',(await p.$$('#admList .adm-g:not([hidden])')).length===1);
await p.fill('#admQ','');await p.click('.adm-f[data-flt="web"]');
t(label+': Website filter',(await p.$$('#admList .adm-g:not([hidden])')).length===1);
await p.click('.adm-f[data-flt=""]');
await p.screenshot({path:`/tmp/claude-0/shots/dadm-${label}-games.png`});
await p.click('.adm-side [data-tab="builds"]');await p.waitForTimeout(500);
s=await txt();
t(label+': builds page shows the steps',/Publish a launcher build/.test(s)&&/publish-game\.js/.test(s));
t(label+': live build + hidden count',/Live: v1\.2\.0/.test(s)&&/1 hidden/.test(s));
t(label+': website-only game offered',/Chess Web/.test(s)&&/Add to launcher/.test(s));
t(label+': min version prefilled',(await p.inputValue('#minF [name="v"]'))==='0.1.2');
await p.screenshot({path:`/tmp/claude-0/shots/dadm-${label}-builds.png`,fullPage:false});
await p.fill('#minF [name="v"]','0.2.0');await p.click('#minF button');await p.waitForTimeout(300);
const sv=await p.evaluate(()=>window.__saved.filter(x=>x[0]==='site_settings').map(x=>x[1][0]));
t(label+': saves under the key the app reads (min_version)',sv.length===1&&sv[0].key==='min_version'&&sv[0].value.version==='0.2.0');
await p.fill('#minF [name="v"]','banana');await p.click('#minF button');await p.waitForTimeout(150);
t(label+': a bad version is not saved',(await p.evaluate(()=>window.__saved.filter(x=>x[0]==='site_settings').length))===1);
// Manage opens the existing build dialog
await p.click('.adm [data-id="g3"] [data-act="lbuild"]');await p.waitForTimeout(500);
t(label+': Add build opens the build dialog',await p.evaluate(()=>/Launcher build: Dune Racer/.test(document.body.innerText)));
await p.keyboard.press('Escape');await p.waitForTimeout(200);
for(const tab of ['banner','analytics','team','launcher','site','overview']){await p.click(`.adm-side [data-tab="${tab}"]`);await p.waitForTimeout(350);
 t(label+': '+tab+' tab renders',(await p.evaluate(()=>document.querySelector('#atab').innerText.trim().length))>5)}
t(label+': title follows the tab',(await p.evaluate(()=>document.getElementById('admT').textContent))==='Overview');
await p.click('.adm-x');await p.waitForTimeout(300);
t(label+': Close works',!(await p.evaluate(()=>!!document.querySelector('dialog.sheet.admin'))));
t(label+': no page errors',errs.length===0);if(errs.length)console.log(errs);await ctx.close()}
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
