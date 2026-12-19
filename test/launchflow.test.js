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

// ---- admin testing: holding the pre-screen, and previewing it
const LF2 = require('../launchflow');
const mkUi = () => { const states = []; return { states, ui: { state: s => states.push(s), problem: async () => 'close' } }; };
test('remaining: how much longer the pre-screen must stay up', () => {
  assert.equal(LF2.remaining(1000, 5, 3000), 3000);
  assert.equal(LF2.remaining(1000, 5, 6000), 0);
  assert.equal(LF2.remaining(1000, 5, 9000), 0);
  assert.equal(LF2.remaining(1000, 0, 1500), 0);
  assert.equal(LF2.remaining(1000, undefined, 1500), 0);
  assert.equal(LF2.remaining(1000, 'x', 1500), 0);
});
test('holdFor keeps the bar creeping on "Starting game" and never reaches the end', async () => {
  const { ui, states } = mkUi(), t0 = Date.now();
  const done = await LF2.holdFor({ ui, ms: 400, tick: 50 });
  assert.equal(done, true); assert.ok(Date.now() - t0 >= 380);
  assert.ok(states.length >= 4); assert.ok(states.every(s => s.text === 'Starting game' && s.pct >= 86 && s.pct <= 99));
  for (let i = 1; i < states.length; i++) assert.ok(states[i].pct >= states[i - 1].pct);
  assert.ok(states[states.length - 1].pct > 90);
});
test('holdFor stops at once when the pre-screen is closed', async () => {
  const { ui } = mkUi(), ac = new AbortController(), t0 = Date.now();
  setTimeout(() => ac.abort(), 120);
  const done = await LF2.holdFor({ ui, ms: 5000, signal: ac.signal, tick: 40 });
  assert.equal(done, false); assert.ok(Date.now() - t0 < 700);
});
test('holdFor with no time returns straight away', async () => {
  const { ui } = mkUi(); const t0 = Date.now();
  assert.equal(await LF2.holdFor({ ui, ms: 0 }), true); assert.ok(Date.now() - t0 < 100);
});
test('previewMs: the set time, or a 3 second demo when it is off', () => {
  assert.equal(LF2.previewMs(10), 10000); assert.equal(LF2.previewMs(1), 1000);
  assert.equal(LF2.previewMs(0), 3000); assert.equal(LF2.previewMs(undefined), 3000); assert.equal(LF2.previewMs(-4), 3000);
});
test('runPreview shows the three steps in order, finishes on Ready, and takes about the set time', async () => {
  const { ui, states } = mkUi(), t0 = Date.now();
  const r = await LF2.runPreview({ ui, seconds: 1, tick: 40 });
  assert.equal(r.action, 'done'); assert.ok(Date.now() - t0 >= 950 && Date.now() - t0 < 2000);
  const order = []; for (const s of states) if (order[order.length - 1] !== s.text) order.push(s.text);
  assert.deepEqual(order, ['Initializing', 'Checking game files', 'Starting game', 'Ready']);
  assert.equal(states[states.length - 1].pct, 100);
  const pcts = states.slice(0, -1).map(s => s.pct); for (let i = 1; i < pcts.length; i++) assert.ok(pcts[i] >= pcts[i - 1]);
  assert.ok(pcts.every(p => p < 100));
});
test('runPreview stops when the pre-screen is closed', async () => {
  const { ui } = mkUi(), ac = new AbortController(); setTimeout(() => ac.abort(), 100);
  const r = await LF2.runPreview({ ui, seconds: 20, signal: ac.signal, tick: 30 });
  assert.equal(r.action, 'close');
});
test('sampleProblem is a plain made-up repair question', () => {
  const p = LF2.sampleProblem();
  assert.deepEqual(p.actions, ['repair', 'play', 'close']); assert.ok(/repair/i.test(p.title)); assert.equal(p.files.length, 3); assert.ok(/3 files/.test(p.detail));
});
