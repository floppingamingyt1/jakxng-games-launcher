// Extra folders games can be installed in (besides the default one). Kept in one small file next to the launcher's data.
const fs = require('fs'), path = require('path');
function load(file) {
  try { const a = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(a) ? a.filter(x => typeof x === 'string' && path.isAbsolute(x)) : []; } catch { return []; }
}
function add(file, dir) {
  const l = load(file);
  if (!l.includes(dir)) { l.push(dir); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(l)); fs.renameSync(file + '.tmp', file); }
  return l;
}
const roots = (file, def) => [def, ...load(file).filter(d => d !== def)];
async function freeBytes(dir) { try { const s = await fs.promises.statfs(dir); return Number(s.bavail) * Number(s.bsize); } catch { return null; } }
module.exports = { load, add, roots, freeBytes };
