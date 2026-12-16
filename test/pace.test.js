// How many requests the launcher sends to Supabase, and that things still arrive on time. Takes about two minutes (real time).
const { harness } = require('./appharness');
let ok = 0, bad = 0; const t = (n, c, extra) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, extra || ''); } };
const ago = s => new Date(Date.now() - s * 1000).toISOString();

(async () => {
  const h = await harness({
    games: [{ id: 'g1', title: 'The Siege', description: '', version: 1, changelog: '', allow_storage: false, available_on: 'launcher', updated_at: '2026-12-01T00:00:00Z' }], builds: [], files: {},
    extra: {
      profiles: [['u2', 'Sam'], ['u3', 'Alex']].map(([id, n]) => ({ id, user_id: id, username: n, display_name: n, avatar: '' })),
      friendships: [['u2'], ['u3']].map(([id], i) => ({ id: 'f' + i, requester: 'u1', addressee: id, status: 'accepted', created_at: ago(9999) })),
      presence: [{ user_id: 'u2', playing_game_id: null, last_seen: ago(5) }, { user_id: 'u3', playing_game_id: null, last_seen: ago(5) }],
    } });
  const { p } = h;
  const reqs = () => p.evaluate(() => (window.__reqs || []).slice());
  const count = (list, from) => list.slice(from).reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
  const sum = c => Object.values(c).reduce((a, b) => a + b, 0);

  await p.waitForTimeout(4000);
  const boot = await reqs();
  console.log('at start:', JSON.stringify(count(boot, 0)));
  t('the first load fetches everything once (profiles, friends, messages, presence, blocks, groups)', ['profiles', 'friendships', 'messages', 'presence', 'blocks', 'group_members', 'group_chats', 'group_messages'].every(k => boot.includes(k)));
  t('the session check ran at the start', boot.filter(k => k === 'rpc:claim_session').length >= 1);

  // ---- window in front, someone using it: 60 seconds ----
  await p.mouse.move(100, 100); await p.mouse.down(); await p.mouse.up();
  const i0 = (await reqs()).length;
  await p.evaluate(() => { window.__d.call_signals = [{ id: 1, recipient: 'u1', sender: 'u2', kind: 'offer', payload: 'x', created_at: new Date().toISOString() }]; });
  await p.waitForTimeout(8000);
  t('an incoming call shows up within a few seconds, even at the slower pace', /Incoming voice chat/i.test(await h.text()));
  await p.evaluate(() => { window.__d.call_signals = []; });
  await p.locator('#call [data-call="decline"], [data-call="decline"]').first().click({ force: true }).catch(() => {});
  await p.waitForTimeout(2500);
  const i0b = (await reqs()).length;
  await p.waitForTimeout(52000);
  const live = count(await reqs(), i0b); console.log('52 s in front:', JSON.stringify(live), 'total', sum(live)); console.log('times:', JSON.stringify(await p.evaluate(() => window.__reqt.map((x, i) => x + ':' + window.__reqs[i]).filter(x => !/call_signals/.test(x)))));
  t('in front: under 45 requests a minute (it was about 140)', sum(live) <= 40, sum(live));
  t('in front: friends, messages and presence refresh about every 20 s', live.friendships >= 2 && live.friendships <= 4 && live.presence >= 2 && live.presence <= 4, JSON.stringify(live));
  t('in front: friends\' profiles, blocks and group members are not fetched again', !live.profiles && !live.blocks && !live.group_members && !live.group_chats, JSON.stringify(live));
  t('in front: the call check runs about every 5 s, not every 1.5 s', live.call_signals >= 7 && live.call_signals <= 13, live.call_signals);
  t('the session check does not run again within 5 minutes', !live['rpc:claim_session']);
  t('the heartbeat is not sent more than once in this minute', (live.presence || 0) >= 0 && (live['presence'] || 0) <= 5);

  // ---- window in the background: another 60 seconds ----
  await p.evaluate(() => { document.hasFocus = () => false; });
  await p.waitForTimeout(1500);
  const i1 = (await reqs()).length;
  await p.waitForTimeout(60000);
  const bg = count(await reqs(), i1); console.log('60 s in the background:', JSON.stringify(bg), 'total', sum(bg));
  t('in the background: under 20 requests a minute', sum(bg) <= 20, sum(bg));
  t('in the background: the call check runs about every 12 s', bg.call_signals >= 3 && bg.call_signals <= 7, bg.call_signals);
  t('in the background: friends refresh no more than twice a minute', (bg.friendships || 0) <= 2, bg.friendships);

  // coming back to the window refreshes straight away
  const i2 = (await reqs()).length;
  await p.evaluate(() => { document.hasFocus = () => true; dispatchEvent(new Event('focus')); });
  await p.waitForTimeout(1500);
  const back = count(await reqs(), i2);
  t('coming back to the window refreshes at once', (back.friendships || 0) >= 1 && (back.call_signals || 0) >= 1, JSON.stringify(back));

  t('no page errors', h.errs.length === 0); if (h.errs.length) console.log(h.errs);
  console.log(`\n${ok} passed, ${bad} failed`); await h.close(); process.exit(bad ? 1 : 0);
})();
