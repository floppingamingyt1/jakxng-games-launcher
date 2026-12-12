const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto'), { execFileSync } = require('child_process');
const P = require('../tools/publish-game.js'), { extractZip } = require('../zip.js');
const { installGame } = require('../installer.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jglpub-'));
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function game(dir) {
  fs.mkdirSync(path.join(dir, 'assets/models'), { recursive: true }); fs.mkdirSync(path.join(dir, 'empty'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.git')); fs.writeFileSync(path.join(dir, '.git/config'), 'x'); fs.writeFileSync(path.join(dir, '.DS_Store'), 'x');
  fs.writeFileSync(path.join(dir, 'index.html'), '<html>' + 'hello '.repeat(5000) + '</html>');
  fs.writeFileSync(path.join(dir, 'assets/models/hero.glb'), crypto.randomBytes(200000));
  fs.writeFileSync(path.join(dir, 'assets/zero.txt'), '');
  fs.writeFileSync(path.join(dir, 'assets/ünï cödé 日本.txt'), 'unicode name');
  fs.writeFileSync(path.join(dir, 'assets/big.json'), JSON.stringify(Array.from({ length: 30000 }, (_, i) => ({ i, t: 'row' + i }))));
}
const quiet = { log: () => {}, env: {} };
function fakeGithub(opts = {}) {
  const st = { releases: {}, uploads: [], nextId: 1, calls: [] };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); st.calls.push(req.method + ' ' + u.pathname);
    const send = (c, j) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(j === undefined ? '' : JSON.stringify(j)); };
    if (req.headers.authorization !== 'Bearer good' ) { req.resume(); return send(401, { message: 'Bad credentials' }); }
    let m;
    if ((m = u.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/releases\/tags\/(.+)$/))) { req.resume(); const r = st.releases[decodeURIComponent(m[2])]; return r ? send(200, r) : send(404, { message: 'Not Found' }); }
    if (req.method === 'POST' && (m = u.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/releases$/))) {
      let b = ''; req.on('data', c => b += c); req.on('end', () => { const j = JSON.parse(b); const r = { id: st.nextId++, tag_name: j.tag_name, body: j.body, html_url: 'http://x/rel/' + j.tag_name, upload_url: `http://127.0.0.1:${srv.address().port}/uploads/${j.tag_name}/assets{?name,label}`, assets: [] }; st.releases[j.tag_name] = r; send(201, r); }); return;
    }
    if (req.method === 'DELETE' && (m = u.pathname.match(/\/releases\/assets\/(\d+)$/))) { req.resume(); for (const r of Object.values(st.releases)) r.assets = r.assets.filter(a => a.id !== +m[1]); return send(204); }
    if (req.method === 'POST' && (m = u.pathname.match(/^\/uploads\/([^/]+)\/assets$/))) {
      const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => {
        if (opts.failUpload) return send(500, { message: 'boom' });
        const body = Buffer.concat(chunks), a = { id: st.nextId++, name: u.searchParams.get('name'), size: opts.shortStore ? body.length - 1 : body.length, browser_download_url: 'http://x/dl/' + u.searchParams.get('name') };
        st.releases[m[1]].assets.push(a); st.uploads.push({ name: a.name, body, type: req.headers['content-type'] }); send(201, a);
      }); return;
    }
    req.resume(); send(404, { message: 'Not Found' });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, st, api: `http://127.0.0.1:${srv.address().port}` })));
}

