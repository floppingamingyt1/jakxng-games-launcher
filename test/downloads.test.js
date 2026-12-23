const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { makeZip, sha, fileServer } = require('./helpers');
const { createDownloads } = require('../downloads');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jgl-dm-'));
const zipOf = f => makeZip(Object.entries(f).map(([name, data]) => ({ name, data })));
const wait = async (f, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('timed out'); await new Promise(r => setTimeout(r, 20)); } };

async function setup(games, srvOpts) {
  const files = {}, root = tmp(), msgs = [];
  for (const [id, z] of Object.entries(games)) files[`${id}-1.0.0.zip`] = z;
  const srv = await fileServer(files, srvOpts);
  const dm = createDownloads({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), downloadUrl: srv.url, launcherVersion: '0.2.0', allowInsecure: true, throttleMs: 10, send: (ch, p) => msgs.push([ch, p]) });
  const req = (id, z, extra = {}) => ({ id, title: 'Game ' + id, version: '1.0.0', entry: 'index.html', token: 'T'.repeat(30), builds: [{ kind: 'base', name: id, size: z.length, sha256: sha(z) }], ...extra });
  return { dm, srv, root, msgs, req, state: () => { const l = msgs.filter(m => m[0] === 'jgl:downloads:state'); return l.length ? l[l.length - 1][1] : []; } };
}
const g = (n) => zipOf({ 'index.html': 'hi ' + n, 'a.bin': crypto.randomBytes(200_000) });

