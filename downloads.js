// The download manager as the app uses it: the queue plus the real installer, and the messages sent to the page.
// Kept separate from main.js (which needs Electron) so the whole thing can be tested in plain Node.
const { createQueue } = require('./queue');
const installer = require('./installer');

/** The login is kept here, not in the queue, so a long queue always uses the freshest one and logging out stops it. */
function createDownloads({ gamesDir, tmpDir, downloadUrl, launcherVersion, send = () => {}, onChange = () => {}, onFinish = () => {}, allowInsecure = false, throttleMs = 200, install = installer.installGame }) {
  let timer = null, token = null; const repairs = new Map();      // game id -> files to fetch again (kept out of the queue so progress messages stay small)
  const flush = () => { timer = null; const list = q.list(); send('jgl:downloads:state', list); try { onChange(list); } catch (e) { console.error(e); } };
  const q = createQueue({
    run: (o, ctx) => install({
      gamesDir: o.dir || gamesDir, tmpDir, launcherVersion, allowInsecure, signal: ctx.signal, onProgress: ctx.onProgress,
      opts: { ...o, downloadUrl, token: () => token, repair: o.repairing ? repairs.get(o.id) : undefined }          // always the freshest login, not the one from when it was queued
    }),
    clear: o => installer.clearDownloads(tmpDir, o.id),
    onChange: () => { if (!timer) timer = setTimeout(flush, throttleMs); },
    onFinish: (item, r) => {
      repairs.delete(item.id); const who = { id: item.id, title: item.title, version: item.version, update: !!item.update, repair: !!item.repairing };
      send('jgl:downloads:done', r.ok ? { ...who, ok: true, rec: r.rec } : { ...who, ok: false, code: r.error.code, message: r.error.message });
      try { onFinish(item, r); } catch (e) { console.error(e); }
    }
  });
  const pick = o => ({ id: o && o.id, title: o && o.title, version: o && o.version, entry: o && o.entry, builds: o && o.builds, update: !!(o && o.update), dir: o && typeof o.dir === 'string' ? o.dir : undefined, repairing: !!(o && Array.isArray(o.repair) && o.repair.length) });
  return {
    add(o) {
      if (o && typeof o.token === 'string' && o.token) token = o.token;
      try { installer.validate({ ...pick(o), repair: o && o.repair, downloadUrl, token }); }          // refuse bad requests straight away, with a clear message
      catch (e) { return { ok: false, code: e.code || 'error', message: e.message }; }
      const p = pick(o); if (p.repairing) repairs.set(p.id, o.repair.slice());
      return q.add(p);
    },
    /** Called when the page signs in, refreshes its login, or signs out (null). Signing out pauses everything. */
    setToken(t) { token = typeof t === 'string' && t ? t : null; if (!token) q.pauseAll(); },
    pause: id => q.pause(String(id)), resume: id => q.resume(String(id)), cancel: id => q.cancel(String(id)), moveTop: id => q.moveTop(String(id)),
    pauseAll: () => q.pauseAll(), resumeAll: () => q.resumeAll(), clearFinished: () => q.clearFinished(),
    retryOffline: () => q.retryWhere(e => e.code === 'offline'),
    list: () => q.list(), counts: () => q.counts(), has: id => q.has(String(id)),
    shutdown: () => q.shutdown(),
    flushNow: () => { if (timer) clearTimeout(timer); flush(); }
  };
}
module.exports = { createDownloads };
