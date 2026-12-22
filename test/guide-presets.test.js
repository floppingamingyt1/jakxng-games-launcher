const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
for(const [label,vp] of [['desktop',{width:1280,height:800}],['phone',{width:390,height:800}]]){
const ctx=await b.newContext({viewport:vp});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{
 window.jakxngApp={isApp:true,info:async()=>({version:'0.1.2',downloadUrl:'x'}),installed:async()=>[],openFolder(){},toggleFullscreen(){},auth:{verified:async()=>({state:'online'}),cleared:async()=>({state:'none'}),status:async()=>({state:'online'})},games:{play:async()=>({ok:true}),running:async()=>[],setAuth:async()=>true,onClosed:()=>()=>{},install:async()=>({ok:true}),cancel(){},uninstall:async()=>({ok:true}),onProgress:()=>()=>{}},update:{state:async()=>({state:'idle'}),onState:()=>()=>{},check(){},install(){}},captures:{list:async()=>[],remove:async()=>true,reveal:async()=>true,onAdded:()=>()=>{}}};
 const now=Date.now(),iso=h=>new Date(now-h*36e5).toISOString();
 const DB={
  games:[{id:'g1',title:'The Siege',version:'1.2',available_on:'both',featured:false,updated_at:iso(5),description:'x'},{id:'g2',title:'Chess Web',version:'1.0',available_on:'web',featured:false,updated_at:iso(9),description:'x'},{id:'g3',title:'Dune Racer',version:'0.4',available_on:'launcher',featured:false,updated_at:iso(30),description:'x'}],
  game_builds:[{id:'b1',game_id:'g1',version:'1.2.0',published:true,base_size:314572800,created_at:iso(20),notes:'Better grass.\nFixed the menu.'},{id:'b2',game_id:'g1',version:'1.1.0',published:false,base_size:300000000,created_at:iso(200)}],
  admins:[{user_id:'u1',role:'owner'}],site_settings:[{key:'min_version',value:{version:'0.1.2',message:'Fixes saving.'}}]};
 window.__DB=DB;window.__saved=[];window.__rpcCalls=[];window.__writes=[];window.__rpc=(n,a)=>({data:{...window.__stats,days:(a&&a.p_days)||30},error:null});
 const day=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);window.__stats={days:30,totals:{installs:12,updates:5,failed:2,people:9,downloaded:4400000000,saved:1500000000},by_version:[{game_id:'g1',version:'1.2.0',installs:7,updates:5,failed:1,people:8,downloaded:3000000000,saved:1500000000,last:new Date().toISOString()},{game_id:'g1',version:'1.1.0',installs:5,updates:0,failed:1,people:5,downloaded:1400000000,saved:0,last:new Date().toISOString()}],by_day:[{day:day(0),installs:3,updates:2,failed:0},{day:day(1),installs:4,updates:1,failed:1},{day:day(5),installs:5,updates:2,failed:1}]};
 
 const user={id:'u1',email:'a@users.jakxng.games',user_metadata:{username:'Jak'}},session={access_token:'A'.repeat(40),user};
 const q=t=>{let rows=(DB[t]||[]).slice();const o=new Proxy(function(){},{get:(_,k)=>{
  if(k==='then')return r=>Promise.resolve({data:rows,error:null,count:rows.length}).then(r);
  if(k==='eq')return(c,v)=>{rows=rows.filter(x=>x[c]===v);return o};
  if(k==='maybeSingle'||k==='single')return()=>Promise.resolve({data:rows[0]||null,error:null});
  if(k==='insert')return v=>{window.__writes.push([t,'insert',v]);return Promise.resolve({data:null,error:null})};
  if(k==='update')return v=>{const o2=new Proxy(function(){},{get:(_,k2)=>{if(k2==='then')return r=>{window.__writes.push([t,'update',v,rows.map(x=>x.id)]);return Promise.resolve({data:null,error:null}).then(r)};if(k2==='eq')return(c,val)=>{rows=rows.filter(x=>x[c]===val);return o2};return()=>o2},apply:()=>o2});return o2};
  if(k==='upsert')return v=>{window.__saved.push([t,v]);return Promise.resolve({data:null,error:null})};
  return()=>o},apply:()=>o});return o};
 const ch=()=>{const c=new Proxy({},{get:(_,k)=>(k==='then'?undefined:()=>c)});return c};
 window.supabase={createClient:()=>({from:q,rpc:(n,a)=>{window.__rpcCalls.push([n,a]);return Promise.resolve(window.__rpc(n,a))},channel:ch,removeChannel(){},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user},error:null}),signOut:async()=>({}),onAuthStateChange:cb=>{setTimeout(()=>cb('INITIAL_SESSION',session),0);return{data:{subscription:{unsubscribe(){}}}}},mfa:{listFactors:async()=>({data:{totp:[],all:[]}}),getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}})}}})}});
