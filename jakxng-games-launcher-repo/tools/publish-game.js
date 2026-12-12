#!/usr/bin/env node
// Jakxng Games - one-step publish for a launcher game.
//
//   node publish-game.js <game folder> --version 1.0.1 [options]
//
// It (1) zips the folder, (2) works out the size and SHA-256, (3) re-opens the zip to prove it is sound,
// (4) uploads it to a release in your private games repo, and (5) prints one line to paste into the
// admin panel's "Paste from the publish tool" box. No packages needed - just Node 18 or newer.
//
// Options
//   --version 1.0.1        required, three numbers
//   --name siege           zip name start (default: the folder name, made safe). Result: siege-1.0.1.zip
//   --repo owner/name      private games repo. With --token (or env GITHUB_TOKEN) it uploads the zip to a release
//   --tag siege-1.0.1      release tag (default: <name>-<version>); it is created if missing
//   --replace              if a file with the same name is already on the release, replace it
//   --out dir              where to write the zip (default: ./publish-out)
//   --entry index.html     file the launcher starts (default: index.html; must exist in the folder)
//   --notes "text"         "What's new" text for players  (or --notes-file notes.txt)
//   --no-upload            only make the zip and print the line
//   --api url              GitHub API address (default https://api.github.com; used by tests)
//   --summary-file path    also write the result there (the GitHub workflow uses this)
'use strict';
const fs = require('fs'), fsp = fs.promises, path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const https = require('https'), http = require('http');

const MAX32 = 0xffffffff, MAX_FILES = 65534;
const SKIP_NAMES = new Set(['.git', '.gitignore', '.gitattributes', '.ds_store', 'thumbs.db', 'desktop.ini', 'node_modules', '__macosx']);
const STORE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.zip', '.gz', '.7z', '.rar', '.mp3', '.ogg', '.opus', '.aac', '.m4a', '.mp4', '.webm', '.mkv', '.mov', '.woff', '.woff2', '.br', '.glb', '.ktx2', '.basis', '.bin']);
const VERSION_RE = /^\d+\.\d+\.\d+$/;

