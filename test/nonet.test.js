const test = require('node:test'), assert = require('node:assert/strict');
const { makeGuard, BLOCK } = require('../nonet');
const ask = (g, details) => { let r; g.handler(details, x => { r = x; }); return r; };

test('requests from a listed window are cancelled, others pass', () => {
  const g = makeGuard(); g.add(7);
  assert.deepEqual(ask(g, { webContentsId: 7, url: 'https://example.com/a.js' }), { cancel: true });
  assert.deepEqual(ask(g, { webContentsId: 8, url: 'https://example.com/a.js' }), { cancel: false });
});
test('removing a window lets its requests through again', () => {
  const g = makeGuard(); g.add(3); g.remove(3);
  assert.deepEqual(ask(g, { webContentsId: 3 }), { cancel: false }); assert.equal(g.size, 0);
});
test('a request with no window id is never cancelled (the launcher itself, workers)', () => {
  const g = makeGuard(); g.add(1);
  assert.deepEqual(ask(g, { url: 'https://x.test/' }), { cancel: false });
  assert.deepEqual(ask(g, {}), { cancel: false });
  assert.deepEqual(ask(g, undefined), { cancel: false });
});
test('only whole numbers are accepted as window ids', () => {
  const g = makeGuard(); g.add('5'); g.add(null); g.add(NaN); g.add(2.5); assert.equal(g.size, 0);
});
test('the blocked address list covers web pages and sockets but not the game\'s own jgl files', () => {
  assert.ok(BLOCK.includes('https://*/*') && BLOCK.includes('http://*/*') && BLOCK.includes('wss://*/*') && BLOCK.includes('ws://*/*'));
  assert.ok(!BLOCK.some(p => /jgl|file|data|blob/.test(p)));
});
