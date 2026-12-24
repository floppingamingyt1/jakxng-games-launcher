// The pre-screen page, driven the way main.js drives it (the preload is replaced by a stub that records what the page sends back).
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const FILE = 'file://' + path.join(__dirname, '..', 'prescreen.html'), SHOTS = process.env.SHOTS || '/tmp/claude-0/shots';
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok', '-', n); } else { bad++; console.log('FAIL-', n); } };

const stub = () => {
  window.__sent = []; window.__cb = {};
  window.jglPre = { onInit: f => { window.__cb.init = f; }, onState: f => { window.__cb.state = f; }, onProblem: f => { window.__cb.problem = f; },
    ready: () => window.__sent.push(['ready']), choose: c => window.__sent.push(['choose', c]), cancel: () => window.__sent.push(['cancel']) };
};
// our own test picture (a gradient scene), not a real game's art
const makeArt = () => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 1280, 720); g.addColorStop(0, '#ff7a3d'); g.addColorStop(.5, '#7a2fd0'); g.addColorStop(1, '#0b1d44'); x.fillStyle = g; x.fillRect(0, 0, 1280, 720);
  x.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 14; i++) { x.beginPath(); x.arc(120 + i * 90, 260 + Math.sin(i) * 90, 40 + i * 4, 0, 7); x.fill(); }
  x.fillStyle = '#fff'; x.font = '800 120px sans-serif'; x.fillText('TEST ART', 330, 330); return c.toDataURL('image/jpeg', .85); };

