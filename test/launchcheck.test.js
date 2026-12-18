const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { makeZip, sha, fileServer } = require('./helpers');
const I = require('../installer'), D = require('../delta'), L = require('../launchcheck'), { crcUpdate } = require('../zip');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jgl-lc-'));
const zipOf = files => makeZip(Object.entries(files).map(([name, data]) => ({ name, data })));
const BIG = crypto.randomBytes(900_000);

// installs a game for real (so the saved file list is the real one) and gives back its folder
async function installed(files, opts = {}) {
  const z = zipOf(files), root = tmp(), srv = await fileServer({ 'g-1.0.0.zip': z });
  const o = { id: 'g1', title: 'G', version: '1.0.0', entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'g-1.0.0.zip', size: z.length, sha256: sha(z) }], ...opts };
  await I.installGame({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), opts: o, allowInsecure: true });
  const gameDir = path.join(root, 'Games/g1');
  return { root, srv, z, gameDir, cur: path.join(gameDir, 'current'), mk: (v, z2) => ({ ...o, version: v, builds: [{ kind: 'base', name: `g-${v}.zip`, size: z2.length, sha256: sha(z2) }] }) };
}

test('zlib.crc32 (when this Node has it) agrees with the JavaScript CRC that the zip code uses', () => {
  const b = crypto.randomBytes(100_000);
  assert.equal(L.crc32(0, b), crcUpdate(0, b));
  assert.equal(L.crc32(L.crc32(0, b.subarray(0, 40_000)), b.subarray(40_000)), crcUpdate(0, b));       // chunked, as the file reader does it
});
test('a clean install passes, and the second check reads no files at all', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG, 'a/b.txt': 'x' });
  const r1 = await L.verifyInstall({ gameDir: w.gameDir });
  assert.equal(r1.ok, true); assert.equal(r1.state, 'ok'); assert.equal(r1.total, 3); assert.equal(r1.checked, 3);
  assert.ok(fs.existsSync(path.join(w.gameDir, 'verified.json')));
  const r2 = await L.verifyInstall({ gameDir: w.gameDir });
  assert.equal(r2.ok, true); assert.equal(r2.checked, 0); assert.equal(r2.trusted, 3);
  await w.srv.close();
});
test('a missing file is reported', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG });
  fs.rmSync(path.join(w.cur, 'big.bin'));
  const r = await L.verifyInstall({ gameDir: w.gameDir });
  assert.equal(r.ok, false); assert.equal(r.state, 'problems'); assert.deepEqual(r.missing, ['big.bin']); assert.deepEqual(r.changed, []); assert.deepEqual(r.bad, ['big.bin']);
  await w.srv.close();
});
test('a file with a different size is reported as changed', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG });
  fs.appendFileSync(path.join(w.cur, 'index.html'), ' cheat');
  const r = await L.verifyInstall({ gameDir: w.gameDir });
  assert.equal(r.ok, false); assert.deepEqual(r.changed, ['index.html']); await w.srv.close();
});
test('a file edited to the same size is still caught, even after the first check passed', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG });
  assert.equal((await L.verifyInstall({ gameDir: w.gameDir })).ok, true);
  const f = path.join(w.cur, 'index.html'); fs.writeFileSync(f, 'HELLO');           // same size, new modified time
  const r = await L.verifyInstall({ gameDir: w.gameDir });
  assert.equal(r.ok, false); assert.deepEqual(r.changed, ['index.html']); assert.equal(r.checked, 1);       // only that one file was read
  await w.srv.close();
});
test('a file that was only touched (same bytes, new time) passes and is trusted again afterwards', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG });
  await L.verifyInstall({ gameDir: w.gameDir });
  const f = path.join(w.cur, 'index.html'), t = new Date(Date.now() + 5000); fs.utimesSync(f, t, t);
  const r = await L.verifyInstall({ gameDir: w.gameDir }); assert.equal(r.ok, true); assert.equal(r.checked, 1);
  const r2 = await L.verifyInstall({ gameDir: w.gameDir }); assert.equal(r2.checked, 0); await w.srv.close();
});
test('files the game made itself (saves, caches) are ignored', async () => {
  const w = await installed({ 'index.html': 'hello' });
  fs.writeFileSync(path.join(w.cur, 'save.dat'), 'progress'); fs.mkdirSync(path.join(w.cur, 'cache')); fs.writeFileSync(path.join(w.cur, 'cache/x'), '1');
  assert.equal((await L.verifyInstall({ gameDir: w.gameDir })).ok, true); await w.srv.close();
});
test('a problem is not stamped as good, so it is found again next time', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG });
  await L.verifyInstall({ gameDir: w.gameDir });
  fs.writeFileSync(path.join(w.cur, 'index.html'), 'HELLO');
  assert.equal((await L.verifyInstall({ gameDir: w.gameDir })).ok, false);
  assert.equal((await L.verifyInstall({ gameDir: w.gameDir })).ok, false); await w.srv.close();
});
test('a game with no saved file list cannot be checked, and is let through', async () => {
  const w = await installed({ 'index.html': 'hello' }); fs.rmSync(path.join(w.gameDir, 'manifest.json'));
  const r = await L.verifyInstall({ gameDir: w.gameDir }); assert.equal(r.ok, true); assert.equal(r.state, 'no_list'); await w.srv.close();
});
test('a damaged verified.json is ignored, not fatal', async () => {
  const w = await installed({ 'index.html': 'hello' }); fs.writeFileSync(path.join(w.gameDir, 'verified.json'), '{not json');
  assert.equal((await L.verifyInstall({ gameDir: w.gameDir })).ok, true); await w.srv.close();
});
test('progress is reported while files are read, and a cancel stops it', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG }); const seen = [];
  await L.verifyInstall({ gameDir: w.gameDir, onProgress: p => seen.push(p) });
  assert.ok(seen.some(p => p.phase === 'crc' && p.done > 0 && p.total >= BIG.length));
  fs.rmSync(path.join(w.gameDir, 'verified.json'));
  const ac = new AbortController(); ac.abort();
  await assert.rejects(() => L.verifyInstall({ gameDir: w.gameDir, signal: ac.signal }), e => e.code === 'cancelled'); await w.srv.close();
});
test('the report names at most 40 files but counts them all', async () => {
  const files = { 'index.html': 'x' }; for (let i = 0; i < 60; i++) files[`f/${i}.txt`] = 'n' + i;
  const w = await installed(files); for (let i = 0; i < 60; i++) fs.rmSync(path.join(w.cur, `f/${i}.txt`));
  const r = await L.verifyInstall({ gameDir: w.gameDir }); assert.equal(r.missing.length, 40); assert.equal(r.badCount, 60); assert.equal(r.bad.length, 60); await w.srv.close();
});

