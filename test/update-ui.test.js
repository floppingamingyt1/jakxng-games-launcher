// Runs extra/update-ui.js in a real browser with a pretend Supabase and a pretend app.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'extra', 'update-ui.js'), 'utf8');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };

(async () => {
  const b = await chromium.launch();
  async function open({ current = '0.1.0', min = undefined, minFails = false, update = { state: 'idle' }, saved = null, installReply = { ok: true } } = {}) {
    const p = await b.newPage(); const calls = { install: 0, check: 0 };
    await p.exposeFunction('__install', () => { calls.install++; return installReply; });
    await p.exposeFunction('__check', () => { calls.check++; return { state: 'checking' }; });
    await p.exposeFunction('__min', () => (minFails ? 'fail' : min));
    await p.route('http://app.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body><p>page</p></body>' }));
    await p.goto('http://app.test/');
    await p.evaluate(([current, update, saved]) => {
      if (saved) localStorage.setItem('jgl.minVersion', JSON.stringify(saved));
      window.__st = update; window.__cbs = [];
      window.jakxngApp = { info: async () => ({ version: current }), update: { state: async () => window.__st, check: () => __check(), install: () => __install(), onState: cb => { window.__cbs.push(cb); } } };
      window.supabase = { createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { const m = await __min(); if (m === 'fail') return { data: null, error: { message: 'offline' } }; return { data: m === undefined ? null : { value: m }, error: null }; } }) }) }) }) };
    }, [current, update, saved]);
    await p.addScriptTag({ content: src });
    await p.evaluate(() => { window.__c = window.supabase.createClient(); });
    await p.waitForTimeout(200);
    const vis = s => p.evaluate(x => { const e = document.querySelector(x); return !!e && !e.hidden; }, s);
    const txt = s => p.evaluate(x => (document.querySelector(x) || {}).textContent || '', s);
    const push = async st => { await p.evaluate(s => { window.__st = s; window.__cbs.forEach(f => f(s)); }, st); await p.waitForTimeout(80); };
    return { p, calls, vis, txt, push };
  }

  let x = await open();
  t('no minimum set and nothing downloaded: nothing shown', !(await x.vis('#jglUpd')) && !(await x.vis('#jglReq')));
  await x.push({ state: 'downloading', percent: 30 });
  t('background download is silent', !(await x.vis('#jglUpd')) && !(await x.vis('#jglReq')));
  await x.push({ state: 'ready', version: '0.2.0' });
  t('update ready: "Restart to update" card appears', (await x.vis('#jglUpd')) && /0\.2\.0/.test(await x.txt('#jglUpd b')) && !(await x.vis('#jglReq')));
  t('no notes: no What\'s new box', !(await x.vis('#jglUpd .wn')));
  await x.push({ state: 'ready', version: '0.2.0', notes: 'Better grass.\n• Faster menus' });
  t('notes in the update card', (await x.vis('#jglUpd .wn')) && /What's new/.test(await x.txt('#jglUpd .wn')) && /Better grass/.test(await x.txt('#jglUpd .wn')) && /Faster menus/.test(await x.txt('#jglUpd .wn')));
  t('notes are shown as text, never as markup', await (async () => { await x.push({ state: 'ready', version: '0.2.0', notes: '<img src=x onerror=window.__pwn=1>hi' }); return (await x.p.evaluate(() => !window.__pwn && !document.querySelector('#jglUpd .wn img'))) && /<img/.test(await x.txt('#jglUpd .wn')); })());
  await x.push({ state: 'ready', version: '0.2.0' });
  t('no notes again: box hidden', !(await x.vis('#jglUpd .wn')));
  await x.p.click('#jglUpd [data-a=later]');
  t('Later hides the card', !(await x.vis('#jglUpd')));
  await x.push({ state: 'ready', version: '0.2.0' });
  t('Later stays hidden for the same update', !(await x.vis('#jglUpd')));
  await x.p.close();

  x = await open({ update: { state: 'ready', version: '0.2.0' } });
  await x.p.click('#jglUpd [data-a=go]'); await x.p.waitForTimeout(80);
  t('Restart to update asks the app to install', x.calls.install === 1);
  await x.p.close();

  x = await open({ update: { state: 'ready', version: '0.2.0' }, installReply: { ok: false, code: 'game_running' } });
  await x.p.click('#jglUpd [data-a=go]'); await x.p.waitForTimeout(80);
  t('game open: tells the player to close it first', /Close your games/.test(await x.txt('#jglUpd p')) && (await x.vis('#jglUpd')));
  await x.p.close();

  x = await open({ current: '0.1.0', min: { version: '0.2.0', message: 'Big fix.' }, update: { state: 'none' } });
  t('older than the minimum: locked, says which version is needed', (await x.vis('#jglReq')) && /0\.2\.0/.test(await x.txt('#jglReq p')) && /Big fix/.test(await x.txt('#jglReq p')));
  t('lock tries a check on its own once', x.calls.check === 1);
  await x.push({ state: 'downloading', percent: 55 });
  t('lock shows download progress', /55%/.test(await x.txt('#jglReq p')) && (await x.p.$eval('#jglReq button', e => e.disabled)));
  await x.push({ state: 'ready', version: '0.2.0' });
  t('lock offers Restart to update when ready', (await x.txt('#jglReq button')) === 'Restart to update' && !(await x.vis('#jglUpd')));
  await x.p.click('#jglReq button'); await x.p.waitForTimeout(80);
  t('lock button installs', x.calls.install === 1);
  await x.p.close();

  x = await open({ current: '0.2.0', min: { version: '0.2.0' } });
  t('exactly the minimum: not locked', !(await x.vis('#jglReq')));
  await x.p.close();
  x = await open({ current: '0.10.0', min: { version: '0.9.5' } });
  t('0.10.0 is newer than 0.9.5 (numbers, not text)', !(await x.vis('#jglReq')));
  await x.p.close();

  x = await open({ current: '0.1.0', minFails: true, saved: { version: '0.3.0', message: '' } });
  t('offline: the remembered minimum still locks an old launcher', await x.vis('#jglReq'));
  await x.p.close();
  x = await open({ current: '0.1.0', min: undefined, saved: { version: '0.3.0', message: '' } });
  t('admin removed the minimum: lock lifts', !(await x.vis('#jglReq')));
  await x.p.close();
  x = await open({ current: '0.1.0', min: { version: 'banana' } });
  t('junk minimum is ignored', !(await x.vis('#jglReq')));
  await x.p.close();

  x = await open({ current: '0.1.0', min: { version: '0.2.0' }, update: { state: 'unsupported', reason: 'portable' } });
  t('portable build locked: told to download the newest launcher, button disabled', /portable/i.test(await x.txt('#jglReq p')) && (await x.p.$eval('#jglReq button', e => e.disabled)));
  await x.p.close();

  await b.close(); console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
