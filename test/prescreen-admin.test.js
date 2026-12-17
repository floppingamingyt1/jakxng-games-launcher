const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
const G = [{ id: 'g1', title: 'The Siege', description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z', launch_check: 'screen' },
  { id: 'g2', title: 'Chess Web', description: '', version: 1, changelog: '', allow_storage: false, available_on: 'website', updated_at: '2026-12-02T00:00:00Z' }];
(async () => {
  // a player: no Admin tab, so no testing card
  let h = await harness({ games: G, builds: [], files: {}, srvOpts: {} }); let p = h.p;
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(500);
  t('a normal player has no Admin tab and no pre-screen testing card', await p.evaluate(() => ![...document.querySelectorAll('.st-tab')].some(b => /Admin/.test(b.textContent)) && !document.getElementById('psSec')));
  await h.close();

  h = await harness({ games: G, builds: [], files: {}, srvOpts: {}, admins: [{ user_id: 'u1', role: 'owner' }] }); p = h.p;
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(600);
  await p.locator('[data-st="admin"]').click(); await p.waitForTimeout(300);
  const info = await p.evaluate(() => ({ card: !!document.getElementById('psSec'), h: [...document.querySelectorAll('.st-card h4')].map(x => x.textContent), out: document.getElementById('psOut').textContent, val: document.getElementById('psSec').value, opts: [...document.querySelectorAll('#psGame option')].map(o => o.textContent) }));
  t('an admin sees Admin tools and Pre-screen testing on the Admin tab', info.card && info.h.includes('Admin tools') && info.h.includes('Pre-screen testing'), info.h);
  t('...it starts at Off (0)', info.val === '0' && info.out === 'Off', info);
  t('...the game list has a sample plus every game the app lists', info.opts[0] === 'Sample game (no picture)' && info.opts.includes('The Siege') && info.opts.includes('Chess Web'), info.opts);
  t('...the slider runs 0 to 30 in whole seconds', await p.evaluate(() => { const r = document.getElementById('psSec'); return r.min === '0' && r.max === '30' && r.step === '1'; }));

  // dragging only updates the label; letting go saves
  await p.evaluate(() => { const r = document.getElementById('psSec'); r.value = '7'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  t('dragging the slider shows the seconds without saving yet', await p.evaluate(() => document.getElementById('psOut').textContent === '7 seconds' && !(window.__setLog || []).some(x => 'prescreenSeconds' in x)));
  await p.evaluate(() => { const r = document.getElementById('psSec'); r.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(200);
  t('letting go saves it on this computer', await p.evaluate(() => (window.__setLog || []).some(x => x.prescreenSeconds === 7) && window.__settings.prescreenSeconds === 7));
  await p.evaluate(() => { const r = document.getElementById('psSec'); r.value = '1'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  t('one second reads "1 second"', await p.evaluate(() => document.getElementById('psOut').textContent === '1 second'));

  // preview
  await p.evaluate(() => { const r = document.getElementById('psSec'); r.value = '7'; r.dispatchEvent(new Event('input', { bubbles: true })); });
  await p.selectOption('#psGame', 'g1'); await p.locator('#psPrev').click(); await p.waitForTimeout(300);
  let pv = await p.evaluate(() => window.__previews || []);
  t('Preview asks the app to open the pre-screen for the chosen game and time', pv.length === 1 && pv[0].title === 'The Siege' && pv[0].seconds === 7 && pv[0].problem === false, pv);
  await p.locator('#psPrevP').click(); await p.waitForTimeout(300);
  pv = await p.evaluate(() => window.__previews || []);
  t('Preview repair prompt asks for the repair question', pv.length === 2 && pv[1].problem === true && pv[1].title === 'The Siege', pv);
  await p.selectOption('#psGame', ''); await p.locator('#psPrev').click(); await p.waitForTimeout(300);
  pv = await p.evaluate(() => window.__previews || []);
  t('the sample game previews with no picture', pv.length === 3 && pv[2].title === 'Sample game' && pv[2].art === null, pv[2]);
  t('...the buttons are usable again afterwards', await p.evaluate(() => !document.getElementById('psPrev').disabled && !document.getElementById('psPrevP').disabled));
  await p.evaluate(() => { window.__previewResult = { ok: false, message: 'Not allowed.' }; });
  await p.locator('#psPrev').click(); await p.waitForTimeout(300);
  t('a refusal from the app is shown', await p.evaluate(() => /Not allowed/.test(document.body.innerText)));

  // remembered choice
  await p.selectOption('#psGame', 'g2'); await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  await p.locator('[data-act="settings"]').click(); await p.waitForTimeout(500); await p.locator('[data-st="admin"]').click(); await p.waitForTimeout(250);
  t('the chosen game is remembered next time', await p.evaluate(() => document.getElementById('psGame').value === 'g2'));
  t('...and the saved time comes back', await p.evaluate(() => document.getElementById('psSec').value === '7' && document.getElementById('psOut').textContent === '7 seconds'));
  t('no horizontal scroll inside the window', await p.evaluate(() => { const b = document.querySelector('.st-body'); return b.scrollWidth <= b.clientWidth + 1; }));
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(250);
  t('phone width: still no horizontal scroll, and the buttons are on screen', await p.evaluate(() => { const b = document.querySelector('.st-body'), r = document.getElementById('psPrev').getBoundingClientRect(); return b.scrollWidth <= b.clientWidth + 1 && r.right <= innerWidth && r.left >= 0; }));
  await p.screenshot({ path: '/tmp/claude-0/shots/prescreen-admin-phone.png' });
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(250);
  await p.screenshot({ path: '/tmp/claude-0/shots/prescreen-admin.png' });
  t('no page errors', (h.errs || []).length === 0, h.errs);
  console.log(`\n${ok} passed, ${bad} failed`); await h.close(); process.exit(bad ? 1 : 0);
})();
