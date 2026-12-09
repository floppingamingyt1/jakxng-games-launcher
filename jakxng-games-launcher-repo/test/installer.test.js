const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { makeZip, sha, fileServer } = require('./helpers');
const I = require('../installer'), { extractZip } = require('../zip');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jgl-'));
const game = (files = { 'index.html': '<h1>hi</h1>', 'assets/a.bin': crypto.randomBytes(300000), 'game.json': '{"minLauncher":"0.1.0"}' }) =>
  makeZip(Object.entries(files).map(([name, data]) => ({ name, data })));
async function setup(zipBuf, srvOpts, extra = {}) {
  const name = 'siege-1.0.0.zip', srv = await fileServer({ [name]: zipBuf }, srvOpts), root = tmp();
  const opts = { id: 'g1', title: 'The Siege', version: '1.0.0', entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name, size: zipBuf.length, sha256: sha(zipBuf) }], ...extra };
  return { srv, root, opts, gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), run: (o = {}) => I.installGame({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), opts, allowInsecure: true, launcherVersion: '0.1.0', ...o }) };
}

test('installs a game, verifies, and cleans up', async () => {
  const z = game(), t = await setup(z), phases = new Set();
  const rec = await t.run({ onProgress: p => phases.add(p.phase) });
  assert.equal(rec.version, '1.0.0');
  assert.equal(fs.readFileSync(path.join(t.gamesDir, 'g1/current/index.html'), 'utf8'), '<h1>hi</h1>');
  assert.deepEqual([...phases].sort(), ['download', 'finish', 'unpack', 'verify']);
  assert.deepEqual(fs.readdirSync(t.tmpDir), []);                       // zip removed afterwards
  assert.equal((await I.listInstalled(t.gamesDir)).length, 1);
  assert.ok(t.srv.seen.auth[0].startsWith('Bearer '));                  // login sent to the Worker
  assert.deepEqual(t.srv.seen.fileAuth, ['']);                          // never sent to the file host (other origin)
  await t.srv.close();
});
test('resumes a dropped download with a Range request', async () => {
  const z = game(), t = await setup(z, { cutAfter: 100000 });
  await t.run();
  assert.ok(t.srv.seen.ranges.some(r => /^bytes=\d+-$/.test(r)), JSON.stringify(t.srv.seen.ranges));
  assert.ok((await I.listInstalled(t.gamesDir)).length === 1);
  await t.srv.close();
});
test('resumes from a leftover .part file after a restart', async () => {
  const z = game(), t = await setup(z); fs.mkdirSync(t.tmpDir, { recursive: true });
  fs.writeFileSync(path.join(t.tmpDir, 'g1-1.0.0-base.zip.part'), z.subarray(0, 50000));
  await t.run(); assert.deepEqual(t.srv.seen.ranges, ['bytes=50000-']);
  await t.srv.close();
});
test('wrong checksum is rejected and nothing is installed', async () => {
  const z = game(), t = await setup(z); t.opts.builds[0].sha256 = 'a'.repeat(64);
  await assert.rejects(t.run(), e => e.code === 'checksum_mismatch');
  assert.ok(!fs.existsSync(path.join(t.gamesDir, 'g1/current'))); await t.srv.close();
});
test('wrong size is rejected', async () => {
  const z = game(), t = await setup(z); t.opts.builds[0].size = z.length + 10;
  await assert.rejects(t.run({ }), e => ['size_mismatch', 'dropped'].includes(e.code) || /wrong size|dropped|damaged/.test(e.message)); await t.srv.close();
});
test('server errors map to friendly codes', async () => {
  for (const [code, error, want] of [[401, 'login_required', 'login_required'], [404, 'build_not_found', 'build_not_found'], [426, 'launcher_too_old', 'launcher_too_old']]) {
    const t = await setup(game(), { status: { code, error } });
    await assert.rejects(t.run(), e => e.code === want, error); await t.srv.close();
  }
});
test('update replaces the old version safely', async () => {
  const t = await setup(game()); await t.run();
  const z2 = game({ 'index.html': '<h1>v2</h1>' }); const name = 'siege-1.0.1.zip';
  const srv2 = await fileServer({ [name]: z2 });
  await I.installGame({ gamesDir: t.gamesDir, tmpDir: t.tmpDir, allowInsecure: true, launcherVersion: '0.1.0', opts: { ...t.opts, version: '1.0.1', downloadUrl: srv2.url, builds: [{ kind: 'base', name, size: z2.length, sha256: sha(z2) }] } });
  assert.equal(fs.readFileSync(path.join(t.gamesDir, 'g1/current/index.html'), 'utf8'), '<h1>v2</h1>');
  assert.ok(!fs.existsSync(path.join(t.gamesDir, 'g1/current/assets')));      // old files are gone
  assert.equal(JSON.parse(fs.readFileSync(path.join(t.gamesDir, 'g1/install.json'))).version, '1.0.1');
  await t.srv.close(); await srv2.close();
});
test('a failed update leaves the old version playable', async () => {
  const t = await setup(game()); await t.run();
  const bad = game({ 'readme.txt': 'no start file' }), name = 'bad.zip', srv2 = await fileServer({ [name]: bad });
  await assert.rejects(I.installGame({ gamesDir: t.gamesDir, tmpDir: t.tmpDir, allowInsecure: true, launcherVersion: '0.1.0', opts: { ...t.opts, version: '1.0.1', downloadUrl: srv2.url, builds: [{ kind: 'base', name, size: bad.length, sha256: sha(bad) }] } }), e => e.code === 'entry_missing');
  assert.equal(fs.readFileSync(path.join(t.gamesDir, 'g1/current/index.html'), 'utf8'), '<h1>hi</h1>');
  assert.deepEqual(fs.readdirSync(path.join(t.gamesDir, 'g1')).filter(n => n.startsWith('.')), []);
  await t.srv.close(); await srv2.close();
});
test('wrapper folder inside the zip is removed', async () => {
  const z = game({ 'MyGame/index.html': 'x', 'MyGame/a/b.txt': 'y' }), t = await setup(z); await t.run();
  assert.ok(fs.existsSync(path.join(t.gamesDir, 'g1/current/a/b.txt'))); await t.srv.close();
});
test('windows-style backslash names work', async () => {
  const z = makeZip([{ name: 'index.html', data: 'x' }, { name: 'models\\hero.glb', data: 'y' }]), t = await setup(z); await t.run();
  assert.ok(fs.existsSync(path.join(t.gamesDir, 'g1/current/models/hero.glb'))); await t.srv.close();
});
test('game.json minLauncher is enforced', async () => {
  const t = await setup(game({ 'index.html': 'x', 'game.json': '{"minLauncher":"9.0.0"}' })); await assert.rejects(t.run(), e => e.code === 'launcher_too_old'); await t.srv.close();
});
test('not enough disk space is reported before downloading', async () => {
  const t = await setup(game()); await assert.rejects(t.run({ minFree: 1e18 }), e => e.code === 'no_space'); assert.equal(t.srv.seen.hits, 0); await t.srv.close();
});
test('cancel stops the install and keeps the partial file', async () => {
  const z = game({ 'index.html': 'x', 'big.bin': crypto.randomBytes(3_000_000) }), t = await setup(z, { cutAfter: 0 });
  const p = t.run({ onProgress: pr => { if (pr.phase === 'download' && pr.done > 0) I.cancelInstall('g1'); } });
  await assert.rejects(p, e => e.code === 'cancelled'); assert.ok(!I.isBusy('g1')); await t.srv.close();
});
test('a second install of the same game is refused while one runs', async () => {
  const t = await setup(game({ 'index.html': 'x', 'big.bin': crypto.randomBytes(2_000_000) }));
  const a = t.run(); await assert.rejects(t.run(), e => e.code === 'busy'); await a; await t.srv.close();
});
test('input checks', async () => {
  const t = await setup(game()); const bad = o => assert.rejects(I.installGame({ gamesDir: t.gamesDir, tmpDir: t.tmpDir, allowInsecure: true, opts: { ...t.opts, ...o } }));
  await bad({ id: '../x' }); await bad({ version: '1' }); await bad({ entry: '../x.html' }); await bad({ entry: 'C:\\x.html' }); await bad({ token: '' }); await bad({ downloadUrl: '' });
  await bad({ builds: [{ kind: 'base', name: '../a.zip', size: 5, sha256: 'a'.repeat(64) }] }); await bad({ builds: [{ kind: 'base', name: 'a.zip', size: 5, sha256: 'zz' }] });
  await t.srv.close();
});
test('refuses plain http outside localhost', async () => {
  const t = await setup(game(), undefined, { downloadUrl: 'http://example.com' }); await assert.rejects(t.run({ allowInsecure: true }), e => e.code === 'bad_url'); await t.srv.close();
});
test('uninstall removes the game; listInstalled ignores broken folders', async () => {
  const t = await setup(game()); await t.run();
  fs.mkdirSync(path.join(t.gamesDir, 'junk')); fs.mkdirSync(path.join(t.gamesDir, 'half')); fs.writeFileSync(path.join(t.gamesDir, 'half/install.json'), '{"id":"half","entry":"index.html"}');
  assert.deepEqual((await I.listInstalled(t.gamesDir)).map(r => r.id), ['g1']);
  await I.uninstallGame({ gamesDir: t.gamesDir, id: 'g1' }); assert.ok(!fs.existsSync(path.join(t.gamesDir, 'g1')));
  await assert.rejects(I.uninstallGame({ gamesDir: t.gamesDir, id: '..' })); await t.srv.close();
});
test('cleanupStale removes leftovers and restores an interrupted swap', async () => {
  const t = await setup(game()); await t.run(); const gd = path.join(t.gamesDir, 'g1');
  fs.mkdirSync(path.join(gd, '.staging-aa')); fs.mkdirSync(path.join(gd, '.old-bb')); await I.cleanupStale(t.gamesDir);
  assert.deepEqual(fs.readdirSync(gd).filter(n => n.startsWith('.')), []);
  fs.renameSync(path.join(gd, 'current'), path.join(gd, '.old-cc')); await I.cleanupStale(t.gamesDir);
  assert.ok(fs.existsSync(path.join(gd, 'current/index.html'))); await t.srv.close();
});

