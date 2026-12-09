// Self-updating (step 7). Pure logic with the real updater passed in, so it can be tested without Electron.
//   states:  unsupported | idle | checking | downloading | ready | none | error
// The real updater (electron-updater) reads latest.yml from the newest GitHub release of the public launcher repo,
// downloads the new installer in the background, and installs it when the player restarts (or quits) the launcher.
const semver = v => String(v || '0.0.0').replace(/^v/, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
const olderThan = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };

const FIRST_CHECK_MS = 20 * 1000, EVERY_MS = 4 * 60 * 60 * 1000;

function createUpdater({ autoUpdater, isPackaged, isPortable = false, version, send = () => {}, canInstall = () => true, log = () => {}, setTimer = setTimeout, setRepeat = setInterval }) {
  const supported = !!autoUpdater && !!isPackaged && !isPortable;
  let st = supported ? { state: 'idle', current: version } : { state: 'unsupported', reason: !isPackaged ? 'dev' : isPortable ? 'portable' : 'missing', current: version };
  const set = patch => { st = { current: version, ...patch }; send(st); return st; };

  if (supported) {
    autoUpdater.autoDownload = true;              // fetch quietly in the background
    autoUpdater.autoInstallOnAppQuit = true;      // if the player just closes the launcher, install then
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.on('checking-for-update', () => { if (st.state !== 'ready') set({ state: 'checking' }); });
    autoUpdater.on('update-available', i => { if (st.state !== 'ready') set({ state: 'downloading', version: i && i.version, percent: 0 }); });
    autoUpdater.on('update-not-available', () => { if (st.state !== 'ready') set({ state: 'none' }); });
    autoUpdater.on('download-progress', p => { if (st.state === 'downloading') set({ state: 'downloading', version: st.version, percent: Math.max(0, Math.min(100, Math.round((p && p.percent) || 0))) }); });
    autoUpdater.on('update-downloaded', i => set({ state: 'ready', version: (i && i.version) || st.version }));
    autoUpdater.on('error', e => { log('update error: ' + (e && e.message)); if (st.state !== 'ready') set({ state: 'error', message: String((e && e.message) || e || 'error').slice(0, 200) }); });
  }

  async function check() {
    if (!supported) return st;
    if (st.state === 'checking' || st.state === 'downloading' || st.state === 'ready') return st;
    set({ state: 'checking' });
    try { await autoUpdater.checkForUpdates(); } catch (e) { if (st.state === 'checking') set({ state: 'error', message: String((e && e.message) || e).slice(0, 200) }); }
    return st;
  }
  function install() {
    if (st.state !== 'ready') return { ok: false, code: 'not_ready' };
    if (!canInstall()) return { ok: false, code: 'game_running' };      // quitting would close the game window
    autoUpdater.quitAndInstall(true, true);                              // silent install, then open the launcher again
    return { ok: true };
  }
  function start() {
    if (!supported) return;
    setTimer(() => { check(); }, FIRST_CHECK_MS);
    setRepeat(() => { check(); }, EVERY_MS);
  }
  return { check, install, start, state: () => st, supported };
}

module.exports = { createUpdater, olderThan, FIRST_CHECK_MS, EVERY_MS };