test('repair: a same-size edited file is fetched again, everything else is kept and little is downloaded', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG, 'keep.txt': 'same' });
  fs.writeFileSync(path.join(w.cur, 'index.html'), 'HELLO');           // same size, so a size-only check would never repair it
  const r = await L.verifyInstall({ gameDir: w.gameDir }); assert.deepEqual(r.bad, ['index.html']);
  w.srv.seen.bytes = 0;
  const rec = await I.installGame({ gamesDir: path.join(w.root, 'Games'), tmpDir: path.join(w.root, '.dl'), opts: { ...w.mk('1.0.0', w.z), repair: r.bad }, allowInsecure: true });
  assert.equal(rec.delta, true); assert.equal(fs.readFileSync(path.join(w.cur, 'index.html'), 'utf8'), 'hello'); assert.ok(fs.readFileSync(path.join(w.cur, 'big.bin')).equals(BIG));
  assert.ok(w.srv.seen.bytes < w.z.length * 0.3, `downloaded ${w.srv.seen.bytes} of ${w.z.length}`);
  assert.equal((await L.verifyInstall({ gameDir: w.gameDir })).ok, true); await w.srv.close();
});
test('repair: a deleted file comes back', async () => {
  const w = await installed({ 'index.html': 'hello', 'big.bin': BIG, 'dir/x.txt': 'x' });
  fs.rmSync(path.join(w.cur, 'dir'), { recursive: true });
  const r = await L.verifyInstall({ gameDir: w.gameDir }); assert.deepEqual(r.bad, ['dir/x.txt']);
  await I.installGame({ gamesDir: path.join(w.root, 'Games'), tmpDir: path.join(w.root, '.dl'), opts: { ...w.mk('1.0.0', w.z), repair: r.bad }, allowInsecure: true });
  assert.equal(fs.readFileSync(path.join(w.cur, 'dir/x.txt'), 'utf8'), 'x'); await w.srv.close();
});
test('repair: when the host cannot do partial downloads it falls back to a full reinstall that still fixes the file', async () => {
  const z = zipOf({ 'index.html': 'hello', 'big.bin': BIG }), root = tmp(), srv = await fileServer({ 'g-1.0.0.zip': z }, { noRange: true });
  const o = { id: 'g1', title: 'G', version: '1.0.0', entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'g-1.0.0.zip', size: z.length, sha256: sha(z) }] };
  const gamesDir = path.join(root, 'Games'), tmpDir = path.join(root, '.dl'); await I.installGame({ gamesDir, tmpDir, opts: o, allowInsecure: true });
  fs.writeFileSync(path.join(gamesDir, 'g1/current/index.html'), 'HELLO');
  const rec = await I.installGame({ gamesDir, tmpDir, opts: { ...o, repair: ['index.html'] }, allowInsecure: true });
  assert.equal(rec.delta, false); assert.equal(fs.readFileSync(path.join(gamesDir, 'g1/current/index.html'), 'utf8'), 'hello'); await srv.close();
});
test('repair lists are checked before anything runs', async () => {
  const w = await installed({ 'index.html': 'hello' });
  for (const bad of [['../x'], ['/abs'], ['C:/x'], [''], [5], 'index.html', ['a//b']]) {
    await assert.rejects(() => I.installGame({ gamesDir: path.join(w.root, 'Games'), tmpDir: path.join(w.root, '.dl'), opts: { ...w.mk('1.0.0', w.z), repair: bad }, allowInsecure: true }), e => e.code === 'bad_repair', JSON.stringify(bad));
  }
  await w.srv.close();
});