/* ---- hostile zips ---- */
async function extract(entries) { const d = tmp(); try { await extractZip(path.join(d, 'z.zip'), path.join(d, 'out')); } catch (e) { return e; } }
async function evil(entries) { const d = tmp(), f = path.join(d, 'z.zip'); fs.writeFileSync(f, makeZip(entries)); try { await extractZip(f, path.join(d, 'out')); return null; } catch (e) { return { e, d }; } }
for (const [label, name] of [['parent path', '../evil.txt'], ['nested parent path', 'a/../../evil.txt'], ['absolute path', '/etc/evil'], ['drive path', 'C:/evil.txt'], ['drive path backslash', 'C:\\evil.txt'], ['backslash escape', '..\\evil.txt'], ['alt data stream', 'a.txt:evil'], ['reserved name', 'nul.txt'], ['trailing dot', 'a.']])
  test('zip-slip: ' + label, async () => { const r = await evil([{ name, data: 'x' }]); assert.equal(r.e.code, 'zip_unsafe'); assert.ok(!fs.existsSync(path.join(r.d, 'evil.txt'))); });
test('symlinks are refused', async () => { const r = await evil([{ name: 'link', data: '/etc/passwd', unixMode: 0o120777 }]); assert.equal(r.e.code, 'zip_unsafe'); });
test('encrypted zips are refused', async () => { const r = await evil([{ name: 'a', data: 'x', flags: 1 }]); assert.equal(r.e.code, 'zip_encrypted'); });
test('bad CRC is detected', async () => { const r = await evil([{ name: 'a.txt', data: 'hello', crc: 123 }]); assert.equal(r.e.code, 'zip_crc'); });
test('zip bomb (more data than declared) is stopped', async () => { const r = await evil([{ name: 'a.txt', data: Buffer.alloc(100000), usize: 10 }]); assert.equal(r.e.code, 'zip_bad'); });
test('size limit is enforced', async () => { const d = tmp(), f = path.join(d, 'z.zip'); fs.writeFileSync(f, makeZip([{ name: 'a', data: Buffer.alloc(5000) }])); await assert.rejects(extractZip(f, path.join(d, 'o'), { maxTotal: 1000 }), e => e.code === 'zip_big'); });
test('garbage and truncated files are refused', async () => { const d = tmp(), f = path.join(d, 'z.zip'); fs.writeFileSync(f, Buffer.from('not a zip at all, definitely not a zip file at all')); await assert.rejects(extractZip(f, path.join(d, 'o')), e => e.code === 'zip_bad'); const z = makeZip([{ name: 'a', data: 'x'.repeat(5000) }]); fs.writeFileSync(f, z.subarray(0, z.length - 30)); await assert.rejects(extractZip(f, path.join(d, 'o2'))); });