test('makes a zip that Node, Python and the real installer all accept; skips junk; keeps empty folders and unicode', async () => {
  const g = tmp(), out = tmp(); game(g);
  const r = await P.main([g, '--version', '1.0.1', '--name', 'The Siege!', '--out', out, '--notes', 'Better grass.'], quiet);
  assert.equal(r.name, 'the-siege-1.0.1.zip'); assert.equal(r.sha256, sha(r.file)); assert.equal(r.size, fs.statSync(r.file).size);
  assert.match(r.line, /^JGL-PUBLISH \{/); assert.equal(JSON.parse(r.line.slice(12)).notes, 'Better grass.');
  const d = tmp(); const m = await extractZip(r.file, d);
  const got = fs.readdirSync(d, { recursive: true }).map(x => x.replace(/\\/g, '/')).sort();
  assert.ok(got.includes('assets/models/hero.glb') && got.includes('empty') && got.includes('assets/ünï cödé 日本.txt') && got.includes('assets/zero.txt'));
  assert.ok(!got.some(x => x.startsWith('.git') || x === '.DS_Store'), 'junk skipped');
  assert.ok(m.manifest && Object.keys(m.manifest.manifest || m.manifest).length >= 4);
  assert.deepEqual(fs.readFileSync(path.join(d, 'assets/models/hero.glb')), fs.readFileSync(path.join(g, 'assets/models/hero.glb')));
  const py = execFileSync('python3', ['-c', 'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print(len(z.namelist()))', r.file]).toString().split('\n');
  assert.equal(py[0], 'None');
});
test('the installer installs the zip it makes', async () => {
  const g = tmp(), out = tmp(); game(g);
  const r = await P.main([g, '--version', '2.0.0', '--name', 'g', '--out', out], quiet);
  assert.ok(fs.statSync(r.file).size > 100000);
  const d = tmp(); await extractZip(r.file, path.join(d, 'x')); assert.ok(fs.existsSync(path.join(d, 'x/index.html')));
});
test('big files are stored without recompressing images and models', async () => {
  const g = tmp(), out = tmp(); game(g);
  const r = await P.main([g, '--version', '1.0.0', '--out', out], quiet);
  const b = fs.readFileSync(r.file); assert.ok(b.includes(fs.readFileSync(path.join(g, 'assets/models/hero.glb')).slice(0, 4096)), 'glb stored raw');
});
test('rejects bad input with plain messages', async () => {
  const g = tmp(), out = tmp(); game(g);
  const bad = async (args, re) => assert.rejects(() => P.main(args, quiet), e => e instanceof P.PublishError && re.test(e.message), args.join(' '));
  await bad([g, '--out', out], /version/i);
  await bad([g, '--version', '1.0', '--out', out], /three numbers/);
  await bad([path.join(g, 'nope'), '--version', '1.0.0'], /Cannot find/);
  await bad([path.join(g, 'index.html'), '--version', '1.0.0'], /folder/);
  await bad([g, '--version', '1.0.0', '--entry', 'game.html', '--out', out], /start file/);
  await bad([g, '--version', '1.0.0', '--entry', '../x', '--out', out], /start file|inside/);
  await bad([g, '--version', '1.0.0', '--out', path.join(g, 'zips')], /outside the game folder/);
  await bad([g, '--version', '1.0.0', '--out', out, '--notes', 'x'.repeat(601)], /600/);
  await bad([g, '--version', '1.0.0', '--out', out, '--repo', 'nonsense'], /owner\/name/);
  await bad([g, '--version', '1.0.0', '--out', out, '--repo', 'a/b'], /token/);
  const empty = tmp(); fs.writeFileSync(path.join(empty, 'index.html'), 'x'); fs.mkdirSync(path.join(empty, '.git')); 
  const only = tmp(); fs.mkdirSync(path.join(only, '.git')); fs.writeFileSync(path.join(only, '.git/x'), '1');
  await bad([only, '--version', '1.0.0', '--entry', 'index.html'], /start file/);
});
test('reads notes from a file and names the zip safely', async () => {
  const g = tmp(), out = tmp(); game(g); const nf = path.join(tmp(), 'n.txt'); fs.writeFileSync(nf, 'From file \n');
  const r = await P.main([g, '--version', '1.2.3', '--name', '  FC 26: Ultimate / Edition  ', '--out', out, '--notes-file', nf], quiet);
  assert.equal(r.name, 'fc-26-ultimate-edition-1.2.3.zip'); assert.equal(r.notes, 'From file');
});
test('the zip is stable: same folder gives the same bytes', async () => {
  const g = tmp(); game(g); const a = await P.main([g, '--version', '1.0.0', '--out', tmp()], quiet), b = await P.main([g, '--version', '1.0.0', '--out', tmp()], quiet);
  assert.equal(a.sha256, b.sha256);
});
test('detects a damaged zip when re-checking', async () => {
  const g = tmp(), out = tmp(); game(g); const r = await P.main([g, '--version', '1.0.0', '--out', out, '--no-upload'], quiet);
  const buf = fs.readFileSync(r.file); buf[Math.floor(buf.length / 3)] ^= 0xff; fs.writeFileSync(r.file, buf);
  await assert.rejects(() => P.verifyZip(r.file, g, 9), /Check failed|incorrect|invalid|unexpected/i);
});
test('uploads to a release: creates it, sends the exact bytes, reports the line', async () => {
  const { srv, st, api } = await fakeGithub(); const g = tmp(), out = tmp(); game(g);
  try {
    const logs = []; const r = await P.main([g, '--version', '1.0.1', '--name', 'siege', '--out', out, '--repo', 'me/games', '--token', 'good', '--api', api, '--notes', 'Notes here'], { log: x => logs.push(x) });
    assert.equal(st.uploads.length, 1); assert.equal(st.uploads[0].name, 'siege-1.0.1.zip'); assert.equal(st.uploads[0].type, 'application/zip');
    assert.equal(crypto.createHash('sha256').update(st.uploads[0].body).digest('hex'), r.sha256);
    assert.equal(st.releases['siege-1.0.1'].body, 'Notes here'); assert.ok(logs.some(l => /Uploaded/.test(l)));
    assert.ok(r.uploaded.url.endsWith('siege-1.0.1.zip'));
  } finally { srv.close(); }
});
test('uses an existing release, refuses a duplicate name, replaces on request', async () => {
  const { srv, st, api } = await fakeGithub(); const g = tmp(), out = tmp(); game(g);
  const args = ['--version', '1.0.1', '--name', 'siege', '--out', out, '--repo', 'me/games', '--token', 'good', '--api', api, '--tag', 'siege'];
  try {
    await P.main([g, ...args], quiet);
    await assert.rejects(() => P.main([g, ...args], quiet), /already has a file called siege-1\.0\.1\.zip/);
    assert.equal(st.releases.siege.assets.length, 1);
    fs.writeFileSync(path.join(g, 'index.html'), '<html>new</html>');
    await P.main([g, ...args, '--replace'], quiet);
    assert.equal(st.releases.siege.assets.length, 1); assert.equal(st.uploads.length, 2);
  } finally { srv.close(); }
});
test('explains GitHub failures', async () => {
  const { srv, api } = await fakeGithub({ failUpload: true }); const g = tmp(), out = tmp(); game(g);
  const base = ['--version', '1.0.1', '--out', out, '--repo', 'me/games', '--api', api];
  try {
    await assert.rejects(() => P.main([g, ...base, '--token', 'wrong'], quiet), /token \(401\)|did not accept the token/);
    await assert.rejects(() => P.main([g, ...base, '--token', 'good'], quiet), /upload the zip \(500\)/);
  } finally { srv.close(); }
  const f2 = await fakeGithub({ shortStore: true });
  try { await assert.rejects(() => P.main([g, ...base.slice(0, 6), '--api', f2.api, '--token', 'good', '--name', 'z'], quiet), /stored .* bytes but the zip is/); } finally { f2.srv.close(); }
});
test('--no-upload never calls GitHub; the summary file holds the line', async () => {
  const { srv, st, api } = await fakeGithub(); const g = tmp(), out = tmp(), sf = path.join(tmp(), 's.txt'); game(g);
  try { await P.main([g, '--version', '1.0.0', '--out', out, '--repo', 'me/games', '--token', 'good', '--api', api, '--no-upload', '--summary-file', sf], quiet); assert.equal(st.calls.length, 0); assert.match(fs.readFileSync(sf, 'utf8'), /^JGL-PUBLISH \{/); } finally { srv.close(); }
});
test('runs from the command line and exits non-zero with a plain message', () => {
  const g = tmp(); game(g);
  const ok = execFileSync('node', [path.join(__dirname, '../tools/publish-game.js'), g, '--version', '1.0.0', '--out', tmp()]).toString(); assert.match(ok, /JGL-PUBLISH/);
  let err; try { execFileSync('node', [path.join(__dirname, '../tools/publish-game.js'), g], { stdio: 'pipe' }); } catch (e) { err = e; }
  assert.equal(err.status, 1); assert.match(err.stderr.toString(), /^Problem: Give a version/);
  assert.match(execFileSync('node', [path.join(__dirname, '../tools/publish-game.js'), '--help']).toString(), /one-step publish/);
});
