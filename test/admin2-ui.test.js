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
const txt=()=>p.evaluate(()=>document.querySelector('dialog.sheet.admin').innerText);
let s=await txt();
t(label+': overview shows launcher activity numbers',/Launcher activity/.test(s)&&/New installs/.test(s)&&/12/.test(s)&&/Saved by smaller updates/.test(s)&&/1\.40 GB|1\.5 GB|1\.4 GB/.test(s));
t(label+': stats called with 30 days and no game',await p.evaluate(()=>window.__rpcCalls.some(c=>c[0]==='launcher_stats'&&c[1]&&c[1].p_days===30&&c[1].p_game===null)));
t(label+': day chart has 30 bars',(await p.$$('.adm-act .adm-bars i')).length===30);
await p.selectOption('.adm-act .adm-days','7');await p.waitForTimeout(400);
t(label+': range switch refetches for 7 days',await p.evaluate(()=>window.__rpcCalls.some(c=>c[1]&&c[1].p_days===7))&&(await p.$$('.adm-act .adm-bars i')).length===7);
await p.screenshot({path:`/tmp/claude-0/shots/dadm2-${label}-overview.png`});
await p.click('.adm-side [data-tab="builds"]');await p.waitForTimeout(600);
s=await txt();
t(label+': builds page shows the publish tool steps',/publish-game\.js/.test(s)&&/Paste from the publish tool/.test(s));
await p.click('[data-act="lguide"]');await p.waitForTimeout(400);
const gcmd=()=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('dialog.gdlg [data-gc]')].map(e=>[e.dataset.gc,e.textContent])));
t(label+': the built-in setup guide opens with the eight steps',await p.evaluate(()=>{const d=document.querySelector('dialog.gdlg');return !!d&&/Get portable Node/.test(d.innerText)&&/Check it/.test(d.innerText)&&d.querySelectorAll('.gd-step').length===8}));
await p.fill('dialog.gdlg [data-gk="repo"]','floppingamingyt1/siege-files');await p.fill('dialog.gdlg [data-gk="ver"]','2.0.1');
t(label+': the guide fills its commands from your details',/--version 2\.0\.1 .*--repo floppingamingyt1\/siege-files /.test((await gcmd()).run)&&(await gcmd()).token==='$env:GITHUB_TOKEN = "PASTE-YOUR-TOKEN-HERE"');
await p.click('dialog.gdlg [data-gclose]');await p.waitForTimeout(250);
t(label+': closing the guide leaves the admin open',await p.evaluate(()=>!document.querySelector('dialog.gdlg')&&!!document.querySelector('dialog.sheet.admin')));
t(label+': builds page has the per-version table',/Version/.test(s)&&/v1\.1\.0/.test(s)&&/Installs/.test(s));
t(label+': live notes show on the builds list',/Better grass/.test(s));
// ---- paste box
await p.click('.adm [data-id="g3"] [data-act="lbuild"]');await p.waitForTimeout(500);
const line='JGL-PUBLISH '+JSON.stringify({version:'2.0.1',name:'dune-racer-2.0.1.zip',size:123456789,sha256:'a'.repeat(63)+'B',entry:'game/start.html',notes:'Faster loading.'});
await p.fill('#bf [name="paste"]',line);await p.waitForTimeout(150);
const f=await p.evaluate(()=>{const f=document.querySelector('#bf');return{v:f.version.value,n:f.base_name.value,z:f.base_size.value,s:f.base_sha.value,e:f.entry.value,no:f.notes.value}});
t(label+': paste fills version, name, size, checksum, start file, notes',f.v==='2.0.1'&&f.n==='dune-racer-2.0.1.zip'&&f.z==='123456789'&&f.s==='a'.repeat(63)+'b'&&f.e==='game/start.html'&&f.no==='Faster loading.');
t(label+': paste confirmation shown',/Filled in: v2\.0\.1/.test(await p.evaluate(()=>document.querySelector('[data-info=paste]').textContent)));
await p.click('#bs');await p.waitForTimeout(400);
const ins=await p.evaluate(()=>window.__writes.filter(w=>w[0]==='game_builds'&&w[1]==='insert').map(w=>w[2]));
t(label+': add build saves the pasted values (no file picked)',ins.length===1&&ins[0].game_id==='g3'&&ins[0].version==='2.0.1'&&ins[0].base_zip==='dune-racer-2.0.1.zip'&&ins[0].base_size===123456789&&ins[0].base_sha256==='a'.repeat(63)+'b'&&ins[0].entry==='game/start.html'&&ins[0].notes==='Faster loading.'&&ins[0].published===true);
for(const [bad,why] of [['JGL-PUBLISH {"version":"1.0"','cut off'],['hello','not the line'],['JGL-PUBLISH '+JSON.stringify({version:'1.0.0',name:'../x.zip',size:5,sha256:'a'.repeat(64)}),'bad name'],['JGL-PUBLISH '+JSON.stringify({version:'1.0.0',name:'x.zip',size:5,sha256:'xyz'}),'bad sha'],['JGL-PUBLISH '+JSON.stringify({version:'1.0.0',name:'x.zip',size:-5,sha256:'a'.repeat(64)}),'bad size'],['JGL-PUBLISH '+JSON.stringify({version:'1.0.0',name:'x.zip',size:5,sha256:'a'.repeat(64),entry:'../../etc'}),'bad entry']]){
  await p.fill('#bf [name="paste"]','');await p.fill('#bf [name="version"]','');await p.fill('#bf [name="paste"]',bad);await p.waitForTimeout(100);
  const r=await p.evaluate(()=>({i:document.querySelector('[data-info=paste]').textContent,v:document.querySelector('#bf').version.value}));
  t(label+': paste rejects '+why+' with a plain message and fills nothing',r.i.length>10&&!/Filled in/.test(r.i)&&r.v==='');
}
await p.fill('#bf [name="paste"]','');await p.fill('#bf [name="version"]','3.0.0');await p.fill('#bf [name="base_name"]','x-3.0.0.zip');await p.click('#bs');await p.waitForTimeout(300);
t(label+': no file and no paste still asks for a zip',/Pick the base zip/.test(await p.evaluate(()=>document.querySelector('#bm').textContent)));
// ---- notes editing in the builds dialog
await p.keyboard.press('Escape');await p.waitForTimeout(250);
await p.click('.adm [data-id="g1"] [data-act="lbuild"]');await p.waitForTimeout(500);
t(label+': build dialog lists existing notes',/Better grass/.test(await p.evaluate(()=>document.body.innerText)));
await p.click('[data-bid="b1"] [data-b="notes"]');await p.waitForTimeout(100);
await p.fill('[data-bid="b1"] .nf textarea','Rewritten notes.');await p.click('[data-bid="b1"] .nf .pri');await p.waitForTimeout(300);
const up=await p.evaluate(()=>window.__writes.filter(w=>w[0]==='game_builds'&&w[1]==='update'));
t(label+': saving notes updates that build only',up.length===1&&up[0][2].notes==='Rewritten notes.'&&up[0][3].length===1&&up[0][3][0]==='b1');
await p.screenshot({path:`/tmp/claude-0/shots/dadm2-${label}-builddlg.png`});
await p.keyboard.press('Escape');await p.waitForTimeout(250);
// ---- Manage page
await p.click('.adm-side [data-tab="games"]');await p.waitForTimeout(400);
t(label+': each game has Manage',(await p.$$('#admList [data-act="manage"]')).length===3);
await p.click('#admList [data-id="g1"] [data-act="manage"]');await p.waitForTimeout(600);
const man=()=>p.evaluate(()=>{const m=document.querySelector('dialog.adm-manage[open]');return m?m.innerText:''});
let m=await man();
t(label+': Manage opens with overview (both versions)',/The Siege/.test(m)&&/Website version/.test(m)&&/Launcher version/.test(m)&&/v1\.2\.0/.test(m)&&/Better grass/.test(m));
await p.screenshot({path:`/tmp/claude-0/shots/dadm2-${label}-manage.png`});
await p.click('dialog.adm-manage [data-mt="web"]');await p.waitForTimeout(200);m=await man();
t(label+': Web tab has the edit and new-version buttons',/Edit details and source/.test(m)&&/Publish a new web version/.test(m));
await p.click('dialog.adm-manage [data-mt="desktop"]');await p.waitForTimeout(300);m=await man();
t(label+': Desktop tab lists builds with chips and notes',/v1\.2\.0/.test(m)&&/Live/.test(m)&&/Hidden/.test(m)&&/Manage builds and add one/.test(m));
await p.click('dialog.adm-manage [data-mt="activity"]');await p.waitForTimeout(500);m=await man();
t(label+': Activity tab asks for this game only',/Launcher activity/.test(m)&&await p.evaluate(()=>window.__rpcCalls.some(c=>c[1]&&c[1].p_game==='g1')));
await p.click('dialog.adm-manage [data-mt="overview"]');await p.waitForTimeout(200);
await p.selectOption('dialog.adm-manage #mav select','launcher');await p.click('dialog.adm-manage #mav button');await p.waitForTimeout(500);
const av=await p.evaluate(()=>window.__writes.filter(w=>w[0]==='games'&&w[1]==='update').map(w=>w[2]));
t(label+': changing Available on saves it',av.length===1&&av[0].available_on==='launcher');
m=await man();t(label+': page updates after saving (web version gone)',/Not on the website/.test(m));
await p.click('dialog.adm-manage [data-mt="web"]');await p.waitForTimeout(200);m=await man();
t(label+': launcher-only game explains it has no web version',/launcher only/i.test(m));
await p.click('dialog.adm-manage [data-mt="desktop"]');await p.click('dialog.adm-manage [data-m="lbuild"]');await p.waitForTimeout(500);
t(label+': Manage builds opens the build dialog on top',await p.evaluate(()=>/Launcher build: The Siege/.test(document.body.innerText)));
t(label+': nothing overflows sideways',await p.evaluate(()=>{const m=document.querySelector('dialog[open]');return document.documentElement.scrollWidth<=innerWidth+1}));
t(label+': no page errors',errs.length===0);if(errs.length)console.log(errs);
await ctx.close()}
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