class PublishError extends Error { constructor(msg) { super(msg); this.name = 'PublishError'; } }

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crcUpdate = (crc, buf) => { let c = crc ^ 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function dosTime(d) {
  const y = Math.max(1980, d.getFullYear());
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

/** Lists everything to zip, in a steady order. Folders first as entries, symlinks skipped (with a warning). */
async function walk(root, warn = () => {}) {
  const out = [];
  async function go(dir, rel) {
    const names = (await fsp.readdir(dir)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (const n of names) {
      if (SKIP_NAMES.has(n.toLowerCase())) continue;
      const abs = path.join(dir, n), r = rel ? rel + '/' + n : n, st = await fsp.lstat(abs);
      if (st.isSymbolicLink()) { warn(`Skipped a shortcut/link: ${r}`); continue; }
      if (st.isDirectory()) { out.push({ rel: r + '/', abs, dir: true, mtime: st.mtime, size: 0 }); await go(abs, r); continue; }
      if (st.isFile()) out.push({ rel: r, abs, dir: false, mtime: st.mtime, size: st.size });
    }
  }
  await go(root, '');
  return out;
}

/** Writes the zip. Streaming (data descriptors), so a big game never has to fit in memory. Returns {size, sha256, files, bytes}. */
async function makeZip(root, outFile, { onProgress, warn } = {}) {
  const entries = await walk(root, warn);
  const files = entries.filter(e => !e.dir);
  if (!files.length) throw new PublishError('That folder has no files in it.');
  if (entries.length > MAX_FILES) throw new PublishError(`Too many files (${entries.length}). The limit is ${MAX_FILES}. Put small files together or split the game.`);
  for (const f of files) {
    if (f.size >= MAX32) throw new PublishError(`${f.rel} is ${(f.size / 1e9).toFixed(1)} GB. Single files must be under 4 GB.`);
    if (Buffer.byteLength(f.rel) > 65000) throw new PublishError(`A file name is too long: ${f.rel.slice(0, 60)}...`);
  }
  await fsp.mkdir(path.dirname(outFile), { recursive: true });
  const ws = fs.createWriteStream(outFile), hash = crypto.createHash('sha256');
  let pos = 0, failed = null;
  ws.on('error', e => { failed = e; });
  const write = buf => new Promise((res, rej) => {
    if (failed) return rej(failed);
    hash.update(buf); pos += buf.length;
    if (pos >= MAX32) return rej(new PublishError('The zip would be over 4 GB. This tool cannot write that size yet - split the game or ask for zip64 support.'));
    if (ws.write(buf)) res(); else ws.once('drain', res);
  });
  const central = []; let done = 0;
  try {
    for (const e of entries) {
      const nameBuf = Buffer.from(e.rel, 'utf8'), { time, date } = dosTime(e.mtime), offset = pos;
      if (e.dir) {
        const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
        h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt16LE(nameBuf.length, 26);
        await write(Buffer.concat([h, nameBuf]));
        central.push({ nameBuf, flags: 0x0800, method: 0, time, date, crc: 0, csize: 0, usize: 0, offset, ext: 0x10 });
        continue;
      }
      const method = STORE_EXT.has(path.extname(e.rel).toLowerCase()) || e.size === 0 ? 0 : 8, flags = 0x0808;
      const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(flags, 6); h.writeUInt16LE(method, 8);
      h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt16LE(nameBuf.length, 26);
      await write(Buffer.concat([h, nameBuf]));
      let crc = 0, usize = 0, csize = 0;
      const src = fs.createReadStream(e.abs, { highWaterMark: 1 << 20 });
      const stream = method === 8 ? src.pipe(zlib.createDeflateRaw({ level: 6 })) : src;
      src.on('data', c => { crc = crcUpdate(crc, c); usize += c.length; });
      src.on('error', er => stream.destroy(er));
      for await (const chunk of stream) { csize += chunk.length; await write(chunk); }
      if (usize !== e.size) throw new PublishError(`${e.rel} changed while it was being zipped. Close anything using the folder and try again.`);
      const dd = Buffer.alloc(16); dd.writeUInt32LE(0x08074b50, 0); dd.writeUInt32LE(crc, 4); dd.writeUInt32LE(csize, 8); dd.writeUInt32LE(usize, 12);
      await write(dd);
      central.push({ nameBuf, flags, method, time, date, crc, csize, usize, offset, ext: 0 });
      done += 1; if (onProgress) onProgress(done, files.length, e.rel);
    }
    const cdStart = pos;
    for (const c of central) {
      const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(c.flags, 8); h.writeUInt16LE(c.method, 10);
      h.writeUInt16LE(c.time, 12); h.writeUInt16LE(c.date, 14); h.writeUInt32LE(c.crc, 16); h.writeUInt32LE(c.csize, 20); h.writeUInt32LE(c.usize, 24);
      h.writeUInt16LE(c.nameBuf.length, 28); h.writeUInt32LE(c.ext, 38); h.writeUInt32LE(c.offset, 42);
      await write(Buffer.concat([h, c.nameBuf]));
    }
    const cdSize = pos - cdStart, end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(cdStart, 16);
    await write(end);
    await new Promise((res, rej) => { ws.end(err => (err ? rej(err) : res())); });
  } catch (e) { ws.destroy(); await fsp.rm(outFile, { force: true }); throw e; }
  return { size: pos, sha256: hash.digest('hex'), files: files.length, bytes: files.reduce((a, f) => a + f.size, 0), names: entries.map(e => e.rel) };
}

/** Opens the finished zip again and checks every file against the folder. Independent of the writer above. */
async function verifyZip(zipFile, root, entriesExpected) {
  const fh = await fsp.open(zipFile, 'r');
  try {
    const { size } = await fh.stat(), tailLen = Math.min(size, 65557), tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    let e = -1; for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new PublishError('Check failed: the zip has no ending.');
    const count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
    const cd = Buffer.alloc(cdSize); await fh.read(cd, 0, cdSize, cdOff);
    let p = 0, seen = 0;
    for (let i = 0; i < count; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) throw new PublishError('Check failed: damaged file list.');
      const method = cd.readUInt16LE(p + 10), crc = cd.readUInt32LE(p + 16), csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32), off = cd.readUInt32LE(p + 42);
      const name = cd.slice(p + 46, p + 46 + nl).toString('utf8'); p += 46 + nl + xl + cl; seen += 1;
      if (name.endsWith('/')) continue;
      const lh = Buffer.alloc(30); await fh.read(lh, 0, 30, off);
      if (lh.readUInt32LE(0) !== 0x04034b50) throw new PublishError(`Check failed: ${name} starts in the wrong place.`);
      const start = off + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28), raw = Buffer.alloc(csize); await fh.read(raw, 0, csize, start);
      const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
      if (data.length !== usize || crcUpdate(0, data) !== crc) throw new PublishError(`Check failed: ${name} does not match its checksum.`);
      const orig = await fsp.readFile(path.join(root, ...name.split('/')));
      if (!orig.equals(data)) throw new PublishError(`Check failed: ${name} is different from the file in the folder.`);
    }
    if (seen !== entriesExpected) throw new PublishError('Check failed: the zip has a different number of items than the folder.');
  } finally { await fh.close(); }
}

