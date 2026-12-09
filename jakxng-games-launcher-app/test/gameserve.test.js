const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const G = require('../gameserve');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jglg-'));
const mk = (id, files) => { for (const [n, d] of Object.entries(files)) { const f = path.join(root, id, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); } };
mk('g1', { 'current/index.html': '<h1>one</h1>', 'current/a/b.wasm': Buffer.from('0123456789'), 'install.json': '{"secret":1}' });
mk('g2', { 'current/index.html': '<h1>two</h1>' });
const body = async r => { const c = []; if (r.stream) for await (const x of r.stream) c.push(x); return Buffer.concat(c).toString(); };

test('each game has its own address; hosts are valid and distinct', () => { assert.notEqual(G.hostFor('g1'), G.hostFor('g2')); assert.match(G.hostFor('x'), /^g[0-9a-f]{40}$/); });
test('serves files with the right type and isolation headers', async () => {
  const f = await G.resolveFile(root, G.hostFor('g1'), '/current/a/b.wasm'); const r = await G.respond(f);
  assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'application/wasm'); assert.equal(r.headers['cross-origin-opener-policy'], 'same-origin'); assert.equal(r.headers['cross-origin-embedder-policy'], 'credentialless'); assert.equal(await body(r), '0123456789');
});
test('range requests (video/audio seeking, big models)', async () => {
  const f = await G.resolveFile(root, G.hostFor('g1'), '/current/a/b.wasm');
  let r = await G.respond(f, 'bytes=2-4'); assert.equal(r.status, 206); assert.equal(r.headers['content-range'], 'bytes 2-4/10'); assert.equal(await body(r), '234');
  r = await G.respond(f, 'bytes=7-'); assert.equal(await body(r), '789');
  r = await G.respond(f, 'bytes=-3'); assert.equal(await body(r), '789');
  r = await G.respond(f, 'bytes=50-60'); assert.equal(r.status, 416);
  r = await G.respond(f, 'junk'); assert.equal(r.status, 200);
});
test('cannot reach other games, install.json or outside the folder', async () => {
  const h = G.hostFor('g1');
  for (const p of ['/install.json', '/current/../install.json', '/current/../../g2/current/index.html', '/%2e%2e/g2/current/index.html', '/current/%2e%2e/%2e%2e/g2/current/index.html', '/current/', '/current', '/g2/current/index.html'])
    assert.equal(await G.resolveFile(root, h, p), null, p);
  assert.equal(await G.resolveFile(root, 'g' + 'f'.repeat(40), '/current/index.html'), null);
});
test('a link inside the game folder cannot point outside it', async () => {
  try { fs.symlinkSync(path.join(root, 'g2/current/index.html'), path.join(root, 'g1/current/link.html')); } catch { return; }
  assert.equal(await G.resolveFile(root, G.hostFor('g1'), '/current/link.html'), null);
});
test('a newly installed game is found without restarting', async () => {
  mk('g3', { 'current/index.html': 'three' }); assert.ok(await G.resolveFile(root, G.hostFor('g3'), '/current/index.html'));
});
