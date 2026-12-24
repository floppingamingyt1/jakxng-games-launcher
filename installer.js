// Installs, updates and removes launcher games. Pure Node (no Electron) so it can be tested on its own.
//   <Games>/<id>/current/...   the game's files        <Games>/<id>/install.json   what is installed
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto');
const { downloadFile, createRangeClient, DlError } = require('./download');
const { extractZip, ZipError } = require('./zip');
const delta = require('./delta');

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/, VER_RE = /^\d+\.\d+\.\d+$/, SHA_RE = /^[0-9a-fA-F]{64}$/;
const GB = 1024 ** 3;
const semver = v => String(v || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
const olderThan = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); return false; };

class InstallError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
const busy = new Map(); // id -> AbortController

function check(o) {
  if (!o || !ID_RE.test(o.id || '')) throw new InstallError('bad_game', 'Bad game id.');
  if (!VER_RE.test(o.version || '')) throw new InstallError('bad_version', 'Bad version.');
  const entry = String(o.entry || 'index.html').replace(/\\/g, '/');
  if (!entry || entry.startsWith('/') || /^[A-Za-z]:/.test(entry) || entry.split('/').some(s => s === '..' || s === '' || s === '.')) throw new InstallError('bad_entry', 'Bad start file.');
  if (!Array.isArray(o.builds) || !o.builds.length || o.builds[0].kind !== 'base') throw new InstallError('bad_build', 'Missing base zip.');
  for (const b of o.builds) {
    if (!['base', 'update'].includes(b.kind) || !SHA_RE.test(b.sha256 || '') || !Number.isInteger(b.size) || b.size <= 0 || b.size > 10 * GB) throw new InstallError('bad_build', 'Bad build details.');
    if (!/^[A-Za-z0-9._ -]{1,200}$/.test(b.name || '')) throw new InstallError('bad_build', 'Bad file name.');
  }
  if (o.repair != null) {                                                    // a repair names the files to fetch again
    if (!Array.isArray(o.repair) || o.repair.length > 5000 || o.repair.some(r => typeof r !== 'string' || !r || r.length > 400 || r.startsWith('/') || /^[A-Za-z]:/.test(r) || r.split('/').some(p => p === '..' || p === '' || p === '.'))) throw new InstallError('bad_repair', 'Bad repair list.');
  }
  if (!o.downloadUrl) throw new InstallError('not_configured', 'The download service is not set up yet.');
  if (!(typeof o.token === 'function' ? o.token() : o.token)) throw new InstallError('login_required', 'Log in to install games.');
  return entry;
}

async function freeBytes(dir) { try { const s = await fsp.statfs(dir); return Number(s.bavail) * Number(s.bsize); } catch { return null; } }
const exists = async p => { try { await fsp.access(p); return true; } catch { return false; } };
async function dirSize(d) { let n = 0; for (const e of await fsp.readdir(d, { withFileTypes: true })) { const p = path.join(d, e.name); n += e.isDirectory() ? await dirSize(p) : (await fsp.stat(p)).size; } return n; }
async function rmrf(p) { await fsp.rm(p, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }); }

const token = o => (typeof o.token === 'function' ? o.token() : o.token);
const urlFor = (o, kind) => `${o.downloadUrl.replace(/\/+$/, '')}/download?game=${encodeURIComponent(o.id)}&version=${encodeURIComponent(o.version)}&file=${kind}`;
const headersFor = (o, launcherVersion) => () => ({ authorization: 'Bearer ' + token(o), 'x-launcher-version': launcherVersion });
// Reasons a smaller update can quietly give way to a normal full download.
const DELTA_FALLBACK = new Set(['dropped', 'timeout', 'no_range', 'bad_redirect', 'zip_crc', 'zip_bad', 'zip_truncated']);

/** Removes everything a game left in the downloads folder (used when a download is cancelled for good). */
async function clearDownloads(tmpDir, id) {
  const re = new RegExp('^' + id.replace(/[^A-Za-z0-9_]/g, c => '\\' + c) + '-\\d+\\.\\d+\\.\\d+-(base|update)\\.zip(\\.part)?$|^' + id.replace(/[^A-Za-z0-9_]/g, c => '\\' + c) + '-\\d+\\.\\d+\\.\\d+-delta$');
  let names = []; try { names = await fsp.readdir(tmpDir); } catch { return; }
  for (const n of names) if (re.test(n)) await rmrf(path.join(tmpDir, n)).catch(() => {});
}

