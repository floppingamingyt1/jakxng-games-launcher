const {chromium}=require('playwright');const fs=require('fs'),path=require('path');const UI=path.join(__dirname,'..','ui');
(async()=>{const b=await chromium.launch();let ok=0,bad=0;const t=(n,c)=>{c?ok++:bad++;console.log(c?'ok  -':'FAIL-',n)};
const ctx=await b.newContext({viewport:{width:1280,height:800}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const initFn=()=>{
 try{if(!localStorage.getItem('played'))localStorage.setItem('played','["g1"]')}catch(e){}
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
const routeFn=r=>{if(r.request().url().startsWith('https://discall.pages.dev/')){const u=new URL(r.request().url());if(u.pathname.startsWith('/app')) return r.fulfill({contentType:'text/html',body:'<!doctype html><title>DisCall</title><script>window.__q=location.search;const P=(d)=>parent.postMessage(Object.assign({discall:1},d),new URLSearchParams(location.search).get("po"));addEventListener("message",e=>{window.__got=(window.__got||[]).concat([e.data])});setTimeout(()=>{P({type:"ready"});P({type:"state",loggedIn:true,unread:3,user:{id:"d1",username:"jak",name:"Jak"}})},300)</script>DisCall stub'});return r.fulfill({status:404,body:''})}
  const u=new URL(r.request().url());if(u.hostname==='games.test')return r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<!doctype html><title>Chess</title><body><button id="go" onclick="document.title=\'moved\'">Move</button></body>'});if(u.hostname==='app.test'){const rel=u.pathname==='/'?'index.html':u.pathname.slice(1);const fp=path.join(UI,rel);if(fs.existsSync(fp))return r.fulfill({body:fs.readFileSync(fp,'utf8').replace('const state = {','const state = window.__s = {'),contentType:rel.endsWith('.html')?'text/html':rel.endsWith('.css')?'text/css':rel.endsWith('.woff')?'font/woff':'application/javascript'});return r.fulfill({status:404,body:''})}if(/^(data:|blob:)/.test(r.request().url()))return r.continue();return r.abort()};
await p.addInitScript(initFn);
await ctx.route('**/*',routeFn);
await p.goto('http://app.test/');await p.waitForTimeout(2200);
await p.evaluate(()=>{const c=[...document.querySelectorAll('#page .lc h3, #page .card h3')].find(x=>/The Siege/.test(x.innerText));if(c)c.click()});await p.waitForTimeout(700);
const r=await p.evaluate(()=>{const row=document.querySelector('.row.adm');if(!row)return null;const bs=[...row.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return [b.textContent.trim(),Math.round(r.width),Math.round(r.height)]});const cs=getComputedStyle(row);return {display:cs.display,h:Math.round(row.getBoundingClientRect().height),bs}});
console.log(JSON.stringify(r));
t('the Edit and Upload buttons are normal-sized, not giant tiles',!!r&&r.display==='flex'&&r.h<80&&r.bs.every(b=>b[2]<50));
await p.screenshot({path:'/tmp/claude-0/shots/siege-detail.png'});
console.log(`\n${ok} passed, ${bad} failed`);await b.close();process.exit(bad?1:0)})();
