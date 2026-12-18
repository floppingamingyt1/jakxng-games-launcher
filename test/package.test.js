// Guards against the classic packaging slip: a file the app needs is not in the build's "files" list, so the installed app crashes on start.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), files = pkg.build.files;

test('every local module the main process loads is packaged', () => {
  const seen = new Set(), todo = ['main.js', 'preload.js', 'gamepreload.js', 'prescreenpreload.js'];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of src.matchAll(/require\(\s*['"]\.\/([\w./-]+)['"]\s*\)/g)) { const n = m[1].endsWith('.js') ? m[1] : m[1] + '.js'; assert.ok(fs.existsSync(path.join(root, n)), `${f} requires ${n}, which does not exist`); todo.push(n); }
  }
  for (const f of seen) assert.ok(files.includes(f), `${f} is loaded by the app but is missing from build.files in package.json`);
});
test('the icons and settings the tray and installer need are present', () => {
  assert.ok(files.includes('assets/icon.png')); assert.equal(pkg.build.win.icon, 'assets/icon.png');
  const png = fs.readFileSync(path.join(root, 'assets/icon.png')); assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.ok(png.readUInt32BE(16) >= 256 && png.readUInt32BE(20) >= 256, 'electron-builder needs an icon of at least 256x256');
});
test('the installer keeps a version-free name so the website download link never changes', () => {
  assert.equal(pkg.build.nsis.artifactName, 'Jakxng-Games-Launcher-Setup.${ext}');
});
test('the page-facing API has no leftovers from the old installer', () => {
  const pre = fs.readFileSync(path.join(root, 'preload.js'), 'utf8'); assert.ok(!/jgl:games:install|jgl:games:cancel|jgl:games:progress/.test(pre));
});

test('the pre-screen page ships with the app and its preload is reachable from main.js', () => {
  assert.ok(files.includes('prescreen.html')); assert.ok(files.includes('prescreenpreload.js'));
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8'); assert.ok(main.includes("'prescreenpreload.js'") && main.includes("'prescreen.html'"));
  assert.ok(fs.existsSync(path.join(root, 'prescreen.html')));
});
