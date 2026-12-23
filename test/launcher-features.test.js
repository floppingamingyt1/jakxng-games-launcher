// Check files, per-game launch options, automatic game updates, and update notes (desktop launcher page).
const { makeZip, sha } = require('./helpers'); const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
const zipOf = f => makeZip(Object.entries(f).map(([name, data]) => ({ name, data })));
(async () => {
  const zs = { g1: zipOf({ 'index.html': 'one' }), g2: zipOf({ 'index.html': 'two' }) };
  const mk = id => ({ id: id + '-b', game_id: id, version: '1.0.0', base_zip: id + '-1.0.0.zip', base_size: zs[id].length, base_sha256: sha(zs[id]), update_zip: null, entry: 'index.html', min_launcher: '0.0.1', published: true, notes: '', created_at: '2026-12-01T00:00:00Z' });
  const game = (id, title, extra) => ({ id, title, description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z', ...extra });
  const h = await harness({ games: [game('g1', 'The Siege', { launch_fullscreen: true }), game('g2', 'Second Game', {})], builds: ['g1', 'g2'].map(mk), files: { 'g1-1.0.0.zip': zs.g1, 'g2-1.0.0.zip': zs.g2 } });
  const { p } = h;
  const gotoLib = async () => { await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(400); };
  const ids = { 'The Siege': 'g1', 'Second Game': 'g2' };
  const open = async title => { await p.keyboard.press('Escape'); await gotoLib(); await p.locator(`[data-menu="${ids[title]}"]`).first().click(); await p.waitForTimeout(300); await p.getByText('Details', { exact: true }).click(); await p.waitForTimeout(500); };
  const toastText = () => p.evaluate(() => (document.querySelector('#toast') || {}).innerText || '');
  const install = async (id, title) => { await gotoLib(); await p.locator('.lc h3', { hasText: title }).click(); await p.waitForTimeout(450); await p.locator('dialog[open]').getByRole('button', { name: /^Install/ }).click(); await h.until(i => window.jakxngApp.installed().then(a => a.some(x => x.id === i)), 15000).catch(() => {}); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.waitForTimeout(300); };
  await install('g1', 'The Siege'); await install('g2', 'Second Game');
  t('both games installed', (await p.evaluate(() => window.jakxngApp.installed())).length === 2);

  // ---- Check files
  await open('The Siege');
  t('an installed game has a Check files button', await p.getByRole('button', { name: 'Check files' }).count() === 1);
  await p.getByRole('button', { name: 'Check files' }).click(); await p.waitForTimeout(400);
  t('a clean check says all files are fine and asked the app once', /All 5 files are fine/.test(await toastText()) && (await p.evaluate(() => window.__verifyCalls)).join() === 'g1', await toastText());
  await p.evaluate(() => { window.__verifyRes = { ok: true, clean: false, state: 'problems', total: 5, badCount: 2, bad: ['index.html', 'data/a.bin'] }; });
  const before = h.calls.filter(c => c[0] === 'add').length;
  await p.getByRole('button', { name: 'Check files' }).click(); await p.waitForTimeout(400);
  t('damaged files offer a repair with the count', await p.evaluate(() => /2 files need fixing/.test(document.body.innerText) && /Repair now/.test(document.body.innerText)));
  await p.getByRole('button', { name: 'Repair now' }).click(); await p.waitForTimeout(800);
  const add = h.calls.filter(c => c[0] === 'add').slice(before)[0];
  t('Repair now downloads only the listed files', add && add[1].id === 'g1' && JSON.stringify(add[1].repair) === JSON.stringify(['index.html', 'data/a.bin']), add);
  await open('The Siege');
  await p.evaluate(() => { window.__verifyRes = { ok: false, message: 'Close the game first, then check its files.' }; });
  await p.getByRole('button', { name: 'Check files' }).click().catch(() => {}); await p.waitForTimeout(400);
  t('a refusal from the app is shown in plain words', /Close the game first/.test(await toastText()), await toastText());
  await p.evaluate(() => { window.__verifyRes = { ok: true, clean: true, state: 'no_list', total: 0, badCount: 0, bad: [] }; });
  await p.getByRole('button', { name: 'Check files' }).click().catch(() => {}); await p.waitForTimeout(400);
  t('a game with no saved file list says so', /no saved file list/.test(await toastText()), await toastText());
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // ---- Launch options
  await open('The Siege');
  t('launch options show the game default (fullscreen)', await p.evaluate(() => /Use the game's setting \(fullscreen\)/.test(document.querySelector('#loFs').selectedOptions[0].textContent)));
  await p.selectOption('#loFs', 'off'); await p.waitForTimeout(200);
  t('choosing Always in a window is saved on this computer', await p.evaluate(() => JSON.parse(localStorage.getItem('prefs')).gopt.g1 === 'off'));
  await p.getByRole('button', { name: 'Play', exact: true }).click(); await p.waitForTimeout(700);
  t('...and Play now opens it in a window even though the game says fullscreen', h.plays.length === 1 && h.plays[0].id === 'g1' && h.plays[0].fullscreen === false, h.plays);
  await p.evaluate(() => window.__closedCb({ id: 'g1' })); await p.waitForTimeout(200);
  await open('Second Game'); await p.selectOption('#loFs', 'on'); await p.getByRole('button', { name: 'Play', exact: true }).click(); await p.waitForTimeout(700);
  t('Always fullscreen opens a normal game fullscreen', h.plays.length === 2 && h.plays[1].id === 'g2' && h.plays[1].fullscreen === true, h.plays[1]);
  await p.evaluate(() => window.__closedCb({ id: 'g2' })); await p.waitForTimeout(200);
  await open('The Siege'); await p.selectOption('#loFs', 'def'); await p.getByRole('button', { name: 'Play', exact: true }).click(); await p.waitForTimeout(700);
  t('back to the game setting goes fullscreen again, and the saved choice is cleared', h.plays[2].fullscreen === true && await p.evaluate(() => !JSON.parse(localStorage.getItem('prefs')).gopt.g1), h.plays[2]);
  await p.evaluate(() => window.__closedCb({ id: 'g1' })); await p.waitForTimeout(200);

  // ---- Automatic game updates
  await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(200);
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(500); await p.locator('[data-st="launcher"]').click(); await p.waitForTimeout(300);
  t('there is an Update my games automatically switch, off by default', await p.evaluate(() => { const s = document.getElementById('setAutoGames'); return !!s && s.checked === false; }));
  await p.locator('label:has(#setAutoGames)').click().catch(async () => { await p.evaluate(() => document.getElementById('setAutoGames').click()); }); await p.waitForTimeout(300);
  t('turning it on is saved as autoUpdateGames', await p.evaluate(() => (window.__setLog || []).some(x => x.autoUpdateGames === true)));
  await p.evaluate(() => { window.__setLog = []; window.__settings.autoUpdateGames = false; });
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const adds = () => h.calls.filter(c => c[0] === 'add').length, a0 = adds();
  const swapped = { ...h.data, game_builds: h.data.game_builds.map(b => (b.game_id === 'g2' ? { ...b, version: '1.1.0' } : b)) };
  await p.evaluate(dd => sessionStorage.setItem('__d', JSON.stringify(dd)), swapped);
  await p.reload(); await p.waitForTimeout(2500);
  t('with the switch off, a newer version is not downloaded', adds() === a0);
  await p.evaluate(() => sessionStorage.setItem('__s', JSON.stringify({ autoUpdateGames: true })));
  await p.reload(); await p.waitForTimeout(2500);
  const last = h.calls.filter(c => c[0] === 'add').pop();
  t('with it on, opening the launcher downloads the newer game by itself (only that game, once)', adds() === a0 + 1 && last[1].id === 'g2' && last[1].version === '1.1.0', last);
  await h.until(() => window.jakxngApp.installed().then(a => a.some(x => x.id === 'g2' && x.version === '1.1.0')), 15000).catch(() => {});
  t('the game really updated to 1.1.0 and the other was left alone', await p.evaluate(() => window.jakxngApp.installed().then(a => a.find(x => x.id === 'g2').version === '1.1.0' && a.find(x => x.id === 'g1').version === '1.0.0')));
  t('no page errors', h.errs.length === 0, h.errs);
  await h.close();
  console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
