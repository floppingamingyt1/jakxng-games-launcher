#!/usr/bin/env node
// Jakxng Games Launcher - one-step release.   No packages needed, just Node 18 or newer.
//
//   node release.js                 make the next version (2.1.8 -> 2.1.9) and wait until its installer is attached
//   node release.js --version 2.2.0 make exactly that version
//   node release.js --rebuild v2.1.8   build an existing version again and attach the installer to it
//   node release.js --check         only look: is the build workflow there, and does the newest release have its installer?
//
// What it does, in order:
//   1. makes sure the repo really has .github/workflows/build.yml (the file that builds the installer). If it is
//      missing, it puts it back from your copy - this is what went wrong with v2.1.7 and v2.1.8.
//   2. creates the release (which starts the build), or re-runs the build for --rebuild.
//   3. waits and tells you plainly whether the installer and latest.yml were attached, or why not.
//
// Needs a GitHub token for the launcher repo (a fine-grained token: Contents = Read and write, Actions = Read and write,
// Workflows = Read and write). Give it with --token, or the GITHUB_TOKEN setting, or type it when asked (it is hidden).
// Never paste the token into a chat. Options: --repo owner/name  --workflow path  --no-wait  --api url  --poll seconds
'use strict';
const fs = require('fs'), path = require('path'), https = require('https'), http = require('http');

class ReleaseError extends Error { constructor(m) { super(m); this.name = 'ReleaseError'; } }
const REPO = 'floppingamingyt1/jakxng-games-launcher', WF = '.github/workflows/build.yml', VERSION_RE = /^\d+\.\d+\.\d+$/;

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]; if (!a.startsWith('--')) throw new ReleaseError(`Do not know "${a}". Run with no extras to make the next version.`);
    const k = a.slice(2), flag = ['no-wait', 'check', 'help'].includes(k);
    if (flag) o[k] = true; else { if (i + 1 >= argv.length) throw new ReleaseError(`--${k} needs a value.`); o[k] = argv[++i]; }
  }
  return o;
}
const bump = tag => { const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(tag || '')); if (!m) throw new ReleaseError(`The newest release is called "${tag}", which is not a version like v2.1.8. Use --version.`); return `${m[1]}.${m[2]}.${+m[3] + 1}`; };

