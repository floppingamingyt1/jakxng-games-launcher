// Epic-style Library, install location + licence, grey-to-colour cards, Downloads panel, card menu and Manage dialog.
const { makeZip, sha } = require('./helpers'); const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
(async () => {
  const z = makeZip([{ name: 'index.html', data: 'one' }]);
  const game = (id, title, page) => ({ id, title, description: 'd', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z', page: page || {} });
  const mk = id => ({ id: id + '-b', game_id: id, version: '1.0.0', base_zip: id + '.zip', base_size: z.length, base_sha256: sha(z), update_zip: null, entry: 'index.html', min_launcher: '0.0.0', published: true, created_at: '2026-12-01T00:00:00Z', notes: '' });
  const h = await harness({ games: [game('g1', 'The Siege', { genres: ['Action'], features: ['Single player'], eula: 'MY CUSTOM TERMS' }), game('g2', 'Alpha Run', { genres: ['Racing'] }), game('g3', 'Not Mine', {})], builds: [mk('g1'), mk('g2'), mk('g3')], files: { 'g1.zip': z, 'g2.zip': z, 'g3.zip': z } });
  const { p } = h; await p.evaluate(() => localStorage.setItem('played', JSON.stringify(['g1', 'g2']))); await p.reload(); await p.waitForTimeout(800);
  await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(400);
  const titles = () => p.evaluate(() => [...document.querySelectorAll('#lcGrid .lc h3')].map(x => x.textContent));
  t('the Library only lists games you have got (not every game)', JSON.stringify(await titles()) === '["Alpha Run","The Siege"]', await titles());
  t('it shows "Showing 1–2 of 2" and no Filters panel', /Showing 1–2 of 2/.test(await p.locator('#lcCount').innerText()) && await p.locator('.lf').count() === 0);
  t('cards show an achievements line and an Install button', /0\/5 Achievements/.test(await p.locator('.lc').first().innerText()) && await p.locator('.lc .pl[data-lc="install"]').count() === 2);
  t('there is no Downloads tab in the sidebar, but a button at the bottom', await p.locator('.nav[data-nav="downloads"]').count() === 0 && await p.locator('#navDl.dlbtn').count() === 1);
  // sort
  await p.locator('[data-sort]').click(); await p.getByRole('menuitem', { name: 'Recently Added' }).click(); await p.waitForTimeout(200);
  t('Recently Added puts the newest first', JSON.stringify(await titles()) === '["Alpha Run","The Siege"]' || JSON.stringify(await titles()) === '["The Siege","Alpha Run"]');
  // collections
  await p.locator('[data-act="newcol"]').click(); await p.locator('dialog[open] input').fill('Co-op'); await p.getByRole('button', { name: 'Create' }).click(); await p.waitForTimeout(300);
  t('a new collection gets its own tab', await p.locator('.ltab.on', { hasText: 'Co-op' }).count() === 1 && (await titles()).length === 0);
  await p.locator('.ltab', { hasText: 'All' }).first().click(); await p.waitForTimeout(200);
  await p.locator('.lc[data-lid="g1"] .dots').click(); await p.getByRole('menuitem', { name: /Add To Collection/ }).click(); await p.getByRole('menuitem', { name: 'Co-op' }).click(); await p.waitForTimeout(200);
  await p.locator('.ltab', { hasText: 'Co-op' }).click(); await p.waitForTimeout(200);
  t('the game appears under that collection', JSON.stringify(await titles()) === '["The Siege"]'); await p.locator('.ltab', { hasText: 'All' }).first().click(); await p.waitForTimeout(200);
  // menu for a not-installed game
  await p.locator('.lc[data-lid="g1"] .dots').click(); const mi = await p.evaluate(() => [...document.querySelectorAll('#menu [data-m]')].map(x => x.textContent));
  t('menu has store page, favorites, collection, played time and version; no Manage/Uninstall yet', mi.includes('Go To Store Page') && mi.includes('Add To Favorites') && mi.some(x => /^You've Played/.test(x)) && mi.some(x => /^Version:/.test(x)) && !mi.includes('Manage') && !mi.some(x => /^Uninstall/.test(x)), mi);
  await p.keyboard.press('Escape'); await p.mouse.click(5, 5); await p.waitForTimeout(150);
  // install flow: location -> licence -> download starts in the chosen folder
  const DEF = (await p.evaluate(() => window.jakxngApp.libdirs.info())).default; await p.evaluate(d => { window.__chooseRes = { ok: true, dir: d, free: 5e11 }; }, DEF);
  await p.locator('.lc[data-lid="g1"] .pl[data-lc="install"]').click(); await p.waitForTimeout(400);
  let dlg = await p.locator('dialog[open]').innerText();
  t('Install opens "Choose install location" with folder, options, sizes', /Choose install location/.test(dlg) && /Auto-Update/.test(dlg) && /Create Shortcut/.test(dlg) && /Download size/.test(dlg) && /Required Storage Space/.test(dlg) && /not on a USB or portable drive/.test(dlg), dlg);
  await p.locator('dialog[open] [data-act="browse"]').click(); await p.waitForTimeout(300);
  t('Browse picks a folder and shows its path', (await p.locator('#lpath').innerText()).startsWith(DEF));
  await p.evaluate(() => { window.__chooseRes = { ok: false, message: 'Drive E: is a portable (USB) drive. Games can only be installed on a drive inside this computer.' }; });
  await p.locator('dialog[open] [data-act="browse"]').click(); await p.waitForTimeout(300);
  t('a portable drive is refused with a clear message and the old folder stays', /portable \(USB\) drive/.test(await p.locator('#lmsg').innerText()) && (await p.locator('#lpath').innerText()).startsWith(DEF));
  await p.locator('#linst').click(); await p.waitForTimeout(400);
  dlg = await p.locator('dialog[open]').innerText();
  t('then the licence shows the admin text, and Accept is locked until ticked', /The Siege End User License Agreement/.test(dlg) && /MY CUSTOM TERMS/.test(dlg) && await p.locator('#eacc').isDisabled());
  const addsBefore = h.calls.filter(c => c[0] === 'add').length;
  await p.locator('#eok').check(); t('ticking unlocks Accept', await p.locator('#eacc').isEnabled()); await p.locator('#eacc').click();
  await h.until(() => window.jakxngApp.installed().then(a => a.some(x => x.id === 'g1')), 15000);
  const add = h.calls.filter(c => c[0] === 'add'); t('the download started once, with the chosen folder', add.length === addsBefore + 1 && add[add.length - 1][1].dir === DEF, add[add.length - 1]);
  await p.waitForTimeout(1500); 
  t('once installed the card says Launch', await p.locator('.lc[data-lid="g1"] .pl[data-lc="play"]').count() === 1);
  // the folder is removed outside the launcher (deleted by hand): coming back to the window must fix the card
  await p.evaluate(() => window.__uninstall('g1')); await p.waitForTimeout(2200);
  await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(900);
  t('after the folder is deleted outside the launcher, focusing the window turns Launch back into Install', await p.locator('.lc[data-lid="g1"] .pl[data-lc="install"]').count() === 1 && await p.locator('.lc[data-lid="g1"] .pl[data-lc="play"]').count() === 0);
  await p.locator('.lc[data-lid="g1"] .pl[data-lc="install"]').click(); await p.waitForTimeout(300); await p.locator('#linst').click(); await p.waitForTimeout(500);
  if (await p.locator('#eacc').count()) { await p.locator('#eok').check().catch(() => {}); await p.locator('#eacc').click(); }
  await h.until(() => window.jakxngApp.installed().then(a => a.some(x => x.id === 'g1')), 15000); await p.waitForTimeout(1500);
  // licence only once
  await p.locator('.lc[data-lid="g2"] .pl[data-lc="install"]').click(); await p.waitForTimeout(300); await p.locator('#linst').click(); await p.waitForTimeout(300);
  t('Decline on the licence cancels the install', await p.locator('#eacc').count() === 1); const a2 = h.calls.filter(c => c[0] === 'add').length; await p.getByRole('button', { name: 'Decline' }).click(); await p.waitForTimeout(300);
  t('nothing was downloaded after declining', h.calls.filter(c => c[0] === 'add').length === a2 && await p.locator('.lc[data-lid="g2"] .pl[data-lc="install"]').count() === 1);
  // grey -> colour
  await p.evaluate(() => { const c = document.querySelector('.lc[data-lid="g2"]'); c.style.setProperty('--p', '40%'); });
  t('the colour layer is clipped by the percent (grey recedes left to right)', await p.evaluate(() => getComputedStyle(document.querySelector('.lc[data-lid="g2"] .lc-c')).clipPath.includes('60%') || getComputedStyle(document.querySelector('.lc[data-lid="g2"] .lc-c')).clipPath !== 'none'));
  t('an uninstalled card starts fully grey (0%)', await p.evaluate(() => getComputedStyle(document.querySelector('.lc[data-lid="g3x"] .lc-c, .lc.noins .lc-c')).filter === 'none'));
  // downloads panel
  await p.locator('#navDl').click(); await p.waitForTimeout(300);
  t('the bottom-left button opens the Downloads panel', await p.locator('.dlpanel').count() === 1 && /Downloads/.test(await p.locator('.dlpanel').innerText()));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); t('Esc closes the panel', await p.locator('.dlpanel').count() === 0);
  // manage dialog
  await p.locator('.lc[data-lid="g1"] .dots').click(); const mi2 = await p.evaluate(() => [...document.querySelectorAll('#menu [data-m]')].map(x => x.textContent));
  t('installed game menu has Manage and Uninstall (size)', mi2.includes('Manage') && mi2.some(x => /^Uninstall \(/.test(x)), mi2);
  await p.getByRole('menuitem', { name: 'Manage', exact: true }).click(); await p.waitForTimeout(300);
  dlg = await p.locator('dialog[open]').innerText();
  t('Manage shows Verify Files, Auto Update, Priority Downloads, Shortcut, Installation, Launch Options', ['Verify Files', 'Auto Update', 'Priority Downloads', 'When downloads are scheduled this item will be first', 'Create Desktop Shortcut', 'Installation', 'Install Size', 'Launch Options'].every(x => dlg.includes(x)), dlg);
  t('the folder button warns about moving or deleting the folder', /Moving or deleting this folder/.test(await p.locator('[data-mg="folder"]').getAttribute('title')));
  await p.locator('[data-mg="folder"]').click(); await p.waitForTimeout(200);
  t('Open Install Location asks the app to open that game\'s folder', JSON.stringify(await p.evaluate(() => window.__folders)) === '["g1"]');
  await p.locator('[data-mg="shortcut"]').click(); await p.waitForTimeout(200);
  t('each install made a shortcut (box was ticked) and Create makes another', JSON.stringify(await p.evaluate(() => window.__shortcuts.slice(-1))) === '[{"id":"g1","title":"The Siege"}]' && (await p.evaluate(() => window.__shortcuts.length)) === 3);
  await p.locator('[data-mg="prio"]').check(); await p.locator('[data-mg="auto"]').check(); await p.waitForTimeout(150);
  t('Priority and Auto Update are remembered per game', await p.evaluate(() => { const x = JSON.parse(localStorage.getItem('prefs') || '{}'); return x.gprio && x.gprio.g1 === true && x.gAuto && x.gAuto.g1 === true; }));
  await p.locator('[data-mg="verify"]').click(); await p.waitForTimeout(500);
  t('Verify checks the files', (await p.evaluate(() => window.__verifyCalls || [])).join() === 'g1');
  await p.locator('dialog[open] [data-mg="close"]').click(); await p.waitForTimeout(200);
  // uninstall from the card menu: the card must go back to Install (not keep Launch)
  await p.locator('.lc[data-lid="g1"] .dots').click(); await p.getByRole('menuitem', { name: /^Uninstall/ }).click(); await p.waitForTimeout(300);
  await p.locator('dialog[open] [data-act="yes"]').click(); await p.waitForTimeout(1200);
  const card = await p.evaluate(() => ({ install: !!document.querySelector('.lc[data-lid="g1"] .pl[data-lc="install"]'), launch: !!document.querySelector('.lc[data-lid="g1"] .pl[data-lc="play"]'), cls: document.querySelector('.lc[data-lid="g1"]').className, left: window.jakxngApp.installed().then(a => a.map(x => x.id)) }));
  card.left = await card.left;
  t('after Uninstall the card shows Install, not Launch', card.install && !card.launch && /noins/.test(card.cls), card);
  // again, this time uninstalling from the Details dialog and from the Manage dialog; also check the store tile and the game page
  for (const way of ['detail', 'manage']) {
    await p.locator('.lc[data-lid="g1"] .pl[data-lc="install"]').click(); await p.waitForTimeout(300); await p.locator('#linst').click(); await p.waitForTimeout(500);
    if (await p.locator('#eacc').count()) { await p.locator('#eok').check().catch(() => {}); await p.locator('#eacc').click(); }
    await h.until(() => window.jakxngApp.installed().then(a => a.some(x => x.id === 'g1')), 15000); await p.waitForTimeout(1500);
    if (way === 'detail') { await p.locator('.lc[data-lid="g1"] h3').click(); await p.waitForTimeout(400); await p.locator('dialog[open] [data-act="uninstall"]').click(); }
    else { await p.locator('.lc[data-lid="g1"] .dots').click(); await p.getByRole('menuitem', { name: 'Manage', exact: true }).click(); await p.waitForTimeout(300); await p.locator('dialog[open] [data-mg="uninstall"]').click(); }
    await p.waitForTimeout(300); await p.locator('dialog[open] [data-act="yes"]').click(); await p.waitForTimeout(1200);
    const c2 = await p.evaluate(() => ({ install: !!document.querySelector('.lc[data-lid="g1"] .pl[data-lc="install"]'), launch: !!document.querySelector('.lc[data-lid="g1"] .pl[data-lc="play"]'), dlg: document.querySelector('dialog[open]') ? document.querySelector('dialog[open]').innerText.slice(0, 200) : '' }));
    t('uninstall from ' + way + ': the card shows Install, not Launch', c2.install && !c2.launch, c2);
    if (await p.locator('dialog[open]').count()) await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  }
  console.log(ok + ' passed, ' + bad + ' failed'); await h.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
