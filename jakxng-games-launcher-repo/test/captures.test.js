const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const C = require('../captures');
const root = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jglc-'));

test('names are made safe', () => {
  assert.equal(C.safeName('The Siege'), 'The Siege'); assert.equal(C.safeName('a/b\\c:d*e?'), 'a b c d e'); assert.equal(C.safeName('...'), 'Game'); assert.equal(C.safeName('CON'), 'Game'); assert.equal(C.safeName(''), 'Game'); assert.equal(C.safeName('x'.repeat(200)).length, 60); assert.equal(C.safeName('  Hi.  '), 'Hi');
});
test('file names carry the date and never overwrite', async () => {
  const r = root(), d = new Date(2026, 11, 10, 8, 5, 9);
  const a = await C.save(r, 'The Siege', Buffer.from('1'), { date: d }), b = await C.save(r, 'The Siege', Buffer.from('2'), { date: d });
  assert.equal(a.file, 'The Siege - 2026-12-10 08.05.09.png'); assert.equal(b.file, 'The Siege - 2026-12-10 08.05.09 (2).png');
  assert.equal(fs.readFileSync(a.path, 'utf8'), '1'); assert.equal(fs.readFileSync(b.path, 'utf8'), '2'); assert.equal(a.kind, 'image');
});
test('a hostile game name cannot leave the folder', async () => {
  const r = root(), s = await C.save(r, '../../evil', Buffer.from('x'));
  assert.ok(path.resolve(s.path).startsWith(path.resolve(r) + path.sep)); assert.ok(!fs.existsSync(path.join(r, '..', 'evil')));
});
test('list: newest first, only pictures and videos, with addresses', async () => {
  const r = root(); await C.save(r, 'A', Buffer.from('a'), { date: new Date(2026, 0, 1) }); await new Promise(x => setTimeout(x, 15)); const b = await C.save(r, 'B', Buffer.from('bb'), { date: new Date(2026, 0, 2), ext: '.webm' });
  fs.writeFileSync(path.join(r, 'A', 'notes.txt'), 'x'); fs.writeFileSync(path.join(r, 'loose.png'), 'x');
  const l = await C.list(r); assert.deepEqual(l.map(x => x.game), ['B', 'A']); assert.equal(l[0].kind, 'video'); assert.match(l[0].url, /^jgl:\/\/captures\/B\//); assert.equal(l[0].size, 2);
  assert.deepEqual(await C.list(path.join(r, 'missing')), []);
});
test('resolve refuses anything that is not a plain file name inside a game folder', async () => {
  const r = root(); const s = await C.save(r, 'G', Buffer.from('x'));
  assert.equal(C.resolve(r, 'G', s.file), s.path);
  for (const [g, f] of [['..', 'a.png'], ['G', '../a.png'], ['G/..', 'a.png'], ['G', '..\\a.png'], ['G', 'a.txt'], ['G', ''], ['', 'a.png'], ['G', 'a.png\0'], [null, 'a.png'], ['G', '.']])
    assert.equal(C.resolve(r, g, f), null, JSON.stringify([g, f]));
});
test('remove deletes the file and an empty folder, but not other files', async () => {
  const r = root(), a = await C.save(r, 'G', Buffer.from('1'), { date: new Date(2026, 0, 1) }), b = await C.save(r, 'G', Buffer.from('2'), { date: new Date(2026, 0, 2) });
  assert.equal(await C.remove(r, 'G', a.file), true); assert.ok(fs.existsSync(b.path)); assert.ok(!fs.existsSync(a.path));
  assert.equal(await C.remove(r, 'G', b.file), true); assert.ok(!fs.existsSync(path.join(r, 'G')));
  assert.equal(await C.remove(r, 'G', 'nope.png'), false); assert.equal(await C.remove(r, '..', 'x.png'), false);
});