await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}if(/^(data:|blob:)/.test(r.request().url()))return r.continue();return r.abort()});
await p.goto('http://app.test/');await p.waitForTimeout(1800);
await p.evaluate(()=>{document.querySelector('[data-act="settings"]').click()});await p.waitForTimeout(400);
await p.evaluate(()=>{const r=document.querySelector('dialog [data-act="admin"]');r&&r.click()});await p.waitForTimeout(1000);
await p.click('.adm-side [data-tab="builds"]');await p.waitForTimeout(500);
await p.click('[data-act="lguide"]');await p.waitForTimeout(500);
const val=k=>p.evaluate(k=>document.querySelector(`[data-gk="${k}"]`).value,k);
const opts=()=>p.evaluate(()=>[...document.querySelectorAll('[data-gpsel] option')].map(o=>o.textContent));
const note=()=>p.evaluate(()=>document.getElementById('gdPre').textContent);
t(label+': the guide has a preset bar, empty at first',JSON.stringify(await opts())==='["None, typing fresh"]'&&await p.evaluate(()=>document.querySelector('[data-gpdel]').disabled));
await p.fill('[data-gk="src"]',"C:\\Users\\Jak\\OneDrive - X\\Games\\Jakxng's Rainbow Six Siege");await p.click('[data-gpfill]');
t(label+': fills the zip name and copy folder from the game folder',(await val('name'))==='jakxngs-rainbow-six-siege'&&(await val('dir'))==='C:\\jakxng\\jakxngs-rainbow-six-siege');
await p.fill('[data-gk="token"]','github_pat_SECRETSECRET');await p.fill('[data-gk="repo"]','me/games');
await p.click('[data-gpsaveas]');await p.fill('[data-gpname]','The Siege');await p.click('[data-gpok]');
t(label+': saves a preset and selects it',JSON.stringify(await opts())==='["None, typing fresh","The Siege"]');
t(label+': the token and repo are not stored in the preset',await p.evaluate(()=>{const s=localStorage.getItem('jglGuidePresets');return !/SECRET/.test(s)&&!/me\/games/.test(s)}));
await p.click('[data-gbump="patch"]');await p.click('[data-gbump="minor"]');
t(label+': raising the version works and updates the preset',(await val('ver'))==='1.1.0'&&await p.evaluate(()=>JSON.parse(localStorage.getItem('jglGuidePresets')).list[0].ver==='1.1.0'));
await p.click('[data-gpnew]');
t(label+': New game clears the game details but keeps the repo',(await val('name'))==='my-game'&&(await val('ver'))==='1.0.0'&&(await val('repo'))==='me/games');
await p.selectOption('[data-gpsel]',{label:'The Siege'});await p.waitForTimeout(200);
t(label+': picking the preset fills it back in',(await val('name'))==='jakxngs-rainbow-six-siege'&&(await val('ver'))==='1.1.0');
await p.click('[data-gpdel]');t(label+': delete asks first',(await opts()).length===2);await p.click('[data-gpdel]');
t(label+': and then deletes',JSON.stringify(await opts())==='["None, typing fresh"]');
await p.fill('[data-gk="ver"]','banana');await p.click('[data-gbump="patch"]');
t(label+': a bad version is refused with a message',/must look like 1\.0\.0/.test(await note()));
t(label+': nothing overflows sideways',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
t(label+': no page errors',errs.length===0);if(errs.length)console.log(errs);
await ctx.close()}
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