(async () => {
  const b = await chromium.launch(); fs.mkdirSync(SHOTS, { recursive: true });
  const p = await b.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 }); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(stub); await p.goto(FILE);
  const sent = () => p.evaluate(() => window.__sent);
  const vis = sel => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05; }, sel);

  t('it tells the launcher it is ready as soon as it loads', JSON.stringify(await sent()) === '[["ready"]]');
  t('the window title is not shown by the page, only the art and the status', !(await p.evaluate(() => /Starting game/.test(document.body.innerText))));

  // with a picture
  const art = await p.evaluate(makeArt);
  await p.evaluate(a => { window.__cb.init({ art: a, title: 'The Siege' }); window.__cb.state({ text: 'Initializing', pct: 4 }); }, art); await p.waitForTimeout(800);
  t('the picture fills the window', await p.evaluate(() => { const i = document.getElementById('art'), r = i.getBoundingClientRect(); return i.className === 'on' && Math.round(r.width) === 960 && Math.round(r.height) === 540 && i.naturalWidth === 1280; }));
  t('the fallback title is hidden when there is a picture', !(await vis('#none')));
  t('the status reads INITIALIZING in capitals', await p.evaluate(() => { const s = document.getElementById('status'); return /^INITIALIZING$/.test(s.innerText); }));
  t('the status sits bottom right and the brand bottom left', await p.evaluate(() => { const s = document.getElementById('status').getBoundingClientRect(), br = document.querySelector('.brand').getBoundingClientRect(); return s.right > 900 && s.bottom > 480 && br.left < 40 && br.bottom > 480; }));
  t('the progress bar runs along the very bottom', await p.evaluate(() => { const r = document.querySelector('.bar').getBoundingClientRect(); return Math.round(r.bottom) === 540 && Math.round(r.width) === 960; }));
  t('the bar starts near empty', (await p.evaluate(() => document.getElementById('fill').getBoundingClientRect().width)) < 120);
  await p.screenshot({ path: SHOTS + '/prescreen-1-initializing.png' });

  await p.evaluate(() => window.__cb.state({ text: 'Checking game files', pct: 46 })); await p.waitForTimeout(900);
  t('the words change and the bar moves to 46%', await p.evaluate(() => /^CHECKING GAME FILES$/.test(document.getElementById('status').innerText) && Math.abs(document.getElementById('fill').getBoundingClientRect().width - 960 * 0.46) < 6));
  await p.screenshot({ path: SHOTS + '/prescreen-2-checking.png' });
  await p.evaluate(() => window.__cb.state({ text: 'Starting game', pct: 86 })); await p.waitForTimeout(700);
  await p.evaluate(() => window.__cb.state({ text: 'Ready', pct: 100 })); await p.waitForTimeout(700);
  t('the bar fills completely at the end', await p.evaluate(() => Math.abs(document.getElementById('fill').getBoundingClientRect().width - 960) < 2));
  await p.evaluate(() => window.__cb.state({ text: 'Starting game' })); await p.waitForTimeout(300);
  t('with no percentage the bar sweeps instead', await p.evaluate(() => document.getElementById('fill').className === 'sweep'));
  await p.evaluate(() => window.__cb.state({ text: 'Starting game', pct: 90 }));
  t('out-of-range percentages are clamped', await (async () => { await p.evaluate(() => window.__cb.state({ pct: 400 })); await p.waitForTimeout(600); const w = await p.evaluate(() => document.getElementById('fill').getBoundingClientRect().width); await p.evaluate(() => window.__cb.state({ pct: -50 })); await p.waitForTimeout(600); const w2 = await p.evaluate(() => document.getElementById('fill').getBoundingClientRect().width); return w <= 961 && w2 < 2; })());

  // a problem
  await p.evaluate(() => window.__cb.state({ text: 'Checking game files', pct: 60 }));
  await p.evaluate(() => window.__cb.problem({ title: 'Some game files need repairing', detail: '3 files: 1 missing and 2 changed. Repair downloads just those files again.', files: ['assets/maps/house.bin', 'index.html', 'scripts/a-very-long-folder-name/with/many/parts/that/goes/on/and/on/and/on/forever/game-core.js'], more: 84, actions: ['repair', 'play', 'close'] }));
  await p.waitForTimeout(400);
  t('the problem box shows its title, text and file list', await p.evaluate(() => document.getElementById('ptitle').innerText === 'Some game files need repairing' && /3 files: 1 missing/.test(document.getElementById('pdetail').innerText) && document.querySelectorAll('#pfiles div').length === 4 && /84 more/.test(document.getElementById('pfiles').innerText)));
  t('it has Repair, Play anyway and Close, with Repair first and focused', await p.evaluate(() => { const b = [...document.querySelectorAll('#pacts button')]; return b.map(x => x.innerText).join('|') === 'Repair|Play anyway|Close' && b[0].className === 'pri' && document.activeElement === b[0]; }));
  t('a very long file name does not push the box wider than the window', await p.evaluate(() => { const r = document.querySelector('.card').getBoundingClientRect(); return r.left >= 0 && r.right <= 960; }));
  await p.screenshot({ path: SHOTS + '/prescreen-3-problem.png' });
  await p.getByRole('button', { name: 'Repair' }).click();
  t('Repair sends repair and hides the box', JSON.stringify((await sent()).slice(-1)) === '[["choose","repair"]]' && !(await vis('#problem')));
  await p.evaluate(() => window.__cb.problem({ title: 'x', detail: 'y', files: [], more: 0, actions: ['repair', 'play', 'close'] })); await p.getByRole('button', { name: 'Play anyway' }).click();
  t('Play anyway sends play', JSON.stringify((await sent()).slice(-1)) === '[["choose","play"]]');
  await p.evaluate(() => window.__cb.problem({ title: 'x', detail: 'y', files: [], more: 0, actions: ['close'] }));
  t('a close-only problem has one button and it is not styled as the main action', await p.evaluate(() => { const b = document.querySelectorAll('#pacts button'); return b.length === 1 && b[0].className === ''; }));
  await p.keyboard.press('Escape');
  t('Escape on the problem box means Close', JSON.stringify((await sent()).slice(-1)) === '[["choose","close"]]' && !(await vis('#problem')));
  await p.keyboard.press('Escape'); t('Escape with nothing open cancels the launch', JSON.stringify((await sent()).slice(-1)) === '[["cancel"]]');
  await p.mouse.move(480, 270); await p.waitForTimeout(400);
  t('the cross appears on hover and cancels', await vis('#x')); await p.click('#x'); t('...clicking it sends cancel', JSON.stringify((await sent()).slice(-1)) === '[["cancel"]]');

  // no picture, and hostile text
  const q = await b.newPage({ viewport: { width: 960, height: 540 } }); await q.addInitScript(stub); await q.goto(FILE);
  await q.evaluate(() => window.__cb.init({ art: null, title: 'Chess <img src=x onerror="window.__pwn=1"> Web' })); await q.waitForTimeout(400);
  t('with no picture the game title is shown large instead', await q.evaluate(() => { const n = document.getElementById('none'); return n.className !== 'off' && n.getBoundingClientRect().width > 900 && /Chess/.test(n.innerText); }));
  t('a title with markup in it stays plain text', await q.evaluate(() => !window.__pwn && !document.querySelector('#bigtitle img')));
  await q.screenshot({ path: SHOTS + '/prescreen-4-noart.png' });
  for (const bad of ['http://example.com/a.png', 'javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:text/html;base64,PGI+', 42, null]) {
    await q.evaluate(a => window.__cb.init({ art: a, title: 'T' }), bad); await q.waitForTimeout(150);
    if (await q.evaluate(() => document.getElementById('art').getAttribute('src'))) { t('a bad picture value is refused: ' + String(bad).slice(0, 30), false); }
  }
  t('anything that is not a png, jpeg or webp data picture is never loaded', !(await q.evaluate(() => document.getElementById('art').getAttribute('src'))));
  await q.evaluate(() => window.__cb.init({ art: 'data:image/jpeg;base64,AAAA', title: 'T' })); await q.waitForTimeout(500);
  t('a picture that cannot be decoded falls back to the title', await q.evaluate(() => document.getElementById('none').className !== 'off'));

  t('no errors in the page', errs.length === 0); if (errs.length) console.log(errs);
  console.log(`\n${ok} passed, ${bad} failed`); await b.close(); process.exit(bad ? 1 : 0);
})();
