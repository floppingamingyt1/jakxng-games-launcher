// Runs extra/captures-ui.js in a real browser with a pretend app, plus checks that fonts work offline.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'extra', 'captures-ui.js'), 'utf8');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };
const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } }); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.route('http://app.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body><p>page</p></body>' }));
  await p.goto('http://app.test/');
  await p.evaluate(px => {
    const mk = (g, f, h) => ({ game: g, file: f, kind: 'image', time: Date.now() - h * 3600e3, size: 10, url: px + '#' + g + f });
    window.__items = [mk('Siege', 'a.png', 1), mk('Siege', 'b.png', 2), mk('Chess', 'c.png', 3)];
    window.__log = []; window.__cb = null;
    window.jakxngApp = { openFolder: w => window.__log.push(['folder', w]), captures: {
      list: async () => window.__items.slice(),
      remove: async (g, f) => { window.__log.push(['rm', g, f]); window.__items = window.__items.filter(i => !(i.game === g && i.file === f)); return true; },
      reveal: async (g, f) => { window.__log.push(['reveal', g, f]); return true; },
      onAdded: cb => { window.__cb = cb; return () => {}; } } };
  }, PX);
  await p.addScriptTag({ content: src });
  const vis = s => p.evaluate(x => { const e = document.querySelector(x); return !!e && !e.hidden; }, s);
  const n = s => p.evaluate(x => document.querySelectorAll(x).length, s);

  t('starts closed', !(await vis('#jglcap')));
  await p.evaluate(() => window.jglCaptures.open()); await p.waitForTimeout(150);
  t('opens', await vis('#jglcap'));
  t('shows 3 thumbnails', (await n('#jglcap .cp-it')) === 3);
  t('shows game chips (All + 2 games)', (await n('#jglcap .cp-chip')) === 3);
  await p.click('#jglcap .cp-chip[data-g="Chess"]');
  t('filter by game', (await n('#jglcap .cp-it')) === 1);
  await p.click('#jglcap .cp-chip[data-g=""]');
  t('All shows everything again', (await n('#jglcap .cp-it')) === 3);
  await p.screenshot({ path: '/tmp/claude-0/shots/cap-grid.png' });

  await p.click('#jglcap .cp-it >> nth=0');
  t('lightbox opens', await vis('#jglcapLb'));
  await p.click('#jglcap [data-a="reveal"]');
  t('show in folder calls the app', await p.evaluate(() => window.__log.some(l => l[0] === 'reveal' && l[1] === 'Siege' && l[2] === 'a.png')));
  await p.screenshot({ path: '/tmp/claude-0/shots/cap-lb.png' });
  await p.click('#jglcap [data-a="del"]');
  t('delete asks twice (first press does nothing)', !(await p.evaluate(() => window.__log.some(l => l[0] === 'rm'))));
  await p.click('#jglcap [data-a="del"]'); await p.waitForTimeout(150);
  t('second press deletes', await p.evaluate(() => window.__log.some(l => l[0] === 'rm' && l[2] === 'a.png')));
  t('gallery refreshed to 2', (await n('#jglcap .cp-it')) === 2 && !(await vis('#jglcapLb')));

  await p.evaluate(px => window.__cb({ game: 'Siege', file: 'new.png', kind: 'image', time: Date.now(), size: 5, url: px + '#new' }), PX);
  await p.waitForTimeout(80);
  t('new screenshot appears live, first', (await n('#jglcap .cp-it')) === 3 && (await p.evaluate(() => document.querySelector('#jglcap .cp-it').title)) === 'new.png');
  await p.click('#jglcap [data-a="folder"]');
  t('open folder asks for captures', await p.evaluate(() => window.__log.some(l => l[0] === 'folder' && l[1] === 'captures')));
  await p.click('#jglcap .cp-it >> nth=0'); await p.keyboard.press('Escape');
  t('Esc closes the lightbox first', !(await vis('#jglcapLb')) && (await vis('#jglcap')));
  await p.keyboard.press('Escape');
  t('Esc then closes the gallery', !(await vis('#jglcap')));
  await p.evaluate(() => { window.__items = []; window.jglCaptures.open(); }); await p.waitForTimeout(100);
  t('empty state explains F12', (await p.evaluate(() => document.querySelector('#jglcap .cp-empty').textContent)).includes('F12'));
  t('no page errors', errs.length === 0); if (errs.length) console.log(errs);
  await p.close();

  // no app bridge (the website): must stay quiet
  const w = await b.newPage(); await w.route('http://app.test/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }));
  await w.goto('http://app.test/'); await w.addScriptTag({ content: src });
  t('without the app: no gallery, no errors', await w.evaluate(() => !document.getElementById('jglcap') && typeof window.jglCaptures.open === 'function'));
  await w.close();

  // fonts offline: build the page the way the app does, block everything except the local files
  const ui = path.join(root, 'ui');
  if (fs.existsSync(path.join(ui, 'index.html'))) {
    const f = await b.newPage(); const outside = [];
    await f.route('**/*', r => {
      const u = new URL(r.request().url());
      if (u.hostname === 'app.test') { const rel = u.pathname === '/' ? 'index.html' : u.pathname.slice(1); const fp = path.join(ui, rel);
        if (fs.existsSync(fp)) return r.fulfill({ body: fs.readFileSync(fp), contentType: rel.endsWith('.css') ? 'text/css' : rel.endsWith('.woff') ? 'font/woff' : rel.endsWith('.html') ? 'text/html' : 'application/javascript' });
        return r.fulfill({ status: 404, body: '' }); }
      outside.push(u.hostname); return r.abort();
    });
    await f.goto('http://app.test/'); await f.waitForTimeout(800);
    const fonts = await f.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(x => x.family.includes('Inter') && x.status === 'loaded').map(x => x.weight); });
    t('bundled Inter loads with no internet (' + fonts.join(',') + ')', fonts.length >= 3);
    t('no request to Google fonts', !outside.some(h => /googleapis|gstatic/.test(h)));
    await f.close();
  } else console.log('skip - ui/ not built');

  console.log(`\n${ok} passed, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0);
})();
