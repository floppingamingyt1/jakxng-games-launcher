const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
const REL = [{ tag_name: 'v2.1.8', draft: false, html_url: 'https://github.com/x', published_at: '2026-12-17T01:00:00Z', assets: [] }, { tag_name: 'v2.1.6', draft: false, html_url: 'u', published_at: '2026-12-10T01:00:00Z', assets: [{ name: 'S.exe', size: 210000000 }, { name: 'latest.yml', size: 9 }] }];
(async () => {
  let h = await harness({ games: [], builds: [], files: {}, srvOpts: {} }); let p = h.p;
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(500);
  t('a normal player does not see the releases card', await p.evaluate(() => !document.getElementById('relBox')));
  await h.close();
  h = await harness({ games: [], builds: [], files: {}, srvOpts: {}, admins: [{ user_id: 'u1', role: 'owner' }] }); p = h.p;
  await p.context().route('https://api.github.com/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(REL) }));
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(600);
  await p.locator('[data-st="admin"]').click(); await p.waitForTimeout(900);
  const x = await p.evaluate(() => document.getElementById('relBox').innerText);
  t('an admin sees that the newest release has no installer, and the likely cause', /v2\.1\.8 has no installer/.test(x) && /build\.yml/.test(x) && /✗ missing/.test(x) && /✓ installer/.test(x), x);
  t('there is an Open Actions link', await p.evaluate(() => !!document.querySelector('a[href$="/actions"]')));
  t('no page errors', h.errs.length === 0, h.errs); await h.close();
  console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
