// Runs the page bridge in a real browser with a pretend Supabase and a pretend app, using the real offline rules.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const offline = require('../offline');
const bridge = fs.readFileSync(path.join(__dirname, '..', 'extra', 'app-bridge.js'), 'utf8');
const DAY = offline.DAY;
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const state = { pass: null, now: Date.UTC(2026, 11, 9), getUser: null };
  await p.exposeFunction('__verified', u => { state.pass = offline.verified(state.pass, u, state.now); return { state: 'online' }; });
  await p.exposeFunction('__cleared', () => { state.pass = null; return { state: 'none' }; });
  await p.exposeFunction('__status', online => { const r = offline.evaluate(state.pass, state.now, !!online); if (state.pass && r.state !== 'clock') state.pass = offline.touch(state.pass, state.now); return r; });
  await p.exposeFunction('__nextUser', () => state.getUser);
  await p.setContent('<!doctype html><body><p id=x>page</p></body>');
  await p.evaluate(() => {
    window.jakxngApp = { auth: { verified: u => __verified(u), cleared: () => __cleared(), status: o => __status(o) } };
    window.__cbs = [];
    window.supabase = { createClient: () => ({ auth: {
      onAuthStateChange: cb => { window.__cbs.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      getUser: async () => { const m = await __nextUser(); if (m === 'net') { const e = new Error('fetch failed'); e.name = 'AuthRetryableFetchError'; e.status = 0; return { data: { user: null }, error: e }; }
        if (m === 'banned') { const e = new Error('forbidden'); e.name = 'AuthApiError'; e.status = 403; return { data: { user: null }, error: e }; }
        return { data: { user: { id: 'u1', email: 'a@b.c', user_metadata: { username: 'Jak' } } }, error: null }; } } }) };
  });
  await p.addScriptTag({ content: bridge });
  await p.evaluate(() => { window.__c = window.supabase.createClient(); });
  const vis = sel => p.evaluate(s => { const e = document.querySelector(s); return !!e && !e.hidden; }, sel);
  const txt = sel => p.evaluate(s => (document.querySelector(s) || {}).textContent || '', sel);
  const fire = () => p.evaluate(() => window.dispatchEvent(new Event('online'))).then(() => p.waitForTimeout(150));

  state.getUser = 'ok'; await fire();
  t('online + valid login: nothing shown, pass saved', !(await vis('#jglBar')) && !(await vis('#jglLock')) && state.pass && state.pass.uid === 'u1');

  state.getUser = 'net'; state.now += 3 * DAY; await fire();
  t('offline day 3: banner says 4 days left', (await vis('#jglBar')) && /4 days/.test(await txt('#jglBar')) && !(await vis('#jglLock')));

  state.now += 2.1 * DAY; await fire();
  t('offline day 5: warning style', (await p.evaluate(() => document.querySelector('#jglBar').className)) === 'warn');

  state.now += 2 * DAY; await fire();
  t('offline day 7+: page is locked', await vis('#jglLock') && /Offline time is up/.test(await txt('#jglLock h2')));

  state.getUser = 'ok'; await p.click('#jglLock button'); await p.waitForTimeout(200);
  t('back online + Try again: unlocked and 7 days restart', !(await vis('#jglLock')) && state.pass.lastVerified === state.now);

  state.getUser = 'net'; state.now -= 4 * DAY; await fire();
  t('clock moved back: locked with clock message', await vis('#jglLock') && /date and time/i.test(await txt('#jglLock h2')));

  state.getUser = 'ok'; state.now += 4 * DAY; await fire();
  state.getUser = 'banned'; await fire();
  t('server rejects the account: pass is cleared', state.pass === null && !(await vis('#jglLock')));

  state.getUser = 'net'; await fire();
  t('offline and never signed in: locked', await vis('#jglLock') && /Connect to the internet/.test(await txt('#jglLock h2')));

  state.getUser = 'ok'; await fire(); await p.evaluate(() => window.__cbs.forEach(cb => cb('SIGNED_OUT'))); await p.waitForTimeout(150);
  t('signing out clears the pass', state.pass === null);

  console.log(`\n${ok} passed, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0);
})();
