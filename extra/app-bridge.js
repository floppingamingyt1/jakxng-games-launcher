/* Runs inside the launcher page, right after the Supabase library.
   - confirms the login with the server whenever the app is online and tells the app about it
   - when the server can't be reached, shows how many offline days are left
   - blocks the page when the offline time ran out, the clock was moved back, or nobody has signed in */
(function () {
  'use strict';
  var app = window.jakxngApp;
  if (!app || !app.auth || !window.supabase || !window.supabase.createClient) return;

  var CHECK_MS = 5 * 60 * 1000, client = null, lastUser = null;

  /* ---------- tiny UI ---------- */
  var css = document.createElement('style');
  css.textContent =
    '#jglBar{position:fixed;z-index:2147483000;left:50%;top:10px;transform:translateX(-50%);max-width:calc(100vw - 24px);padding:8px 16px;border-radius:999px;font:600 13px/1.3 Inter,system-ui,sans-serif;color:#fff;background:rgba(40,42,50,.95);border:1px solid rgba(255,255,255,.18);box-shadow:0 6px 24px rgba(0,0,0,.45)}' +
    '#jglBar.warn{background:#a8541a;border-color:rgba(255,255,255,.3)}#jglBar[hidden]{display:none}' +
    '#jglLock{position:fixed;inset:0;z-index:2147483100;display:grid;place-items:center;padding:24px;background:rgba(10,11,16,.96);color:#fff;font:500 15px/1.5 Inter,system-ui,sans-serif;text-align:center}' +
    '#jglLock[hidden]{display:none}#jglLock div{max-width:420px}#jglLock h2{margin:0 0 10px;font-size:22px}#jglLock p{margin:0 0 18px;color:rgba(255,255,255,.75)}' +
    '#jglLock button{border:0;border-radius:999px;padding:11px 26px;font:700 15px Inter,system-ui,sans-serif;background:#fff;color:#111;cursor:pointer}';
  document.head.appendChild(css);
  var bar = document.createElement('div'); bar.id = 'jglBar'; bar.hidden = true; bar.setAttribute('role', 'status');
  var lock = document.createElement('div'); lock.id = 'jglLock'; lock.hidden = true; lock.setAttribute('role', 'alertdialog');
  lock.innerHTML = '<div><h2></h2><p></p><button type="button">Try again</button></div>';
  function mount() { document.body.appendChild(bar); document.body.appendChild(lock); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  lock.querySelector('button').addEventListener('click', function () { check(true); });

  var TEXT = {
    none: ['Connect to the internet', 'Sign in once while you are online. After that you can play offline for up to 7 days.'],
    expired: ['Offline time is up', 'You have been offline for more than 7 days. Connect to the internet so the launcher can check your account again.'],
    clock: ['Check your date and time', 'Your computer\'s clock looks wrong. Fix the date and time, then connect to the internet so the launcher can check your account.']
  };

  function show(r) {
    if (r.state === 'grace') {
      lock.hidden = true; bar.hidden = false; bar.className = r.warn ? 'warn' : '';
      bar.textContent = 'Offline: ' + r.daysLeft + (r.daysLeft === 1 ? ' day' : ' days') + ' of offline play left. Connect to the internet to reset it.';
    } else if (TEXT[r.state]) {
      bar.hidden = true; lock.hidden = false;
      lock.querySelector('h2').textContent = TEXT[r.state][0]; lock.querySelector('p').textContent = TEXT[r.state][1];
    } else { bar.hidden = true; lock.hidden = true; }
  }

  /* ---------- the check ---------- */
  var busy = false;
  async function check(manual) {
    if (!client || busy) return; busy = true;
    try {
      var res = await client.auth.getUser();                     // asks the server, so it fails if the account was removed
      if (res && res.data && res.data.user) {
        var u = res.data.user, name = (u.user_metadata && (u.user_metadata.username || u.user_metadata.name)) || u.email || '';
        lastUser = u.id;
        await app.auth.verified({ uid: u.id, name: name });
        show({ state: 'online' });
      } else if (res && res.error) {
        var e = res.error, st = e.status;
        if (e.name === 'AuthSessionMissingError') { lastUser = null; show(navigator.onLine ? { state: 'online' } : await app.auth.status(false)); }   // nobody signed in on this device
        else if (st === 401 || st === 403 || st === 404 || st === 422) { lastUser = null; await app.auth.cleared(); show({ state: 'online' }); }   // account gone or login rejected
        else show(await app.auth.status(false));                 // network problem: offline rules
      } else show({ state: 'online' });
    } catch (err) {
      show(await app.auth.status(false));                        // could not reach the server
    } finally { busy = false; }
  }

  /* ---------- hook the Supabase client the page creates ---------- */
  var real = window.supabase;
  var wrapped = Object.assign({}, real, {
    createClient: function () {
      var c = real.createClient.apply(real, arguments);
      client = c;
      try {
        c.auth.onAuthStateChange(function (ev) {
          if (ev === 'SIGNED_OUT') { lastUser = null; app.auth.cleared(); show({ state: 'online' }); }
          else if (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION') setTimeout(check, 0);
        });
      } catch (e) {}
      return c;
    }
  });
  window.supabase = wrapped;

  setInterval(function () { check(); }, CHECK_MS);
  window.addEventListener('online', function () { check(); });
  window.addEventListener('offline', function () { check(); });
})();
