const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
(async () => {
  const h = await harness({ games: [{ id: 'g1', title: 'The Siege', description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z' }], builds: [], files: {}, srvOpts: {} });
  const { p } = h;
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(600);
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.st-tab')].map(b => b.textContent.trim()));
  t('the menu lists General, Social and privacy, Notifications, Launcher app, Account', JSON.stringify(tabs) === '["General","Social and privacy","Notifications","Launcher app","Account"]', tabs);
  const shown = () => p.evaluate(() => ({ panes: [...document.querySelectorAll('.st-pane')].filter(x => !x.hidden).map(x => x.dataset.pane).join(','), title: document.getElementById('stTitle').textContent, on: [...document.querySelectorAll('.st-tab.on')].map(b => b.dataset.st).join(',') }));
  t('opens on General', JSON.stringify(await shown()) === JSON.stringify({ panes: 'general', title: 'General', on: 'general' }));
  for (const [k, title] of [['social', 'Social and privacy'], ['notify', 'Notifications'], ['launcher', 'Launcher app'], ['account', 'Account']]) {
    await p.locator(`[data-st="${k}"]`).click(); await p.waitForTimeout(120);
    const s = await shown(); t(`${k} tab shows only its pane and title`, s.panes === k && s.title === title && s.on === k, s);
  }
  await p.locator('[data-st="launcher"]').click(); await p.waitForTimeout(300);
  t('Launcher app pane has its three switches', await p.evaluate(() => ['setLogin', 'setTray', 'setDone'].every(i => document.getElementById(i) && document.getElementById(i).classList.contains('sw'))));
  await p.locator('[data-st="notify"]').click();
  const dnd = await p.evaluate(() => document.getElementById('setDnd').checked);
  await p.locator('label.st-row:has(#setDnd)').click(); await p.waitForTimeout(200);
  t('clicking the row flips its switch', (await p.evaluate(() => document.getElementById('setDnd').checked)) === !dnd);
  t('no horizontal scroll inside the window', await p.evaluate(() => { const b = document.querySelector('.st-body'); return b.scrollWidth <= b.clientWidth + 1; }));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  t('Esc closes it', await p.evaluate(() => !document.querySelector('dialog.stw')));
  t('no page errors', (h.errs || []).length === 0, h.errs);
  console.log(`\n${ok} passed, ${bad} failed`); await h.close(); process.exit(bad ? 1 : 0);
})();
