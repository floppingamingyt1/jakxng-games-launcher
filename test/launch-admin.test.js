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
  if(k==='update')return v=>{const o2=new Proxy(function(){},{get:(_,k2)=>{if(k2==='then')return r=>{window.__writes.push([t,'update',v,rows.map(x=>x.id)]);return Promise.resolve({data:null,error:window.__updErr||null}).then(r)};if(k2==='eq')return(c,val)=>{rows=rows.filter(x=>x[c]===val);return o2};return()=>o2},apply:()=>o2});return o2};
  if(k==='upsert')return v=>{window.__saved.push([t,v]);return Promise.resolve({data:null,error:null})};
  return()=>o},apply:()=>o});return o};
 const ch=()=>{const c=new Proxy({},{get:(_,k)=>(k==='then'?undefined:()=>c)});return c};
 window.supabase={createClient:()=>({from:q,rpc:(n,a)=>{window.__rpcCalls.push([n,a]);return Promise.resolve(window.__rpc(n,a))},channel:ch,removeChannel(){},storage:{from:bk=>({getPublicUrl:p=>({data:{publicUrl:'https://x.test/'+bk+'/'+p}}),upload:async(p,blob,o)=>{(window.__ups=window.__ups||[]).push([bk,p,blob.size,o&&o.contentType]);return{error:null}},remove:async a=>{(window.__rms=window.__rms||[]).push([bk,a]);return{}}})},auth:{getSession:async()=>({data:{session}}),getUser:async()=>({data:{user},error:null}),signOut:async()=>({}),onAuthStateChange:cb=>{setTimeout(()=>cb('INITIAL_SESSION',session),0);return{data:{subscription:{unsubscribe(){}}}}},mfa:{listFactors:async()=>({data:{totp:[],all:[]}}),getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:'aal1',nextLevel:'aal1'}})}}})}});

await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}return r.fulfill({status:200,body:''})});
await p.goto('http://app.test/');await p.waitForTimeout(1800);
await p.evaluate(()=>{document.querySelector('[data-act="settings"]').click()});await p.waitForTimeout(400);
await p.evaluate(()=>{const r=document.querySelector('dialog [data-act="admin"]');r&&r.click()});await p.waitForTimeout(1000);
const man=()=>p.evaluate(()=>{const m=document.querySelector('dialog.adm-manage[open]');return m?m.innerText:''});
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64');
const waitUpd=n=>p.waitForFunction(n=>window.__writes.filter(w=>w[0]==='games'&&w[1]==='update').length>=n,n,{timeout:10000}).catch(()=>{});
const waitMsg=()=>p.waitForFunction(()=>{const e=document.querySelector('#mlcm');return e&&e.textContent&&!/Saving/.test(e.textContent)},null,{timeout:10000}).catch(()=>{});
const upd=()=>p.evaluate(()=>window.__writes.filter(w=>w[0]==='games'&&w[1]==='update').map(w=>w[2]));

await p.click('.adm-side [data-tab="games"]');await p.waitForTimeout(400);
await p.click('#admList [data-id="g1"] [data-act="manage"]');await p.waitForTimeout(600);
let m=await man();
t(label+': the game page has a Launch tab',await p.evaluate(()=>!!document.querySelector('dialog.adm-manage [data-mt="launch"]')));
await p.click('dialog.adm-manage [data-mt="launch"]');await p.waitForTimeout(300);m=await man();
t(label+': it offers full screen, the launch screen choice and the picture',/Open in full screen/.test(m)&&/Launch screen/.test(m)&&/Pre-screen picture/.test(m)&&/None set and no banner/.test(m));
t(label+': the defaults are off and not full screen',await p.evaluate(()=>{const f=document.querySelector('#mlc');return f.launch_check.value==='off'&&f.launch_fullscreen.checked===false&&!f.prescreen_clear}));
t(label+': the choices are Off, Pre-screen only and Pre-screen and file check',await p.evaluate(()=>[...document.querySelectorAll('#mlc [name=launch_check] option')].map(o=>o.value).join()==='off,screen,files'));
await p.screenshot({path:`/tmp/claude-0/shots/launch-tab-${label}.png`});