// ---- GitHub upload ----
function request(urlStr, { method = 'GET', headers = {}, body, bodyFile, bodySize } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr), lib = u.protocol === 'http:' ? http : https;
    const req = lib.request(u, { method, headers: { 'User-Agent': 'jakxng-publish-tool', ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', reject);
    if (bodyFile) { req.setHeader('Content-Length', bodySize); fs.createReadStream(bodyFile).on('error', reject).pipe(req); }
    else { if (body) { req.setHeader('Content-Length', Buffer.byteLength(body)); req.write(body); } req.end(); }
  });
}
function ghError(r, what) {
  const msg = (r.json && r.json.message) || r.text.slice(0, 160) || 'no details';
  if (r.status === 401) return new PublishError('GitHub did not accept the token (401). Check that it is the right one and has not expired.');
  if (r.status === 403) return new PublishError(`GitHub refused to ${what} (403): ${msg}. The token needs Contents: Read and write on the games repo.`);
  if (r.status === 404) return new PublishError(`GitHub could not find the repo or release while trying to ${what} (404). Check --repo spelling, and that the token can see that private repo.`);
  return new PublishError(`GitHub error while trying to ${what} (${r.status}): ${msg}`);
}
async function uploadToRelease({ api, repo, token, tag, notes, file, name, size, replace, log }) {
  const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const base = `${api.replace(/\/$/, '')}/repos/${repo}`;
  let r = await request(`${base}/releases/tags/${encodeURIComponent(tag)}`, { headers: h }), rel;
  if (r.status === 200) { rel = r.json; log(`Using the existing release ${tag}.`); }
  else if (r.status === 404) {
    const mk = await request(`${base}/releases`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ tag_name: tag, name: tag, body: notes || '', draft: false, prerelease: false }) });
    if (mk.status !== 201) throw ghError(mk, 'create the release'); rel = mk.json; log(`Created the release ${tag}.`);
  } else throw ghError(r, 'look up the release');
  const same = (rel.assets || []).find(a => a.name === name);
  if (same) {
    if (!replace) throw new PublishError(`The release ${tag} already has a file called ${name}. Use a new version or name (players re-download only when the file name changes), or add --replace.`);
    const d = await request(`${base}/releases/assets/${same.id}`, { method: 'DELETE', headers: h });
    if (d.status !== 204) throw ghError(d, 'remove the old file'); log(`Removed the old ${name}.`);
  }
  const upUrl = String(rel.upload_url || '').replace(/\{.*$/, '');
  if (!upUrl) throw new PublishError('GitHub did not give an upload address.');
  log(`Uploading ${name} (${(size / 1048576).toFixed(1)} MB)...`);
  const up = await request(`${upUrl}?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/zip' }, bodyFile: file, bodySize: size });
  if (up.status !== 201) throw ghError(up, 'upload the zip');
  if (up.json && up.json.size !== size) throw new PublishError(`GitHub stored ${up.json.size} bytes but the zip is ${size}. Run it again with --replace.`);
  return { url: up.json && up.json.browser_download_url, release: rel.html_url };
}

// ---- command line ----
function parseArgs(argv) {
  const o = { _: [] }, flags = new Set(['replace', 'no-upload', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const k = a.slice(2); if (flags.has(k)) { o[k] = true; continue; }
    if (i + 1 >= argv.length) throw new PublishError(`--${k} needs a value.`);
    o[k] = argv[++i];
  }
  return o;
}
const safeName = s => String(s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

async function main(argv, { log = console.log, env = process.env } = {}) {
  const o = parseArgs(argv);
  if (o.help || !o._.length) { log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return null; }
  const root = path.resolve(o._[0]);
  let st; try { st = await fsp.stat(root); } catch { throw new PublishError(`Cannot find the folder: ${root}`); }
  if (!st.isDirectory()) throw new PublishError('The game must be a folder, not a file.');
  const version = o.version; if (!version || !VERSION_RE.test(version)) throw new PublishError('Give a version like --version 1.0.1 (three numbers).');
  const name = safeName(o.name || path.basename(root)); if (!name) throw new PublishError('Could not make a file name from the folder. Use --name.');
  const entry = (o.entry || 'index.html').replace(/\\/g, '/').replace(/^\.?\//, '');
  if (entry.split('/').includes('..')) throw new PublishError('--entry must stay inside the folder.');
  try { if (!(await fsp.stat(path.join(root, ...entry.split('/')))).isFile()) throw 0; } catch { throw new PublishError(`The start file ${entry} is not in the folder. Put it there, or use --entry to say which file starts the game.`); }
  let notes = o.notes || ''; if (o['notes-file']) { try { notes = (await fsp.readFile(o['notes-file'], 'utf8')).trim(); } catch { throw new PublishError(`Cannot read the notes file: ${o['notes-file']}`); } }
  if (notes.length > 600) throw new PublishError(`The notes are ${notes.length} characters; the admin panel allows 600.`);
  const token = o.token || env.GITHUB_TOKEN || '', upload = !o['no-upload'] && !!o.repo;
  if (o.repo && !/^[\w.-]+\/[\w.-]+$/.test(o.repo)) throw new PublishError('--repo should look like owner/name.');
  if (!o['no-upload'] && o.repo && !token) throw new PublishError('To upload, give a token with --token or the GITHUB_TOKEN setting. Or add --no-upload to only make the zip.');
  const zipName = `${name}-${version}.zip`, outDir = path.resolve(o.out || 'publish-out'), outFile = path.join(outDir, zipName);
  if (path.resolve(outDir).startsWith(root + path.sep) || path.resolve(outDir) === root) throw new PublishError('--out must be outside the game folder, or the zip would end up inside itself.');
  const warns = [];
  log(`Zipping ${root} ...`);
  let last = 0;
  const z = await makeZip(root, outFile, { warn: w => { warns.push(w); log('Note: ' + w); }, onProgress: (d, t) => { const now = Date.now(); if (now - last > 800 || d === t) { last = now; log(`  ${d}/${t} files`); } } });
  log('Checking the zip...');
  await verifyZip(outFile, root, z.names.length);
  log(`Zip is ready: ${zipName} - ${(z.size / 1048576).toFixed(1)} MB, ${z.files} files.`);
  let uploaded = null;
  if (upload) uploaded = await uploadToRelease({ api: o.api || 'https://api.github.com', repo: o.repo, token, tag: o.tag || `${name}-${version}`, notes, file: outFile, name: zipName, size: z.size, replace: !!o.replace, log });
  const result = { version, name: zipName, size: z.size, sha256: z.sha256, entry, notes };
  const line = 'JGL-PUBLISH ' + JSON.stringify(result);
  log(''); log(upload ? 'Uploaded. Now paste this line into Admin > Launcher builds > Add build > "Paste from the publish tool":' : 'Zip made (not uploaded). Upload it to your private repo release, then paste this line into Admin > Launcher builds > Add build:');
  log(''); log(line); log('');
  if (!upload) log(`File: ${outFile}`);
  if (o['summary-file']) await fsp.writeFile(o['summary-file'], line + '\n');
  return { ...result, line, file: outFile, uploaded, warnings: warns };
}

if (require.main === module) main(process.argv.slice(2)).then(() => process.exit(0), e => { console.error((e instanceof PublishError ? 'Problem: ' : 'Unexpected problem: ') + e.message); process.exit(1); });
module.exports = { main, makeZip, verifyZip, walk, PublishError, parseArgs, safeName };