async function installGame({ gamesDir, tmpDir, opts, launcherVersion = '0.0.0', onProgress = () => {}, allowInsecure = false, minFree = 200 * 1024 * 1024, download = downloadFile, signal: outer, noDelta = false }) {
  const entry = check(opts), id = opts.id;
  if (busy.has(id)) throw new InstallError('busy', 'This game is already being installed.');
  const ac = new AbortController(); busy.set(id, ac);
  if (outer) { if (outer.aborted) ac.abort(); else outer.addEventListener('abort', () => ac.abort(), { once: true }); }
  const gameDir = path.join(gamesDir, id), rnd = crypto.randomBytes(4).toString('hex');
  const staging = path.join(gameDir, '.staging-' + rnd), cur = path.join(gameDir, 'current');
  const total = opts.builds.reduce((n, b) => n + b.size, 0), hdrs = headersFor(opts, launcherVersion);
  const spanDir = path.join(tmpDir, `${id}-${opts.version}-delta`);
  try {
    await fsp.mkdir(gameDir, { recursive: true }); await fsp.mkdir(tmpDir, { recursive: true });
    let installed = null; try { installed = JSON.parse(await fsp.readFile(path.join(gameDir, 'install.json'), 'utf8')); } catch {}
    const hadOld = await exists(cur);
    let manifest = null, stats = { downloaded: total, saved: 0, delta: false };

    /* 1. a smaller update: only when a game is already installed at an older version and the update is one zip */
    if (!noDelta && hadOld && installed && (olderThan(installed.version, opts.version) || (opts.repair && opts.repair.length)) && opts.builds.length === 1) {
      try {
        onProgress({ id, phase: 'plan', done: 0, total: 0 });
        const client = createRangeClient({ url: urlFor(opts, 'base'), headers: hdrs, allowInsecure, signal: ac.signal });
        const plan = await delta.planDelta({ client, expectSize: opts.builds[0].size, current: cur, gameDir, signal: ac.signal, onProgress: p => onProgress({ id, ...p }), force: opts.repair && opts.repair.length ? new Set(opts.repair) : null });
        const free = await freeBytes(gameDir), need = plan.need * 2 + minFree;
        if (free !== null && free < need) throw new InstallError('no_space', `Not enough free space. You need about ${Math.ceil(need / 1048576)} MB free.`);
        const r = await delta.runDelta({ client, plan, staging, current: cur, spanDir, signal: ac.signal, onProgress: p => onProgress({ id, ...p }) });
        manifest = plan.newFiles; stats = { downloaded: r.downloaded, saved: r.saved, delta: true };
      } catch (e) {
        await rmrf(staging).catch(() => {});
        const fall = e instanceof delta.DeltaUnavailable || (e instanceof ZipError && e.code !== 'cancelled' && e.code !== 'zip_unsafe') || (e instanceof DlError && DELTA_FALLBACK.has(e.code));
        if (!fall) throw e;
        if (ac.signal.aborted) throw e;
        await rmrf(spanDir).catch(() => {});
      }
    }

    /* 2. a full download (first install, big change, or the smaller update was not possible) */
    if (!manifest) {
      let have = 0; for (const b of opts.builds) { const z = path.join(tmpDir, `${id}-${opts.version}-${b.kind}.zip`); try { have += Math.min(b.size, (await fsp.stat(z + '.part')).size); } catch {} }
      const free = await freeBytes(gameDir), need = (total - have) + total * 1.5 + minFree;
      if (free !== null && free < need) throw new InstallError('no_space', `Not enough free space. You need about ${Math.ceil(need / 1048576)} MB free.`);
      const zips = []; let offset = 0;
      for (const b of opts.builds) {
        const dest = path.join(tmpDir, `${id}-${opts.version}-${b.kind}.zip`), base = offset;
        if (!(await exists(dest))) {
          await download({ url: urlFor(opts, b.kind), headers: hdrs, dest, size: b.size, sha256: b.sha256, signal: ac.signal, allowInsecure,
            onProgress: p => onProgress({ id, ...p, done: p.phase === 'download' ? base + p.done : p.done, total: p.phase === 'download' ? total : p.total, part: b.kind }) });
        }
        offset += b.size; zips.push(dest);
      }
      manifest = {};
      for (const z of zips) {
        onProgress({ id, phase: 'unpack', done: 0, total: 1 });
        const r = await extractZip(z, staging, { signal: ac.signal, onProgress: (d, t) => onProgress({ id, phase: 'unpack', done: d, total: t }), onFile: n => onProgress({ id, phase: 'unpack', files: n }) });
        Object.assign(manifest, r.manifest);
      }
      for (const z of zips) await fsp.rm(z, { force: true });
    }

    if (!(await exists(path.join(staging, ...entry.split('/'))))) throw new InstallError('entry_missing', `The game's start file (${entry}) is not in the zip.`);
    // optional game.json inside the zip
    try {
      const gj = JSON.parse(await fsp.readFile(path.join(staging, 'game.json'), 'utf8'));
      if (gj && gj.minLauncher && olderThan(launcherVersion, String(gj.minLauncher))) throw new InstallError('launcher_too_old', 'This game needs a newer launcher. Update the launcher first.');
    } catch (e) { if (e instanceof InstallError) throw e; }

    onProgress({ id, phase: 'finish', done: 1, total: 1 });
    const old = path.join(gameDir, '.old-' + rnd);
    if (hadOld) await fsp.rename(cur, old);
    try { await fsp.rename(staging, cur); } catch (e) { if (hadOld) await fsp.rename(old, cur).catch(() => {}); throw e; }
    const rec = { id, title: String(opts.title || ''), version: opts.version, entry, installedAt: Date.now(), bytes: await dirSize(cur) };
    await delta.writeManifest(gameDir, opts.version, manifest).catch(() => {});      // a missing manifest only means the next update scans the folder
    const tmpJson = path.join(gameDir, 'install.json.tmp'); await fsp.writeFile(tmpJson, JSON.stringify(rec)); await fsp.rename(tmpJson, path.join(gameDir, 'install.json'));
    if (hadOld) rmrf(old).catch(() => {});
    await rmrf(spanDir).catch(() => {});
    return { ...rec, ...stats };
  } catch (e) {
    await rmrf(staging).catch(() => {});
    if (e && e.code === 'ENOSPC') throw new InstallError('no_space', 'The disk is full. Free some space and try again.');
    if (e instanceof ZipError) { if (e.code === 'cancelled') throw new InstallError('cancelled', 'Cancelled.'); for (const z of opts.builds) await fsp.rm(path.join(tmpDir, `${id}-${opts.version}-${z.kind}.zip`), { force: true }).catch(() => {}); throw new InstallError(e.code, e.message); }
    if (e instanceof DlError && e.code === 'cancelled') throw new InstallError('cancelled', 'Cancelled.');
    if (e instanceof DlError) throw new InstallError(e.code, e.message);
    throw e;
  } finally { busy.delete(id); }
}

