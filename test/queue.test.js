const test = require('node:test'), assert = require('node:assert/strict');
const { createQueue } = require('../queue');

// A fake installer: each run waits until the test finishes it, fails it, or aborts it.
function harness(extra = {}) {
  const runs = [], cleared = [], finished = []; let changes = 0, t = 1000;
  const q = createQueue({
    now: () => (t += 150), onChange: () => { changes++; }, onFinish: (it, r) => finished.push([it.id, r.ok, r.error ? r.error.code : null]),
    clear: async o => { cleared.push(o.id); },
    run: (opts, { signal, onProgress }) => new Promise((resolve, reject) => {
      const r = { opts, onProgress, resolve, reject, aborted: false };
      signal.addEventListener('abort', () => { r.aborted = true; reject(Object.assign(new Error('Cancelled.'), { code: 'cancelled' })); }, { once: true });
      runs.push(r);
    }), ...extra
  });
  return { q, runs, cleared, finished, changes: () => changes };
}
const g = (id, v = '1.0.0') => ({ id, title: 'Game ' + id, version: v, token: 'SECRET', builds: [] });
const tick = () => new Promise(r => setImmediate(r));

test('runs one at a time, in order', async () => {
  const h = harness();
  h.q.add(g('a')); h.q.add(g('b')); h.q.add(g('c'));
  assert.deepEqual(h.q.list().map(i => [i.id, i.status, i.queuePos]), [['a', 'active', 0], ['b', 'queued', 1], ['c', 'queued', 2]]);
  assert.equal(h.runs.length, 1);
  h.runs[0].resolve({ version: '1.0.0', bytes: 5 }); await tick();
  assert.equal(h.runs.length, 2); assert.equal(h.q.get('a').status, 'done'); assert.equal(h.q.get('b').status, 'active');
  assert.deepEqual(h.finished, [['a', true, null]]);
});
test('snapshots never contain the login token or build details', () => {
  const h = harness(); h.q.add(g('a'));
  assert.ok(!JSON.stringify(h.q.list()).includes('SECRET')); assert.ok(!('opts' in h.q.get('a')));
});
test('progress is passed on: bytes, phase, speed and a time estimate', async () => {
  const h = harness(); h.q.add(g('a'));
  h.runs[0].onProgress({ phase: 'download', done: 50, total: 200, speed: 10 });
  const s = h.q.get('a'); assert.equal(s.done, 50); assert.equal(s.total, 200); assert.equal(s.speed, 10); assert.equal(s.eta, 15);
  h.runs[0].onProgress({ phase: 'unpack', done: 1, total: 4 });
  assert.equal(h.q.get('a').speed, 0); assert.equal(h.q.get('a').eta, null);
});
test('pause aborts the run, keeps the item, and the next one starts', async () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b'));
  h.runs[0].onProgress({ phase: 'download', done: 100, total: 400, speed: 5 });
  assert.equal(h.q.pause('a'), true); assert.equal(h.q.get('a').status, 'paused');
  await tick();
  assert.equal(h.runs[0].aborted, true); assert.equal(h.q.get('a').done, 100);   // progress is kept for the display
  assert.equal(h.q.get('b').status, 'active'); assert.deepEqual(h.cleared, []);  // partial files are NOT deleted
  assert.deepEqual(h.finished, []);
});
test('resume puts a paused download back in line and it restarts when its turn comes', async () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b')); h.q.pause('a'); await tick();
  assert.equal(h.q.resume('a'), true); assert.equal(h.q.get('a').status, 'queued');
  h.runs[1].resolve({}); await tick();
  assert.equal(h.q.get('a').status, 'active'); assert.equal(h.runs.length, 3);
  assert.equal(h.q.resume('a'), false);   // already running
});
test('pause then resume straight away does not lose the download', async () => {
  const h = harness(); h.q.add(g('a'));
  h.q.pause('a'); assert.equal(h.q.resume('a'), true);    // the old run is still stopping
  assert.equal(h.runs.length, 1); await tick();
  assert.equal(h.q.get('a').status, 'active'); assert.equal(h.runs.length, 2);
});
test('cancel removes it and clears the partial files; a waiting one is cleared straight away', async () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b'));
  assert.equal(h.q.cancel('b'), true); assert.equal(h.q.get('b'), null); await tick(); assert.deepEqual(h.cleared, ['b']);
  assert.equal(h.q.cancel('a'), true); await tick();
  assert.equal(h.q.get('a'), null); assert.deepEqual(h.cleared, ['b', 'a']); assert.deepEqual(h.finished, []);
  assert.equal(h.q.cancel('nope'), false);
});
test('adding something that is cancelling is refused for now', async () => {
  const h = harness(); h.q.add(g('a')); h.q.cancel('a');
  assert.equal(h.q.add(g('a')).code, 'busy'); await tick(); assert.equal(h.q.add(g('a')).ok, true);
});
test('adding the same game twice does not make two downloads', () => {
  const h = harness(); h.q.add(g('a')); const r = h.q.add(g('a'));
  assert.equal(r.ok, true); assert.equal(h.q.list().length, 1); assert.equal(h.runs.length, 1);
  assert.equal(h.q.add(g('a', '2.0.0')).code, 'busy');          // running: do not swap the version underneath it
});
test('a newer version replaces a waiting older one', () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b', '1.0.0')); h.q.add(g('b', '1.0.1'));
  assert.equal(h.q.get('b').version, '1.0.1'); assert.equal(h.q.list().length, 2);
});
test('"download next" moves a waiting one to the front', async () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b')); h.q.add(g('c'));
  assert.equal(h.q.moveTop('c'), true);
  assert.deepEqual(h.q.list().filter(i => i.status === 'queued').map(i => i.id), ['c', 'b']);
  assert.equal(h.q.moveTop('a'), false);                       // active, not waiting
  h.runs[0].resolve({}); await tick(); assert.equal(h.q.get('c').status, 'active');
});
test('failure becomes an error with a code, the next download carries on, and Retry works', async () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b'));
  h.runs[0].reject(Object.assign(new Error('Check your internet.'), { code: 'offline' })); await tick();
  const a = h.q.get('a'); assert.equal(a.status, 'error'); assert.deepEqual(a.error, { code: 'offline', message: 'Check your internet.' });
  assert.equal(h.q.get('b').status, 'active'); assert.deepEqual(h.finished, [['a', false, 'offline']]);
  assert.equal(h.q.resume('a'), true); assert.equal(h.q.get('a').error, null);
});
test('retryWhere only retries errors that match (coming back online)', async () => {
  const h = harness({ maxActive: 5 }); h.q.add(g('a')); h.q.add(g('b'));
  h.runs[0].reject(Object.assign(new Error('x'), { code: 'offline' })); h.runs[1].reject(Object.assign(new Error('y'), { code: 'checksum_mismatch' })); await tick();
  assert.equal(h.q.retryWhere(e => e.code === 'offline'), 1);
  assert.equal(h.q.get('a').status, 'active'); assert.equal(h.q.get('b').status, 'error');
});
test('pause all and resume all', async () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b'));
  assert.equal(h.q.pauseAll(), 2); await tick();
  assert.deepEqual(h.q.list().map(i => i.status), ['paused', 'paused']); assert.equal(h.runs.length, 1);
  assert.equal(h.q.resumeAll(), 2); assert.equal(h.q.counts().active, 1); assert.equal(h.q.counts().queued, 1);
});
test('finished downloads stay listed (last ones only) and can be cleared', async () => {
  const h = harness();
  for (let i = 0; i < 25; i++) { h.q.add(g('g' + i)); h.runs[i].resolve({ version: '1.0.0', bytes: 1, downloaded: 1, delta: true, saved: 9 }); await tick(); }
  assert.equal(h.q.list().length, 20); assert.deepEqual(h.q.get('g24').result, { version: '1.0.0', bytes: 1, downloaded: 1, delta: true, saved: 9 });
  h.q.clearFinished(); assert.equal(h.q.list().length, 0);
});
test('a finished game can be downloaded again (for example the next update)', async () => {
  const h = harness(); h.q.add(g('a')); h.runs[0].resolve({}); await tick();
  assert.equal(h.q.has('a'), false); assert.equal(h.q.add(g('a', '1.0.1')).ok, true); assert.equal(h.q.get('a').status, 'active');
});
test('shutdown stops active downloads without cancelling them or reporting failure', async () => {
  const h = harness(); h.q.add(g('a')); h.q.add(g('b')); h.q.shutdown(); await tick();
  assert.equal(h.runs[0].aborted, true); assert.deepEqual(h.cleared, []); assert.deepEqual(h.finished, []);
  assert.equal(h.q.get('a').status, 'paused');
});
test('changes are announced, and progress updates are not flooded', () => {
  let t = 0; const h = harness({ now: () => (t += 10) }); h.q.add(g('a'));
  const before = h.changes(); for (let i = 0; i < 50; i++) h.runs[0].onProgress({ phase: 'download', done: i, total: 100, speed: 1 });
  assert.ok(h.changes() - before < 10, `${h.changes() - before} change events for 50 progress ticks`);
});
test('a run that throws straight away is an error, not a crash', async () => {
  const q = createQueue({ run: () => { throw Object.assign(new Error('boom'), { code: 'bad_build' }); } });
  q.add(g('a')); await tick(); assert.equal(q.get('a').status, 'error'); assert.equal(q.get('a').error.code, 'bad_build');
});
test('progress after pausing is ignored', async () => {
  const h = harness(); h.q.add(g('a')); h.q.pause('a'); const r = h.runs[0];
  r.onProgress({ phase: 'download', done: 99, total: 100, speed: 7 }); assert.equal(h.q.get('a').speed, 0);
});

