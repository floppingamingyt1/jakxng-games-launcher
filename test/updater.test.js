const test = require('node:test'), assert = require('node:assert'), { EventEmitter } = require('node:events');
const { createUpdater, cleanNotes, olderThan } = require('../updater');

function fake() { const a = new EventEmitter(); a.calls = []; a.checkForUpdates = async () => { a.calls.push('check'); a.emit('checking-for-update'); if (a.next) return a.next(); }; a.quitAndInstall = (...x) => a.calls.push(['quit', ...x]); return a; }
const make = (o = {}) => { const au = 'au' in o ? o.au : fake(), sent = []; const u = createUpdater({ autoUpdater: au, isPackaged: true, version: '0.1.0', send: s => sent.push(s.state), ...o }); return { au, sent, u }; };

test('version compare', () => {
  assert.ok(olderThan('0.1.0', '0.2.0')); assert.ok(olderThan('0.9.9', '1.0.0')); assert.ok(olderThan('v1.2.3', '1.2.4'));
  assert.ok(!olderThan('1.0.0', '1.0.0')); assert.ok(!olderThan('2.0.0', '1.9.9')); assert.ok(!olderThan('1.0.0-beta', '1.0.0'));
});
test('dev build and portable build do not update themselves', async () => {
  const d = make({ isPackaged: false }); assert.equal(d.u.state().state, 'unsupported'); assert.equal(d.u.state().reason, 'dev'); await d.u.check(); assert.deepEqual(d.au.calls, []);
  const p = make({ isPortable: true }); assert.equal(p.u.state().reason, 'portable'); assert.deepEqual(p.u.install(), { ok: false, code: 'not_ready' });
  const m = make({ au: null }); assert.equal(m.u.state().state, 'unsupported');   // updater library missing
});
test('background download, then ready, then install silently and reopen', async () => {
  const { au, sent, u } = make();
  au.next = () => { au.emit('update-available', { version: '0.2.0' }); au.emit('download-progress', { percent: 41.6 }); };
  await u.check(); assert.equal(u.state().state, 'downloading'); assert.equal(u.state().percent, 42); assert.equal(u.state().version, '0.2.0');
  au.emit('update-downloaded', { version: '0.2.0' }); assert.equal(u.state().state, 'ready'); assert.equal(sent.at(-1), 'ready');
  assert.deepEqual(u.install(), { ok: true }); assert.deepEqual(au.calls.at(-1), ['quit', true, true]);
});
test('nothing new', async () => { const { au, u } = make(); au.next = () => au.emit('update-not-available'); await u.check(); assert.equal(u.state().state, 'none'); });
test('a failed check shows an error and can be retried', async () => {
  const { au, u } = make(); au.next = () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); };
  await u.check(); assert.equal(u.state().state, 'error'); assert.match(u.state().message, /DISCONNECTED/);
  au.next = () => au.emit('update-not-available'); await u.check(); assert.equal(u.state().state, 'none');
});
test('does not start a second check while one is running or an update is ready', async () => {
  const { au, u } = make(); au.next = () => au.emit('update-available', { version: '0.2.0' });
  await u.check(); await u.check(); assert.equal(au.calls.filter(c => c === 'check').length, 1);
  au.emit('update-downloaded', { version: '0.2.0' }); await u.check(); assert.equal(au.calls.filter(c => c === 'check').length, 1);
});
test('a late error or "no update" never hides a downloaded update', async () => {
  const { au, u } = make(); au.emit('update-downloaded', { version: '0.2.0' });
  au.emit('error', new Error('x')); au.emit('update-not-available'); au.emit('checking-for-update'); assert.equal(u.state().state, 'ready');
});
test('install is refused while a game is open, and works once it is closed', () => {
  let open = true; const { au, u } = make({ canInstall: () => !open }); au.emit('update-downloaded', { version: '0.2.0' });
  assert.deepEqual(u.install(), { ok: false, code: 'game_running' }); assert.ok(!au.calls.some(c => Array.isArray(c)));
  open = false; assert.deepEqual(u.install(), { ok: true }); assert.ok(au.calls.some(c => Array.isArray(c)));
});
test('install before anything is downloaded does nothing', () => { const { au, u } = make(); assert.deepEqual(u.install(), { ok: false, code: 'not_ready' }); assert.equal(au.calls.length, 0); });
test('settings: quiet background download, install on quit, no downgrades or prereleases', () => {
  const { au } = make(); assert.equal(au.autoDownload, true); assert.equal(au.autoInstallOnAppQuit, true); assert.equal(au.allowDowngrade, false); assert.equal(au.allowPrerelease, false);
});
test('start schedules a first check and a repeating check', () => {
  const timers = []; const { u } = make({ setTimer: (f, ms) => timers.push(['once', ms]), setRepeat: (f, ms) => timers.push(['every', ms]) });
  u.start(); assert.deepEqual(timers, [['once', 20000], ['every', 4 * 3600 * 1000]]);
  const off = []; make({ isPackaged: false, setTimer: () => off.push(1), setRepeat: () => off.push(1) }).u.start(); assert.equal(off.length, 0);
});

