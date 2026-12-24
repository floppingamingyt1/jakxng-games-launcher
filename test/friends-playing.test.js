// "Friends playing now": the row in the Store and Library, the line on a game's page, and the hide-my-status switch.
const { makeZip, sha } = require('./helpers'); const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n); } };
const zipOf = f => makeZip(Object.entries(f).map(([name, data]) => ({ name, data })));
const G1 = '11111111-1111-4111-8111-111111111111', G2 = '22222222-2222-4222-8222-222222222222', GW = '33333333-3333-4333-8333-333333333333', GX = '44444444-4444-4444-8444-444444444444';

(async () => {
  const z1 = zipOf({ 'index.html': 'one' }), z2 = zipOf({ 'index.html': 'two' });
  const mk = (game, name, z) => ({ id: game + 'b', game_id: game, version: '1.0.0', base_zip: name, base_size: z.length, base_sha256: sha(z), update_zip: null, entry: 'index.html', min_launcher: '0.1.0', published: true, created_at: '2026-12-01' });
  const game = (id, title, on) => ({ id, title, description: 'x', version: 1, changelog: '', allow_storage: false, available_on: on || 'launcher', game_url: on === 'web' ? 'https://games.test/' + id + '/' : null, updated_at: '2026-12-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z' });
  const ago = s => new Date(Date.now() - s * 1000).toISOString();
  const names = [['u2', 'Sam'], ['u3', 'Alex'], ['u4', 'Riley'], ['u5', 'Jo'], ['u6', 'Kit'], ['u7', 'Max'], ['u8', 'Zed']];
  const h = await harness({
    games: [game(G1, 'The Siege'), game(G2, 'Second Game'), game(GW, 'Chess Web', 'web')], builds: [mk(G1, 'a.zip', z1), mk(G2, 'b.zip', z2)], files: { 'a.zip': z1, 'b.zip': z2 }, srvOpts: { chunkDelay: 60 },
    extra: {
      profiles: names.map(([id, n]) => ({ id, user_id: id, username: n, display_name: n, avatar: '' })),
      friendships: names.map(([id], i) => ({ id: 'f' + i, requester: 'u1', addressee: id, status: 'accepted', created_at: ago(9999) })),
      blocks: [{ blocked: 'u7' }],
      presence: [
        { user_id: 'u2', playing_game_id: G1, last_seen: ago(5) },      // Sam: The Siege (will be installed)
        { user_id: 'u3', playing_game_id: G2, last_seen: ago(5) },      // Alex: Second Game (not installed)
        { user_id: 'u4', playing_game_id: null, last_seen: ago(5) },    // Riley: online, not in a game
        { user_id: 'u5', playing_game_id: G1, last_seen: ago(900) },    // Jo: went quiet, so offline
        { user_id: 'u6', playing_game_id: GX, last_seen: ago(5) },      // Kit: a game this launcher does not list
        { user_id: 'u7', playing_game_id: G1, last_seen: ago(5) },      // Max: playing, but blocked
        { user_id: 'u8', playing_game_id: GW, last_seen: ago(5) },      // Zed: a web game
      ] } });
  const { p } = h;
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#fpHost .fp-t')].map(x => ({ who: x.querySelector('.fp-i b').textContent, what: x.querySelector('.fp-i span').textContent, btn: x.querySelector('.fp-b').textContent.replace(/\s+/g, ' ').trim() })));
  const page = () => p.evaluate(() => { const d = document.querySelector('.gpage'); return d ? d.innerText : ''; });
  const dialog = () => p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.innerText : ''; });
  const gotoLib = async () => { await p.locator('.nav[data-nav="library"]').click(); await p.waitForTimeout(500); };
  const gotoStore = async () => { await p.locator('.nav[data-nav="store"]').click(); await p.waitForTimeout(600); };

  // install the Siege so Sam's game shows Play
  await gotoLib(); await p.locator('.lc h3', { hasText: 'The Siege' }).click(); await p.waitForTimeout(450);
  await p.locator('dialog[open] [data-act="install"]').click();
  t('the install finishes', await h.until(() => window.jakxngApp.installed().then(a => a.some(x => x.id === '11111111-1111-4111-8111-111111111111')), 15000));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  await gotoStore(); let r = await rows();
  t('the Store shows the row with a heading and a count', /Friends playing now/.test(await h.text()) && /3 friends in a game/.test(await h.text()));
  t('it lists Alex, Sam and Zed, by name', r.map(x => x.who).join(',') === 'Alex,Sam,Zed');
  t('each tile says what they are playing', r.find(x => x.who === 'Sam').what === 'Playing The Siege' && r.find(x => x.who === 'Alex').what === 'Playing Second Game' && r.find(x => x.who === 'Zed').what === 'Playing Chess Web');
  t('the button matches your copy: Play, Install with size, and Play for a web game', r.find(x => x.who === 'Sam').btn === 'Play' && /^Install · \d+ MB$/.test(r.find(x => x.who === 'Alex').btn) && r.find(x => x.who === 'Zed').btn === 'Play');
  t('offline, not-in-a-game, unlisted-game and blocked friends are left out', !r.some(x => ['Jo', 'Riley', 'Kit', 'Max'].includes(x.who)));
  await p.screenshot({ path: '/tmp/claude-0/shots/fp-store.png' });

  await gotoLib();
  t('the Library shows the same row', JSON.stringify((await rows()).map(x => x.who)) === '["Alex","Sam","Zed"]');
  await p.screenshot({ path: '/tmp/claude-0/shots/fp-library.png' });

  // buttons on the tiles
  await gotoStore();
  const adds0 = h.calls.filter(c => c[0] === 'add').length;
  await p.locator('#fpHost .fp-t', { hasText: 'Alex' }).locator('.fp-b').click(); await p.waitForTimeout(500);
  const adds = h.calls.filter(c => c[0] === 'add');
  t('Install on a friend\'s tile starts that game downloading', adds.length === adds0 + 1 && adds[adds.length - 1][1].id === G2);
  t('the tile then shows the download (or Play once done), not Install', !/^Install/.test((await rows()).find(x => x.who === 'Alex').btn));
  await p.locator('#fpHost .fp-t', { hasText: 'Sam' }).locator('.fp-b').click(); await p.waitForTimeout(500);
  t('Play on a friend\'s tile starts that game', h.plays.length === 1 && h.plays[0].id === G1);
  t('a web game\'s tile uses the web player button', await p.locator('#fpHost .fp-t', { hasText: 'Zed' }).locator('.fp-b').getAttribute('data-sxweb') === GW);

  // the game page names the friends
  await p.locator('#fpHost .fp-t .fp-i', { hasText: 'Sam' }).click(); await p.waitForTimeout(500);
  t('clicking a tile opens that game\'s page', /The Siege/.test(await page()));
  t('the page says who is playing it now', /Sam is playing this now/.test(await page()));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  // live changes, picked up by the normal refresh
  await p.evaluate(() => { window.__d.presence = window.__d.presence.filter(x => x.user_id !== 'u2'); });
  await p.waitForTimeout(17000); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(1500);   // coming back to the window refreshes friends once 15 s have passed
  t('when a friend stops, their tile goes away on its own', JSON.stringify((await rows()).map(x => x.who)) === '["Alex","Zed"]');
  await p.evaluate(() => { window.__d.presence = []; });
  await p.waitForTimeout(17000); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(1500);
  t('when nobody is playing, the whole row disappears', (await rows()).length === 0 && !/Friends playing now/.test(await h.text()));
  await p.evaluate((a) => { window.__d.presence = [{ user_id: 'u2', playing_game_id: '11111111-1111-4111-8111-111111111111', last_seen: a }]; }, ago(2));
  await p.waitForTimeout(17000); await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(1500);
  t('and it comes back when someone starts', JSON.stringify((await rows()).map(x => x.who)) === '["Sam"]');

  // hide what I am playing
  const lastPresence = () => p.evaluate(() => { const u = (window.__upserts || []).filter(x => x[0] === 'presence'); return u.length ? u[u.length - 1][1] : null; });
  await p.evaluate(() => { window.__closedCb && window.__closedCb({ id: '11111111-1111-4111-8111-111111111111' }); });
  await gotoLib(); await p.locator('[data-play="' + G1 + '"]').first().click({ force: true }); await p.waitForTimeout(900);
  t('while you play, friends are told which game', (await lastPresence() || {}).playing_game_id === G1);
  await p.locator('[data-act="settings"]').first().click(); await p.waitForTimeout(600);
  await p.locator('[data-st="social"]').click(); await p.waitForTimeout(200);
  const hasToggle = await p.evaluate(() => !!document.querySelector('#setHp'));
  t('Settings has "Don\'t show what I\'m playing", off to begin with', hasToggle && !(await p.evaluate(() => document.querySelector('#setHp').checked)));
  await p.locator('#setHp').check(); await p.waitForTimeout(500);
  t('turning it on stops telling friends the game, straight away', (await lastPresence() || {}).playing_game_id === null);
  t('and it says so', /no longer see what you play/.test(await h.text()));
  await p.locator('#setHp').uncheck(); await p.waitForTimeout(500);
  t('turning it off tells them again', (await lastPresence() || {}).playing_game_id === G1);

  t('no page errors', h.errs.length === 0); if (h.errs.length) console.log(h.errs);
  console.log(`\n${ok} passed, ${bad} failed`); await h.close(); process.exit(bad ? 1 : 0);
})();
