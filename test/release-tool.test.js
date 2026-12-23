const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { run, parseArgs, bump } = require('../tools/release.js');
let ok = 0, bad = 0; const t = (n, c, x) => { if (c) { ok++; console.log('ok  -', n); } else { bad++; console.log('FAIL-', n, x === undefined ? '' : JSON.stringify(x)); } };
const WFTXT = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'build.yml'), 'utf8');
function fake(cfg) {
  const st = { puts: [], posts: [], dispatches: [], polls: 0, releases: cfg.releases.slice(), tags: new Set(cfg.releases.map(r => r.tag_name)), wf: cfg.wf, auth: [] };
  const srv = http.createServer((q, s) => {
    let b = ''; q.on('data', d => (b += d)); q.on('end', () => {
      st.auth.push(q.headers.authorization); const send = (c, j) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(j === undefined ? '' : JSON.stringify(j)); };
      if (cfg.badToken) return send(401, { message: 'Bad credentials' });
      const u = new URL(q.url, 'http://x'), p = u.pathname, j = b ? JSON.parse(b) : null, R = '/repos/o/r';
      if (p === R) return send(200, { default_branch: 'main' });
      if (p === R + '/releases/latest') { const l = st.releases.filter(r => !r.draft); return l.length ? send(200, l[0]) : send(404, { message: 'Not Found' }); }
      if (p === R + '/contents/.github/workflows/build.yml') { if (q.method === 'GET') return st.wf ? send(200, { content: Buffer.from(st.wf).toString('base64') }) : send(404, { message: 'Not Found' }); if (cfg.noWfPerm) return send(403, { message: 'Resource not accessible by personal access token' }); st.puts.push(j); st.wf = Buffer.from(j.content, 'base64').toString(); return send(201, {}); }
      if (p.startsWith(R + '/git/ref/tags/')) return st.tags.has(decodeURIComponent(p.split('/').pop())) ? send(200, {}) : send(404, { message: 'Not Found' });
      if (p === R + '/releases' && q.method === 'POST') { st.posts.push(j); st.tags.add(j.tag_name); st.releases.unshift({ tag_name: j.tag_name, assets: [], html_url: 'https://gh/rel/' + j.tag_name, draft: false }); return send(201, st.releases[0]); }
      if (p.startsWith(R + '/releases/tags/')) { const tag = decodeURIComponent(p.split('/').pop()), r = st.releases.find(x => x.tag_name === tag); if (!r) return send(404, {}); st.polls++; if (cfg.attachAfter && st.polls >= cfg.attachAfter) r.assets = [{ name: 'Setup.exe', size: 209715200 }, { name: 'latest.yml', size: 300 }]; return send(200, r); }
      if (p === R + '/actions/runs') { const tag = (st.posts[0] && st.posts[0].tag_name) || (st.dispatches[0] && st.dispatches[0].inputs.tag); return send(200, { workflow_runs: cfg.runFails && tag && st.polls >= 2 ? [{ head_branch: tag, status: 'completed', conclusion: 'failure', html_url: 'https://gh/run/1', created_at: new Date().toISOString() }] : [] }); }
      if (p === R + '/actions/workflows/build.yml/dispatches') { st.dispatches.push(j); if (cfg.attachAfter) st.polls = 0; return send(204); }
      send(404, { message: 'no route ' + p });
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, st, api: 'http://127.0.0.1:' + srv.address().port, repo: 'o/r' })));
}
const wfFile = path.join(os.tmpdir(), 'jgl-wf-' + process.pid + '.yml'); fs.writeFileSync(wfFile, WFTXT);
const base = f => ({ api: f.api, repo: f.repo, token: 'TESTTOKEN', workflow: wfFile, poll: '0.03' });
const quiet = () => { const l = []; return { l, io: { log: m => l.push(m), env: {}, timeoutMs: 4000 } }; };
(async () => {
  t('next version counts up the last number', bump('v2.1.8') === '2.1.9' && bump('2.9.9') === '2.9.10');
  t('arguments are read, unknown ones refused', parseArgs(['--version', '2.2.0', '--no-wait']).version === '2.2.0' && (() => { try { parseArgs(['oops']); return false; } catch { return true; } })());
  // 1. the exact bug: workflow missing, then a new release gets made and its installer shows up
  let f = await fake({ releases: [{ tag_name: 'v2.1.8', assets: [] }], wf: null, attachAfter: 3 }); let q = quiet();
  let r = await run(base(f), q.io);
  t('missing workflow is put back from the local copy', f.st.puts.length === 1 && f.st.wf === WFTXT && f.st.puts[0].branch === 'main' && q.l.some(x => /MISSING/.test(x)) && q.l.some(x => /restored/.test(x)));
  t('...and the new release is v2.1.9 on main, made after the workflow', f.st.posts.length === 1 && f.st.posts[0].tag_name === 'v2.1.9' && f.st.posts[0].target_commitish === 'main');
  t('it waits and then says DONE with the installer size', r.ok && /DONE\. v2\.1\.9 has Setup\.exe \(200 MB\)/.test(q.l.join('\n')), q.l);
  t('the token is sent as a bearer token and never printed', f.st.auth.every(a => a === 'Bearer TESTTOKEN') && !q.l.join('').includes('TESTTOKEN'));
  f.srv.close();
  // 2. workflow present: nothing is rewritten; build fails -> plain reason with the run link
  f = await fake({ releases: [{ tag_name: 'v2.1.8', assets: [] }], wf: WFTXT, runFails: true, attachAfter: 0 }); q = quiet();
  r = await run({ ...base(f), version: '2.2.0' }, q.io);
  t('present workflow is left alone and the chosen version is used', f.st.puts.length === 0 && f.st.posts[0].tag_name === 'v2.2.0');
  t('a failed build is reported with its link', !r.ok && /NOT FINISHED\. The build ran but failure\. Open https:\/\/gh\/run\/1/.test(q.l.join('\n')), q.l);
  f.srv.close();
  // 3. --check only looks
  f = await fake({ releases: [{ tag_name: 'v2.1.8', assets: [] }], wf: null }); q = quiet();
  r = await run({ ...base(f), check: true }, q.io);
  t('--check changes nothing and reports both problems', f.st.puts.length === 0 && f.st.posts.length === 0 && /MISSING from the repo/.test(q.l.join('\n')) && /MISSING its installer/.test(q.l.join('\n')) && !r.ok, q.l);
  f.srv.close();
  // 4. rebuild an existing tag
  f = await fake({ releases: [{ tag_name: 'v2.1.8', assets: [] }], wf: WFTXT, attachAfter: 2 }); q = quiet();
  r = await run({ ...base(f), rebuild: 'v2.1.8' }, q.io);
  t('--rebuild starts the build for that tag without a new release', f.st.dispatches.length === 1 && f.st.dispatches[0].inputs.tag === 'v2.1.8' && f.st.posts.length === 0 && r.ok, q.l);
  let e = null; try { await run({ ...base(f), rebuild: 'v9.9.9' }, quiet().io); } catch (x) { e = x; }
  t('--rebuild of a tag that is not there says so', e && /no tag called v9\.9\.9/.test(e.message), e && e.message);
  e = null; try { await run({ ...base(f), version: '2.1.8' }, quiet().io); } catch (x) { e = x; }
  t('making a version that exists is refused with the way out', e && /already exists.*--rebuild v2\.1\.8/.test(e.message), e && e.message);
  e = null; try { await run({ ...base(f), version: 'abc' }, quiet().io); } catch (x) { e = x; }
  t('a bad version is refused', e && /three numbers/.test(e.message));
  f.srv.close();
  // 5. errors in plain words
  f = await fake({ releases: [], wf: null, badToken: true });
  e = null; try { await run(base(f), quiet().io); } catch (x) { e = x; } t('a wrong token says 401 plainly', e && /did not accept the token/.test(e.message), e && e.message); f.srv.close();
  f = await fake({ releases: [{ tag_name: 'v1.0.0', assets: [] }], wf: null, noWfPerm: true });
  e = null; try { await run(base(f), quiet().io); } catch (x) { e = x; } t('a token without Workflows permission is told exactly what to tick', e && /Workflows/.test(e.message), e && e.message); f.srv.close();
  e = null; try { await run({ api: 'http://127.0.0.1:1', repo: 'o/r', token: 'x' }, quiet().io); } catch (x) { e = x; } t('no internet gives a plain message', e && /Could not reach GitHub/.test(e.message), e && e.message);
  e = null; try { await run({ api: 'http://127.0.0.1:1' }, quiet().io); } catch (x) { e = x; } t('no token asks for one', e && /token is needed/.test(e.message));
  fs.unlinkSync(wfFile);
  console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
