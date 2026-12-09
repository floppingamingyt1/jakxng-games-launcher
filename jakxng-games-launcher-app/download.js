// Resumable download with a manual redirect walk (the first hop carries the login, later hops never do).
const fs = require('fs'), fsp = fs.promises, crypto = require('crypto'), http = require('http'), https = require('https');

class DlError extends Error { constructor(code, msg, extra) { super(msg || code); this.code = code; Object.assign(this, extra || {}); } }

const FRIENDLY = {
  login_required: 'Your login has expired. Log in again and retry.',
  build_not_found: 'This version is no longer available.',
  file_not_found: 'The game file is missing on the server. Tell the admin.',
  launcher_too_old: 'This game needs a newer launcher. Update the launcher first.',
  database_error: 'The server had a problem. Try again in a minute.',
  storage_error: 'The file host had a problem. Try again in a minute.',
  login_check_failed: 'The server had a problem. Try again in a minute.',
  worker_not_configured: 'The download service is not set up yet.',
};

function request(urlStr, headers, { allowInsecure, signal, timeout = 30000 }) {
  return new Promise((resolve, reject) => {
    let u; try { u = new URL(urlStr); } catch { return reject(new DlError('bad_url', 'Bad download address.')); }
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (u.protocol !== 'https:' && !(allowInsecure && u.protocol === 'http:' && local)) return reject(new DlError('bad_url', 'Downloads must use https.'));
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, { method: 'GET', headers: { 'user-agent': 'JakxngGamesLauncher', ...headers } }, resolve);
    req.setTimeout(timeout, () => req.destroy(new DlError('timeout', 'The connection timed out.')));
    req.on('error', reject);
    if (signal) { if (signal.aborted) return req.destroy(new DlError('cancelled', 'Cancelled.')); signal.addEventListener('abort', () => req.destroy(new DlError('cancelled', 'Cancelled.')), { once: true }); }
    req.end();
  });
}

async function open(url, opts, range) {
  let cur = url, hdrs = { ...opts.headers }; if (range) hdrs.range = range;
  const firstOrigin = new URL(url).origin;
  for (let hop = 0; hop < 6; hop++) {
    const res = await request(cur, hdrs, opts);
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      cur = new URL(res.headers.location, cur).href;
      if (new URL(cur).origin !== firstOrigin) { delete hdrs.authorization; delete hdrs['x-launcher-version']; }
      continue;
    }
    return res;
  }
  throw new DlError('bad_redirect', 'Too many redirects.');
}

async function errorFrom(res) {
  let body = ''; try { for await (const c of res) { body += c; if (body.length > 4000) break; } } catch {}
  let code = ''; try { code = JSON.parse(body).error || ''; } catch {}
  return new DlError(code || 'http_' + res.statusCode, FRIENDLY[code] || `The server said no (${res.statusCode}).`, { status: res.statusCode });
}

async function sha256File(file, onProgress, signal) {
  const h = crypto.createHash('sha256'), size = (await fsp.stat(file)).size; let done = 0;
  for await (const c of fs.createReadStream(file)) {
    if (signal && signal.aborted) throw new DlError('cancelled', 'Cancelled.');
    h.update(c); done += c.length; if (onProgress) onProgress(done, size);
  }
  return h.digest('hex');
}

/** Downloads to `dest` (via dest + '.part'). Resumes after drops and after restarts. Verifies size and sha256. */
async function downloadFile({ url, headers = {}, dest, size, sha256, onProgress, signal, allowInsecure = false, retries = 5, timeout, backoffMs = 800 }) {
  const part = dest + '.part', opts = { headers, allowInsecure, signal, timeout };
  let attempt = 0;
  await fsp.mkdir(require('path').dirname(dest), { recursive: true });
  for (;;) {
    let have = 0; try { have = (await fsp.stat(part)).size; } catch {}
    if (size && have > size) { await fsp.rm(part, { force: true }); have = 0; }
    try {
      if (!(size && have === size)) {
        const res = await open(url, opts, have ? `bytes=${have}-` : null);
        if (res.statusCode === 416) { res.resume(); await fsp.rm(part, { force: true }); have = 0; throw new DlError('retry', 'restart'); }
        if (res.statusCode !== 200 && res.statusCode !== 206) throw await errorFrom(res);
        let append = res.statusCode === 206;
        if (append) { const m = /bytes (\d+)-/.exec(res.headers['content-range'] || ''); if (!m || Number(m[1]) !== have) append = false; }
        if (!append) have = 0;
        const out = fs.createWriteStream(part, { flags: append ? 'a' : 'w' });
        let got = have, lastT = Date.now(), lastB = got, speed = 0;
        const abort = () => res.destroy(new DlError('cancelled', 'Cancelled.'));
        if (signal) signal.addEventListener('abort', abort, { once: true });
        await new Promise((resolve, reject) => {
          res.on('data', c => {
            got += c.length;
            const now = Date.now(); if (now - lastT >= 500) { speed = (got - lastB) * 1000 / (now - lastT); lastT = now; lastB = got; }
            if (onProgress) onProgress({ phase: 'download', done: got, total: size || 0, speed });
          });
          res.on('error', e => { out.destroy(); reject(e); });
          res.on('aborted', () => { out.destroy(); reject(new DlError('dropped', 'The connection dropped.')); });
          res.on('close', () => { if (!res.complete) { out.destroy(); reject(new DlError('dropped', 'The connection dropped.')); } });
          out.on('error', reject);
          out.on('finish', resolve);
          res.pipe(out);
        });
        if (signal) signal.removeEventListener('abort', abort);
      }
      const final = (await fsp.stat(part)).size;
      if (size && final !== size) { await fsp.rm(part, { force: true }); throw new DlError('size_mismatch', 'The download was the wrong size. Try again.'); }
      if (onProgress) onProgress({ phase: 'verify', done: 0, total: final });
      const got = await sha256File(part, (d, t) => onProgress && onProgress({ phase: 'verify', done: d, total: t }), signal);
      if (sha256 && got.toLowerCase() !== sha256.toLowerCase()) { await fsp.rm(part, { force: true }); throw new DlError('checksum_mismatch', 'The download is damaged or was changed. Try again.'); }
      await fsp.rename(part, dest);
      return { size: final, sha256: got };
    } catch (e) {
      const retryable = e.code === 'retry' || ['dropped', 'timeout', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNABORTED'].includes(e.code) || (e.status >= 500 && e.status < 600);
      if (!retryable || ++attempt > retries) { if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN' || e.code === 'ECONNREFUSED') throw new DlError('offline', 'Could not reach the server. Check your internet.'); throw e; }
      if (signal && signal.aborted) throw new DlError('cancelled', 'Cancelled.');
      await new Promise(r => setTimeout(r, backoffMs * attempt));
    }
  }
}

module.exports = { downloadFile, sha256File, DlError, FRIENDLY };