test('release notes: HTML from GitHub becomes short plain text', () => {
  assert.equal(cleanNotes('<h2>What\'s Changed</h2><ul><li>Faster menus</li><li>Fix &amp; polish</li></ul><p>Thanks!</p>'), "What's Changed\n\n• Faster menus\n• Fix & polish\nThanks!");
  assert.equal(cleanNotes([{ version: '0.3.0', note: '<p>One</p>' }, { version: '0.2.0', note: 'Two' }]), 'One\n\nTwo');
  assert.equal(cleanNotes('<script>alert(1)</script>Safe<style>x{}</style>'), 'Safe');
  assert.equal(cleanNotes(null), ''); assert.equal(cleanNotes(undefined), ''); assert.equal(cleanNotes(42), '');
  const long = cleanNotes('x'.repeat(2000)); assert.equal(long.length, 600); assert.ok(long.endsWith('...'));
  assert.equal(cleanNotes('a<b'), 'a<b');   // a lone < is just a character; the page shows notes as text, never as html
});
test('release notes ride along on the downloading and ready states, and are dropped when there are none', () => {
  const states = []; const au = fake(); createUpdater({ autoUpdater: au, isPackaged: true, version: '0.1.0', send: s => states.push(s) });
  au.emit('update-available', { version: '0.2.0', releaseNotes: '<p>Better <b>grass</b></p>' });
  au.emit('download-progress', { percent: 40 });
  au.emit('update-downloaded', { version: '0.2.0' });
  assert.equal(states[0].notes, 'Better grass'); assert.equal(states[1].notes, 'Better grass'); assert.equal(states[2].state, 'ready'); assert.equal(states[2].notes, 'Better grass');
  const s2 = []; const a2 = fake(); createUpdater({ autoUpdater: a2, isPackaged: true, version: '0.1.0', send: s => s2.push(s) });
  a2.emit('update-available', { version: '0.2.0' }); a2.emit('update-downloaded', { version: '0.2.0' });
  assert.ok(!('notes' in s2[0]) && !('notes' in s2[1]));
  a2.emit('update-not-available'); assert.ok(!('notes' in s2[s2.length - 1]));
});
test('a newer release whose files are not uploaded yet is not "no internet": the player is on the latest', async () => {
  for (const msg of ['Cannot find latest.yml in the latest release artifacts (https://github.com/x/y/releases/download/v9/latest.yml): HttpError: 404', 'No published versions on GitHub', 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND: Cannot find channel "latest.yml"']) {
    const a = make(); a.au.next = () => { throw new Error(msg); }; await a.u.check(); assert.equal(a.u.state().state, 'none', msg);
    const b = make(); b.au.next = () => { b.au.emit('error', new Error(msg)); }; await b.u.check(); assert.equal(b.u.state().state, 'none', msg);
  }
  for (const msg of ['net::ERR_INTERNET_DISCONNECTED', 'getaddrinfo ENOTFOUND github.com', 'connect ETIMEDOUT', 'HttpError: 403 rate limit exceeded']) {
    const c = make(); c.au.next = () => { throw new Error(msg); }; await c.u.check(); assert.equal(c.u.state().state, 'error', msg);
  }
});
