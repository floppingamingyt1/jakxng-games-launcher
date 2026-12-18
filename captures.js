// The Captures folder: Documents/Jakxng Games Launcher/Captures/<game>/<game> - <date>.png
// Pure Node (no Electron) so it can be tested. Names are checked so nothing can reach outside the folder.
const fs = require('fs'), fsp = fs.promises, path = require('path');
const KINDS = { '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.webp': 'image', '.webm': 'video', '.mp4': 'video' };
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function safeName(s, fallback = 'Game') {
  let n = String(s == null ? '' : s).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 60).trim();
  if (!n || RESERVED.test(n)) n = fallback;
  return n;
}
const p2 = n => String(n).padStart(2, '0');
const stamp = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}.${p2(d.getMinutes())}.${p2(d.getSeconds())}`;

function checkPart(name) {          // one folder or file name from outside: no slashes, no dots tricks
  if (typeof name !== 'string' || !name || name.length > 200 || /[\\/\x00]/.test(name) || name === '.' || name === '..' || /^\.+$/.test(name)) return null;
  return name;
}
function resolve(root, game, file) {
  const g = checkPart(game), f = checkPart(file); if (!g || !f) return null;
  if (!KINDS[path.extname(f).toLowerCase()]) return null;
  const p = path.join(root, g, f), r = path.resolve(root);
  return path.resolve(p).startsWith(r + path.sep) ? p : null;
}

async function save(root, game, buf, { date = new Date(), ext = '.png' } = {}) {
  const g = safeName(game), dir = path.join(root, g);
  if (!KINDS[ext]) throw new Error('Unsupported capture type');
  await fsp.mkdir(dir, { recursive: true });
  const base = `${g} - ${stamp(date)}`;
  for (let i = 1; i < 1000; i++) {
    const file = i === 1 ? base + ext : `${base} (${i})${ext}`;
    try { await fsp.writeFile(path.join(dir, file), buf, { flag: 'wx' }); return { game: g, file, kind: KINDS[ext], time: date.getTime(), size: buf.length, path: path.join(dir, file) }; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('Could not pick a file name');
}

async function list(root, limit = 600) {
  const out = []; let games = [];
  try { games = await fsp.readdir(root, { withFileTypes: true }); } catch { return out; }
  for (const g of games) {
    if (!g.isDirectory() || !checkPart(g.name)) continue;
    let files = []; try { files = await fsp.readdir(path.join(root, g.name), { withFileTypes: true }); } catch { continue; }
    for (const f of files) {
      const kind = KINDS[path.extname(f.name).toLowerCase()];
      if (!f.isFile() || !kind) continue;
      try { const st = await fsp.stat(path.join(root, g.name, f.name)); out.push({ game: g.name, file: f.name, kind, time: st.mtimeMs, size: st.size, url: `jgl://captures/${encodeURIComponent(g.name)}/${encodeURIComponent(f.name)}` }); } catch {}
    }
  }
  out.sort((a, b) => b.time - a.time);
  return out.slice(0, limit);
}

async function remove(root, game, file) {
  const p = resolve(root, game, file); if (!p) return false;
  try { await fsp.rm(p, { force: false }); } catch { return false; }
  try { await fsp.rmdir(path.dirname(p)); } catch {}          // tidy up an empty game folder (does nothing if it still has files)
  return true;
}
module.exports = { safeName, stamp, resolve, save, list, remove, KINDS };
