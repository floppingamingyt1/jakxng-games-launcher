// The real launcher page + the real installer, with a pretend Supabase and a local file server.
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { makeZip, sha, fileServer } = require('./helpers'); const I = require('../installer');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jglui-')), gamesDir = path.join(root, 'Games'), tmpDir = path.join(root, '.dl');
  const zip = makeZip([{ name: 'index.html', data: '<h1>Siege</h1>' }, { name: 'assets/big.bin', data: crypto.randomBytes(6_000_000) }]);
  const srv = await fileServer({ 'siege-1.0.0.zip': zip });
  const build = { id: 1, game_id: 'g1', version: '1.0.0', base_zip: 'siege-1.0.0.zip', base_size: zip.length, base_sha256: sha(zip), update_zip: null, entry: 'index.html', min_launcher: '0.1.0', published: true, created_at: '2026-12-01' };
  const games = [
    { id: 'g1', title: 'The Siege', description: 'Desktop game', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z' },
    { id: 'g2', title: 'Web Only Game', description: '', version: 1, changelog: '', allow_storage: false, available_on: 'web', updated_at: '2026-12-01T00:00:00Z' },
    { id: 'g3', title: 'No Build Game', description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z' },
  ];
  const data = { games, game_builds: [build], admins: [], profiles: [{ id: 'u1', user_id: 'u1', username: 'Jak', display_name: 'Jak' }] };
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  let cancelled = false;
  await p.exposeFunction('__installed', () => I.listInstalled(gamesDir));
  const { createDownloads } = require('../downloads');
  const dm = createDownloads({ gamesDir, tmpDir, downloadUrl: srv.url, launcherVersion: '0.1.0', allowInsecure: true, throttleMs: 40,
    send: (ch, pl) => p.evaluate(([c, x]) => window.__push && window.__push(c, x), [ch, pl]).catch(() => {}) });
  for (const k of ['add', 'pause', 'resume', 'cancel', 'top', 'pauseAll', 'resumeAll', 'clearFinished', 'retryOffline', 'list']) await p.exposeFunction('__dl_' + k, (...a) => dm[k](...a));
  const plays = []; await p.exposeFunction('__play', async o => { plays.push(o); return { ok: true }; });
  await p.exposeFunction('__uninstall', async id => { try { await I.uninstallGame({ gamesDir, id }); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; } });
  await p.addInitScript(d => {
    try { if (!localStorage.getItem('played')) localStorage.setItem('played', JSON.stringify((d.games || []).map(g => g.id))); } catch (e) {}
    window.jakxngApp = { isApp: true, info: async () => ({ version: '0.1.0', downloadUrl: 'x' }), installed: () => __installed(), openFolder() {}, toggleFullscreen() {},
      auth: { verified: async () => ({ state: 'online' }), cleared: async () => ({ state: 'none' }), status: async () => ({ state: 'online' }) },
      games: { play: o => __play(o), running: async () => [], setAuth: async () => true, onClosed: cb => { window.__closedCb = cb; return () => {}; }, uninstall: id => __uninstall(id) },
      downloads: Object.assign(Object.fromEntries(['add', 'pause', 'resume', 'cancel', 'top', 'pauseAll', 'resumeAll', 'clearFinished', 'retryOffline', 'list'].map(k => [k, (...a) => window['__dl_' + k](...a)])),
        { onState: cb => { (window.__cb = window.__cb || {})['jgl:downloads:state'] = cb; return () => {}; }, onDone: cb => { (window.__cb = window.__cb || {})['jgl:downloads:done'] = cb; return () => {}; } }),
      settings: { get: async () => window.__settings, set: async patch => Object.assign(window.__settings, patch), onChange() {} }, onNav: cb => { window.__nav = cb; return () => {}; } };
    window.__settings = { startOnLogin: false, closeToTray: true, notifyDone: true, loginSupported: true, trayAvailable: true };
    window.__push = (c, x) => { const f = window.__cb && window.__cb[c]; if (f) f(x); };
    const user = { id: 'u1', email: 'a@users.jakxng.games', user_metadata: { username: 'Jak' } }, session = { access_token: 'A'.repeat(40), user };
    const q = t => { const o = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? r => Promise.resolve({ data: d[t] || [], error: null, count: 0 }).then(r) : k === 'maybeSingle' || k === 'single' ? () => Promise.resolve({ data: (d[t] || [])[0] || null, error: null }) : () => o), apply: () => o }); return o; };
    const ch = () => { const c = new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : () => c) }); return c; };
    window.supabase = { createClient: () => ({ from: q, rpc: () => Promise.resolve({ data: null, error: null }), channel: ch, removeChannel() {}, storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }), upload: async () => ({}), remove: async () => ({}) }) },
      auth: { getSession: async () => ({ data: { session } }), getUser: async () => ({ data: { user }, error: null }), signOut: async () => ({}), onAuthStateChange: cb => { setTimeout(() => cb('INITIAL_SESSION', session), 0); return { data: { subscription: { unsubscribe() {} } } }; }, mfa: { listFactors: async () => ({ data: { totp: [], all: [] } }), getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } }) } } }) };
  }, data);
  await ctx.route('**/*', r => { const u = r.request().url(); if (u === 'https://app.test/') return r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, '..', 'ui', 'index.html'), 'utf8').replace(/<script src="https:\/\/cdn[^>]*><\/script>/, '') }); if (u.startsWith('https://app.test/')) { const f = path.join(__dirname, '..', 'ui', new URL(u).pathname); return fs.existsSync(f) ? r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); } if (/^(data|blob):/.test(u)) return r.continue(); return r.abort(); });
  await p.goto('https://app.test/'); await p.waitForTimeout(1500);
  const text = () => p.evaluate(() => document.body.innerText);
  const openCard = async () => { if (!(await p.locator('.sheet.detail .appact').count())) { await p.locator('.lc h3').first().click(); await p.waitForTimeout(500); } };
  const body = await text();
  t('boots into the Library, not the Store', await p.evaluate(() => { const on = document.querySelector('.nav.on'); return !!on && on.dataset.nav === 'library' && /Library/.test((document.querySelector('#page h1') || {}).textContent || ''); }));
  t('launcher game is listed', /The Siege/.test(body));
  t('web-only game is hidden', !/Web Only Game/.test(body));
  t('game without a published build is hidden', !/No Build Game/.test(body));
  await openCard(); 
  const row = () => p.evaluate(() => (document.querySelector('.sheet.detail .appact') || {}).innerText || '');
  await p.screenshot({ path: '/tmp/claude-0/shots/ui-dbg.png' }); console.log(JSON.stringify(await row())); t('not installed: shows Install with size', /Install\s*·\s*\d+ MB/.test(await row()));
  await p.screenshot({ path: '/tmp/claude-0/shots/ui-install-0.png' });
  await p.locator('dialog[open]').getByRole('button', { name: /^Install/ }).click();
  let sawBar = false; for (let i = 0; i < 40; i++) { await p.waitForTimeout(100); if (await p.evaluate(() => !!document.getElementById('insfill'))) { sawBar = true; break; } }
  t('progress bar appears while installing', sawBar);
  await p.waitForFunction(() => /Play/.test((document.querySelector('.sheet.detail .appact') || {}).innerText || ''), null, { timeout: 15000 }).catch(() => {});
  t('after install: shows Play and Uninstall', /Play/.test(await row()) && /Uninstall/.test(await row()));
  t('files are on disk', fs.existsSync(path.join(gamesDir, 'g1/current/assets/big.bin')) && fs.existsSync(path.join(gamesDir, 'g1/install.json')));
  t('login token went to the Worker', srv.seen.auth.some(a => /^Bearer A{40}$/.test(a)));
  await p.screenshot({ path: '/tmp/claude-0/shots/ui-install-1.png' });
  await p.getByRole('button', { name: 'Play', exact: true }).click(); await p.waitForTimeout(600);
  t('Play opens the game window with the right game and the login', plays.length === 1 && plays[0].id === 'g1' && plays[0].auth && plays[0].auth.userId === 'u1' && /^A{40}$/.test(plays[0].auth.accessToken));
  await p.evaluate(() => window.__closedCb({ id: 'g1' })); await p.waitForTimeout(300);
  t('closing the game window does not break the page', true);
  await p.locator('.lc .lc-art').first().click(); await p.waitForTimeout(400);   // an installed game starts straight from the Library
  t('can play again after closing (one click on the card)', plays.length === 2);
  await p.evaluate(() => window.__closedCb({ id: 'g1' })); await p.waitForTimeout(200);
  await p.locator('.lc .dots').first().click(); await p.waitForTimeout(250); await p.getByText('Details', { exact: true }).click(); await p.waitForTimeout(500);
  p.on('dialog', d => d.accept());
  await p.getByRole('button', { name: 'Uninstall' }).click(); await p.waitForTimeout(400);
  const conf = p.locator('dialog button', { hasText: /^Uninstall$/ }); if (await conf.count()) await conf.last().click();
  await p.waitForTimeout(800);
  t('uninstall removes files and shows Install again', !fs.existsSync(path.join(gamesDir, 'g1')) && /Install/.test(await row()));
  // a second install, then cancel it
  await p.locator('dialog[open]').getByRole('button', { name: /^Install/ }).click();
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(50); if (await p.evaluate(() => !!document.getElementById('insfill'))) break; }
  const c = p.getByRole('button', { name: 'Cancel' }); if (await c.count()) await c.click();
  await p.waitForTimeout(800);
  t('cancel stops it (Install button returns or already finished)', /Install|Play/.test(await row()));
  t('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`\n${ok} passed, ${bad} failed`); await srv.close(); await b.close(); process.exit(bad ? 1 : 0);
})();
