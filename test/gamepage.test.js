// Store game page, customisable content, and the Get -> checkout -> order flow (desktop launcher page).
const { makeZip, sha } = require('./helpers'); const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
(async () => {
  const z = makeZip([{ name: 'index.html', data: 'one' }]);
  const page = { tagline: 'Hold the line', about: 'Extra words here', genres: ['Action', 'Strategy'], features: ['Single player'], rating: { label: 'PEGI 12', text: 'Violence', note: 'Mild' },
    developer: 'Jakxng Games', publisher: 'Jakxng Pub', release: '1 Jan 2026', base: 'Base Game', price: 'Free',
    media: [{ type: 'image', url: 'https://example.com/a.jpg' }, { type: 'image', url: 'https://example.com/b.jpg' }, { type: 'image', url: 'javascript:alert(1)' }],
    addons: [{ title: 'Skin pack', desc: 'Shiny', img: '' }], faq: [{ q: 'Is it free?', a: 'Yes' }] };
  const game = (id, title, extra) => ({ id, title, description: 'A tough game.', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z', featured: true, ...extra });
  const mk = id => ({ id: id + '-b', game_id: id, version: '1.0.0', base_zip: id + '.zip', base_size: z.length, base_sha256: sha(z), update_zip: null, entry: 'index.html', min_launcher: '0.0.0', published: true, created_at: '2026-12-01T00:00:00Z', notes: '' });
  const h = await harness({ games: [game('g1', 'The Siege', { page }), game('g2', 'Bare Game', {})], builds: [mk('g1'), mk('g2')], files: { 'g1.zip': z, 'g2.zip': z }, own: false });
  const { p } = h;
  await p.evaluate(() => { window.__fastOrder = true; }); await p.locator('.nav[data-nav="store"]').click(); await p.waitForTimeout(500);
  const open = async id => { await p.evaluate(() => { const x = document.querySelector('.gpage'); if (x) x.remove(); }); await p.evaluate(i => document.querySelector(`[data-sxopen="${i}"]`).click(), id); await p.waitForTimeout(300); };
  await open('g1');
  const txt = () => p.evaluate(() => (document.querySelector('.gpage') || {}).innerText || '');
  let s = await txt();
  t('clicking a game in the store opens a game page', /The Siege/.test(s) && await p.locator('.gpage').count() === 1);
  t('it shows the admin text: tagline, description, extra text, genres, features', /Hold the line/.test(s) && /A tough game/.test(s) && /Extra words here/.test(s) && /Action/.test(s) && /Single player/.test(s), s);
  t('it shows rating, developer, publisher, release date, price', /PEGI 12/.test(s) && /Violence/.test(s) && /Jakxng Pub/.test(s) && /1 Jan 2026/.test(s) && /Free/.test(s) && /Base Game/.test(s), s);
  t('only http(s) photos are used (javascript: link dropped), two thumbnails', await p.locator('.gp-thumbs button').count() === 2);
  await p.locator('[data-gp="next"]').click();
  t('the arrow shows the next photo', (await p.locator('.gp-m').getAttribute('src')) === 'https://example.com/b.jpg');
  t('Add-Ons and FAQ tabs exist because there is content', await p.locator('.gp-tabs button').count() === 3);
  await p.locator('[data-gp="t:fq"]').click(); t('FAQ tab shows the question', /Is it free/.test(await txt()));
  await p.locator('[data-gp="t:ad"]').click(); t('Add-Ons tab shows the add-on', /Skin pack/.test(await txt()));
  t('the Get button is there', await p.locator('.gp-get', { hasText: 'Get' }).count() === 1);

  // a game with no page content still gets a sensible page, with only an Overview tab
  await open('g2'); s = await txt(); 
  t('a bare game gets a page with defaults and one tab', /Bare Game/.test(s) && /Free/.test(s) && /Base Game/.test(s) && await p.locator('.gp-tabs button').count() === 1, s);

  // Get flow
  await open('g1');
  await p.locator('[data-gp="get"]').click(); await p.waitForTimeout(300);
  t('Get opens the checkout page with an order summary', await p.locator('#gpco').count() === 1 && /Order summary/.test(await p.locator('#gpco').innerText()) && /PLACE ORDER/.test(await p.locator('#gpco').innerText()));
  await p.locator('[data-co="place"]').click(); await p.waitForTimeout(300);
  t('Place order shows the refund notice with cancel and accept', await p.evaluate(() => /Refund and right of withdrawal/.test(document.body.innerText) && /I ACCEPT/.test(document.body.innerText) && /CANCEL/.test(document.body.innerText)));
  await p.getByRole('button', { name: 'CANCEL' }).click(); await p.waitForTimeout(200);
  t('cancel keeps you on checkout and nothing was added', await p.locator('#gpco').count() === 1 && await p.evaluate(() => !JSON.parse(localStorage.getItem('played') || '[]').includes('g1')));
  await p.locator('[data-co="place"]').click(); await p.waitForTimeout(200); await p.getByRole('button', { name: 'I ACCEPT' }).click(); await p.waitForTimeout(500);
  t('after accepting, a Thanks for your order dialog shows an order number', await p.evaluate(() => /Order number JG-/.test(document.body.innerText) && /Thanks for your order/.test(document.body.innerText) && /View In Library/.test(document.body.innerText)));
  t('the game is now in the library and checkout is gone', await p.evaluate(() => JSON.parse(localStorage.getItem('played') || '[]').includes('g1')) && await p.locator('#gpco').count() === 0);
  await p.getByRole('button', { name: 'Continue Browsing' }).click(); await p.waitForTimeout(200);
  await open('g1');
  t('the button now says In Library', await p.locator('.gp-get.lib', { hasText: 'In Library' }).count() === 1);
  await p.locator('.gp-get.lib').click(); await p.waitForTimeout(300);
  t('pressing In Library goes to the library', await p.locator('.gpage').count() === 0 && await p.evaluate(() => document.querySelector('.nav.on, .nav[aria-current]') !== null));
  await open('g1').catch(() => {});
  console.log(ok + ' passed, ' + bad + ' failed'); await h.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