function cancelInstall(id) { const ac = busy.get(id); if (ac) ac.abort(); return !!ac; }
const isBusy = id => busy.has(id);

async function uninstallGame({ gamesDir, id }) {
  if (!ID_RE.test(id || '')) throw new InstallError('bad_game', 'Bad game id.');
  if (busy.has(id)) throw new InstallError('busy', 'This game is being installed.');
  const dir = path.resolve(gamesDir, id); if (!dir.startsWith(path.resolve(gamesDir) + path.sep)) throw new InstallError('bad_game', 'Bad game id.');
  try { await rmrf(dir); } catch (e) { throw new InstallError('in_use', 'Could not remove the game. Close it and try again.'); }
}

async function listInstalled(gamesDir) {
  const out = [];
  let dirs = []; try { dirs = await fsp.readdir(gamesDir, { withFileTypes: true }); } catch { return out; }
  for (const d of dirs) {
    if (!d.isDirectory() || !ID_RE.test(d.name)) continue;
    try {
      const rec = JSON.parse(await fsp.readFile(path.join(gamesDir, d.name, 'install.json'), 'utf8'));
      if (rec.id !== d.name || !(await exists(path.join(gamesDir, d.name, 'current', ...String(rec.entry).split('/'))))) continue;
      out.push(rec);
    } catch {}
  }
  return out;
}

// After a crash or power cut: remove half-unpacked folders and old partial swaps.
async function cleanupStale(gamesDir) {
  let dirs = []; try { dirs = await fsp.readdir(gamesDir, { withFileTypes: true }); } catch { return; }
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const gd = path.join(gamesDir, d.name);
    let inner = []; try { inner = await fsp.readdir(gd); } catch { continue; }
    const hasCur = inner.includes('current');
    for (const n of inner) {
      if (n.startsWith('.staging-')) await rmrf(path.join(gd, n)).catch(() => {});
      if (n.startsWith('.old-')) { if (hasCur) await rmrf(path.join(gd, n)).catch(() => {}); else await fsp.rename(path.join(gd, n), path.join(gd, 'current')).catch(() => {}); }
    }
  }
}

module.exports = { installGame, cancelInstall, isBusy, uninstallGame, listInstalled, cleanupStale, clearDownloads, validate: check, InstallError, olderThan };
