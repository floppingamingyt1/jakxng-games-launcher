const { app, BrowserWindow, protocol, net, ipcMain, shell, session, Menu, safeStorage, Notification, Tray, nativeImage, dialog } = require('electron');
const offline = require('./offline');
const installer = require('./installer');
const libdirs = require('./libdirs');
const drives = require('./drives');
const gameserve = require('./gameserve');
const webwin = require('./webwin');
const launchflow = require('./launchflow');
const launchcheck = require('./launchcheck');
const nonet = require('./nonet');
const noNet = nonet.makeGuard();                       // game windows started with "play without the update"
const captures = require('./captures');
const settingsMod = require('./settings');
const trayMod = require('./tray');
const { createDownloads } = require('./downloads');
const { createUpdater } = require('./updater');
const { Readable } = require('stream');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');

/* ---- folders: everything lives inside "Jakxng Games Launcher" ---- */
const ROOT = path.join(app.getPath('documents'), 'Jakxng Games Launcher');
const DIRS = { root: ROOT, games: path.join(ROOT, 'Games'), captures: path.join(ROOT, 'Captures') };
const DOWNLOADS = path.join(ROOT, '.downloads');
const ICON = path.join(__dirname, 'assets', 'icon.png');

/* ---- settings kept on this computer (start with Windows, tray) ---- */
const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');
let settings = settingsMod.normalize(null);
const startHidden = settingsMod.startsHidden(process.argv);          // Windows starts us with --hidden at login
let quitting = false, tray = null;
// "Start with Windows" only makes sense for the installed app (not a dev run, and not the portable exe, which lives in a temp folder)
const loginSupported = app.isPackaged && process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_DIR;
const loginOpts = { path: process.execPath, args: ['--hidden'] };
function applyLoginItem() { if (loginSupported) { try { app.setLoginItemSettings({ openAtLogin: !!settings.startOnLogin, ...loginOpts }); } catch (e) { console.error('login item failed', e); } } }

/* ---- screenshots: F12 in the launcher or in any game window saves a picture into the Captures folder ---- */
const toLauncher = (ch, p) => { if (win && !win.isDestroyed()) win.webContents.send(ch, p); };
let lastShot = 0;
async function takeShot(w, title) {
  if (!w || w.isDestroyed()) return;
  const now = Date.now(); if (now - lastShot < 600) return; lastShot = now;       // ignore key repeat
  try {
    const img = await w.webContents.capturePage();
    if (!img || img.isEmpty()) return;
    const it = await captures.save(DIRS.captures, title || 'Game', img.toPNG());
    toLauncher('jgl:captures:added', { game: it.game, file: it.file, kind: it.kind, time: it.time, size: it.size, url: `jgl://captures/${encodeURIComponent(it.game)}/${encodeURIComponent(it.file)}` });
    if (Notification.isSupported()) new Notification({ title: 'Screenshot saved', body: it.game + ' (Captures folder)', silent: true }).show();
  } catch (e) { console.error('screenshot failed', e); }
}
let CONFIG = {}; try { CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')); } catch (e) {}
if (/YOURNAME/.test(CONFIG.downloadUrl || '')) CONFIG.downloadUrl = '';   // not filled in yet
const UI = path.join(__dirname, 'ui');

/* serve files from a base folder, never outside it */
function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, decodeURIComponent(rel)));
  return p === base || p.startsWith(base + path.sep) ? p : null;
}

protocol.registerSchemesAsPrivileged([{
  scheme: 'jgl', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
}]);


/* ---- offline pass: who signed in, and when the server last confirmed it ---- */
const PASS_FILE = () => path.join(app.getPath('userData'), 'offline-pass.bin');
function readPass() {
  try {
    const raw = fs.readFileSync(PASS_FILE());
    const txt = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8');
    const p = JSON.parse(txt);
    return p && typeof p === 'object' ? p : null;
  } catch (e) { return null; }       // missing, damaged or from another Windows account: treated as "no pass"
}
function writePass(p) {
  try {
    if (!p) { fs.rmSync(PASS_FILE(), { force: true }); return; }
    const txt = JSON.stringify(p);
    fs.writeFileSync(PASS_FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(txt) : Buffer.from(txt, 'utf8'));
  } catch (e) { console.error('could not save the offline pass', e); }
}

