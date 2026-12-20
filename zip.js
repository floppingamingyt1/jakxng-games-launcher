// A small, strict zip reader/extractor (no dependencies). Supports stored + deflate, zip64, utf-8 names.
// Built to be safe with zips you didn't make yourself: no path escapes, no links, no bombs, CRC checked.
const fs = require('fs'), fsp = fs.promises, path = require('path'), zlib = require('zlib'), { Transform } = require('stream');

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crcUpdate(crc, buf) { let c = crc ^ 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

class ZipError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }

async function readAt(fh, pos, len) {
  const b = Buffer.alloc(len); let off = 0;
  while (off < len) { const { bytesRead } = await fh.read(b, off, len - off, pos + off); if (!bytesRead) throw new ZipError('zip_truncated', 'The zip file is cut short.'); off += bytesRead; }
  return b;
}
const u64 = (b, o) => { const v = b.readBigUInt64LE(o); if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new ZipError('zip_bad', 'Zip numbers too large.'); return Number(v); };

/** Reads a zip's file list (its central directory) from anything that can read a byte range: a file on disk, or a server. */
async function listEntriesFrom({ size, read }) {
  if (size < 22) throw new ZipError('zip_bad', 'That is not a zip file.');
  const tailLen = Math.min(size, 65557), tail = await read(size - tailLen, tailLen);
  let e = -1; for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new ZipError('zip_bad', 'That is not a zip file.');
  let count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) {
    const locPos = size - tailLen + e - 20;
    if (locPos < 0) throw new ZipError('zip_bad', 'Bad zip64 data.');
    const loc = await read(locPos, 20);
    if (loc.readUInt32LE(0) !== 0x07064b50) throw new ZipError('zip_bad', 'Bad zip64 data.');
    const rec = await read(u64(loc, 8), 56);
    if (rec.readUInt32LE(0) !== 0x06064b50) throw new ZipError('zip_bad', 'Bad zip64 data.');
    count = u64(rec, 32); cdSize = u64(rec, 40); cdOff = u64(rec, 48);
  }
  if (cdSize > 256 * 1024 * 1024 || cdOff + cdSize > size) throw new ZipError('zip_bad', 'The zip file index is damaged.');
  const cd = await read(cdOff, cdSize), out = []; let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new ZipError('zip_bad', 'The zip file index is damaged.');
    const madeBy = cd.readUInt16LE(p + 4), flags = cd.readUInt16LE(p + 8), method = cd.readUInt16LE(p + 10), crc = cd.readUInt32LE(p + 16);
    let csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
    const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), extAttr = cd.readUInt32LE(p + 38);
    let off = cd.readUInt32LE(p + 42);
    if (p + 46 + nl + xl + cl > cd.length) throw new ZipError('zip_bad', 'The zip file index is damaged.');
    const name = cd.toString('utf8', p + 46, p + 46 + nl);
    let x = p + 46 + nl; const xe = x + xl;
    while (x + 4 <= xe) {
      const id = cd.readUInt16LE(x), sz = cd.readUInt16LE(x + 2);
      if (id === 1) { let q = x + 4; if (usize === 0xffffffff) { usize = u64(cd, q); q += 8; } if (csize === 0xffffffff) { csize = u64(cd, q); q += 8; } if (off === 0xffffffff) off = u64(cd, q); }
      x += 4 + sz;
    }
    const unixMode = (madeBy >> 8) === 3 ? (extAttr >>> 16) : 0;
    out.push({ name, flags, method, crc, csize, usize, off, unixMode });
    p += 46 + nl + xl + cl;
  }
  out.cdOff = cdOff;      // where the file list starts = where the last file's bytes end
  return out;
}
async function listEntries(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const size = (await fh.stat()).size;
    return await listEntriesFrom({ size, read: (pos, len) => readAt(fh, pos, len) });
  } finally { await fh.close(); }
}

