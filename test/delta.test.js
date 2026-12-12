const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { makeZip, sha, fileServer } = require('./helpers');
const I = require('../installer'), D = require('../delta');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jgl-d-'));
const rnd = n => crypto.randomBytes(n);       // random bytes do not compress, so zip sizes are predictable
const zipOf = files => makeZip(Object.entries(files).map(([name, data]) => ({ name, data })));
const read = (root, rel) => fs.readFileSync(path.join(root, 'Games/g1/current', rel));

// v1 and v2 of a game sit on one fake file host; install v1, then update to v2.
async function world(v1, v2, srvOpts, opt = {}) {
  const z1 = zipOf(v1), z2 = zipOf(v2), root = tmp();
  const srv = await fileServer({ 'siege-1.0.0.zip': z1, 'siege-1.0.1.zip': z2 }, srvOpts);
  const mk = (version, z, extra = {}) => ({ id: 'g1', title: 'The Siege', version, entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: `siege-${version}.zip`, size: z.length, sha256: sha(z) }], ...extra });
  const run = (version, z, o = {}) => I.installGame({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), opts: mk(version, z, o.opts), allowInsecure: true, ...o.install });
  await run('1.0.0', z1, opt.first);
  srv.seen.bytes = 0; srv.seen.ranges.length = 0; srv.seen.resolves = 0;
  return { root, srv, z1, z2, run, update: (o = {}) => run('1.0.1', z2, o), gameDir: path.join(root, 'Games/g1') };
}
const BIG = rnd(1_500_000);

