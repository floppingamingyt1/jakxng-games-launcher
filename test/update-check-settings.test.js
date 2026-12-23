const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
const txt = p => p.evaluate(() => document.getElementById('updTxt') && document.getElementById('updTxt').textContent);
(async () => {
  const h = await harness({ games: [], builds: [], files: {}, srvOpts: {} }); const p = h.p;
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(500);
  await p.locator('[data-st="launcher"]').click(); await p.waitForTimeout(300);
  t('Launcher app has a Launcher updates card with the version', await p.evaluate(() => [...document.querySelectorAll('.st-card h4')].some(x => x.textContent === 'Launcher updates') && /0\.2\.0/.test(document.querySelector('#updBox').textContent)));
  const b = () => p.evaluate(() => { const x = document.getElementById('updBtn'); return { t: x.textContent, d: x.disabled }; });
  t('the button says Check for updates and works', JSON.stringify(await b()) === '{"t":"Check for updates","d":false}', await b());
  await p.locator('#updBtn').click(); await p.waitForTimeout(300);
  t('pressing it asks the app to check once, then says you are using the latest version', await p.evaluate(() => window.__checks) === 1 && /latest version/.test(await txt(p)), await txt(p));
  // a new version found, downloading, then ready
  await p.evaluate(() => { window.__updNext = { state: 'downloading', version: '0.3.0', percent: 40 }; });
  await p.locator('#updBtn').click(); await p.waitForTimeout(300);
  t('while it downloads the button is disabled and shows the percent', /Downloading version 0\.3\.0 \(40%\)/.test(await txt(p)) && (await b()).d, await txt(p));
  await p.evaluate(() => window.__updCb({ state: 'ready', version: '0.3.0' })); await p.waitForTimeout(200);
  t('when ready the button becomes Restart to update', (await b()).t === 'Restart to update' && /0\.3\.0 is ready/.test(await txt(p)), await txt(p));
  await p.evaluate(() => window.__updCb({ state: 'ready', version: '0.3.0', notes: 'Fixed the menu bug.\nFaster start.' })); await p.waitForTimeout(150);
  t('the update notes show under the update', await p.evaluate(() => /what's new in 0\.3\.0/i.test(document.querySelector('#updBox').innerText) && /Fixed the menu bug/.test(document.querySelector('#updBox').innerText) && /Faster start/.test(document.querySelector('#updBox').innerText)));
  await p.evaluate(() => { window.__installRes = { ok: false, code: 'game_running' }; });
  await p.locator('#updBtn').click(); await p.waitForTimeout(250);
  t('a running game blocks the restart with a plain message', /Close your games first/.test(await txt(p)), await txt(p));
  // error and unsupported
  await p.evaluate(() => window.__updCb({ state: 'error', message: 'x' })); await p.waitForTimeout(150);
  t('an error says to check the internet and the button works again', /Connect to the internet/.test(await txt(p)) && !(await b()).d, await txt(p));
  await p.evaluate(() => window.__updCb({ state: 'unsupported', reason: 'portable' })); await p.waitForTimeout(150);
  t('the portable version explains it cannot update itself and the button is off', /portable version cannot update itself/.test(await txt(p)) && (await b()).d, await txt(p));
  // Alt+C
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.keyboard.press('Alt+c'); await p.waitForTimeout(500);
  t('Alt+C does not open Social', await p.evaluate(() => document.querySelector('#social').hidden === true));
  t('the Keyboard card no longer mentions Alt+C', await p.evaluate(() => { document.querySelector('[data-act="settings"]').click(); return true; }) && await (async () => { await p.waitForTimeout(400); return p.evaluate(() => !/Alt/.test(document.querySelector('.st-main').innerText.split('Keyboard')[1] || '')); })());
  t('no page errors', h.errs.length === 0, h.errs);
  await h.close();
  console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
