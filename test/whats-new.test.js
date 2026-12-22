// The "What's new" popup after the launcher updates itself.
const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
(async () => {
  const h = await harness({ games: [], builds: [], files: {} }); const { p } = h;
  const boot = async prefs => { await p.evaluate(x => { localStorage.setItem('prefs', JSON.stringify(x)); }, prefs); await p.reload(); await p.waitForTimeout(2600); };
  const popup = () => p.evaluate(() => { const d = document.querySelector('dialog[open].wn-d, dialog[open] .wn'); return d ? document.querySelector('dialog[open]').innerText : ''; });
  const P = () => p.evaluate(() => JSON.parse(localStorage.getItem('prefs') || '{}'));
  await boot({});
  t('first run: no popup, and the version is remembered', !(await popup()) && (await P()).seenVer === '0.2.0', await P());
  await boot({ seenVer: '0.1.0', pendingNotes: { version: '0.2.0', notes: 'Faster downloads\nNew library' } });
  let s = await popup();
  t('after updating, the notes saved earlier pop up once', /What's new in Jakxng Games Launcher/.test(s) && /version 0\.2\.0/.test(s) && /Faster downloads/.test(s) && /New library/.test(s), s);
  await p.getByRole('button', { name: 'Got it' }).click(); await p.waitForTimeout(300);
  t('Got it closes it and the notes are cleared', !(await popup()) && (await P()).pendingNotes === null && (await P()).seenVer === '0.2.0');
  await p.reload(); await p.waitForTimeout(2400);
  t('it does not come back on the next start', !(await popup()));
  await boot({ seenVer: '0.1.0' });
  t('updated with no notes: only a short toast, no popup', !(await popup()) && /updated to version 0\.2\.0/i.test(await p.evaluate(() => document.body.innerText)));
  await boot({ seenVer: '0.2.0' });
  await p.evaluate(() => window.__updCb({ state: 'ready', version: '0.3.0', current: '0.2.0', notes: 'Saved for next time' })); await p.waitForTimeout(300);
  t('notes of a found update are kept so they can be shown after the restart', (await P()).pendingNotes && (await P()).pendingNotes.version === '0.3.0' && (await P()).pendingNotes.notes === 'Saved for next time', await P());
  console.log(ok + ' passed, ' + bad + ' failed'); await h.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
