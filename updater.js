// Self-updating (step 7). Pure logic with the real updater passed in, so it can be tested without Electron.
//   states:  unsupported | idle | checking | downloading | ready | none | error
// The real updater (electron-updater) reads latest.yml from the newest GitHub release of the public launcher repo,
// downloads the new installer in the background, and installs it when the player restarts (or quits) the launcher.
const semver = v => String(v || '0.0.0').replace(/^v/, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
const olderThan = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };

const FIRST_CHECK_MS = 20 * 1000, EVERY_MS = 4 * 60 * 60 * 1000;

/** electron-updater hands over the GitHub release text as HTML, or a list of {version, note}. Turn it into short plain text for the prompt. */
function cleanNotes(rn) {
  let t = Array.isArray(rn) ? rn.map(x => (x && x.note) || '').join('\n\n') : typeof rn === 'string' ? rn : '';
  t = t.replace(/<\s*(script|style)[\s\S]*?<\/\s*\1\s*>/gi, '').replace(/<\s*li[^>]*>/gi, '\n• ').replace(/<\s*(br|\/p|\/div|\/h[1-6]|\/ul|\/ol)[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
  t = t.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t.length > 600 ? t.slice(0, 597).trimEnd() + '...' : t;
}

// A newer release exists on GitHub but its files (latest.yml / the exe) are not uploaded yet: that is not a network problem, the player is still on the newest version they can get.
function notPublishedYet(e) {
  const m = String((e && (e.code || '')) + ' ' + ((e && e.message) || e || ''));
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENETUNREACH|ERR_INTERNET|ERR_NETWORK|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED|net::|socket hang up|getaddrinfo|rate limit|\b403\b/i.test(m)) return false;
  return /ERR_UPDATER_CHANNEL_FILE_NOT_FOUND|ERR_UPDATER_LATEST_VERSION_NOT_FOUND|latest\.yml|Cannot find|No published versions|not found|\b404\b|no .*(asset|installer|exe)/i.test(m);
}
function createUpdater({ autoUpdater, isPackaged, isPortable = false, version, send = () => {}, canInstall = () => true, log = () => {}, setTimer = setTimeout, setRepeat = setInterval }) {
  const supported = !!autoUpdater && !!isPackaged && !isPortable;
  let st = supported ? { state: 'idle', current: version } : { state: 'unsupported', reason: !isPackaged ? 'dev' : isPortable ? 'portable' : 'missing', current: version };
  let notes = '';
  const set = patch => { st = { current: version, ...(notes && (patch.state === 'downloading' || patch.state === 'ready') ? { notes } : {}), ...patch }; send(st); return st; };

  if (supported) {
    autoUpdater.autoDownload = true;              // fetch quietly in the background
    autoUpdater.autoInstallOnAppQuit = true;      // if the player just closes the launcher, install then
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.on('checking-for-update', () => { if (st.state !== 'ready') set({ state: 'checking' }); });
    autoUpdater.on('update-available', i => { if (st.state !== 'ready') notes = cleanNotes(i && i.releaseNotes); if (st.state !== 'ready') set({ state: 'downloading', version: i && i.version, percent: 0 }); });
    autoUpdater.on('update-not-available', () => { if (st.state !== 'ready') set({ state: 'none' }); });
    autoUpdater.on('download-progress', p => { if (st.state === 'downloading') set({ state: 'downloading', version: st.version, percent: Math.max(0, Math.min(100, Math.round((p && p.percent) || 0))) }); });
    autoUpdater.on('update-downloaded', i => { const n = cleanNotes(i && i.releaseNotes); if (n) notes = n; set({ state: 'ready', version: (i && i.version) || st.version }); });
    autoUpdater.on('error', e => { log('update error: ' + (e && e.message)); if (st.state !== 'ready') { if (notPublishedYet(e)) { set({ state: 'none' }); return; } set({ state: 'error', message: String((e && e.message) || e || 'error').slice(0, 200) }); } });
  }

  async function check() {
    if (!supported) return st;
    if (st.state === 'checking' || st.state === 'downloading' || st.state === 'ready') return st;
    set({ state: 'checking' });
    try { await autoUpdater.checkForUpdates(); } catch (e) { if (st.state === 'checking') notPublishedYet(e) ? set({ state: 'none' }) : set({ state: 'error', message: String((e && e.message) || e).slice(0, 200) }); }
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

module.exports = { createUpdater, notPublishedYet, cleanNotes, olderThan, FIRST_CHECK_MS, EVERY_MS };