/* heavy games: use the fast graphics card, allow lots of memory, never pause audio or timers */
for (const [k, v] of [['ignore-gpu-blocklist'], ['enable-gpu-rasterization'], ['enable-zero-copy'], ['force_high_performance_gpu'], ['disable-renderer-backgrounding'], ['autoplay-policy', 'no-user-gesture-required'], ['js-flags', '--max-old-space-size=4096']]) app.commandLine.appendSwitch(k, v);

if (!app.requestSingleInstanceLock()) app.quit();

const T0 = Date.now();                  // when this process started handling the app (for the admin readout)
const perfMark = { ready: 0, shown: 0 };
let win = null;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 600, backgroundColor: '#121214', show: false, icon: ICON,
    title: 'Jakxng Games Launcher', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { perfMark.shown = Date.now() - T0; if (!startHidden || !tray) win.show(); });     // started by Windows: wait in the tray
  // the X hides the window to the tray (when that is on) instead of quitting, so downloads keep going
  win.on('close', e => {
    if (!settingsMod.shouldHideOnClose({ settings, quitting, hasTray: !!tray })) return;
    e.preventDefault(); win.hide();
    if (!settings.trayHintShown) { settings = { ...settings, trayHintShown: true }; settingsMod.save(SETTINGS_FILE(), settings); if (Notification.isSupported()) new Notification({ title: 'Jakxng Games Launcher is still running', body: 'It is in the tray. Right-click the icon to quit.', silent: true }).show(); }
  });
  win.on('session-end', () => { quitting = true; });            // Windows is shutting down: never block it
  win.loadURL('jgl://app/index.html');
  // links to other websites open in the normal browser; the app window only ever shows our own pages
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('jgl://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.webContents.on('before-input-event', (e, i) => { if (i.type !== 'keyDown') return; if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } else if (i.key === 'F12') { takeShot(win, 'Launcher'); e.preventDefault(); } });
}

