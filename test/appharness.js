// Shared by the page tests: the real launcher page + the real download manager, with a pretend Supabase and a local file host.
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path');
const { fileServer } = require('./helpers'); const I = require('../installer'); const { createDownloads } = require('../downloads');

async function harness({ games, builds, files, srvOpts, admins = [], extra = {}, own = true }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jglh-')), gamesDir = path.join(root, 'Games'), tmpDir = path.join(root, '.dl');
  const srv = await fileServer(files, srvOpts), data = Object.assign({ games, game_builds: builds, admins }, extra, { profiles: [{ id: 'u1', user_id: 'u1', username: 'Jak', display_name: 'Jak' }].concat(extra.profiles || []) });
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const dm = createDownloads({ gamesDir, tmpDir, downloadUrl: srv.url, launcherVersion: '0.2.0', allowInsecure: true, throttleMs: 40,
    send: (ch, pl) => p.evaluate(([c, x]) => window.__push && window.__push(c, x), [ch, pl]).catch(() => {}) });
  const calls = [], plays = []; let playResult = { ok: true };
  await p.exposeFunction('__installed', () => I.listInstalled(gamesDir));
  for (const k of ['add', 'pause', 'resume', 'cancel', 'top', 'pauseAll', 'resumeAll', 'clearFinished', 'retryOffline', 'list']) await p.exposeFunction('__dl_' + k, (...a) => { calls.push([k, ...a]); return dm[k](...a); });
  await p.exposeFunction('__play', async o => { plays.push(o); return playResult; });
  await p.exposeFunction('__uninstall', async id => { try { await I.uninstallGame({ gamesDir, id }); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; } });
  await p.exposeFunction('__setSettings', () => {});
  await p.addInitScript(([d, gdir, own]) => {
    try { const sv = sessionStorage.getItem('__d'); if (sv) d = JSON.parse(sv); } catch (e) {}      // a test can swap the pretend database and reload
    window.__d = d;
    try { if (own && !localStorage.getItem('played')) localStorage.setItem('played', JSON.stringify((d.games || []).map(g => g.id))); } catch (e) {}      // the library shows games you own: start with all of them
    const cbs = window.__cb = {};
    window.jakxngApp = { isApp: true, info: async () => ({ version: '0.2.0', downloadUrl: 'x' }), installed: () => __installed(), openFolder() {},
      libdirs: { info: async () => ({ default: gdir, dirs: [gdir], free: 5e11 }), choose: async () => window.__chooseRes || { ok: false, canceled: true }, space: async () => (window.__space === undefined ? 5e11 : window.__space) }, toggleFullscreen() {},
      auth: { verified: async () => ({ state: 'online' }), cleared: async () => ({ state: 'none' }), status: async () => ({ state: 'online' }) },
      games: { play: o => __play(o), running: async () => [], setAuth: async () => true, onClosed: cb => { window.__closedCb = cb; return () => {}; }, uninstall: id => __uninstall(id), openFolder: async id => { (window.__folders = window.__folders || []).push(id); return { ok: true }; }, shortcut: async o => { (window.__shortcuts = window.__shortcuts || []).push(o); return window.__shortcutRes || { ok: true }; }, pendingPlay: async () => window.__pending || '', onPlayReq: cb => { window.__playReq = cb; return () => {}; }, verify: async id => { (window.__verifyCalls = window.__verifyCalls || []).push(id); return window.__verifyRes || { ok: true, clean: true, state: 'ok', total: 5, badCount: 0, bad: [] }; } },
      downloads: Object.assign(Object.fromEntries(['add', 'pause', 'resume', 'cancel', 'top', 'pauseAll', 'resumeAll', 'clearFinished', 'retryOffline', 'list'].map(k => [k, (...a) => window['__dl_' + k](...a)])),
        { onState: cb => { cbs['jgl:downloads:state'] = cb; return () => {}; }, onDone: cb => { cbs['jgl:downloads:done'] = cb; return () => {}; } }),
      settings: { get: async () => window.__settings, set: async patch => { Object.assign(window.__settings, patch); window.__setLog = (window.__setLog || []).concat([patch]); return window.__settings; }, onChange() {} },
      update: { state: async () => window.__upd, check: async () => { window.__checks = (window.__checks || 0) + 1; window.__upd = window.__updNext || { state: 'none', current: '0.2.0' }; return window.__upd; }, install: async () => (window.__installRes || { ok: true }), onState: cb => { window.__updCb = cb; return () => { window.__updCb = null; }; } },
      prescreen: { preview: o => { (window.__previews = window.__previews || []).push(o); return Promise.resolve(window.__previewResult || { ok: true, seconds: o.seconds, ms: 1000 }); } },
      onNav: cb => { window.__nav = cb; return () => {}; } };
    window.__upd = { state: 'idle', current: '0.2.0' };
    window.__settings = { startOnLogin: false, closeToTray: true, notifyDone: true, autoUpdateGames: false, prescreenSeconds: 0, loginSupported: true, trayAvailable: true };
    try { const sv = sessionStorage.getItem('__s'); if (sv) Object.assign(window.__settings, JSON.parse(sv)); } catch (e) {}      // a test can start with different launcher settings
    window.__push = (c, x) => { const f = cbs[c]; if (f) f(x); };
    const user = { id: 'u1', email: 'a@users.jakxng.games', user_metadata: { username: 'Jak' } }, session = { access_token: 'A'.repeat(40), user };
    const q = t => { const o = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? r => Promise.resolve({ data: d[t] || [], error: null, count: 0 }).then(r) : k === 'maybeSingle' || k === 'single' ? () => Promise.resolve({ data: (d[t] || [])[0] || null, error: null }) : () => o), apply: () => o }); return o; };
    const ch = () => { const c = new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : () => c) }); return c; };
    const q2 = t => new Proxy(q(t), { get: (target, k) => (k === 'insert' ? v => { (window.__inserts = window.__inserts || []).push([t, v]); return Promise.resolve({ data: null, error: null }); } : k === 'update' ? v => { let first = true; const o = { eq: (c, val) => { if (first) { first = false; (window.__updates = window.__updates || []).push([t, v, c, val]); } return o; }, then: r => Promise.resolve({ data: null, error: window.__updateErr || null }).then(r) }; return o; } : k === 'upsert' ? v => { (window.__upserts = window.__upserts || []).push([t, v]); return Promise.resolve({ data: null, error: null }); } : target[k]), apply: (target, self, args) => target(...args) });
    window.supabase = { createClient: () => ({ from: t => { (window.__reqs = window.__reqs || []).push(t); (window.__reqt = window.__reqt || []).push(Math.round(performance.now() / 100) / 10); return q2(t); }, rpc: n => { (window.__reqs = window.__reqs || []).push('rpc:' + n); return Promise.resolve({ data: null, error: null }); }, channel: ch, removeChannel() {}, storage: { from: bk => ({ getPublicUrl: pth => ({ data: { publicUrl: 'https://img.test/' + bk + '/' + pth } }), upload: async () => ({}), remove: async () => ({}) }) },
      auth: { getSession: async () => ({ data: { session } }), getUser: async () => ({ data: { user }, error: null }), signOut: async () => ({}), onAuthStateChange: cb => { setTimeout(() => cb('INITIAL_SESSION', session), 0); return { data: { subscription: { unsubscribe() {} } } }; }, mfa: { listFactors: async () => ({ data: { totp: [], all: [] } }), getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal1' } }) } } }) };
  }, [data, gamesDir, own]);
  await ctx.route('**/*', r => { const u = r.request().url(); if (u === 'https://app.test/') return r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, '..', 'ui', 'index.html'), 'utf8').replace(/<script src="https:\/\/cdn[^>]*><\/script>/, '') }); if (u.startsWith('https://app.test/')) { const f = path.join(__dirname, '..', 'ui', new URL(u).pathname); return fs.existsSync(f) ? r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); } if (/^(data|blob):/.test(u)) return r.continue(); return r.abort(); });
  await p.goto('https://app.test/'); await p.waitForTimeout(1200);
  const text = () => p.evaluate(() => document.body.innerText);
  const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await p.evaluate(fn).catch(() => false)) return true; await p.waitForTimeout(60); } return false; };
  return { setPlay: r => { playResult = r; }, p, dm, srv, root, gamesDir, tmpDir, errs, calls, plays, text, until, data, close: async () => { dm.shutdown(); await srv.close(); await b.close(); } };
}
module.exports = { harness };
