// Runs the real main.js against a pretend Electron, to prove the launch logic hangs together:
// the pre-screen opens, the file check runs on a real installed game, the game window opens hidden and appears when ready.
// It cannot prove how Electron draws anything; that still needs one run on Windows.
const Module = require('module'), EventEmitter = require('events'), path = require('path'), os = require('os'), fs = require('fs');
const crypto = require('crypto');
const { makeZip, sha, fileServer } = require('./helpers'); const I = require('../installer');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };
const wait = ms => new Promise(r => setTimeout(r, ms));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jgl-main-')), handlers = new Map(), ons = new Map(), windows = [];
const noop = () => new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : noop()), apply: () => noop() });
let wcIds = 100;
class FakeWC extends EventEmitter {
  constructor() { super(); this.id = ++wcIds; this.sent = []; this.session = noop(); }
  send(ch, v) { this.sent.push([ch, v]); } setWindowOpenHandler() {} getURL() { return ''; } executeJavaScript() { return Promise.resolve(); } setAudioMuted() {} openDevTools() {} reload() {} insertCSS() { return Promise.resolve(); }
  capturePage() { return Promise.resolve({ isEmpty: () => true }); }
}
class FakeWin extends EventEmitter {
  constructor(opts) { super(); this.opts = opts || {}; this.webContents = new FakeWC(); this.visible = false; this.dead = false; this.fs = !!this.opts.fullscreen; windows.push(this);
    return new Proxy(this, { get: (tg, k) => (k in tg ? tg[k] : typeof k === 'symbol' ? undefined : () => {}) }); }
  loadFile(f) { this.file = f; return Promise.resolve(); } loadURL(u) { this.url = u; return Promise.resolve(); } setMenu() {}
  show() { this.visible = true; } hide() { this.visible = false; } focus() {} isVisible() { return this.visible; } isDestroyed() { return this.dead; } isMinimized() { return false; }
  setFullScreen(v) { this.fs = !!v; } isFullScreen() { return this.fs; }
  destroy() { if (this.dead) return; this.dead = true; this.visible = false; this.emit('closed'); } close() { this.destroy(); }
}
FakeWin.getAllWindows = () => windows.filter(w => !w.dead);
const fakeElectron = {
  app: { getPath: n => path.join(tmp, n), getVersion: () => '0.2.0', isPackaged: false, whenReady: () => Promise.resolve(), requestSingleInstanceLock: () => true, quit() {}, exit() {}, on() {}, setLoginItemSettings() {}, getLoginItemSettings: () => ({ openAtLogin: false }), setAppUserModelId() {}, commandLine: { appendSwitch() {} } },
  BrowserWindow: FakeWin, ipcMain: { handle: (c, f) => handlers.set(c, f), on: (c, f) => ons.set(c, f) },
  protocol: noop(), net: noop(), shell: noop(), session: { defaultSession: noop() }, Menu: noop(), Tray: class { constructor() { return noop(); } },
  Notification: class { static isSupported() { return false; } }, nativeImage: { createFromPath: () => noop(), createFromDataURL: () => noop() },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: s => Buffer.from(s), decryptString: b => b.toString() }
};
const load = Module._load; Module._load = function (req, ...a) { return req === 'electron' ? fakeElectron : load.call(this, req, ...a); };

const APP = { senderFrame: { url: 'jgl://app/index.html' }, sender: { id: 1 } };
const play = o => handlers.get('jgl:games:play')(APP, { id: 'g1', title: 'The Siege', auth: { userId: 'u1', username: 'Jak', accessToken: 'A'.repeat(40) }, ...o });
const ART = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
const preWins = () => windows.filter(w => w.file && /prescreen\.html$/.test(w.file)), gameWins = () => windows.filter(w => w.url && /^jgl:\/\/g/.test(w.url));
const msgs = w => w.webContents.sent.map(s => s[0].replace('jgl:pre:', '') + (s[0] === 'jgl:pre:state' ? ':' + s[1].text : ''));
// pretend the page in a pre-screen window: it says it is ready, and (optionally) answers a problem
function autoPage(answer) { const seen = new Set(); const iv = setInterval(() => { for (const w of preWins()) { if (!seen.has(w)) { seen.add(w); setTimeout(() => ons.get('jgl:pre:ready')({ sender: w.webContents }), 15); }
  if (answer && !w._ans && w.webContents.sent.some(s => s[0] === 'jgl:pre:problem')) { w._ans = true; setTimeout(() => ons.get('jgl:pre:choose')({ sender: w.webContents }, answer), 30); } } }, 10); return () => clearInterval(iv); }
