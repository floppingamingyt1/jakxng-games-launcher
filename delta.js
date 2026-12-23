// Smaller updates. The new version is still one zip on the file host, but instead of downloading all of it we read its file list
// (a few KB at the end of the zip), compare it with what is installed, and download only the files that changed.
// Unchanged files are linked or copied from the installed copy. Pure Node, so it can be tested on its own.
const fs = require('fs'), fsp = fs.promises, path = require('path');
const { listEntriesFrom, prepareEntries, writeEntry, ZipError, crcUpdate } = require('./zip');

class DeltaUnavailable extends Error { constructor(why, msg) { super(msg || why); this.why = why; } }

const GAP = 128 * 1024;                 // changed files closer than this are fetched in one request
const MAX_SPAN = 256 * 1024 * 1024;     // but one request never grows past this (a single huge file may)
const WORTH_IT = 0.6;                   // if more than 60% of the zip changed, one plain download is faster

const manifestFile = gameDir => path.join(gameDir, 'manifest.json');
async function readManifest(gameDir) {
  try {
    const m = JSON.parse(await fsp.readFile(manifestFile(gameDir), 'utf8'));
    if (m && typeof m.files === 'object' && m.files) return m.files;       // { "assets/a.bin": [crc, size] }
  } catch {}
  return null;
}
async function writeManifest(gameDir, version, files) {
  const tmp = manifestFile(gameDir) + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify({ version, files })); await fsp.rename(tmp, manifestFile(gameDir));
}

/** CRC of every file in the installed folder. Used for games installed before manifests existed. */
async function scanFolder(dir, { signal, onProgress } = {}) {
  const files = {}; let done = 0;
  async function walk(d, prefix) {
    for (const e of await fsp.readdir(d, { withFileTypes: true })) {
      if (signal && signal.aborted) throw new ZipError('cancelled', 'Cancelled.');
      const p = path.join(d, e.name), rel = prefix ? prefix + '/' + e.name : e.name;
      if (e.isDirectory()) { await walk(p, rel); continue; }
      if (!e.isFile()) continue;
      let crc = 0, size = 0;
      for await (const c of require('fs').createReadStream(p)) { crc = crcUpdate(crc, c); size += c.length; }
      files[rel] = [crc, size]; done++; if (onProgress && done % 25 === 0) onProgress(done);
    }
  }
  await walk(dir, ''); return files;
}

/** Drops manifest entries whose file is missing or the wrong size on disk, so they get downloaded again (this also repairs a damaged install). */
async function checkAgainstDisk(dir, files) {
  const ok = {};
  for (const [rel, [crc, size]] of Object.entries(files)) {
    try { const st = await fsp.stat(path.join(dir, ...rel.split('/'))); if (st.isFile() && st.size === size) ok[rel] = [crc, size]; } catch {}
  }
  return ok;
}

