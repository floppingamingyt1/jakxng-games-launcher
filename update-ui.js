/* Runs inside the launcher page, right after app-bridge.js (step 7: self-updating).
   - when a new launcher version has been downloaded, shows "Restart to update" (the player can pick Later)
   - enforces the minimum version: the admin sets site_settings key "min_version" = {"version":"0.2.0","message":"optional"};
     a launcher older than that is locked until it updates. The last value seen is remembered, so it also holds offline. */
(function () {
  'use strict';
  var app = window.jakxngApp;
  if (!app || !app.update || !window.supabase || !window.supabase.createClient) return;

  var KEY = 'jgl.minVersion', REFRESH_MS = 10 * 60 * 1000;
  var current = '0.0.0', min = null, upd = { state: 'idle' }, later = false, note = '', client = null, autoTried = false;

  function semver(v) { return String(v || '0.0.0').replace(/^v/, '').split('-')[0].split('.').map(function (n) { return parseInt(n, 10) || 0; }); }
  function older(a, b) { var x = semver(a), y = semver(b); for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }

  /* ---------- tiny UI ---------- */
  var css = document.createElement('style');
  css.textContent =
    '#jglUpd{position:fixed;z-index:2147483050;right:16px;bottom:16px;max-width:min(360px,calc(100vw - 32px));padding:12px 14px;border-radius:14px;background:#1b1d26;color:#fff;border:1px solid rgba(255,255,255,.18);box-shadow:0 8px 30px rgba(0,0,0,.45);font:500 13px/1.4 Inter,system-ui,sans-serif}' +
    '#jglUpd .wn{margin:0 0 10px;max-height:120px;overflow:auto;white-space:pre-wrap;font-size:12.5px;line-height:1.45;color:rgba(255,255,255,.85);padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.07)}#jglUpd .wn[hidden]{display:none}' +
    '#jglUpd[hidden]{display:none}#jglUpd b{display:block;font-size:14px;margin-bottom:2px}#jglUpd p{margin:0 0 10px;color:rgba(255,255,255,.75)}#jglUpd div{display:flex;gap:8px}' +
    '#jglReq{position:fixed;inset:0;z-index:2147483200;display:grid;place-items:center;padding:24px;background:rgba(10,11,16,.97);color:#fff;font:500 15px/1.5 Inter,system-ui,sans-serif;text-align:center}' +
    '#jglReq[hidden]{display:none}#jglReq div.box{max-width:440px}#jglReq h2{margin:0 0 10px;font-size:22px}#jglReq p{margin:0 0 18px;color:rgba(255,255,255,.75)}' +
    '#jglUpd button,#jglReq button{border:0;border-radius:999px;padding:9px 20px;font:700 14px Inter,system-ui,sans-serif;background:#fff;color:#111;cursor:pointer}' +
    '#jglUpd button.ghost{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.3)}#jglReq button[disabled]{opacity:.55;cursor:default}';
  document.head.appendChild(css);
  var toast = document.createElement('div'); toast.id = 'jglUpd'; toast.hidden = true; toast.setAttribute('role', 'status');
  toast.innerHTML = '<b></b><p></p><section class="wn" hidden></section><div><button type="button" data-a="go">Restart to update</button><button type="button" class="ghost" data-a="later">Later</button></div>';
  var req = document.createElement('div'); req.id = 'jglReq'; req.hidden = true; req.setAttribute('role', 'alertdialog');
  req.innerHTML = '<div class="box"><h2>Update required</h2><p></p><button type="button"></button></div>';
  function mount() { document.body.appendChild(toast); document.body.appendChild(req); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  /* ---------- actions ---------- */
  async function restart() {
    note = '';
    try { var r = await app.update.install(); if (r && !r.ok) note = r.code === 'game_running' ? 'Close your games first, then press the button again.' : 'The update is not ready yet.'; }
    catch (e) { note = 'Could not restart. Close the launcher and open it again.'; }
    paint();
  }
  async function checkNow() { note = ''; try { upd = (await app.update.check()) || upd; } catch (e) {} paint(); }
  toast.addEventListener('click', function (e) {
    var a = e.target && e.target.getAttribute && e.target.getAttribute('data-a');
    if (a === 'go') restart(); else if (a === 'later') { later = true; paint(); }
  });
  req.querySelector('button').addEventListener('click', function () { if (upd.state === 'ready') restart(); else checkNow(); });

  /* ---------- what to show ---------- */
  function locked() { return !!(min && min.version && older(current, min.version)); }
  function paint() {
    var ready = upd.state === 'ready';
    // required-update lock
    if (locked()) {
      var p = req.querySelector('p'), b = req.querySelector('button'); toast.hidden = true; req.hidden = false;
      var why = (min.message ? min.message + ' ' : '') + 'This launcher (' + current + ') is too old. You need version ' + min.version + ' or newer.';
      var line;
      if (note) line = note;
      else if (ready) line = 'The update is ready. Press the button to restart.';
      else if (upd.state === 'downloading') line = 'Downloading the update' + (typeof upd.percent === 'number' ? ' (' + upd.percent + '%)' : '') + '...';
      else if (upd.state === 'checking') line = 'Looking for the update...';
      else if (upd.state === 'unsupported') line = upd.reason === 'portable' ? 'The portable version cannot update itself. Download the newest launcher and use that.' : 'This build cannot update itself. Install the newest launcher.';
      else if (upd.state === 'none') line = 'No update found yet. The new version may still be uploading, so try again in a few minutes.';
      else if (upd.state === 'error') line = 'Could not get the update. Connect to the internet and try again.';
      else line = 'Press the button to get the update.';
      p.textContent = why + ' ' + line;
      b.textContent = ready ? 'Restart to update' : 'Check for updates';
      b.disabled = upd.state === 'checking' || upd.state === 'downloading' || upd.state === 'unsupported';
      if (!autoTried && (upd.state === 'idle' || upd.state === 'none' || upd.state === 'error')) { autoTried = true; checkNow(); }   // try once on our own
      return;
    }
    req.hidden = true;
    // gentle "restart to update" card
    if (ready && !later) {
      toast.hidden = false;
      toast.querySelector('b').textContent = 'Update ' + (upd.version || '') + ' is ready';
      var wn = toast.querySelector('.wn'); wn.textContent = upd.notes ? "What's new:\n" + upd.notes : ''; wn.hidden = !upd.notes;
      toast.querySelector('p').textContent = note || 'Restart the launcher to finish updating. It also installs when you close the launcher.';
    } else toast.hidden = true;
  }

  /* ---------- the minimum version (admin setting in Supabase) ---------- */
  function setMin(v) { min = v && v.version && /^\d+\.\d+\.\d+/.test(String(v.version)) ? { version: String(v.version), message: String(v.message || '').slice(0, 200) } : null; paint(); }
  async function readMin() {
    if (!client || !client.from) return;
    try {
      var r = await client.from('site_settings').select('value').eq('key', 'min_version').maybeSingle();
      if (r && !r.error) { var val = r.data && r.data.value; store(KEY, JSON.stringify(val || null)); setMin(val); }
    } catch (e) { /* offline: keep the remembered value */ }
  }

  /* ---------- start ---------- */
  try { var saved = JSON.parse(store(KEY) || 'null'); if (saved) min = { version: String(saved.version || ''), message: String(saved.message || '') }; } catch (e) {}
  app.update.onState(function (s) { if (s) { upd = s; if (s.state !== 'ready') later = false; paint(); } });
  Promise.resolve(app.info ? app.info() : null).then(function (i) { if (i && i.version) current = i.version; return app.update.state(); })
    .then(function (s) { if (s) upd = s; paint(); }).catch(function () { paint(); });
  setInterval(readMin, REFRESH_MS);
  window.addEventListener('online', readMin);
  // find the Supabase client the page creates (same trick as app-bridge.js)
  var prev = window.supabase;
  window.supabase = Object.assign({}, prev, {
    createClient: function () { var c = prev.createClient.apply(prev, arguments); client = c; setTimeout(readMin, 0); return c; }
  });
})();
