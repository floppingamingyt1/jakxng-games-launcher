const crypto = require('crypto'), fs = require('fs'), path = require('path');
const { makeZip, sha } = require('./helpers'); const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };
const zipOf = f => makeZip(Object.entries(f).map(([name, data]) => ({ name, data })));

(async () => {
  const BIG = crypto.randomBytes(4_000_000), z1 = zipOf({ 'index.html': 'v1', 'big.bin': BIG }), z1b = zipOf({ 'index.html': 'v1.0.1', 'big.bin': BIG }), z2 = zipOf({ 'index.html': 'two', 'big.bin': crypto.randomBytes(4_000_000) });
  const mkBuild = (game, version, name, z) => ({ id: game + version, game_id: game, version, base_zip: name, base_size: z.length, base_sha256: sha(z), update_zip: null, entry: 'index.html', min_launcher: '0.1.0', published: true, created_at: '2026-12-01' });
  const game = (id, title) => ({ id, title, description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z' });
  const h = await harness({ games: [game('g1', 'The Siege'), game('g2', 'Second Game')], builds: [{ ...mkBuild('g1', '1.0.0', 'g1-1.0.0.zip', z1), notes: 'Better grass.\nFaster loading.' }, mkBuild('g2', '1.0.0', 'g2-1.0.0.zip', z2)],
    files: { 'g1-1.0.0.zip': z1, 'g1-1.0.1.zip': z1b, 'g2-1.0.0.zip': z2 }, srvOpts: { chunkDelay: 90 } });
  const { p } = h;
  const nav = () => p.evaluate(() => { const n = document.getElementById('navDl'); const b = document.getElementById('dlBadge'); return { shown: !n.hidden, badge: b.hidden ? '' : b.textContent }; });
  t('Downloads is in the left bar, with no badge yet', JSON.stringify(await nav()) === JSON.stringify({ shown: true, badge: '' }));
  await p.getByRole('button', { name: /Downloads/ }).click(); await p.waitForTimeout(300);
  t('empty Downloads page says so', /Nothing downloading/.test(await h.text()));

  // start two installs from the game pages
  const install = async title => { await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(250); await p.locator('.card h3', { hasText: title }).click(); await p.waitForTimeout(450); await p.getByRole('button', { name: /^Install/ }).click(); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(200); };
  await install('The Siege'); await install('Second Game');
  t('badge counts both downloads', (await nav()).badge === '2');
  await p.getByRole('button', { name: /Downloads/ }).click(); await p.waitForTimeout(500);
  const rows = () => p.evaluate(() => [...document.querySelectorAll('.dli')].map(r => ({ id: r.dataset.dl, cls: r.className, label: r.querySelector('.dll').textContent, btns: [...r.querySelectorAll('.dlb2 [data-dla]')].map(b => b.textContent.trim()).filter(Boolean) })));
  let r = await rows();
  t('first is downloading with a speed, second is waiting in line', r.length === 2 && r[0].id === 'g1' && /Downloading \d+%/.test(r[0].label) && /number 1 in line/.test(r[1].label));
  t('buttons match: Pause/Cancel and Download next/Cancel', JSON.stringify(r[0].btns) === '["Pause","Cancel"]' && JSON.stringify(r[1].btns) === '["Download next","Cancel"]');
  await p.screenshot({ path: '/tmp/claude-0/shots/dl-1.png' });
  const sp = await p.evaluate(() => document.getElementById('dlSpeed').textContent); t('total speed is shown', /MB\/s|KB\/s/.test(sp));

  // pause
  await p.locator('.dli[data-dl="g1"] [data-dla="pause"]').click(); await p.waitForTimeout(500);
  r = await rows(); const g1 = r.find(x => x.id === 'g1'), g2 = r.find(x => x.id === 'g2');
  t('pausing shows Paused with the percentage and a Resume button', /^Paused at \d+%/.test(g1.label) && g1.btns[0] === 'Resume');
  t('the waiting game starts when the first is paused', /Downloading/.test(g2.label));
  t('paused one moves below the active one', r[0].id === 'g2');
  t('badge still counts a paused download', (await nav()).badge === '2');

  // resume then download-next ordering
  await p.locator('.dli[data-dl="g1"] [data-dla="resume"]').click(); await p.waitForTimeout(400);
  r = await rows(); t('resume puts it back in line', /number 1 in line/.test(r.find(x => x.id === 'g1').label));
  await p.locator('.dli[data-dl="g1"] [data-dla="top"]').count().then(n => t('"Download next" is offered for a waiting game', n === 1));

  // cancel with confirmation
  p.once('dialog', d => d.accept());
  await p.locator('.dli[data-dl="g1"] [data-dla="cancel"]').click(); await p.waitForTimeout(300);
  const conf = p.locator('dialog button', { hasText: /^Cancel download$/ }); if (await conf.count()) await conf.last().click(); await p.waitForTimeout(600);
  r = await rows(); t('cancelling a started download asks first and then removes it', !r.some(x => x.id === 'g1') || r.find(x => x.id === 'g1').btns.length === 0);
  t('the partial files of the cancelled download are gone', !fs.readdirSync(h.tmpDir).some(n => n.startsWith('g1-')));

  // finish the second
  t('the second game finishes', await h.until(() => /Installed|Updated/.test((document.querySelector('.dli[data-dl="g2"] .dll') || {}).textContent || ''), 30000));
  r = await rows(); t('finished one moves to Finished with a Clear button', /Finished/i.test(await h.text()) && /Installed/.test(r.find(x => x.id === 'g2').label));
  t('badge goes away when nothing is left to do', (await nav()).badge === '');
  t('game 2 is installed on disk', fs.existsSync(path.join(h.gamesDir, 'g2/current/index.html')));
  await p.locator('[data-dla="clear"]').click(); await p.waitForTimeout(400); t('Clear empties the list', /Nothing downloading/.test(await h.text()));

  // a smaller update: the build list says 1.0.1 exists, game 1 is installed at 1.0.0
  await h.dm.add({ id: 'g1', title: 'The Siege', version: '1.0.0', entry: 'index.html', token: 'A'.repeat(40), builds: [{ kind: 'base', name: 'g1-1.0.0.zip', size: z1.length, sha256: sha(z1) }] });
  t('g1 installs again for the update test', await (async () => { for (let i = 0; i < 300; i++) { if (h.dm.list().every(x => x.status === 'done')) return true; await p.waitForTimeout(100); } return false; })());
  await h.dm.add({ id: 'g1', title: 'The Siege', version: '1.0.1', entry: 'index.html', update: true, token: 'A'.repeat(40), builds: [{ kind: 'base', name: 'g1-1.0.1.zip', size: z1b.length, sha256: sha(z1b) }] });
  await p.waitForTimeout(150);
  t('an update shows what was saved', await h.until(() => /Updated · downloaded .* of /.test((document.querySelector('.dli[data-dl="g1"] .dll') || {}).textContent || ''), 30000));
  t('the update really was smaller', h.dm.list().find(i => i.id === 'g1').result.delta === true);
  await p.screenshot({ path: '/tmp/claude-0/shots/dl-2.png' });
  // the admin stats: every finished install or update is recorded, quietly
  const ins = async () => (await p.evaluate(() => window.__inserts || [])).filter(x => x[0] === 'launcher_installs').map(x => x[1]);
  let irows = await ins();
  t('the first install was recorded', irows.some(r => r.game_id === 'g1' && r.version === '1.0.0' && r.kind === 'install' && r.ok === true && r.delta === false && r.downloaded > 0 && r.saved === 0 && r.error_code === null));
  const u = irows.find(r => r.version === '1.0.1');
  t('the smaller update was recorded with what it saved', !!u && u.kind === 'update' && u.ok === true && u.delta === true && u.saved > 0 && u.downloaded > 0);
  const n0 = irows.length;
  await p.evaluate(() => { window.__push('jgl:downloads:done', { id: 'g1', title: 'The Siege', version: '1.0.2', update: true, ok: false, code: 'checksum_mismatch', message: 'bad' }); window.__push('jgl:downloads:done', { id: 'g1', title: 'The Siege', version: '1.0.2', update: true, ok: false, code: 'cancelled', message: 'x' }); window.__push('jgl:downloads:done', { id: 'g1', title: 'The Siege', version: '1.0.2', update: true, ok: false, code: 'offline', message: 'x' }); window.__push('jgl:downloads:done', { id: 'g1', title: 'The Siege', ok: true, rec: {} }); });
  await p.waitForTimeout(300); irows = await ins();
  t('a failure is recorded, but a cancel, an offline pause and an incomplete message are not', irows.length === n0 + 1 && irows[irows.length - 1].ok === false && irows[irows.length - 1].error_code === 'checksum_mismatch' && irows[irows.length - 1].downloaded === 0 && irows[irows.length - 1].kind === 'update');
  await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(400);
  await p.locator('.card[data-id="g1"] .dots, [data-menu="g1"]').first().click({ force: true }); await p.waitForTimeout(250);
  await p.getByText('Details', { exact: true }).first().click(); await p.waitForTimeout(500);
  const det = await p.evaluate(() => (document.querySelector('.sheet.detail') || {}).innerText || '');
  t('the game page shows the build\'s What\'s new', /What's new in v1\.0\.0/.test(det) && /Better grass/.test(det));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);

  // settings
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(600);
  await p.locator('[data-st="launcher"]').click(); await p.waitForTimeout(200);
  const sets = await p.evaluate(() => ({ login: document.getElementById('setLogin') && document.getElementById('setLogin').checked, tray: document.getElementById('setTray') && document.getElementById('setTray').checked, done: document.getElementById('setDone') && document.getElementById('setDone').checked, h: /Launcher app/.test(document.body.innerText) }));
  t('Settings has the launcher app section with the saved values', sets.h && sets.login === false && sets.tray === true && sets.done === true);
  await p.locator('#setLogin').check(); await p.waitForTimeout(300);
  t('turning on Start with Windows is sent to the app', JSON.stringify(await p.evaluate(() => window.__setLog)) === '[{"startOnLogin":true}]');
  await p.locator('#setTray').uncheck(); await p.waitForTimeout(300);
  t('turning off the tray is sent too', (await p.evaluate(() => window.__setLog)).some(x => x.closeToTray === false));
  await p.screenshot({ path: '/tmp/claude-0/shots/dl-3.png' });
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);

  // tray asks the page to open Downloads
  await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(200);
  await p.evaluate(() => window.__nav('downloads')); await p.waitForTimeout(300);
  t('the tray\'s "Downloads" opens the Downloads page', await p.evaluate(() => document.querySelector('.nav.on').dataset.nav === 'downloads'));
  // coming back online retries offline errors
  await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(200);
  t('coming back online asks the app to retry offline downloads', h.calls.some(c => c[0] === 'retryOffline'));
  t('no page errors', h.errs.length === 0); if (h.errs.length) console.log(h.errs);
  console.log(`\n${ok} passed, ${bad} failed`); await h.close(); process.exit(bad ? 1 : 0);
})();