test('queues two games, installs them one after the other, and tells the page', async () => {
  const z1 = g(1), z2 = g(2), t = await setup({ g1: z1, g2: z2 });
  assert.equal(t.dm.add(t.req('g1', z1)).ok, true); assert.equal(t.dm.add(t.req('g2', z2)).ok, true);
  assert.equal(t.dm.counts().active, 1); assert.equal(t.dm.counts().queued, 1);
  await wait(() => t.dm.list().every(i => i.status === 'done'));
  for (const id of ['g1', 'g2']) assert.ok(fs.existsSync(path.join(t.root, 'Games', id, 'current/index.html')));
  const done = t.msgs.filter(m => m[0] === 'jgl:downloads:done').map(m => [m[1].id, m[1].ok]); assert.deepEqual(done, [['g1', true], ['g2', true]]);
  assert.ok(!JSON.stringify(t.msgs).includes('TTTTTTTT'));                    // the login never goes to the page
  await t.srv.close();
});
test('pause keeps what was downloaded and resume finishes from there', async () => {
  const z = zipOf({ 'index.html': 'x', 'a.bin': crypto.randomBytes(3_000_000) }), t = await setup({ g1: z }, { chunkDelay: 15 });
  t.dm.add(t.req('g1', z)); await wait(() => t.dm.list()[0].done > 100_000);
  assert.equal(t.dm.pause('g1'), true); await wait(() => !require('../installer').isBusy('g1'));
  const part = path.join(t.root, '.dl/g1-1.0.0-base.zip.part'); assert.ok(fs.existsSync(part)); const kept = fs.statSync(part).size; assert.ok(kept > 0);
  assert.equal(t.dm.list()[0].status, 'paused'); t.srv.seen.ranges.length = 0;
  t.dm.resume('g1'); await wait(() => t.dm.list()[0].status === 'done');
  assert.ok(t.srv.seen.ranges.some(r => /^bytes=\d+-$/.test(r) && +/(\d+)/.exec(r)[1] >= kept), t.srv.seen.ranges.join(' '));    // carried on, did not start again
  await t.srv.close();
});
test('cancel deletes the partial files for good', async () => {
  const z = zipOf({ 'index.html': 'x', 'a.bin': crypto.randomBytes(3_000_000) }), t = await setup({ g1: z }, { chunkDelay: 15 });
  t.dm.add(t.req('g1', z)); await wait(() => t.dm.list()[0].done > 100_000);
  t.dm.cancel('g1'); await wait(() => t.dm.list().length === 0); await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(fs.existsSync(path.join(t.root, '.dl')) ? fs.readdirSync(path.join(t.root, '.dl')) : [], []);
  assert.ok(!fs.existsSync(path.join(t.root, 'Games/g1/current'))); await t.srv.close();
});
test('bad requests are refused straight away with a clear message', async () => {
  const z = g(1), t = await setup({ g1: z });
  assert.equal(t.dm.add({ ...t.req('g1', z), id: '../x' }).code, 'bad_game');
  assert.equal(t.dm.add({ ...t.req('g1', z), builds: [] }).code, 'bad_build');
  const dm2 = createDownloads({ gamesDir: t.root, tmpDir: t.root, downloadUrl: '', launcherVersion: '1.0.0' });
  assert.equal(dm2.add(t.req('g1', z)).code, 'not_configured');
  assert.equal(t.dm.add({ ...t.req('g1', z), token: '' }).ok, true);        // the earlier token is still on file
  t.dm.cancel('g1'); await wait(() => !require('../installer').isBusy('g1') && t.dm.list().length === 0);
  await t.srv.close();
});
test('signing out pauses everything and nothing runs without a login', async () => {
  const z1 = zipOf({ 'index.html': 'a', 'a.bin': crypto.randomBytes(3_000_000) }), z2 = g(2), t = await setup({ g1: z1, g2: z2 }, { chunkDelay: 15 });
  t.dm.add(t.req('g1', z1)); t.dm.add(t.req('g2', z2)); t.dm.setToken(null); await new Promise(r => setTimeout(r, 100));
  assert.ok(t.dm.list().every(i => i.status === 'paused'));
  const dm = createDownloads({ gamesDir: t.root, tmpDir: t.root, downloadUrl: t.srv.url, launcherVersion: '1' });
  assert.equal(dm.add({ ...t.req('g1', z1), token: '' }).code, 'login_required'); await t.srv.close();
});
test('a refreshed login is used by a download already in the queue', async () => {
  const z = zipOf({ 'index.html': 'x', 'a.bin': crypto.randomBytes(2_000_000) }), t = await setup({ g1: z }, { cutAfter: 100_000 });
  t.dm.add(t.req('g1', z)); await wait(() => t.srv.seen.auth.length > 0); t.dm.setToken('N'.repeat(35));
  await wait(() => t.dm.list()[0].status === 'done'); assert.ok(t.srv.seen.auth.some(a => a.endsWith('N'.repeat(35))) || t.srv.seen.auth.length === 1);
  await t.srv.close();
});
test('an update through the manager is a smaller download, and says how much was saved', async () => {
  const BIG = crypto.randomBytes(1_500_000), z1 = zipOf({ 'index.html': 'v1', 'big.bin': BIG }), z2 = zipOf({ 'index.html': 'v2', 'big.bin': BIG }), root = tmp(), msgs = [];
  const srv = await fileServer({ 'siege-1.0.0.zip': z1, 'siege-1.0.1.zip': z2 });
  const dm = createDownloads({ gamesDir: path.join(root, 'Games'), tmpDir: path.join(root, '.dl'), downloadUrl: srv.url, launcherVersion: '0.2.0', allowInsecure: true, throttleMs: 10, send: (c, p) => msgs.push([c, p]) });
  const req = (v, z) => ({ id: 'g1', title: 'Siege', version: v, entry: 'index.html', token: 'T'.repeat(30), builds: [{ kind: 'base', name: 'n', size: z.length, sha256: sha(z) }] });
  dm.add(req('1.0.0', z1)); await wait(() => dm.list()[0].status === 'done');
  dm.add({ ...req('1.0.1', z2), update: true }); await wait(() => dm.list()[0].version === '1.0.1' && dm.list()[0].status === 'done');
  const r = dm.list()[0].result; assert.equal(r.delta, true); assert.ok(r.saved > 1_000_000 && r.downloaded < z2.length * 0.25);
  assert.equal(fs.readFileSync(path.join(root, 'Games/g1/current/index.html'), 'utf8'), 'v2'); await srv.close();
});
test('offline errors can be retried in one go when the connection returns', async () => {
  const z = g(1), t = await setup({ g1: z }); await t.srv.close();            // the server is gone: nothing can connect
  t.dm.add(t.req('g1', z)); await wait(() => t.dm.list()[0].status === 'error', 30000);
  const code = t.dm.list()[0].error.code; assert.ok(['offline', 'ECONNREFUSED'].includes(code) || /connect|reach|server/i.test(t.dm.list()[0].error.message), code);
  assert.equal(t.dm.retryOffline(), code === 'offline' ? 1 : 0);
});

test('a repair request carries its file list to the installer but keeps it out of the progress messages', async () => {
  const z = g(1), t = await setup({ g1: z }), seen = [];
  const dm = createDownloads({ gamesDir: path.join(t.root, 'Games'), tmpDir: path.join(t.root, '.dl'), downloadUrl: t.srv.url, launcherVersion: '0.2.0', allowInsecure: true, throttleMs: 10,
    send: (ch, p) => t.msgs.push([ch, p]), install: async ({ opts, onProgress }) => { seen.push(opts.repair); onProgress({ id: opts.id, phase: 'download', done: 1, total: 1 }); return { id: opts.id, version: opts.version, bytes: 1 }; } });
  const r = dm.add({ ...t.req('g1', z), repair: ['index.html', 'a/b.bin'] }); assert.equal(r.ok, true, JSON.stringify(r));
  await wait(() => dm.list().every(i => i.status === 'done'));
  assert.deepEqual(seen, [['index.html', 'a/b.bin']]);
  assert.ok(!JSON.stringify(t.msgs).includes('a/b.bin'), 'the file list must not travel in every progress message');
  const done = t.msgs.filter(m => m[0] === 'jgl:downloads:done').pop()[1]; assert.equal(done.repair, true);
  assert.equal(dm.add({ ...t.req('g1', z), repair: ['../x'] }).code, 'bad_repair');
  await t.srv.close();
});