/** Works out what to fetch. Throws DeltaUnavailable if a plain full download is the better choice. */
async function planDelta({ client, expectSize, current, gameDir, signal, onProgress = () => {}, force = null }) {
  const info = await client.resolve();
  if (!info.ranged) throw new DeltaUnavailable('no_range', 'The file host does not support partial downloads.');
  if (expectSize && info.size !== expectSize) throw new DeltaUnavailable('size', 'The zip is not the size the admin panel says.');
  let entries, prepared;
  try {
    entries = await listEntriesFrom({ size: info.size, read: (pos, len) => client.buffer(pos, len) });
    prepared = prepareEntries(entries);
  } catch (e) { if (e instanceof ZipError) throw new DeltaUnavailable('zip', e.message); throw e; }

  let local = await readManifest(gameDir);
  if (!local) local = await scanFolder(current, { signal, onProgress: n => onProgress({ phase: 'plan', done: n, total: 0 }) });
  local = await checkAgainstDisk(current, local);
  if (force) for (const r of force) delete local[r];                       // a repair: these files are fetched again even if size and name look right

  const files = prepared.items.filter(i => !i.isDir && i.rel.length), changed = [], same = [], newFiles = {};
  for (const it of files) {
    const rel = it.rel.join('/'), have = local[rel];
    newFiles[rel] = [it.e.crc, it.e.usize];
    (have && have[0] === it.e.crc && have[1] === it.e.usize ? same : changed).push(it);
  }
  const keep = new Set(files.map(i => i.rel.join('/')));
  const removed = Object.keys(local).filter(r => !keep.has(r));

  // each entry owns the bytes from its own header up to the next entry's header (the last one: up to the file list)
  const order = [...entries].sort((a, b) => a.off - b.off), endOf = new Map();
  order.forEach((e, i) => endOf.set(e, (i + 1 < order.length ? order[i + 1].off : entries.cdOff) - 1));
  for (const it of changed) {
    it.start = it.e.off; it.end = endOf.get(it.e);
    if (!(it.end >= it.start + 30 + it.e.csize - 1) || it.end >= info.size) throw new DeltaUnavailable('zip', 'The zip layout is not what was expected.');
  }
  changed.sort((a, b) => a.start - b.start);
  const spans = [];
  for (const it of changed) {
    const s = spans[spans.length - 1];
    if (s && it.start - s.end - 1 <= GAP && it.end - s.start + 1 <= MAX_SPAN) { s.end = Math.max(s.end, it.end); s.items.push(it); }
    else spans.push({ start: it.start, end: it.end, items: [it] });
  }
  const need = spans.reduce((n, s) => n + (s.end - s.start + 1), 0);
  if (need > info.size * WORTH_IT) throw new DeltaUnavailable('too_big', 'Most of the game changed, so one full download is faster.');
  return { size: info.size, items: prepared.items, same, changed, removed, spans, need, newFiles };
}

async function linkOrCopy(src, dest) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  try { await fsp.link(src, dest); }                         // instant and takes no extra space; same drive only
  catch { await fsp.copyFile(src, dest); }
}

/** Builds the new version in `staging`: unchanged files from `current`, changed files from the server. */
async function runDelta({ client, plan, staging, current, spanDir, signal, onProgress = () => {} }) {
  const aborted = () => { if (signal && signal.aborted) throw new ZipError('cancelled', 'Cancelled.'); };
  await fsp.mkdir(staging, { recursive: true }); await fsp.mkdir(spanDir, { recursive: true });
  for (const it of plan.items) if (it.isDir && it.rel.length) await fsp.mkdir(path.join(staging, ...it.rel), { recursive: true });
  for (const it of plan.same) { aborted(); await linkOrCopy(path.join(current, ...it.rel), path.join(staging, ...it.rel)); }

  let got = 0, unpacked = 0; const total = plan.need, unpackTotal = plan.changed.reduce((n, i) => n + i.e.usize, 0);
  for (const span of plan.spans) {
    aborted();
    const file = path.join(spanDir, `span-${span.start}-${span.end}.bin`), before = got;
    await client.toFile(span.start, span.end, file, { onBytes: (n, speed) => { got += n; onProgress({ phase: 'delta', done: Math.min(got, total), total, speed }); } });
    got = before + (span.end - span.start + 1);
    const fh = await fsp.open(file, 'r');
    try {
      for (const it of span.items) {
        aborted();
        const target = path.join(staging, ...it.rel); await fsp.mkdir(path.dirname(target), { recursive: true });
        await writeEntry({ file, fh, localOff: it.e.off - span.start, e: it.e, target, signal, onBytes: n => { unpacked += n; onProgress({ phase: 'unpack', done: unpacked, total: unpackTotal }); } });
      }
    } finally { await fh.close(); }
  }
  return { downloaded: plan.need, saved: Math.max(0, plan.size - plan.need), files: plan.changed.length, kept: plan.same.length, removed: plan.removed.length };
}

module.exports = { planDelta, runDelta, readManifest, writeManifest, scanFolder, DeltaUnavailable, GAP, WORTH_IT };