function request(api, token, method, route, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(api.replace(/\/$/, '') + route), lib = u.protocol === 'http:' ? http : https, data = body ? JSON.stringify(body) : null;
    const req = lib.request(u, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'jakxng-release', ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, res => {
      let t = ''; res.on('data', c => (t += c)); res.on('end', () => { let j = null; try { j = t ? JSON.parse(t) : null; } catch {} resolve({ status: res.statusCode, json: j }); });
    });
    req.on('error', e => reject(new ReleaseError('Could not reach GitHub. Check your internet. (' + e.message + ')'))); if (data) req.write(data); req.end();
  });
}
const why = (r, what) => {
  const msg = r.json && r.json.message ? r.json.message : '';
  if (r.status === 401) return new ReleaseError('GitHub did not accept the token (401). Check it is the right one and has not expired.');
  if (r.status === 403 || r.status === 404) return new ReleaseError(`GitHub refused to ${what} (${r.status}${msg ? ': ' + msg : ''}). The token needs, on this repo: Contents, Actions and Workflows all set to Read and write. Check the repo name too.`);
  return new ReleaseError(`GitHub could not ${what} (${r.status}${msg ? ': ' + msg : ''}).`);
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function ensureWorkflow(c, localFile, log) {
  const r = await c('GET', `/repos/${c.repo}/contents/${WF}?ref=${encodeURIComponent(c.branch)}`);
  if (r.status === 200) {
    const same = r.json && Buffer.from(r.json.content || '', 'base64').toString('utf8') === fs.readFileSync(localFile, 'utf8');
    log(same ? 'Build workflow: present and up to date.' : 'Build workflow: present (it differs from your copy; left as it is).');
    return { present: true, restored: false };
  }
  if (r.status !== 404) throw why(r, 'read the build workflow');
  if (!fs.existsSync(localFile)) throw new ReleaseError(`The repo has no ${WF}, and your copy was not found at ${localFile}. Use --workflow to point at it.`);
  log(`Build workflow: MISSING from the repo. Putting it back from ${localFile} ...`);
  const p = await c('PUT', `/repos/${c.repo}/contents/${WF}`, { message: 'Put the build workflow back', content: fs.readFileSync(localFile).toString('base64'), branch: c.branch });
  if (p.status !== 200 && p.status !== 201) throw why(p, 'add the build workflow');
  log('Build workflow: restored.');
  return { present: true, restored: true };
}

const complete = rel => { const a = (rel && rel.assets) || []; return a.some(x => /\.exe$/i.test(x.name)) && a.some(x => /^latest\.yml$/i.test(x.name)); };

async function waitForAssets(c, tag, { pollMs, timeoutMs, log, startedAt }) {
  const t0 = Date.now(); let warnedNoRun = false, last = '';
  while (Date.now() - t0 < timeoutMs) {
    const r = await c('GET', `/repos/${c.repo}/releases/tags/${encodeURIComponent(tag)}`);
    if (r.status === 200 && complete(r.json)) { const exe = r.json.assets.find(x => /\.exe$/i.test(x.name)); return { ok: true, url: r.json.html_url, size: exe.size, name: exe.name }; }
    const runs = await c('GET', `/repos/${c.repo}/actions/runs?per_page=10`);
    const mine = ((runs.json && runs.json.workflow_runs) || []).filter(x => (x.head_branch === tag || x.display_title === tag) && Date.parse(x.created_at) >= startedAt - 60000);
    const run = mine[0];
    if (run && run.status === 'completed' && run.conclusion !== 'success') return { ok: false, reason: `The build ran but ${run.conclusion || 'failed'}. Open ${run.html_url} to see the error.` };
    if (run && run.status === 'completed' && run.conclusion === 'success' && !(r.json && complete(r.json)) && Date.now() - t0 > pollMs * 3) { /* finished; assets may take a moment to show */ }
    if (!run && !warnedNoRun && Date.now() - t0 > Math.min(120000, timeoutMs / 3)) { warnedNoRun = true; log('No build has started yet. If this stays like this, the workflow file is not on the repo\'s main branch.'); }
    const s = run ? `Build ${run.status.replace('_', ' ')}...` : 'Waiting for the build to start...'; if (s !== last) { log(s); last = s; }
    await sleep(pollMs);
  }
  return { ok: false, reason: 'Gave up waiting. The build may still be running: open the Actions tab on GitHub, or run this again with --check later.' };
}

async function run(opts, io = {}) {
  const log = io.log || console.log, env = io.env || process.env;
  const token = opts.token || env.GITHUB_TOKEN || io.token || '';
  if (!token) throw new ReleaseError('A GitHub token is needed. Give it with --token, or set GITHUB_TOKEN, or run again and type it when asked.');
  const api = opts.api || 'https://api.github.com', repo = opts.repo || REPO;
  const c = (m, r, b) => request(api, token, m, r, b); c.repo = repo;
  const localFile = path.resolve(opts.workflow || path.join(process.cwd(), WF));
  const repoInfo = await c('GET', `/repos/${repo}`); if (repoInfo.status !== 200) throw why(repoInfo, 'open the repo');
  c.branch = repoInfo.json.default_branch || 'main';
  const pollMs = Math.max(20, Math.round((+opts.poll || 15) * 1000)), timeoutMs = io.timeoutMs || 25 * 60 * 1000;

  const latest = await c('GET', `/repos/${repo}/releases/latest`);
  if (opts.check) {
    const wf = await c('GET', `/repos/${repo}/contents/${WF}?ref=${encodeURIComponent(c.branch)}`);
    log(wf.status === 200 ? 'Build workflow: present.' : 'Build workflow: MISSING from the repo. Run this without --check to put it back.');
    if (latest.status === 200) log(`Newest release ${latest.json.tag_name}: ${complete(latest.json) ? 'has its installer and latest.yml.' : 'is MISSING its installer or latest.yml.'}`); else log('No releases yet.');
    return { ok: wf.status === 200 && latest.status === 200 && complete(latest.json), checked: true };
  }
  const wf = await ensureWorkflow(c, localFile, log);

  let tag, startedAt = Date.now();
  if (opts.rebuild) {
    tag = /^v/.test(opts.rebuild) ? opts.rebuild : 'v' + opts.rebuild;
    const ex = await c('GET', `/repos/${repo}/git/ref/tags/${encodeURIComponent(tag)}`); if (ex.status !== 200) throw new ReleaseError(`There is no tag called ${tag} on the repo, so there is nothing to rebuild.`);
    if (wf.restored) await sleep(Math.min(pollMs, 3000));
    const d = await c('POST', `/repos/${repo}/actions/workflows/build.yml/dispatches`, { ref: c.branch, inputs: { tag } });
    if (d.status !== 204) throw why(d, 'start the build');
    log(`Started a build for ${tag}.`);
  } else {
    let version = opts.version;
    if (version) { version = version.replace(/^v/, ''); if (!VERSION_RE.test(version)) throw new ReleaseError('--version must be three numbers, like 2.1.9.'); }
    else { if (latest.status !== 200) throw new ReleaseError('No release found to count on from. Use --version 1.0.0 for the first one.'); version = bump(latest.json.tag_name); }
    tag = 'v' + version;
    const ex = await c('GET', `/repos/${repo}/git/ref/tags/${encodeURIComponent(tag)}`); if (ex.status === 200) throw new ReleaseError(`${tag} already exists. Use --rebuild ${tag} to build it again, or --version for a new number.`);
    const r = await c('POST', `/repos/${repo}/releases`, { tag_name: tag, target_commitish: c.branch, name: tag, generate_release_notes: true, draft: false, prerelease: false });
    if (r.status !== 201) throw why(r, 'create the release');
    log(`Created release ${tag}. The build starts by itself.`);
  }
  if (opts['no-wait']) return { ok: true, tag, waited: false };
  const res = await waitForAssets(c, tag, { pollMs, timeoutMs, log, startedAt });
  if (res.ok) log(`DONE. ${tag} has ${res.name} (${Math.round(res.size / 1048576)} MB) and latest.yml. Players will get the update.\n${res.url}`);
  else log('NOT FINISHED. ' + res.reason);
  return { ok: res.ok, tag, waited: true, ...res };
}

function askHidden(q) {
  return new Promise(resolve => {
    process.stdout.write(q); const si = process.stdin; let s = '';
    if (!si.isTTY) { si.once('data', d => resolve(String(d).trim())); return; }
    si.setRawMode(true); si.resume(); si.setEncoding('utf8');
    const on = ch => { for (const k of ch) { if (k === '\r' || k === '\n') { si.setRawMode(false); si.pause(); si.removeListener('data', on); process.stdout.write('\n'); return resolve(s.trim()); } if (k === '\u0003') process.exit(1); if (k === '\u007f' || k === '\b') s = s.slice(0, -1); else s += k; } };
    si.on('data', on);
  });
}

module.exports = { run, parseArgs, bump, complete, ReleaseError };
if (require.main === module) {
  (async () => {
    try {
      const o = parseArgs(process.argv.slice(2));
      if (o.help) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); return; }
      let token = ''; if (!o.token && !process.env.GITHUB_TOKEN) token = await askHidden('GitHub token (hidden as you type): ');
      const r = await run(o, { token });
      process.exit(r.ok ? 0 : 1);
    } catch (e) { console.error('\n' + (e instanceof ReleaseError ? e.message : (e && e.stack) || e)); process.exit(1); }
  })();
}
