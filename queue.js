// The download queue: one game at a time, pause / resume / cancel, "download next", and a public snapshot for the page.
// Pure Node. `run(opts, { signal, onProgress })` does the real work (installer.installGame) and is passed in, so this can be tested alone.
// A paused download keeps its partly downloaded files on disk, so resuming carries on instead of starting again.

const LIVE = new Set(['queued', 'active', 'paused', 'error']);
const KEEP_FINISHED = 20;

function createQueue({ run, clear = async () => {}, maxActive = 1, onChange = () => {}, onFinish = () => {}, now = Date.now } = {}) {
  const items = new Map();      // id -> internal item (opts and abort controller stay in here, never in snapshots)
  let seq = 0;

  const emit = () => { try { onChange(); } catch (e) { console.error('queue listener failed', e); } };
  const queued = () => [...items.values()].filter(i => i.status === 'queued').sort((a, b) => a.order - b.order);
  const running = () => [...items.values()].filter(i => i.running);

  function snapshot(i) {
    const pos = i.status === 'queued' ? queued().indexOf(i) + 1 : 0;
    const left = i.total - i.done, eta = i.status === 'active' && i.speed > 0 && left > 0 && (i.phase === 'download' || i.phase === 'delta') ? Math.ceil(left / i.speed) : null;
    return { id: i.id, title: i.title, version: i.version, status: i.status, phase: i.phase, done: i.done, total: i.total, speed: i.status === 'active' ? i.speed : 0, eta,
      read: i.status === 'active' && i.meter ? Math.round(i.meter.read) : 0, write: i.status === 'active' && i.meter ? Math.round(i.meter.write) : 0, ops: i.status === 'active' && i.meter ? Math.round(i.meter.ops * 10) / 10 : 0,
      queuePos: pos, error: i.error, result: i.result, addedAt: i.addedAt, startedAt: i.startedAt, finishedAt: i.finishedAt, update: !!i.opts.update, repairing: !!i.opts.repairing };
  }

  /** Works out how fast the disk is being read and written (and how many files are written a second) from the progress the installer reports. */
  function meter(i, p, t) {
    const m = i.meter || (i.meter = { t, phase: '', cd: 0, cf: 0, pd: 0, pf: 0, zip: 0, read: 0, write: 0, ops: 0 });
    const ph = p.phase || m.phase;
    if (ph === 'download' && typeof p.total === 'number') m.zip = Math.max(m.zip, p.total);
    if (typeof p.done === 'number' && typeof p.total === 'number') m.cd = p.done;
    if (typeof p.files === 'number') m.cf = p.files;
    if (ph !== m.phase) { Object.assign(m, { phase: ph, t, pd: m.cd, pf: m.cf, read: 0, write: 0, ops: 0 }); return; }
    if (t - m.t < 400) return;
    const dt = (t - m.t) / 1000, rate = Math.max(0, m.cd - m.pd) / dt;
    let r = 0, w = 0, o = 0;
    if (ph === 'download' || ph === 'delta') w = rate;                       // bytes arriving are written straight to disk
    else if (ph === 'verify') r = rate;                                      // checking the file reads it back
    else if (ph === 'unpack') { w = rate; r = i.total ? rate * Math.min(1, m.zip / i.total) : 0; o = Math.max(0, m.cf - m.pf) / dt; }   // reads the zip, writes the files
    m.read = m.read * 0.4 + r * 0.6; m.write = m.write * 0.4 + w * 0.6; m.ops = m.ops * 0.4 + o * 0.6;
    m.pd = m.cd; m.pf = m.cf; m.t = t;
  }

  function pump() {
    while (running().length < maxActive) {
      const next = queued()[0]; if (!next) break;
      start(next);
    }
  }

  function start(i) {
    const ac = new AbortController();
    Object.assign(i, { status: 'active', running: true, ac, intent: null, error: null, phase: 'plan', speed: 0, meter: null, startedAt: i.startedAt || now() });
    emit();
    let last = 0;
    let p; try { p = Promise.resolve(run(i.opts, {
      signal: ac.signal,
      onProgress: p => {
        if (i.ac !== ac || !i.running) return;
        const t = now();
        i.phase = p.phase || i.phase;
        meter(i, p, t);
        if (typeof p.total === 'number') { i.total = p.total; i.done = Math.min(p.done || 0, p.total || (p.done || 0)); }
        if (p.phase === 'download' || p.phase === 'delta') i.speed = p.speed || i.speed; else i.speed = 0;
        if (t - last >= 100 || p.phase === 'finish') { last = t; emit(); }     // progress arrives very often; the page only needs a few updates a second
      }
    })); } catch (e) { p = Promise.reject(e); }
    p.then(rec => settle(i, ac, null, rec), err => settle(i, ac, err));
  }

  function settle(i, ac, err, rec) {
    if (i.ac !== ac) return;
    i.running = false; i.ac = null; i.speed = 0;
    const intent = i.intent; i.intent = null;
    if (!err) {
      Object.assign(i, { status: 'done', phase: 'done', done: i.total || i.done, error: null, result: summarise(rec), finishedAt: now() });
      trimFinished(); emit(); onFinish(snapshot(i), { ok: true, rec }); pump(); return;
    }
    const cancelled = err.code === 'cancelled';
    if (cancelled && intent === 'cancel') { items.delete(i.id); Promise.resolve(clear(i.opts)).catch(() => {}); emit(); pump(); return; }
    if (cancelled) { if (i.status === 'active') i.status = 'paused'; emit(); pump(); return; }   // paused by the user, or the app is closing (resumed already? then it stays queued)
    i.status = 'error'; i.error = { code: err.code || 'error', message: err.message || 'Something went wrong.' }; i.finishedAt = now();
    emit(); onFinish(snapshot(i), { ok: false, error: i.error }); pump();
  }

  const summarise = rec => (rec ? { version: rec.version, bytes: rec.bytes || 0, downloaded: rec.downloaded ?? null, delta: !!rec.delta, saved: rec.saved || 0 } : null);
  function trimFinished() {
    const done = [...items.values()].filter(i => i.status === 'done').sort((a, b) => a.finishedAt - b.finishedAt);
    while (done.length > KEEP_FINISHED) items.delete(done.shift().id);
  }

  return {
    /** Queue a download. Asking again for something already waiting just resumes it. */
    add(opts) {
      const id = opts && opts.id; if (!id) return { ok: false, code: 'bad_game', message: 'Bad game id.' };
      const cur = items.get(id);
      if (cur && LIVE.has(cur.status)) {
        if (cur.intent === 'cancel') return { ok: false, code: 'busy', message: 'This download is being cancelled. Try again in a moment.' };
        if (cur.opts.version !== opts.version) {
          if (cur.running) return { ok: false, code: 'busy', message: 'This game is already downloading.' };
          cur.opts = opts; cur.version = opts.version; cur.done = 0; cur.total = 0;      // a newer version replaces a waiting older one
        }
        if (cur.status === 'paused' || cur.status === 'error') { cur.status = 'queued'; cur.error = null; cur.order = ++seq; }
        emit(); pump(); return { ok: true, item: snapshot(cur) };
      }
      const i = { id, title: String(opts.title || id), version: opts.version, opts, status: 'queued', phase: 'queued', done: 0, total: 0, speed: 0, error: null, result: null,
        order: ++seq, addedAt: now(), startedAt: 0, finishedAt: 0, running: false, ac: null, intent: null };
      items.set(id, i); emit(); pump();
      return { ok: true, item: snapshot(i) };
    },
    pause(id) {
      const i = items.get(id); if (!i) return false;
      if (i.status === 'active') { i.intent = 'pause'; i.status = 'paused'; i.speed = 0; i.ac && i.ac.abort(); emit(); return true; }
      if (i.status === 'queued') { i.status = 'paused'; emit(); return true; }
      return false;
    },
    resume(id) {
      const i = items.get(id); if (!i || (i.status !== 'paused' && i.status !== 'error')) return false;
      i.status = 'queued'; i.error = null; i.order = ++seq; emit(); pump(); return true;
    },
    cancel(id) {
      const i = items.get(id); if (!i) return false;
      if (i.running) { i.intent = 'cancel'; i.ac && i.ac.abort(); i.status = 'paused'; emit(); return true; }   // removed as soon as it has stopped
      items.delete(id); if (i.status !== 'done') Promise.resolve(clear(i.opts)).catch(() => {}); emit(); pump(); return true;
    },
    /** Put a waiting download first in line. */
    moveTop(id) {
      const i = items.get(id); if (!i || i.status !== 'queued') return false;
      const lowest = Math.min(...queued().map(q => q.order)); i.order = lowest - 1; emit(); return true;
    },
    pauseAll() { let n = 0; for (const i of [...items.values()]) if (this.pause(i.id)) n++; return n; },
    resumeAll() { let n = 0; for (const i of [...items.values()]) if (this.resume(i.id)) n++; return n; },
    /** Retry downloads that stopped for a reason that may now be fixed (e.g. the connection came back). */
    retryWhere(pred) { let n = 0; for (const i of [...items.values()]) if (i.status === 'error' && pred(i.error) && this.resume(i.id)) n++; return n; },
    clearFinished() { for (const i of [...items.values()]) if (i.status === 'done') items.delete(i.id); emit(); },
    list() {
      return [...items.values()].map(snapshot).sort((a, b) => rank(a) - rank(b) || (a.status === 'queued' ? a.queuePos - b.queuePos : b.addedAt - a.addedAt));
    },
    get: id => (items.has(id) ? snapshot(items.get(id)) : null),
    has: id => items.has(id) && LIVE.has(items.get(id).status),
    counts() { const l = [...items.values()]; return { active: l.filter(i => i.status === 'active').length, queued: l.filter(i => i.status === 'queued').length, paused: l.filter(i => i.status === 'paused').length, error: l.filter(i => i.status === 'error').length }; },
    /** The app is closing: stop everything but keep the partial files. */
    shutdown() { for (const i of items.values()) if (i.running && i.ac) { i.intent = 'pause'; i.ac.abort(); } }
  };
}
const ORDER = { active: 0, queued: 1, paused: 2, error: 3, done: 4 };
const rank = s => ORDER[s.status] ?? 9;

module.exports = { createQueue };
