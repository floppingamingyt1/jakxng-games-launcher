// Pressing Play with a launch screen: what the page hands to the app, the picture it picks, repair, and offline.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { makeZip, sha } = require('./helpers'); const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };
const zipOf = f => makeZip(Object.entries(f).map(([name, data]) => ({ name, data })));
const zlib = require('zlib');
const png = (r, g, b) => {                                          // a solid 8x8 picture, so a test can tell which file a picture came from
  const chunk = (ty, d) => { const t = Buffer.concat([Buffer.from(ty), d]), len = Buffer.alloc(4); len.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(t) >>> 0); return Buffer.concat([len, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: 8 }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: 8 }, () => [r, g, b]).flat())])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
const RED = png(220, 30, 30), BLUE = png(30, 30, 220);

(async () => {
  const zs = { g1: zipOf({ 'index.html': 'one', 'big.bin': crypto.randomBytes(1_200_000) }), g2: zipOf({ 'index.html': 'two' }), g3: zipOf({ 'index.html': 'three' }), g4: zipOf({ 'index.html': 'four' }) };
  const mk = id => ({ id: id + '-b', game_id: id, version: '1.0.0', base_zip: id + '-1.0.0.zip', base_size: zs[id].length, base_sha256: sha(zs[id]), update_zip: null, entry: 'index.html', min_launcher: '0.1.0', published: true, created_at: '2026-12-01T00:00:00Z', notes: '' });
  const game = (id, title, extra) => ({ id, title, description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z', ...extra });
  const h = await harness({
    games: [game('g1', 'The Siege', { launch_check: 'files', launch_fullscreen: true, banner_path: 'g1/banner.jpg' }), game('g2', 'Second Game', { launch_check: 'screen', prescreen_path: 'g2/pre.jpg', banner_path: 'g2/banner.jpg' }),
      game('g3', 'Plain Game', {}), game('g4', 'No Art', { launch_check: 'screen' })],
    builds: ['g1', 'g2', 'g3', 'g4'].map(mk), files: Object.fromEntries(['g1', 'g2', 'g3', 'g4'].map(i => [i + '-1.0.0.zip', zs[i]]))
  });
  const { p } = h; const asked = [], blocked = { on: false };
  await p.route('https://img.test/**', r => { asked.push(r.request().url()); return blocked.on ? r.abort() : r.fulfill({ contentType: 'image/png', body: /pre\.jpg$/.test(r.request().url()) ? RED : BLUE, headers: { 'access-control-allow-origin': '*' } }); });
  const press = async id => { await p.locator(`[data-play="${id}"]`).first().click({ force: true }); await p.waitForTimeout(600); };
  const gotoLib = async () => { await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(400); };
  const installIt = async (id, title) => { await gotoLib(); await p.locator('.lc h3', { hasText: title }).click(); await p.waitForTimeout(450); await p.locator('dialog[open]').getByRole('button', { name: /^Install/ }).click();
    await h.until(i => window.jakxngApp.installed().then(a => a.some(x => x.id === i)), 15000).catch(() => {}); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
  const lastPlay = () => h.plays[h.plays.length - 1];
  const toastShown = () => p.evaluate(() => { const e = document.querySelector('#toast'); return e && e.classList.contains('show') ? e.innerText : ''; });
  const colourOf = a => p.evaluate(src => new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(i, 640, 360, 1, 1, 0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; r(d[0] > 150 && d[2] < 100 ? 'red' : d[2] > 150 && d[0] < 100 ? 'blue' : 'other'); }; i.src = src; }), a);
  const toastText = () => p.evaluate(() => (document.querySelector('#toast') || {}).innerText || '');

  for (const [id, title] of [['g1', 'The Siege'], ['g2', 'Second Game'], ['g3', 'Plain Game'], ['g4', 'No Art']]) await installIt(id, title);
  t('all four games installed', (await p.evaluate(() => window.jakxngApp.installed())).length === 4);

  await gotoLib(); await press('g3');
  t('a game with no launch settings starts as before: no pre-screen, no picture, not full screen', h.plays.length === 1 && lastPlay().launchCheck === 'off' && lastPlay().art === null && lastPlay().fullscreen === false);
  t('and no picture was fetched for it', asked.length === 0);
  await p.evaluate(() => window.__closedCb({ id: 'g3' })); await p.waitForTimeout(200);

  await press('g1');
  t('file check + full screen are passed on', lastPlay().id === 'g1' && lastPlay().launchCheck === 'files' && lastPlay().fullscreen === true);
  t('the picture is a 1280x720 jpeg made from the banner', await (async () => { const a = lastPlay().art; if (!/^data:image\/jpeg;base64,/.test(a || '')) return false; return p.evaluate(src => new Promise(r => { const i = new Image(); i.onload = () => r(i.naturalWidth === 1280 && i.naturalHeight === 720); i.onerror = () => r(false); i.src = src; }), a); })());
  t('it came from the banner file', asked.some(u => u.endsWith('covers/g1/banner.jpg')) && (await colourOf(lastPlay().art)) === 'blue');
  await p.evaluate(() => window.__closedCb({ id: 'g1' })); await p.waitForTimeout(200);

  asked.length = 0; await press('g2');
  t('pre-screen only is passed on, and not full screen', lastPlay().id === 'g2' && lastPlay().launchCheck === 'screen' && lastPlay().fullscreen === false);
  t('the custom pre-screen picture is used, not the banner', asked.some(u => u.endsWith('covers/g2/pre.jpg')) && (await colourOf(lastPlay().art)) === 'red');
  await p.evaluate(() => window.__closedCb({ id: 'g2' })); await p.waitForTimeout(200);

  await press('g4');
  t('with no picture and no banner the app still gets the launch screen, with no art', lastPlay().id === 'g4' && lastPlay().launchCheck === 'screen' && lastPlay().art === null);
  await p.evaluate(() => window.__closedCb({ id: 'g4' })); await p.waitForTimeout(200);

  // offline: the last good picture is kept
  blocked.on = true; await p.evaluate(() => { window.__t = 1; }); await p.reload(); await p.waitForTimeout(1800); await gotoLib(); await press('g1');
  t('offline, the picture from the last time is used', /^data:image\/jpeg;base64,/.test(lastPlay().art || '') && lastPlay().id === 'g1');
  await p.evaluate(() => window.__closedCb({ id: 'g1' })); await p.waitForTimeout(200); blocked.on = false;

  // the player closes the pre-screen: nothing starts, nothing is said
  const before = (await p.evaluate(() => window.__inserts || [])).length;
  await p.waitForTimeout(3200);                                       // let any earlier message fade
  h.setPlay({ ok: false, cancelled: true }); await press('g1');
  t('closing the pre-screen starts nothing and shows no error', (await toastShown()) === '' && (await p.evaluate(() => (window.__inserts || []).length)) === before);

  // repair: the app reports files that are bad; the page asks for exactly those files again
  const gameDir = path.join(h.gamesDir, 'g1', 'current'); fs.writeFileSync(path.join(gameDir, 'index.html'), 'ONE');           // same size, edited
  const dlBefore = h.calls.length; h.srv.seen && (h.srv.seen.bytes = 0);
  h.setPlay({ ok: false, repair: ['index.html'], message: 'Repairing the game files.' }); await press('g1');
  const add = h.calls.slice(dlBefore).find(c => c[0] === 'add');
  t('it asks the download manager to repair just that file', !!add && JSON.stringify(add[1].repair) === '["index.html"]' && add[1].update === true && add[1].id === 'g1');
  t('the repair runs and the file is back', await h.until(() => true, 100) && await (async () => { for (let i = 0; i < 100; i++) { if (fs.readFileSync(path.join(gameDir, 'index.html'), 'utf8') === 'one') return true; await p.waitForTimeout(100); } return false; })());
  t('it downloaded a small part of the game, not all of it', !h.srv.seen || h.srv.seen.bytes < zs.g1.length * 0.5);
  await p.waitForTimeout(600);
  t('the toast says repaired', /repaired/i.test(await toastText()) || await p.evaluate(() => /repaired/i.test(document.body.innerText)));
  t('a repair is not logged as an install or an update', await p.evaluate(() => !(window.__inserts || []).some(r => r[0] === 'launcher_installs' && r[1].game_id === 'g1' && r[1].kind === 'update')));

  // repair is refused when offline
  h.setPlay({ ok: false, repair: ['index.html'] }); await p.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
  const c2 = h.calls.length; await press('g1');
  t('offline, a repair is not attempted and the player is told', h.calls.length === c2 && /offline/i.test(await toastText()));
  await p.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }));

  // a plain failure still shows its message
  h.setPlay({ ok: false, message: 'Could not start the game.' }); await press('g1');
  t('an ordinary failure still shows its message', /Could not start/.test(await toastText()));

  t('no page errors', h.errs.length === 0); if (h.errs.length) console.log(h.errs);
  console.log(`\n${ok} passed, ${bad} failed`); await h.close(); process.exit(bad ? 1 : 0);
})();
