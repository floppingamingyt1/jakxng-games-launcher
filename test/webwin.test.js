const test = require('node:test'), assert = require('node:assert/strict');
const W = require('../webwin');
test('each web game gets its own stable address', () => {
  assert.equal(W.hostFor('a'), W.hostFor('a')); assert.notEqual(W.hostFor('a'), W.hostFor('b'));
  assert.match(W.hostFor('22222222-2222-4222-8222-222222222222'), /^w[0-9a-f]{14}$/);
});
test('a hosted link is accepted, and cleaned up', () => {
  const r = W.validate({ id: 'g', title: 'Chess', url: 'https://games.test/chess/?v=1' });
  assert.deepEqual([r.ok, r.url, r.html, r.title], [true, 'https://games.test/chess/?v=1', null, 'Chess']);
});
test('links that are not http or https are refused', () => {
  for (const u of ['javascript:alert(1)', 'file:///etc/passwd', 'jgl://app/index.html', 'data:text/html,hi', 'not a url'])
    assert.equal(W.validate({ id: 'g', url: u }).ok, false, u);
});
test('an uploaded file needs html text, and not too much of it', () => {
  assert.equal(W.validate({ id: 'g', html: '<h1>hi</h1>' }).ok, true);
  assert.equal(W.validate({ id: 'g' }).ok, false);
  assert.equal(W.validate({ id: 'g', html: '' }).ok, false);
  assert.equal(W.validate({ id: 'g', html: 5 }).ok, false);
  assert.equal(W.validate({ id: 'g', html: 'x'.repeat(W.MAX_HTML + 1) }).ok, false);
});
test('no id, no window; long titles are cut', () => {
  assert.equal(W.validate({ url: 'https://a.test/' }).ok, false);
  assert.equal(W.validate(null).ok, false);
  assert.equal(W.validate({ id: 'g', title: 'x'.repeat(500), url: 'https://a.test/' }).title.length, 120);
});
test('a hosted game may move around its own site only', () => {
  const g = { url: 'https://games.test/chess/index.html', host: 'wabc' };
  assert.equal(W.navAllowed('https://games.test/chess/level2.html', g), true);
  assert.equal(W.navAllowed('https://evil.test/', g), false);
  assert.equal(W.navAllowed('http://games.test/', g), false);          // a different scheme is a different origin
  assert.equal(W.navAllowed('jgl://app/index.html', g), false);        // never the launcher page
  assert.equal(W.navAllowed('nonsense', g), false);
});
test('an uploaded game may only show its own page', () => {
  const g = { url: '', host: 'wabc' };
  assert.equal(W.navAllowed('jgl://wabc/play.html', g), true);
  assert.equal(W.navAllowed('jgl://wxyz/play.html', g), false);
  assert.equal(W.navAllowed('jgl://app/index.html', g), false);
  assert.equal(W.navAllowed('https://games.test/', g), false);
});
test('the error page is plain text, safe to show', () => {
  const p = decodeURIComponent(W.errorPage('Could not <b>load</b> this game'));
  assert.ok(p.startsWith('data:text/html')); assert.ok(!/<b>/.test(p)); assert.ok(/Could not blload/.test(p.replace(/&/g, '')) || /Could not/.test(p));
});
test('the window shows the game name and cover, and only a clean small PNG is accepted as an icon', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal(W.cleanIcon(png), png);
  for (const bad of ['', null, 5, 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA AA', 'https://x.test/a.png', 'data:image/png;base64,' + 'A'.repeat(W.MAX_ICON)]) assert.equal(W.cleanIcon(bad), null, String(bad).slice(0, 30));
  assert.equal(W.validate({ id: 'g', title: 'Chess', icon: png, url: 'https://a.test/' }).icon, png);
  assert.equal(W.validate({ id: 'g', title: 'Chess', icon: 'javascript:1', url: 'https://a.test/' }).icon, null);
  assert.equal(W.validate({ id: 'g', html: '<p>x</p>', icon: png }).icon, png);
  assert.equal(W.cleanTitle('  Hi\u0000there  '), 'Hi there'); assert.equal(W.cleanTitle('', 'Fallback'), 'Fallback'); assert.equal(W.cleanTitle(undefined), 'Game');
});

test('the full-screen choice is carried through and only a real true counts', () => {
  assert.equal(W.validate({ id: 'a', url: 'https://x.test/g', fullscreen: true }).fullscreen, true);
  assert.equal(W.validate({ id: 'a', html: '<b>x</b>', fullscreen: true }).fullscreen, true);
  for (const v of [false, undefined, null, 'true', 1, {}]) assert.equal(W.validate({ id: 'a', url: 'https://x.test/g', fullscreen: v }).fullscreen, false, String(v));
});