test('an update downloads only what changed, and keeps the rest', async () => {
  const w = await world({ 'index.html': 'v1', 'big.bin': BIG, 'small.txt': 'same' }, { 'index.html': 'v2 changed', 'big.bin': BIG, 'small.txt': 'same' });
  const phases = new Set(), rec = await w.update({ install: { onProgress: p => phases.add(p.phase) } });
  assert.equal(rec.delta, true); assert.equal(rec.version, '1.0.1');
  assert.equal(read(w.root, 'index.html').toString(), 'v2 changed'); assert.ok(read(w.root, 'big.bin').equals(BIG)); assert.equal(read(w.root, 'small.txt').toString(), 'same');
  assert.ok(w.srv.seen.bytes < w.z2.length * 0.25, `downloaded ${w.srv.seen.bytes} of ${w.z2.length}`);
  assert.ok(rec.saved > 1_000_000); assert.ok(phases.has('plan') && phases.has('delta') && phases.has('unpack'));
  const rec2 = JSON.parse(fs.readFileSync(path.join(w.gameDir, 'install.json'), 'utf8')); assert.equal(rec2.version, '1.0.1');
  assert.deepEqual(fs.readdirSync(w.gameDir).sort(), ['current', 'install.json', 'manifest.json']);     // no staging or old folders left
  assert.equal(JSON.parse(fs.readFileSync(path.join(w.gameDir, 'manifest.json'), 'utf8')).version, '1.0.1');
  assert.ok(!fs.existsSync(path.join(w.root, '.dl', 'g1-1.0.1-delta'))); await w.srv.close();
});
test('the login goes to the Worker once; file ranges go straight to the host without it', async () => {
  const w = await world({ 'index.html': 'v1', 'big.bin': BIG }, { 'index.html': 'v2', 'big.bin': BIG });
  await w.update(); assert.equal(w.srv.seen.resolves, 1); assert.deepEqual([...new Set(w.srv.seen.fileAuth)], ['']);
  assert.ok(w.srv.seen.ranges.length >= 3);       // end of the zip, the file list, then the changed part
  await w.srv.close();
});
test('added, removed and nested files are handled', async () => {
  const w = await world({ 'index.html': 'v1', 'old/gone.txt': 'bye', 'keep/a.txt': 'a', 'big.bin': BIG }, { 'index.html': 'v1', 'new/deep/x.txt': 'hello', 'keep/a.txt': 'a', 'big.bin': BIG });
  const rec = await w.update(); assert.equal(rec.delta, true);
  assert.equal(read(w.root, 'new/deep/x.txt').toString(), 'hello'); assert.equal(read(w.root, 'keep/a.txt').toString(), 'a');
  assert.ok(!fs.existsSync(path.join(w.gameDir, 'current/old/gone.txt'))); assert.ok(!fs.existsSync(path.join(w.gameDir, 'current/old')));
  await w.srv.close();
});
test('a game zipped inside a wrapper folder updates the same way', async () => {
  const w = await world({ 'Siege/index.html': 'v1', 'Siege/big.bin': BIG }, { 'Siege/index.html': 'v2', 'Siege/big.bin': BIG });
  const rec = await w.update(); assert.equal(rec.delta, true); assert.equal(read(w.root, 'index.html').toString(), 'v2'); assert.ok(read(w.root, 'big.bin').equals(BIG)); await w.srv.close();
});
test('when most of the game changed, one full download is used instead', async () => {
  const BIG2 = rnd(1_500_000), w = await world({ 'index.html': 'v1', 'big.bin': BIG }, { 'index.html': 'v2', 'big.bin': BIG2 });
  const rec = await w.update(); assert.equal(rec.delta, false); assert.ok(read(w.root, 'big.bin').equals(BIG2)); assert.equal(rec.downloaded, w.z2.length); await w.srv.close();
});
test('a file host without partial downloads falls back to the full download', async () => {
  const w = await world({ 'index.html': 'v1', 'big.bin': BIG }, { 'index.html': 'v2', 'big.bin': BIG }, { noRange: true });
  const rec = await w.update(); assert.equal(rec.delta, false); assert.equal(read(w.root, 'index.html').toString(), 'v2'); await w.srv.close();
});
test('a first install never tries the smaller update, and neither does reinstalling the same version', async () => {
  const z = zipOf({ 'index.html': 'v1', 'big.bin': BIG }), srv = await fileServer({ 'siege-1.0.0.zip': z }), root = tmp();
  const run = () => I.installGame({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), allowInsecure: true,
    opts: { id: 'g1', title: 'x', version: '1.0.0', entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'a', size: z.length, sha256: sha(z) }] } });
  assert.equal((await run()).delta, false); assert.ok(!srv.seen.ranges.some(r => r === 'bytes=0-0'));
  assert.equal((await run()).delta, false); assert.ok(!srv.seen.ranges.some(r => r === 'bytes=0-0')); await srv.close();
});
test('a base plus update zip install uses the normal path', async () => {
  const w = await world({ 'index.html': 'v1', 'big.bin': BIG }, { 'index.html': 'v2', 'big.bin': BIG });
  const u = zipOf({ 'extra.txt': 'e' }), z2 = w.z2; w.srv.close();
  const srv = await fileServer({ 'siege-1.0.1-base.zip': z2, 'siege-1.0.1-update.zip': u });
  const rec = await I.installGame({ gamesDir: path.join(w.root, 'Games'), tmpDir: path.join(w.root, '.dl'), allowInsecure: true,
    opts: { id: 'g1', title: 'x', version: '1.0.1', entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'a', size: z2.length, sha256: sha(z2) }, { kind: 'update', name: 'b', size: u.length, sha256: sha(u) }] } });
  assert.equal(rec.delta, false); assert.equal(read(w.root, 'extra.txt').toString(), 'e'); assert.ok(!srv.seen.ranges.some(r => r === 'bytes=0-0')); await srv.close();
});
test('games installed before manifests existed are scanned, and a changed local file is fixed', async () => {
  const M = rnd(200_000), w = await world({ 'index.html': 'v1', 'big.bin': BIG, 'mid.bin': M }, { 'index.html': 'v2', 'big.bin': BIG, 'mid.bin': M });
  fs.rmSync(path.join(w.gameDir, 'manifest.json'));
  const bad = Buffer.from(M); bad[7] ^= 0xff; fs.writeFileSync(path.join(w.gameDir, 'current/mid.bin'), bad);   // same size, different bytes
  const rec = await w.update(); assert.equal(rec.delta, true); assert.ok(read(w.root, 'mid.bin').equals(M)); assert.ok(read(w.root, 'big.bin').equals(BIG)); await w.srv.close();
});
test('a missing or cut-short local file is downloaded again (repair)', async () => {
  const A = rnd(300_000), B = rnd(300_000), P = rnd(900_000), ww = await world({ 'index.html': 'v1', 'a.bin': A, 'b.bin': B, 'pad.bin': P }, { 'index.html': 'v2', 'a.bin': A, 'b.bin': B, 'pad.bin': P });
  fs.rmSync(path.join(ww.gameDir, 'current/a.bin')); fs.writeFileSync(path.join(ww.gameDir, 'current/b.bin'), B.subarray(0, 1000));
  const rec = await ww.update(); assert.equal(rec.delta, true); assert.ok(read(ww.root, 'a.bin').equals(A)); assert.ok(read(ww.root, 'b.bin').equals(B)); await ww.srv.close();
});
test('a damaged file in the new zip is not installed and the old game stays', async () => {
  const z1 = zipOf({ 'index.html': 'v1', 'big.bin': BIG }), root = tmp();
  const bad = makeZip([{ name: 'index.html', data: 'v2', crc: 12345 }, { name: 'big.bin', data: BIG }]);       // wrong CRC for index.html
  const srv = await fileServer({ 'siege-1.0.0.zip': z1, 'siege-1.0.1.zip': bad });
  const mk = (v, z) => I.installGame({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), allowInsecure: true, opts: { id: 'g1', title: 'x', version: v, entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'n', size: z.length, sha256: sha(z) }] } });
  await mk('1.0.0', z1); await assert.rejects(mk('1.0.1', bad), e => e.code === 'zip_crc');
  assert.equal(read(root, 'index.html').toString(), 'v1'); assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'Games/g1/install.json'), 'utf8')).version, '1.0.0');
  assert.deepEqual(fs.readdirSync(path.join(root, 'Games/g1')).filter(n => n.startsWith('.')), []); await srv.close();
});
test('an unsafe path in the new zip is refused', async () => {
  const z1 = zipOf({ 'index.html': 'v1', 'big.bin': BIG }), root = tmp();
  const evil = makeZip([{ name: 'index.html', data: 'v2' }, { name: '../evil.txt', data: 'x' }]);
  const srv = await fileServer({ 'siege-1.0.0.zip': z1, 'siege-1.0.1.zip': evil });
  const mk = (v, z) => I.installGame({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), allowInsecure: true, opts: { id: 'g1', title: 'x', version: v, entry: 'index.html', downloadUrl: srv.url, token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'n', size: z.length, sha256: sha(z) }] } });
  await mk('1.0.0', z1); await assert.rejects(mk('1.0.1', evil), e => e.code === 'zip_unsafe');
  assert.ok(!fs.existsSync(path.join(root, 'Games/evil.txt')) && !fs.existsSync(path.join(root, 'evil.txt'))); assert.equal(read(root, 'index.html').toString(), 'v1'); await srv.close();
});
test('cancelling part way leaves the installed game alone, and the next try finishes', async () => {
  const A = rnd(700_000);
  const P = rnd(1_500_000), A2 = rnd(700_000), w2 = await world({ 'index.html': 'v1', 'a.bin': A, 'pad.bin': P }, { 'index.html': 'v1', 'a.bin': A2, 'pad.bin': P });
  const ac = new AbortController();
  await assert.rejects(w2.update({ install: { signal: ac.signal, onProgress: p => { if (p.phase === 'delta' && p.done > 100000) ac.abort(); } } }), e => e.code === 'cancelled');
  assert.ok(read(w2.root, 'a.bin').equals(A)); assert.equal(I.isBusy('g1'), false);
  assert.deepEqual(fs.readdirSync(w2.gameDir).filter(n => n.startsWith('.')), []);
  const rec = await w2.update(); assert.equal(rec.delta, true); assert.ok(read(w2.root, 'a.bin').equals(A2)); await w2.srv.close();
});
test('a file-host link that runs out part way is fetched again', async () => {
  const w = await world({ 'index.html': 'v1', 'big.bin': BIG }, { 'index.html': 'v2', 'big.bin': BIG }, { expireAfter: 2 });
  const rec = await w.update(); assert.equal(rec.delta, true); assert.ok(w.srv.seen.resolves >= 2); await w.srv.close();
});
test('a dropped connection part way resumes inside the changed part', async () => {
  const A = rnd(900_000), B = rnd(900_000), C = rnd(900_000), A2 = rnd(900_000);
  const w = await world({ 'index.html': 'v1', 'a.bin': A, 'b.bin': B, 'c.bin': C }, { 'index.html': 'v1', 'a.bin': A2, 'b.bin': B, 'c.bin': C }, { cutRangeAfter: 200_000 });
  const rec = await w.update(); assert.equal(rec.delta, true); assert.ok(read(w.root, 'a.bin').equals(A2));
  const starts = w.srv.seen.ranges.map(r => +/bytes=(\d+)-/.exec(r)[1]).filter(n => n < 1_000_000);
  assert.ok(starts.length >= 3 && new Set(starts).size === starts.length, `ranges: ${w.srv.seen.ranges.join(' ')}`);   // second request starts later than the first
  await w.srv.close();
});
test('a zip that is not the size the admin panel says is not trusted', async () => {
  const w = await world({ 'index.html': 'v1', 'big.bin': BIG }, { 'index.html': 'v2', 'big.bin': BIG });
  await assert.rejects(w.update({ opts: { builds: [{ kind: 'base', name: 'n', size: w.z2.length + 5, sha256: sha(w.z2) }] } }), e => /size|wrong/.test(e.code + e.message));
  assert.equal(read(w.root, 'index.html').toString(), 'v1'); await w.srv.close();
});
test('the login can be a function, so a long update always uses the freshest one', async () => {
  let n = 0; const w = await world({ 'index.html': 'v1', 'big.bin': BIG }, { 'index.html': 'v2', 'big.bin': BIG }, {}, { first: { opts: { token: () => 'A'.repeat(30) } } });
  w.srv.seen.auth.length = 0;
  const rec = await w.update({ opts: { token: () => 'B'.repeat(20 + ++n) } }); assert.equal(rec.delta, true);
  assert.ok(w.srv.seen.auth.every(a => /^Bearer B+$/.test(a)) && n >= 1); await w.srv.close();
});
test('clearDownloads removes only that game\'s files', async () => {
  const d = tmp(); for (const n of ['g1-1.0.0-base.zip', 'g1-1.0.0-base.zip.part', 'g1-1.0.1-delta', 'g1-2-1.0.0-base.zip', 'g12-1.0.0-base.zip', 'other.txt']) { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); n.endsWith('delta') ? fs.mkdirSync(path.join(d, n)) : fs.writeFileSync(path.join(d, n), 'x'); }
  await I.clearDownloads(d, 'g1'); assert.deepEqual(fs.readdirSync(d).sort(), ['g1-2-1.0.0-base.zip', 'g12-1.0.0-base.zip', 'other.txt']);
});
test('manifest helpers: round trip and scanning a folder', async () => {
  const d = tmp(); fs.mkdirSync(path.join(d, 'cur/sub'), { recursive: true }); fs.writeFileSync(path.join(d, 'cur/a.txt'), 'hello'); fs.writeFileSync(path.join(d, 'cur/sub/b.txt'), 'x');
  const files = await D.scanFolder(path.join(d, 'cur')); assert.deepEqual(Object.keys(files).sort(), ['a.txt', 'sub/b.txt']); assert.equal(files['a.txt'][1], 5);
  await D.writeManifest(d, '1.0.0', files); assert.deepEqual(await D.readManifest(d), files); assert.equal(await D.readManifest(path.join(d, 'nope')), null);
});
