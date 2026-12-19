// Serves an installed game's files. Pure Node so it can be tested. Each game gets its own address
// (jgl://g<hash>/current/...), so games cannot read each other's files, saves or storage.
const fs = require('fs'), fsp = fs.promises, path = require('path'), crypto = require('crypto');

const hostFor = id => 'g' + crypto.createHash('sha1').update(String(id)).digest('hex');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.map': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.ktx2': 'image/ktx2', '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.obj': 'text/plain', '.fbx': 'application/octet-stream',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
};
// makes SharedArrayBuffer and multi-threaded WebAssembly available, while still allowing images/scripts from other sites
const ISOLATION = { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'credentialless' };

let hostMap = new Map();
async function idForHost(gamesDir, host) {
  if (hostMap.has(host)) return hostMap.get(host);
  let dirs = []; try { dirs = await fsp.readdir(gamesDir, { withFileTypes: true }); } catch { return null; }
  hostMap = new Map(dirs.filter(d => d.isDirectory()).map(d => [hostFor(d.name), d.name]));
  return hostMap.get(host) || null;
}
function forgetHosts() { hostMap = new Map(); }

// Returns the file a request may read, or null. Only <game>/current/** is ever reachable.
async function resolveFile(gamesDir, host, pathname) {
  const id = await idForHost(gamesDir, host); if (!id) return null;
  let rel; try { rel = decodeURIComponent(pathname); } catch { return null; }
  const base = path.join(gamesDir, id, 'current'), p = path.normalize(path.join(path.join(gamesDir, id), rel));
  if (!(rel.startsWith('/current/') && p.startsWith(base + path.sep))) return null;
  try { const real = await fsp.realpath(p); if (!real.startsWith((await fsp.realpath(base)) + path.sep)) return null; if ((await fsp.stat(real)).isDirectory()) return null; return real; } catch { return null; }
}

function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h || '').trim()); if (!m || (m[1] === '' && m[2] === '')) return null;
  let a, b;
  if (m[1] === '') { const n = Number(m[2]); if (!n) return 'bad'; a = Math.max(0, size - n); b = size - 1; }
  else { a = Number(m[1]); b = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  return a > b || a >= size ? 'bad' : [a, b];
}

async function respond(file, rangeHeader, method = 'GET') {
  const size = (await fsp.stat(file)).size, type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const base = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache', ...ISOLATION };
  const r = parseRange(rangeHeader, size);
  if (r === 'bad') return { status: 416, headers: { ...base, 'content-range': `bytes */${size}` }, stream: null };
  if (r) { const [a, b] = r; return { status: 206, headers: { ...base, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': String(b - a + 1) }, stream: method === 'HEAD' ? null : fs.createReadStream(file, { start: a, end: b }) }; }
  return { status: 200, headers: { ...base, 'content-length': String(size) }, stream: method === 'HEAD' ? null : fs.createReadStream(file) };
}

module.exports = { hostFor, resolveFile, respond, parseRange, forgetHosts, MIME };
