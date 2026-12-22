const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const S = require('../settings'), T = require('../tray');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jgl-set-'));

test('defaults: tray on, start with Windows off', () => {
  const d = S.normalize(null);
  assert.equal(d.startOnLogin, false); assert.equal(d.closeToTray, true); assert.equal(d.notifyDone, true);
});
test('missing, damaged and wrong-typed files fall back to defaults', () => {
  const dir = tmp(), f = path.join(dir, 's.json');
  assert.deepEqual(S.load(f), S.normalize(null));
  fs.writeFileSync(f, '{not json'); assert.deepEqual(S.load(f), S.normalize(null));
  fs.writeFileSync(f, JSON.stringify({ startOnLogin: 'yes', closeToTray: 0, notifyDone: false, extra: 1 }));
  const s = S.load(f); assert.equal(s.startOnLogin, false); assert.equal(s.closeToTray, true); assert.equal(s.notifyDone, false); assert.ok(!('extra' in s));
});
test('save then load round-trips, leaving no temp file', () => {
  const dir = tmp(), f = path.join(dir, 'sub', 's.json');
  S.save(f, { ...S.normalize(null), startOnLogin: true, closeToTray: false });
  const s = S.load(f); assert.equal(s.startOnLogin, true); assert.equal(s.closeToTray, false);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['s.json']);
});
test('merge only takes known keys with real booleans', () => {
  const m = S.merge(S.normalize(null), { startOnLogin: true, closeToTray: 'no', hack: true, notifyDone: false });
  assert.equal(m.startOnLogin, true); assert.equal(m.closeToTray, true); assert.equal(m.notifyDone, false); assert.ok(!('hack' in m));
  assert.deepEqual(S.merge(null, null), S.normalize(null));
});
test('the X hides the window only with a tray, the setting on, and not while quitting', () => {
  const on = S.normalize(null), off = { ...on, closeToTray: false };
  assert.equal(S.shouldHideOnClose({ settings: on, quitting: false, hasTray: true }), true);
  assert.equal(S.shouldHideOnClose({ settings: on, quitting: true, hasTray: true }), false);
  assert.equal(S.shouldHideOnClose({ settings: on, quitting: false, hasTray: false }), false);   // no tray: the app would be unreachable
  assert.equal(S.shouldHideOnClose({ settings: off, quitting: false, hasTray: true }), false);
});
test('--hidden starts in the tray', () => {
  assert.equal(S.startsHidden(['app.exe', '--hidden']), true);
  assert.equal(S.startsHidden(['app.exe']), false); assert.equal(S.startsHidden(undefined), false);
});

const item = (o) => ({ title: 'The Siege', status: 'active', phase: 'download', done: 50, total: 200, speed: 5.25 * 1048576, ...o });
test('tooltip: idle, downloading with speed, installing, queued count, length limit', () => {
  assert.equal(T.tooltip([]), 'Jakxng Games Launcher');
  assert.match(T.tooltip([item()]), /Downloading The Siege 25% · 5\.3 MB\/s|Downloading The Siege 25% · 5\.2 MB\/s/);
  assert.match(T.tooltip([item({ phase: 'unpack' })]), /Installing The Siege/);
  assert.match(T.tooltip([item({ phase: 'verify' })]), /Checking The Siege/);
  assert.match(T.tooltip([item(), item({ status: 'queued' }), item({ status: 'queued' })]), /\+2 waiting/);
  assert.match(T.tooltip([item({ status: 'queued' })]), /1 waiting to download/);
  assert.ok(T.tooltip([item({ title: 'x'.repeat(300) })]).length <= 127);
});
test('menu: items, checkbox state, start-with-Windows disabled when unsupported, actions wired', () => {
  const calls = []; const a = Object.fromEntries(['open', 'downloads', 'toggleStart', 'toggleTray', 'quit'].map(k => [k, () => calls.push(k)]));
  const m = T.menuTemplate({ settings: S.normalize(null), items: [item(), item({ status: 'paused' }), item({ status: 'done' })], loginSupported: false }, a);
  const by = l => m.find(x => x.label && x.label.startsWith(l));
  assert.equal(by('Downloads').label, 'Downloads (2)');
  assert.equal(by('Start with Windows').enabled, false); assert.equal(by('Start with Windows').checked, false);
  assert.equal(by('Keep running').checked, true);
  for (const l of ['Open', 'Downloads', 'Start with', 'Keep running', 'Quit']) by(l).click();
  assert.deepEqual(calls, ['open', 'downloads', 'toggleStart', 'toggleTray', 'quit']);
  assert.equal(T.menuTemplate({ settings: S.normalize(null), items: [], loginSupported: true }, a).find(x => x.label === 'Downloads').label, 'Downloads');
});

test('pre-screen testing time: defaults to 0, whole seconds from 0 to 30, never text', () => {
  assert.equal(S.normalize(null).prescreenSeconds, 0);
  assert.equal(S.normalize({ prescreenSeconds: 12.4 }).prescreenSeconds, 12);
  assert.equal(S.normalize({ prescreenSeconds: 99 }).prescreenSeconds, 30);
  assert.equal(S.normalize({ prescreenSeconds: -5 }).prescreenSeconds, 0);
  assert.equal(S.normalize({ prescreenSeconds: '7' }).prescreenSeconds, 0);
  assert.equal(S.normalize({ prescreenSeconds: NaN }).prescreenSeconds, 0);
  assert.equal(S.normalize({ prescreenSeconds: Infinity }).prescreenSeconds, 0);
  assert.equal(S.normalize({ startOnLogin: true }).prescreenSeconds, 0);        // an old settings file without it still loads
});
test('merge takes a real number for the pre-screen time and keeps the booleans strict', () => {
  const base = S.normalize(null);
  assert.equal(S.merge(base, { prescreenSeconds: 8 }).prescreenSeconds, 8);
  assert.equal(S.merge({ ...base, prescreenSeconds: 8 }, { prescreenSeconds: 'x' }).prescreenSeconds, 8);
  assert.equal(S.merge({ ...base, prescreenSeconds: 8 }, { prescreenSeconds: null }).prescreenSeconds, 8);
  assert.equal(S.merge(base, { prescreenSeconds: 500 }).prescreenSeconds, 30);
  assert.equal(S.merge(base, { closeToTray: 1, prescreenSeconds: true }).closeToTray, true);
  assert.equal(S.merge(base, { prescreenSeconds: true }).prescreenSeconds, 0);
});
test('the pre-screen time survives save and load', () => {
  const dir = tmp(), f = path.join(dir, 's.json');
  S.save(f, { ...S.normalize(null), prescreenSeconds: 9 }); assert.equal(S.load(f).prescreenSeconds, 9);
  fs.writeFileSync(f, JSON.stringify({ prescreenSeconds: 'ten' })); assert.equal(S.load(f).prescreenSeconds, 0);
});
