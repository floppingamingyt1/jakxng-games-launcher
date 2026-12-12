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
  let cur = url, hdrs = { ...(typeof opts.headers === 'function' ? opts.headers() : opts.headers) }; if (range) hdrs.range = range;
  const firstOrigin = new URL(url).origin;
  for (let hop = 0; hop < 6; hop++) {
    const res = await request(cur, hdrs, opts);
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      cur = new URL(res.headers.location, cur).href;
      if (new URL(cur).origin !== firstOrigin) { delete hdrs.authorization; delete hdrs['x-launcher-version']; }
      continue;
    }
    res.finalUrl = cur; res.crossed = new URL(cur).origin !== firstOrigin;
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

/**
 * Reads byte ranges of one remote file. The first request walks the redirects (Worker -> file host) once; after that the
 * ranges go straight to the final address, so a zip with many changed files does not hit the Worker thousands of times.
 * If the file host says the link has run out, it walks the redirects again.
 */
function createRangeClient({ url, headers = {}, allowInsecure = false, signal, timeout }) {
  const opts = { headers, allowInsecure, signal, timeout };
  let target = null;           // { url, crossed }
  let total = null;

  async function resolve() {
    const res = await open(url, opts, 'bytes=0-0');
    if (res.statusCode === 206) {
      const m = /bytes \d+-\d+\/(\d+)/.exec(res.headers['content-range'] || ''); res.resume();
      if (!m) throw new DlError('no_range', 'The file host did not say how big the file is.');
      target = { url: res.finalUrl, crossed: res.crossed }; total = Number(m[1]);
      return { size: total, ranged: true };
    }
    if (res.statusCode === 200) { res.resume(); return { size: Number(res.headers['content-length'] || 0), ranged: false }; }
    throw await errorFrom(res);
  }
  async function get(start, end, again = true) {
    if (!target) { const r = await resolve(); if (!r.ranged) throw new DlError('no_range', 'The file host does not support partial downloads.'); }
    const o = target.crossed ? { ...opts, headers: {} } : opts;     // never send the login to the file host
    const res = await open(target.url, o, `bytes=${start}-${end}`);
    if ([401, 403, 410].includes(res.statusCode) && again) { res.resume(); target = null; return get(start, end, false); }
    if (res.statusCode !== 206) { if (res.statusCode === 200) { res.resume(); throw new DlError('no_range', 'The file host does not support partial downloads.'); } throw await errorFrom(res); }
    const m = /bytes (\d+)-(\d+)\//.exec(res.headers['content-range'] || '');
    if (!m || Number(m[1]) !== start) { res.resume(); throw new DlError('no_range', 'The file host sent the wrong part of the file.'); }
    return res;
  }
  async function buffer(start, len) {
    const res = await get(start, start + len - 1), chunks = [];
    for await (const c of res) chunks.push(c);
    const b = Buffer.concat(chunks); if (b.length !== len) throw new DlError('dropped', 'The connection dropped.');
    return b;
  }
  /** Saves bytes start..end to `dest`, resuming from dest + '.part' after a drop (or a restart). */
  async function toFile(start, end, dest, { onBytes, retries = 5, backoffMs = 800 } = {}) {
    const want = end - start + 1, part = dest + '.part';
    try { if ((await fsp.stat(dest)).size === want) return; } catch {}      // finished earlier (paused, then resumed)
    let attempt = 0;
    for (;;) {
      let have = 0; try { have = (await fsp.stat(part)).size; } catch {}
      if (have > want) { await fsp.rm(part, { force: true }); have = 0; }
      try {
        if (have < want) {
          const res = await get(start + have, end), out = fs.createWriteStream(part, { flags: have ? 'a' : 'w' });
          let lastT = Date.now(), lastB = 0, got = 0, speed = 0;
          const stop = () => res.destroy(new DlError('cancelled', 'Cancelled.'));
          if (opts.signal) opts.signal.addEventListener('abort', stop, { once: true });
          try {
            await new Promise((resolve, reject) => {
              res.on('data', c => { got += c.length; const now = Date.now(); if (now - lastT >= 500) { speed = (got - lastB) * 1000 / (now - lastT); lastT = now; lastB = got; } if (onBytes) onBytes(c.length, speed); });
              res.on('error', e => { out.destroy(); reject(e); });
              res.on('aborted', () => { out.destroy(); reject(new DlError('dropped', 'The connection dropped.')); });
              res.on('close', () => { if (!res.complete) { out.destroy(); reject(new DlError('dropped', 'The connection dropped.')); } });
              out.on('error', reject); out.on('finish', resolve); res.pipe(out);
            });
          } finally { if (opts.signal) opts.signal.removeEventListener('abort', stop); }
        }
        if ((await fsp.stat(part)).size !== want) throw new DlError('dropped', 'The connection dropped.');
        await fsp.rename(part, dest); return;
      } catch (e) {
        if (opts.signal && opts.signal.aborted) throw new DlError('cancelled', 'Cancelled.');
        const retryable = e.code === 'dropped' || e.code === 'timeout' || ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ECONNABORTED'].includes(e.code) || (e.status >= 500 && e.status < 600);
        if (!retryable || ++attempt > retries) { if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN') throw new DlError('offline', 'Could not reach the server. Check your internet.'); throw e; }
        await new Promise(r => setTimeout(r, backoffMs * attempt));
      }
    }
  }
  return { resolve, buffer, toFile, size: () => total };
}

module.exports = { downloadFile, sha256File, createRangeClient, DlError, FRIENDLY };