// save: full screen + file check + a picture
await p.check('#mlc [name=launch_fullscreen]');await p.selectOption('#mlc [name=launch_check]','files');
await p.setInputFiles('#mlc [name=prescreen]',{name:'art.png',mimeType:'image/png',buffer:PNG});
await p.click('#mlc button[type=submit]');await waitUpd(1);await p.waitForTimeout(300);
let w=await upd();
t(label+': saving writes the three settings in one update',w.length===1&&w[0].launch_fullscreen===true&&w[0].launch_check==='files'&&/^g1\/prescreen-\d+\.jpg$/.test(w[0].prescreen_path));
const ups=await p.evaluate(()=>window.__ups||[]);
t(label+': the picture was uploaded as a jpeg to the covers bucket at that path',ups.length===1&&ups[0][0]==='covers'&&ups[0][1]===w[0].prescreen_path&&ups[0][3]==='image/jpeg'&&ups[0][2]>0);
await p.click('dialog.adm-manage [data-mt="launch"]').catch(()=>{});await p.waitForTimeout(300);m=await man();
t(label+': after saving the tab shows the choices and says a custom picture is set',await p.evaluate(()=>{const f=document.querySelector('#mlc');return f&&f.launch_check.value==='files'&&f.launch_fullscreen.checked===true&&!!f.prescreen_clear})&&/A custom picture is set/.test(m));
t(label+': the preview shows that picture',await p.evaluate(()=>/covers\/g1\/prescreen-/.test(document.querySelector('.adm-prev').getAttribute('style')||'')));

// remove the picture
const old=w[0].prescreen_path;
await p.check('#mlc [name=prescreen_clear]');await p.click('#mlc button[type=submit]');await waitUpd(2);await p.waitForTimeout(400);
w=await upd();
t(label+': removing it sets the path to null and keeps the other settings',w.length===2&&w[1].prescreen_path===null&&w[1].launch_check==='files'&&w[1].launch_fullscreen===true);
t(label+': the old file is deleted from storage',await p.evaluate(o=>(window.__rms||[]).some(r=>r[0]==='covers'&&r[1][0]===o),old));
await p.click('dialog.adm-manage [data-mt="launch"]').catch(()=>{});await p.waitForTimeout(300);m=await man();
t(label+': it falls back to the banner or the title again',/None set/.test(m)&&!(await p.evaluate(()=>!!document.querySelector('#mlc [name=prescreen_clear]'))));

// a database without the new columns gets a plain message and no stray upload
await p.evaluate(()=>{window.__updErr={message:'column "launch_check" of relation "games" does not exist'};window.__ups=[];window.__rms=[]});
await p.setInputFiles('#mlc [name=prescreen]',{name:'art.png',mimeType:'image/png',buffer:PNG});await p.click('#mlc button[type=submit]');await waitMsg();await p.waitForTimeout(300);
t(label+': a missing column says to run the SQL file',/Run launcher-everything\.sql/.test(await p.evaluate(()=>document.querySelector('#mlcm').textContent)));
t(label+': and the picture it had just uploaded is removed again',await p.evaluate(()=>(window.__ups||[]).length===1&&(window.__rms||[]).length===1&&window.__rms[0][1][0]===window.__ups[0][1]));
t(label+': the save button works again',await p.evaluate(()=>!document.querySelector('#mlc button[type=submit]').disabled));
await p.evaluate(()=>{window.__updErr=null});
await p.setInputFiles('#mlc [name=prescreen]',{name:'x.txt',mimeType:'text/plain',buffer:Buffer.from('hi')});await p.click('#mlc button[type=submit]');await waitMsg();
t(label+': a file that is not an image is refused',/Choose an image/.test(await p.evaluate(()=>document.querySelector('#mlcm').textContent)));

// the Overview has a shortcut, and a web-only game only gets full screen
await p.click('dialog.adm-manage [data-mt="overview"]');await p.waitForTimeout(200);
t(label+': Overview has a Launch settings button',await p.evaluate(()=>[...document.querySelectorAll('dialog.adm-manage button')].some(b=>/Launch settings/.test(b.textContent))));
await p.keyboard.press('Escape');await p.waitForTimeout(300);
await p.click('#admList [data-id="g2"] [data-act="manage"]');await p.waitForTimeout(600);
await p.click('dialog.adm-manage [data-mt="launch"]');await p.waitForTimeout(300);m=await man();
t(label+': a web-only game offers full screen and explains the launch screen is for launcher versions',/Open in full screen/.test(m)&&/for launcher versions/.test(m)&&await p.evaluate(()=>{const f=document.querySelector('#mlc');return !f.launch_check&&!f.prescreen}));
await p.check('#mlc [name=launch_fullscreen]');await p.click('#mlc button[type=submit]');await waitUpd(4);await p.waitForTimeout(300);w=await upd();
t(label+': saving it writes only full screen',w[w.length-1].launch_fullscreen===true&&!('launch_check' in w[w.length-1])&&!('prescreen_path' in w[w.length-1]));
t(label+': nothing overflows sideways',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
t(label+': no page errors',errs.length===0);if(errs.length)console.log(errs);
await ctx.close();}
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
