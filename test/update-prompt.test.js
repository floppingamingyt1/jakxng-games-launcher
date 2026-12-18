// The update prompt before play, "Play without internet", and Check for updates in the three-dots menu.
const crypto = require('crypto');
const { makeZip, sha } = require('./helpers'); const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };
const zipOf = f => makeZip(Object.entries(f).map(([name, data]) => ({ name, data })));

(async () => {
  const z1 = zipOf({ 'index.html': 'one' }), zNew = zipOf({ 'index.html': 'two', 'big.bin': crypto.randomBytes(3_000_000) }), z2 = zipOf({ 'index.html': 'other' });
  const mk = (game, version, name, z) => ({ id: game + version, game_id: game, version, base_zip: name, base_size: z.length, base_sha256: sha(z), update_zip: null, entry: 'index.html', min_launcher: '0.1.0', published: true, created_at: '2026-12-01' });
  const game = (id, title) => ({ id, title, description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z' });
  const b1 = mk('g1', '1.0.0', 'g1-1.0.0.zip', z1), b11 = mk('g1', '1.1.0', 'g1-1.1.0.zip', zNew), b2 = mk('g2', '1.0.0', 'g2-1.0.0.zip', z2);
  const h = await harness({ games: [game('g1', 'The Siege'), game('g2', 'Second Game')], builds: [b1, b2], files: { 'g1-1.0.0.zip': z1, 'g1-1.1.0.zip': zNew, 'g2-1.0.0.zip': z2 }, srvOpts: { chunkDelay: 160 } });
  const { p } = h;
  const dialog = () => p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.innerText : ''; });
  const btn = async name => { await p.locator('dialog[open] button', { hasText: name }).click(); await p.waitForTimeout(350); };
  const menuItems = () => p.evaluate(() => [...document.querySelectorAll('#menu [data-m]')].map(x => x.textContent.trim()));
  const closed = async id => { await p.evaluate(i => window.__closedCb && window.__closedCb({ id: i }), id); await p.waitForTimeout(200); };
  const pressPlay = async id => { await p.locator(`[data-play="${id}"]`).first().click({ force: true }); await p.waitForTimeout(450); };
  const openMenu = async id => { await p.locator(`[data-menu="${id}"]`).first().click({ force: true }); await p.waitForTimeout(250); };
  const gotoLib = async () => { await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(400); };

  // install the Siege for real
  await gotoLib(); await p.locator('.card h3', { hasText: 'The Siege' }).click(); await p.waitForTimeout(450);
  await p.getByRole('button', { name: /^Install/ }).click();
  t('the install finishes', await h.until(() => window.jakxngApp.installed().then(a => a.some(x => x.id === 'g1')), 15000));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  await gotoLib(); await pressPlay('g1');
  t('an up-to-date game starts at once, with the internet on', h.plays.length === 1 && h.plays[0].offline === false && (await dialog()) === '');
  await closed('g1');

  // a newer build appears: swap the pretend database and reload
  await p.evaluate(dd => sessionStorage.setItem('__d', JSON.stringify(dd)), { ...h.data, game_builds: [b1, b11, b2] });
  await p.reload(); await p.waitForTimeout(1800); await gotoLib();

  await pressPlay('g1'); let d = await dialog();
  t('an out-of-date game asks first, naming the new version and the cost of not updating', /The Siege has an update/.test(d) && /Version 1\.1\.0 is ready/.test(d) && /You have 1\.0\.0/.test(d) && /no internet access/.test(d));
  t('the prompt offers Update now, Play without internet and Cancel', /Update now/.test(d) && /Play without internet/.test(d) && /Cancel/.test(d));
  t('nothing started while the prompt is open', h.plays.length === 1);
  await p.screenshot({ path: '/tmp/claude-0/shots/upd-prompt.png' });
  await btn('Cancel');
  t('Cancel closes it and starts nothing', (await dialog()) === '' && h.plays.length === 1);

  await pressPlay('g1'); await btn('Play without internet');
  t('Play without internet starts the game with no internet', h.plays.length === 2 && h.plays[1].offline === true && h.plays[1].id === 'g1');
  t('and it tells the player so', /Playing without the update/.test(await h.text()));
  // the game window is now open: pressing Play again just shows it, with no prompt
  await pressPlay('g1');
  t('an already-open game is shown again with no prompt', (await dialog()) === '' && h.plays.length === 3 && h.plays[2].offline === false);
  await closed('g1');

  // the three-dots menu, while the update is waiting
  await openMenu('g1'); let items = await menuItems();
  t('an installed game has Check for updates in its three-dots menu, right under Play', items[0] === 'Play' && items[1] === 'Check for updates');
  await p.screenshot({ path: '/tmp/claude-0/shots/upd-menu.png' });
  await p.locator('#menu [data-m]', { hasText: 'Check for updates' }).click(); await p.waitForTimeout(800);
  d = await dialog();
  t('checking finds the newer version and offers it', /The Siege has an update/.test(d) && /Version 1\.1\.0 is ready/.test(d) && /Update now/.test(d));
  await btn('Cancel');

  // update now
  const addsBefore = h.calls.filter(c => c[0] === 'add').length;
  await pressPlay('g1'); await btn('Update now');
  const adds = h.calls.filter(c => c[0] === 'add');
  t('Update now starts the update download and does not start the game', adds.length === addsBefore + 1 && adds[adds.length - 1][1].update === true && adds[adds.length - 1][1].version === '1.1.0' && h.plays.length === 3);
  await p.waitForTimeout(500);
  await pressPlay('g1'); d = await dialog();
  t('while it is downloading the prompt says so and has no Update now', /downloading now/.test(d) && !/Update now/.test(d) && /Play without internet/.test(d));
  await btn('Cancel');
  t('the update finishes', await h.until(() => window.jakxngApp.installed().then(a => a.some(x => x.id === 'g1' && x.version === '1.1.0')), 20000));
  await p.waitForTimeout(600);
  await pressPlay('g1');
  t('once updated, the game starts at once with the internet on', (await dialog()) === '' && h.plays.length === 4 && h.plays[3].offline === false);
  await closed('g1');

  await openMenu('g1'); await p.locator('#menu [data-m]', { hasText: 'Check for updates' }).click(); await p.waitForTimeout(800);
  t('when nothing is newer it says the game is up to date', /The Siege is up to date \(version 1\.1\.0\)/.test(await h.text()) && (await dialog()) === '');

  await p.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); });
  await openMenu('g1'); await p.locator('#menu [data-m]', { hasText: 'Check for updates' }).click(); await p.waitForTimeout(400);
  t('offline, it says it cannot check', /offline, so I can't check/.test(await h.text()));
  await p.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => true, configurable: true }); });

  await gotoLib(); await openMenu('g2'); items = await menuItems();
  t('a game that is not installed has no Check for updates item', items.length > 0 && !items.includes('Check for updates'));

  t('no page errors', h.errs.length === 0); if (h.errs.length) console.log(h.errs);
  console.log(`\n${ok} passed, ${bad} failed`); await h.close(); process.exit(bad ? 1 : 0);
})();