function showWin() { if (!win || win.isDestroyed()) { createWindow(); return; } if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

app.whenReady().then(() => {
  Object.values(DIRS).forEach(d => fs.mkdirSync(d, { recursive: true }));
  settings = settingsMod.load(SETTINGS_FILE());
  if (loginSupported) {                         // the user may have switched it off in Windows (Task Manager > Startup): believe Windows
    try { const os = !!app.getLoginItemSettings(loginOpts).openAtLogin; if (os !== settings.startOnLogin) { settings = { ...settings, startOnLogin: os }; settingsMod.save(SETTINGS_FILE(), settings); } } catch {}
  }
  perfMark.ready = Date.now() - T0;
  // finish or undo anything a crash left half done: later, so the window shows first
  setTimeout(() => { try { for (const r of libdirs.roots(path.join(ROOT, 'libdirs.json'), DIRS.games)) installer.cleanupStale(r); } catch (err) { console.error('cleanup failed', err); } }, 3000);

  // jgl://app/...  -> the launcher page      jgl://g<hash>/current/...  -> one installed game (each game has its own address)
  const webPages = new Map();           // jgl://w<hash>/ -> the html of a web game that was uploaded as a file
  const webWcs = new Set();             // the windows that show web games (they get the same few permissions as installed games)
  protocol.handle('jgl', async req => {
    const u = new URL(req.url);
    if (webPages.has(u.hostname)) {
      if (u.pathname !== '/' && u.pathname !== '/play.html') return new Response('Not found', { status: 404 });
      return new Response(webPages.get(u.hostname), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }
    if (u.hostname === 'app') {
      const file = safeJoin(UI, u.pathname === '/' ? '/index.html' : u.pathname);
      if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(file).toString());
    }
    if (u.hostname === 'captures') {                 // the gallery's pictures; only the launcher page may load them
      if (!String(req.referrer || '').startsWith('jgl://app/')) return new Response('Forbidden', { status: 403 });
      const [, g, f] = u.pathname.split('/').map(s => { try { return decodeURIComponent(s); } catch { return ''; } });
      const cf = captures.resolve(DIRS.captures, g, f);
      if (!cf || !fs.existsSync(cf)) return new Response('Not found', { status: 404 });
      const r = await gameserve.respond(cf, req.headers.get('range'), req.method);
      delete r.headers['cross-origin-opener-policy']; delete r.headers['cross-origin-embedder-policy'];
      return new Response(r.stream ? Readable.toWeb(r.stream) : null, { status: r.status, headers: r.headers });
    }
    let file = null; for (const r of libdirs.roots(path.join(ROOT, 'libdirs.json'), DIRS.games)) { file = await gameserve.resolveFile(r, u.hostname, u.pathname); if (file) break; }
    if (!file) return new Response('Not found', { status: 404 });
    try {
      const r = await gameserve.respond(file, req.headers.get('range'), req.method);
      return new Response(r.stream ? Readable.toWeb(r.stream) : null, { status: r.status, headers: r.headers });
    } catch (e) { return new Response('Error', { status: 500 }); }
  });

  // let our own pages use the camera, microphone, screen capture and fullscreen
  const ok = new Set(['media', 'display-capture', 'fullscreen', 'pointerLock', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'gamepad']);
  const gameOk = new Set(['fullscreen', 'pointerLock', 'gamepad', 'clipboard-sanitized-write']);   // games get fewer: no camera, microphone or screen
  session.defaultSession.webRequest.onBeforeRequest({ urls: nonet.BLOCK }, noNet.handler);   // cuts the internet for games played without their update
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => { const url = wc.getURL(); cb(webWcs.has(wc.id) ? gameOk.has(perm) : url.startsWith('jgl://app/') ? ok.has(perm) : url.startsWith('jgl://') ? gameOk.has(perm) : false); });

  // sign-in state for offline play (see offline.js)
  ipcMain.handle('jgl:auth:verified', (_e, user) => {
    if (!user || !user.uid) return offline.evaluate(null, Date.now(), true);
    writePass(offline.verified(readPass(), user, Date.now()));
    return { state: 'online' };
  });
  ipcMain.handle('jgl:auth:cleared', () => { writePass(null); return { state: 'none' }; });
  ipcMain.handle('jgl:auth:status', (_e, online) => {
    const now = Date.now();
    const pass = readPass();
    const r = offline.evaluate(pass, now, !!online);
    if (pass && r.state !== 'clock') writePass(offline.touch(pass, now));   // remember the latest time seen
    return r;
  });
  ipcMain.handle('jgl:info', () => ({ version: app.getVersion(), platform: process.platform, downloadUrl: CONFIG.downloadUrl || '', ...DIRS }));
  ipcMain.handle('jgl:openFolder', (_e, which) => { const d = DIRS[which]; if (d) return shell.openPath(d); });
  ipcMain.handle('jgl:fullscreen', () => { win.setFullScreen(!win.isFullScreen()); return win.isFullScreen(); });
  /* ---- games: only our own launcher page may ask for these ---- */
  const fromApp = e => { try { return !!e.senderFrame && e.senderFrame.url.startsWith('jgl://app/'); } catch { return false; } };
  const send = (ch, p) => { if (win && !win.isDestroyed()) win.webContents.send(ch, p); };
  /* ---- install locations: the default folder plus any the player picked. Only folders registered here can be installed into. ---- */
  const LIBFILE = path.join(DIRS.root, 'libdirs.json');
  const blocked = new Set();            // saved folders that turned out to be on a portable drive: never used
  const roots = () => libdirs.roots(LIBFILE, DIRS.games).filter(r => !blocked.has(r));
  (async () => { for (const r of libdirs.load(LIBFILE)) if (!(await drives.isInternal(r)).ok) blocked.add(r); })();
  const listAll = async () => { const out = [], seen = new Set(); for (const root of roots()) for (const rec of await installer.listInstalled(root).catch(() => [])) if (!seen.has(rec.id)) { seen.add(rec.id); out.push({ ...rec, root }); } return out; };
  const findRec = async id => (await listAll()).find(r => r.id === String(id || ''));

  /* ---- downloads: one queue, shown in the Downloads page and the tray ---- */
  const downloads = createDownloads({
    gamesDir: DIRS.games, tmpDir: DOWNLOADS, downloadUrl: CONFIG.downloadUrl, launcherVersion: app.getVersion(), send,
    onChange: () => refreshTray(),
    onFinish: (item, r) => {
      if (!r.ok || !settings.notifyDone || !Notification.isSupported()) return;
      if (win && !win.isDestroyed() && win.isVisible() && win.isFocused()) return;          // they are looking at it already
      const n = new Notification({ title: `${item.title} is ready`, body: item.update ? 'The update is installed.' : 'It is installed and ready to play.' });
      n.on('click', showWin); n.show();
    }
  });
  app.on('before-quit', () => downloads.shutdown());          // stop cleanly; partly downloaded files stay so it carries on next time
  const openDownloads = () => { showWin(); send('jgl:nav', 'downloads'); };
  function refreshTray() {
    if (!tray) return;
    const items = downloads.list();
    tray.setToolTip(trayMod.tooltip(items));
    tray.setContextMenu(Menu.buildFromTemplate(trayMod.menuTemplate({ settings, items, loginSupported }, {
      open: showWin, downloads: openDownloads,
      toggleStart: () => changeSettings({ startOnLogin: !settings.startOnLogin }),
      toggleTray: () => changeSettings({ closeToTray: !settings.closeToTray }),
      quit: () => app.quit()
    })));
  }
  function changeSettings(patch) {
    settings = settingsMod.merge(settings, patch); settingsMod.save(SETTINGS_FILE(), settings);
    if ('startOnLogin' in patch) applyLoginItem();
    refreshTray(); send('jgl:settings:changed', publicSettings());
    return publicSettings();
  }
  const publicSettings = () => ({ ...settings, loginSupported, trayAvailable: !!tray });
  try {
    const img = nativeImage.createFromPath(ICON);
    if (!img.isEmpty()) { tray = new Tray(img.resize({ width: 16, height: 16 })); tray.on('click', showWin); refreshTray(); }
  } catch (e) { console.error('no tray icon', e); tray = null; }
  ipcMain.handle('jgl:settings:get', e => (fromApp(e) ? publicSettings() : null));
  ipcMain.handle('jgl:settings:set', (e, patch) => (fromApp(e) ? changeSettings(patch) : null));
  const dl = (name, fn) => ipcMain.handle('jgl:downloads:' + name, (e, ...a) => (fromApp(e) ? fn(...a) : { ok: false, code: 'denied', message: 'Not allowed.' }));
  dl('add', async o => { const rec = o && o.id ? await findRec(o.id) : null; const dir = rec ? rec.root : roots().find(r => r === (o && o.dir)); return downloads.add({ ...o, dir }); }); dl('pause', id => downloads.pause(id)); dl('resume', id => downloads.resume(id)); dl('cancel', id => downloads.cancel(id));
  dl('top', id => downloads.moveTop(id)); dl('pauseAll', () => downloads.pauseAll()); dl('resumeAll', () => downloads.resumeAll()); dl('clearFinished', () => downloads.clearFinished());
  dl('retryOffline', () => downloads.retryOffline()); dl('list', () => downloads.list());

  /* ---- self-updating: checks the newest GitHub release in the background, the page shows "Restart to update" ---- */
  let realUpdater = null; try { realUpdater = require('electron-updater').autoUpdater; } catch (e) { console.error('updater not available', e && e.message); }
  const updater = createUpdater({
    autoUpdater: realUpdater, isPackaged: app.isPackaged, isPortable: !!process.env.PORTABLE_EXECUTABLE_DIR, version: app.getVersion(),
    send: st => send('jgl:update:state', st), canInstall: () => running.size === 0, log: m => console.log(m)
  });
  ipcMain.handle('jgl:perf', e => {                              // admin readout: start time and memory of every launcher process
    if (!fromApp(e)) return null;
    let mb = 0, procs = 0;
    try { for (const m of app.getAppMetrics()) { mb += (m.memory && m.memory.workingSetSize) || 0; procs++; } } catch {}
    return { readyMs: perfMark.ready, shownMs: perfMark.shown, memMB: Math.round(mb / 1024), procs };
  });
  ipcMain.handle('jgl:update:state', e => (fromApp(e) ? updater.state() : null));
  ipcMain.handle('jgl:update:check', e => (fromApp(e) ? updater.check() : null));
  ipcMain.handle('jgl:update:install', e => (fromApp(e) ? updater.install() : { ok: false, code: 'denied' }));
  ipcMain.handle('jgl:installed', e => (fromApp(e) ? listAll() : []));
  ipcMain.handle('jgl:libdirs:info', async e => (fromApp(e) ? { default: DIRS.games, dirs: roots(), free: await libdirs.freeBytes(DIRS.games) } : null));
  ipcMain.handle('jgl:libdirs:space', async (e, dir) => (fromApp(e) && roots().includes(dir) ? libdirs.freeBytes(dir) : null));
  ipcMain.handle('jgl:libdirs:choose', async e => {
    if (!fromApp(e)) return { ok: false };
    const r = await dialog.showOpenDialog(win, { title: 'Choose install location', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const dir = path.join(r.filePaths[0], 'Jakxng Games');
    const chk = await drives.isInternal(dir); if (!chk.ok) return { ok: false, message: chk.reason };
    try { fs.mkdirSync(dir, { recursive: true }); libdirs.add(LIBFILE, dir); } catch (err) { return { ok: false, message: 'Could not use that folder: ' + err.message }; }
    return { ok: true, dir, free: await libdirs.freeBytes(dir) };
  });
  ipcMain.handle('jgl:games:openFolder', async (e, id) => { if (!fromApp(e)) return { ok: false }; const rec = await findRec(id); if (!rec) return { ok: false, message: 'This game is not installed.' }; await shell.openPath(path.join(rec.root, rec.id)); return { ok: true }; });
  ipcMain.handle('jgl:games:shortcut', async (e, o) => {
    if (!fromApp(e)) return { ok: false };
    const rec = await findRec(o && o.id); if (!rec) return { ok: false, message: 'This game is not installed.' };
    if (process.platform !== 'win32') return { ok: false, message: 'Desktop shortcuts are only made on Windows.' };
    const name = String(o.title || rec.id).replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || rec.id;
    try { const ok = shell.writeShortcutLink(path.join(app.getPath('desktop'), name + '.lnk'), 'create', { target: process.execPath, args: '--play=' + rec.id, description: 'Play ' + name + ' in Jakxng Games Launcher' }); return ok ? { ok: true } : { ok: false, message: 'Windows did not allow that.' }; }
    catch (err) { return { ok: false, message: err.message }; }
  });
  const argPlay = argv => { const a = (argv || []).find(x => /^--play=[\w-]+$/.test(x)); return a ? a.slice(7) : ''; };
  let pendingPlay = argPlay(process.argv);
  ipcMain.handle('jgl:pendingPlay', e => { if (!fromApp(e)) return ''; const id = pendingPlay; pendingPlay = ''; return id; });
  app.on('second-instance', (_e, argv) => { const id = argPlay(argv); if (id) send('jgl:playReq', id); });
  /* ---- playing: every game opens in its own window ---- */
  const running = new Map();            // game id -> { win, auth }
  let launcherAuth = null;              // who is signed in (handed to games on request)
  const clean = v => (v && typeof v === 'object' ? { userId: String(v.userId || ''), username: String(v.username || ''), accessToken: String(v.accessToken || '') } : null);
  // A game window always shows the game's name and cover from the launcher, never the page's own <title> or icon.
  const winLook = (gw, title, icon) => {
    gw.setTitle(title); gw.on('page-title-updated', ev => ev.preventDefault());
    if (icon) { try { const img = nativeImage.createFromDataURL(icon); if (!img.isEmpty()) gw.setIcon(img); } catch (e) {} }
  };

  /* ---- the pre-screen: a small window shown while a game starts (Initializing, Checking game files, Starting game) ---- */
  const pres = new Map();               // pre-screen window id -> what it is waiting for
  const launching = new Map();          // game id -> its pre-screen, while a launch is in progress
  const preChoice = (e, fn) => { const p = pres.get(e.sender.id); if (p) fn(p); };
  ipcMain.on('jgl:pre:ready', e => preChoice(e, p => p.onReady()));
  ipcMain.on('jgl:pre:cancel', e => preChoice(e, p => p.cancel()));
  ipcMain.on('jgl:pre:choose', (e, c) => preChoice(e, p => p.choose(c)));
  function openPrescreen({ title, art, preview }) {
    const ac = new AbortController();
    const pw = new BrowserWindow({
      width: 960, height: 540, useContentSize: true, frame: false, resizable: false, maximizable: false, fullscreenable: false, center: true, show: false,
      backgroundColor: '#05070b', title, icon: ICON,
      webPreferences: { preload: path.join(__dirname, 'prescreenpreload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
    });
    pw.setMenu(null);
    const wcId = pw.webContents.id, send = (ch, v) => { if (!pw.isDestroyed()) pw.webContents.send(ch, v); };
    let ready = false, lastState = null, lastProblem = null, waiting = null, readyDone, finished = false;
    const whenReady = new Promise(r => { readyDone = r; }); setTimeout(() => readyDone(), 3000);       // never wait on the page for long
    const answer = c => { if (waiting) { const r = waiting; waiting = null; r(c); } };
    const closeIt = () => { finished = true; answer('close'); if (!pw.isDestroyed()) pw.destroy(); };
    const entry = {
      cancel: () => { ac.abort(); closeIt(); },
      choose: c => answer(['repair', 'play', 'close'].includes(c) ? c : 'close'),
      onReady: () => {
        if (ready || pw.isDestroyed()) return; ready = true;
        send('jgl:pre:init', { art, title, preview: preview === true });
        if (lastState) send('jgl:pre:state', lastState);
        if (lastProblem && waiting) send('jgl:pre:problem', lastProblem);
        if (!pw.isVisible()) pw.show();
        readyDone();
      }
    };
    pres.set(wcId, entry);
    pw.on('closed', () => { pres.delete(wcId); if (!finished) { finished = true; ac.abort(); } answer('close'); });
    pw.webContents.on('will-navigate', ev => ev.preventDefault());
    pw.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    pw.loadFile(path.join(__dirname, 'prescreen.html')).catch(() => {});
    return {
      win: pw, signal: ac.signal, whenReady, close: closeIt, t0: Date.now(),
      ui: {
        state: s => { lastState = s; if (ready) send('jgl:pre:state', s); },
        problem: p => new Promise(res => { if (pw.isDestroyed()) return res('close'); waiting = res; lastProblem = p; if (ready) send('jgl:pre:problem', p); })
      }
    };
  }
  /* admin testing: open the pre-screen on its own (nothing is launched), for the saved testing time or the one given */
  let previewing = null;
  ipcMain.handle('jgl:pre:preview', (e, o) => {
    if (!fromApp(e)) return { ok: false, message: 'Not allowed.' };
    o = o && typeof o === 'object' ? o : {};
    if (previewing && !previewing.win.isDestroyed()) previewing.close();                         // a new preview replaces the old one
    const seconds = typeof o.seconds === 'number' ? settingsMod.seconds(o.seconds, settings.prescreenSeconds) : settings.prescreenSeconds;
    const pre = openPrescreen({ title: webwin.cleanTitle(o.title, 'Preview game'), art: launchflow.cleanArt(o.art), preview: true });
    previewing = pre; pre.win.on('closed', () => { if (previewing === pre) previewing = null; });
    (async () => {
      try {
        await pre.whenReady;
        if (o.problem === true) { pre.ui.state({ text: 'Checking game files', pct: 80 }); await pre.ui.problem(launchflow.sampleProblem()); }
        else await launchflow.runPreview({ ui: pre.ui, seconds, signal: pre.signal });
      } catch (err) { console.error('preview failed', err && err.message); }
      pre.close();
    })();
    return { ok: true, seconds, ms: launchflow.previewMs(seconds) };
  });
  ipcMain.handle('jgl:games:play', async (e, o) => {
    if (!fromApp(e)) return { ok: false, message: 'Not allowed.' };
    const id = String(o && o.id || ''), offline = !!(o && o.offline === true);
    const rec = await findRec(id);
    if (!rec) return { ok: false, message: 'This game is not installed.' };
    launcherAuth = clean(o.auth) || launcherAuth;
    const lp = launching.get(id); if (lp && !lp.win.isDestroyed()) { lp.win.show(); lp.win.focus(); return { ok: true, already: true }; }      // a launch is already in progress
    const have = running.get(id); if (have && !have.win.isDestroyed()) { have.win.show(); have.win.focus(); return { ok: true, already: true }; }
    const mode = launchflow.cleanMode(o.launchCheck), fullscreen = o.fullscreen === true;
    let pre = null;
    if (mode !== 'off') {
      pre = openPrescreen({ title: webwin.cleanTitle(o.title, rec.title), art: launchflow.cleanArt(o.art) });
      launching.set(id, pre);
      try {
        await pre.whenReady;
        const out = await launchflow.runLaunch({ mode, signal: pre.signal, ui: pre.ui, verify: onProgress => launchcheck.verifyInstall({ gameDir: path.join(rec.root, id), signal: pre.signal, onProgress }) });
        if (out.action !== 'start') { pre.close(); launching.delete(id); return out.action === 'repair' ? { ok: false, repair: out.bad, message: 'Repairing the game files.' } : { ok: false, cancelled: true }; }
      } catch (err) { pre.close(); launching.delete(id); console.error('launch failed', err); return { ok: false, message: 'Could not start the game.' }; }
    }
    gameserve.forgetHosts();
    const host = gameserve.hostFor(id);
    const gw = new BrowserWindow({
      width: 1280, height: 760, minWidth: 640, minHeight: 400, backgroundColor: '#000000', show: false, fullscreen, title: rec.title || 'Game', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'gamepreload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', additionalArguments: ['--jgl-game=' + id].concat(offline ? ['--jgl-offline=1'] : []) }
    });
    const gwId = gw.webContents.id;
    if (offline) { noNet.add(gwId); gw.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); }   // no internet for this window, not even peer to peer
    gw.setMenu(null);
    winLook(gw, webwin.cleanTitle(o && o.title, rec.title), webwin.cleanIcon(o && o.icon));
    running.set(id, { win: gw, id });
    if (pre) {
      // the game window stays hidden until the page is ready; then the bar fills, and the pre-screen gives way to it
      const stuck = async text => { if (gw.isDestroyed() || gw.isVisible() || pre.win.isDestroyed()) return; await pre.ui.problem({ title: text, detail: 'It may still be loading. Close this and try again from the launcher.', files: [], more: 0, actions: ['close'] }); if (!gw.isDestroyed() && !gw.isVisible()) gw.destroy(); pre.close(); launching.delete(id); };
      const timer = setTimeout(() => stuck('The game is taking too long to start'), 45000);
      gw.once('closed', () => { clearTimeout(timer); launching.delete(id); });
      gw.webContents.on('did-fail-load', (ev, code, desc, vurl, isMain) => { if (isMain && code !== -3) stuck('The game could not be loaded'); });
      pre.win.on('closed', () => { if (!gw.isDestroyed() && !gw.isVisible()) gw.destroy(); });          // closing the pre-screen cancels the launch
      gw.once('ready-to-show', async () => {
        clearTimeout(timer);
        const left = launchflow.remaining(pre.t0, settings.prescreenSeconds);                     // admin testing: keep the pre-screen up for at least this long
        if (left > 0) await launchflow.holdFor({ ui: pre.ui, ms: left, signal: pre.signal });
        if (gw.isDestroyed() || pre.win.isDestroyed()) return;                                    // the pre-screen was closed while waiting: the launch is cancelled
        pre.ui.state({ text: 'Ready', pct: 100 });
        setTimeout(() => { if (!gw.isDestroyed()) { gw.show(); gw.focus(); } pre.close(); launching.delete(id); }, 380);
      });
    } else gw.once('ready-to-show', () => gw.show());
    // a game only ever shows its own pages; other sites open in the normal browser
    gw.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    gw.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('jgl://' + host + '/')) { ev.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
    gw.webContents.on('before-input-event', (ev, i) => { if (i.type !== 'keyDown') return; if (i.key === 'F11') { gw.setFullScreen(!gw.isFullScreen()); ev.preventDefault(); } else if (i.key === 'F12') { takeShot(gw, rec.title); ev.preventDefault(); } });
    gw.on('closed', () => { running.delete(id); noNet.remove(gwId); send('jgl:games:closed', { id }); });
    gw.loadURL(`jgl://${host}/current/${rec.entry.split('/').map(encodeURIComponent).join('/')}?launcher=1`);
    return { ok: true };
  });
  /* ---- web games: their own window too, with no launcher panel or overlay around them ---- */
  ipcMain.handle('jgl:web:play', async (e, o) => {
    if (!fromApp(e)) return { ok: false, message: 'Not allowed.' };
    const g = webwin.validate(o); if (!g.ok) return g;
    const key = 'web:' + g.id;
    const have = running.get(key); if (have && !have.win.isDestroyed()) { have.win.show(); have.win.focus(); return { ok: true, already: true }; }
    const host = webwin.hostFor(g.id); if (!g.url) webPages.set(host, g.html);
    const gw = new BrowserWindow({
      width: 1280, height: 760, minWidth: 640, minHeight: 400, backgroundColor: '#000000', show: false, fullscreen: g.fullscreen, title: g.title, autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' }
    });
    const wcId = gw.webContents.id; webWcs.add(wcId);
    gw.setMenu(null);
    winLook(gw, g.title, g.icon);
    running.set(key, { win: gw, id: g.id });
    gw.once('ready-to-show', () => gw.show());
    gw.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    gw.webContents.on('will-navigate', (ev, url) => { if (!webwin.navAllowed(url, { url: g.url, host })) { ev.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
    gw.webContents.on('did-fail-load', (ev, code, desc, vurl, isMain) => { if (isMain && code !== -3 && !gw.isDestroyed()) gw.loadURL(webwin.errorPage('Could not load this game')); });
    gw.webContents.on('before-input-event', (ev, i) => { if (i.type !== 'keyDown') return; if (i.key === 'F11') { gw.setFullScreen(!gw.isFullScreen()); ev.preventDefault(); } else if (i.key === 'F12') { takeShot(gw, g.title); ev.preventDefault(); } });
    gw.on('closed', () => { running.delete(key); webWcs.delete(wcId); webPages.delete(host); send('jgl:games:closed', { id: g.id }); });
    gw.loadURL(g.url || `jgl://${host}/play.html`);
    return { ok: true };
  });
  ipcMain.handle('jgl:captures:list', e => (fromApp(e) ? captures.list(DIRS.captures) : []));
  ipcMain.handle('jgl:captures:remove', (e, game, file) => (fromApp(e) ? captures.remove(DIRS.captures, game, file) : false));
  ipcMain.handle('jgl:captures:reveal', (e, game, file) => { if (!fromApp(e)) return false; const p = captures.resolve(DIRS.captures, game, file); if (!p || !fs.existsSync(p)) return false; shell.showItemInFolder(p); return true; });
  ipcMain.handle('jgl:games:running', e => (fromApp(e) ? [...new Set([...running.values()].map(r => r.id))] : []));
  ipcMain.handle('jgl:games:auth', (e, a) => {                       // the launcher forwards sign-in changes (token refresh, log out)
    if (!fromApp(e)) return false;
    launcherAuth = clean(a); downloads.setToken(launcherAuth && launcherAuth.accessToken);      // refreshed logins reach queued downloads; signing out pauses them
    for (const { win: w } of running.values()) if (!w.isDestroyed()) w.webContents.send('jgl:game:auth', launcherAuth);
    return true;
  });
  ipcMain.handle('jgl:game:getauth', e => { const url = e.senderFrame && e.senderFrame.url || ''; return url.startsWith('jgl://g') ? launcherAuth : null; });
  ipcMain.handle('jgl:games:verify', async (e, id) => {
    if (!fromApp(e)) return { ok: false, message: 'Not allowed.' };
    id = String(id || ''); const rec = await findRec(id);
    if (!rec) return { ok: false, message: 'This game is not installed.' };
    if (running.has(id) || launching.has(id)) return { ok: false, message: 'Close the game first, then check its files.' };
    try { const r = await launchcheck.verifyInstall({ gameDir: path.join(rec.root, id), signal: new AbortController().signal, onProgress: () => {} }); return { ok: true, clean: r.ok, state: r.state, total: r.total, badCount: r.badCount, bad: (r.bad || []).slice(0, 5000) }; }
    catch (err) { console.error('verify failed', err); return { ok: false, message: 'Could not check the files.' }; }
  });
  ipcMain.handle('jgl:games:uninstall', async (e, id) => {
    if (!fromApp(e)) return { ok: false, code: 'denied', message: 'Not allowed.' };
    try { const rec = await findRec(id); await installer.uninstallGame({ gamesDir: rec ? rec.root : DIRS.games, id: String(id) }); return { ok: true }; }
    catch (err) { return { ok: false, code: err.code || 'error', message: err.message }; }
  });

  createWindow();
  setTimeout(() => { try { applyLoginItem(); } catch {} updater.start(); }, 2500);   // not needed to paint the first screen
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('second-instance', () => showWin());
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