const BAD_NAME = /[<>:"|?*\x00-\x1f]/, RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
function cleanName(raw) {
  const n = String(raw).replace(/\\/g, '/');
  if (!n || n.startsWith('/') || /^[A-Za-z]:/.test(n)) throw new ZipError('zip_unsafe', `Unsafe file name in the zip: ${raw}`);
  const parts = n.split('/').filter((s, i, a) => s !== '' || i === a.length - 1);
  const segs = parts.filter(s => s !== '');
  for (const s of segs) {
    if (s === '.' || s === '..' || BAD_NAME.test(s) || RESERVED.test(s) || /[. ]$/.test(s)) throw new ZipError('zip_unsafe', `Unsafe file name in the zip: ${raw}`);
  }
  return { segs, isDir: n.endsWith('/') };
}

// If everything sits inside one wrapper folder (a zipped folder), return its name so it can be removed.
function wrapperDir(items) {
  const files = items.filter(i => !i.isDir); if (!files.length) return null;
  if (files.some(i => i.segs.length < 2)) return null;
  const first = files[0].segs[0];
  return files.every(i => i.segs[0] === first) && items.every(i => i.segs[0] === first) ? first : null;
}

/** Checks every entry is safe and supported, and maps names to clean paths. Returns { items, strip, total }. */
function prepareEntries(entries, { maxTotal = 40 * 1024 ** 3, maxFiles = 200000, stripWrapper = true } = {}) {
  if (entries.length > maxFiles) throw new ZipError('zip_bad', 'The zip has too many files.');
  const items = entries.map(e => ({ e, ...cleanName(e.name) }));
  const strip = stripWrapper ? wrapperDir(items) : null;
  let total = 0;
  for (const { e, isDir } of items) {
    if (e.flags & 1) throw new ZipError('zip_encrypted', 'The zip is password protected.');
    if (!isDir && e.method !== 0 && e.method !== 8) throw new ZipError('zip_method', 'The zip uses an unsupported compression.');
    const t = e.unixMode & 0o170000; if (t === 0o120000) throw new ZipError('zip_unsafe', 'The zip contains a link, which is not allowed.');
    if (!isDir && e.usize > maxTotal) throw new ZipError('zip_big', 'The zip is too large.');
    total += e.usize; if (total > maxTotal) throw new ZipError('zip_big', 'The zip unpacks to too much data.');
  }
  for (const it of items) { it.rel = strip ? it.segs.slice(1) : it.segs; }
  return { items, strip, total };
}

/** Writes one entry to `target`, checking its size and CRC. `localOff` is where its local header sits inside `file`. */
function writeEntry({ file, fh, localOff, e, target, signal, onBytes }) {
  return (async () => {
    const lh = await readAt(fh, localOff, 30);
    if (lh.readUInt32LE(0) !== 0x04034b50) throw new ZipError('zip_bad', 'The zip file is damaged.');
    const start = localOff + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
    await new Promise((resolve, reject) => {
      let written = 0, crc = 0, finished = false;
      const out = fs.createWriteStream(target);
      const check = new Transform({
        transform(chunk, _enc, cb) {
          written += chunk.length;
          if (written > e.usize) return cb(new ZipError('zip_bad', 'A file in the zip is larger than it says (possible zip bomb).'));
          crc = crcUpdate(crc, chunk); if (onBytes) onBytes(chunk.length); cb(null, chunk);
        },
        flush(cb) { if (written !== e.usize) return cb(new ZipError('zip_bad', 'A file in the zip is incomplete.')); if (crc !== e.crc) return cb(new ZipError('zip_crc', `A file in the zip is damaged: ${e.name}`)); cb(); }
      });
      const fail = err => { if (finished) return; finished = true; src.destroy(); out.destroy(); reject(err); };
      const src = e.csize === 0 ? require('stream').Readable.from([]) : fs.createReadStream(file, { start, end: start + e.csize - 1 });
      src.on('error', fail); check.on('error', fail); out.on('error', fail);
      out.on('finish', () => { if (!finished) { finished = true; resolve(); } });
      if (signal) signal.addEventListener('abort', () => fail(new ZipError('cancelled', 'Cancelled.')), { once: true });
      let s = src;
      if (e.method === 8) { const inf = zlib.createInflateRaw(); inf.on('error', fail); s = src.pipe(inf); }
      s.pipe(check).pipe(out);
    });
  })();
}

async function extractZip(file, dest, { signal, onProgress, onFile, maxTotal, maxFiles, stripWrapper } = {}) {
  const entries = await listEntries(file);
  const { items, strip, total } = prepareEntries(entries, { maxTotal, maxFiles, stripWrapper });
  await fsp.mkdir(dest, { recursive: true });
  const root = path.resolve(dest); let done = 0; const manifest = {};
  const fh = await fsp.open(file, 'r');
  try {
    for (const it of items) {
      if (signal && signal.aborted) throw new ZipError('cancelled', 'Cancelled.');
      let segs = it.segs; if (strip) segs = segs.slice(1);
      if (!segs.length) continue;
      const target = path.resolve(root, ...segs);
      if (target !== root && !target.startsWith(root + path.sep)) throw new ZipError('zip_unsafe', `Unsafe file name in the zip: ${it.e.name}`);
      if (it.isDir) { await fsp.mkdir(target, { recursive: true }); continue; }
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await writeEntry({ file, fh, localOff: it.e.off, e: it.e, target, signal, onBytes: n => { done += n; if (onProgress) onProgress(done, total); } });
      manifest[segs.join('/')] = [it.e.crc, it.e.usize];
      if (onFile) onFile(Object.keys(manifest).length);
    }
  } finally { await fh.close(); }
  return { files: items.filter(i => !i.isDir).length, bytes: done, strippedWrapper: strip, manifest };
}

module.exports = { listEntries, listEntriesFrom, prepareEntries, writeEntry, extractZip, ZipError, cleanName, crcUpdate, readAt };
