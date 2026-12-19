// The launch file check: compares an installed game with the file list saved when it was installed or updated.
// Pure Node (no Electron) so it can be tested on its own.
//
// Speed: the first check reads every file once (a CRC-32) and writes verified.json, which remembers each file's size and
// modified time. Later checks only read files whose size or modified time changed, so a large game is checked in a moment.
// Files the game creates itself (saves, caches) are not in the list and are ignored. A shipped file that the game
// rewrites will show up as changed, which is why the pre-screen offers "Play anyway".
const fs = require('fs'), fsp = fs.promises, path = require('path'), zlib = require('zlib');
const { crcUpdate } = require('./zip');
const { readManifest } = require('./delta');

const MAX_LISTED = 40;                                         // how many file names a report carries
const stampFile = gameDir => path.join(gameDir, 'verified.json');
// zlib.crc32 is much faster when this Node has it (20.15+); otherwise the JavaScript version in zip.js does the same job
const crc32 = typeof zlib.crc32 === 'function' ? (crc, buf) => zlib.crc32(buf, crc) >>> 0 : crcUpdate;

class CheckCancelled extends Error { constructor() { super('Cancelled.'); this.code = 'cancelled'; } }

async function readStamp(gameDir) {
  try { const s = JSON.parse(await fsp.readFile(stampFile(gameDir), 'utf8')); if (s && typeof s.files === 'object' && s.files) return s.files; } catch {}
  return {};
}
async function writeStamp(gameDir, files) {
  const tmp = stampFile(gameDir) + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify({ files })); await fsp.rename(tmp, stampFile(gameDir));
}

async function crcOf(file, signal, onBytes) {
  let crc = 0;
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 1 << 20 })) {
    if (signal && signal.aborted) throw new CheckCancelled();
    crc = crc32(crc, chunk); if (onBytes) onBytes(chunk.length);
  }
  return crc >>> 0;
}

/**
 * Checks <gameDir>/current against <gameDir>/manifest.json.
 * Returns { state, ok, total, checked, trusted, missing[], changed[], badCount, seconds }
 *   state 'ok'       every listed file is there and unchanged
 *   state 'problems' some listed files are missing or different (missing[] and changed[] name up to 40 each)
 *   state 'no_list'  no saved file list (a game installed by an old launcher), so nothing can be checked and ok is true
 * `bad` is the full list of missing and changed paths, which is what a repair needs.
 */
async function verifyInstall({ gameDir, signal, onProgress = () => {} }) {
  const t0 = Date.now(), files = await readManifest(gameDir);
  if (!files) return { state: 'no_list', ok: true, total: 0, checked: 0, trusted: 0, missing: [], changed: [], bad: [], badCount: 0, seconds: 0 };
  const cur = path.join(gameDir, 'current'), stamp = await readStamp(gameDir), names = Object.keys(files);
  const missing = [], changed = [], stale = [], next = {};
  let trusted = 0, statted = 0, crcBytes = 0;

  // 1. one stat per file: missing, wrong size, or unchanged since it was last verified
  for (const rel of names) {
    if (signal && signal.aborted) throw new CheckCancelled();
    const [crc, size] = files[rel]; let st = null;
    try { st = await fsp.stat(path.join(cur, ...rel.split('/'))); } catch {}
    if (!st || !st.isFile()) missing.push(rel);
    else if (st.size !== size) changed.push(rel);
    else {
      const s = stamp[rel];
      if (s && s[0] === size && s[1] === Math.round(st.mtimeMs)) { trusted++; next[rel] = s; }
      else { stale.push({ rel, crc, size, mtime: Math.round(st.mtimeMs) }); crcBytes += size; }
    }
    if (++statted % 200 === 0) onProgress({ phase: 'stat', done: statted, total: names.length });
  }

  // 2. read only the files that are new to the stamp
  let readB = 0;
  for (const f of stale) {
    const got = await crcOf(path.join(cur, ...f.rel.split('/')), signal, n => { readB += n; onProgress({ phase: 'crc', done: readB, total: crcBytes }); }).catch(e => { if (e instanceof CheckCancelled) throw e; return null; });
    if (got === f.crc) next[f.rel] = [f.size, f.mtime]; else changed.push(f.rel);
  }
  if (stale.length || Object.keys(stamp).length !== Object.keys(next).length) await writeStamp(gameDir, next).catch(() => {});

  const bad = [...missing, ...changed], ok = !bad.length;
  return { state: ok ? 'ok' : 'problems', ok, total: names.length, checked: stale.length, trusted, missing: missing.slice(0, MAX_LISTED), changed: changed.slice(0, MAX_LISTED), bad, badCount: bad.length, seconds: (Date.now() - t0) / 1000 };
}

module.exports = { verifyInstall, CheckCancelled, crc32, MAX_LISTED };
