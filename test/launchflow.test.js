const test = require('node:test'), assert = require('node:assert/strict');
const F = require('../launchflow');

const fakeUi = (choice = 'play') => { const log = [], u = { log, state: s => log.push(['state', s.text, s.pct]), problem: async p => { log.push(['problem', p.title]); u.last = p; return typeof choice === 'function' ? choice(p) : choice; } }; return u; };
const okResult = { ok: true, state: 'ok', total: 3, checked: 0, trusted: 3, missing: [], changed: [], bad: [], badCount: 0 };
const badResult = { ok: false, state: 'problems', total: 5, missing: ['a.bin'], changed: ['index.html', 'b.js'], bad: ['a.bin', 'index.html', 'b.js'], badCount: 3 };
const texts = ui => ui.log.filter(l => l[0] === 'state').map(l => l[1]);

test('pre-screen only: shows two steps and starts, with no file check', async () => {
  const ui = fakeUi(); let checked = false;
  const r = await F.runLaunch({ mode: 'screen', verify: async () => { checked = true; return okResult; }, ui, stepMs: 5 });
  assert.deepEqual(r, { action: 'start' }); assert.equal(checked, false); assert.deepEqual(texts(ui), ['Initializing', 'Starting game']);
});
test('file check on: a clean check goes straight on, and progress moves the bar forward', async () => {
  const ui = fakeUi();
  const r = await F.runLaunch({ mode: 'files', verify: async on => { on({ phase: 'stat', done: 5, total: 10 }); on({ phase: 'crc', done: 50, total: 100 }); on({ phase: 'crc', done: 100, total: 100 }); return okResult; }, ui, stepMs: 5 });
  assert.deepEqual(r, { action: 'start' }); assert.deepEqual([...new Set(texts(ui))], ['Initializing', 'Checking game files', 'Starting game']);
  const pcts = ui.log.filter(l => l[1] === 'Checking game files').map(l => l[2]); assert.deepEqual([...pcts].sort((a, b) => a - b), pcts); assert.ok(pcts[pcts.length - 1] <= 80 && pcts[pcts.length - 1] > pcts[0]);
  assert.equal(ui.log.some(l => l[0] === 'problem'), false);
});
test('a problem asks, and Repair hands back exactly the bad files', async () => {
  const ui = fakeUi('repair'), r = await F.runLaunch({ mode: 'files', verify: async () => badResult, ui, stepMs: 5 });
  assert.deepEqual(r, { action: 'repair', bad: ['a.bin', 'index.html', 'b.js'] }); assert.ok(!texts(ui).includes('Starting game'));
});
test('a problem: Play anyway starts, Close (or anything else) does not', async () => {
  assert.deepEqual(await F.runLaunch({ mode: 'files', verify: async () => badResult, ui: fakeUi('play'), stepMs: 5 }), { action: 'start' });
  assert.deepEqual(await F.runLaunch({ mode: 'files', verify: async () => badResult, ui: fakeUi('close'), stepMs: 5 }), { action: 'close' });
  assert.deepEqual(await F.runLaunch({ mode: 'files', verify: async () => badResult, ui: fakeUi('nonsense'), stepMs: 5 }), { action: 'close' });
});
test('a check that breaks never stops the game from starting', async () => {
  const ui = fakeUi(), r = await F.runLaunch({ mode: 'files', verify: async () => { throw new Error('disk exploded'); }, ui, stepMs: 5 });
  assert.deepEqual(r, { action: 'start' });
});
test('closing the pre-screen during the check cancels the launch', async () => {
  const ac = new AbortController(), ui = fakeUi();
  const r = await F.runLaunch({ mode: 'files', verify: async () => { ac.abort(); const e = new Error('Cancelled.'); e.code = 'cancelled'; throw e; }, ui, signal: ac.signal, stepMs: 5 });
  assert.deepEqual(r, { action: 'close' }); assert.ok(!texts(ui).includes('Starting game'));
});
test('closing the pre-screen right at the start cancels too', async () => {
  const ac = new AbortController(); ac.abort();
  assert.deepEqual(await F.runLaunch({ mode: 'screen', verify: async () => okResult, ui: fakeUi(), signal: ac.signal, stepMs: 5 }), { action: 'close' });
});
test('the problem wording is plain and counts correctly', () => {
  const p = F.describeProblem(badResult);
  assert.equal(p.title, 'Some game files need repairing'); assert.match(p.detail, /^3 files: 1 missing and 2 changed\. Repair downloads/); assert.deepEqual(p.actions, ['repair', 'play', 'close']);
  assert.deepEqual(p.files, ['a.bin', 'index.html', 'b.js']); assert.equal(p.more, 0);
  const one = F.describeProblem({ missing: ['x'], changed: [], bad: ['x'], badCount: 1 }); assert.equal(one.title, 'A game file needs repairing'); assert.match(one.detail, /^1 file is missing\./);
  assert.match(F.describeProblem({ missing: [], changed: ['a', 'b'], bad: ['a', 'b'], badCount: 2 }).detail, /^2 files have changed\./);
  const many = F.describeProblem({ missing: Array.from({ length: 40 }, (_, i) => 'm' + i), changed: [], bad: Array.from({ length: 90 }, (_, i) => 'm' + i), badCount: 90 });
  assert.equal(many.files.length, 6); assert.equal(many.more, 84); assert.match(many.detail, /^90 files are different from the installed version\./);
});
test('fraction: the quick pass is the first 30% and reading files is the rest', () => {
  assert.equal(F.fraction({ phase: 'stat', done: 10, total: 10 }), 0.3); assert.equal(F.fraction({ phase: 'crc', done: 0, total: 10 }), 0.3);
  assert.equal(F.fraction({ phase: 'crc', done: 10, total: 10 }), 1); assert.equal(F.fraction({ phase: 'crc', done: 99, total: 10 }), 1); assert.equal(F.fraction({ phase: 'stat', done: 1, total: 0 }), 0);
});

test('the launch mode and picture handed over by the page are cleaned', () => {
  for (const v of ['off', '', undefined, null, 'FILES', 'verify', 5, {}]) assert.equal(F.cleanMode(v), 'off', String(v));
  assert.equal(F.cleanMode('screen'), 'screen'); assert.equal(F.cleanMode('files'), 'files');
  const good = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  assert.equal(F.cleanArt(good), good); assert.equal(F.cleanArt('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo='); assert.equal(F.cleanArt('data:image/webp;base64,UklGRg=='), 'data:image/webp;base64,UklGRg==');
  for (const bad of ['https://x.test/a.png', 'file:///etc/passwd', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', 'data:image/jpeg;base64,', 'data:image/jpeg;base64,ab cd', 'data:image/jpeg;base64,a"onerror="x', null, undefined, 12, {}, ''])
    assert.equal(F.cleanArt(bad), null, String(bad));
  assert.equal(F.cleanArt('data:image/jpeg;base64,' + 'A'.repeat(F.MAX_ART)), null);              // too big
});