test('works out disk read, write and files per second from the progress', async () => {
  let t = 0; const h = harness({ now: () => t }); h.q.add(g('a')); const r = h.runs[0];
  const at = (ms, p) => { t = ms; r.onProgress(p); };
  at(0, { phase: 'download', done: 0, total: 1000 }); at(1000, { phase: 'download', done: 600, total: 1000 }); at(2000, { phase: 'download', done: 1000, total: 1000, speed: 400 });
  let s = h.q.get('a');
  assert.ok(s.write > 300 && s.read === 0, 'downloading writes to disk and reads nothing: ' + JSON.stringify([s.read, s.write]));
  at(3000, { phase: 'verify', done: 0, total: 1000 }); at(4000, { phase: 'verify', done: 1000, total: 1000 });
  s = h.q.get('a'); assert.ok(s.read > 400 && s.write === 0, 'verifying reads and writes nothing: ' + JSON.stringify([s.read, s.write]));
  at(5000, { phase: 'unpack', done: 0, total: 4000 }); at(5000, { phase: 'unpack', files: 0 }); at(6000, { phase: 'unpack', done: 2000, total: 4000, files: 30 });
  s = h.q.get('a'); assert.ok(s.write > 1000, 'unpacking writes the files'); assert.ok(s.read > 200 && s.read < s.write, 'and reads the smaller zip: ' + s.read + ' vs ' + s.write); assert.ok(s.ops > 10, 'files a second: ' + s.ops);
  at(7000, { phase: 'finish', done: 1, total: 1 }); s = h.q.get('a'); assert.equal(s.read + s.write + s.ops, 0, 'nothing is counted once it is idle');
  r.resolve({ version: '1.0.0', bytes: 5 }); await tick(); assert.deepEqual([h.q.get('a').read, h.q.get('a').write], [0, 0]);
});

test('unpacking reports every file written, so the page can show files per second', async () => {
  const fs = require('fs'), os = require('os'), path = require('path'); const { extractZip } = require('../zip'); const { makeZip } = require('./helpers');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jgl-ofile-')), zf = path.join(dir, 'a.zip');
  fs.writeFileSync(zf, makeZip([{ name: 'index.html', data: 'x' }, { name: 'a/b.txt', data: 'yy' }, { name: 'c.txt', data: 'zzz' }]));
  const seen = []; await extractZip(zf, path.join(dir, 'out'), { onFile: n => seen.push(n) });
  assert.deepEqual(seen, [1, 2, 3]);
});