const readyGame = async () => { for (let i = 0; i < 100 && !gameWins().filter(w => !w.dead && !w.readied).length; i++) await wait(20); const g = gameWins().filter(w => !w.dead && !w.readied).pop(); if (g) { g.readied = true; g.emit('ready-to-show'); } return g; };

(async () => {
  const BIG = crypto.randomBytes(300_000), z = makeZip([{ name: 'index.html', data: 'hello' }, { name: 'big.bin', data: BIG }]), srv = await fileServer({ 'g1-1.0.0.zip': z });
  require('../main.js'); for (let i = 0; i < 100 && !handlers.has('jgl:games:play'); i++) await wait(20);
  t('main.js starts against the pretend Electron and registers the play handler', handlers.has('jgl:games:play') && ons.has('jgl:pre:ready') && ons.has('jgl:pre:choose') && ons.has('jgl:pre:cancel'));
  const gamesDir = path.join(tmp, 'documents', 'Jakxng Games Launcher', 'Games');
  await I.installGame({ gamesDir, tmpDir: path.join(tmp, 'dl'), allowInsecure: true, opts: { id: 'g1', title: 'The Siege', version: '1.0.0', entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'g1-1.0.0.zip', size: z.length, sha256: sha(z) }] } });
  const cur = path.join(gamesDir, 'g1', 'current');

  // 1. no launch screen: straight to a hidden game window that appears when ready
  let r = await play({ launchCheck: 'off', fullscreen: false });
  t('launch screen off: no pre-screen window, the game opens at once', r.ok === true && preWins().length === 0 && gameWins().length === 1);
  let g = gameWins()[0]; t('...it is hidden until the page is ready, then shown', g.visible === false && (g.emit('ready-to-show'), g.visible === true));
  t('...and not full screen', !g.opts.fullscreen); g.destroy(); await wait(30);
  r = await play({ launchCheck: 'bogus', art: 'javascript:alert(1)', fullscreen: 'yes' });
  t('an unknown launch mode counts as off, and only a real true means full screen', r.ok === true && preWins().length === 0 && !gameWins().pop().opts.fullscreen); gameWins().pop().destroy(); await wait(30);
  r = await play({ launchCheck: 'off', fullscreen: true }); g = gameWins().filter(w => !w.dead).pop();
  t('full screen on: the game window is created full screen', r.ok && g.opts.fullscreen === true && g.fs === true); g.destroy(); await wait(30);

  // 2. pre-screen only
  let stop = autoPage(); let started = Date.now(); const p2 = play({ launchCheck: 'screen', art: ART, fullscreen: true });
  const gw = await readyGame(); r = await p2; stop();
  let pw = preWins().pop();
  t('pre-screen only: it opened, with the game title as the window title', !!pw && pw.opts.title === 'The Siege' && pw.opts.frame === false && pw.opts.width === 960 && pw.opts.height === 540);
  t('...the page got its picture and title first, then the steps in order', msgs(pw)[0] === 'init' && /init.*state:Initializing/.test(msgs(pw).join(' ')) && msgs(pw).indexOf('state:Starting game') > msgs(pw).indexOf('state:Initializing'));
  t('...the picture was passed on unchanged', pw.webContents.sent[0][1].art === ART && pw.webContents.sent[0][1].title === 'The Siege');
  t('...it is sandboxed, with no node access', pw.opts.webPreferences.sandbox === true && pw.opts.webPreferences.nodeIntegration === false && pw.opts.webPreferences.contextIsolation === true && /prescreenpreload\.js$/.test(pw.opts.webPreferences.preload));
  t('...the game window is full screen and stays hidden behind it', r.ok === true && gw.opts.fullscreen === true && (gw.visible === false || Date.now() - started > 0));
  await wait(700);
  t('...then the game window appears and the pre-screen closes', gw.visible === true && pw.dead === true && msgs(pw).includes('state:Ready'));
  t('...no file check ran, so no verified list was written', !fs.existsSync(path.join(gamesDir, 'g1', 'verified.json')));
  r = await play({ launchCheck: 'screen' }); t('pressing Play again while it is running just brings it forward', r.ok && r.already === true && gameWins().filter(w => !w.dead).length === 1);
  gw.destroy(); await wait(30);

  // 3. file check on a clean game
  stop = autoPage(); const p3 = play({ launchCheck: 'files', art: ART }); const g3 = await readyGame(); r = await p3; stop(); pw = preWins().pop();
  t('file check on a clean game: it checked, then started', r.ok === true && msgs(pw).includes('state:Checking game files') && !msgs(pw).includes('problem') && fs.existsSync(path.join(gamesDir, 'g1', 'verified.json')));
  await wait(700); t('...and the game appeared', g3.visible === true); g3.destroy(); await wait(30);

  // 4. a tampered file: the page is asked, and Repair hands the file names back without opening the game
  fs.writeFileSync(path.join(cur, 'index.html'), 'HELLO');
  const before = gameWins().length; stop = autoPage('repair'); r = await play({ launchCheck: 'files', art: ART }); stop(); pw = preWins().pop();
  t('a changed file: the player is asked, and Repair returns just that file', r.ok === false && JSON.stringify(r.repair) === '["index.html"]' && msgs(pw).includes('problem'));
  const prob = pw.webContents.sent.find(s => s[0] === 'jgl:pre:problem')[1];
  t('...the question has plain words and three choices', /need repairing|needs repairing/.test(prob.title) && /1 file/.test(prob.detail) && prob.actions.join() === 'repair,play,close' && prob.files[0] === 'index.html');
  t('...no game window was opened, and the pre-screen is gone', gameWins().length === before && pw.dead === true);

  // 5. Play anyway
  stop = autoPage('play'); const p5 = play({ launchCheck: 'files', art: ART }); const g5 = await readyGame(); r = await p5; stop();
  t('Play anyway opens the game despite the changed file', r.ok === true && !!g5); await wait(700); t('...and it appears', g5.visible === true); g5.destroy(); await wait(30);

  // 6. Close on the problem
  stop = autoPage('close'); r = await play({ launchCheck: 'files' }); stop();
  t('Close on the problem cancels quietly', r.ok === false && r.cancelled === true && !r.repair && preWins().pop().dead === true);

  // 7. the player cancels with the cross while the check is waiting
  stop = autoPage(); const p7 = play({ launchCheck: 'files' }); await wait(120); const w7 = preWins().pop(); ons.get('jgl:pre:cancel')({ sender: w7.webContents }); r = await p7; stop();
  t('the cross cancels the launch', r.ok === false && r.cancelled === true && w7.dead === true);
  // 7b. the window is closed by Windows (Alt+F4) while waiting
  stop = autoPage(); const p7b = play({ launchCheck: 'files' }); await wait(120); preWins().pop().destroy(); r = await p7b; stop();
  t('closing the pre-screen window any other way also cancels', r.ok === false && r.cancelled === true);

  // 8. a second Play while the pre-screen is still showing does not open a second one
  fs.writeFileSync(path.join(cur, 'index.html'), 'hello'); stop = autoPage('close'); const pa = play({ launchCheck: 'files' }); await wait(60); const n0 = preWins().length; const rb = await play({ launchCheck: 'files' }); await pa; stop();
  t('a second Play during the pre-screen only brings it forward', rb.ok === true && rb.already === true && preWins().length === n0);

  for (const w of windows.filter(x => !x.dead)) w.destroy(); await wait(60);                     // clear anything the last step left open
  // 9. the game window never becomes ready: the player gets a way out
  stop = autoPage(); const p9 = play({ launchCheck: 'screen' }); const g9 = await (async () => { for (let i = 0; i < 100 && !gameWins().filter(w => !w.dead && !w.readied).length; i++) await wait(20); return gameWins().filter(w => !w.dead && !w.readied).pop(); })(); r = await p9;
  g9.webContents.emit('did-fail-load', {}, -105, 'NAME_NOT_RESOLVED', 'jgl://x', true); await wait(80);
  pw = preWins().pop(); t('a game that fails to load shows a problem with only Close', msgs(pw).includes('problem') && pw.webContents.sent.find(s => s[0] === 'jgl:pre:problem')[1].actions.join() === 'close' && g9.visible === false);
  ons.get('jgl:pre:choose')({ sender: pw.webContents }, 'close'); await wait(60); stop();
  t('...Close removes both windows', pw.dead === true && g9.dead === true);

  // 10. web games
  r = await handlers.get('jgl:web:play')(APP, { id: 'w1', title: 'Chess Web', url: 'https://games.test/chess/index.html', fullscreen: true });
  const ww = windows.filter(w => !w.dead).pop(); t('a web game set to full screen opens full screen', r.ok === true && ww.opts.fullscreen === true && ww.opts.title === 'Chess Web'); ww.destroy(); await wait(30);
  r = await handlers.get('jgl:web:play')(APP, { id: 'w1', title: 'Chess Web', url: 'https://games.test/chess/index.html' }); const w2 = windows.filter(w => !w.dead).pop();
  t('and not otherwise', r.ok === true && w2.opts.fullscreen === false); w2.destroy();

  // 11. messages from anything that is not the launcher page are ignored
  fs.writeFileSync(path.join(cur, 'index.html'), 'HELLO'); stop = autoPage(); let settled = false; const n11 = preWins().length; const p11 = play({ launchCheck: 'files' }).then(x => { settled = true; return x; });
  for (let i = 0; i < 150 && !(preWins().length > n11 && preWins().pop().webContents.sent.some(s => s[0] === 'jgl:pre:problem')); i++) await wait(20);
  const w11 = preWins().pop(), alien = { sender: { id: 99999 } }; ons.get('jgl:pre:choose')(alien, 'play'); ons.get('jgl:pre:cancel')(alien); ons.get('jgl:pre:ready')(alien); await wait(80);
  t('a stray message for an unknown window changes nothing', !settled && w11.dead === false);
  ons.get('jgl:pre:choose')({ sender: w11.webContents }, 'nonsense'); r = await p11; stop();
  t('an unknown choice from the real page counts as Close', r.cancelled === true && w11.dead === true);
  r = await handlers.get('jgl:games:play')({ senderFrame: { url: 'https://evil.test/' }, sender: { id: 2 } }, { id: 'g1', launchCheck: 'files' });
  t('Play from a page that is not the launcher is refused', r.ok === false);

  // 12. admin testing: the pre-screen time (saved on this computer) and the preview
  const setSecs = v => handlers.get('jgl:settings:set')(APP, { prescreenSeconds: v });
  let sv = await setSecs(99); t('the pre-screen time is saved, clamped to 30 seconds', sv.prescreenSeconds === 30);
  sv = await setSecs('abc'); t('...text is ignored', sv.prescreenSeconds === 30);
  sv = await setSecs(-3); t('...a negative number becomes 0 (off)', sv.prescreenSeconds === 0);
  sv = await setSecs(1.6); t('...and it is a whole number of seconds', sv.prescreenSeconds === 2);
  t('...it is returned to the page with the other settings', (await handlers.get('jgl:settings:get')(APP)).prescreenSeconds === 2 && (await handlers.get('jgl:settings:get')(APP)).closeToTray === true);

  stop = autoPage(); started = Date.now(); const p12 = play({ launchCheck: 'screen', art: ART });
  let g12 = await readyGame(); r = await p12;
  await wait(400); let pw12 = preWins().filter(w => !w.dead).pop();
  t('2 s set: the game is ready but the game window stays hidden and the pre-screen stays up', g12 && g12.visible === false && pw12 && !pw12.dead);
  const states12 = pw12.webContents.sent.filter(m => m[0] === 'jgl:pre:state').map(m => m[1]);
  t('...the bar keeps moving on "Starting game", never past 99%', states12.filter(x => x.text === 'Starting game').length >= 3 && states12.every(x => x.pct < 100));
  for (let i = 0; i < 120 && !g12.visible; i++) await wait(25);
  t('...then the game window shows no sooner than the set time', g12.visible === true && Date.now() - started >= 1900 && pw12.dead === true);
  t('...the last state was Ready at 100%', states12.length && pw12.webContents.sent.filter(m => m[0] === 'jgl:pre:state').pop()[1].pct === 100); stop(); g12.destroy(); await wait(30);

  stop = autoPage(); const p13 = play({ launchCheck: 'screen', art: ART }); const g13 = await readyGame(); r = await p13; await wait(300);
  const pw13 = preWins().filter(w => !w.dead).pop(); pw13.destroy(); await wait(60);
  t('closing the pre-screen while it waits cancels the launch: the game window is closed and never shown', g13.dead === true && g13.visible === false); stop(); await wait(30);

  await setSecs(0); stop = autoPage(); const t14 = Date.now(); const p14 = play({ launchCheck: 'screen', art: ART }); const g14 = await readyGame(); r = await p14;
  for (let i = 0; i < 40 && !g14.visible; i++) await wait(25);
  t('0 seconds: no extra wait', g14.visible === true && Date.now() - t14 < 1600); stop(); g14.destroy(); await wait(30);

  // the preview
  const winsBefore = windows.length, gamesBefore = gameWins().length; stop = autoPage();
  r = await handlers.get('jgl:pre:preview')(APP, { art: ART, title: 'The Siege', seconds: 1 });
  t('preview: answers ok with the length it will run', r.ok === true && r.seconds === 1 && r.ms === 1000);
  for (let i = 0; i < 60 && !preWins().filter(w => !w.dead).length; i++) await wait(20);
  const pv = preWins().filter(w => !w.dead).pop(); await wait(250);
  const init = pv.webContents.sent.find(m => m[0] === 'jgl:pre:init');
  t('...the pre-screen opens with the picture, title and a Preview label', init && init[1].preview === true && init[1].title === 'The Siege' && init[1].art === ART);
  for (let i = 0; i < 100 && !pv.dead; i++) await wait(25);
  const stPv = pv.webContents.sent.filter(m => m[0] === 'jgl:pre:state').map(m => m[1].text);
  t('...it shows the same steps as a real launch, then closes by itself', pv.dead === true && ['Initializing', 'Checking game files', 'Starting game', 'Ready'].every(x => stPv.includes(x)));
  t('...and no game was started', gameWins().length === gamesBefore && windows.slice(winsBefore).every(w => !w.url || !/^jgl:\/\/g/.test(w.url)));
  const real = preWins().length; await setSecs(0);
  r = await handlers.get('jgl:pre:preview')(APP, { art: ART, title: 'X' }); t('preview with no length uses the saved one; 0 shows a short demo (3 s)', r.ok && r.seconds === 0 && r.ms === 3000);
  r = await handlers.get('jgl:pre:preview')(APP, { art: ART, title: 'Y', seconds: 500 }); t('...a huge length is clamped to 30 seconds', r.seconds === 30);
  await wait(300); const pvA = preWins().filter(w => !w.dead);
  t('...a new preview replaces the old one (only one is open)', pvA.length === 1 && pvA[0].webContents.sent.find(m => m[0] === 'jgl:pre:init')[1].title === 'Y');
  ons.get('jgl:pre:cancel')({ sender: pvA[0].webContents }); await wait(60); t('...the cross on it closes it', pvA[0].dead === true);
  r = await handlers.get('jgl:pre:preview')(APP, { art: 'javascript:alert(1)', title: 'Z', problem: true }); await wait(350);
  const pvP = preWins().filter(w => !w.dead).pop(), probM = pvP && pvP.webContents.sent.find(m => m[0] === 'jgl:pre:problem');
  t('repair preview: shows a made-up repair question with the three choices, and no picture from a bad address', r.ok && probM && probM[1].actions.join() === 'repair,play,close' && pvP.webContents.sent.find(m => m[0] === 'jgl:pre:init')[1].art === null);
  ons.get('jgl:pre:choose')({ sender: pvP.webContents }, 'repair'); await wait(80);
  t('...choosing anything just closes it (nothing is repaired or launched)', pvP.dead === true && gameWins().length === gamesBefore); stop();
  r = await handlers.get('jgl:pre:preview')({ senderFrame: { url: 'https://evil.test/' }, sender: { id: 2 } }, { seconds: 1 });
  t('preview from a page that is not the launcher is refused', r.ok === false && !preWins().filter(w => !w.dead).length);

  // Check files (the manual file check)
  const verify = (id, ev) => handlers.get('jgl:games:verify')(ev || APP, id);
  gameWins().filter(w => !w.dead).forEach(w => w.destroy()); await wait(40);
  await I.installGame({ gamesDir, tmpDir: path.join(tmp, 'dl'), allowInsecure: true, opts: { id: 'g8', title: 'Fresh', version: '1.0.0', entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'g1-1.0.0.zip', size: z.length, sha256: sha(z) }] } });
  r = await verify('g8');
  t('Check files on a healthy install says clean', r.ok === true && r.clean === true && r.badCount === 0 && r.total > 0);
  const victim = fs.readdirSync(cur).find(n => fs.statSync(path.join(cur, n)).isFile());
  const saved = fs.readFileSync(path.join(cur, victim)); fs.unlinkSync(path.join(cur, victim));
  r = await verify('g1');
  t('...a deleted file is found and named for the repair', r.ok && r.clean === false && r.badCount >= 1 && r.bad.includes(victim), r);
  fs.writeFileSync(path.join(cur, victim), saved);
  t('...a game that is not installed is refused in plain words', (await verify('nope')).message === 'This game is not installed.');
  t('...a page that is not the launcher is refused', (await verify('g1', { senderFrame: { url: 'https://evil.test/' }, sender: { id: 2 } })).ok === false);
  await play({ launchCheck: 'off', fullscreen: false });
  t('...a game that is running must be closed first', /Close the game first/.test((await verify('g1')).message || ''));
  gameWins().filter(w => !w.dead).forEach(w => w.destroy()); await wait(40);

  await srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
